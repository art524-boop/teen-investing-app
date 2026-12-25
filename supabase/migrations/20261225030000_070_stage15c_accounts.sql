-- Stage 15c (A2, A3, A4, A5, A6, A8, A9). Getting back in, phones, identity results, turning 18 and new documents.
-- Only adds: the live app keeps working with it applied.

insert into public.app_settings (key, value, note) values
  ('recovery_wait_hours', 72, 'Wait after an authenticator reset is approved by hand, so the parent has time to stop it'),
  ('recovery_hold_hours', 72, 'Money out is paused for this long after an authenticator is replaced'),
  ('recovery_requests', 0, '1 lets a parent without backup codes ask us to replace their authenticator. Needs an email sender: the warning email is what lets the real owner stop it'),
  ('identity_tries_day', 5, 'Identity checks a parent can send in one day'),
  ('identity_months', 0, 'Months until an identity check needs doing again. 0 = never. The licensee decides')
on conflict (key) do nothing;
insert into public.app_settings (key, value, note) values
  ('licensed', 0, '1 once a licence is in place, with "licensed" in app.config.json. While it is 0, the financial services guide stays out of the app and can''t be published')
on conflict (key) do nothing;

-- ------------------------------------------------------------------ signed-in phones
-- A phone that was signed out stops working at once, not when its pass runs out.
create or replace function private.session_live()
returns boolean language sql stable security definer set search_path = '' as $$
  select nullif(auth.jwt() ->> 'session_id', '') is null
      or exists (select 1 from auth.sessions s where s.id = (auth.jwt() ->> 'session_id')::uuid)
$$;
revoke all on function private.session_live() from public, anon, authenticated;

create or replace function hooks.pre_request()
returns void language plpgsql stable security definer set search_path = '' as $$
declare v_path text; v_guarded boolean; v_live boolean;
begin
  -- A fault in this check must never skip the PIN check below it.
  begin
    v_live := private.session_live();
  exception when others then
    raise warning 'pre_request: session check failed (sqlstate %)', sqlstate;
    v_live := true;
  end;
  begin
    v_path := current_setting('request.path', true);
    if v_path = '/rpc/graphql' then
      raise exception using errcode = '42501', message = 'GraphQL is switched off for this app.', hint = 'graphql_off';
    end if;
    v_guarded := v_path is not null and (private.pin_guarded(v_path) or private.pin_guarded_write(v_path, current_setting('request.method', true)));
  exception
    when insufficient_privilege then raise;
    when others then
      raise warning 'pre_request: path check failed (sqlstate %); request allowed', sqlstate;
      return;
  end;
  if not v_live then
    raise exception using errcode = 'PT401', message = 'This phone was logged out. Please log in again.', hint = 'signed_out';
  end if;
  if not v_guarded then return; end if;
  perform private.pin_gate();
end $$;

create table private.known_devices (
  user_id     uuid not null references auth.users(id) on delete cascade,
  device_hash text not null,
  first_at    timestamptz not null default now(),
  last_at     timestamptz not null default now(),
  primary key (user_id, device_hash)
);
alter table private.known_devices enable row level security;
create table private.session_notes (
  session_id uuid primary key references auth.sessions(id) on delete cascade,
  user_id    uuid not null,
  known      boolean not null, -- false = a phone we hadn't seen
  told_at    timestamptz
);
create index session_notes_user on private.session_notes (user_id);
alter table private.session_notes enable row level security;

-- Authenticators we have already told the parent about.
create table private.known_factors (factor_id uuid primary key references auth.mfa_factors(id) on delete cascade, user_id uuid not null);
alter table private.known_factors enable row level security;
insert into private.known_factors (factor_id, user_id) select id, user_id from auth.mfa_factors where status = 'verified';
-- Who has had one before. Setting up the very first is no news; any later one is, even if the old one is gone.
create table private.had_factor (user_id uuid primary key references auth.users(id) on delete cascade);
alter table private.had_factor enable row level security;
insert into private.had_factor (user_id) select distinct user_id from private.known_factors;

-- The app says which phone it is after logging in. Sessions that never say are treated as new phones.
create or replace function public.seen_device(p_device text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_session uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid; v_known boolean; v_first boolean;
begin
  if v_user is null or v_session is null or coalesce(p_device, '') !~* '^[0-9a-f-]{36}$' then return false; end if;
  if private.jwt_role() = 'parent' and coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then return false; end if;
  if not exists (select 1 from auth.sessions where id = v_session and user_id = v_user) then return false; end if;
  -- Logging in with the authenticator after asking for a new one shows it isn't lost, so the request ends.
  if private.jwt_role() = 'parent' then
    update private.recoveries set status = 'stopped', done_at = now() where parent_id = v_user and status in ('asked', 'approved')
       and extract(epoch from asked_at) < (select max((a ->> 'timestamp')::numeric) from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) a where a ->> 'method' = 'totp');
  end if;
  v_first := not exists (select 1 from private.known_devices where user_id = v_user);
  v_known := exists (select 1 from private.known_devices where user_id = v_user and device_hash = private.sha(p_device || v_user));
  insert into private.known_devices (user_id, device_hash) values (v_user, private.sha(p_device || v_user))
    on conflict (user_id, device_hash) do update set last_at = now();
  insert into private.session_notes (session_id, user_id, known) values (v_session, v_user, v_known or v_first) on conflict do nothing;
  return v_known or v_first;
end $$;

-- "New phone" alerts. The phone itself can't switch this off by staying quiet.
create or replace function private.signin_tick()
returns integer language plpgsql security definer set search_path = '' as $$
declare s record; n integer := 0;
begin
  insert into private.session_notes (session_id, user_id, known)
  select x.id, x.user_id, false from auth.sessions x join public.parents p on p.id = x.user_id
   where x.aal = 'aal2' and x.created_at > now() - interval '1 day' and x.created_at < now() - interval '3 minutes'
     and exists (select 1 from private.known_devices k where k.user_id = x.user_id)
  on conflict do nothing;
  for s in select sn.session_id, sn.user_id, p.family_id, f.is_demo from private.session_notes sn join public.parents p on p.id = sn.user_id join public.families f on f.id = p.family_id
            where not sn.known and sn.told_at is null limit 200 loop
    if not s.is_demo then
      perform private.push_enqueue(s.user_id, s.family_id, 'signin', 'New phone or browser logged in', 'If this was you, there is nothing to do. If not, tap to log it out and change your password.', null, '/parent/account/security');
      insert into public.audit_log (family_id, actor, action, details) values (s.family_id, s.user_id, 'new_device', '{}');
    end if;
    update private.session_notes set told_at = now() where session_id = s.session_id;
    n := n + 1;
  end loop;
  for s in with fresh as (insert into private.known_factors (factor_id, user_id) select f.id, f.user_id from auth.mfa_factors f where f.status = 'verified' on conflict do nothing returning factor_id, user_id)
           select x.factor_id, x.user_id, p.family_id, (select count(*) from auth.mfa_factors m where m.user_id = x.user_id and m.status = 'verified') > 1 as more from fresh x join public.parents p on p.id = x.user_id join public.families f on f.id = p.family_id and not f.is_demo
            where exists (select 1 from private.had_factor h where h.user_id = x.user_id)
               or (select count(*) from auth.mfa_factors m where m.user_id = x.user_id and m.status = 'verified') > 1 loop
    if s.more then
      perform private.push_enqueue(s.user_id, s.family_id, 'signin', 'A second authenticator was added', 'If this wasn''t you, tap to remove it and change your password.', null, '/parent/account/security');
    else
      perform private.push_enqueue(s.user_id, s.family_id, 'signin', 'A new authenticator was set up', 'It replaced your old one. If this wasn''t you, contact us from Help straight away.', null, '/help');
    end if;
    insert into public.audit_log (family_id, actor, action, details) values (s.family_id, s.user_id, 'authenticator_added', '{}');
    n := n + 1;
  end loop;
  insert into private.had_factor (user_id) select distinct user_id from private.known_factors on conflict do nothing;
  return n;
end $$;
revoke all on function private.signin_tick() from public, anon, authenticated;

create or replace function private.sessions_of(p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'started_at', s.created_at, 'last_used', greatest(s.updated_at, s.refreshed_at at time zone 'UTC', s.created_at),
           'agent', left(s.user_agent, 300), 'here', s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid,
           'new', coalesce(not n.known and n.told_at > now() - interval '7 days', false)) order by greatest(s.updated_at, s.created_at) desc), '[]'::jsonb)
    from auth.sessions s left join private.session_notes n on n.session_id = s.id
   where s.user_id = p_user and (s.not_after is null or s.not_after > now())
$$;
revoke all on function private.sessions_of(uuid) from public, anon, authenticated;

create or replace function public.my_phones()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_family uuid := private.require_parent();
begin
  return jsonb_build_object('mine', private.sessions_of(auth.uid()),
    'teens', (select coalesce(jsonb_agg(jsonb_build_object('teen_id', t.id, 'nickname', t.nickname, 'phones', private.sessions_of(t.id)) order by t.created_at), '[]'::jsonb)
                from public.teens t where t.family_id = v_family));
end $$;

-- p_session = one phone; null with p_teen = every phone of that teen; both null = every other phone of mine.
create or replace function public.log_out_phone(p_session uuid default null, p_teen uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.require_parent(); n integer;
begin
  if p_teen is not null then perform private.require_my_teen(p_teen); end if;
  delete from auth.sessions s where case
      when p_session is not null then s.id = p_session and s.user_id in (select auth.uid() union select id from public.teens where family_id = v_family)
      when p_teen is not null then s.user_id = p_teen
      else s.user_id = auth.uid() and s.id is distinct from nullif(auth.jwt() ->> 'session_id', '')::uuid end;
  get diagnostics n = row_count;
  if n > 0 then
    perform private.audit(v_family, 'phones_logged_out', null, jsonb_strip_nulls(jsonb_build_object('count', n, 'teen_id', p_teen)));
    if p_teen is null and p_session is null then delete from private.known_devices where user_id = auth.uid() and device_hash <> all (coalesce((select array_agg(device_hash) from (select device_hash from private.known_devices where user_id = auth.uid() order by last_at desc limit 1) x), '{}')); end if;
  end if;
  return public.my_phones();
end $$;
revoke all on function public.seen_device(text), public.my_phones(), public.log_out_phone(uuid, uuid) from public, anon;
grant execute on function public.seen_device(text), public.my_phones(), public.log_out_phone(uuid, uuid) to authenticated;

-- ------------------------------------------------------------------ backup codes and authenticator recovery
create table private.backup_codes (
  parent_id uuid not null references public.parents(id) on delete cascade,
  code_hash text not null,
  made_at   timestamptz not null default now(),
  used_at   timestamptz,
  primary key (parent_id, code_hash)
);
alter table private.backup_codes enable row level security;

create table private.recoveries (
  id          uuid primary key default gen_random_uuid(),
  parent_id   uuid not null references public.parents(id) on delete cascade,
  family_id   uuid not null references public.families(id) on delete cascade,
  status      text not null default 'asked' check (status in ('asked', 'approved', 'done', 'stopped', 'refused')),
  asked_at    timestamptz not null default now(),
  decided_at  timestamptz,
  decided_by  uuid,
  note        text,
  ready_at    timestamptz,
  done_at     timestamptz
);
create unique index recoveries_open on private.recoveries (parent_id) where status in ('asked', 'approved');
create index recoveries_family on private.recoveries (family_id);
alter table private.recoveries enable row level security;

create table private.money_holds (
  family_id uuid primary key references public.families(id) on delete cascade,
  until     timestamptz not null,
  why       text not null
);
alter table private.money_holds enable row level security;
create or replace function private.withdrawal_hold()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_until timestamptz := (select until from private.money_holds where family_id = new.family_id and until > now());
begin
  if v_until is not null then
    raise exception 'Withdrawals are paused until % because your authenticator was replaced. This keeps your money safe if it wasn''t you.', to_char(v_until at time zone 'Australia/Sydney', 'FMHH12:MI am on FMDD FMMonth') using hint = 'recovery_hold';
  end if;
  if exists (select 1 from public.handovers where teen_id = new.teen_id and status = 'started') then
    raise exception 'This account is moving into the young adult''s own name, so money stays in it and moves with it.' using hint = 'handover';
  end if;
  return new;
end $$;
create trigger withdrawals_hold before insert on public.withdrawals for each row execute function private.withdrawal_hold();

create or replace function public.svc_backup_codes_set(p_parent uuid, p_hashes text[])
returns void language plpgsql security definer set search_path = '' as $$
declare v_family uuid := (select family_id from public.parents where id = p_parent);
begin
  perform private.require_service();
  if v_family is null or cardinality(p_hashes) <> 10 then raise exception 'Not valid'; end if;
  delete from private.backup_codes where parent_id = p_parent;
  insert into private.backup_codes (parent_id, code_hash) select p_parent, h from unnest(p_hashes) h;
  insert into public.audit_log (family_id, actor, action, details) values (v_family, p_parent, 'backup_codes_made', '{}');
  perform private.push_enqueue(p_parent, v_family, 'signin', 'New backup codes made', 'Your old backup codes no longer work. If this wasn''t you, tap to check your security.', null, '/parent/account/security');
end $$;

-- 'ok', 'no' or 'limited' (5 tries an hour).
create or replace function public.svc_backup_code_use(p_parent uuid, p_hash text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_key text := 'backup:' || p_parent;
begin
  perform private.require_service();
  if (select count(*) from private.login_tries where key = v_key and at > now() - interval '1 hour') >= 5 then return 'limited'; end if;
  insert into private.login_tries (key) values (v_key);
  update private.backup_codes set used_at = now() where parent_id = p_parent and code_hash = p_hash and used_at is null;
  return case when found then 'ok' else 'no' end;
end $$;

-- Off until the owner turns it on and an email sender is connected.
create or replace function private.recovery_open()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(private.setting('recovery_requests'), 0) = 1 and private.provider('email') <> 'stub' $$;
revoke all on function private.recovery_open() from public, anon, authenticated;

create or replace function public.svc_recovery_ask(p_parent uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v_family uuid := (select family_id from public.parents where id = p_parent);
begin
  perform private.require_service();
  if v_family is null then raise exception 'Not a parent'; end if;
  if not private.recovery_open() then return 'closed'; end if;
  if (select count(*) from private.recoveries where parent_id = p_parent and asked_at > now() - interval '7 days') >= 3 then return 'limited'; end if;
  update private.recoveries set status = 'stopped', done_at = now() where parent_id = p_parent and status = 'approved' and ready_at <= now() - interval '7 days';
  insert into private.recoveries (parent_id, family_id) values (p_parent, v_family) on conflict do nothing;
  if found then
    insert into public.audit_log (family_id, actor, action, details) values (v_family, p_parent, 'recovery_asked', '{}');
    perform private.push_enqueue(p_parent, v_family, 'signin', 'Someone asked to replace your authenticator', 'If this wasn''t you, tap to stop it. Nothing changes until we have checked who asked.', null, '/parent/account/security');
  end if;
  return 'asked';
end $$;

-- True once an approved recovery has waited long enough. The Edge Function then removes the old authenticator.
create or replace function public.svc_recovery_ready(p_parent uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_service();
  return exists (select 1 from private.recoveries where parent_id = p_parent and status = 'approved' and ready_at <= now() and ready_at > now() - interval '7 days');
end $$;

-- After the old authenticator is gone: other phones out, money out paused, parent told.
create or replace function public.svc_authenticator_replaced(p_parent uuid, p_how text, p_keep uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_family uuid := (select family_id from public.parents where id = p_parent); v_until timestamptz := now() + make_interval(hours => greatest(coalesce(private.setting('recovery_hold_hours'), 72), 0)::integer);
begin
  perform private.require_service();
  if v_family is null or p_how not in ('backup_code', 'recovery') then raise exception 'Not valid'; end if;
  delete from auth.sessions where user_id = p_parent and id is distinct from p_keep;
  update private.recoveries set status = case when p_how = 'recovery' then 'done' else 'stopped' end, done_at = now() where parent_id = p_parent and status in ('asked', 'approved');
  insert into private.money_holds (family_id, until, why) values (v_family, v_until, p_how) on conflict (family_id) do update set until = greatest(private.money_holds.until, excluded.until), why = excluded.why;
  insert into public.audit_log (family_id, actor, action, details) values (v_family, p_parent, 'authenticator_replaced', jsonb_build_object('how', p_how));
  perform private.push_enqueue(p_parent, v_family, 'signin', 'Your authenticator was replaced', 'Other phones were logged out and withdrawals are paused for a few days. If this wasn''t you, contact us from Help straight away.', null, '/help');
end $$;

create or replace function public.svc_security_changed(p_parent uuid, p_what text, p_keep uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_family uuid := (select family_id from public.parents where id = p_parent);
begin
  perform private.require_service();
  if v_family is null or p_what not in ('password_changed', 'authenticator_removed') then raise exception 'Not valid'; end if;
  if p_what = 'password_changed' then delete from auth.sessions where user_id = p_parent and id is distinct from p_keep; end if;
  insert into public.audit_log (family_id, actor, action, details) values (v_family, p_parent, p_what, '{}');
  perform private.push_enqueue(p_parent, v_family, 'signin',
    case p_what when 'password_changed' then 'Your password was changed' else 'An authenticator was removed' end,
    'If this wasn''t you, contact us from Help straight away.', null, '/help');
end $$;

-- Readable before the code step, because that is where a parent gets stuck. Only the state, nothing else.
create or replace function public.recovery_state()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r private.recoveries; v_user uuid := auth.uid();
begin
  if v_user is null or private.jwt_role() <> 'parent' then raise exception 'Only a parent can do this.' using errcode = '42501'; end if;
  select * into r from private.recoveries where parent_id = v_user and status in ('asked', 'approved') and coalesce(ready_at, now()) > now() - interval '7 days' order by asked_at desc limit 1;
  return jsonb_build_object('can_ask', private.recovery_open(), 'status', coalesce(r.status, 'none'), 'asked_at', r.asked_at, 'ready_at', r.ready_at,
    'codes_left', (select count(*) from private.backup_codes where parent_id = v_user and used_at is null),
    'codes_made_at', (select max(made_at) from private.backup_codes where parent_id = v_user),
    'hold_until', (select until from private.money_holds h join public.parents p on p.family_id = h.family_id where p.id = v_user and until > now()));
end $$;
create or replace function public.stop_recovery()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.require_parent();
begin
  update private.recoveries set status = 'stopped', decided_at = now(), decided_by = auth.uid() where parent_id = auth.uid() and status in ('asked', 'approved');
  if found then perform private.audit(v_family, 'recovery_stopped', null, '{}'); end if;
  return public.recovery_state();
end $$;
revoke all on function public.recovery_state(), public.stop_recovery(), public.svc_backup_codes_set(uuid, text[]), public.svc_backup_code_use(uuid, text), public.svc_recovery_ask(uuid),
  public.svc_recovery_ready(uuid), public.svc_authenticator_replaced(uuid, text, uuid), public.svc_security_changed(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.recovery_state(), public.stop_recovery() to authenticated;
grant execute on function public.svc_backup_codes_set(uuid, text[]), public.svc_backup_code_use(uuid, text), public.svc_recovery_ask(uuid),
  public.svc_recovery_ready(uuid), public.svc_authenticator_replaced(uuid, text, uuid), public.svc_security_changed(uuid, text, uuid) to service_role;

-- ------------------------------------------------------------------ a second authenticator
-- Once there is one authenticator, another can only be added right after the password and a code
-- from the first were checked. Otherwise a borrowed, unlocked phone could add its own.
create table private.factor_allowed (parent_id uuid primary key references auth.users(id) on delete cascade, at timestamptz not null default now());
alter table private.factor_allowed enable row level security;
create or replace function public.svc_factor_allow(p_parent uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_service();
  insert into private.factor_allowed (parent_id) values (p_parent) on conflict (parent_id) do update set at = now();
end $$;
revoke all on function public.svc_factor_allow(uuid) from public, anon, authenticated;
grant execute on function public.svc_factor_allow(uuid) to service_role;
create or replace function private.second_factor_check()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status::text <> 'verified' or (tg_op = 'UPDATE' and old.status::text = 'verified') then return new; end if;
  if not exists (select 1 from auth.mfa_factors where user_id = new.user_id and status = 'verified' and id <> new.id) then return new; end if;
  delete from private.factor_allowed where parent_id = new.user_id and at > now() - interval '15 minutes';
  if not found then raise exception 'Add an authenticator from Account, Security.' using errcode = '42501'; end if;
  return new;
end $$;
create trigger second_factor_check before insert or update of status on auth.mfa_factors for each row execute function private.second_factor_check();

-- ------------------------------------------------------------------ changing the email
alter table private.email_outbox add column to_email text; -- for an address that no longer belongs to the account, or never had one
create table private.email_changes (
  parent_id uuid primary key references public.parents(id) on delete cascade,
  new_email text not null,
  at        timestamptz not null default now()
);
alter table private.email_changes enable row level security;
create or replace function public.svc_email_change_allow(p_parent uuid, p_email text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_service();
  if exists (select 1 from public.families f join public.parents p on p.family_id = f.id where p.id = p_parent and f.is_demo) then raise exception 'The demo family''s email can''t be changed.'; end if;
  insert into private.email_changes (parent_id, new_email) values (p_parent, lower(p_email)) on conflict (parent_id) do update set new_email = excluded.new_email, at = now();
end $$;
revoke all on function public.svc_email_change_allow(uuid, text) from public, anon, authenticated;
grant execute on function public.svc_email_change_allow(uuid, text) to service_role;

-- A parent's email only changes through the app's own steps (password and code first).
create or replace function private.on_auth_user_email()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_family uuid;
begin
  if coalesce(new.raw_app_meta_data ->> 'role', '') <> 'parent' or session_user <> 'supabase_auth_admin' then return new; end if;
  if coalesce(new.email_change, '') <> '' and new.email_change is distinct from old.email_change
     and not exists (select 1 from private.email_changes c where c.parent_id = new.id and c.new_email = lower(new.email_change) and c.at > now() - interval '15 minutes') then
    raise exception 'Change your email from Account, Security.' using errcode = '42501';
  end if;
  if new.email is distinct from old.email and coalesce(old.email, '') <> '' then
    select family_id into v_family from public.parents where id = new.id;
    insert into public.audit_log (family_id, actor, action, details) values (v_family, new.id, 'email_changed', '{}');
    insert into private.email_outbox (user_id, family_id, kind, subject, body, url, to_email)
    values (new.id, v_family, 'signin', 'Your email was changed', 'The email for your account was changed to a new address. If this wasn''t you, contact us straight away.', '/help', old.email);
    insert into public.notifications (user_id, family_id, kind, grp, title, body, url) values (new.id, v_family, 'signin', 'security', 'Your email was changed', 'You now log in with your new address.', '/parent/account/security');
    delete from private.email_changes where parent_id = new.id;
  end if;
  return new;
end $$;
create trigger on_auth_user_email before update of email, email_change on auth.users for each row execute function private.on_auth_user_email();

-- ------------------------------------------------------------------ identity: every result
alter table public.identity_checks drop constraint identity_checks_status_check;
alter table public.identity_checks add constraint identity_checks_status_check check (status in ('pending', 'review', 'verified', 'needs_more_info', 'failed', 'expired'));
alter table public.identity_checks
  add column needs text check (needs in ('details', 'document')), -- what the parent can do next
  add column expires_on date,
  add column tries integer not null default 0,
  add column tries_day date;
alter table public.parent_legal
  add column other_names text check (char_length(other_names) <= 160), -- a name used before, such as a maiden name
  add column public_role boolean; -- a politically exposed person, asked in plain words

create or replace function private.identity_told()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.status = new.status then return null; end if;
  if tg_op = 'INSERT' and new.status in ('pending', 'verified') then return null; end if;
  if new.status = 'pending' then return null; end if;
  perform private.push_parents(new.family_id, 'identity',
    case new.status when 'verified' then 'Your identity is confirmed' when 'needs_more_info' then 'We need one more thing' when 'failed' then 'We couldn''t confirm your identity'
      when 'expired' then 'Time to check your details again' else 'A person is checking your details' end,
    case new.status when 'verified' then 'You can move money now.' when 'review' then 'This can take a few days. There is nothing you need to do.' else 'Tap to see what to do next.' end,
    null, '/parent/open?step=check');
  return null;
end $$;
create trigger identity_checks_told after insert or update of status on public.identity_checks for each row execute function private.identity_told();

create or replace function private.set_identity(p_family uuid, p_status text, p_reason text, p_needs text, p_method text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_parent uuid := (select id from public.parents where family_id = p_family); v_months integer := coalesce(private.setting('identity_months'), 0)::integer;
begin
  if v_parent is null then raise exception 'This family has no parent account.'; end if;
  insert into public.identity_checks as i (parent_id, family_id, status, method, reason, needs, submitted_at, decided_at, decided_by, expires_on, updated_at)
  values (v_parent, p_family, p_status, p_method, p_reason, p_needs, now(), case when p_status not in ('pending', 'review') then now() end, auth.uid(),
          case when p_status = 'verified' and v_months > 0 then (private.syd_today() + make_interval(months => v_months))::date end, now())
  on conflict (parent_id) do update set status = excluded.status, method = excluded.method, reason = excluded.reason, needs = excluded.needs, decided_at = excluded.decided_at,
    decided_by = excluded.decided_by, expires_on = excluded.expires_on, updated_at = now();
end $$;
revoke all on function private.set_identity(uuid, text, text, text, text) from public, anon, authenticated;

create or replace function private.run_identity_check(p_family uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare pl public.parent_legal; ic public.identity_checks; v_status text; v_reason text; v_needs text; v_tries integer; v_today date := private.syd_today();
begin
  select * into pl from public.parent_legal where family_id = p_family;
  if not found then raise exception 'Add your details first.'; end if;
  if exists (select 1 from public.families f where f.id = p_family and f.is_demo) then return 'verified'; end if;
  select * into ic from public.identity_checks where family_id = p_family;
  v_tries := case when ic.tries_day = v_today then ic.tries else 0 end + 1;
  if v_tries > coalesce(private.setting('identity_tries_day'), 5) then raise exception 'You''ve sent your details several times today. Please try again tomorrow, or contact us from Help.'; end if;
  if p_family is not null and private.is_test_family(p_family) then
    v_status := case lower(pl.legal_last_name) when 'needsinfo' then 'needs_more_info' when 'needsdocument' then 'needs_more_info' when 'failed' then 'failed' when 'review' then 'review' else 'verified' end;
    v_reason := case lower(pl.legal_last_name)
      when 'needsinfo' then 'We couldn''t match your address. Check it and send it again.'
      when 'needsdocument' then 'We need to see an ID document, such as a driver licence or passport.'
      when 'failed' then 'We couldn''t verify your identity with these details. Contact us and we''ll help.' end;
    v_needs := case lower(pl.legal_last_name) when 'needsinfo' then 'details' when 'needsdocument' then 'document' end;
  else
    v_status := 'pending'; -- a real family stays here until a person or the provider answers
  end if;
  insert into public.identity_checks as i (parent_id, family_id, status, method, reason, needs, submitted_at, decided_at, decided_by, tries, tries_day, updated_at)
  values (pl.parent_id, p_family, v_status, 'stub_auto', v_reason, v_needs, now(), case when v_status not in ('pending', 'review') then now() end, null, v_tries, v_today, now())
  on conflict (parent_id) do update
    set status = excluded.status, method = excluded.method, reason = excluded.reason, needs = excluded.needs, submitted_at = excluded.submitted_at,
        decided_at = excluded.decided_at, decided_by = null, tries = excluded.tries, tries_day = excluded.tries_day, expires_on = null, updated_at = now();
  perform private.audit(p_family, 'identity_check', null, jsonb_build_object('status', v_status, 'provider', 'stub'));
  perform private.provider_call('identity', 'identity.check', 'identity:' || pl.parent_id || ':' || v_today || ':' || v_tries, pl.parent_id, '{}');
  return v_status;
end $$;

create or replace function public.retry_identity()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.require_parent();
begin
  perform private.require_recent_auth();
  if not exists (select 1 from public.identity_checks where family_id = v_family and status in ('needs_more_info', 'failed', 'expired')) then return public.account_state(); end if;
  perform private.run_identity_check(v_family);
  return public.account_state();
end $$;
revoke all on function public.retry_identity() from public, anon;
grant execute on function public.retry_identity() to authenticated;
insert into private.pin_guarded_calls (path) values ('/rpc/retry_identity');

-- What changed in the legal details: which part and which fields, never the old or new words.
create table private.legal_changes (
  id        bigint generated always as identity primary key,
  family_id uuid not null references public.families(id) on delete cascade,
  part      text not null check (part in ('parent', 'teen')),
  fields    text[] not null,
  at        timestamptz not null default now()
);
create index legal_changes_family on private.legal_changes (family_id, id desc);
alter table private.legal_changes enable row level security;
create or replace function private.note_legal_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_fields text[]; v_part text := case tg_table_name when 'teen_legal' then 'teen' else 'parent' end;
begin
  select array_agg(k order by k) into v_fields from jsonb_object_keys(to_jsonb(new)) k
   where k not in ('updated_at', 'created_at', 'family_id', 'parent_id', 'teen_id', 'tfn_choice', 'tfn_choice_at', 'relationship') and to_jsonb(new) -> k is distinct from to_jsonb(old) -> k;
  if v_fields is null then return null; end if;
  insert into private.legal_changes (family_id, part, fields) values (new.family_id, v_part, v_fields);
  if old.family_id = new.family_id then
    perform private.push_parents(new.family_id, 'identity', case v_part when 'teen' then 'Your teen''s legal details changed' else 'Your legal details changed' end,
      'If this wasn''t you, contact us from Help straight away.', null, '/parent/account/investing');
    if v_part = 'teen' and v_fields && array['legal_first_name', 'legal_last_name', 'date_of_birth'] and exists (select 1 from public.identity_checks where family_id = new.family_id) then
      perform private.run_identity_check(new.family_id);
    end if;
  end if;
  return null;
end $$;
create trigger parent_legal_changed after update on public.parent_legal for each row execute function private.note_legal_change();
create trigger teen_legal_changed after update on public.teen_legal for each row execute function private.note_legal_change();

-- The two extra questions are optional, so older app versions still work.
create or replace function private.legal_extras()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('app.legal_extras', true) is distinct from '' and current_setting('app.legal_extras', true) is not null then
    new.other_names := private.clean_text(current_setting('app.legal_extras', true)::jsonb ->> 'other_names', 160);
    new.public_role := (current_setting('app.legal_extras', true)::jsonb ->> 'public_role')::boolean;
  end if;
  return new;
end $$;
create trigger parent_legal_extras before insert or update on public.parent_legal for each row execute function private.legal_extras();
create or replace function public.save_parent_details(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  if p ->> 'public_role' is null then raise exception 'Tell us whether you hold, or have held, an important public role.'; end if;
  perform set_config('app.legal_extras', jsonb_build_object('other_names', p ->> 'other_names', 'public_role', p ->> 'public_role')::text, true);
  r := public.save_parent_legal(p);
  perform set_config('app.legal_extras', '', true);
  return r;
end $$;
revoke all on function public.save_parent_details(jsonb) from public, anon;
grant execute on function public.save_parent_details(jsonb) to authenticated;
insert into private.pin_guarded_calls (path) values ('/rpc/save_parent_details');

-- ------------------------------------------------------------------ new versions of legal documents
alter table public.legal_documents
  add column changes text check (char_length(changes) <= 4000), -- "what changed", in plain words
  add column effective_on date; -- null = at once
-- The newest version of each kind decides whether that kind is accepted. The financial services guide is a licensee's
-- document, so nobody is asked for it until a licence is in place.
create or replace function private.docs_to_accept()
returns setof public.legal_documents language sql stable set search_path = '' as $$
  select * from (select distinct on (kind) * from public.legal_documents order by kind, version desc) d
   where d.needs_acceptance and (d.kind <> 'fsg' or coalesce(private.setting('licensed'), 0) = 1)
$$;
create or replace function private.docs_due(p_family uuid)
returns setof public.legal_documents language sql stable security definer set search_path = '' as $$
  select d.* from private.docs_to_accept() d
   where coalesce(d.effective_on, (d.published_at at time zone 'Australia/Sydney')::date) <= private.syd_today()
     and not exists (select 1 from public.document_acceptances a where a.family_id = p_family and a.document_id = d.id)
     and exists (select 1 from public.document_acceptances a join public.legal_documents o on o.id = a.document_id where a.family_id = p_family and o.kind = d.kind)
     and not exists (select 1 from public.families f where f.id = p_family and f.is_demo)
$$;
revoke all on function private.docs_due(uuid) from public, anon, authenticated;

create or replace function public.docs_state()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_family uuid := private.require_parent();
begin
  if exists (select 1 from public.families where id = v_family and is_demo) then return jsonb_build_object('due', '[]'::jsonb, 'coming', '[]'::jsonb, 'accepted', '[]'::jsonb); end if;
  return jsonb_build_object(
    'due', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'kind', d.kind, 'version', d.version, 'title', d.title, 'changes', d.changes, 'from', d.effective_on) order by d.kind), '[]'::jsonb) from private.docs_due(v_family) d),
    'coming', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'kind', d.kind, 'version', d.version, 'title', d.title, 'changes', d.changes, 'from', d.effective_on) order by d.effective_on), '[]'::jsonb)
                 from private.docs_to_accept() d where d.effective_on > private.syd_today() and not exists (select 1 from public.document_acceptances a where a.family_id = v_family and a.document_id = d.id)
                  and exists (select 1 from public.document_acceptances a join public.legal_documents o on o.id = a.document_id where a.family_id = v_family and o.kind = d.kind)),
    'accepted', (select coalesce(jsonb_agg(jsonb_build_object('kind', d.kind, 'version', d.version, 'title', d.title, 'at', a.accepted_at) order by a.accepted_at desc), '[]'::jsonb)
                   from public.document_acceptances a join public.legal_documents d on d.id = a.document_id where a.family_id = v_family));
end $$;
revoke all on function public.docs_state() from public, anon;
grant execute on function public.docs_state() to authenticated;

-- New investing waits for the new documents. Taking money out never does.
create or replace function private.place_order(p_teen uuid, p_kind text, p_lines jsonb, p_key text, p_level integer default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_total numeric; v_bad text;
begin
  select sum((x->>'amount')::numeric) into v_total from jsonb_array_elements(p_lines) x;
  -- A fund that is closed to new money can still be sold, and can still take its own distributions.
  if p_kind in ('now', 'steady', 'milestone') then
    if exists (select 1 from private.docs_due((select family_id from public.teens where id = p_teen))) then
      raise exception 'Our documents have changed. Please read what''s new before you invest again.' using hint = 'accept_documents';
    end if;
    select string_agg(e.short_name, ', ') into v_bad from jsonb_array_elements(p_lines) x join public.etfs e on e.code = x->>'etf_code' where e.status in ('closed_to_new', 'closed');
    if v_bad is not null then raise exception '% isn''t taking new money. Choose another fund.', v_bad using hint = 'fund_closed'; end if;
  end if;
  insert into public.orders (teen_id, kind, amount, fee, placed_at, placed_by, milestone_level, idempotency_key)
  values (p_teen, p_kind, v_total, private.order_fee(v_total, p_kind), public.app_now(), auth.uid(), p_level, p_key)
  returning id into v_id;
  insert into public.order_lines (order_id, teen_id, etf_code, amount, sell_units)
  select v_id, p_teen, x->>'etf_code', (x->>'amount')::numeric, (x->>'sell_units')::numeric from jsonb_array_elements(p_lines) x;
  perform private.broker_submit(v_id);
  return v_id;
end $$;

create or replace function private.steady_plan_run(p_plan uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare p public.plans; v_today date := private.syd_today(); v_due date; v_old uuid; v_bank boolean; v_docs boolean;
begin
  select * into p from public.plans where id = p_plan and kind = 'steady' and active and (next_due <= v_today or retry_on <= v_today) for update skip locked;
  if not found then return false; end if;
  v_bank := exists (select 1 from public.nominated_accounts where family_id = p.family_id) or exists (select 1 from public.families f where f.id = p.family_id and f.is_demo);
  v_docs := exists (select 1 from private.docs_due(p.family_id));
  if v_docs or not v_bank then
    -- There is nowhere to collect from yet, or new documents to read first. The parent is told once; nothing is recorded as paid.
    while p.next_due <= v_today loop p.next_due := private.next_due(p.next_due, p.frequency, p.due_day); end loop;
    if p.paused_reason is distinct from (case when v_docs then 'needs_documents' else 'needs_bank' end) then
      if v_docs then perform private.push_parents(p.family_id, 'steady', 'Steady plan is waiting for you', 'Our documents have changed. Read what''s new so the plan can carry on.', null, '/parent/documents');
      else perform private.push_parents(p.family_id, 'steady', 'Steady plan needs your bank account', 'Add your bank account so the plan can collect its payments.', null, '/parent/invest/money'); end if;
    end if;
    update public.plans set next_due = p.next_due, paused_reason = case when v_docs then 'needs_documents' else 'needs_bank' end where id = p.id;
    return true;
  end if;
  if p.paused_reason in ('needs_bank', 'needs_documents') then update public.plans set paused_reason = null where id = p.id; end if;
  perform set_config('app.steady_run', 'on', true);
  if p.retry_on <= v_today then
    v_old := p.retry_deposit;
    update public.plans set retry_on = null, retry_deposit = null where id = p.id;
    perform private.steady_deposit(p, v_today, 'steady:' || p.id || ':retry:' || v_old, v_old);
    select * into p from public.plans where id = p_plan for update;
  end if;
  while p.active and p.next_due <= v_today loop
    v_due := p.next_due;
    p.next_due := private.next_due(p.next_due, p.frequency, p.due_day);
    update public.plans set next_due = p.next_due where id = p.id;
    perform private.steady_deposit(p, v_due, 'steady:' || p.id || ':' || v_due);
    select active into p.active from public.plans where id = p.id;
  end loop;
  perform set_config('app.steady_run', '', true);
  perform private.steady_invest(p.teen_id);
  return true;
end $$;

create or replace function private.steady_invest(p_teen uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare p public.plans; w public.wallets; v_lines jsonb; v_order uuid;
begin
  select * into p from public.plans where teen_id = p_teen and kind = 'steady' for update;
  if not found or not p.active then return null; end if;
  if exists (select 1 from private.docs_due(p.family_id)) then return null; end if;
  select * into w from public.wallets where teen_id = p_teen for update;
  if w.steady_cash < p.auto_amount or private.split_problem(p.etf_split, w.steady_cash) <> '' then return null; end if;
  if exists (select 1 from jsonb_object_keys(p.etf_split) k join public.etfs e on e.code = k where e.status in ('closed_to_new', 'closed')) then return null; end if;
  update public.wallets set steady_cash = 0, updated_at = now() where teen_id = p_teen;
  select jsonb_agg(jsonb_build_object('etf_code', etf_code, 'amount', amount)) into v_lines from private.split_lines(p.etf_split, w.steady_cash);
  -- One investment per day at most, and never the same day's money twice.
  v_order := private.place_order(p_teen, 'steady', v_lines, 'steady:' || p.id || ':' || private.syd_today() || ':' || (
    select count(*) from public.orders where teen_id = p_teen and kind = 'steady'));
  insert into public.audit_log (family_id, actor, action, amount, details)
  values (p.family_id, null, 'steady_auto_invest', w.steady_cash, jsonb_build_object('teen_id', p_teen, 'order_id', v_order, 'split', p.etf_split));
  return v_order;
end $$;

alter table public.plans drop constraint plans_paused_reason_check;
alter table public.plans add constraint plans_paused_reason_check check (paused_reason in ('payment_failed', 'agreement', 'needs_bank', 'needs_documents', 'closing', 'own_name'));

-- ------------------------------------------------------------------ turning 18
-- The age shown follows the birth date once we have it. Older app versions still accept 13 to 17 when a teen is added.
alter table public.teens drop constraint teens_age_band_check;
alter table public.teens add constraint teens_age_band_check check (age_band between 13 and 25);
alter table public.teen_legal drop constraint if exists teen_legal_relationship_check;
alter table public.teen_legal add constraint teen_legal_relationship_check check (relationship in ('parent', 'legal_guardian', 'self'));
alter table public.families add column own_name boolean not null default false; -- a young adult who took over their own account

create table private.birthday_notices (
  teen_id uuid not null references public.teens(id) on delete cascade,
  step    text not null,
  at      timestamptz not null default now(),
  primary key (teen_id, step)
);
alter table private.birthday_notices enable row level security;

create table public.handovers (
  id          uuid primary key default gen_random_uuid(),
  teen_id     uuid not null references public.teens(id) on delete cascade,
  family_id   uuid not null references public.families(id) on delete cascade, -- the parent's family
  new_family  uuid references public.families(id) on delete cascade,
  new_parent  uuid references auth.users(id) on delete cascade, -- the young adult's own login
  status      text not null default 'started' check (status in ('started', 'done', 'stopped')),
  share       boolean not null default false, -- the young adult lets their parent keep looking (value only)
  started_at  timestamptz not null default now(),
  done_at     timestamptz
);
create unique index handovers_open on public.handovers (teen_id) where status in ('started', 'done');
create index handovers_family on public.handovers (family_id);
create index handovers_new_family on public.handovers (new_family);
create index handovers_new_parent on public.handovers (new_parent);
alter table public.handovers enable row level security;
create policy handovers_people on public.handovers for select to authenticated using (
  ((select private.is_teen()) and teen_id = (select auth.uid()))
  or ((select private.is_parent()) and (family_id = (select private.jwt_family_id()) or new_family = (select private.jwt_family_id()))));
grant select on public.handovers to authenticated;
-- An account can't be closed while the young adult is taking it over.
create or replace function private.closure_waits()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.handovers where family_id = new.family_id and status = 'started' and (new.teen_id is null or teen_id = new.teen_id)) then
    raise exception 'This account is moving into the young adult''s own name. You can close yours after that.' using hint = 'handover';
  end if;
  return new;
end $$;
revoke all on function private.closure_waits() from public, anon, authenticated;
create trigger closures_wait before insert on public.closures for each row execute function private.closure_waits();
grant select, insert, update, delete on public.handovers to service_role;

create or replace function private.birthday_tick()
returns integer language plpgsql security definer set search_path = '' as $$
declare t record; v_today date := private.syd_today(); v_step text; n integer := 0; v_name text; v_when text;
begin
  update public.teens x set age_band = least(greatest(private.age_on(l.date_of_birth, v_today), 13), 25)
    from public.teen_legal l where l.teen_id = x.id and x.age_band is distinct from least(greatest(private.age_on(l.date_of_birth, v_today), 13), 25);
  for t in select x.id, x.family_id, x.nickname, l.date_of_birth, (l.date_of_birth + interval '18 years')::date as day18
             from public.teens x join public.teen_legal l on l.teen_id = x.id join public.families f on f.id = x.family_id
            where not f.own_name and l.date_of_birth <= (v_today + interval '6 months' - interval '18 years')::date
              and not exists (select 1 from public.handovers h where h.teen_id = x.id and h.status in ('started', 'done')) loop
    v_step := case when v_today >= t.day18 + 31 then 'after:' || to_char(v_today, 'YYYY-MM') when v_today >= t.day18 then 'day'
                   when v_today >= t.day18 - interval '1 month' then '1' when v_today >= t.day18 - interval '3 months' then '3' else '6' end;
    insert into private.birthday_notices (teen_id, step) values (t.id, v_step) on conflict do nothing;
    if not found then continue; end if;
    n := n + 1; v_name := t.nickname; v_when := to_char(t.day18, 'FMDD FMMonth');
    if v_today >= t.day18 then
      perform private.push_parents(t.family_id, 'birthday', v_name || ' can now hold this account', 'It belongs to ' || v_name || '. It moves into their name once they set up their own login. Nothing is sold.', null, '/parent/account/own-name');
      perform private.push_enqueue(t.id, t.family_id, 'birthday', 'This account can move into your name', 'You''re 18, so you can set up your own login. Nothing is sold, and your garden stays.', null, '/teen/me/own-name');
    else
      perform private.push_parents(t.family_id, 'birthday', v_name || ' turns 18 on ' || v_when, 'From then, the account can move into ' || v_name || '''s own name. Tap to see how it works.', null, '/parent/account/own-name');
      perform private.push_enqueue(t.id, t.family_id, 'birthday', 'Your investments, in your name', 'From ' || v_when || ' you can take over this account yourself. Tap to see how it works.', null, '/teen/me/own-name');
    end if;
  end loop;
  return n;
end $$;
revoke all on function private.birthday_tick() from public, anon, authenticated;

-- The person taking over must be the teen the account was opened for: the same legal name and birth date.
create or replace function private.handover_same_person(p_teen uuid, p_family uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.teen_legal t join public.parent_legal p on p.family_id = p_family
    where t.teen_id = p_teen and p.date_of_birth = t.date_of_birth
      and lower(btrim(p.legal_first_name)) = lower(btrim(t.legal_first_name)) and lower(btrim(p.legal_last_name)) = lower(btrim(t.legal_last_name)))
$$;
revoke all on function private.handover_same_person(uuid, uuid) from public, anon, authenticated;

-- The teen's legal name and birth date decide when the account can move, and to whom. So a parent can't change them alone
-- once the account is set up or used, once the teen is 18, or once the move has started. A real mistake goes through Help:
-- we look, choose "Fix their details" for the family, and the parent types the right ones.
create or replace function private.teen_details_locked(p_teen uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.teen_legal l left join public.identity_checks i on i.family_id = l.family_id
    where l.teen_id = p_teen
      and not coalesce(i.status = 'needs_more_info' and i.needs = 'details' and i.method = 'owner_manual', false)
      and (private.age_on(l.date_of_birth, private.syd_today()) >= 18
        or coalesce(i.status in ('pending', 'review', 'verified', 'expired'), false)
        or exists (select 1 from public.orders o where o.teen_id = p_teen) or exists (select 1 from public.deposits d where d.teen_id = p_teen)
        or exists (select 1 from public.handovers h where h.teen_id = p_teen and h.status in ('started', 'done'))))
$$;
revoke all on function private.teen_details_locked(uuid) from public, anon, authenticated;
create or replace function public.save_teen_legal(p_teen uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := private.require_my_teen(p_teen);
  v_first text := private.clean_text(p ->> 'legal_first_name', 60);
  v_last text := private.clean_text(p ->> 'legal_last_name', 60);
  v_dob date;
  v_rel text := p ->> 'relationship';
  v_age integer;
  old public.teen_legal;
  v_known boolean;
  v_changed boolean;
begin
  perform private.require_recent_auth();
  begin v_dob := (p ->> 'date_of_birth')::date; exception when others then v_dob := null; end;
  if v_first is null or v_last is null then raise exception 'Enter your teen''s first and last name as they appear on their ID.'; end if;
  if v_dob is null then raise exception 'Enter your teen''s date of birth.'; end if;
  select * into old from public.teen_legal where teen_id = p_teen for update;
  v_known := found;
  v_changed := v_known and (v_first, v_last, v_dob) is distinct from (old.legal_first_name, old.legal_last_name, old.date_of_birth);
  if v_changed and private.teen_details_locked(p_teen) then
    raise exception 'Your teen''s name and birth date can''t be changed here any more. If something is wrong, ask us from Help and we''ll fix it with you.' using hint = 'teen_locked';
  end if;
  v_age := private.age_on(v_dob, private.syd_today());
  -- Someone already 18 stays as they are, and a mistake we agreed to fix can be put right after the birthday too.
  if v_age >= 18 and not (v_known and private.age_on(old.date_of_birth, private.syd_today()) >= 18) and not (v_changed and exists (
      select 1 from public.identity_checks i where i.family_id = v_family and i.status = 'needs_more_info' and i.needs = 'details' and i.method = 'owner_manual')) then
    raise exception 'This account is for a teen under 18. At 18 they can open an account in their own name.';
  end if;
  if v_age < 13 then raise exception 'Teen accounts are for ages 13 to 17.'; end if;
  if v_age > 25 then raise exception 'Check your teen''s date of birth.'; end if;
  if v_rel is null or v_rel not in ('parent', 'legal_guardian') then raise exception 'Choose how you are related to your teen.'; end if;
  insert into public.teen_legal as tl (teen_id, family_id, legal_first_name, legal_last_name, date_of_birth, relationship, updated_at)
  values (p_teen, v_family, v_first, v_last, v_dob, v_rel, now())
  on conflict (teen_id) do update set legal_first_name = excluded.legal_first_name, legal_last_name = excluded.legal_last_name,
    date_of_birth = excluded.date_of_birth, relationship = excluded.relationship, updated_at = now();
  perform private.audit(v_family, 'account_details_saved', null, jsonb_build_object('part', 'teen', 'teen_id', p_teen));
  if v_changed then
    perform private.push_enqueue(p_teen, v_family, 'birthday', 'Your account details were changed', 'Your parent changed your legal name or birth date. If you didn''t expect it, ask us from Help.', null, '/teen/me/own-name');
  end if;
  return public.account_state();
end $$;

-- What is done and what is left, for all three people who can look.
create or replace function private.handover_steps(p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'login', h.new_parent is not null,
    'email', exists (select 1 from auth.users u where u.id = h.new_parent and u.email_confirmed_at is not null),
    'authenticator', exists (select 1 from auth.mfa_factors m where m.user_id = h.new_parent and m.status = 'verified'),
    'identity', h.new_family is not null and private.family_verified(h.new_family) and private.handover_same_person(h.teen_id, h.new_family),
    'documents', h.new_family is not null and not exists (select 1 from private.docs_to_accept() d where not exists (select 1 from public.document_acceptances a where a.family_id = h.new_family and a.document_id = d.id)),
    'bank', exists (select 1 from public.nominated_accounts n where n.family_id = h.new_family))
    from public.handovers h where h.id = p_id
$$;
create or replace function private.handover_waits(p_teen uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.orders where teen_id = p_teen and status in ('waiting', 'submitted', 'part_filled'))
      or exists (select 1 from public.settlements where teen_id = p_teen and settled_at is null)
      or exists (select 1 from public.deposits where teen_id = p_teen and status in ('requested', 'pending'))
      or exists (select 1 from public.withdrawals where teen_id = p_teen and status in ('requested', 'pending'))
$$;
revoke all on function private.handover_steps(uuid), private.handover_waits(uuid) from public, anon, authenticated;

create or replace function public.handover_state(p_teen uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare h public.handovers; v_teen uuid; v_day date; v_nick text; v_as text;
begin
  if private.is_teen() then v_teen := auth.uid(); v_as := 'teen';
  elsif private.is_parent() then
    select * into h from public.handovers where new_family = private.jwt_family_id() and status <> 'stopped' order by started_at desc limit 1;
    if found and p_teen is null then v_teen := h.teen_id; v_as := 'new_owner'; else
      perform private.require_my_teen(p_teen); v_teen := p_teen; v_as := 'parent'; end if;
  else raise exception 'Please log in again.' using errcode = '42501'; end if;
  select * into h from public.handovers where teen_id = v_teen and status in ('started', 'done') limit 1;
  select nickname into v_nick from public.teens where id = v_teen;
  select (date_of_birth + interval '18 years')::date into v_day from public.teen_legal where teen_id = v_teen;
  return jsonb_build_object('as', v_as, 'nickname', v_nick, 'day18', v_day, 'can_start', v_day is not null and v_day <= private.syd_today(),
    'status', coalesce(h.status, 'none'), 'steps', case when h.id is null then null else private.handover_steps(h.id) end,
    'waiting_on_money', h.id is not null and private.handover_waits(v_teen), 'share', coalesce(h.share, false), 'done_at', h.done_at,
    'details_differ', h.new_family is not null and private.family_verified(h.new_family) and not private.handover_same_person(v_teen, h.new_family));
end $$;

-- The young adult's new login, made by the server function after it checked them.
create or replace function public.svc_handover_begin(p_teen uuid, p_email text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_family uuid; v_id uuid; h public.handovers;
begin
  perform private.require_service();
  select t.family_id into v_family from public.teens t join public.teen_legal l on l.teen_id = t.id join public.families f on f.id = t.family_id
   where t.id = p_teen and not f.is_demo and private.age_on(l.date_of_birth, private.syd_today()) >= 18;
  if v_family is null then raise exception 'You can do this from your 18th birthday.'; end if;
  select * into h from public.handovers where teen_id = p_teen and status in ('started', 'done');
  if (select count(*) from private.login_tries where key = 'own:' || p_teen and at > now() - interval '1 hour') >= 5 then raise exception 'You''ve tried a few times. Please wait an hour, or ask us for help.'; end if;
  insert into private.login_tries (key) values ('own:' || p_teen);
  if h.new_parent is not null then
    if exists (select 1 from auth.users where id = h.new_parent and email_confirmed_at is not null) then raise exception 'You already have a login. Use it to carry on.'; end if;
    -- The email was never confirmed (a typo, perhaps): that login goes, and they start again.
    update public.handovers set new_parent = null, new_family = null where id = h.id;
    perform private.delete_family(h.new_family);
    delete from auth.users where id = h.new_parent;
  end if;
  if h.id is null then
    insert into public.handovers (teen_id, family_id) values (p_teen, v_family) returning id into v_id;
    insert into public.audit_log (family_id, actor, action, details) values (v_family, p_teen, 'own_name_started', jsonb_build_object('teen_id', p_teen));
    perform private.push_parents(v_family, 'birthday', (select nickname from public.teens where id = p_teen) || ' started moving the account', 'It moves into their own name once they finish their set-up. You don''t need to do anything.', null, '/parent/account/own-name');
  else v_id := h.id; end if;
  insert into private.demo_signup_allow (email) values (lower(p_email)) on conflict (email) do update set created_at = now(); -- no invite code needed
  return v_id;
end $$;
create or replace function public.svc_handover_login(p_id uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_service();
  -- Only a login this request just made. An address someone else is part-way through signing up with is left alone.
  if not exists (select 1 from auth.users where id = p_user and email_confirmed_at is null and created_at > now() - interval '1 minute') then raise exception 'Not valid'; end if;
  update public.handovers set new_parent = p_user, new_family = (select family_id from public.parents where id = p_user) where id = p_id and new_parent is null;
  if not found then raise exception 'Not valid'; end if;
  update public.families set own_name = true where id = (select family_id from public.parents where id = p_user);
  -- The parents' tour and first-steps list start with adding a teen, which isn't what they came for.
  insert into public.tour_progress (user_id, tour, step, status) values (p_user, 'parent', 6, 'finished') on conflict (user_id) do nothing;
end $$;
revoke all on function public.svc_handover_begin(uuid, text), public.svc_handover_login(uuid, uuid) from public, anon, authenticated;
grant execute on function public.svc_handover_begin(uuid, text), public.svc_handover_login(uuid, uuid) to service_role;

-- Everything that belongs to the teen moves to the new family. Nothing is sold and nothing is rewritten.
create or replace function private.handover_finish(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare h public.handovers; c record; v_old text; v_nick text; pr public.notification_prefs;
begin
  select * into h from public.handovers where id = p_id and status = 'started' for update;
  if not found or h.new_family is null then return false; end if;
  if exists (select 1 from jsonb_each(private.handover_steps(p_id)) s where s.value <> 'true'::jsonb) or private.handover_waits(h.teen_id) then return false; end if;
  -- The parent's own freeze is for money leaving the account. It doesn't hold this back, because the account is the teen's. Ours does.
  if exists (select 1 from public.money_freezes where family_id = h.family_id and by_owner and lifted_at is null) or exists (select 1 from private.money_holds where family_id in (h.family_id, h.new_family) and until > now()) then return false; end if;
  perform 1 from public.wallets where teen_id = h.teen_id for update;
  select nickname into v_nick from public.teens where id = h.teen_id;
  -- The old bank arrangement ends: it was the parent's account.
  update public.plans set active = false, next_due = null, retry_on = null, retry_deposit = null, paused_reason = 'own_name', updated_at = now() where teen_id = h.teen_id and kind = 'steady' and active;
  update public.payto_agreements set status = 'cancelled', status_reason = 'The account moved into the young adult''s own name.', ended_at = now() where teen_id = h.teen_id and status in ('awaiting', 'active', 'paused');
  perform private.keep_records(h.family_id, h.teen_id); -- the parent's own record of the years they were trustee
  update public.teens set family_id = h.new_family where id = h.teen_id;
  for c in select k.table_schema s, k.table_name t from information_schema.columns k join information_schema.tables b on b.table_schema = k.table_schema and b.table_name = k.table_name and b.table_type = 'BASE TABLE'
            where k.table_schema in ('public', 'private') and k.column_name in ('teen_id', 'family_id') and k.table_name not in ('handovers', 'demo_visits', 'invites') group by 1, 2 having count(*) = 2 loop
    execute format('update %I.%I set family_id = $1 where teen_id = $2 and family_id is distinct from $1', c.s, c.t) using h.new_family, h.teen_id;
  end loop;
  update public.teen_legal set relationship = 'self' where teen_id = h.teen_id;
  update public.notifications set family_id = h.new_family where user_id = h.teen_id;
  -- The parent may know the garden's old PIN or hold an unused invite code. Neither works any more; the new owner sets a new PIN.
  delete from public.invites where teen_id = h.teen_id;
  update auth.users set encrypted_password = '' where id = h.teen_id;
  -- Alerts for the phone are switched on again at the next log-in; the choices are kept.
  delete from public.push_subscriptions where user_id = h.teen_id;
  select * into pr from public.notification_prefs where user_id = h.teen_id;
  if found then
    v_old := current_setting('request.jwt.claims', true);
    perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
    delete from public.notification_prefs where user_id = h.teen_id;
    pr.family_id := h.new_family;
    insert into public.notification_prefs select pr.*;
    perform set_config('request.jwt.claims', coalesce(v_old, ''), true);
  end if;
  -- The history goes with them. The parent's copy stays, because the log is never changed.
  insert into public.audit_log (family_id, actor, action, amount, details, created_at)
  select h.new_family, l.actor, l.action, l.amount, l.details, l.created_at from public.audit_log l where l.family_id = h.family_id and l.details ->> 'teen_id' = h.teen_id::text order by l.id;
  update auth.users set raw_app_meta_data = raw_app_meta_data || jsonb_build_object('family_id', h.new_family) where id = h.teen_id;
  delete from auth.sessions where user_id = h.teen_id;
  update public.handovers set status = 'done', done_at = now() where id = p_id;
  insert into public.audit_log (family_id, actor, action, details) values (h.family_id, null, 'own_name_done', jsonb_build_object('teen_id', h.teen_id)), (h.new_family, null, 'own_name_done', jsonb_build_object('teen_id', h.teen_id));
  perform private.push_parents(h.family_id, 'birthday', v_nick || '''s account is now in their own name', 'You no longer control it or see inside it. Need a record from your years as trustee? Ask us from Help.', null, '/parent/account/own-name');
  perform private.push_parents(h.new_family, 'birthday', 'It''s yours', 'Your investments and history are now in your own name. Nothing was sold. Set a new PIN to open your garden.', null, '/parent/teens');
  return true;
end $$;
-- What a parent left half done can't hold the move back for good: a withdrawal their own freeze stopped goes back to the
-- cash account, and a payment asked for more than a day ago that never started is dropped. No money moves. Only the
-- built-in stand-in for a bank is stopped here; a real provider is asked and answers.
create or replace function private.handover_unblock(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare h public.handovers; r record;
begin
  select * into h from public.handovers where id = p_id and status = 'started';
  if not found or exists (select 1 from jsonb_each(private.handover_steps(p_id)) s where s.value <> 'true'::jsonb) then return; end if;
  if exists (select 1 from public.money_freezes where family_id = h.family_id and by_owner and lifted_at is null) then return; end if;
  if private.frozen(h.family_id) then
    for r in select id from public.withdrawals where teen_id = h.teen_id and status in ('requested', 'pending') and provider = 'stub' and hold is null loop
      perform private.finish_withdrawal(r.id, false, 'Stopped because the account is moving into the young adult''s own name. The money is back in the cash account.');
    end loop;
  end if;
  for r in select id, amount from public.deposits where teen_id = h.teen_id and status = 'requested' and provider = 'stub' and bank_cleared_at is null and requested_at < now() - interval '1 day' loop
    update public.deposits set status = 'failed', failed_at = now(), fail_reason = 'Stopped because the account is moving into the young adult''s own name. No money moved.' where id = r.id;
    insert into public.audit_log (family_id, action, amount, details) values (h.family_id, 'deposit_failed', r.amount, jsonb_build_object('teen_id', h.teen_id, 'deposit_id', r.id, 'reason', 'own_name'));
  end loop;
end $$;
revoke all on function private.handover_unblock(uuid) from public, anon, authenticated;
create or replace function private.handover_tick()
returns integer language plpgsql security definer set search_path = '' as $$
declare h record; n integer := 0; v_err text;
begin
  for h in select id from public.handovers where status = 'started' and new_family is not null and not private.job_item_resting('own_name', id::text) limit 50 loop
    begin
      perform private.handover_unblock(h.id);
      if private.handover_finish(h.id) then n := n + 1; end if;
    exception when others then
      get stacked diagnostics v_err = message_text;
      perform private.job_item_failed('own_name', h.id::text, sqlstate || ' ' || v_err);
    end;
  end loop;
  return n;
end $$;
revoke all on function private.handover_finish(uuid), private.handover_tick() from public, anon, authenticated;

create or replace function public.share_with_parent(p_on boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  update public.handovers set share = coalesce(p_on, false) where new_family = private.require_parent() and status in ('started', 'done');
  if not found then raise exception 'There is no account to share.'; end if;
  perform private.audit(private.jwt_family_id(), case when p_on then 'sharing_on' else 'sharing_off' end, null, '{}');
  return public.handover_state();
end $$;
-- What a parent still sees when their grown-up child chose to share: the total and nothing else.
create or replace function public.shared_with_me()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_family uuid := private.require_parent();
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('nickname', t.nickname, 'moved_on', h.done_at, 'value',
            case when h.share then (select x.value from private.value_at(t.id, private.syd_today()) x) end)), '[]'::jsonb)
    from public.handovers h join public.teens t on t.id = h.teen_id where h.family_id = v_family and h.status = 'done');
end $$;
revoke all on function public.handover_state(uuid), public.share_with_parent(boolean), public.shared_with_me() from public, anon;
grant execute on function public.handover_state(uuid), public.share_with_parent(boolean), public.shared_with_me() to authenticated;

create or replace function private.account_name(p_teen uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select case when tl.relationship = 'self' then tl.legal_first_name || ' ' || tl.legal_last_name
                 else pl.legal_first_name || ' ' || pl.legal_last_name || ' ATF ' || tl.legal_first_name || ' ' || tl.legal_last_name end
       from public.teen_legal tl join public.parent_legal pl on pl.family_id = tl.family_id
      where tl.teen_id = p_teen),
    (select p.display_name || ' ATF ' || t.nickname
       from public.teens t join public.families f on f.id = t.family_id and f.is_demo
       join public.parents p on p.family_id = t.family_id
      where t.id = p_teen))
$$;

-- The account screens also show what the identity check still needs, and the two extra answers.
create or replace function public.account_state()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_family uuid := private.require_parent();
  v_demo boolean;
  v_parent uuid := auth.uid();
  pl public.parent_legal;
  ic public.identity_checks;
  na public.nominated_accounts;
  v_missing text[];
begin
  select coalesce(f.is_demo, false) into v_demo from public.families f where f.id = v_family;
  select * into pl from public.parent_legal where family_id = v_family;
  select * into ic from public.identity_checks where family_id = v_family;
  select * into na from public.nominated_accounts where family_id = v_family;
  v_missing := private.account_missing(v_family);
  return jsonb_build_object(
    'demo', v_demo,
    'complete', cardinality(v_missing) = 0,
    'missing', to_jsonb(v_missing),
    'identity', case when v_demo then 'verified' else coalesce(ic.status, 'not_started') end,
    'identity_reason', ic.reason,
    'identity_method', ic.method,
    'identity_needs', ic.needs,
    'own_name', (select own_name from public.families where id = v_family),
    'identity_at', coalesce(ic.decided_at, ic.submitted_at),
    'parent', case when pl.parent_id is null then null else jsonb_build_object(
        'legal_first_name', pl.legal_first_name, 'legal_middle_names', pl.legal_middle_names, 'legal_last_name', pl.legal_last_name,
        'date_of_birth', pl.date_of_birth, 'address_line1', pl.address_line1, 'address_line2', pl.address_line2,
        'suburb', pl.suburb, 'state', pl.state, 'postcode', pl.postcode, 'mobile', pl.mobile,
        'tax_resident_au', pl.tax_resident_au, 'other_tax_countries', pl.other_tax_countries,
        'other_names', pl.other_names, 'public_role', pl.public_role) end,
    'teens', (select coalesce(jsonb_agg(jsonb_build_object(
        'teen_id', t.id, 'nickname', t.nickname, 'legal_first_name', l.legal_first_name, 'legal_last_name', l.legal_last_name,
        'date_of_birth', l.date_of_birth, 'relationship', l.relationship, 'tfn_choice', l.tfn_choice, 'locked', private.teen_details_locked(t.id),
        'account_name', private.account_name(t.id),
        'reference', 'TI' || private.family_code(v_family) || upper(left(md5(t.id::text), 3))) order by t.created_at), '[]'::jsonb)
       from public.teens t left join public.teen_legal l on l.teen_id = t.id where t.family_id = v_family),
    'documents', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', d.id, 'kind', d.kind, 'version', d.version, 'title', d.title, 'summary', d.summary,
        'accepted_at', (select a.accepted_at from public.document_acceptances a where a.document_id = d.id and a.parent_id = v_parent))
        order by array_position(array['fsg', 'advice_warning', 'terms', 'privacy'], d.kind)), '[]'::jsonb)
       from private.docs_to_accept() d),
    'bank', case when na.family_id is null then null else jsonb_build_object(
        'account_name', na.account_name, 'bsb', na.bsb, 'account_last3', na.account_last3) end
  );
end $$;

-- Setting up means every kind of document was accepted once. A newer version is asked for on its own (docs_due).
create or replace function private.account_missing(p_family uuid)
returns text[] language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from public.families f where f.id = p_family and f.is_demo) then '{}'::text[] else
    array_remove(array[
      case when not exists (select 1 from public.parent_legal where family_id = p_family) then 'you' end,
      case when exists (select 1 from public.teens t where t.family_id = p_family
                         and not exists (select 1 from public.teen_legal l where l.teen_id = t.id)) then 'teen' end,
      case when exists (select 1 from public.teens t where t.family_id = p_family
                         and not exists (select 1 from public.teen_legal l where l.teen_id = t.id and l.tfn_choice is not null)) then 'tfn' end,
      case when exists (select 1 from private.docs_to_accept() d
                         where not exists (select 1 from public.document_acceptances a join public.legal_documents o on o.id = a.document_id
                                            where o.kind = d.kind and a.family_id = p_family)) then 'documents' end,
      case when not exists (select 1 from public.identity_checks where family_id = p_family) then 'submit' end
    ], null) end
$$;
