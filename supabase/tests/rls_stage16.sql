-- Stage 16 checks (migrations 077 on): safety messages and end dates, asking only for the details that
-- are needed, the new lessons, and what goes with them.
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
declare h text; begin execute p_sql; return 'ran'; exception when others then get stacked diagnostics h = pg_exception_hint; return sqlerrm || ' [' || coalesce(h, '') || ']'; end $$;
create or replace function pg_temp.as_user(c jsonb) returns void language plpgsql as $$
begin perform set_config('role', c ->> 'role', true); perform set_config('request.jwt.claims', c::text, true); end $$;
create or replace function pg_temp.as_admin() returns void language plpgsql as $$
begin perform set_config('role', 'postgres', true); perform set_config('request.jwt.claims', '', true); end $$;

-- A made-up family with one teen. `p_test` false: treated like a real family.
create or replace function pg_temp.family(p_tag text, p_test boolean) returns jsonb language plpgsql as $$
declare p uuid := gen_random_uuid(); t uuid := gen_random_uuid(); f uuid; now_s bigint := extract(epoch from now())::bigint;
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values (p, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_tag || case when p_test then '@example.com' else '@family16.test' end, '', now(),
            case when p_test then '{"provider":"email","test_account":true}' else '{"provider":"email"}' end::jsonb, jsonb_build_object('family_name', 'Fam ' || p_tag, 'display_name', 'Pat', 'consent', 'true'), now(), now());
  select family_id into f from public.parents where id = p;
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values (t, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', t || '@teens.invalid', '', jsonb_build_object('role', 'teen', 'family_id', f), '{}', now(), now());
  insert into public.teens (id, family_id, nickname, age_band, avatar, username, consent_at) values (t, f, 'Teen ' || p_tag, 14, 'koala', 's16_' || p_tag, now());
  return jsonb_build_object('p', p, 't', t, 'f', f,
    'parent', jsonb_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal2', 'session_id', gen_random_uuid(), 'app_metadata', jsonb_build_object('role', 'parent', 'family_id', f), 'amr', jsonb_build_array(jsonb_build_object('method', 'totp', 'timestamp', now_s))),
    'teen', jsonb_build_object('sub', t, 'role', 'authenticated', 'aal', 'aal1', 'session_id', gen_random_uuid(), 'app_metadata', jsonb_build_object('role', 'teen', 'family_id', f)));
end $$;

-- ------------------------------------------------------------------ 077: safety
create or replace function pg_temp.run_safety() returns setof text language plpgsql as $$
declare r text[] := '{}'; a jsonb := pg_temp.family('safea', false); j jsonb; x text; c uuid; c2 uuid; c3 uuid; s text; s2 text; own_id uuid := gen_random_uuid(); own jsonb; sup jsonb; saf jsonb;
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values (own_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'e2e-owner-s16@example.com', '{"role":"owner"}', '{}', now(), now());
  own := jsonb_build_object('sub', own_id, 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', '{"role":"owner"}'::jsonb);
  sup := own || '{"app_metadata":{"staff":"support"}}'; saf := own || '{"app_metadata":{"staff":"safety"}}';
  perform pg_temp.as_user(a -> 'teen');
  perform public.ask_for_help('help', 'tasks', 'My task was not approved and I do not know why');
  perform public.ask_for_help('help', 'other', 'He hits me when mum is away');
  j := public.ask_for_help('help', 'unsafe', 'Can someone talk to me please');
  r := r || pg_temp.res(jsonb_array_length(j) = 3 and j::text not like '%safety%', 'a teen can say they don''t feel safe, and sees only their own message');
  r := r || pg_temp.res(pg_temp.refused('select 1 from private.safety_cases') and pg_temp.refused('select 1 from private.safety_notes') and pg_temp.refused('select public.owner_safety()'), 'a teen can''t see the safety list');
  perform pg_temp.as_user(a -> 'parent');
  r := r || pg_temp.res(pg_temp.refused('select public.owner_safety()') and pg_temp.refused('select 1 from private.safety_cases') and public.my_cases() = '[]'::jsonb and (select count(*) from public.support_cases) = 0 and (select count(*) from public.support_messages) = 0
     and pg_temp.refused('select public.ask_for_help(''help'', ''unsafe'', ''hello there'')'), 'a parent sees none of it, not even that the teen wrote');
  perform pg_temp.as_admin();
  r := r || pg_temp.res(not exists (select 1 from public.audit_log where family_id = (a ->> 'f')::uuid and action = 'help_asked'), 'and it leaves nothing in the family''s history');
  r := r || pg_temp.res((select count(*) from private.safety_cases s join public.support_cases c on c.id = s.case_id where c.family_id = (a ->> 'f')::uuid) = 2 and (select bool_and(urgent) from private.safety_cases s join public.support_cases c on c.id = s.case_id where c.family_id = (a ->> 'f')::uuid), 'worrying words and the choice are marked, an ordinary message is not');
  r := r || pg_temp.res(exists (select 1 from private.problems_now() where key = 'safety'), 'the owner is told at the next check');

  perform pg_temp.as_user(sup); j := public.owner_cases('all');
  r := r || pg_temp.res(j::text not like '%He hits me%' and j::text not like '%talk to me please%' and j::text like '%My task was not approved%' and j -> 'counts' ->> 'safety' is null and pg_temp.refused('select public.owner_safety()'), 'a helper who answers messages can''t open them');
  select (e ->> 'id')::uuid into c2 from jsonb_array_elements(j -> 'cases') e where e ->> 'family_id' = a ->> 'f';
  perform public.owner_safety_mark(c2, true);
  r := r || pg_temp.res(public.owner_cases('all')::text not like '%My task was not approved%' and pg_temp.refused(format('select public.owner_safety_mark(%L, false, ''it is only about a task'')', c2)), 'a helper can mark one, and can''t take the mark off');

  perform pg_temp.as_user(saf); j := public.owner_safety();
  select (e ->> 'id')::uuid, e ->> 'ref' into c, s from jsonb_array_elements(j) e where e::text like '%He hits me%';
  r := r || pg_temp.res(c is not null and (select count(*) from jsonb_array_elements(j) e where e ->> 'family_id' = a ->> 'f') = 3, 'the safety contact sees them');
  r := r || pg_temp.res(pg_temp.says(format('select public.owner_case_reply(%L, '''', true)', c)) like '%locked record%', 'one can''t be closed with nothing written down');
  perform pg_temp.as_user(sup); r := r || pg_temp.res(pg_temp.refused(format('select public.owner_case_reply(%L, ''hello'')', c)) and pg_temp.refused(format('select public.owner_safety_note(%L, ''hello there'')', c)), 'and only they can answer or write in the record');
  perform pg_temp.as_user(saf); perform public.owner_safety_note(c, 'Called police on 131 444, reference 12345'); perform public.owner_case_reply(c, 'Thank you for telling us.');
  perform public.owner_safety_mark(c2, false, 'It is only about a task');
  r := r || pg_temp.res(public.owner_cases('all')::text like '%My task was not approved%', 'the safety contact can move one back, with a reason');
  perform pg_temp.as_admin();
  r := r || pg_temp.res(pg_temp.refused('update private.safety_notes set body = ''changed''') and pg_temp.refused('delete from private.safety_notes') and (select count(*) from private.owner_log where action like 'safety%' and detail::text like '%' || s || '%') >= 1, 'the record can''t be changed, and looking is written down');
  perform pg_temp.as_user(a -> 'teen');
  r := r || pg_temp.res(public.my_cases()::text like '%Thank you for telling us%', 'the teen reads the answer');
  perform public.case_reply(s, 'ok thanks');
  for i in 1..25 loop perform public.case_reply(s, 'message ' || i); end loop;
  r := r || pg_temp.res(true, 'a teen in trouble is never told they have written too much');
  perform pg_temp.as_admin();
  r := r || pg_temp.res(pg_temp.refused(format('delete from public.support_cases where id = %L', c)), 'the message can''t be deleted');
  update public.support_cases set status = 'closed', closed_at = now() - interval '9 years' where id = c;
  insert into public.support_cases (ref, kind, category, who, status, due_on, created_at, email) values ('TI-SV1', 'complaint', 'other', 'visitor', 'answered', current_date, now() - interval '2 years', 'v1@example.com'), ('TI-SV2', 'complaint', 'other', 'visitor', 'open', current_date, now() - interval '2 years', 'v2@example.com');
  insert into private.owner_log (action, detail, at) values ('old16', '{}', now() - interval '8 years'), ('new16', '{}', now() - interval '6 years');
  -- c is about safety; c2 and TI-SV3 turned out not to be. Only TI-SV3 is over a year old.
  select ref into s2 from public.support_cases where id = c2;
  insert into public.support_cases (ref, kind, category, who, status, due_on, created_at, closed_at) values ('TI-SV3', 'help', 'other', 'teen', 'closed', current_date, now() - interval '3 years', now() - interval '13 months') returning id into c3;
  insert into private.safety_cases (case_id, how) values (c3, 'words');
  insert into private.safety_notes (ref, body, by_user, at) values ('TI-SV3', 'Rang the school', own_id, now() - interval '13 months');
  update private.safety_cases set marked_at = now() - interval '13 months' where case_id = c3;
  perform private.housekeeping();
  r := r || pg_temp.res(exists (select 1 from public.support_cases where id = c) and exists (select 1 from public.support_cases where id = c3) and exists (select 1 from private.safety_notes where ref = 'TI-SV3'), 'nor cleared away with age, and what was done about it stays');
  r := r || pg_temp.res(private.safety_check_due(c3) and not private.safety_check_due(c) and (select text from private.problems_now() where key = 'safety_year') like '1 safety message hasn''t been looked at for a year.%', 'the owner is reminded to look at a kept one once a year');
  perform pg_temp.as_user(saf);
  r := r || pg_temp.res((select (e ->> 'check_due')::boolean from jsonb_array_elements(public.owner_safety()) e where e ->> 'ref' = 'TI-SV3'), 'and it is pointed out in the safety list');
  perform public.owner_safety_note(c3, 'Looked again: still needed.');
  perform pg_temp.as_admin();
  r := r || pg_temp.res(not private.safety_check_due(c3) and not exists (select 1 from private.problems_now() where key = 'safety_year'), 'writing that it is still needed settles it for another year');
  perform pg_temp.as_user(saf); perform public.owner_safety_mark(c3, false, 'The school says it was a play'); perform pg_temp.as_admin();
  r := r || pg_temp.res(pg_temp.refused('delete from private.safety_notes where ref = ''TI-SV3'''), 'with the mark off, the record still can''t be deleted by hand');
  perform private.housekeeping();
  r := r || pg_temp.res(not exists (select 1 from public.support_cases where id = c3) and not exists (select 1 from private.safety_notes where ref = 'TI-SV3')
     and exists (select 1 from public.support_cases where id = c2) and exists (select 1 from private.safety_notes where ref = s2), 'but it goes with its message, a year after the last answer and not before');
  r := r || pg_temp.res((select string_agg(coalesce(email, '-'), ',' order by ref) from public.support_cases where ref like 'TI-SV_') = '-,v2@example.com', 'a visitor''s email goes a year after the last answer, unless the complaint is still open');
  r := r || pg_temp.res((select string_agg(action, ',') from private.owner_log where action like '%16') = 'new16', 'the staff log is kept 7 years');
  perform private.delete_family((a ->> 'f')::uuid);
  r := r || pg_temp.res((select user_id is null and family_id is null from public.support_cases where id = c) and exists (select 1 from private.safety_notes where ref = s and body like 'Kept when this data was deleted. Teen: Teen safea, age 14%safea@family16.test%')
     and not exists (select 1 from public.support_cases where id = c2) and not exists (select 1 from private.safety_notes where ref = s2), 'deleting the family keeps the safety message and who it is about, and takes the rest');
  return query select unnest(r);
exception when others then
  get stacked diagnostics x = pg_exception_context;
  return query select unnest(r); return next 'FAIL | safety stopped: ' || sqlerrm || ' ' || left(x, 900);
end $$;
select * from pg_temp.run_safety();

-- ------------------------------------------------------------------ 078: only the details that are needed
create or replace function pg_temp.run_details() returns setof text language plpgsql as $$
declare r text[] := '{}'; a jsonb := pg_temp.family('deta', false); b jsonb := pg_temp.family('detb', true); z jsonb := pg_temp.family('detz', false); j jsonb; t uuid; f uuid; n integer;
begin
  t := (a ->> 't')::uuid; f := (a ->> 'f')::uuid;
  perform set_config('app.now', '2026-10-14 11:00:00+11', true);
  perform pg_temp.as_user(a -> 'parent');
  j := public.account_state();
  r := r || pg_temp.res(not (j ->> 'details')::boolean and j -> 'missing' in ('["documents"]'::jsonb, '[]'::jsonb), 'a real family is asked to read the documents and nothing else: ' || (j ->> 'missing'));
  r := r || pg_temp.res(pg_temp.says('select public.save_parent_legal(''{}'')') like '%[not_needed]%' and pg_temp.says(format('select public.save_teen_legal(%L, ''{}'')', t)) like '%[not_needed]%'
    and pg_temp.says(format('select public.save_tfn_choice(%L, ''provided'')', t)) like '%[not_needed]%' and pg_temp.says('select public.save_nominated_account(''A Name'', ''062000'', ''123'')') like '%[not_needed]%'
    and pg_temp.says('select public.submit_account_opening()') like '%[not_needed]%' and pg_temp.says('select public.save_account_purpose(''saving'', ''salary'')') like '%[not_needed]%', 'the server won''t take names, birth dates, tax or bank details either');
  if jsonb_array_length(j -> 'missing') > 0 then
    perform public.accept_documents(array(select (d ->> 'id')::uuid from jsonb_array_elements(j -> 'documents') d where d ->> 'accepted_at' is null and d ->> 'kind' in (select x ->> 'kind' from jsonb_array_elements(j -> 'documents') x)));
  end if;
  j := public.account_state();
  r := r || pg_temp.res((j ->> 'complete')::boolean and j ->> 'identity' = 'verified', 'then the account is ready');
  j := public.request_deposit(t, 500, 'payto', 'detail-dep-1');
  perform pg_temp.as_admin(); perform set_config('app.now', '2026-10-14 11:03:00+11', true); perform private.payments_tick(); perform pg_temp.as_user(a -> 'parent');
  r := r || pg_temp.res((select free_cash from public.wallets where teen_id = t) = 500 and not exists (select 1 from public.payto_agreements), 'example money arrives without a bank account: ' || (select free_cash from public.wallets where teen_id = t));
  perform public.ack_general_info(); perform public.ack_funds(array['EX01']);
  perform public.invest_now(t, '[{"etf_code":"EX01","amount":100}]', 'detail-buy-1');
  r := r || pg_temp.res(exists (select 1 from public.orders where teen_id = t), 'and can be invested');
  j := public.save_steady_plan(t, 25, 'weekly', '{"EX01":100}', 100, true);
  r := r || pg_temp.res((select active and paused_reason is null from public.plans where teen_id = t and kind = 'steady'), 'the steady plan starts without a bank account');
  r := r || pg_temp.res(pg_temp.says(format('select public.request_withdrawal(%L, 50, ''detail-out-0'')', t)) like 'Say what it''s for%', 'money out needs a reason');
  j := public.request_withdrawal(t, 50, 'detail-out-1', 'school');
  r := r || pg_temp.res(j ->> 'status' is not null and exists (select 1 from public.withdrawals where teen_id = t and account_last3 = '000'), 'money can be taken out again, to an example account');
  perform public.set_teen_age(t, 16);
  r := r || pg_temp.res((select age_band from public.teens where id = t) = 16 and pg_temp.refused(format('select public.set_teen_age(%L, 18)', t)), 'the parent keeps the age right, 13 to 17');
  perform pg_temp.as_user(z -> 'parent');
  r := r || pg_temp.res(pg_temp.refused(format('select public.set_teen_age(%L, 15)', t)), 'another parent can''t');
  perform pg_temp.as_user(a -> 'teen');
  r := r || pg_temp.res(pg_temp.refused(format('select public.set_teen_age(%L, 15)', t)), 'nor the teen');
  perform pg_temp.as_admin();
  r := r || pg_temp.res(private.keep_records(f, null) is null, 'closing leaves no money records behind: the money was an example');
  perform pg_temp.as_user(b -> 'parent'); j := public.account_state();
  r := r || pg_temp.res((j ->> 'details')::boolean and jsonb_array_length(j -> 'missing') > 1, 'made-up test families still walk through every step');
  perform pg_temp.as_admin(); update public.app_settings set value = 1 where key = 'ask_details';
  perform pg_temp.as_user(z -> 'parent'); j := public.account_state();
  r := r || pg_temp.res((j ->> 'details')::boolean and j -> 'missing' ? 'you' and pg_temp.says(format('select public.request_deposit(%L, 100, ''payto'', ''detail-dep-9'')', z ->> 't')) like '%[need_bank]%', 'one setting asks every family again, once a partner needs the details');
  perform pg_temp.as_admin();
  -- 079
  perform set_config('role', 'anon', true); perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  j := public.fund_facts('ex01');
  r := r || pg_temp.res(jsonb_array_length(j -> 'risks') = 3 and public.fund_facts('NOPE') is null and pg_temp.refused('select 1 from public.etfs'), 'anyone can read what a fund is, and nothing else');
  perform pg_temp.as_admin();
  r := r || pg_temp.res((select count(*) from public.etf_categories where cardinality(risks) = 3) = (select count(*) from public.etf_categories), 'every kind of fund has three plain risks');
  r := r || pg_temp.res(private.wx_scene_line('rain') like '%worth less%' and private.wx_scene_line('rain') not like '%a little%', 'a rainy month says the investments may be worth less');
  perform set_config('app.now', '2026-10-14 22:00:00+11', true);
  r := r || pg_temp.res(private.quiet_until(t) = '2026-10-15 07:00:00+11' and private.quiet_until((a ->> 'p')::uuid) is null, 'a teen''s phone is quiet from 9 pm to 7 am without asking, a parent''s only if they choose it');
  insert into public.notification_prefs (user_id, family_id, quiet_off) values (t, f, true);
  r := r || pg_temp.res(private.quiet_until(t) is null, 'and the teen can turn that off');
  return query select unnest(r);
end $$;
select * from pg_temp.run_details();

-- ------------------------------------------------------------------ 080: the new lessons
-- Answer a drawn check: `p_wrong` questions wrong, the rest right. `p_hard` false: every stretch question is one of them.
create or replace function pg_temp.fill(p_teen uuid, p_lesson text, p_wrong integer, p_spare_hard boolean default true) returns void language plpgsql as $$
begin
  update private.quiz_runs r set checked = (
    select jsonb_object_agg(q.id, case when x.n <= p_wrong then case when q.unit is null then q.options[1 + (a.correct_index + 1) % array_length(q.options, 1)] else (a.num * 3 + 999)::text end
                                       else case when q.unit is null then q.options[a.correct_index + 1] else a.num::text end end)
      from (select id, row_number() over (order by case when p_spare_hard then level else -level end, id) n from public.questions where id = any (r.questions)) x
      join public.questions q on q.id = x.id join public.question_answers a on a.question_id = q.id)
   where r.teen_id = p_teen and r.module_id = p_lesson;
end $$;
create or replace function pg_temp.run_courses() returns setof text language plpgsql as $$
declare r text[] := '{}'; a jsonb := pg_temp.family('coura', true); b jsonb := pg_temp.family('courb', true); j jsonb; k jsonb; t uuid := (a ->> 't')::uuid; q text; ans text; v text; n integer; m record;
begin
  perform pg_temp.as_admin(); perform set_config('app.now', '', true);
  r := r || pg_temp.res((select count(*) from public.modules where course is not null) = 48 and (select count(*) from public.modules where kind = 'case') = 6 and (select count(*) from public.modules where kind = 'scenario') = 12
     and not exists (select 1 from public.questions x left join public.question_answers y on y.question_id = x.id where y.question_id is null)
     and not exists (select 1 from public.modules mo where mo.mix is not null and cardinality(private.draw_lesson(null, mo.id)) <> 10)
     and not exists (select 1 from public.modules mo where mo.kind = 'case' and cardinality(private.draw_lesson(null, mo.id)) <> 6), 'six courses: 30 lessons of ten questions, 6 cases of six, 12 scenarios');
  perform pg_temp.as_user(a -> 'teen');
  r := r || pg_temp.res((select count(*) from jsonb_array_elements(public.reference_data() -> 'modules')) = 12, 'the app that is live now still gets its twelve modules');
  j := public.lesson_start('c1-curve');
  r := r || pg_temp.res(jsonb_array_length(j -> 'questions') = 10 and j::text not like '%correct%' and j::text not like '%tol%' and j -> 'checked' = '{}' and pg_temp.refused('select 1 from public.question_answers'), 'a check gives ten questions and no answers');
  r := r || pg_temp.res((public.lesson_start('c1-curve') -> 'questions' -> 0 ->> 'id') = (j -> 'questions' -> 0 ->> 'id'), 'coming back carries on with the same questions');
  perform pg_temp.as_admin();
  r := r || pg_temp.res(not exists (select 1 from public.modules mo where mo.mix is not null and (select count(*) from public.questions x where x.module_id = mo.id) <> 15), 'every lesson has fifteen questions to draw from');
  perform pg_temp.as_user(a -> 'teen');
  r := r || pg_temp.res(pg_temp.says('select public.lesson_start(''c2-share'')') like '%opens a little later%' and pg_temp.refused('select public.scenario_played(''c4-calm'')'), 'the second course is closed until the first is finished');
  r := r || pg_temp.res(pg_temp.says('select public.lesson_finish(''c1-curve'')') like '%Answer every question first%', 'a check can''t be finished half way');
  q := (select e ->> 'id' from jsonb_array_elements(j -> 'questions') e where e ->> 'unit' is null limit 1); ans := (select e -> 'options' ->> 0 from jsonb_array_elements(j -> 'questions') e where e ->> 'id' = q);
  k := public.lesson_check('c1-curve', q, ans); v := (select e -> 'options' ->> 1 from jsonb_array_elements(j -> 'questions') e where e ->> 'id' = q);
  r := r || pg_temp.res(public.lesson_check('c1-curve', q, v) = k and length(k ->> 'why') > 5, 'the first answer is the one that counts');
  r := r || pg_temp.res(pg_temp.refused('select public.lesson_check(''c1-curve'', ''c1-debt-1'', ''x'')') and pg_temp.refused(format('select public.submit_quiz(%L, ''{}'')', 'c1-curve')), 'a question from another lesson, or the old call, is refused');
  perform pg_temp.as_admin();
  r := r || pg_temp.res((select bool_and(z.is_right) from public.questions x join public.question_answers y on y.question_id = x.id cross join lateral private.mark_answer(x.id, case when x.unit is null then x.options[y.correct_index + 1] when x.unit = '$' then '$' || to_char(y.num, 'FM999,999,990.00') else y.num || ' ' || x.unit end) z where x.module_id like 'c%-%'), 'every right answer is marked right, however the number is typed');
  r := r || pg_temp.res(pg_temp.says('select * from private.mark_answer(''c1-curve-2'', ''lots'')') like '%Type a number%' and (select not z.is_right and z.answer = '$520' from private.mark_answer('c1-curve-2', '20') z), 'words aren''t a number, and a wrong number is told the right one');

  perform pg_temp.fill(t, 'c1-curve', 3); perform pg_temp.as_user(a -> 'teen'); j := public.lesson_finish('c1-curve');
  r := r || pg_temp.res(not (j ->> 'passed')::boolean and (j ->> 'score')::integer = 7 and j ->> 'credit_status' = 'none', '7 of 10 is not a pass and costs nothing');
  perform pg_temp.as_admin();
  r := r || pg_temp.res((select count(*) from unnest(private.draw_lesson(t, 'c1-curve')) x where not exists (select 1 from private.quiz_seen s where s.teen_id = t and s.module_id = 'c1-curve' and x = any (s.questions))) = 5, 'trying again brings five new questions');
  perform pg_temp.as_user(a -> 'teen');
  r := r || pg_temp.res(public.lesson_finish('c1-curve') = j, 'a second tap gets the same result');
  perform public.lesson_start('c1-curve'); perform pg_temp.as_admin(); perform pg_temp.fill(t, 'c1-curve', 2, false); perform pg_temp.as_user(a -> 'teen'); j := public.lesson_finish('c1-curve');
  r := r || pg_temp.res((j ->> 'score')::integer = 8 and (j ->> 'hard')::integer = 0 and not (j ->> 'passed')::boolean, '8 of 10 needs one of the harder questions');
  perform public.lesson_start('c1-curve'); perform pg_temp.as_admin(); perform pg_temp.fill(t, 'c1-curve', 2); perform pg_temp.as_user(a -> 'teen'); j := public.lesson_finish('c1-curve');
  r := r || pg_temp.res((j ->> 'passed')::boolean and (j ->> 'first_pass')::boolean and (select sum(change) from public.credit_ledger) = (select lesson_credits from public.families) or j ->> 'credit_status' = 'pending', 'a pass gives the family''s lesson credits, or asks the parent');
  n := coalesce((select sum(change) from public.credit_ledger), 0);
  perform public.lesson_start('c1-curve'); perform pg_temp.as_admin(); perform pg_temp.fill(t, 'c1-curve', 0); perform pg_temp.as_user(a -> 'teen'); j := public.lesson_finish('c1-curve');
  r := r || pg_temp.res((j ->> 'score')::integer = 10 and not (j ->> 'first_pass')::boolean and coalesce((select sum(change) from public.credit_ledger), 0) = n, 'passing again gives nothing more');
  perform public.scenario_played('c1-firstpay');
  r := r || pg_temp.res(coalesce((select sum(change) from public.credit_ledger), 0) = n and pg_temp.refused('select public.lesson_start(''c1-firstpay'')') and pg_temp.refused('select public.scenario_played(''c1-curve'')'), 'a scenario has no check and no credits');

  perform pg_temp.as_admin();
  for m in select id, kind from public.modules where course = 1 and kind <> 'scenario' and id <> 'c1-curve' order by kind desc loop
    r := r || case when private.course_open(t, 2) then array[pg_temp.res(false, 'course 2 opened early')] else '{}' end;
    perform pg_temp.as_user(a -> 'teen'); perform public.lesson_start(m.id); perform pg_temp.as_admin(); perform pg_temp.fill(t, m.id, 1); perform pg_temp.as_user(a -> 'teen'); j := public.lesson_finish(m.id); perform pg_temp.as_admin();
  end loop;
  r := r || pg_temp.res((j ->> 'course_done')::boolean and private.course_open(t, 2) and not private.course_open(t, 3), 'finishing the lessons and the case opens the next course, with no milestone and no money');
  perform pg_temp.as_user(a -> 'teen'); k := public.garden_state(t); perform pg_temp.as_admin();
  r := r || pg_temp.res('birdbath' = any (private.garden_unlocks(t)) and k -> 'features' = '[1]' and private.teen_badges(t, private.syd_today()) ? 'cert', 'a finished course adds its garden feature and badge');
  r := r || pg_temp.res((select (e ->> 'lessons')::integer from jsonb_array_elements(private.weekly_data((a ->> 'f')::uuid, now() - interval '1 day', now() + interval '1 day') -> 'teens') e) = 6, 'the weekly summary counts lessons, not scenarios');

  -- nothing that was open closes
  insert into public.milestones (teen_id, family_id, level, credits_total, amount, reached_at, approved_at) values ((b ->> 't')::uuid, (b ->> 'f')::uuid, 1, 100, 100, now() - interval '9 days', now() - interval '8 days');
  update public.teens set unlocked_level = 1 where id = (b ->> 't')::uuid; update public.app_settings set value = extract(epoch from now() - interval '1 day') where key = 'courses_since';
  r := r || pg_temp.res(private.course_open((b ->> 't')::uuid, 2) and not private.course_open((b ->> 't')::uuid, 3), 'a course opened by an earlier milestone stays open');
  update public.app_settings set value = extract(epoch from now() - interval '20 days') where key = 'courses_since';
  r := r || pg_temp.res(not private.course_open((b ->> 't')::uuid, 2), 'a later milestone doesn''t open one');
  insert into public.module_progress (teen_id, module_id, passed_at) select (b ->> 't')::uuid, id, now() from public.modules where topic_id = 1 and course is null;
  r := r || pg_temp.res(private.course_open((b ->> 't')::uuid, 2), 'finishing the old lessons of a topic still counts');

  -- lessons are for teens; a parent sees how it is going
  perform pg_temp.as_user(a -> 'parent');
  r := r || pg_temp.res(pg_temp.refused('select public.lesson_start(''c1-where'')') and pg_temp.refused('select public.lesson_finish(''c1-where'')') and pg_temp.refused('select public.scenario_played(''c1-firstpay'')') and to_regclass('public.parent_lessons') is null, 'a parent has no lessons to do, and nothing is kept about one');
  j := public.journey(t) -> 'totals';
  r := r || pg_temp.res((j ->> 'lessons')::integer = 6 and (j ->> 'tasks')::integer = 0 and (j ->> 'shoutouts')::integer = 0, 'a parent gets the totals: six lessons passed, the scenario not counted');
  perform pg_temp.as_user(b -> 'parent');
  r := r || pg_temp.res(pg_temp.refused(format('select public.journey(%L)', t)), 'another family sees none of it');

  -- still got it?
  perform pg_temp.as_user(a -> 'teen'); j := public.recall_start(); q := j -> 0 ->> 'id';
  r := r || pg_temp.res(jsonb_array_length(j) = 3 and not exists (select 1 from jsonb_array_elements(j) e where e ->> 'id' not like 'c1-%') and public.recall_check(q, coalesce(j -> 0 -> 'options' ->> 0, '1')) ->> 'lesson' like 'c1-%' and pg_temp.refused('select public.recall_check(''c2-share-1'', ''x'')'), 'three questions from lessons already passed');

  -- talking about it
  j := public.send_talk('explain', 'c1-curve', null, 'Growth earns its own growth, so the start matters.');
  r := r || pg_temp.res(j ->> 'title' = 'The curve nobody guesses' and pg_temp.refused('select public.send_talk(''explain'', ''c2-share'', null, ''x'')') and pg_temp.refused('insert into public.talks (family_id, teen_id, kind, ref, title) select family_id, id, ''question'', ''x'', ''x'' from public.teens'), 'a teen can explain a lesson they passed, not one they haven''t');
  perform public.send_talk('question', 'crash', 'What happens when you sell after a fall?');
  r := r || pg_temp.res(pg_temp.says('select public.send_talk(''question'', ''own:my dad hits me'', ''my dad hits me'')') like 'We didn’t send this%' and pg_temp.says('select public.send_talk(''question'', ''crash'', ''What is a crash?'', ''I don’t feel safe at home'')') like 'We didn’t send this%'
     and pg_temp.says('select public.send_talk(''explain'', ''c1-curve'', null, ''he hits me'')') like 'We didn’t send this%', 'words that may be about a teen''s safety are never passed to the parent');
  perform pg_temp.as_admin();
  r := r || pg_temp.res((select count(*) from public.talks where teen_id = (a -> 'teen' ->> 'sub')::uuid) = 2 and not exists (select 1 from public.talks where title ~ 'hits' or body ~ 'hits|safe'), 'and nothing of them is kept');
  r := r || pg_temp.res((select count(*) from public.notifications where user_id = (a -> 'parent' ->> 'sub')::uuid and url = '/parent/progress?teen=' || (a -> 'teen' ->> 'sub')) = 2, 'the parent''s alert opens on the teen who sent it');
  r := r || pg_temp.res(not exists (select 1 from public.question_answers ans join public.questions ask on ask.id = ans.question_id join public.modules les on les.id = ask.module_id where les.course is not null and (concat_ws(' ', ask.prompt, ask.options::text, ans.why) ~* '\mcourse [1-6]\M|\m(the|this|next|last) course\M')), 'no question or answer names a course');
  perform pg_temp.as_user(b -> 'parent'); r := r || pg_temp.res((select count(*) from public.talks) = 0, 'another family sees no talks');
  perform pg_temp.as_user(b -> 'teen'); r := r || pg_temp.res((select count(*) from public.talks) = 0, 'nor does another teen');
  perform public.talk_seen(gen_random_uuid()) from (select 1) z where false;
  perform pg_temp.as_user(a -> 'parent'); j := public.family_snapshot();
  perform public.talk_seen((j -> 'talks' -> 0 ->> 'id')::uuid);
  r := r || pg_temp.res(jsonb_array_length(j -> 'talks') = 2 and not (j ? 'parent_lessons') and j -> 'teens' -> 0 ->> 'learn_level' = '0' and (select count(*) from public.talks where seen_at is not null) = 1 and pg_temp.refused('select public.send_talk(''question'', ''x'', ''x'')'), 'the parent gets both, and can mark one as read');
  perform set_config('role', 'anon', true); perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  r := r || pg_temp.res(pg_temp.refused('select public.lesson_start(''c1-curve'')') and pg_temp.refused('select 1 from public.talks'), 'nobody without a log-in can use any of it');
  perform pg_temp.as_admin();
  return query select unnest(r);
end $$;
select * from pg_temp.run_courses();

-- ------------------------------------------------------------------ 081: one name for each thing, why I chose this, a reason for money out
create or replace function pg_temp.run_names() returns setof text language plpgsql as $$
declare r text[] := '{}'; a jsonb := pg_temp.family('na', true); b jsonb := pg_temp.family('nb', true); t uuid; tb uuid; j jsonb; s text;
begin
  t := (a ->> 't')::uuid; tb := (b ->> 't')::uuid;
  perform pg_temp.as_user(a -> 'parent');
  j := public.save_fund_note(t, 'EX07', '  It holds companies from   lots of countries. ');
  r := r || pg_temp.res(j ->> 'body' = 'It holds companies from lots of countries.' and (public.family_snapshot() -> 'fund_notes' -> 0 ->> 'etf_code') = 'EX07', 'a parent says why they chose a fund');
  j := public.save_fund_note(t, 'EX07', 'Because it is broad.');
  r := r || pg_temp.res((select count(*) from public.fund_notes) = 1 and (select body from public.fund_notes) = 'Because it is broad.', 'writing it again replaces it');
  r := r || pg_temp.res(pg_temp.refused(format('select public.save_fund_note(%L, ''EX07'', ''hello'')', tb)) and pg_temp.refused(format('select public.save_fund_note(%L, ''NOPE'', ''hello'')', t)) and pg_temp.refused(format('select public.save_fund_note(%L, ''EX07'', %L)', t, repeat('x', 141))), 'not for another family''s teen, a fund that isn''t there, or past 140 letters');
  r := r || pg_temp.res(pg_temp.refused(format('insert into public.fund_notes (teen_id, etf_code, family_id, body) values (%L, ''EX01'', %L, ''hello'')', t, a ->> 'f')) and pg_temp.refused('update public.fund_notes set body = ''hello''') and pg_temp.refused('delete from public.fund_notes'), 'nobody writes to the table by hand');
  perform pg_temp.as_user(a -> 'teen');
  r := r || pg_temp.res((select count(*) from public.fund_notes) = 1 and pg_temp.refused(format('select public.save_fund_note(%L, ''EX07'', ''mine'')', t)), 'the teen reads it and can''t change it');
  perform pg_temp.as_user(b -> 'parent'); r := r || pg_temp.res((select count(*) from public.fund_notes) = 0, 'another family''s parent sees none');
  perform pg_temp.as_user(b -> 'teen'); r := r || pg_temp.res((select count(*) from public.fund_notes) = 0, 'nor does their teen');
  perform set_config('role', 'anon', true); perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  r := r || pg_temp.res(pg_temp.refused('select 1 from public.fund_notes') and pg_temp.refused(format('select public.save_fund_note(%L, ''EX07'', ''hello'')', t)), 'nor anyone without a log-in');
  perform pg_temp.as_user(a -> 'parent');
  j := public.save_fund_note(t, 'EX07', ' ');
  r := r || pg_temp.res(j is null and (select count(*) from public.fund_notes) = 0, 'an empty line takes it away');
  perform pg_temp.as_admin();
  r := r || pg_temp.res(private.kind_words('milestone', 2) = 'Milestone 2' and private.kind_words('milestone') = 'Milestone' and private.kind_words('now') = 'Invest now', 'orders are named the way the app names them');
  r := r || pg_temp.res(private.pin_guarded('/rpc/set_teen_age'), 'changing a teen''s age needs the parent PIN');
  -- No old name is left in anything the server writes for people to read.
  select string_agg(distinct p.oid::regprocedure::text, ', ') into s from pg_proc p, regexp_split_to_table(p.prosrc, E'\n') l
   where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and l !~ '^\s*--' and l ~ '''[^'']*(Level |Module|Topic|wallet[. ]|pledge)[^'']*''' and l !~ 'raise|topic_unlocked|''wallet''';
  r := r || pg_temp.res(s is null, 'no "Level", "Module" or "Topic" in what the server writes · ' || coalesce(s, 'none'));
  return query select unnest(r);
end $$;
select * from pg_temp.run_names();
