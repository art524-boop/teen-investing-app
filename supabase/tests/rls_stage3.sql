-- Stage 3 RLS and quiz tests (topics, modules, questions, answers, attempts, progress, credits).
--
-- Run: paste into the Supabase SQL editor (or the MCP execute_sql tool). Builds two test
-- families, checks every rule, then rolls everything back. Every row should start with PASS.

create or replace function pg_temp.as_user(p_claims jsonb)
returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', coalesce(p_claims, '{}'::jsonb)::text, true);
  if p_claims is null then execute 'set local role anon'; else execute 'set local role authenticated'; end if;
end $$;

create or replace function pg_temp.as_admin()
returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end $$;

create or replace function pg_temp.res(ok boolean, name text)
returns text language sql as $$ select (case when ok then 'PASS' else 'FAIL' end) || ' | ' || name $$;

-- Answers for a module with exactly p_right correct (read as the database owner).
create or replace function pg_temp.answers(p_module text, p_right int)
returns jsonb language sql as $$
  select jsonb_object_agg(q.id, case when q.sort_order <= p_right then a.correct_index
                                     else (a.correct_index + 1) % array_length(q.options, 1) end)
  from public.questions q join public.question_answers a on a.question_id = q.id
  where q.module_id = p_module and q.sort_order <= 10
$$;

-- An attempt on the lesson's first ten questions, as on phones that began before attempts were kept.
create or replace function pg_temp.began(p_module text)
returns void language sql security definer as $$
  insert into private.quiz_runs (teen_id, module_id) values ((current_setting('request.jwt.claims', true)::jsonb ->> 'sub')::uuid, p_module) on conflict do nothing $$;

create or replace function pg_temp.run_stage3_tests()
returns table (result text)
language plpgsql as $$
declare
  r text[] := '{}';
  pa uuid := gen_random_uuid(); pb uuid := gen_random_uuid();
  ta1 uuid := gen_random_uuid(); ta2 uuid := gen_random_uuid();
  fa uuid; fb uuid;
  c_pa jsonb; c_pb jsonb; c_ta1 jsonb; c_ta2 jsonb;
  ans7 jsonb; ans8 jsonb; ans10_m1 jsonb; ans10_m2 jsonb; ans9_m5 jsonb;
  n bigint; s text; j jsonb; j2 jsonb; lvl int;
begin
  begin
    perform pg_temp.as_admin();
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values
      (pa, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 's3-a-' || pa || '@example.com', '',
       '{"provider":"email","test_account":true}', '{"family_name":"S3 Family A","display_name":"Sam","consent":"true"}', now(), now()),
      (pb, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 's3-b-' || pb || '@example.com', '',
       '{"provider":"email","test_account":true}', '{"family_name":"S3 Family B","display_name":"Bea","consent":"true"}', now(), now());
    select (raw_app_meta_data ->> 'family_id')::uuid into fa from auth.users where id = pa;
    select (raw_app_meta_data ->> 'family_id')::uuid into fb from auth.users where id = pb;
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values
      (ta1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ta1 || '@teens.invalid', '', jsonb_build_object('role', 'teen', 'family_id', fa), '{}', now(), now()),
      (ta2, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ta2 || '@teens.invalid', '', jsonb_build_object('role', 'teen', 'family_id', fa), '{}', now(), now());
    insert into public.teens (id, family_id, nickname, age_band, avatar, username, consent_at) values
      (ta1, fa, 'Mia', 14, 'koala', 's3test_a1', now()),
      (ta2, fa, 'Leo', 16, 'owl', 's3test_a2', now());
    ans7 := pg_temp.answers('m1', 7);
    ans8 := pg_temp.answers('m1', 8);
    ans10_m1 := pg_temp.answers('m1', 10);
    ans10_m2 := pg_temp.answers('m2', 10);
    ans9_m5 := pg_temp.answers('m5', 9);

    c_pa  := jsonb_build_object('sub', pa, 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role', 'parent', 'family_id', fa));
    c_pb  := jsonb_build_object('sub', pb, 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role', 'parent', 'family_id', fb));
    c_ta1 := jsonb_build_object('sub', ta1, 'role', 'authenticated', 'aal', 'aal1', 'app_metadata', jsonb_build_object('role', 'teen', 'family_id', fa));
    c_ta2 := jsonb_build_object('sub', ta2, 'role', 'authenticated', 'aal', 'aal1', 'app_metadata', jsonb_build_object('role', 'teen', 'family_id', fa));

    -- ---------------------------------------------------------- content and answers
    perform pg_temp.as_user(c_ta1);
    select (select count(*) from public.topics) * 10000 + (select count(*) from public.modules where course is null) * 1000 + (select count(*) from public.questions q join public.modules m on m.id = q.module_id where m.course is null) into n;
    r := r || pg_temp.res(n = 72300, 'teen reads 6 topics, 12 modules, 300 questions (' || n || ')');
    begin
      perform count(*) from public.question_answers;
      r := r || text 'FAIL | teen must not read correct answers';
    exception when insufficient_privilege then
      r := r || text 'PASS | teen cannot read correct answers (question_answers)';
    end;
    perform pg_temp.as_user(c_pa);
    begin
      perform count(*) from public.question_answers;
      r := r || text 'FAIL | parent must not read correct answers either';
    exception when insufficient_privilege then
      r := r || text 'PASS | parent cannot read correct answers either';
    end;
    perform pg_temp.as_user(null);
    begin
      perform count(*) from public.questions;
      r := r || text 'FAIL | anonymous must not read questions';
    exception when insufficient_privilege then
      r := r || text 'PASS | anonymous cannot read questions';
    end;

    -- ---------------------------------------------------------- start_quiz
    perform pg_temp.as_user(c_ta1);
    j := public.start_quiz('m1');
    r := r || pg_temp.res(jsonb_array_length(j -> 'questions') = 10, 'start_quiz returns 10 questions');
    r := r || pg_temp.res(position('correct' in j::text) = 0, 'start_quiz response contains no correct answers');
    r := r || pg_temp.res(jsonb_array_length(j -> 'questions' -> 0 -> 'options') = 3, 'each question has its 3 options');
    j2 := public.start_quiz('m1');
    r := r || pg_temp.res(
      (select string_agg(x ->> 'id', ',') from jsonb_array_elements(j -> 'questions') x)
      = (select string_agg(x ->> 'id', ',') from jsonb_array_elements(j2 -> 'questions') x),
      'starting again before finishing gives the same questions');
    begin
      perform public.start_quiz('m5');
      r := r || text 'FAIL | a locked topic must not start';
    exception when insufficient_privilege then
      r := r || text 'PASS | teen cannot start a quiz in a locked topic (topic 2)';
    end;
    begin
      perform public.submit_quiz('m5', ans9_m5);
      r := r || text 'FAIL | a locked topic must not be graded';
    exception when insufficient_privilege then
      r := r || text 'PASS | teen cannot submit a quiz in a locked topic';
    end;

    -- ---------------------------------------------------------- submit_quiz (automatic credits on)
    -- The fixed answers below are for the lesson's first ten questions, as on phones that began before attempts were kept.
    perform pg_temp.as_admin(); delete from private.quiz_runs where teen_id = ta1; perform pg_temp.as_user(c_ta1);
    perform pg_temp.began('m1');
    j := public.submit_quiz('m1', ans7);
    r := r || pg_temp.res((j ->> 'score')::int = 7 and not (j ->> 'passed')::boolean, '7/10 is "Not yet"');
    r := r || pg_temp.res((j ->> 'credits')::int = 0 and (select count(*) from public.credit_ledger where teen_id = ta1) = 0,
                          '7/10 costs nothing and gives no credits');
    r := r || pg_temp.res((select count(*) from jsonb_array_elements(j -> 'results') x where x -> 'correct_answer' <> 'null'::jsonb) = 0,
                          'a failed attempt does not reveal the correct answers');
    r := r || pg_temp.res((select count(*) from jsonb_array_elements(j -> 'results') x where (x ->> 'right')::boolean) = 7,
                          'the result says which answers were right');
    perform pg_temp.began('m1');
    j := public.submit_quiz('m1', ans10_m1);
    r := r || pg_temp.res((j ->> 'passed')::boolean and (j ->> 'first_pass')::boolean and (j ->> 'credits')::int = 3,
                          'first pass (10/10) gives 3 credits');
    r := r || pg_temp.res((select count(*) from jsonb_array_elements(j -> 'results') x where x ->> 'correct_answer' is not null) = 10,
                          'a pass shows the correct answers');
    perform pg_temp.began('m1');
    j := public.submit_quiz('m1', ans10_m1);
    perform pg_temp.began('m1');
    j2 := public.submit_quiz('m1', ans8);
    r := r || pg_temp.res((j ->> 'credits')::int = 0 and (j2 ->> 'credits')::int = 0 and (j2 ->> 'passed')::boolean,
                          'later passes (incl. 8/10) give no more credits');
    select count(*) into n from public.credit_ledger where teen_id = ta1 and source_type = 'module';
    r := r || pg_temp.res(n = 1, 'ledger has exactly one module credit after 3 passes (' || n || ')');
    select balance into n from public.teen_balances where teen_id = ta1;
    r := r || pg_temp.res(n = 3, 'balance is 3');
    select attempts * 100 + best_score into n from public.module_progress where teen_id = ta1 and module_id = 'm1';
    r := r || pg_temp.res(n = 410, 'progress: 4 attempts, best 10 (' || n || ')');
    begin
      perform pg_temp.began('m1');
      perform public.submit_quiz('m1', '{"m1-q01": 0}'::jsonb);
      r := r || text 'FAIL | an incomplete quiz must be refused';
    exception when raise_exception then
      r := r || text 'PASS | an incomplete quiz is refused';
    end;

    -- ---------------------------------------------------------- teen can't cheat
    begin
      insert into public.module_progress (teen_id, module_id, credit_status) values (ta1, 'm2', 'given');
      r := r || text 'FAIL | teen must not write progress';
    exception when insufficient_privilege then
      r := r || text 'PASS | teen cannot write module progress';
    end;
    begin
      update public.module_progress set credit_status = 'pending', passed_at = null where teen_id = ta1;
      r := r || text 'FAIL | teen must not edit progress';
    exception when insufficient_privilege then
      r := r || text 'PASS | teen cannot edit module progress';
    end;
    begin
      insert into public.credit_ledger (teen_id, change, reason, source_type) values (ta1, 3, 'Module: free', 'module');
      r := r || text 'FAIL | teen must not award themselves credits';
    exception when insufficient_privilege then
      r := r || text 'PASS | teen cannot award themselves credits';
    end;
    begin
      update public.teens set unlocked_level = 5 where id = ta1;
      r := r || text 'FAIL | teen must not unlock topics';
    exception when insufficient_privilege then
      r := r || text 'PASS | teen cannot change unlocked_level';
    end;
    begin
      perform public.unlock_next_topic(ta1);
      r := r || text 'FAIL | teen must not call unlock_next_topic';
    exception when insufficient_privilege then
      r := r || text 'PASS | teen cannot call unlock_next_topic';
    end;
    begin
      perform public.decide_module_credit(ta1, 'm1', 'approve');
      r := r || text 'FAIL | teen must not decide module credits';
    exception when insufficient_privilege then
      r := r || text 'PASS | teen cannot approve their own module credit';
    end;

    -- ---------------------------------------------------------- automatic credits off
    perform pg_temp.as_user(c_pa);
    begin
      perform public.unlock_next_topic(ta1);
      r := r || text 'FAIL | parent must not call unlock_next_topic directly';
    exception when insufficient_privilege then
      r := r || text 'PASS | parent cannot call unlock_next_topic directly (server only)';
    end;
    update public.families set module_auto_credit = false where id = fa;
    perform pg_temp.as_user(c_ta1);
    perform pg_temp.began('m2');
    j := public.submit_quiz('m2', ans10_m2);
    r := r || pg_temp.res(j ->> 'credit_status' = 'pending' and (j ->> 'credits')::int = 0, 'with automatic credits off, a pass is pending');
    select balance into n from public.teen_balances where teen_id = ta1;
    r := r || pg_temp.res(n = 3, 'pending pass adds nothing yet (balance 3)');
    perform pg_temp.as_user(c_pb);
    select count(*) into n from public.module_progress;
    r := r || pg_temp.res(n = 0, 'family B cannot see family A''s progress');
    begin
      perform public.decide_module_credit(ta1, 'm2', 'approve');
      r := r || text 'FAIL | family B must not decide';
    exception when raise_exception then
      r := r || text 'PASS | family B cannot approve family A''s module credit';
    end;
    perform pg_temp.as_user(c_pa);
    select count(*) into n from public.module_progress where credit_status = 'pending';
    r := r || pg_temp.res(n = 1, 'parent sees the pending module credit');
    j := public.decide_module_credit(ta1, 'm2', 'approve');
    j2 := public.decide_module_credit(ta1, 'm2', 'approve');
    r := r || pg_temp.res((j2 ->> 'already_decided')::boolean, 'a second approve is a no-op');
    select balance into n from public.teen_balances where teen_id = ta1;
    r := r || pg_temp.res(n = 6, 'approving adds 3 credits once (balance 6)');

    -- "Not yet" for a module credit, then the teen passes again
    perform pg_temp.as_user(c_ta2);
    perform pg_temp.began('m1');
    perform public.submit_quiz('m1', ans10_m1);
    perform pg_temp.as_user(c_pa);
    perform public.decide_module_credit(ta2, 'm1', 'not_yet', 'Let''s go over budgets together first');
    perform pg_temp.as_user(c_ta2);
    select credit_status || ': ' || credit_reason into s from public.module_progress where teen_id = ta2 and module_id = 'm1';
    r := r || pg_temp.res(s = 'not_yet: Let''s go over budgets together first', 'teen sees the "Not yet" reason for a module credit');
    select coalesce(sum(change), 0) into n from public.credit_ledger where teen_id = ta2;
    r := r || pg_temp.res(n = 0, '"Not yet" costs nothing');
    perform pg_temp.began('m1');
    j := public.submit_quiz('m1', ans10_m1);
    r := r || pg_temp.res(j ->> 'credit_status' = 'pending', 'passing again after "Not yet" goes back to the parent');

    -- ---------------------------------------------------------- unlock_next_topic (server only)
    perform pg_temp.as_admin();
    lvl := public.unlock_next_topic(ta1);
    r := r || pg_temp.res(lvl = 1, 'unlock_next_topic raises the level to 1');
    perform pg_temp.as_user(c_ta1);
    j := public.start_quiz('m5');
    r := r || pg_temp.res(jsonb_array_length(j -> 'questions') = 10, 'after unlocking, topic 2 (Investing basics) opens');
    begin
      perform public.start_quiz('m3');
      r := r || text 'FAIL | topic 3 must still be locked';
    exception when insufficient_privilege then
      r := r || text 'PASS | topic 3 is still locked';
    end;

    -- ---------------------------------------------------------- audit
    perform pg_temp.as_admin();
    select string_agg(distinct action, ',' order by action) into s from public.audit_log
     where family_id = fa and action in ('module_credit_auto', 'module_passed_pending', 'module_credit_approved', 'module_credit_not_yet', 'topic_unlocked');
    r := r || pg_temp.res(s = 'module_credit_approved,module_credit_auto,module_credit_not_yet,module_passed_pending,topic_unlocked',
                          'module credits, decisions and unlocks are in audit_log (' || coalesce(s, 'none') || ')');
    select count(*) into n from public.credit_ledger l where l.family_id = fa and l.source_type = 'module'
       and not exists (select 1 from public.audit_log a where a.family_id = fa and a.amount = l.change
                         and a.action in ('module_credit_auto', 'module_credit_approved'));
    r := r || pg_temp.res(n = 0, 'every module credit in the ledger has an audit entry');

    raise exception 'stage3_tests_rollback';
  exception when others then
    if sqlerrm <> 'stage3_tests_rollback' then
      r := r || ('ERROR | ' || sqlerrm);
    end if;
  end;
  perform pg_temp.as_admin();
  return query select unnest(r);
end $$;

select * from pg_temp.run_stage3_tests();
