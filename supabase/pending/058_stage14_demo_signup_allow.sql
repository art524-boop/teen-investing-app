-- PENDING: not applied yet. Waits for Yesh to approve the Supabase prompt; then it moves to supabase/migrations/ with its version.
-- Stage 14, go-live review fix (follows 057). Additive and harmless to live 0.9.1.
--
-- Supabase Auth rewrites app_metadata after it inserts a user made with the admin API, which
-- wiped the role and family the sign-up trigger had added. So the demo-login server function
-- no longer marks demo parents through app_metadata. Instead, right before it makes a demo
-- parent, it allows that one address (svc_demo_allow_signup, service key only). The sign-up
-- trigger lets an @demo.invalid address through without an invite code only if it was allowed
-- in the last 10 minutes, and uses the allowance up.
create table if not exists private.demo_signup_allow (
  email text primary key,
  created_at timestamptz not null default now()
);
alter table private.demo_signup_allow enable row level security;
revoke all on private.demo_signup_allow from public, anon, authenticated;

create or replace function public.svc_demo_allow_signup(p_email text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_email is null or lower(p_email) !~ '^[a-z0-9._-]+@demo\.invalid$' then
    raise exception 'Only demo addresses can be allowed.';
  end if;
  delete from private.demo_signup_allow where created_at < now() - interval '1 day';
  insert into private.demo_signup_allow (email) values (lower(p_email))
  on conflict (email) do update set created_at = now();
end $$;
revoke all on function public.svc_demo_allow_signup(text) from public, anon, authenticated;
grant execute on function public.svc_demo_allow_signup(text) to service_role;

create or replace function private.on_auth_user_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_ticket text; tk private.signup_tickets; c public.signup_codes; v_code uuid; v_demo boolean := false;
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
  if v_code is null and coalesce(private.setting('signup_requires_code'), 0) = 1
     and session_user = 'supabase_auth_admin' then
    -- A demo parent made by the demo-login server function, which allowed this address just before.
    delete from private.demo_signup_allow a
     where a.email = lower(new.email) and a.created_at > now() - interval '10 minutes'
    returning true into v_demo;
    if not coalesce(v_demo, false) then
      raise exception 'Sign-up needs a valid invite code.' using errcode = '42501';
    end if;
  end if;
  new.raw_user_meta_data := coalesce(new.raw_user_meta_data, '{}'::jsonb) - 'signup_code_id'
    || case when v_code is not null then jsonb_build_object('signup_code_id', v_code) else '{}'::jsonb end;
  new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb)
    || jsonb_build_object('role', 'parent', 'family_id', gen_random_uuid());
  return new;
end $$;
