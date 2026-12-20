-- Stage 12b checks (migrations 032 and 033): test families and demo copies are left out of the
-- owner's counts; password-reset requests are limited, audited and refused for the demo family;
-- only server code can run them; a teen can change only their own nickname and avatar.
-- Paste into the SQL editor; everything rolls back (no real family is changed).

create or replace function pg_temp.run_stage12b_tests() returns table(result text) language plpgsql as $$
declare
  r text[] := '{}'; n int; n2 int; j jsonb; j2 jsonb; fid uuid; fid2 uuid; pid uuid; tid uuid; dfam uuid; dteen uuid; e text;
  owner jsonb := jsonb_build_object('sub', gen_random_uuid(), 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role', 'owner'));
begin
  begin
    -- ------------------------------------------------ which families are test families
    insert into public.families (name) values ('Rollback Ordinary') returning id into fid;
    insert into public.families (name) values ('E2E Rollback') returning id into fid2;
    select f.id into dfam from public.families f where f.is_demo limit 1;
    r := r || ((case when not private.is_test_family(fid) then 'PASS' else 'FAIL' end) || ' | an ordinary family is counted');
    r := r || ((case when not private.is_test_family(fid2) then 'PASS' else 'FAIL' end) || ' | a family''s name alone ("E2E…") doesn''t make it a test family');
    r := r || ((case when dfam is null or private.is_test_family(dfam) then 'PASS' else 'FAIL' end) || ' | demo families and private demo copies are test families');
    r := r || ((case when (select bool_and(private.is_test_family(p.family_id)) from public.parents p join auth.users u on u.id = p.id
                            where u.raw_app_meta_data ->> 'test_account' = 'true') then 'PASS' else 'FAIL' end)
               || ' | every family with a parent the server flagged as a test account is a test family');
    r := r || ((case when private.is_test_family(null) then 'PASS' else 'FAIL' end) || ' | no family (e.g. a visitor) is not counted as real');

    -- ------------------------------------------------ owner counts leave test families out
    perform set_config('request.jwt.claims', owner::text, true);
    execute 'set local role authenticated';
    j := public.owner_stats();
    execute 'reset role';
    select count(*) into n from public.families f where not private.is_test_family(f.id);
    r := r || ((case when (j ->> 'families')::int = n then 'PASS' else 'FAIL' end) || ' | owner stats count only real families (' || (j ->> 'families') || ')');
    delete from public.families where id = fid;
    execute 'set local role authenticated';
    j2 := public.owner_stats();
    execute 'reset role';
    r := r || ((case when (j2 ->> 'families')::int = (j ->> 'families')::int - 1 then 'PASS' else 'FAIL' end) || ' | removing an ordinary family takes one away');
    r := r || ((case when (j2 ->> 'teens')::int = (select count(*) from public.teens t where not private.is_test_family(t.family_id)) then 'PASS' else 'FAIL' end) || ' | owner stats teens leave test families out');
    -- Funnel: counts kept from before 032 are marked unclean and not shown.
    execute 'set local role authenticated';
    j := public.owner_onboarding(30);
    execute 'reset role';
    insert into private.onboarding_counts (day, role, event, step, clean, n) values ((now() at time zone 'Australia/Sydney')::date, 'visitor', 'start_viewed', '', false, 9999)
      on conflict do nothing;
    execute 'set local role authenticated';
    j2 := public.owner_onboarding(30);
    execute 'reset role';
    r := r || ((case when j = j2 then 'PASS' else 'FAIL' end) || ' | owner funnel ignores counts marked as not clean');
    perform set_config('request.jwt.claims', jsonb_build_object('role', 'anon')::text, true);
    execute 'set local role anon';
    perform public.track_onboarding('start_viewed', 'visitor', null);
    execute 'reset role';
    perform set_config('request.jwt.claims', owner::text, true);
    execute 'set local role authenticated';
    j2 := public.owner_onboarding(30);
    execute 'reset role';
    r := r || ((case when j <> j2 then 'PASS' else 'FAIL' end) || ' | a real visitor''s step is counted');
    -- Test parents' steps are not counted (demo copies and e2e families).
    select p.id, p.family_id into pid, fid2 from public.parents p join auth.users u on u.id = p.id where u.email ilike 'e2e-parent-%@example.com' limit 1;
    perform set_config('request.jwt.claims', jsonb_build_object('sub', pid, 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role', 'parent', 'family_id', fid2))::text, true);
    execute 'set local role authenticated';
    perform public.track_onboarding('tour_started', 'parent', null);
    execute 'reset role';
    perform set_config('request.jwt.claims', owner::text, true);
    execute 'set local role authenticated';
    j := public.owner_onboarding(30);
    execute 'reset role';
    r := r || ((case when j = j2 then 'PASS' else 'FAIL' end) || ' | a test parent''s step is not counted');

    -- ------------------------------------------------ password reset requests
    execute 'set local role service_role';
    j := public.svc_password_reset_request('rollback-nobody@nowhere.invalid', '203.0.113.9');
    j2 := public.svc_password_reset_request('rollback-nobody@nowhere.invalid', '203.0.113.9');
    execute 'reset role';
    r := r || ((case when j ->> 'reason' = 'no_account' and j ->> 'send' = 'false' then 'PASS' else 'FAIL' end) || ' | unknown email: nothing sent (' || (j ->> 'reason') || ')');
    r := r || ((case when j2 ->> 'reason' = 'limited' then 'PASS' else 'FAIL' end) || ' | the same email again within a minute is limited');
    select u.email, p.family_id into e, fid2 from auth.users u join public.parents p on p.id = u.id where u.email = 'e2e-parent-s12h@example.com';
    select count(*) into n from public.audit_log where family_id = fid2 and action = 'password_reset_email';
    execute 'set local role service_role';
    j := public.svc_password_reset_request(upper(e), '203.0.113.10');
    execute 'reset role';
    select count(*) into n2 from public.audit_log where family_id = fid2 and action = 'password_reset_email' and actor is null and details ? 'parent_id';
    r := r || ((case when j ->> 'reason' = 'test_address' and j ->> 'send' = 'false' then 'PASS' else 'FAIL' end) || ' | a test parent goes through every step but gets no real email (' || (j ->> 'reason') || ')');
    r := r || ((case when n2 = n + 1 then 'PASS' else 'FAIL' end) || ' | the request is written to the audit log');
    execute 'set local role service_role';
    perform public.svc_password_reset_request('rollback-a' || g || '@nowhere.invalid', '203.0.113.11') from generate_series(1, 10) g;
    j := public.svc_password_reset_request('rollback-b@nowhere.invalid', '203.0.113.11');
    execute 'reset role';
    r := r || ((case when j ->> 'reason' = 'limited' then 'PASS' else 'FAIL' end) || ' | more than 10 requests an hour from one address are limited');
    select u.email into e from auth.users u join public.parents p on p.id = u.id join public.families f on f.id = p.family_id
     where f.is_demo and not exists (select 1 from private.demo_visits v where v.family_id = f.id) limit 1;
    if e is not null then
      execute 'set local role service_role';
      j := public.svc_password_reset_request(e, '203.0.113.12');
      execute 'reset role';
      r := r || ((case when j ->> 'reason' = 'demo' and j ->> 'send' = 'false' then 'PASS' else 'FAIL' end) || ' | the demo family can''t ask for a reset');
    end if;
    -- Only server code can run these; nobody reads the request records.
    foreach e in array array['anon', 'authenticated'] loop
      begin
        execute format('set local role %I', e);
        perform public.svc_password_reset_request('x@y.invalid', '1.1.1.1');
        execute 'reset role';
        r := r || ('FAIL | ' || e || ' can''t ask for a reset directly');
      exception when insufficient_privilege then execute 'reset role'; r := r || ('PASS | ' || e || ' can''t ask for a reset directly'); end;
      begin
        execute format('set local role %I', e);
        perform public.svc_password_reset_done(gen_random_uuid(), null, true);
        execute 'reset role';
        r := r || ('FAIL | ' || e || ' can''t mark a reset done');
      exception when insufficient_privilege then execute 'reset role'; r := r || ('PASS | ' || e || ' can''t mark a reset done'); end;
      begin
        execute format('set local role %I', e);
        perform count(*) from private.password_resets;
        execute 'reset role';
        r := r || ('FAIL | ' || e || ' can''t read reset records');
      exception when insufficient_privilege then execute 'reset role'; r := r || ('PASS | ' || e || ' can''t read reset records'); end;
    end loop;
    r := r || ((case when (select relrowsecurity from pg_class where oid = 'private.password_resets'::regclass) then 'PASS' else 'FAIL' end) || ' | RLS on for password_resets');
    r := r || ((case when not exists (select 1 from information_schema.columns where table_schema = 'private' and table_name = 'password_resets' and column_name in ('email', 'ip')) then 'PASS' else 'FAIL' end) || ' | reset records keep only hashes (no email or IP)');
    -- Reset done: audit row, other phones logged out.
    select u.id, p.family_id into pid, fid2 from auth.users u join public.parents p on p.id = u.id where u.email = 'e2e-parent-s12a@example.com';
    execute 'set local role service_role';
    perform public.svc_password_reset_done(pid, gen_random_uuid(), true);
    execute 'reset role';
    r := r || ((case when not exists (select 1 from auth.sessions where user_id = pid) then 'PASS' else 'FAIL' end) || ' | a reset logs out the parent''s other phones');
    r := r || ((case when exists (select 1 from public.audit_log where family_id = fid2 and action = 'password_reset' and actor = pid and details ->> 'two_step' = 'true') then 'PASS' else 'FAIL' end) || ' | the reset is in the audit log (who, two-step)');

    -- ------------------------------------------------ teen profile
    select t.id, t.family_id into tid, fid2 from public.teens t join public.families f on f.id = t.family_id where not f.is_demo and private.is_test_family(f.id) and t.username is not null limit 1; -- a test family only
    perform set_config('request.jwt.claims', jsonb_build_object('sub', tid, 'role', 'authenticated', 'app_metadata', jsonb_build_object('role', 'teen', 'family_id', fid2))::text, true);
    execute 'set local role authenticated';
    perform public.teen_update_profile('  Rollback Nick ', 'owl');
    execute 'reset role';
    r := r || ((case when (select nickname = 'Rollback Nick' and avatar = 'owl' from public.teens where id = tid) then 'PASS' else 'FAIL' end) || ' | a teen changes their own nickname and avatar');
    foreach e in array array['x' || repeat('y', 30), '', 'Fine'] loop
      begin
        execute 'set local role authenticated';
        perform public.teen_update_profile(e, case when e = 'Fine' then 'dragon' else 'owl' end);
        execute 'reset role';
        r := r || ('FAIL | refused: nickname "' || left(e, 8) || '…" / avatar');
      exception when raise_exception then execute 'reset role'; r := r || ('PASS | refused: ' || sqlerrm); end;
    end loop;
    begin
      execute 'set local role authenticated';
      update public.teens set nickname = 'Direct' where id = tid;
      get diagnostics n = row_count;
      execute 'reset role';
      r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' | a teen can''t write the teens table directly');
    exception when insufficient_privilege then execute 'reset role'; r := r || text 'PASS | a teen can''t write the teens table directly'; end;
    select p.id into pid from public.parents p where p.family_id = fid2 limit 1;
    perform set_config('request.jwt.claims', jsonb_build_object('sub', pid, 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role', 'parent', 'family_id', fid2))::text, true);
    begin
      execute 'set local role authenticated';
      perform public.teen_update_profile('Parent', 'owl');
      execute 'reset role';
      r := r || text 'FAIL | a parent can''t use the teen''s profile change';
    exception when raise_exception then execute 'reset role'; r := r || text 'PASS | a parent can''t use the teen''s profile change'; end;
    select t.id, t.family_id into dteen, dfam from public.teens t join public.families f on f.id = t.family_id
     where f.is_demo and not exists (select 1 from private.demo_visits v where v.family_id = f.id) limit 1;
    if dteen is not null then
      perform set_config('request.jwt.claims', jsonb_build_object('sub', dteen, 'role', 'authenticated', 'app_metadata', jsonb_build_object('role', 'teen', 'family_id', dfam))::text, true);
      begin
        execute 'set local role authenticated';
        perform public.teen_update_profile('Hacked', 'owl');
        execute 'reset role';
        r := r || text 'FAIL | the shared demo teen can''t be renamed';
      exception when raise_exception then execute 'reset role'; r := r || text 'PASS | the shared demo teen can''t be renamed'; end;
    end if;

    raise exception 'stage12b_rollback';
  exception when others then if sqlerrm <> 'stage12b_rollback' then r := r || ('ERROR | ' || sqlerrm); end if;
  end;
  execute 'reset role';
  return query select unnest(r);
end $$;

select * from pg_temp.run_stage12b_tests();
