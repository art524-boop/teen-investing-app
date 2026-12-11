-- Migration 022 (Stage 8 A3/A4): a consistent demo story, and the right name on automatic events.
--
-- 1. Story clock. audit_log and credit_ledger rows take their time from app.story_now when it is
--    set (only the demo reset sets it), so the seeded story is dated on the day it "happened".
--    Everywhere else the default is still now(). Rows are never edited after they are written.
-- 2. Automatic events: "Milestone reached" is the teen's (they earned it); "Topic unlocked" is
--    automatic. The activity feed shows that for rows already written too.
-- 3. The demo reset tells one story: real task approvals at the task values (+10, +8, +5, +6),
--    one "Not yet" that was redone, three modules, one milestone plan saved, Level 1 reached and
--    approved, two Invest now orders, a steady plan with one deposit, and one task waiting for
--    approval. Every row is dated on its story day.

alter table public.audit_log
  alter column created_at set default coalesce(nullif(current_setting('app.story_now', true), '')::timestamptz, now());
alter table public.credit_ledger
  alter column created_at set default coalesce(nullif(current_setting('app.story_now', true), '')::timestamptz, now());

-- "Milestone reached": the teen reached it.
create or replace function private.refresh_milestone(p_teen uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_z numeric; v_perk text; v_credits integer; v_base numeric; v_level integer;
  pend public.milestones;
begin
  select amount, perk into v_z, v_perk from public.plans where teen_id = p_teen and kind = 'milestone';
  if v_z is null then return; end if;
  select coalesce(sum(change), 0) into v_credits from public.credit_ledger where teen_id = p_teen;
  select coalesce(sum(amount), 0), count(*) + 1 into v_base, v_level
    from public.milestones where teen_id = p_teen and approved_at is not null;
  select * into pend from public.milestones where teen_id = p_teen and approved_at is null for update;
  if v_credits >= v_z then
    if pend.id is null then
      insert into public.milestones (teen_id, level, amount, credits_total, perk, reached_at)
      values (p_teen, v_level, v_z, (v_base + v_z)::integer, v_perk, public.app_now());
      insert into public.audit_log (family_id, actor, action, amount, details)
      select family_id, p_teen, 'milestone_reached', v_z,
             jsonb_build_object('teen_id', p_teen, 'level', v_level, 'credits_total', (v_base + v_z)::integer)
        from public.teens where id = p_teen;
    elsif pend.amount <> v_z or pend.perk is distinct from v_perk then
      update public.milestones set amount = v_z, credits_total = (v_base + v_z)::integer, perk = v_perk where id = pend.id;
    end if;
  elsif pend.id is not null then
    delete from public.milestones where id = pend.id;
  end if;
end $$;

-- "Topic unlocked": automatic (it follows a milestone approval).
create or replace function public.unlock_next_topic(p_teen uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_level integer;
  v_family uuid;
  v_max integer;
begin
  select max(unlock_level) into v_max from public.topics;
  update public.teens set unlocked_level = least(unlocked_level + 1, v_max)
   where id = p_teen
   returning unlocked_level, family_id into v_level, v_family;
  if not found then raise exception 'Teen not found'; end if;
  insert into public.audit_log (family_id, actor, action, amount, details)
  values (v_family, null, 'topic_unlocked', null,
          jsonb_build_object('teen_id', p_teen, 'unlocked_level', v_level));
  return v_level;
end $$;

-- The feed names the teen for "Milestone reached" and "Automatic" for "Topic unlocked", also for
-- rows written before this migration (the log itself is never edited).
do $do$
declare
  src text;
  old_who constant text := $q$case when a.actor is null then 'Automatic' else coalesce((select n from names where names.id = a.actor), 'Someone') end as who,$q$;
  new_who constant text := $q$case when a.action = 'topic_unlocked' or a.actor is null then 'Automatic'
                     when a.action = 'milestone_reached' then coalesce((select n from names where names.id = a.teen_id), 'Automatic')
                     else coalesce((select n from names where names.id = a.actor), 'Someone') end as who,$q$;
begin
  select pg_get_functiondef(p.oid) into src
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'activity_feed' and p.prokind = 'f';
  if position(old_who in src) = 0 then raise exception 'activity_feed: who clause not found'; end if;
  execute replace(src, old_who, new_who);
end $do$;

-- Story helpers (demo reset only).
create or replace function private.demo_at(p_days integer, p_time time)
returns timestamptz language plpgsql volatile set search_path = '' as $$
declare v timestamptz := (((now() at time zone 'Australia/Sydney')::date - p_days) + p_time) at time zone 'Australia/Sydney';
begin
  perform set_config('app.now', v::text, true);
  perform set_config('app.story_now', v::text, true);
  return v;
end $$;

create or replace function private.demo_task(p_teen uuid, p_parent uuid, p_days integer, p_title text,
                                             p_decision text default 'approved', p_reason text default null, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare t public.tasks; v_sub uuid; v_sent timestamptz; v_done timestamptz;
begin
  select * into t from public.tasks where teen_id = p_teen and title = p_title;
  if not found then raise exception 'demo task % not found', p_title; end if;
  update public.tasks set status = 'open', reopen_at = null where id = t.id;
  v_sent := private.demo_at(p_days, time '17:40');
  insert into public.task_submissions (task_id, note) values (t.id, coalesce(p_note, case when t.proof_type = 'note' then 'Done!' end))
  returning id into v_sub;
  update public.task_submissions set submitted_at = v_sent where id = v_sub;
  if p_decision = 'pending' then return; end if;
  v_done := private.demo_at(p_days, time '19:15');
  if p_decision = 'approved' then
    update public.task_submissions set decision = 'approved', credits_given = t.credits, decided_at = v_done, decided_by = p_parent where id = v_sub;
    insert into public.credit_ledger (teen_id, change, reason, source_type, source_id)
    values (p_teen, t.credits, 'Task: ' || t.title, 'task', v_sub);
    insert into public.audit_log (family_id, actor, action, amount, details)
    values (t.family_id, p_parent, 'task_approved', t.credits,
            jsonb_build_object('task_id', t.id, 'submission_id', v_sub, 'teen_id', p_teen, 'title', t.title));
    update public.tasks set status = 'done',
           reopen_at = case when repeats = 'weekly' then (date_trunc('week', v_done at time zone 'Australia/Sydney') + interval '7 days') at time zone 'Australia/Sydney' end
     where id = t.id;
  else
    update public.task_submissions set decision = 'not_yet', reason = p_reason, credits_given = 0, decided_at = v_done, decided_by = p_parent where id = v_sub;
    insert into public.audit_log (family_id, actor, action, amount, details)
    values (t.family_id, p_parent, 'task_not_yet', 0,
            jsonb_build_object('task_id', t.id, 'submission_id', v_sub, 'teen_id', p_teen, 'title', t.title, 'reason', p_reason));
    update public.tasks set status = 'open' where id = t.id;
  end if;
end $$;

create or replace function private.demo_module(p_teen uuid, p_days integer, p_module text, p_score integer, p_attempts integer)
returns void language plpgsql security definer set search_path = '' as $$
declare v_at timestamptz := private.demo_at(p_days, time '16:30'); v_title text; v_family uuid;
begin
  select title into v_title from public.modules where id = p_module;
  select family_id into v_family from public.teens where id = p_teen;
  insert into public.module_progress (teen_id, module_id, attempts, best_score, last_score, passed_at, credit_status, credit_decided_at, updated_at)
  values (p_teen, p_module, p_attempts, p_score, p_score, v_at, 'given', v_at, v_at);
  insert into public.credit_ledger (teen_id, change, reason, source_type)
  values (p_teen, 3, 'Module passed: ' || v_title, 'module');
  insert into public.audit_log (family_id, actor, action, amount, details)
  values (v_family, p_teen, 'module_credit_auto', 3,
          jsonb_build_object('teen_id', p_teen, 'module_id', p_module, 'title', v_title, 'score', p_score));
end $$;

revoke all on function private.demo_at(integer, time) from public, anon, authenticated;
revoke all on function private.demo_task(uuid, uuid, integer, text, text, text, text) from public, anon, authenticated;
revoke all on function private.demo_module(uuid, integer, text, integer, integer) from public, anon, authenticated;

create or replace function private.reset_demo()
returns void language plpgsql security definer set search_path = '' as $$
declare d private.demo_family; v_family uuid; extra uuid[]; claims text; v_teen uuid; v_parent uuid; v_at timestamptz;
begin
  select * into d from private.demo_family where id = 1;
  if d.parent_id is null or d.teen_id is null then return; end if;
  select family_id into v_family from public.teens where id = d.teen_id;
  if v_family is null or not exists (select 1 from public.families where id = v_family and is_demo) then return; end if;
  v_teen := d.teen_id; v_parent := d.parent_id;

  perform set_config('app.deleting_family', 'on', true);
  -- extra teens the demo parent added, and everything the family did
  select array_agg(id) into extra from public.teens where family_id = v_family and id <> v_teen;
  delete from public.feedback where user_id = any (array_append(coalesce(extra, '{}'), v_parent) || v_teen);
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
  delete from public.task_submissions where family_id = v_family;
  delete from public.tasks where family_id = v_family;
  delete from public.invites where teen_id = v_teen;
  delete from public.garden_ticks where family_id = v_family;
  delete from private.idempotency where family_id = v_family;
  delete from public.audit_log where family_id = v_family;
  update public.families set name = 'Demo family', module_auto_credit = true where id = v_family;
  update public.parents set display_name = 'Alex' where id = v_parent;
  update public.teens set nickname = 'Jamie', avatar = 'fox', age_band = 14, unlocked_level = 0, failed_pin_count = 0, locked_until = null where id = v_teen;
  perform private.seed_tasks_for_teen(v_teen);
  perform private.setup_invest_for_teen(v_teen);
  update public.tasks set created_at = private.demo_at(100, time '17:30') where teen_id = v_teen;

  claims := jsonb_build_object('sub', v_parent, 'role', 'authenticated', 'aal', 'aal2',
                               'app_metadata', jsonb_build_object('role', 'parent', 'family_id', v_family))::text;
  perform set_config('request.jwt.claims', claims, true);
  perform set_config('app.in_decision', 'on', true); -- task status changes below are the story's decisions

  -- Week 0: practice money and the milestone plan
  perform private.demo_at(100, time '18:00');
  perform public.add_practice_money(v_teen, 1500);
  perform private.demo_at(100, time '18:05');
  perform public.save_milestone_plan(v_teen, 100, '{"EX07":50,"EX21":50}', 'Movie night');

  -- Three weeks of tasks and the first module: 102 credits, Level 1 reached
  perform private.demo_task(v_teen, v_parent, 98, 'Wash the car');
  perform private.demo_task(v_teen, v_parent, 97, 'Cook a family dinner');
  perform private.demo_task(v_teen, v_parent, 96, 'Read for 30 minutes, four times', p_note => 'Read two chapters each night.');
  perform private.demo_task(v_teen, v_parent, 95, 'Mow the lawn');
  perform private.demo_task(v_teen, v_parent, 91, 'Wash the car');
  perform private.demo_task(v_teen, v_parent, 90, 'Cook a family dinner', 'not_yet', 'Nearly there: the kitchen still needs a tidy. Send it again when it''s done.');
  perform private.demo_task(v_teen, v_parent, 89, 'Cook a family dinner');
  perform private.demo_task(v_teen, v_parent, 88, 'Mow the lawn');
  perform private.demo_task(v_teen, v_parent, 87, 'Read for 30 minutes, four times', p_note => 'Finished my library book.');
  perform private.demo_module(v_teen, 86, 'm1', 9, 1);
  perform private.demo_task(v_teen, v_parent, 84, 'Wash the car');
  perform private.demo_task(v_teen, v_parent, 83, 'Cook a family dinner');
  perform private.demo_task(v_teen, v_parent, 82, 'Mow the lawn');
  perform private.demo_task(v_teen, v_parent, 81, 'Read for 30 minutes, four times', p_note => 'Read a magazine about space.');

  -- Alex approves Level 1 an hour after the next market open: $100 into EX07 and EX21
  v_at := public.next_market_open(private.demo_at(81, time '19:30')) + interval '1 hour';
  perform set_config('app.now', v_at::text, true);
  perform set_config('app.story_now', v_at::text, true);
  perform public.approve_milestone(v_teen, 1);

  -- After Level 1: more tasks, two more modules, two Invest now orders
  perform private.demo_task(v_teen, v_parent, 70, 'Wash the car');
  perform private.demo_task(v_teen, v_parent, 63, 'Mow the lawn');
  v_at := public.next_market_open(private.demo_at(60, time '08:00')) + interval '1 hour';
  perform set_config('app.now', v_at::text, true);
  perform set_config('app.story_now', v_at::text, true);
  perform public.invest_now(v_teen, '[{"etf_code":"EX15","amount":150},{"etf_code":"EX19","amount":100}]', 'demo-seed-a-' || to_char(now(), 'YYYYMMDD'));
  perform private.demo_module(v_teen, 54, 'm2', 10, 2);
  perform private.demo_task(v_teen, v_parent, 49, 'Cook a family dinner');
  perform private.demo_task(v_teen, v_parent, 40, 'Track a week of spending', p_note => 'Most of it went on snacks and the bus.');
  perform private.demo_task(v_teen, v_parent, 28, 'Wash the car');
  v_at := public.next_market_open(private.demo_at(25, time '08:00')) + interval '1 hour';
  perform set_config('app.now', v_at::text, true);
  perform set_config('app.story_now', v_at::text, true);
  perform public.invest_now(v_teen, '[{"etf_code":"EX07","amount":200}]', 'demo-seed-b-' || to_char(now(), 'YYYYMMDD'));
  perform private.demo_task(v_teen, v_parent, 21, 'Compare prices for new headphones', p_note => 'Found the same pair $30 cheaper online.');
  perform private.demo_module(v_teen, 17, 'm3', 8, 1);

  -- Steady plan: $50 a fortnight, saved 8 days ago; the first deposit came the next morning
  perform private.demo_at(8, time '18:20');
  perform public.save_steady_plan(v_teen, 50, 'fortnightly', '{"EX07":50,"EX21":50}', 100, true);
  perform private.demo_at(7, time '09:00');
  update public.wallets set steady_cash = steady_cash + 50, updated_at = public.app_now() where teen_id = v_teen;
  insert into public.audit_log (family_id, actor, action, amount, details)
  values (v_family, null, 'steady_deposit', 50,
          jsonb_build_object('teen_id', v_teen, 'due', (public.app_now() at time zone 'Australia/Sydney')::date,
                             'steady_cash', (select steady_cash from public.wallets where teen_id = v_teen)));
  update public.plans set next_due = (now() at time zone 'Australia/Sydney')::date + 7 where teen_id = v_teen and kind = 'steady';

  -- This week
  perform private.demo_task(v_teen, v_parent, 5, 'Cook a family dinner');
  perform private.demo_task(v_teen, v_parent, 2, 'Mow the lawn');
  perform private.demo_task(v_teen, v_parent, 1, 'Read for 30 minutes, four times', 'pending', p_note => 'Read every night this week.');

  -- Weekly tasks whose week has already rolled over are open again (as the weekly job does)
  update public.tasks set status = 'open', reopen_at = null
   where teen_id = v_teen and status = 'done' and repeats = 'weekly' and reopen_at <= now();

  perform set_config('app.now', '', true);
  perform set_config('app.story_now', '', true);
  perform set_config('app.in_decision', '', true);
  perform set_config('request.jwt.claims', '', true);
end $$;
