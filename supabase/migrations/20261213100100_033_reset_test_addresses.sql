-- Stage 12b fix: reset requests for reserved test addresses (example.com etc.) are checked and
-- logged like any other but no email is sent, so test runs never bounce emails.
/** Service only (parent-reset Edge Function). May a reset email go to p_email? At most 3 a hour
 *  and one a minute per address, 10 a hour per device address. Only parents (never the owner or
 *  a teen), never a demo family. The caller always gets the same answer on screen; this decides
 *  only whether an email is sent. A sent link is written to the family's audit_log. */
create or replace function public.svc_password_reset_request(p_email text, p_ip text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_eh text := encode(extensions.digest(v_email, 'sha256'), 'hex');
  v_ih text := encode(extensions.digest(coalesce(p_ip, 'unknown'), 'sha256'), 'hex');
  v_user uuid; v_family uuid; v_demo boolean; v_out text;
begin
  delete from private.password_resets where created_at < now() - interval '1 day';
  if (select count(*) from private.password_resets where email_hash = v_eh and created_at > now() - interval '1 hour' and outcome <> 'limited') >= 3
     or exists (select 1 from private.password_resets where email_hash = v_eh and created_at > now() - interval '60 seconds' and outcome <> 'limited')
     or (select count(*) from private.password_resets where ip_hash = v_ih and created_at > now() - interval '1 hour' and outcome <> 'limited') >= 10 then
    insert into private.password_resets (email_hash, ip_hash, outcome) values (v_eh, v_ih, 'limited');
    return jsonb_build_object('send', false, 'reason', 'limited');
  end if;
  select u.id, p.family_id into v_user, v_family
    from auth.users u join public.parents p on p.id = u.id
   where lower(u.email) = v_email and u.raw_app_meta_data ->> 'role' = 'parent' and u.deleted_at is null
   limit 1;
  if v_user is null then v_out := 'no_account';
  else
    select f.is_demo into v_demo from public.families f where f.id = v_family;
    v_out := case when coalesce(v_demo, true) then 'demo' else 'sent' end;
  end if;
  insert into private.password_resets (email_hash, ip_hash, outcome) values (v_eh, v_ih, v_out);
  if v_out = 'sent' then
    insert into public.audit_log (family_id, actor, action, details)
    values (v_family, null, 'password_reset_email', jsonb_build_object('parent_id', v_user));
  end if;
  -- Test addresses (reserved domains, see private.is_test_family) go through every step except the
  -- email itself, so tests can check the limits and the audit log without bounced emails.
  if v_out = 'sent' and (v_email ~* '@example\.(com|org|net)$' or v_email ~* '\.(test|invalid|example|localhost)$') then
    return jsonb_build_object('send', false, 'reason', 'test_address');
  end if;
  return jsonb_build_object('send', v_out = 'sent', 'reason', v_out);
end $$;
revoke all on function public.svc_password_reset_request(text, text) from public, anon, authenticated;
grant execute on function public.svc_password_reset_request(text, text) to service_role;
