-- Stage 14 (part 4: owner tools and sign-up invite codes). See 049 for the live-safety notes.

-- ================================================================ owner tools

create or replace function public.owner_families()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_owner();
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', f.id, 'code', private.family_code(f.id), 'name', f.name, 'created_at', f.created_at,
      'teens', (select count(*) from public.teens t where t.family_id = f.id),
      'details', exists (select 1 from public.parent_legal pl where pl.family_id = f.id),
      'missing', to_jsonb(private.account_missing(f.id)),
      'identity', coalesce(i.status, 'not_started'), 'identity_method', i.method, 'identity_at', coalesce(i.decided_at, i.submitted_at))
      order by f.created_at), '[]'::jsonb)
    from public.families f left join public.identity_checks i on i.family_id = f.id
   where not f.is_demo and not private.is_test_family(f.id));
end $$;

create or replace function public.owner_mark_verified(p_family uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_parent uuid; v_before text;
begin
  perform private.require_owner();
  if not exists (select 1 from public.families f where f.id = p_family and not f.is_demo) then raise exception 'Family not found.'; end if;
  if private.is_test_family(p_family) then raise exception 'Test families are verified automatically.'; end if;
  select id into v_parent from public.parents where family_id = p_family;
  if v_parent is null then raise exception 'This family has no parent account.'; end if;
  select status into v_before from public.identity_checks where family_id = p_family;
  insert into public.identity_checks as i (parent_id, family_id, status, method, reason, submitted_at, decided_at, decided_by, updated_at)
  values (v_parent, p_family, 'verified', 'owner_manual', null, now(), now(), auth.uid(), now())
  on conflict (parent_id) do update set status = 'verified', method = 'owner_manual', reason = null,
    decided_at = now(), decided_by = auth.uid(), updated_at = now();
  perform private.audit(p_family, 'identity_verified_manually', null,
    jsonb_build_object('by', auth.uid(), 'method', 'owner_manual', 'before', coalesce(v_before, 'not_started')));
  return jsonb_build_object('family_id', p_family, 'identity', 'verified');
end $$;

-- 8 characters from an alphabet without look-alikes (no 0/O, 1/I/L).
create or replace function private.new_signup_code()
returns text language plpgsql volatile set search_path = '' as $$
declare a text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; b bytea := extensions.gen_random_bytes(8); s text := ''; i integer;
begin
  for i in 0..7 loop s := s || substr(a, 1 + (get_byte(b, i) % 31), 1); end loop;
  return s;
end $$;

create or replace function private.signup_code_hash(p_code text)
returns text language sql immutable set search_path = '' as $$
  select encode(extensions.digest(upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')), 'sha256'), 'hex')
$$;

create or replace function public.owner_create_signup_code(p_max_uses integer default 1, p_days integer default 30, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_code text; v_id uuid; v_exp timestamptz;
begin
  perform private.require_owner();
  if p_max_uses is null or p_max_uses < 1 or p_max_uses > 100 then raise exception 'Uses must be 1 to 100.'; end if;
  if p_days is null or p_days < 1 or p_days > 90 then raise exception 'Days must be 1 to 90.'; end if;
  loop
    v_code := private.new_signup_code();
    begin
      insert into public.signup_codes (code_hash, hint, max_uses, expires_at, note, created_by)
      values (private.signup_code_hash(v_code), right(v_code, 2), p_max_uses, now() + make_interval(days => p_days),
              private.clean_text(p_note, 80), auth.uid())
      returning id, expires_at into v_id, v_exp;
      exit;
    exception when unique_violation then -- try another
    end;
  end loop;
  return jsonb_build_object('id', v_id, 'code', v_code, 'max_uses', p_max_uses, 'expires_at', v_exp);
end $$;

create or replace function public.owner_signup_codes()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_owner();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'hint', c.hint, 'max_uses', c.max_uses, 'uses', c.uses,
      'expires_at', c.expires_at, 'note', c.note, 'created_at', c.created_at, 'disabled_at', c.disabled_at,
      'status', case when c.disabled_at is not null then 'turned off' when c.uses >= c.max_uses then 'used'
                     when c.expires_at <= now() then 'expired' else 'open' end) order by c.created_at desc), '[]'::jsonb)
    from public.signup_codes c);
end $$;

create or replace function public.owner_disable_signup_code(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_owner();
  update public.signup_codes set disabled_at = coalesce(disabled_at, now()) where id = p_id;
end $$;

-- ================================================================ sign-up invite codes (server side)

-- Wrong-code limits: 5 a device and 10 a network in 15 minutes, then a 15-minute block.
create or replace function public.svc_signup_blocked(p_keys text[])
returns timestamptz language sql security definer set search_path = '' as $$
  select max(blocked_until) from private.join_blocks
   where key = any (select 'su:' || k from unnest(p_keys) k) and blocked_until > now()
$$;

create or replace function public.svc_signup_failure(p_keys text[])
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare k text; v_key text; v_recent integer; v_limit integer; v_until timestamptz;
begin
  perform private.require_service();
  foreach k in array p_keys loop
    v_key := 'su:' || k;
    v_limit := case when k like 'dev:%' then 5 else 10 end;
    insert into private.join_failures (key) values (v_key);
    select count(*) into v_recent from private.join_failures where key = v_key and failed_at > now() - interval '15 minutes';
    if v_recent >= v_limit then
      insert into private.join_blocks (key, blocked_until) values (v_key, now() + interval '15 minutes')
      on conflict (key) do update set blocked_until = excluded.blocked_until;
      v_until := greatest(coalesce(v_until, now()), now() + interval '15 minutes');
    end if;
  end loop;
  return v_until;
end $$;

-- A valid code becomes a ticket (stored hashed) that the sign-up then uses. Same answer for every
-- kind of wrong code (unknown, used, expired, turned off).
create or replace function public.svc_signup_ticket(p_code text, p_ticket_hash text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare c public.signup_codes;
begin
  perform private.require_service();
  if p_ticket_hash is null or p_ticket_hash !~ '^[0-9a-f]{64}$' then raise exception 'Bad ticket.'; end if;
  select * into c from public.signup_codes where code_hash = private.signup_code_hash(p_code);
  if not found or c.disabled_at is not null or c.expires_at <= now() or c.uses >= c.max_uses then return false; end if;
  delete from private.signup_tickets where expires_at < now() - interval '1 day';
  insert into private.signup_tickets (ticket_hash, code_id) values (p_ticket_hash, c.id);
  return true;
end $$;

-- Before a new auth user: teens and server-made users (role already set) pass straight through.
-- A parent signing up hands in a ticket from a checked invite code; it's used up here. Once
-- "signup_requires_code" is on, a parent sign-up without a valid ticket is refused.
create or replace function private.on_auth_user_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_ticket text; tk private.signup_tickets; c public.signup_codes; v_code uuid;
begin
  if new.email ilike '%@teens.invalid'
     or coalesce(new.raw_app_meta_data ->> 'role', '') <> '' then
    return new;
  end if;
  v_ticket := nullif(new.raw_user_meta_data ->> 'signup_ticket', '');
  if v_ticket is not null then
    new.raw_user_meta_data := new.raw_user_meta_data - 'signup_ticket';
    select * into tk from private.signup_tickets t
     where t.ticket_hash = encode(extensions.digest(v_ticket, 'sha256'), 'hex') for update;
    if found and tk.used_at is null and tk.expires_at > now() then
      select * into c from public.signup_codes where id = tk.code_id for update;
      if found and c.disabled_at is null and c.expires_at > now() and c.uses < c.max_uses then
        update public.signup_codes set uses = uses + 1 where id = c.id;
        update private.signup_tickets set used_at = now() where ticket_hash = tk.ticket_hash;
        v_code := c.id;
      end if;
    end if;
  end if;
  -- Demo parents (made by the demo-login server function, @demo.invalid, which can't receive
  -- email) and accounts added directly in the database are not sign-ups.
  if v_code is null and coalesce(private.setting('signup_requires_code'), 0) = 1
     and session_user = 'supabase_auth_admin' and new.email not ilike '%@demo.invalid' then
    raise exception 'Sign-up needs a valid invite code.' using errcode = '42501';
  end if;
  new.raw_user_meta_data := coalesce(new.raw_user_meta_data, '{}'::jsonb) - 'signup_code_id'
    || case when v_code is not null then jsonb_build_object('signup_code_id', v_code) else '{}'::jsonb end;
  new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb)
    || jsonb_build_object('role', 'parent', 'family_id', gen_random_uuid());
  return new;
end $$;

create or replace function private.on_auth_user_after_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid;
  v_family_name text;
  v_display_name text;
  v_code uuid;
begin
  if coalesce(new.raw_app_meta_data ->> 'role', '') <> 'parent'
     or new.email ilike '%@teens.invalid' then
    return new;
  end if;

  v_family := (new.raw_app_meta_data ->> 'family_id')::uuid;
  v_family_name := left(nullif(btrim(new.raw_user_meta_data ->> 'family_name'), ''), 60);
  v_display_name := left(nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''), 60);
  begin v_code := (new.raw_user_meta_data ->> 'signup_code_id')::uuid; exception when others then v_code := null; end;

  insert into public.families (id, name)
  values (v_family, coalesce(v_family_name, 'My family'));

  insert into public.parents (id, family_id, display_name, consent_at)
  values (new.id, v_family, coalesce(v_display_name, 'Parent'),
          case when (new.raw_user_meta_data ->> 'consent') = 'true' then now() end);

  if v_code is not null and exists (select 1 from public.signup_codes where id = v_code) then
    insert into private.signup_code_uses (code_id, user_id) values (v_code, new.id) on conflict do nothing;
  end if;

  insert into public.audit_log (family_id, actor, action, details)
  values (v_family, new.id, 'parent_signed_up',
          jsonb_build_object('consent', (new.raw_user_meta_data ->> 'consent') = 'true', 'invite_code', v_code is not null));
  return new;
end $$;

-- ================================================================ PIN gate: new money and settings calls
create or replace function private.pin_guarded(p_path text)
returns boolean language sql immutable set search_path = '' as $$
  select p_path = any (array[
    '/rpc/decide_submission', '/rpc/decide_shoutout', '/rpc/decide_module_credit', '/rpc/decide_idea',
    '/rpc/approve_milestone', '/rpc/approve_all', '/rpc/set_task_trusted',
    '/rpc/add_practice_money', '/rpc/invest_now', '/rpc/cancel_order',
    '/rpc/save_steady_plan', '/rpc/save_milestone_plan',
    '/rpc/request_deposit', '/rpc/request_withdrawal', '/rpc/save_nominated_account',
    '/rpc/save_parent_legal', '/rpc/save_teen_legal', '/rpc/save_tfn_choice',
    '/rpc/accept_documents', '/rpc/submit_account_opening'])
$$;

-- ================================================================ grants
do $$
declare f text;
begin
  foreach f in array array[
    'public.owner_families()', 'public.owner_mark_verified(uuid)',
    'public.owner_create_signup_code(integer, integer, text)', 'public.owner_signup_codes()', 'public.owner_disable_signup_code(uuid)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array['public.svc_signup_blocked(text[])', 'public.svc_signup_failure(text[])', 'public.svc_signup_ticket(text, text)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
  foreach f in array array['private.new_signup_code()', 'private.signup_code_hash(text)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;
