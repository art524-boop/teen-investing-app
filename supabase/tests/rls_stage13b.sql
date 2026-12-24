-- Stage 13b checks (migration 043): the parent PIN check fails closed for a parent who has a PIN,
-- and trusting a task or changing its credits needs the PIN on every route (API hook and a trigger on
-- tasks). Uses existing made-up test families (e2e-…@example.com) and rolls everything back.
-- A broken check is simulated with a sign-in whose session id is not a valid id, which makes the
-- unlock lookup itself error. Paste into the SQL editor.

create or replace function pg_temp.run_stage13b_tests() returns table(result text) language plpgsql as $$
declare
  r text[] := '{}'; n int; j jsonb; e text; tk uuid; tka uuid; cr int;
  pa uuid; fa uuid; pb uuid; fb uuid; ta uuid;
  old bigint := extract(epoch from now())::bigint - 400;
  cl_pa jsonb; cl_bad jsonb; cl_pb jsonb; cl_pb_bad jsonb; cl_ta jsonb;
begin
  begin
    select p.id, p.family_id, t.id into pa, fa, ta from public.parents p join auth.users u on u.id = p.id join public.teens t on t.family_id = p.family_id
     where u.email ilike 'e2e-parent-%@example.com' and t.username is not null limit 1;
    select p.id, p.family_id into pb, fb from public.parents p join auth.users u on u.id = p.id
     where u.email ilike 'e2e-parent-%@example.com' and p.family_id <> fa
       and not exists (select 1 from public.parent_pins x where x.parent_id = p.id)
       and exists (select 1 from public.teens te where te.family_id = p.family_id) limit 1;
    if pa is null or pb is null then raise exception 'needs two made-up test families'; end if;
    cl_pa := jsonb_build_object('sub', pa, 'role', 'authenticated', 'aal', 'aal2', 'session_id', gen_random_uuid(), 'app_metadata', jsonb_build_object('role', 'parent', 'family_id', fa),
                                'amr', jsonb_build_array(jsonb_build_object('method', 'totp', 'timestamp', old)));
    cl_bad := cl_pa || jsonb_build_object('session_id', 'not-a-session-id');
    cl_pb := jsonb_build_object('sub', pb, 'role', 'authenticated', 'aal', 'aal2', 'session_id', gen_random_uuid(), 'app_metadata', jsonb_build_object('role', 'parent', 'family_id', fb),
                                'amr', jsonb_build_array(jsonb_build_object('method', 'totp', 'timestamp', old)));
    cl_pb_bad := cl_pb || jsonb_build_object('session_id', 'not-a-session-id');
    -- Real sign-ins behind the made-up passes: a pass without one counts as logged out (Stage 15).
    insert into auth.sessions (id, user_id, created_at, updated_at) select (c ->> 'session_id')::uuid, (c ->> 'sub')::uuid, now(), now() from (values (cl_pa), (cl_pb)) v(c);
    cl_ta := jsonb_build_object('sub', ta, 'role', 'authenticated', 'app_metadata', jsonb_build_object('role', 'teen', 'family_id', fa));
    delete from public.parent_pins where parent_id = pa;  -- rolled back; start from "no PIN"
    insert into public.tasks (teen_id, title, category, credits, repeats, proof_type) values (ta, 'Rollback S13b task', 'Home', 5, 'weekly', 'none') returning id into tk;
    tka := tk;

    -- ------------------------------------------------ item 1: fail closed for PIN holders only
    perform set_config('request.path', '/rpc/approve_all', true);
    perform set_config('request.method', 'POST', true);
    perform set_config('request.jwt.claims', cl_pb_bad::text, true);
    begin perform hooks.pre_request(); r := r || text 'PASS | no PIN: a broken check never blocks the parent';
    exception when others then r := r || ('FAIL | no PIN: a broken check never blocks the parent (' || sqlerrm || ')'); end;
    insert into public.parent_pins (parent_id, family_id, device_id, pin_hash) values (pa, fa, 'rls13bdevice00000001', 'x');
    perform set_config('request.jwt.claims', cl_bad::text, true);
    begin perform hooks.pre_request(); r := r || text 'FAIL | PIN set + the check errors: the request is refused';
    exception when others then
      get stacked diagnostics e = pg_exception_hint;
      r := r || ((case when sqlstate = '42501' and e = 'pin_check_failed' and sqlerrm = 'Something went wrong. Try again.' then 'PASS' else 'FAIL' end)
                 || ' | PIN set + the check errors: refused with "' || sqlerrm || '" (' || coalesce(e, '') || ')');
    end;
    foreach e in array array['/rpc/add_practice_money', '/rpc/invest_now', '/rpc/set_task_trusted', '/rpc/decide_submission'] loop
      perform set_config('request.path', e, true);
      begin perform hooks.pre_request(); r := r || ('FAIL | …also for ' || e);
      exception when others then r := r || ((case when sqlstate = '42501' then 'PASS' else 'FAIL' end) || ' | …also for ' || e); end;
    end loop;
    update public.parent_pins set disabled_at = now() where parent_id = pa;
    perform set_config('request.path', '/rpc/approve_all', true);
    begin perform hooks.pre_request(); r := r || text 'FAIL | a PIN switched off after wrong tries still counts: a broken check is refused';
    exception when others then
      get stacked diagnostics e = pg_exception_hint;
      r := r || ((case when e = 'pin_check_failed' then 'PASS' else 'FAIL' end) || ' | a PIN switched off after wrong tries still counts: a broken check is refused');
    end;
    update public.parent_pins set disabled_at = null where parent_id = pa;
    perform set_config('request.path', '/rpc/family_snapshot', true);
    begin perform hooks.pre_request(); r := r || text 'PASS | …but reading (family_snapshot) still works';
    exception when others then r := r || text 'FAIL | …but reading (family_snapshot) still works'; end;
    perform set_config('request.path', '/rpc/approve_all', true);
    perform set_config('request.jwt.claims', cl_pa::text, true);
    begin perform hooks.pre_request(); r := r || text 'FAIL | PIN set, check works, not unlocked: asks for the PIN';
    exception when others then
      get stacked diagnostics e = pg_exception_hint;
      r := r || ((case when e = 'pin_required' then 'PASS' else 'FAIL' end) || ' | PIN set, check works, not unlocked: asks for the PIN');
    end;
    insert into public.parent_unlocks (session_id, parent_id, device_id) values ((cl_pa ->> 'session_id')::uuid, pa, 'rls13bdevice00000001');
    begin perform hooks.pre_request(); r := r || text 'PASS | PIN set and unlocked: the request goes ahead';
    exception when others then r := r || ('FAIL | PIN set and unlocked: the request goes ahead (' || sqlerrm || ')'); end;
    perform set_config('request.jwt.claims', cl_ta::text, true);
    begin perform hooks.pre_request(); r := r || text 'PASS | teens are never asked';
    exception when others then r := r || text 'FAIL | teens are never asked'; end;
    perform set_config('request.jwt.claims', cl_bad::text, true);
    j := public.parent_pin_state();
    r := r || ((case when (j ->> 'any_pin')::boolean and (j ->> 'check_failed')::boolean and not (j ->> 'unlocked')::boolean then 'PASS' else 'FAIL' end)
               || ' | parent_pin_state reports a failed check as locked (' || j::text || ')');
    perform set_config('request.jwt.claims', cl_pb_bad::text, true);
    j := public.parent_pin_state();
    r := r || ((case when not (j ->> 'any_pin')::boolean and not (j ->> 'check_failed')::boolean and (j ->> 'unlocked')::boolean then 'PASS' else 'FAIL' end)
               || ' | parent_pin_state: no PIN stays unlocked');

    -- ------------------------------------------------ item 2: trusting a task / changing credits needs the PIN
    delete from public.parent_unlocks where parent_id = pa;
    perform set_config('request.jwt.claims', cl_pa::text, true);
    execute 'set local role authenticated';
    begin
      update public.tasks set credits = 50 where id = tk;
      execute 'reset role';
      r := r || text 'FAIL | PIN set, not unlocked: changing a task''s credits is refused';
    exception when others then
      get stacked diagnostics e = pg_exception_hint;
      execute 'reset role';
      r := r || ((case when e = 'pin_required' then 'PASS' else 'FAIL' end) || ' | PIN set, not unlocked: changing a task''s credits is refused (' || coalesce(e, sqlerrm) || ')');
    end;
    execute 'set local role authenticated';
    begin
      perform public.set_task_trusted(tk, true);
      execute 'reset role';
      r := r || text 'FAIL | …and trusting it is refused even when called directly (not through the API)';
    exception when others then
      get stacked diagnostics e = pg_exception_hint;
      execute 'reset role';
      r := r || ((case when e = 'pin_required' then 'PASS' else 'FAIL' end) || ' | …and trusting it is refused even when called directly (not through the API)');
    end;
    execute 'set local role authenticated';
    begin
      update public.tasks set title = 'Rollback S13b renamed', due_date = null where id = tk;
      execute 'reset role';
      r := r || text 'PASS | changing only the name or due date doesn''t need the PIN';
    exception when others then execute 'reset role'; r := r || ('FAIL | changing only the name or due date doesn''t need the PIN (' || sqlerrm || ')'); end;
    perform set_config('request.jwt.claims', cl_bad::text, true);
    execute 'set local role authenticated';
    begin
      update public.tasks set credits = 50 where id = tk;
      execute 'reset role';
      r := r || text 'FAIL | a broken check refuses a credits change too';
    exception when others then
      get stacked diagnostics e = pg_exception_hint;
      execute 'reset role';
      r := r || ((case when e = 'pin_check_failed' then 'PASS' else 'FAIL' end) || ' | a broken check refuses a credits change too');
    end;
    perform set_config('request.jwt.claims', cl_pa::text, true);
    insert into public.parent_unlocks (session_id, parent_id, device_id) values ((cl_pa ->> 'session_id')::uuid, pa, 'rls13bdevice00000001');
    execute 'set local role authenticated';
    begin
      update public.tasks set credits = 50 where id = tk;
      perform public.set_task_trusted(tk, true);
      execute 'reset role';
      select credits into cr from public.tasks where id = tk and trusted;
      r := r || ((case when cr = 50 then 'PASS' else 'FAIL' end) || ' | after the PIN: credits change and trust both work');
    exception when others then execute 'reset role'; r := r || ('FAIL | after the PIN: credits change and trust both work (' || sqlerrm || ')'); end;
    -- a parent without a PIN is never asked (their own family's task)
    select t.id into tk from public.tasks t join public.teens te on te.id = t.teen_id where te.family_id = fb limit 1;
    if tk is null then
      insert into public.tasks (teen_id, title, category, credits, repeats, proof_type)
        select te.id, 'Rollback S13b task B', 'Home', 5, 'weekly', 'none' from public.teens te where te.family_id = fb limit 1 returning id into tk;
    end if;
    if tk is null then r := r || text 'FAIL | a parent without a PIN changes credits as before (no task to try)';
    else
      perform set_config('request.jwt.claims', cl_pb::text, true);
      execute 'set local role authenticated';
      begin
        update public.tasks set credits = credits + 1 where id = tk;
        execute 'reset role';
        r := r || text 'PASS | a parent without a PIN changes credits as before';
      exception when others then execute 'reset role'; r := r || ('FAIL | a parent without a PIN changes credits as before (' || sqlerrm || ')'); end;
    end if;
    -- teens still can't touch credits at all
    perform set_config('request.jwt.claims', cl_ta::text, true);
    execute 'set local role authenticated';
    begin
      update public.tasks set credits = 999 where teen_id = ta;
      get diagnostics n = row_count;
      execute 'reset role';
      r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' | a teen can''t change task credits');
    exception when insufficient_privilege then execute 'reset role'; r := r || text 'PASS | a teen can''t change task credits'; end;
    -- server jobs (no sign-in) are never blocked: a real credits change on the task of the parent WITH a
    -- PIN, after their unlock is gone, so the trigger runs and would refuse anyone signed in
    delete from public.parent_unlocks where parent_id = pa;
    perform set_config('request.jwt.claims', '', true);
    begin
      update public.tasks set credits = credits + 1 where id = tka;
      r := r || text 'PASS | server jobs (no sign-in) are never asked';
    exception when others then r := r || text 'FAIL | server jobs (no sign-in) are never asked'; end;
    select count(*) into n from pg_trigger where tgname = 'tasks_pin_guard' and tgrelid = 'public.tasks'::regclass and tgenabled = 'O';
    r := r || ((case when n = 1 then 'PASS' else 'FAIL' end) || ' | the tasks trigger is on');

    raise exception 'stage13b_rollback';
  exception when others then if sqlerrm <> 'stage13b_rollback' then r := r || ('ERROR | ' || sqlerrm); end if;
  end;
  execute 'reset role';
  return query select unnest(r);
end $$;

select * from pg_temp.run_stage13b_tests();
