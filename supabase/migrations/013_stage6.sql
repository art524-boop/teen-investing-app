-- Stage 6: Activity feed, "Delete our family's data", owner screen (feedback, usage, errors),
-- app error log, demo hardening (is_demo, demo_enabled, nightly reset).

-- ---------------------------------------------------------------------------
-- Demo hardening
-- ---------------------------------------------------------------------------
alter table public.families add column is_demo boolean not null default false;
update public.families f set is_demo = true
  from private.demo_family d join public.teens t on t.id = d.teen_id
 where f.id = t.family_id;
insert into public.app_settings (key, value, note)
values ('demo_enabled', 1, 'Demo sign-in: 1 = on, 0 = off (takes effect at once)')
on conflict (key) do nothing;

-- Families can't make themselves a demo family.
revoke update (is_demo) on public.families from authenticated;

-- The demo sign-in details: only when the demo is switched on AND the stored accounts belong to a
-- family flagged is_demo (never any other family). Before the first sign-in (no accounts yet) it
-- returns the empty row so the function can create the demo family.
create or replace function public.svc_demo_get(p_code_hash text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare d private.demo_family; ok boolean;
begin
  if coalesce(private.setting('demo_enabled'), 0) <> 1 then
    return jsonb_build_object('disabled', true);
  end if;
  select * into d from private.demo_family where code_hash = p_code_hash;
  if not found then return null; end if;
  if d.parent_id is not null or d.teen_id is not null then
    select bool_and(f.is_demo) into ok
      from (select family_id from public.parents where id = d.parent_id
            union all select family_id from public.teens where id = d.teen_id) x
      join public.families f on f.id = x.family_id;
    if not coalesce(ok, false) or (select count(distinct family_id) from (
         select family_id from public.parents where id = d.parent_id
         union all select family_id from public.teens where id = d.teen_id) y) <> 1 then
      return jsonb_build_object('refused', true);
    end if;
  end if;
  return to_jsonb(d) - 'code_hash';
end $$;

-- First sign-in creates the demo family: flag it as the demo.
create or replace function public.svc_demo_mark(p_family uuid)
returns void language sql security definer set search_path = '' as $$
  update public.families set is_demo = true where id = p_family
$$;
revoke all on function public.svc_demo_get(text), public.svc_demo_mark(uuid) from public, anon, authenticated;
grant execute on function public.svc_demo_get(text), public.svc_demo_mark(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Delete a family completely (Edge Function delete-family, after password + authenticator)
-- ---------------------------------------------------------------------------
create table public.deletion_log (
  id         uuid primary key default gen_random_uuid(),
  deleted_on date not null default ((now() at time zone 'Australia/Sydney')::date),
  teens      integer not null
);
alter table public.deletion_log enable row level security;
revoke all on public.deletion_log from anon, authenticated;
grant all on public.deletion_log to service_role;

create or replace function private.delete_family(p_family uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare users uuid[]; n integer; v_id uuid;
begin
  if exists (select 1 from public.families where id = p_family and is_demo) then
    raise exception 'The demo family can''t be deleted; it resets every night.';
  end if;
  if not exists (select 1 from public.families where id = p_family) then
    raise exception 'Family not found';
  end if;
  select count(*) into n from public.teens where family_id = p_family;
  select array_agg(id) into users from (
    select id from public.parents where family_id = p_family
    union select id from public.teens where family_id = p_family) u;
  perform set_config('app.deleting_family', 'on', true);
  delete from public.feedback where user_id = any (users);
  delete from public.families where id = p_family;          -- every family table cascades from here
  delete from auth.users where id = any (users);              -- sessions, factors and identities go too
  insert into public.deletion_log (teens) values (n) returning id into v_id;
  return v_id;
end $$;

create or replace function public.svc_delete_family(p_family uuid)
returns uuid language sql security definer set search_path = '' as $$ select private.delete_family(p_family) $$;
revoke all on function private.delete_family(uuid), public.svc_delete_family(uuid) from public, anon, authenticated;
grant execute on function public.svc_delete_family(uuid) to service_role;

-- my_family also says whether this is the demo (for its banner).
create or replace function public.my_family_flags()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('is_demo', coalesce(f.is_demo, false), 'exists', f.id is not null)
    from (select 1) one left join public.families f on f.id = private.jwt_family_id()
$$;
revoke all on function public.my_family_flags() from public, anon;
grant execute on function public.my_family_flags() to authenticated;

-- ---------------------------------------------------------------------------
-- App errors (no personal data) and feedback review
-- ---------------------------------------------------------------------------
create table public.app_errors (
  id         bigint generated always as identity primary key,
  message    text not null,
  screen     text,
  version    text,
  kind       text not null default 'error' check (kind in ('error', 'server')),
  created_at timestamptz not null default now()
);
alter table public.app_errors enable row level security;
revoke all on public.app_errors from anon, authenticated;
grant all on public.app_errors to service_role;

-- Anyone (even signed out) can report an error. Emails and long numbers are masked, lengths capped.
create or replace function public.log_app_error(p_message text, p_screen text default null, p_version text default null, p_kind text default 'error')
returns void language plpgsql security definer set search_path = '' as $$
declare m text;
begin
  m := left(coalesce(p_message, ''), 400);
  m := regexp_replace(m, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[email]', 'g');
  m := regexp_replace(m, '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', '[id]', 'gi');
  m := regexp_replace(m, '\d{6,}', '[number]', 'g');
  if m = '' then return; end if;
  -- simple flood guard: at most 200 errors a minute across the app
  if (select count(*) from public.app_errors where created_at > now() - interval '1 minute') >= 200 then return; end if;
  insert into public.app_errors (message, screen, version, kind)
  values (m, left(regexp_replace(coalesce(p_screen, ''), '[0-9a-f]{8}-[0-9a-f-]{27}', ':id', 'gi'), 80), left(p_version, 40),
          case when p_kind = 'server' then 'server' else 'error' end);
end $$;
revoke all on function public.log_app_error(text, text, text, text) from public;
grant execute on function public.log_app_error(text, text, text, text) to anon, authenticated;

alter table public.feedback add column done_at timestamptz;

-- ---------------------------------------------------------------------------
-- Owner (app_metadata.role = 'owner', set only by SQL; authenticator required)
-- ---------------------------------------------------------------------------
create or replace function private.is_owner()
returns boolean language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'owner' and coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;
create or replace function private.require_owner()
returns void language plpgsql stable set search_path = '' as $$
begin
  if not private.is_owner() then raise exception 'Owner only' using errcode = '42501'; end if;
end $$;

create or replace function public.owner_feedback()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_owner();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', fb.id, 'screen', fb.screen, 'text', fb.text, 'created_at', fb.created_at, 'done_at', fb.done_at,
      'from', case when p.id is not null then 'parent' when t.id is not null then 'teen' else 'signed out' end,
      'family', coalesce(fp.name, ft.name)) order by fb.done_at nulls first, fb.created_at desc)
    from public.feedback fb
    left join public.parents p on p.id = fb.user_id left join public.families fp on fp.id = p.family_id
    left join public.teens t on t.id = fb.user_id left join public.families ft on ft.id = t.family_id), '[]'::jsonb);
end $$;

create or replace function public.owner_feedback_done(p_id bigint, p_done boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_owner();
  update public.feedback set done_at = case when p_done then now() end where id = p_id;
end $$;

create or replace function public.owner_errors(p_limit integer default 100)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_owner();
  return coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at desc)
                     from (select * from public.app_errors order by created_at desc limit least(p_limit, 500)) e), '[]'::jsonb);
end $$;

-- Usage numbers from scope.md, counted in our own database. Demo family excluded.
create or replace function public.owner_stats()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  perform private.require_owner();
  with fam as (select id from public.families where not is_demo),
       weeks as (select generate_series(date_trunc('week', now() at time zone 'Australia/Sydney') - interval '7 weeks',
                                        date_trunc('week', now() at time zone 'Australia/Sydney'), interval '1 week')::date wk),
       acts as (select date_trunc('week', l.created_at at time zone 'Australia/Sydney')::date wk, l.family_id, l.action
                  from public.audit_log l join fam on fam.id = l.family_id
                 where l.created_at > now() - interval '9 weeks' and l.actor is not null)
  select jsonb_build_object(
    'families', (select count(*) from fam),
    'teens', (select count(*) from public.teens t join fam on fam.id = t.family_id),
    'weeks', (select jsonb_agg(jsonb_build_object(
                'week', w.wk,
                'active_families', (select count(distinct family_id) from acts a where a.wk = w.wk),
                'tasks_approved', (select count(*) from acts a where a.wk = w.wk and a.action = 'task_approved'),
                'tasks_per_family', round((select count(*) from acts a where a.wk = w.wk and a.action = 'task_approved')::numeric
                                          / nullif((select count(distinct family_id) from acts a where a.wk = w.wk), 0), 1))
                order by w.wk desc) from weeks w),
    'avg_decision_hours', (select round(extract(epoch from avg(s.decided_at - s.submitted_at)) / 3600, 1)
                             from public.task_submissions s join fam on fam.id = s.family_id where s.decided_at is not null),
    'modules_passed_per_teen', (select round(avg(n), 1) from (
                                  select t.id, count(mp.passed_at) n from public.teens t join fam on fam.id = t.family_id
                                  left join public.module_progress mp on mp.teen_id = t.id group by t.id) x),
    'families_steady_plan', (select count(distinct p.family_id) from public.plans p join fam on fam.id = p.family_id where p.kind = 'steady' and p.active),
    'families_invest_now', (select count(distinct o.family_id) from public.orders o join fam on fam.id = o.family_id where o.kind = 'now'),
    'feedback_total', (select count(*) from public.feedback),
    'feedback_open', (select count(*) from public.feedback where done_at is null),
    'errors_7d', (select count(*) from public.app_errors where created_at > now() - interval '7 days'),
    'errors_total', (select count(*) from public.app_errors),
    'deletions', (select count(*) from public.deletion_log)) into r;
  return r;
end $$;

revoke all on function private.is_owner(), private.require_owner() from public, anon, authenticated;
revoke all on function public.owner_feedback(), public.owner_feedback_done(bigint, boolean), public.owner_errors(integer), public.owner_stats() from public, anon;
grant execute on function public.owner_feedback(), public.owner_feedback_done(bigint, boolean), public.owner_errors(integer), public.owner_stats() to authenticated;

-- ---------------------------------------------------------------------------
-- Activity feed (parent): audit_log + orders, newest first, filters, search, paging
-- ---------------------------------------------------------------------------
create or replace function public.activity_feed(
  p_teen uuid default null, p_kind text default 'all', p_search text default null,
  p_before timestamptz default null, p_limit integer default 40)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_family uuid := private.require_parent();
  v_limit integer := least(greatest(coalesce(p_limit, 40), 1), 100);
  v_q text := nullif(trim(coalesce(p_search, '')), '');
  rows jsonb;
begin
  with names as (
         select id, display_name as n from public.parents where family_id = v_family
         union all select id, nickname from public.teens where family_id = v_family),
       teen_names as (select id, nickname from public.teens where family_id = v_family),
       a as (
         select 'a' || l.id::text as id, l.created_at as at, l.action, l.details,
                coalesce((l.details ->> 'teen_id')::uuid, null) as teen_id,
                l.amount, l.actor
           from public.audit_log l
          where l.family_id = v_family
            and l.action not in ('invest_now', 'order_filled', 'order_cancelled', 'steady_auto_invest')),
       ar as (
         select a.id, a.at, a.teen_id,
                case when a.action in ('practice_money_added', 'steady_deposit', 'steady_plan_saved', 'steady_plan_paused',
                                       'milestone_plan_saved', 'milestone_approved') then 'money'
                     when a.action like 'task%' or a.action like 'shoutout%' or a.action like 'idea%' or a.action = 'milestone_reached' then 'tasks'
                     when a.action like 'module%' or a.action = 'topic_unlocked' then 'learning'
                     else 'account' end as kind,
                case when a.action in ('practice_money_added', 'steady_deposit') then 'deposit'
                     when a.action like 'milestone%' then 'milestone'
                     when a.action like '%plan%' then 'plan'
                     when a.action like 'task%' or a.action like 'idea%' then 'task'
                     when a.action like 'shoutout%' then 'shoutout'
                     when a.action like 'module%' or a.action = 'topic_unlocked' then 'learning'
                     else 'account' end as icon,
                case a.action
                  when 'practice_money_added' then 'Deposit · To wallet'
                  when 'steady_deposit' then 'Deposit · Steady plan'
                  when 'steady_plan_saved' then 'Steady plan saved'
                  when 'steady_plan_paused' then 'Steady plan paused'
                  when 'milestone_plan_saved' then 'Milestone plan saved'
                  when 'milestone_approved' then 'Milestone approved · Level ' || (a.details ->> 'level')
                  when 'milestone_reached' then 'Milestone reached · Level ' || (a.details ->> 'level')
                  when 'task_added' then 'Task added · ' || (a.details ->> 'title')
                  when 'task_edited' then 'Task changed · ' || (a.details ->> 'title')
                  when 'task_archived' then 'Task archived · ' || (a.details ->> 'title')
                  when 'task_restored' then 'Task restored · ' || (a.details ->> 'title')
                  when 'task_approved' then 'Task approved · ' || (a.details ->> 'title')
                  when 'task_not_yet' then 'Not yet · ' || (a.details ->> 'title')
                  when 'shoutout_approved' then 'Shout-out approved'
                  when 'shoutout_not_yet' then 'Shout-out · not this time'
                  when 'idea_approved' then 'Task idea accepted · ' || coalesce(a.details ->> 'title', '')
                  when 'idea_declined' then 'Task idea · not this time'
                  when 'module_credit_auto' then 'Module passed · ' || (a.details ->> 'title')
                  when 'module_credit_approved' then 'Module credits approved · ' || (a.details ->> 'title')
                  when 'module_credit_not_yet' then 'Module credits · not yet · ' || coalesce(a.details ->> 'title', '')
                  when 'module_passed_pending' then 'Module passed · ' || (a.details ->> 'title')
                  when 'topic_unlocked' then 'Topic unlocked · ' || coalesce((select t.title from public.topics t where t.unlock_level = (a.details ->> 'unlocked_level')::int), '')
                  when 'parent_signed_up' then 'Family account created'
                  when 'teen_added' then 'Teen added · ' || coalesce(a.details ->> 'nickname', '')
                  when 'consent_given' then 'Consent given · ' || coalesce(a.details ->> 'nickname', '')
                  when 'invite_created' then 'Invite code made'
                  when 'teen_joined' then 'Teen joined · @' || coalesce(a.details ->> 'username', '')
                  when 'pin_reset' then 'PIN reset'
                  when 'demo_family_created' then 'Demo family created'
                  else initcap(replace(a.action, '_', ' ')) end as title,
                case a.action
                  when 'task_not_yet' then a.details ->> 'reason'
                  when 'shoutout_not_yet' then a.details ->> 'reason'
                  when 'module_passed_pending' then 'Score ' || (a.details ->> 'score') || '/10 · credits waiting for your approval'
                  when 'module_credit_auto' then 'Score ' || (a.details ->> 'score') || '/10'
                  when 'steady_plan_saved' then initcap(coalesce(a.details ->> 'frequency', '')) || ' · auto-invest at ' || private.money((a.details ->> 'auto_amount')::numeric)
                  when 'milestone_plan_saved' then coalesce((select string_agg(k || ' ' || v || '%', ', ') from jsonb_each_text(a.details -> 'split') s(k, v)), '')
                                                     || coalesce(' · perk: ' || (a.details ->> 'perk'), '')
                  when 'milestone_approved' then coalesce((select string_agg(k || ' ' || v || '%', ', ') from jsonb_each_text(a.details -> 'split') s(k, v)), '')
                  else null end as sub,
                case when a.actor is null then 'Automatic' else coalesce((select n from names where names.id = a.actor), 'Someone') end as who,
                case when a.action in ('practice_money_added', 'steady_deposit', 'milestone_approved') and a.amount is not null then private.money(a.amount)
                     when a.action in ('task_approved', 'shoutout_approved', 'module_credit_auto', 'module_credit_approved', 'idea_approved') and a.amount is not null then '+' || a.amount::integer || ' credits'
                     when a.action = 'milestone_reached' then a.details ->> 'credits_total' || ' credits'
                     else null end as amount,
                null::text as status,
                a.details - 'teen_id' as details
           from a),
       o as (
         select 'o' || o.id::text as id, o.placed_at as at, o.teen_id, 'money'::text as kind,
                case o.kind when 'milestone' then 'milestone' else 'buy' end as icon,
                'Buy · ' || case o.kind when 'now' then 'Invest now' when 'steady' then 'Steady plan'
                                        else 'Milestone, Level ' || coalesce(o.milestone_level::text, '') end as title,
                (select string_agg(l.etf_code || ' ' || e.short_name, ', ' order by l.etf_code)
                   from public.order_lines l join public.etfs e on e.code = l.etf_code where l.order_id = o.id) as sub,
                case when o.placed_by is null then 'Automatic' else coalesce((select n from names where names.id = o.placed_by), 'Someone') end as who,
                private.money(o.amount) as amount,
                case o.status when 'filled' then 'Filled' when 'waiting' then 'Waiting' when 'cancelled' then 'Cancelled' else 'Failed' end as status,
                jsonb_build_object('order_id', o.id, 'kind', o.kind, 'placed_at', o.placed_at, 'filled_at', o.filled_at,
                  'cancelled_at', o.cancelled_at, 'amount', o.amount,
                  'lines', (select jsonb_agg(jsonb_build_object('etf_code', l.etf_code, 'name', e.name, 'amount', l.amount,
                                                                'units', l.units, 'price', l.price) order by l.etf_code)
                              from public.order_lines l join public.etfs e on e.code = l.etf_code where l.order_id = o.id)) as details
           from public.orders o
          where o.family_id = v_family),
       allrows as (select * from ar union all select * from o),
       picked as (
         select r.*, (select nickname from teen_names tn where tn.id = r.teen_id) as teen
           from allrows r
          where (p_kind is null or p_kind = 'all' or r.kind = p_kind)
            and (p_teen is null or r.teen_id = p_teen)
            and (p_before is null or r.at < p_before)
            and (v_q is null or (r.title || ' ' || coalesce(r.sub, '') || ' ' || coalesce(r.who, '')) ilike '%' || v_q || '%')
          order by r.at desc
          limit v_limit + 1)
  select jsonb_agg(jsonb_build_object('id', id, 'at', at, 'kind', kind, 'icon', icon, 'title', title, 'sub', sub,
                                      'who', who, 'teen', teen, 'amount', amount, 'status', status, 'details', details)
                   order by at desc)
    into rows from picked;
  rows := coalesce(rows, '[]'::jsonb);
  return jsonb_build_object(
    'rows', case when jsonb_array_length(rows) > v_limit then rows - v_limit else rows end,
    'next', case when jsonb_array_length(rows) > v_limit then rows -> (v_limit - 1) ->> 'at' end);
end $$;
revoke all on function public.activity_feed(uuid, text, text, timestamptz, integer) from public, anon;
grant execute on function public.activity_feed(uuid, text, text, timestamptz, integer) to authenticated;

create index if not exists audit_log_family_time on public.audit_log (family_id, created_at desc);
create index if not exists orders_family_time on public.orders (family_id, placed_at desc);

-- ---------------------------------------------------------------------------
-- Nightly demo reset (3:10 am Sydney): back to the starting state, through the normal functions.
-- ---------------------------------------------------------------------------
create or replace function private.reset_demo()
returns void language plpgsql security definer set search_path = '' as $$
declare d private.demo_family; v_family uuid; extra uuid[]; claims text;
begin
  select * into d from private.demo_family where id = 1;
  if d.parent_id is null or d.teen_id is null then return; end if;
  select family_id into v_family from public.teens where id = d.teen_id;
  if v_family is null or not exists (select 1 from public.families where id = v_family and is_demo) then return; end if;

  perform set_config('app.deleting_family', 'on', true);
  -- extra teens the demo parent added, and everything the family did
  select array_agg(id) into extra from public.teens where family_id = v_family and id <> d.teen_id;
  delete from public.feedback where user_id = any (array_append(coalesce(extra, '{}'), d.parent_id) || d.teen_id);
  if extra is not null then delete from auth.users where id = any (extra); end if;
  delete from public.orders where family_id = v_family;
  delete from public.milestones where family_id = v_family;
  delete from public.plans where family_id = v_family;
  delete from public.wallets where family_id = v_family;
  delete from public.credit_ledger where family_id = v_family;
  delete from public.module_attempts where family_id = v_family;
  delete from public.module_progress where family_id = v_family;
  delete from public.task_ideas where family_id = v_family;
  delete from public.shoutouts where family_id = v_family;
  delete from public.tasks where family_id = v_family;
  delete from public.invites where teen_id = d.teen_id;
  delete from public.garden_ticks where family_id = v_family;
  delete from private.idempotency where family_id = v_family;
  delete from public.audit_log where family_id = v_family;
  update public.families set name = 'Demo family', module_auto_credit = true where id = v_family;
  update public.parents set display_name = 'Alex' where id = d.parent_id;
  update public.teens set nickname = 'Jamie', avatar = 'fox', age_band = 14, unlocked_level = 0, show_real_values = false,
         failed_pin_count = 0, locked_until = null where id = d.teen_id;
  perform private.seed_tasks_for_teen(d.teen_id);
  perform private.setup_invest_for_teen(d.teen_id);

  -- the starting story, through the same money functions a parent uses
  claims := jsonb_build_object('sub', d.parent_id, 'role', 'authenticated', 'aal', 'aal2',
                               'app_metadata', jsonb_build_object('role', 'parent', 'family_id', v_family))::text;
  perform set_config('request.jwt.claims', claims, true);
  perform set_config('app.now', ((now() at time zone 'Australia/Sydney')::date - 82 + time '18:00') at time zone 'Australia/Sydney' || '', true);
  perform public.add_practice_money(d.teen_id, 1500);
  perform public.save_milestone_plan(d.teen_id, 100, '{"EX07":50,"EX21":50}', 'Movie night');
  insert into public.credit_ledger (teen_id, change, reason, source_type, created_at) values
    (d.teen_id, 40, 'Task: Wash the car', 'adjustment', now() - interval '94 days'),
    (d.teen_id, 30, 'Task: Cook a family dinner', 'adjustment', now() - interval '88 days'),
    (d.teen_id, 30, 'Task: Mow the lawn', 'adjustment', now() - interval '82 days');
  -- approve at the next market open after that, and two later purchases
  perform set_config('app.now', public.next_market_open(public.app_now()) + interval '1 hour' || '', true);
  perform public.approve_milestone(d.teen_id, 1);
  perform set_config('app.now', public.next_market_open((now() - interval '60 days')) + interval '1 hour' || '', true);
  perform public.invest_now(d.teen_id, '[{"etf_code":"EX15","amount":150},{"etf_code":"EX19","amount":100}]', 'demo-seed-a-' || to_char(now(), 'YYYYMMDD'));
  perform set_config('app.now', public.next_market_open((now() - interval '25 days')) + interval '1 hour' || '', true);
  perform public.invest_now(d.teen_id, '[{"etf_code":"EX07","amount":200}]', 'demo-seed-b-' || to_char(now(), 'YYYYMMDD'));
  perform set_config('app.now', '', true);
  perform public.save_steady_plan(d.teen_id, 50, 'fortnightly', '{"EX07":50,"EX21":50}', 100, true);
  perform public.save_milestone_plan(d.teen_id, 100, '{"EX07":50,"EX21":50}', 'Pizza night');
  perform set_config('request.jwt.claims', '', true);
  insert into public.module_progress (teen_id, module_id, attempts, best_score, last_score, passed_at, credit_status, credit_decided_at) values
    (d.teen_id, 'm1', 1, 9, 9, now() - interval '76 days', 'given', now() - interval '76 days'),
    (d.teen_id, 'm2', 2, 10, 10, now() - interval '54 days', 'given', now() - interval '54 days'),
    (d.teen_id, 'm3', 1, 8, 8, now() - interval '17 days', 'given', now() - interval '17 days');
  insert into public.credit_ledger (teen_id, change, reason, source_type, created_at) values
    (d.teen_id, 3, 'Module passed: ' || (select title from public.modules where id = 'm1'), 'module', now() - interval '76 days'),
    (d.teen_id, 3, 'Module passed: ' || (select title from public.modules where id = 'm2'), 'module', now() - interval '54 days'),
    (d.teen_id, 3, 'Module passed: ' || (select title from public.modules where id = 'm3'), 'module', now() - interval '17 days'),
    (d.teen_id, 25, 'Task: Read for 30 minutes, four times', 'adjustment', now() - interval '46 days'),
    (d.teen_id, 30, 'Task: Track a week of spending', 'adjustment', now() - interval '10 days');
end $$;
revoke all on function private.reset_demo() from public, anon, authenticated;
select cron.schedule('demo-reset', '10 16 * * *', 'select private.reset_demo()');
