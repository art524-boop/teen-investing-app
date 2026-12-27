-- Stage 16 checks (migrations 077 on): safety messages and end dates, asking only for the details that
-- are needed, the six courses, and what goes with them. Rolled back.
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
declare r text[] := '{}'; a jsonb := pg_temp.family('safea', false); j jsonb; x text; c uuid; c2 uuid; s text; own_id uuid := gen_random_uuid(); own jsonb; sup jsonb; saf jsonb;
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
  perform private.housekeeping();
  r := r || pg_temp.res(exists (select 1 from public.support_cases where id = c), 'nor cleared away with age');
  r := r || pg_temp.res((select string_agg(coalesce(email, '-'), ',' order by ref) from public.support_cases where ref like 'TI-SV_') = '-,v2@example.com', 'a visitor''s email goes a year after the last answer, unless the complaint is still open');
  r := r || pg_temp.res((select string_agg(action, ',') from private.owner_log where action like '%16') = 'new16', 'the staff log is kept 7 years');
  perform private.delete_family((a ->> 'f')::uuid);
  r := r || pg_temp.res((select user_id is null and family_id is null from public.support_cases where id = c) and exists (select 1 from private.safety_notes where ref = s and body like 'Kept when this data was deleted. Teen: Teen safea, age 14%safea@family16.test%')
     and not exists (select 1 from public.support_cases where id = c2), 'deleting the family keeps the safety message and who it is about, and takes the rest');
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
