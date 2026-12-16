-- Stage 13 Part E (push notifications, approve all, trusted tasks, weekly summary) and Part G
-- (slow-open timeline in app_errors).
--
-- The live app (0.8.x) shares this database, so everything here is additive:
--   * push only reaches devices that subscribed (only 0.9.0 can subscribe);
--   * a task is only "trusted" through set_task_trusted (only 0.9.0 calls it);
--   * every push trigger swallows its own errors, so a push problem can never stop an approval.

-- ------------------------------------------------------------------ pg_net (cron → push-dispatch)
create extension if not exists pg_net;

-- ------------------------------------------------------------------ trusted tasks
alter table public.tasks add column if not exists trusted boolean not null default false;
alter table public.tasks add column if not exists trusted_by uuid references auth.users (id) on delete set null;

-- Only set_task_trusted may change trusted / trusted_by (it sets app.in_trust).
create or replace function private.guard_task_trusted()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('app.in_trust', true), '') = 'on' then return new; end if;
  if tg_op = 'INSERT' then
    new.trusted := false; new.trusted_by := null;
  elsif new.trusted is distinct from old.trusted or new.trusted_by is distinct from old.trusted_by then
    new.trusted := old.trusted; new.trusted_by := old.trusted_by;
  end if;
  return new;
end $$;
create or replace trigger tasks_guard_trusted before insert or update on public.tasks
  for each row execute function private.guard_task_trusted();

create or replace function public.set_task_trusted(p_task uuid, p_trusted boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := private.require_parent();
  t record;
begin
  select * into t from public.tasks where id = p_task and family_id = v_family for update;
  if not found then raise exception 'That task was not found.'; end if;
  if t.trusted = coalesce(p_trusted, false) then return jsonb_build_object('ok', true, 'trusted', t.trusted); end if;
  perform set_config('app.in_trust', 'on', true);
  perform set_config('app.in_decision', 'on', true); -- not a "task edited" entry: logged below instead
  update public.tasks set trusted = coalesce(p_trusted, false),
         trusted_by = case when coalesce(p_trusted, false) then auth.uid() else null end
   where id = p_task;
  insert into public.audit_log (family_id, actor, action, amount, details)
  values (v_family, auth.uid(), case when p_trusted then 'task_trusted' else 'task_untrusted' end, t.credits,
          jsonb_build_object('task_id', t.id, 'teen_id', t.teen_id, 'title', t.title));
  return jsonb_build_object('ok', true, 'trusted', coalesce(p_trusted, false));
end $$;
grant execute on function public.set_task_trusted(uuid, boolean) to authenticated;

-- A submission for a trusted task approves itself (same rows as a parent approval, so it shows in
-- Activity and the audit log; the approver is the parent who trusted the task).
create or replace function private.auto_approve_trusted()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  t record;
begin
  select * into t from public.tasks where id = new.task_id;
  if not found or not t.trusted or new.decision <> 'pending' then return null; end if;
  perform set_config('app.in_decision', 'on', true);
  update public.task_submissions
     set decision = 'approved', credits_given = t.credits, decided_at = now(), decided_by = t.trusted_by
   where id = new.id;
  if t.credits > 0 then
    insert into public.credit_ledger (teen_id, change, reason, source_type, source_id)
    values (new.teen_id, t.credits, 'Task: ' || t.title, 'task', new.id);
  end if;
  update public.tasks
     set status = case when status = 'archived' then 'archived' else 'done' end,
         reopen_at = case when repeats = 'weekly' then private.next_sydney_week() else null end
   where id = t.id;
  insert into public.audit_log (family_id, actor, action, amount, details)
  values (t.family_id, t.trusted_by, 'task_approved', t.credits,
          jsonb_build_object('task_id', t.id, 'submission_id', new.id, 'teen_id', new.teen_id, 'title', t.title,
                             'trusted', true));
  perform set_config('app.in_decision', '', true);
  return null;
end $$;
create or replace trigger task_submissions_trusted after insert on public.task_submissions
  for each row execute function private.auto_approve_trusted();

-- ------------------------------------------------------------------ approve all
-- Approves exactly the submissions the parent saw (ids), so the total shown before confirming is
-- the total paid. Already-decided ones are skipped.
create or replace function public.approve_all(p_ids uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := private.require_parent();
  v_id uuid; r jsonb; n integer := 0; c integer := 0; v_credits integer;
begin
  if p_ids is null or cardinality(p_ids) = 0 then return jsonb_build_object('ok', true, 'approved', 0, 'credits', 0); end if;
  if cardinality(p_ids) > 200 then raise exception 'Too many at once.'; end if;
  foreach v_id in array p_ids loop
    r := public.decide_submission(v_id, 'approve', null);
    if not coalesce((r ->> 'already_decided')::boolean, false) then
      select credits_given into v_credits from public.task_submissions where id = v_id;
      n := n + 1; c := c + coalesce(v_credits, 0);
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'approved', n, 'credits', c);
end $$;
grant execute on function public.approve_all(uuid[]) to authenticated;

-- ------------------------------------------------------------------ push: subscriptions, settings, outbox
create table if not exists public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  family_id   uuid not null references public.families (id) on delete cascade,
  endpoint    text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh      text not null check (char_length(p256dh) between 20 and 200),
  auth        text not null check (char_length(auth) between 8 and 100),
  platform    text check (char_length(platform) <= 40),
  created_at  timestamptz not null default now(),
  last_ok_at  timestamptz,
  failures    integer not null default 0
);
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;

create table if not exists public.notification_prefs (
  user_id       uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  family_id     uuid not null references public.families (id) on delete cascade,
  off           text[] not null default '{}',      -- kinds turned off
  show_amounts  boolean not null default false,    -- dollar amounts on the lock screen
  updated_at    timestamptz not null default now()
);
alter table public.notification_prefs enable row level security;

create table if not exists public.push_outbox (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  family_id   uuid not null references public.families (id) on delete cascade,
  kind        text not null,
  title       text not null,
  body        text not null,
  url         text not null default '/',
  created_at  timestamptz not null default now(),
  sent_at     timestamptz,
  attempts    integer not null default 0,
  result      text
);
create index if not exists push_outbox_unsent on public.push_outbox (created_at) where sent_at is null;
alter table public.push_outbox enable row level security;   -- no policies: server only

-- The family on a subscription / settings row always comes from the caller's sign-in.
create or replace function private.set_family_from_jwt()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.family_id := private.jwt_family_id();
  new.user_id := auth.uid();
  if new.family_id is null or new.user_id is null then raise exception 'Please log in again.' using errcode = '42501'; end if;
  return new;
end $$;
create or replace trigger push_subscriptions_family before insert or update on public.push_subscriptions
  for each row execute function private.set_family_from_jwt();
create or replace trigger notification_prefs_family before insert or update on public.notification_prefs
  for each row execute function private.set_family_from_jwt();

-- Own rows only. Demo families can't subscribe (a demo visitor must never get pushes about other
-- visitors' actions in the shared demo).
create or replace function private.jwt_family_is_demo()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select is_demo from public.families where id = private.jwt_family_id()), true)
$$;
create policy push_subscriptions_own on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and not (select private.jwt_family_is_demo()));
create policy notification_prefs_own on public.notification_prefs for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.push_subscriptions, public.notification_prefs to authenticated;

-- Queue one push for one person, if they have a device subscribed and that kind is on.
create or replace function private.push_enqueue(p_user uuid, p_family uuid, p_kind text, p_title text,
                                                p_body text, p_body_amount text, p_url text)
returns void language plpgsql security definer set search_path = '' as $$
declare pr public.notification_prefs;
begin
  if p_user is null or not exists (select 1 from public.push_subscriptions where user_id = p_user) then return; end if;
  select * into pr from public.notification_prefs where user_id = p_user;
  if pr.user_id is not null and p_kind = any (pr.off) then return; end if;
  insert into public.push_outbox (user_id, family_id, kind, title, body, url)
  values (p_user, p_family, p_kind, left(p_title, 80),
          left(case when coalesce(pr.show_amounts, false) and p_body_amount is not null then p_body_amount else p_body end, 180),
          coalesce(p_url, '/'));
exception when others then
  null; -- a push problem must never stop the change that caused it
end $$;

create or replace function private.push_parents(p_family uuid, p_kind text, p_title text, p_body text,
                                                p_body_amount text, p_url text)
returns void language plpgsql security definer set search_path = '' as $$
declare p record;
begin
  for p in select id from public.parents where family_id = p_family loop
    perform private.push_enqueue(p.id, p_family, p_kind, p_title, p_body, p_body_amount, p_url);
  end loop;
exception when others then null;
end $$;

create or replace function private.money_text(p numeric)
returns text language sql immutable set search_path = '' as $$
  select '$' || case when p = trunc(p) then to_char(p, 'FM999,999,999,990') else to_char(p, 'FM999,999,999,990.00') end
$$;

-- Parent: a task marked done (pending) / Teen: approved or not yet.
create or replace function private.push_on_submission()
returns trigger language plpgsql security definer set search_path = '' as $$
declare t record; nick text; cur text;
begin
  select title into t from public.tasks where id = new.task_id;
  select nickname into nick from public.teens where id = new.teen_id;
  if tg_op = 'INSERT' then
    -- A trusted task is already approved by now (its own update sent the teen's push).
    select decision into cur from public.task_submissions where id = new.id;
    if cur = 'pending' then
      perform private.push_parents(new.family_id, 'task_done', 'Task done', nick || ' marked “' || t.title || '” as done.',
                                   null, '/parent/tasks?s=approve');
    end if;
  elsif new.decision is distinct from old.decision then
    if new.decision = 'approved' then
      perform private.push_enqueue(new.teen_id, new.family_id, 'approved', 'Task approved',
                                   '“' || t.title || '” approved: +' || coalesce(new.credits_given, 0) || ' credits.', null, '/teen/tasks?s=done');
    elsif new.decision = 'not_yet' then
      perform private.push_enqueue(new.teen_id, new.family_id, 'not_yet', 'Not yet',
                                   '“' || t.title || '”: tap to see why and try again.', null, '/teen/tasks');
    end if;
  end if;
  return null;
exception when others then return null;
end $$;
create or replace trigger task_submissions_zz_push after insert or update of decision on public.task_submissions
  for each row execute function private.push_on_submission();

create or replace function private.push_on_idea()
returns trigger language plpgsql security definer set search_path = '' as $$
declare nick text;
begin
  select nickname into nick from public.teens where id = new.teen_id;
  perform private.push_parents(new.family_id, 'idea', 'New task idea', nick || ' suggested “' || new.title || '”.', null, '/parent/tasks?s=approve');
  return null;
exception when others then return null;
end $$;
create or replace trigger task_ideas_zz_push after insert on public.task_ideas
  for each row execute function private.push_on_idea();

create or replace function private.push_on_shoutout()
returns trigger language plpgsql security definer set search_path = '' as $$
declare nick text;
begin
  if new.status <> 'pending' then return null; end if;
  select nickname into nick from public.teens where id = new.teen_id;
  perform private.push_parents(new.family_id, 'shoutout', 'Shout-out', nick || ' sent a shout-out to approve.', null, '/parent/tasks?s=approve');
  return null;
exception when others then return null;
end $$;
create or replace trigger shoutouts_zz_push after insert on public.shoutouts
  for each row execute function private.push_on_shoutout();

-- Parent: a level reached / Teen: a level approved.
create or replace function private.push_on_milestone()
returns trigger language plpgsql security definer set search_path = '' as $$
declare nick text;
begin
  select nickname into nick from public.teens where id = new.teen_id;
  if tg_op = 'INSERT' and new.approved_at is null then
    perform private.push_parents(new.family_id, 'milestone', 'Level ' || new.level || ' reached',
                                 nick || ' reached Level ' || new.level || '. Approve it to plant the milestone.',
                                 nick || ' reached Level ' || new.level || '. Approve it to plant ' || private.money_text(new.amount) || '.',
                                 '/parent/tasks?s=approve');
  elsif tg_op = 'UPDATE' and new.approved_at is not null and old.approved_at is null then
    perform private.push_enqueue(new.teen_id, new.family_id, 'milestone_approved', 'Level ' || new.level || ' approved',
                                 'Your milestone is being planted in your garden.',
                                 private.money_text(new.amount) || ' is being planted in your garden.', '/teen');
  end if;
  return null;
exception when others then return null;
end $$;
create or replace trigger milestones_zz_push after insert or update of approved_at on public.milestones
  for each row execute function private.push_on_milestone();

-- Teen: money planted (any of the three ways). Never on a cancel.
create or replace function private.push_on_order()
returns trigger language plpgsql security definer set search_path = '' as $$
declare who text;
begin
  if not (new.status = 'filled' and old.status is distinct from 'filled') then return null; end if;
  select display_name into who from public.parents where id = new.placed_by;
  who := coalesce(nullif(btrim(who), ''), 'Your parent');
  perform private.push_enqueue(new.teen_id, new.family_id, 'planted', 'Money planted 🌱',
    case new.kind when 'steady' then 'Your steady plan planted money in your garden.'
                  when 'milestone' then 'Your milestone was planted in your garden.'
                  else who || ' planted money in your garden.' end,
    case new.kind when 'steady' then 'Your steady plan planted ' || private.money_text(new.amount) || '.'
                  when 'milestone' then 'Your milestone planted ' || private.money_text(new.amount) || '.'
                  else who || ' planted ' || private.money_text(new.amount) || ' in your garden.' end,
    '/teen');
  return null;
exception when others then return null;
end $$;
create or replace trigger orders_zz_push after update of status on public.orders
  for each row execute function private.push_on_order();

-- ------------------------------------------------------------------ push keys (Vault) for the Edge Function
-- The VAPID key pair is made inside the push-dispatch Edge Function and kept in Vault; it is never
-- printed. Only the service role can read or write it; anyone signed in can read the public half.
create or replace function private.require_service()
returns void language plpgsql stable set search_path = '' as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Server only.' using errcode = '42501';
  end if;
end $$;
create or replace function public.svc_push_keys()
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_service();
  return (select decrypted_secret::jsonb from vault.decrypted_secrets where name = 'vapid_keys' limit 1);
end $$;
create or replace function public.svc_push_keys_set(p_keys jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_service();
  if exists (select 1 from vault.secrets where name = 'vapid_keys') then return false; end if;
  if p_keys ->> 'publicKey' is null or p_keys ->> 'privateKey' is null then raise exception 'bad keys'; end if;
  perform vault.create_secret(p_keys::text, 'vapid_keys', 'Web push VAPID key pair (Stage 13)');
  return true;
end $$;
create or replace function public.push_public_key()
returns text language sql stable security definer set search_path = '' as $$
  select (select decrypted_secret::jsonb ->> 'publicKey' from vault.decrypted_secrets where name = 'vapid_keys' limit 1)
$$;
grant execute on function public.svc_push_keys() to service_role;
grant execute on function public.svc_push_keys_set(jsonb) to service_role;
grant execute on function public.push_public_key() to authenticated;

-- Every minute: if anything is waiting, wake the push-dispatch Edge Function (the app also wakes it
-- straight after an action, so this is the safety net).
create or replace function private.push_kick()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.push_outbox where sent_at is null and attempts < 5) then
    perform net.http_post(url := 'https://xexbqazrficbnbxnycki.supabase.co/functions/v1/push-dispatch',
                          body := '{}'::jsonb, headers := '{"Content-Type": "application/json"}'::jsonb,
                          timeout_milliseconds := 20000);
  end if;
end $$;
select cron.schedule('push-kick', '* * * * *', 'select private.push_kick()');

-- ------------------------------------------------------------------ weekly summary (Sunday 6 pm Sydney)
create table if not exists public.weekly_summaries (
  id          bigint generated always as identity primary key,
  family_id   uuid not null references public.families (id) on delete cascade,
  week_start  date not null,
  data        jsonb not null,
  created_at  timestamptz not null default now(),
  unique (family_id, week_start)
);
alter table public.weekly_summaries enable row level security;
create policy weekly_summaries_parent on public.weekly_summaries for select to authenticated
  using ((select private.is_parent()) and family_id = (select private.jwt_family_id()));
grant select on public.weekly_summaries to authenticated;

-- One week of a family: per teen credits earned, tasks approved, lessons passed and what was
-- planted, plus one conversation starter for the parent. (No prices, no order counts as a score.)
create or replace function private.weekly_data(p_family uuid, p_from timestamptz, p_to timestamptz)
returns jsonb language sql stable security definer set search_path = '' as $$
  with t as (select id, nickname from public.teens where family_id = p_family),
  per as (
    select t.id, t.nickname,
      (select coalesce(sum(change), 0) from public.credit_ledger l where l.teen_id = t.id and l.change > 0 and l.created_at >= p_from and l.created_at < p_to) credits,
      (select count(*) from public.task_submissions s where s.teen_id = t.id and s.decision = 'approved' and s.decided_at >= p_from and s.decided_at < p_to) tasks,
      (select count(*) from public.module_progress m where m.teen_id = t.id and m.passed_at >= p_from and m.passed_at < p_to) lessons,
      (select coalesce(sum(amount), 0) from public.orders o where o.teen_id = t.id and o.status = 'filled' and o.filled_at >= p_from and o.filled_at < p_to) planted,
      (select count(*) from public.milestones m where m.teen_id = t.id and m.approved_at >= p_from and m.approved_at < p_to) levels
    from t)
  select jsonb_build_object(
    'from', p_from, 'to', p_to,
    'teens', coalesce((select jsonb_agg(jsonb_build_object('teen_id', id, 'nickname', nickname, 'credits', credits, 'tasks', tasks,
                                                           'lessons', lessons, 'planted', planted, 'levels', levels) order by nickname) from per), '[]'::jsonb),
    'starter', (array[
      'Ask which task felt best to finish this week, and why.',
      'Ask what they learned in their last lesson that surprised them.',
      'Ask what they think a fund is, in their own words.',
      'Ask what they''d like to work towards next level.',
      'Ask how it feels to watch the garden grow over time.',
      'Ask which kind of plant in the garden they''d like to learn about next.',
      'Ask what "investing for the long term" means to them.',
      'Ask what they''d tell a friend about how the jar fills up.',
      'Ask which job around the house they''d like to take on next.',
      'Ask what they think happens to the garden when prices dip for a while.',
      'Ask what a good goal for the next month could be.',
      'Ask what they''re proud of from this week.'
    ])[1 + (extract(week from p_to)::integer % 12)]
  )
$$;

create or replace function private.make_weekly_summaries(p_force boolean default false)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_local timestamp := now() at time zone 'Australia/Sydney';
  v_week date; v_to timestamptz; v_from timestamptz; f record; d jsonb; n integer := 0; nm text; tot integer;
begin
  if not p_force and not (extract(dow from v_local) = 0 and extract(hour from v_local) = 18) then return 0; end if;
  v_week := (v_local::date - 6);
  v_to := now(); v_from := now() - interval '7 days';
  for f in select id from public.families where not is_demo loop
    if exists (select 1 from public.weekly_summaries where family_id = f.id and week_start = v_week) then continue; end if;
    d := private.weekly_data(f.id, v_from, v_to);
    insert into public.weekly_summaries (family_id, week_start, data) values (f.id, v_week, d) on conflict do nothing;
    select string_agg(x ->> 'nickname', ' and '), sum((x ->> 'credits')::integer) into nm, tot from jsonb_array_elements(d -> 'teens') x;
    perform private.push_parents(f.id, 'weekly', 'Your week',
      coalesce(nm, 'Your family') || ': ' || coalesce(tot, 0) || ' credits earned this week. Tap for the summary.', null, '/parent?weekly=1');
    n := n + 1;
  end loop;
  return n;
end $$;
select cron.schedule('weekly-summary', '5 * * * *', 'select private.make_weekly_summaries()');

-- The parent's in-app card: the latest summary (last 8 days). Demo families get a live one, so the
-- demo and its private copies can show the card too.
create or replace function public.weekly_summary()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_family uuid := private.require_parent(); r record;
begin
  select * into r from public.weekly_summaries where family_id = v_family and created_at > now() - interval '8 days'
   order by week_start desc limit 1;
  if found then return r.data || jsonb_build_object('week_start', r.week_start); end if;
  if (select is_demo from public.families where id = v_family) then
    return private.weekly_data(v_family, now() - interval '7 days', now()) || jsonb_build_object('live', true);
  end if;
  return null;
end $$;
grant execute on function public.weekly_summary() to authenticated;

-- ------------------------------------------------------------------ slow opens (Part G)
alter table public.app_errors add column if not exists details jsonb;

-- A slow first screen (over 10 s) with a request timeline: only step names and times (no ids,
-- emails, numbers or anything personal), at most 60 steps.
create or replace function public.log_slow_open(p_ms integer, p_screen text, p_version text, p_timeline jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare steps jsonb := '[]'::jsonb; s jsonb; e text; i integer := 0;
begin
  if p_ms is null or p_ms < 10000 then return; end if;
  if (select count(*) from public.app_errors where created_at > now() - interval '1 minute') >= 200 then return; end if;
  if jsonb_typeof(p_timeline) = 'array' then
    for s in select * from jsonb_array_elements(p_timeline) loop
      i := i + 1; exit when i > 60;
      e := left(coalesce(s ->> 'e', ''), 60);
      e := regexp_replace(e, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[email]', 'g');
      e := regexp_replace(e, '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', '[id]', 'gi');
      e := regexp_replace(e, '\d{4,}', '[n]', 'g');
      steps := steps || jsonb_build_array(jsonb_build_object('t', least(greatest(coalesce((s ->> 't')::integer, 0), 0), 600000), 'e', e));
    end loop;
  end if;
  insert into public.app_errors (message, screen, version, kind, details)
  values ('Slow open: ' || (p_ms / 1000) || ' s',
          left(regexp_replace(coalesce(p_screen, ''), '[0-9a-f]{8}-[0-9a-f-]{27}', ':id', 'gi'), 80),
          left(p_version, 40), 'error', jsonb_build_object('ms', least(p_ms, 600000), 'steps', steps));
end $$;
grant execute on function public.log_slow_open(integer, text, text, jsonb) to anon, authenticated;
