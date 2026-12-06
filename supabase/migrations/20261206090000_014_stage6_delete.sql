-- Stage 6 (part 2): the two functions that delete data.
--   * private.delete_family / public.svc_delete_family: "Delete our family's data" (called only by
--     the delete-family Edge Function after the password and an authenticator code).
--   * private.reset_demo + a nightly job (3:10 am Sydney): puts the demo family back to its start.
-- Applying this file deletes nothing; it only creates the functions and the schedule.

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

-- ---------------------------------------------------------------------------
-- Test helpers (SQL editor / service role only): clear the join rate-limit our API test
-- triggers, and remove throwaway test families (names starting "E2E", @example.com parents).
-- ---------------------------------------------------------------------------
create or replace function private.clear_join_blocks()
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from private.join_failures;
  delete from private.join_blocks;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function private.delete_test_families()
returns integer language plpgsql security definer set search_path = '' as $$
declare f record; n integer := 0;
begin
  for f in select id from public.families where name like 'E2E%' and not is_demo loop
    perform private.delete_family(f.id);
    n := n + 1;
  end loop;
  -- test parents whose family is already gone
  perform set_config('app.deleting_family', 'on', true);
  delete from auth.users where email like 'e2e-parent-%@example.com';
  return n;
end $$;
revoke all on function private.clear_join_blocks(), private.delete_test_families() from public, anon, authenticated;
