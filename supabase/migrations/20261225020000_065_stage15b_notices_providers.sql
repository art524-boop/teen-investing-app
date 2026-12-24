-- Stage 15b (C3, M18). Additive: the live app keeps working on this.
--   1. A notification centre: every alert is kept in the app first, then sent as push (and email
--      for security and money), with quiet hours and a delivery record.
--   2. The provider layer: which provider each job uses, every request sent, every reply received.

-- ------------------------------------------------------------------ 1. notifications
create table private.notice_kinds (
  kind   text primary key,
  grp    text not null check (grp in ('security', 'money', 'family')),
  email  boolean not null default false, -- also emailed to a parent
  keep   boolean not null default false  -- can't be switched off: it always reaches the app (and email)
);
insert into private.notice_kinds (kind, grp, email, keep) values
  ('task_done', 'family', false, false), ('idea', 'family', false, false), ('shoutout', 'family', false, false),
  ('milestone', 'family', false, false), ('approved', 'family', false, false), ('not_yet', 'family', false, false),
  ('milestone_approved', 'family', false, false), ('planted', 'family', false, false), ('weekly', 'family', false, false),
  ('deposit', 'money', true, true), ('withdrawal', 'money', true, true), ('order', 'money', true, true),
  ('steady', 'money', true, true), ('distribution', 'money', false, false), ('statement', 'money', true, false),
  ('sale', 'money', true, true), ('agreement', 'money', true, true), ('close', 'money', true, true),
  ('bank', 'security', true, true), ('freeze', 'security', true, true), ('signin', 'security', true, true),
  ('pin', 'security', true, true), ('identity', 'security', true, true), ('terms', 'security', true, true),
  ('support', 'family', true, false), ('birthday', 'family', true, false);
alter table private.notice_kinds enable row level security;

create table public.notifications (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  family_id  uuid not null references public.families(id) on delete cascade,
  kind       text not null,
  grp        text not null default 'family' check (grp in ('security', 'money', 'family')),
  title      text not null,
  body       text not null,
  url        text not null default '/',
  created_at timestamptz not null default now(),
  read_at    timestamptz
);
create index notifications_user on public.notifications (user_id, id desc);
create index notifications_family on public.notifications (family_id);
alter table public.notifications enable row level security;
create policy notifications_own on public.notifications for select to authenticated using (user_id = (select auth.uid()));
grant select on public.notifications to authenticated;
grant select, insert, update, delete on public.notifications to service_role;
alter publication supabase_realtime add table public.notifications;

create or replace function public.read_notifications(p_ids bigint[] default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  update public.notifications set read_at = now()
   where user_id = auth.uid() and read_at is null and (p_ids is null or id = any (p_ids));
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.read_notifications(bigint[]) from public, anon;
grant execute on function public.read_notifications(bigint[]) to authenticated;

-- Quiet hours are for push only. Security alerts still come through at once.
alter table public.notification_prefs
  add column quiet_from smallint check (quiet_from between 0 and 23),
  add column quiet_to   smallint check (quiet_to between 0 and 23),
  add constraint notification_prefs_quiet check ((quiet_from is null) = (quiet_to is null));
alter table public.push_outbox add column send_after timestamptz;

create table private.email_outbox (
  id         bigint generated always as identity primary key,
  user_id    uuid references auth.users(id) on delete cascade,
  family_id  uuid references public.families(id) on delete cascade,
  kind       text not null,
  subject    text not null,
  body       text not null,
  url        text,
  created_at timestamptz not null default now(),
  sent_at    timestamptz,
  attempts   integer not null default 0,
  next_try_at timestamptz not null default now(),
  result     text
);
create index email_outbox_due on private.email_outbox (next_try_at) where sent_at is null;
create index email_outbox_user on private.email_outbox (user_id);
create index email_outbox_family on private.email_outbox (family_id);
alter table private.email_outbox enable row level security;

create or replace function private.quiet_until(p_user uuid)
returns timestamptz language plpgsql stable security definer set search_path = '' as $$
declare pr public.notification_prefs; l timestamp := private.syd_now(); h integer; quiet boolean; until timestamp;
begin
  select * into pr from public.notification_prefs where user_id = p_user;
  if pr.quiet_from is null or pr.quiet_from = pr.quiet_to then return null; end if;
  h := extract(hour from l);
  quiet := case when pr.quiet_from < pr.quiet_to then h >= pr.quiet_from and h < pr.quiet_to
                else h >= pr.quiet_from or h < pr.quiet_to end;
  if not quiet then return null; end if;
  until := l::date + make_interval(hours => pr.quiet_to);
  if until <= l then until := until + interval '1 day'; end if;
  return until at time zone 'Australia/Sydney';
end $$;
revoke all on function private.quiet_until(uuid) from public, anon, authenticated;

-- Every alert already goes through push_enqueue, so the notification centre starts here.
create or replace function private.push_enqueue(p_user uuid, p_family uuid, p_kind text, p_title text, p_body text, p_body_amount text, p_url text)
returns void language plpgsql security definer set search_path = '' as $$
declare pr public.notification_prefs; k private.notice_kinds; v_off boolean; v_parent boolean;
begin
  if p_user is null then return; end if;
  -- The demo story writes months of history in one go: none of it is news.
  if nullif(current_setting('app.story_now', true), '') is not null then return; end if;
  select * into k from private.notice_kinds where kind = p_kind;
  select * into pr from public.notification_prefs where user_id = p_user;
  v_off := pr.user_id is not null and p_kind = any (pr.off);
  if v_off and not coalesce(k.keep, false) then return; end if;
  insert into public.notifications (user_id, family_id, kind, grp, title, body, url)
  values (p_user, p_family, p_kind, coalesce(k.grp, 'family'), left(p_title, 80), left(coalesce(p_body_amount, p_body), 240), coalesce(p_url, '/'));
  select exists (select 1 from public.parents where id = p_user) into v_parent;
  if coalesce(k.email, false) and v_parent and not exists (select 1 from public.families where id = p_family and is_demo) then
    insert into private.email_outbox (user_id, family_id, kind, subject, body, url)
    values (p_user, p_family, p_kind, left(p_title, 120), p_body, coalesce(p_url, '/'));
  end if;
  if v_off or not exists (select 1 from public.push_subscriptions where user_id = p_user and failures < 20) then return; end if;
  insert into public.push_outbox (user_id, family_id, kind, title, body, url, send_after)
  values (p_user, p_family, p_kind, left(p_title, 80),
          left(case when coalesce(pr.show_amounts, false) and p_body_amount is not null then p_body_amount else p_body end, 180),
          coalesce(p_url, '/'), case when coalesce(k.grp, 'family') <> 'security' then private.quiet_until(p_user) end);
exception when others then
  null; -- an alert problem must never stop the change that caused it
end $$;

create or replace function public.svc_push_claim(p_limit integer default 100)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  perform private.require_service();
  with c as (
    select id from public.push_outbox
     where sent_at is null and attempts < 5 and (send_after is null or send_after <= now())
       and (result is distinct from 'sending' or created_at < now() - interval '2 minutes')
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

-- What a parent sees when they ask "did it reach me?"
create or replace function public.notice_deliveries(p_limit integer default 20)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.at desc), '[]'::jsonb) from (
    select 'push' as via, o.title, o.created_at as at, o.sent_at,
           case when o.sent_at is not null then 'sent' when o.attempts >= 5 then 'failed' else 'waiting' end as status
      from public.push_outbox o where o.user_id = auth.uid()
    union all
    select 'email', e.subject, e.created_at, e.sent_at,
           case when e.sent_at is not null then 'sent' when e.attempts >= 5 then 'failed' else 'waiting' end
      from private.email_outbox e where e.user_id = auth.uid()
     order by at desc limit least(greatest(coalesce(p_limit, 20), 1), 50)) x
$$;
revoke all on function public.notice_deliveries(integer) from public, anon;
grant execute on function public.notice_deliveries(integer) to authenticated;

-- ------------------------------------------------------------------ 2. providers
create table private.providers (
  kind       text primary key check (kind in ('payments', 'identity', 'broker', 'prices', 'email', 'documents')),
  provider   text not null default 'stub',
  live       boolean not null default false,
  keys_ready boolean not null default false, -- set by the server once its keys are present, never by a person
  updated_at timestamptz not null default now(),
  -- A real provider never starts without its keys, and the stand-in is never called live.
  constraint providers_keys check (not live or (keys_ready and provider <> 'stub'))
);
insert into private.providers (kind) values ('payments'), ('identity'), ('broker'), ('prices'), ('email'), ('documents');
alter table private.providers enable row level security;

create or replace function private.provider(p_kind text)
returns text language sql stable security definer set search_path = '' as $$
  select case when p.live then p.provider else 'stub' end from private.providers p where p.kind = p_kind
$$;
revoke all on function private.provider(text) from public, anon, authenticated;

-- Every request the app sends to a provider. The key makes a repeat harmless.
create table private.provider_calls (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null references private.providers(kind),
  provider     text not null,
  action       text not null,
  key          text not null,
  subject_id   uuid,
  request      jsonb not null default '{}'::jsonb,
  status       text not null default 'queued' check (status in ('queued', 'sent', 'accepted', 'done', 'failed')),
  provider_ref text,
  attempts     integer not null default 0,
  next_try_at  timestamptz not null default now(),
  last_error   text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (kind, key)
);
create index provider_calls_open on private.provider_calls (kind, next_try_at) where status in ('queued', 'sent');
create index provider_calls_subject on private.provider_calls (subject_id);
alter table private.provider_calls enable row level security;

-- Every reply or webhook, kept as it came. The provider's own event id makes a repeat harmless.
create table private.provider_events (
  id          bigint generated always as identity primary key,
  kind        text not null references private.providers(kind),
  event_id    text not null check (char_length(event_id) between 4 and 200),
  type        text not null,
  subject_id  uuid,
  payload     jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now(),
  applied_at  timestamptz,
  result      text,
  unique (kind, event_id)
);
create index provider_events_subject on private.provider_events (subject_id);
alter table private.provider_events enable row level security;

create or replace function private.provider_call(p_kind text, p_action text, p_key text, p_subject uuid, p_request jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  insert into private.provider_calls (kind, provider, action, key, subject_id, request)
  values (p_kind, private.provider(p_kind), p_action, p_key, p_subject, coalesce(p_request, '{}'::jsonb))
  on conflict (kind, key) do nothing returning id into v;
  if v is null then select id into v from private.provider_calls where kind = p_kind and key = p_key; end if;
  return v;
end $$;
revoke all on function private.provider_call(text, text, text, uuid, jsonb) from public, anon, authenticated;
