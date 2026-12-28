-- Stage 15d checks (migration 072): the question bank, attempts held by the server, credits per lesson,
-- the garden sign, the plainer home, side-by-side totals and the owner's fund details.
-- Never run this file by itself: it has no begin and no rollback, and would leave made-up families behind.
-- scripts/test-db.sh adds them on a local database, scripts/golive/wrap-tests.mjs for the live one.
do $$ begin if coalesce(current_setting('teen.wrapped', true), '') <> 'yes' then raise exception 'Run this through scripts/test-db.sh or scripts/golive/wrap-tests.mjs. By itself it would leave made-up families behind.'; end if; end $$;
create or replace function pg_temp.res(ok boolean, what text) returns text language sql as $$
  select case when ok then 'PASS' else 'FAIL' end || ' | ' || what
$$;
create or replace function pg_temp.refused(p_sql text) returns boolean language plpgsql as $$
declare n integer;
begin execute p_sql; get diagnostics n = row_count; return n = 0; exception when others then return true; end $$;
create or replace function pg_temp.says(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'ran'; exception when others then return sqlerrm; end $$;
create or replace function pg_temp.as_user(c jsonb) returns void language plpgsql as $$
begin perform set_config('role', c ->> 'role', true); perform set_config('request.jwt.claims', c::text, true); end $$;
create or replace function pg_temp.as_admin() returns void language plpgsql as $$
begin perform set_config('role', 'postgres', true); perform set_config('request.jwt.claims', '', true); end $$;
-- Answers for the questions of an attempt, p_right of them right.
create or replace function pg_temp.ans(j jsonb, p_right int) returns jsonb language sql security definer as $$
  select jsonb_object_agg(x.v ->> 'id', case when x.n <= p_right then a.correct_index else (a.correct_index + 1) % 3 end)
    from jsonb_array_elements(j -> 'questions') with ordinality x(v, n) join public.question_answers a on a.question_id = x.v ->> 'id' $$;

create or replace function pg_temp.run_stage15d() returns setof text language plpgsql as $$
declare
  r text[] := '{}'; n int; j jsonb; k jsonb; a jsonb; s text; q text;
  pa uuid := gen_random_uuid(); pb uuid := gen_random_uuid(); ta uuid := gen_random_uuid(); t2 uuid := gen_random_uuid(); tb uuid := gen_random_uuid(); fa uuid; fb uuid; oid uuid := gen_random_uuid();
  cpa jsonb; cpb jsonb; cta jsonb; ct2 jsonb; ctb jsonb; own jsonb;
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
    (pa, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'e2e-parent-s15d-a@example.com', '', now(), '{"provider":"email","test_account":true}', '{"family_name":"S15d Family A","display_name":"Ann","consent":"true"}', now(), now()),
    (pb, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'e2e-parent-s15d-b@example.com', '', now(), '{"provider":"email","test_account":true}', '{"family_name":"S15d Family B","display_name":"Bea","consent":"true"}', now(), now());
  select family_id into fa from public.parents where id = pa; select family_id into fb from public.parents where id = pb;
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    select i, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', i || '@teens.invalid', '', jsonb_build_object('role', 'teen', 'family_id', f), '{}', now(), now() from (values (ta, fa), (t2, fa), (tb, fb)) z(i, f);
  insert into public.teens (id, family_id, nickname, age_band, avatar, username, consent_at) values (ta, fa, 'Mia', 14, 'koala', 's15d_a1', now()), (t2, fa, 'Leo', 16, 'owl', 's15d_a2', now()), (tb, fb, 'Zoe', 15, 'frog', 's15d_b1', now());
  cpa := jsonb_build_object('sub', pa, 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role', 'parent', 'family_id', fa));
  cpb := jsonb_build_object('sub', pb, 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role', 'parent', 'family_id', fb));
  cta := jsonb_build_object('sub', ta, 'role', 'authenticated', 'aal', 'aal1', 'app_metadata', jsonb_build_object('role', 'teen', 'family_id', fa));
  ct2 := cta || jsonb_build_object('sub', t2); ctb := jsonb_build_object('sub', tb, 'role', 'authenticated', 'aal', 'aal1', 'app_metadata', jsonb_build_object('role', 'teen', 'family_id', fb));
  own := jsonb_build_object('sub', oid, 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role', 'owner'));

  -- ------------------------------------------------------------------ the bank
  r := r || pg_temp.res((select min(c) = 25 and max(c) = 25 and count(*) = 12 from (select count(*) c from public.questions where module_id in (select id from public.modules where course is null) group by module_id) z), 'every lesson has 25 questions');
  r := r || pg_temp.res((select count(*) filter (where length(q.options[a.correct_index + 1]) > (select max(length(o)) from unnest(q.options) with ordinality t(o, pos) where pos <> a.correct_index + 1)) * 5 < count(*) * 2 from public.questions q join public.question_answers a on a.question_id = q.id), 'picking the longest answer is no better than guessing');
  r := r || pg_temp.res((select count(*) from public.questions q left join public.question_answers a on a.question_id = q.id where a.why is null or a.checked_on is null or (q.unit is null and a.correct_index >= array_length(q.options, 1)) or (array_length(q.options, 1) <> 3 and q.module_id in (select id from public.modules where course is null))) = 0, 'each has three answers, a reason and the day it was checked');
  r := r || pg_temp.res((select count(*) from public.questions q where q.unit is null and (select count(distinct lower(o)) from unnest(q.options) o) < array_length(q.options, 1)) = 0 and (select count(distinct (module_id, lower(prompt))) from public.questions) = (select count(*) from public.questions), 'no repeated question or answer');
  r := r || pg_temp.res((select count(*) from public.modules where kind <> 'scenario' and (talk is null or (course is null and array_length(key_points, 1) < 7))) = 0, 'every lesson has its key points and a question to talk about');

  -- ------------------------------------------------------------------ one attempt at a time
  perform pg_temp.as_user(cta); j := public.start_quiz('m1');
  perform pg_temp.as_admin();
  r := r || pg_temp.res((select jsonb_object_agg(level, c) from (select q.level, count(*) c from jsonb_array_elements(j -> 'questions') x join public.questions q on q.id = x ->> 'id' group by 1) z) = '{"1": 4, "2": 4, "3": 2}', 'a quiz has four easy, four middle and two hard questions');
  a := pg_temp.ans(j, 7); q := j -> 'questions' -> 9 ->> 'id'; -- the tenth is wrong on purpose
  perform pg_temp.as_user(cta);
  k := public.check_answer('m1', q, (a ->> q)::int);
  r := r || pg_temp.res(not (k ->> 'right')::boolean and k ->> 'why' <> '', 'a wrong answer says why');
  k := public.start_quiz('m1');
  r := r || pg_temp.res((select array_agg(x ->> 'id' order by o) from jsonb_array_elements(j -> 'questions') with ordinality z(x, o)) = (select array_agg(x ->> 'id' order by o) from jsonb_array_elements(k -> 'questions') with ordinality z(x, o)), 'clearing the phone does not start a new attempt');
  r := r || pg_temp.res(k -> 'checked' -> q ->> 'answer' = a ->> q and not (k -> 'checked' -> q ->> 'right')::boolean, 'and the answer already given comes back');
  k := public.check_answer('m1', q, ((a ->> q)::int + 2) % 3);
  r := r || pg_temp.res(not (k ->> 'right')::boolean and k ->> 'answer' = a ->> q, 'the first answer is the one that counts');
  s := pg_temp.says(format('select public.check_answer(%L, %L, 0)', 'm1', (select id from public.questions where module_id = 'm1' and position(id in j::text) = 0 limit 1)));
  r := r || pg_temp.res(s like 'That question is not in this quiz%', 'a question outside the attempt can''t be checked');
  k := public.submit_quiz('m1', a || jsonb_build_object(q, ((a ->> q)::int + 2) % 3));
  r := r || pg_temp.res((k ->> 'score')::int = 7 and not (k ->> 'passed')::boolean and (k ->> 'out_of')::int = 10, 'seven right is not a pass, whatever the phone sends for a checked answer');
  r := r || pg_temp.res(public.submit_quiz('m1', a) = k and (select count(*) from public.module_attempts where teen_id = ta and module_id = 'm1') = 1, 'sending it again after a lost answer gives the same score, once');
  r := r || pg_temp.res(public.check_answer('m1', q, 0) ->> 'answer' = a ->> q, 'and a second phone still holding it can finish');
  r := r || pg_temp.res(pg_temp.says(format('select public.submit_quiz(%L, %L)', 'm1', '{"m1-q01":0}')) like 'This quiz was already finished%', 'nothing is graded without an open quiz');
  k := public.start_quiz('m1');
  r := r || pg_temp.res((select count(*) from jsonb_array_elements(k -> 'questions') x where position(('"' || (x ->> 'id') || '"') in j::text) > 0) <= 0, 'the next attempt has ten different questions');
  r := r || pg_temp.res(k -> 'checked' = '{}'::jsonb, 'and starts clean, with no wait');

  -- ------------------------------------------------------------------ credits per lesson
  perform pg_temp.as_user(cpa);
  r := r || pg_temp.res(pg_temp.says('select public.set_lesson_credits(4)') like 'Choose 3, 5 or 10%' and pg_temp.says('select public.set_lesson_credits(null)') like 'Choose%', 'only 3, 5 or 10');
  r := r || pg_temp.res(pg_temp.refused(format('update public.families set lesson_credits = 10 where id = %L', fa)), 'not by writing the table');
  perform public.set_lesson_credits(5);
  r := r || pg_temp.res((public.family_snapshot() ->> 'lesson_credits')::int = 5, 'the family sees the new number');
  perform pg_temp.as_user(cta);
  r := r || pg_temp.res(pg_temp.refused('select public.set_lesson_credits(10)'), 'a teen can''t change it');
  k := public.submit_quiz('m1', pg_temp.ans(k, 9));
  r := r || pg_temp.res((k ->> 'passed')::boolean and (k ->> 'credits')::int = 5 and (select balance from public.teen_balances where teen_id = ta) = 5, 'a first pass gives five');
  k := public.submit_quiz('m1', pg_temp.ans(public.start_quiz('m1'), 10));
  r := r || pg_temp.res((k ->> 'credits')::int = 0 and (select balance from public.teen_balances where teen_id = ta) = 5, 'a second pass gives nothing more');
  perform pg_temp.as_admin();
  update public.families set module_auto_credit = false where id = fa;
  perform pg_temp.as_user(cta); perform public.submit_quiz('m2', pg_temp.ans(public.start_quiz('m2'), 10));
  perform pg_temp.as_user(cpa); perform public.set_lesson_credits(10); perform public.decide_module_credit(ta, 'm2', 'approve');
  r := r || pg_temp.res((select balance from public.teen_balances where teen_id = ta) = 10, 'a pass waiting for a yes keeps the number it was passed at');
  perform pg_temp.as_admin();
  r := r || pg_temp.res((select count(*) from public.audit_log where family_id = fa and action = 'lesson_credits_amount') = 2 and exists (select 1 from private.pin_guarded_calls where path = '/rpc/set_lesson_credits'), 'each change is recorded and asks for the PIN');

  -- ------------------------------------------------------------------ the garden sign
  perform pg_temp.as_user(cta);
  r := r || pg_temp.res(public.set_my_goal('  My   first car ') = 'My first car', 'a teen writes their own sign');
  r := r || pg_temp.res(pg_temp.says('select public.set_my_goal(''Save $500'')') like 'Leave out amounts%' and pg_temp.says('select public.set_my_goal(''500 dollars'')') like 'Leave out%', 'no amounts of money');
  r := r || pg_temp.res(pg_temp.says('select public.set_my_goal(''call 0412345678'')') like 'Leave out phone numbers%' and pg_temp.says('select public.set_my_goal(''me@home'')') like 'Leave out%', 'no numbers or links that find a person');
  r := r || pg_temp.res(pg_temp.says('select public.set_my_goal(''f.u c-k this'')') like 'Pick different%' or pg_temp.says('select public.set_my_goal(''sh1t'')') like 'Pick different%', 'rude words are refused, with letters swapped too');
  r := r || pg_temp.res(public.set_my_goal('Grape farm with a new hoe') is not null, 'ordinary words that contain others are fine');
  r := r || pg_temp.res(pg_temp.says('select public.set_my_goal(repeat(''a'', 41))') like 'Keep it to 40%', 'forty letters at most');
  perform pg_temp.as_user(cpb);
  perform public.remove_goal(ta);
  perform pg_temp.as_admin(); r := r || pg_temp.res((select goal from public.teens where id = ta) is not null, 'another family''s parent can''t remove it');
  perform pg_temp.as_user(ctb); r := r || pg_temp.res((select count(*) from public.teens where id = ta) = 0, 'or read it');
  perform pg_temp.as_user(cta); r := r || pg_temp.res(pg_temp.refused(format('select public.remove_goal(%L)', t2)) and pg_temp.refused(format('update public.teens set goal = ''x'' where id = %L', ta)), 'a teen can''t write around the checks');
  perform pg_temp.as_user(cpa); perform public.remove_goal(ta);
  r := r || pg_temp.res((select goal from public.teens where id = ta) is null, 'the parent can remove it');
  r := r || pg_temp.res(pg_temp.refused('select public.set_my_goal(''Parent words'')'), 'and can''t write it for them');

  -- ------------------------------------------------------------------ plainer home and side by side
  perform pg_temp.as_user(cta); r := r || pg_temp.res(pg_temp.says('select public.set_simple_home(true)') like 'The simpler view is for ages 16%', 'the simpler home is for 16 and up');
  perform pg_temp.as_user(ct2); perform public.set_simple_home(true);
  r := r || pg_temp.res((public.family_snapshot() -> 'teens' -> 0 ->> 'simple_home')::boolean and jsonb_array_length(public.family_snapshot() -> 'teens') = 1, 'a 16-year-old can choose it, and sees only themselves');
  r := r || pg_temp.res(not public.set_simple_home(false), 'and go back');
  r := r || pg_temp.res(pg_temp.refused(format('update public.families set show_side_by_side = true where id = %L', fa)), 'a teen can''t turn on side-by-side totals');
  perform pg_temp.as_user(cpa);
  r := r || pg_temp.res(not (public.family_snapshot() ->> 'show_side_by_side')::boolean, 'side-by-side totals start switched off');
  update public.families set show_side_by_side = true where id = fa;
  perform pg_temp.as_admin(); r := r || pg_temp.res((select count(*) from public.audit_log where family_id = fa and action = 'side_by_side_setting') = 1, 'turning them on is recorded');

  -- ------------------------------------------------------------------ fund details
  perform pg_temp.as_user(cpa); r := r || pg_temp.res(pg_temp.refused('select public.owner_funds()') and pg_temp.refused('select public.owner_fund_save(''EX01'', ''{"fee":1}'', ''because'', false)') and pg_temp.refused('update public.etfs set fee = 1'), 'a parent can''t change fund details');
  perform pg_temp.as_user(own);
  k := public.owner_fund_save('EX01', '{"fee":0.09,"status":"closed_to_new","new_documents":true}', '', true);
  r := r || pg_temp.res(not (k ->> 'saved')::boolean and k -> 'was' ->> 'fee' = '0.07' and k -> 'now' ->> 'status' = 'closed_to_new' and (select fee from public.etfs where code = 'EX01') = 0.07, 'the owner sees what would change before saving');
  r := r || pg_temp.res(pg_temp.says('select public.owner_fund_save(''EX01'', ''{"fee":0.09}'', '''', false)') like 'Write why%' and pg_temp.says('select public.owner_fund_save(''EX01'', ''{"fee":9}'', ''because'', false)') like 'The yearly fee%' and pg_temp.says('select public.owner_fund_save(''EX01'', ''{"code":"ZZ"}'', ''because'', false)') like 'That can%', 'a reason is needed and mistakes are caught');
  perform public.owner_fund_save('EX01', '{"fee":0.09,"status":"closed_to_new","new_documents":true}', 'New fee from the issuer', false);
  k := public.owner_funds();
  r := r || pg_temp.res(k -> 'history' -> 0 -> 'was' ->> 'fee' = '0.07' and k -> 'history' -> 0 ->> 'note' = 'New fee from the issuer' and (select documents_version from public.etfs where code = 'EX01') = 2, 'the change, the old values and the reason are kept');
  perform pg_temp.as_user(cpa);
  r := r || pg_temp.res(public.reference_data() -> 'etfs' -> 0 ->> 'code' = 'EX01' and (public.reference_data() -> 'etfs' -> 0 ->> 'fee')::numeric = 0.09, 'families see the new details');
  r := r || pg_temp.res(pg_temp.refused(format('select public.invest_now(%L, ''{"EX01":100}'', gen_random_uuid())', ta)), 'a fund closed to new money takes no new order');
  perform pg_temp.as_admin();
  return query select unnest(r);
end $$;
select * from pg_temp.run_stage15d();
