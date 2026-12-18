-- Stage 13 Part F: parent PIN.
--
-- A parent sets a 6-digit PIN per phone after a full log-in. The PIN is checked only inside the
-- parent-pin Edge Function (keyed hash with PARENT_PIN_SECRET); the database keeps the hash and the
-- unlock time of each sign-in session. Money and approval calls need an unlock in the last
-- 5 minutes (or a full log-in in the last 5 minutes).
--
-- Live-safe: the check only applies to a parent who has set a PIN on at least one phone, which only
-- the 0.9.0 app can do. Every other parent (and every 0.8.x phone) works exactly as before.

create table if not exists public.parent_pins (
  id           uuid primary key default gen_random_uuid(),
  parent_id    uuid not null references auth.users (id) on delete cascade,
  family_id    uuid not null references public.families (id) on delete cascade,
  device_id    text not null check (device_id ~ '^[A-Za-z0-9_-]{16,64}$'),
  pin_hash     text not null,
  failures     integer not null default 0,
  disabled_at  timestamptz,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  unique (parent_id, device_id)
);
alter table public.parent_pins enable row level security;   -- no policies: the Edge Function only

create table if not exists public.parent_unlocks (
  session_id   uuid primary key,
  parent_id    uuid not null references auth.users (id) on delete cascade,
  device_id    text not null,
  unlocked_at  timestamptz not null default now()
);
create index if not exists parent_unlocks_parent on public.parent_unlocks (parent_id);
alter table public.parent_unlocks enable row level security; -- no policies: the Edge Function only

-- True when the signed-in parent may move money or approve right now.
create or replace function private.parent_unlocked()
returns boolean language sql stable security definer set search_path = '' as $$
  select
    -- no PIN set on any phone: nothing extra to check (0.8.x phones, and new parents)
    not exists (select 1 from public.parent_pins p where p.parent_id = auth.uid() and p.disabled_at is null)
    -- this sign-in session was unlocked with its phone's PIN in the last 5 minutes
    or exists (select 1 from public.parent_unlocks u
                where u.session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid
                  and u.parent_id = auth.uid()
                  and u.unlocked_at > now() - interval '5 minutes')
    -- or a full log-in (authenticator code) in the last 5 minutes
    or coalesce((select max((a ->> 'timestamp')::bigint) from jsonb_array_elements(
                   case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end) a
                 where a ->> 'method' in ('totp', 'mfa/totp')), 0) > extract(epoch from now()) - 300
$$;

-- Money and approval calls that need a recent unlock.
create or replace function private.pin_guarded(p_path text)
returns boolean language sql immutable set search_path = '' as $$
  select p_path = any (array[
    '/rpc/decide_submission', '/rpc/decide_shoutout', '/rpc/decide_module_credit', '/rpc/decide_idea',
    '/rpc/approve_milestone', '/rpc/approve_all', '/rpc/set_task_trusted',
    '/rpc/add_practice_money', '/rpc/invest_now', '/rpc/cancel_order',
    '/rpc/save_steady_plan', '/rpc/save_milestone_plan'])
$$;

-- PostgREST runs this before every request (pgrst.db_pre_request). It only acts on a signed-in
-- parent calling one of the guarded functions; for everything else it returns straight away. Its
-- own failures never block a request, except the deliberate "enter your PIN" refusal.
create schema if not exists hooks;
grant usage on schema hooks to anon, authenticated, service_role;

create or replace function hooks.pre_request()
returns void language plpgsql stable security definer set search_path = '' as $$
declare v_path text; v_ok boolean := true;
begin
  begin
    v_path := current_setting('request.path', true);
    if v_path is null or not private.pin_guarded(v_path) then return; end if;
    if coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'parent' then return; end if;
    v_ok := private.parent_unlocked();
  exception when others then
    return;
  end;
  if not v_ok then
    raise exception 'Enter your parent PIN to do this.' using errcode = '42501', hint = 'pin_required';
  end if;
end $$;
grant execute on function hooks.pre_request() to anon, authenticated, service_role;

-- "Lock parent side": this session's unlock no longer counts.
create or replace function public.lock_parent_side()
returns void language sql security definer set search_path = '' as $$
  update public.parent_unlocks set unlocked_at = 'epoch'
   where session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid and parent_id = auth.uid()
$$;
grant execute on function public.lock_parent_side() to authenticated;

-- Does this parent have a PIN anywhere (so the app should lock), and is this session unlocked?
create or replace function public.parent_pin_state()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'any_pin', exists (select 1 from public.parent_pins p where p.parent_id = auth.uid() and p.disabled_at is null),
    'unlocked', private.parent_unlocked())
$$;
grant execute on function public.parent_pin_state() to authenticated;

-- ------------------------------------------------------------------ push-dispatch helpers (Part E)
-- Claims a batch of waiting pushes (so two runs never send the same one) with the devices to send
-- them to. Service role only.
create or replace function public.svc_push_claim(p_limit integer default 100)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  perform private.require_service();
  with c as (
    select id from public.push_outbox
     where sent_at is null and attempts < 5 and (result is distinct from 'sending' or created_at < now() - interval '2 minutes')
     order by id limit greatest(1, least(p_limit, 500)) for update skip locked),
  u as (
    update public.push_outbox o set attempts = o.attempts + 1, result = 'sending'
      from c where o.id = c.id
    returning o.id, o.user_id, o.kind, o.title, o.body, o.url)
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'kind', u.kind, 'title', u.title, 'body', u.body, 'url', u.url,
           'subs', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
                               from public.push_subscriptions s where s.user_id = u.user_id and s.failures < 20), '[]'::jsonb))), '[]'::jsonb)
    into v from u;
  return v;
end $$;

-- Records what happened: sent rows, devices that worked, devices that are gone (deleted) or failing.
create or replace function public.svc_push_finish(p_sent bigint[], p_failed bigint[], p_ok_subs uuid[], p_gone_subs uuid[], p_bad_subs uuid[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_service();
  update public.push_outbox set sent_at = now(), result = 'sent' where id = any (coalesce(p_sent, '{}'));
  update public.push_outbox set result = 'failed' where id = any (coalesce(p_failed, '{}'));
  update public.push_subscriptions set last_ok_at = now(), failures = 0 where id = any (coalesce(p_ok_subs, '{}'));
  update public.push_subscriptions set failures = 999 where id = any (coalesce(p_gone_subs, '{}'));  -- gone for good
  update public.push_subscriptions set failures = failures + 1 where id = any (coalesce(p_bad_subs, '{}'));
end $$;
grant execute on function public.svc_push_claim(integer) to service_role;
grant execute on function public.svc_push_finish(bigint[], bigint[], uuid[], uuid[], uuid[]) to service_role;

-- Save this phone's push subscription for the signed-in person. One browser has one subscription,
-- so if someone else on this phone had it, it moves to the person signed in now.
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_platform text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.jwt_family_id();
begin
  if auth.uid() is null or v_family is null then raise exception 'Please log in again.' using errcode = '42501'; end if;
  if private.jwt_family_is_demo() then raise exception 'Notifications are off in the demo family.'; end if;
  if p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000 then raise exception 'That notification address is not valid.'; end if;
  insert into public.push_subscriptions (user_id, family_id, endpoint, p256dh, auth, platform)
  values (auth.uid(), v_family, p_endpoint, p_p256dh, p_auth, left(p_platform, 40))
  on conflict (endpoint) do update set user_id = auth.uid(), family_id = v_family, p256dh = excluded.p256dh,
    auth = excluded.auth, platform = excluded.platform, failures = 0, created_at = now();
end $$;
-- Turning notifications off on this phone: the subscription is marked dead (never sent to again).
create or replace function public.remove_push_subscription(p_endpoint text)
returns void language sql security definer set search_path = '' as $$
  update public.push_subscriptions set failures = 999 where endpoint = p_endpoint and user_id = auth.uid()
$$;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;
grant execute on function public.remove_push_subscription(text) to authenticated;

-- Only live devices count (a device turned off or gone is marked failures = 999).
create or replace function private.push_enqueue(p_user uuid, p_family uuid, p_kind text, p_title text,
                                                p_body text, p_body_amount text, p_url text)
returns void language plpgsql security definer set search_path = '' as $$
declare pr public.notification_prefs;
begin
  if p_user is null or not exists (select 1 from public.push_subscriptions where user_id = p_user and failures < 20) then return; end if;
  select * into pr from public.notification_prefs where user_id = p_user;
  if pr.user_id is not null and p_kind = any (pr.off) then return; end if;
  insert into public.push_outbox (user_id, family_id, kind, title, body, url)
  values (p_user, p_family, p_kind, left(p_title, 80),
          left(case when coalesce(pr.show_amounts, false) and p_body_amount is not null then p_body_amount else p_body end, 180),
          coalesce(p_url, '/'));
exception when others then
  null; -- a push problem must never stop the change that caused it
end $$;
