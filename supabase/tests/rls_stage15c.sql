-- Stage 15c checks (migrations 070 and 071): phones, backup codes and recovery, email and identity,
-- new documents, turning 18, help and complaints, emails, and the owner's console.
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
create or replace function pg_temp.at(d date, t time) returns void language sql as $$
  select set_config('app.now', ((d + t) at time zone 'Australia/Sydney')::text, true) $$;

create or replace function pg_temp.run_stage15c() returns setof text language plpgsql as $$
declare
  r text[] := '{}'; n int; j jsonb; s text; x text; d0 date; v numeric; v2 numeric;
  pa uuid := gen_random_uuid(); pb uuid := gen_random_uuid(); ta uuid := gen_random_uuid(); tb uuid := gen_random_uuid(); t2 uuid := gen_random_uuid(); fa uuid; fb uuid; o uuid; a uuid; own_id uuid := gen_random_uuid();
  s1 uuid := gen_random_uuid(); s2 uuid := gen_random_uuid(); s3 uuid := gen_random_uuid(); ya uuid := gen_random_uuid(); fy uuid; c uuid;
  cpa jsonb; cpb jsonb; cta jsonb; cold jsonb; cya jsonb; anon jsonb := '{"role":"anon"}'; svc jsonb := '{"role":"service_role"}'; own jsonb;
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
    (pa, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'e2e-parent-s15c-a@example.com', '', now(), '{"provider":"email","test_account":true}', '{"family_name":"S15c Family A","display_name":"Ann","consent":"true"}', now(), now()),
    (pb, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'e2e-parent-s15c-b@example.com', '', now(), '{"provider":"email","test_account":true}', '{"family_name":"S15c Family B","display_name":"Bea","consent":"true"}', now(), now());
  select family_id into fa from public.parents where id = pa; select family_id into fb from public.parents where id = pb;
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    select i, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', i || '@teens.invalid', '', jsonb_build_object('role', 'teen', 'family_id', f), '{}', now(), now() from (values (ta, fa), (t2, fa), (tb, fb)) z(i, f);
  insert into public.teens (id, family_id, nickname, age_band, avatar, username, consent_at) values (ta, fa, 'Mia', 14, 'koala', 's15c_a1', now()), (t2, fa, 'Leo', 13, 'owl', 's15c_a2', now()), (tb, fb, 'Zoe', 15, 'frog', 's15c_b1', now());
  insert into public.identity_checks (parent_id, family_id, status, method, decided_at) values (pa, fa, 'verified', 'stub_auto', now()), (pb, fb, 'verified', 'stub_auto', now());
  insert into public.parent_legal (parent_id, family_id, legal_first_name, legal_last_name, date_of_birth, address_line1, suburb, state, postcode, mobile, tax_resident_au) values (pa, fa, 'Ann', 'Test', '1980-01-01', '1 Test St', 'Sydney', 'NSW', '2000', '0400000000', true);
  insert into public.teen_legal (teen_id, family_id, legal_first_name, legal_last_name, date_of_birth, relationship, tfn_choice)
    select i, f, 'Test', 'Teen', current_date - 5200, 'parent', 'not_provided' from (values (ta, fa), (t2, fa), (tb, fb)) z(i, f);
  cold := jsonb_build_object('sub', pa, 'role', 'authenticated', 'aal', 'aal2', 'session_id', gen_random_uuid(), 'app_metadata', jsonb_build_object('role', 'parent', 'family_id', fa),
                             'amr', jsonb_build_array(jsonb_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint - 4000)));
  cpa := cold || jsonb_build_object('amr', jsonb_build_array(jsonb_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)));
  cpb := jsonb_build_object('sub', pb, 'role', 'authenticated', 'aal', 'aal2', 'session_id', gen_random_uuid(), 'app_metadata', jsonb_build_object('role', 'parent', 'family_id', fb), 'amr', cpa -> 'amr');
  cta := jsonb_build_object('sub', ta, 'role', 'authenticated', 'aal', 'aal1', 'session_id', gen_random_uuid(), 'app_metadata', jsonb_build_object('role', 'teen', 'family_id', fa));
  own := jsonb_build_object('sub', pb, 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role', 'owner'));


  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values (own_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'e2e-owner-s15c@example.com', '{"role":"owner"}', '{}', now(), now());
  own := jsonb_build_object('sub', own_id, 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role', 'owner'));
  insert into auth.sessions (id, user_id, created_at, updated_at, aal, user_agent) values (s1, pa, now(), now(), 'aal2', 'Phone one'), (s2, pa, now() - interval '10 minutes', now(), 'aal2', 'Phone two'), (s3, ta, now(), now(), 'aal1', 'Teen phone');
  cpa := cpa || jsonb_build_object('session_id', s1); cta := cta || jsonb_build_object('session_id', s3);
  insert into public.document_acceptances (parent_id, family_id, document_id) select pa, fa, d.id from private.docs_to_accept() d;

  -- ------------------------------------------------------------------ phones
  perform pg_temp.as_user(cpa);
  r := r || pg_temp.res(public.seen_device('11111111-1111-4111-8111-111111111111'), 'the first phone is not reported as new');
  perform pg_temp.as_user(cpa || jsonb_build_object('session_id', s2));
  r := r || pg_temp.res(not public.seen_device('22222222-2222-4222-8222-222222222222'), 'a second phone is new');
  perform pg_temp.as_admin(); perform private.signin_tick();
  r := r || pg_temp.res((select count(*) from public.notifications where user_id = pa and title like 'New phone%') = 1 and (select count(*) from private.email_outbox where user_id = pa and subject like 'New phone%') = 1, 'the new phone is reported once, in the app and by email');
  perform private.signin_tick();
  r := r || pg_temp.res((select count(*) from public.notifications where user_id = pa and title like 'New phone%') = 1, 'and not again');
  perform pg_temp.as_user(cpa); j := public.my_phones();
  r := r || pg_temp.res(jsonb_array_length(j -> 'mine') = 2 and j -> 'teens' -> 0 ->> 'nickname' = 'Mia' and jsonb_array_length(j -> 'teens' -> 0 -> 'phones') = 1, 'the parent sees their phones and each teen''s');
  perform pg_temp.as_user(cpb);
  r := r || pg_temp.res(jsonb_array_length(public.my_phones() -> 'mine') = 0 and pg_temp.refused(format('select public.log_out_phone(null, %L)', ta)), 'another parent sees none of it and can''t log the teen out');
  s := pg_temp.says(format('select public.log_out_phone(%L, null)', s1)); perform pg_temp.as_admin();
  r := r || pg_temp.res(exists (select 1 from auth.sessions where id = s1), 'another parent can''t log my phone out');
  perform pg_temp.as_user(cta);
  r := r || pg_temp.res(pg_temp.refused('select public.my_phones()'), 'a teen can''t see or end anyone''s phones');
  perform pg_temp.as_user(cpa); perform public.log_out_phone(null, ta);
  perform pg_temp.as_user(cta);
  r := r || pg_temp.res(pg_temp.says('select hooks.pre_request()') like '%signed_out%', 'the teen''s phone stops working at once');
  perform pg_temp.as_user(cpa); perform public.log_out_phone();
  r := r || pg_temp.res(jsonb_array_length(public.my_phones() -> 'mine') = 1 and pg_temp.says('select hooks.pre_request()') = 'ran', '"every other phone" keeps this one');
  perform pg_temp.as_user(cpa || jsonb_build_object('session_id', s2));
  r := r || pg_temp.res(pg_temp.says('select hooks.pre_request()') like '%signed_out%', 'the other phone stops working at once');

  -- ------------------------------------------------------------------ backup codes and recovery
  perform pg_temp.as_user(cpa);
  r := r || pg_temp.res(pg_temp.refused(format('select public.svc_backup_codes_set(%L, array_fill(''x''::text, array[10]))', pa)) and pg_temp.refused('select 1 from private.backup_codes'), 'codes are made and read by the server only');
  perform pg_temp.as_user(svc);
  perform public.svc_backup_codes_set(pa, (select array_agg('h' || g) from generate_series(1, 10) g));
  r := r || pg_temp.res(public.svc_backup_code_use(pa, 'h3') = 'ok' and public.svc_backup_code_use(pa, 'h3') = 'no', 'a backup code works once');
  r := r || pg_temp.res(public.svc_backup_code_use(pb, 'h4') = 'no', 'and never for someone else');
  perform public.svc_backup_code_use(pa, 'z'); perform public.svc_backup_code_use(pa, 'z'); perform public.svc_backup_code_use(pa, 'z'); perform public.svc_backup_code_use(pa, 'z');
  r := r || pg_temp.res(public.svc_backup_code_use(pa, 'h5') = 'limited', 'wrong codes run out');
  -- Off, or without an email sender: nothing can be asked, and the parent's screen knows.
  perform pg_temp.as_admin(); update public.app_settings set value = 0 where key = 'recovery_requests'; update private.providers set provider = 'mailpit', live = true, keys_ready = true where kind = 'email'; perform pg_temp.as_user(svc);
  r := r || pg_temp.res(public.svc_recovery_ask(pa) = 'closed', 'a new authenticator can''t be asked for while that is switched off');
  perform pg_temp.as_admin(); update public.app_settings set value = 1 where key = 'recovery_requests'; update private.providers set provider = 'stub', live = false where kind = 'email'; perform pg_temp.as_user(svc);
  s := public.svc_recovery_ask(pa); perform pg_temp.as_user(cpa || '{"aal":"aal1"}');
  r := r || pg_temp.res(s = 'closed' and not (public.recovery_state() ->> 'can_ask')::boolean and public.recovery_state() ->> 'status' = 'none', 'nor without an email sender to warn the real owner');
  perform pg_temp.as_user(anon); r := r || pg_temp.res(pg_temp.refused('select private.recovery_open()'), 'the switch is not readable from outside');
  perform pg_temp.as_admin(); update private.providers set provider = 'mailpit', live = true, keys_ready = true where kind = 'email';
  perform pg_temp.as_user(cpa || '{"aal":"aal1"}'); r := r || pg_temp.res((public.recovery_state() ->> 'can_ask')::boolean, 'with both, it can'); perform pg_temp.as_user(svc);
  r := r || pg_temp.res(public.svc_recovery_ask(pa) = 'asked' and public.svc_recovery_ask(pa) = 'asked' and not public.svc_recovery_ready(pa), 'asking for a new authenticator changes nothing yet');
  perform pg_temp.as_admin();
  select id into a from private.recoveries where parent_id = pa;
  r := r || pg_temp.res((select count(*) from private.recoveries where parent_id = pa) = 1 and (select count(*) from public.support_cases where family_id = fa and kind = 'recovery' and urgent) = 1 and exists (select 1 from private.email_outbox where user_id = pa and subject like 'Someone asked%'), 'one request, one urgent message for us, and an email to the parent');
  perform pg_temp.as_user(cpa || '{"aal":"aal1"}');
  r := r || pg_temp.res(public.recovery_state() ->> 'status' = 'asked' and (public.recovery_state() ->> 'codes_left')::int = 9, 'the parent sees the state before the code step');
  perform pg_temp.as_user(cpb); r := r || pg_temp.res(pg_temp.refused(format('select public.owner_recovery(%L, true, ''checked by email'')', a)), 'a parent can''t approve a recovery');
  perform pg_temp.as_user(own); r := r || pg_temp.res(pg_temp.refused(format('select public.owner_recovery(%L, true, ''ok'')', a)), 'approving needs a note on how it was checked');
  s := pg_temp.says(format('select public.owner_recovery(%L, true, ''Answered from the email on file'')', a));
  r := r || pg_temp.res(s like '%warning email%', 'nor before the warning email has gone out · ' || s);
  perform pg_temp.as_admin(); update private.email_outbox set sent_at = now(), result = 'sent' where user_id = pa and subject like 'Someone asked%'; perform pg_temp.as_user(own);
  perform public.owner_recovery(a, true, 'Answered from the email on file'); perform pg_temp.as_user(svc);
  r := r || pg_temp.res(not public.svc_recovery_ready(pa), 'after approval it still waits');
  perform pg_temp.as_admin(); update private.recoveries set ready_at = now() - interval '1 minute' where id = a; perform pg_temp.as_user(svc);
  r := r || pg_temp.res(public.svc_recovery_ready(pa), 'then it is ready');
  perform pg_temp.as_admin(); update private.recoveries set ready_at = now() - interval '8 days' where id = a; perform pg_temp.as_user(svc);
  r := r || pg_temp.res(not public.svc_recovery_ready(pa), 'for a week, not forever');
  s := public.svc_recovery_ask(pa); perform pg_temp.as_admin();
  r := r || pg_temp.res(s = 'asked' and (select count(*) = 1 from private.recoveries where parent_id = pa and status = 'asked') and (select status = 'stopped' from private.recoveries where id = a), 'a parent who missed that week can ask again');
  delete from private.recoveries where parent_id = pa and status = 'asked'; update private.recoveries set status = 'approved', done_at = null where id = a;
  perform pg_temp.as_admin(); update private.recoveries set ready_at = now() - interval '1 minute' where id = a; perform pg_temp.as_user(svc);
  perform public.svc_authenticator_replaced(pa, 'recovery', s1); perform pg_temp.as_admin();
  insert into public.nominated_accounts (family_id, account_name, bsb, account_last3) values (fa, 'Ann Test', '062000', '123') on conflict do nothing;
  update public.wallets set free_cash = 500 where teen_id = ta;
  perform pg_temp.as_user(cpa);
  s := pg_temp.says(format('select public.request_withdrawal(%L, 50, ''s15c-key-w1'', ''school'')', ta));
  r := r || pg_temp.res(s like '%paused until%recovery_hold%', 'withdrawals are paused after a recovery · ' || s);
  r := r || pg_temp.res(public.recovery_state() ->> 'hold_until' is not null and public.recovery_state() ->> 'status' = 'none', 'the pause has an end');
  perform pg_temp.as_admin(); update private.money_holds set until = now() - interval '1 minute' where family_id = fa;
  perform pg_temp.as_user(cpa); s := pg_temp.says(format('select public.request_withdrawal(%L, 50, ''s15c-key-w2'', ''  school or study '')', ta));
  r := r || pg_temp.res(s = 'ran', 'afterwards money can go out again · ' || s);
  r := r || pg_temp.res(exists (select 1 from public.withdrawals where teen_id = ta and purpose = 'school or study') and public.money_page(ta)::text like '%For school or study%', 'with what it is for, on the record and on the money screen');
  r := r || pg_temp.res(pg_temp.refused(format('select public.request_withdrawal(%L, 5, ''s15c-key-wx'', ''x'')', ta)), 'an answer needs at least 2 letters');
  perform pg_temp.as_user(svc); perform public.svc_recovery_ask(pb); perform pg_temp.as_user(cpb);
  r := r || pg_temp.res(public.stop_recovery() ->> 'status' = 'none', 'the parent can stop a request they didn''t make');

  perform public.stop_recovery(); perform pg_temp.as_user(svc); perform public.svc_recovery_ask(pb); perform pg_temp.as_admin(); update private.recoveries set asked_at = now() - interval '1 hour' where parent_id = pb and status = 'asked';
  insert into auth.sessions (id, user_id, created_at, updated_at, aal) values ((cpb ->> 'session_id')::uuid, pb, now(), now(), 'aal2') on conflict do nothing;
  perform pg_temp.as_user(cpb || jsonb_build_object('amr', jsonb_build_array(jsonb_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)))); perform public.seen_device('33333333-3333-4333-8333-333333333333');
  r := r || pg_temp.res(public.recovery_state() ->> 'status' = 'none', 'logging in with the authenticator ends a request for a new one');

  -- a second authenticator
  perform pg_temp.as_admin(); insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at) values (gen_random_uuid(), pb, 'one', 'totp', 'verified', now(), now()), (own_id, pb, 'two', 'totp', 'unverified', now(), now());
  r := r || pg_temp.res(pg_temp.says(format('update auth.mfa_factors set status = ''verified'' where id = %L', own_id)) like '%Account, Security%', 'a borrowed phone can''t add its own authenticator');
  perform pg_temp.as_user(cpb); r := r || pg_temp.res(pg_temp.refused(format('select public.svc_factor_allow(%L)', pb)), 'and can''t allow itself to');
  perform pg_temp.as_user(svc); perform public.svc_factor_allow(pb); perform pg_temp.as_admin();
  r := r || pg_temp.res(pg_temp.says(format('update auth.mfa_factors set status = ''verified'' where id = %L', own_id)) = 'ran', 'after the password and a code, it can be added');
  perform private.signin_tick();
  r := r || pg_temp.res(exists (select 1 from public.notifications where user_id = pb and title = 'A second authenticator was added'), 'the parent is told about a second authenticator');
  delete from auth.mfa_factors where user_id = pb;
  insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at) values (gen_random_uuid(), pb, 'swapped', 'totp', 'verified', now(), now());
  perform private.signin_tick();
  r := r || pg_temp.res((select count(*) from public.notifications where user_id = pb and title = 'A new authenticator was set up') = 1, 'and when the only one was swapped for another');
  perform private.signin_tick();
  r := r || pg_temp.res((select count(*) from public.notifications where user_id = pb and title = 'A new authenticator was set up') = 1, 'once');

  -- ------------------------------------------------------------------ identity
  perform pg_temp.as_user(cpa);
  j := (select to_jsonb(l) from public.parent_legal l where family_id = fa) || '{"legal_last_name":"Needsdocument","public_role":true,"other_names":"Ann Before","other_tax_countries":""}';
  s := pg_temp.says(format('select public.save_parent_details(%L)', j - 'public_role'));
  r := r || pg_temp.res(s like '%public role%', 'the public role question must be answered · ' || s);
  j := public.save_parent_details(j);
  r := r || pg_temp.res(j ->> 'identity' = 'needs_more_info' and j ->> 'identity_needs' = 'document' and j -> 'parent' ->> 'other_names' = 'Ann Before' and (j -> 'parent' ->> 'public_role')::boolean, 'a document is asked for; the extra answers are kept');
  perform pg_temp.as_admin();
  r := r || pg_temp.res(exists (select 1 from public.notifications where user_id = pa and title = 'We need one more thing') and exists (select 1 from private.legal_changes where family_id = fa and 'legal_last_name' = any (fields)), 'the parent is told, and the change is noted by field name');
  r := r || pg_temp.res((select string_agg(l::text, '') from private.legal_changes l where family_id = fa) not like '%Needsdocument%', 'the note never holds the old or new words');
  perform pg_temp.as_user(own);
  r := r || pg_temp.res(pg_temp.refused(format('select public.owner_identity(%L, ''failed'', ''no'')', fa)), 'a result needs a reason the parent can read');
  perform public.owner_identity(fa, 'needs_more_info', 'Your street number doesn''t match your licence.', 'details');
  perform pg_temp.as_user(cpa); r := r || pg_temp.res(public.account_state() ->> 'identity_reason' like 'Your street%', 'the parent sees the reason');
  j := public.save_parent_details((select to_jsonb(l) from public.parent_legal l where family_id = fa) || '{"legal_last_name":"Test","other_tax_countries":""}');
  r := r || pg_temp.res(j ->> 'identity' = 'verified', 'fixing the details runs the check again');
  perform pg_temp.as_admin(); update public.identity_checks set status = 'failed', tries = 5, tries_day = private.syd_today() where family_id = fa;
  perform pg_temp.as_user(cpa); s := pg_temp.says('select public.retry_identity()'); r := r || pg_temp.res(s like '%tomorrow%', 'at most five checks a day · ' || s);
  perform pg_temp.as_admin(); update public.identity_checks set status = 'verified', tries = 0 where family_id = fa;
  perform private.other_event('identity', 'identity.failed', pa, '{"reason":"No match"}');
  r := r || pg_temp.res((select status from public.identity_checks where family_id = fa) = 'failed', 'a provider''s answer is applied');
  perform private.other_event('identity', 'identity.verified', pa, '{}');

  -- ------------------------------------------------------------------ new documents
  perform pg_temp.as_user(own);
  r := r || pg_temp.res(pg_temp.refused('select public.owner_document_publish(''terms'')'), 'nothing is published without a draft');
  perform public.owner_document_draft('terms', 'Terms', 'The terms', repeat('New words. ', 20), 'We explain withdrawals more clearly.');
  s := pg_temp.says(format('select public.owner_document_publish(''terms'', %L, true)', current_date + 5));
  r := r || pg_temp.res(s like '%30 days%', 'a fee change needs 30 days'' notice · ' || s);
  perform public.owner_document_publish('terms'); perform pg_temp.as_user(cpa);
  r := r || pg_temp.res(jsonb_array_length(public.docs_state() -> 'due') = 1 and not (public.account_state() -> 'missing' ? 'documents'), 'the new version is waiting, and set-up still counts as finished');
  s := pg_temp.says(format('select public.invest_now(%L, ''[{"etf_code":"EX07","amount":60}]'', ''s15c-key-i1'')', ta));
  r := r || pg_temp.res(s like '%accept_documents%', 'new investing waits for it · ' || s);
  s := pg_temp.says(format('select public.request_withdrawal(%L, 20, ''s15c-key-w3'', ''school'')', ta));
  r := r || pg_temp.res(s = 'ran', 'taking money out never does · ' || s);
  perform public.accept_documents(array[(public.docs_state() -> 'due' -> 0 ->> 'id')::uuid]);
  s := pg_temp.says(format('select public.invest_now(%L, ''[{"etf_code":"EX07","amount":60}]'', ''s15c-key-i2'')', ta));
  r := r || pg_temp.res(jsonb_array_length(public.docs_state() -> 'due') = 0 and s = 'ran', 'accepted: investing works again · ' || s);
  perform pg_temp.as_user(own); perform public.owner_document_draft('privacy', 'Privacy', 'x', repeat('Later words. ', 20), 'A new section on emails.'); perform public.owner_document_publish('privacy', (now() at time zone 'Australia/Sydney')::date + 20);
  perform pg_temp.as_user(cpa); r := r || pg_temp.res(jsonb_array_length(public.docs_state() -> 'due') = 0 and jsonb_array_length(public.docs_state() -> 'coming') = 1, 'a later start date shows as coming up and blocks nothing');
  r := r || pg_temp.res(pg_temp.refused('select public.owner_documents()') and pg_temp.refused('select public.owner_document_draft(''terms'', ''a'', ''b'', repeat(''c'', 60), ''d'')'), 'parents can''t publish');
  -- the guide belongs to a licence holder: without a licence nobody is asked for it and it can't be published
  perform pg_temp.as_admin();
  r := r || pg_temp.res(not exists (select 1 from private.docs_to_accept() where kind = 'fsg') and (select count(*) from private.docs_to_accept()) = 3, 'unlicensed: nobody is asked to accept the guide');
  -- a blank left for the owner to fill in stops Publish, wherever it is
  perform pg_temp.as_user(own); select count(*) into n from public.legal_documents where kind = 'teen_guide';
  perform public.owner_document_draft('teen_guide', 'Guide [FILL IN: name]', 'For teens', repeat('Words. ', 20), 'We say who runs the app.');
  r := r || pg_temp.res(pg_temp.says('select public.owner_document_publish(''teen_guide'')') like '%[fill_in]', 'a blank in the title stops Publish');
  perform public.owner_document_draft('teen_guide', 'Guide', 'For [FILL IN: name]', repeat('Words. ', 20), 'We say who runs the app.');
  r := r || pg_temp.res(pg_temp.says('select public.owner_document_publish(''teen_guide'')') like '%[fill_in]', 'in the summary');
  perform public.owner_document_draft('teen_guide', 'Guide', 'For teens', repeat('Words. ', 20), 'We say [FILL IN: name] runs the app.');
  r := r || pg_temp.res(pg_temp.says('select public.owner_document_publish(''teen_guide'')') like '%[fill_in]', 'in what changed');
  perform public.owner_document_draft('teen_guide', 'Guide', 'For teens', repeat('Words. ', 20) || 'Run by [fill in: name].', 'We say who runs the app.');
  r := r || pg_temp.res(pg_temp.says('select public.owner_document_publish(''teen_guide'')') like '%[fill_in]' and (select count(*) from public.legal_documents where kind = 'teen_guide') = n, 'and in the text, in small letters too; nothing was published');
  perform public.owner_document_draft('teen_guide', 'Guide', 'For teens', repeat('Words. ', 20) || 'Run by Example Pty Ltd. "[your name] ATF [your teen''s name]".', 'We say who runs the app.');
  perform public.owner_document_publish('teen_guide');
  r := r || pg_temp.res((select count(*) from public.legal_documents where kind = 'teen_guide') = n + 1, 'filled in, it publishes; other square brackets are fine');
  -- the jobs ask for the Sydney copy of a server function
  perform pg_temp.as_admin(); update private.app_config set value = 'http://region-test.invalid/f' where key = 'functions_url';
  update private.providers set provider = 'region-test', live = true where kind = 'email';
  insert into public.push_outbox (user_id, family_id, kind, title, body, url) values (pa, fa, 'terms', 'x', 'x', '/');
  insert into private.email_outbox (user_id, family_id, kind, subject, body) values (pa, fa, 'support', 'x', 'x');
  perform private.push_kick();
  r := r || pg_temp.res((select count(*) = 2 and bool_and(url like '%?forceFunctionRegion=ap-southeast-2') from net.http_request_queue where url like 'http://region-test.invalid/%'), 'the jobs ask for Sydney · ' || (select coalesce(string_agg(distinct url, ', '), 'none') from net.http_request_queue where url like 'http://region-test.invalid/%'));
  perform pg_temp.as_user(own); perform public.owner_document_draft('fsg', 'Guide', 'The guide', repeat('Guide words. ', 20), 'We say who holds the licence.');
  r := r || pg_temp.res(pg_temp.refused('select public.owner_document_publish(''fsg'')'), 'unlicensed: the guide can be drafted, not published'); perform pg_temp.as_admin();
  update public.app_settings set value = 1 where key = 'licensed'; perform pg_temp.as_user(own);
  perform public.owner_document_draft('fsg', 'Guide', 'The guide', repeat('Guide words. ', 20), 'We name the licence holder.'); perform public.owner_document_publish('fsg'); perform pg_temp.as_admin();
  r := r || pg_temp.res(exists (select 1 from private.docs_to_accept() where kind = 'fsg'), 'licensed: the guide is published and has to be accepted');
  delete from public.legal_documents where kind = 'fsg' and version > 2; update public.app_settings set value = 0 where key = 'licensed';

  -- ------------------------------------------------------------------ help, complaints and requests
  perform pg_temp.as_user(cpa);
  j := public.ask_for_help('help', 'not_me', 'I see an order I did not make');
  r := r || pg_temp.res(j -> 0 ->> 'ref' ~ '^TI-[2-9A-HJ-NP-Z]{6}$' and j -> 0 ->> 'status' = 'open', 'help gets a reference');
  s := j -> 0 ->> 'ref';
  perform public.ask_for_help('complaint', 'complaint', 'The app was down on Monday');
  r := r || pg_temp.res(pg_temp.refused('select public.ask_for_help(''help'', ''nonsense'', ''hello there'')') and pg_temp.refused('select public.ask_for_help(''help'', ''other'', ''x'')'), 'a message needs a subject and some words');
  perform pg_temp.as_user(cpb); r := r || pg_temp.res(public.my_cases()::text not like '%order I did not make%' and pg_temp.refused(format('select public.case_reply(%L, ''hi'')', s)) and (select count(*) from public.support_cases where family_id = fa) = 0 and (select count(*) from public.support_messages where body like '%order I did not%') = 0, 'nobody else can read or answer it');
  perform pg_temp.as_user(cta); perform public.ask_for_help('privacy', 'see', 'What do you know about me?');
  r := r || pg_temp.res(jsonb_array_length(public.my_cases()) = 1, 'a teen can ask, and sees only their own');
  perform pg_temp.as_admin(); r := r || pg_temp.res(not exists (select 1 from public.audit_log where family_id = fa and actor = ta and action = 'help_asked'), 'and the family history doesn''t mention it');
  perform pg_temp.as_user(cpa); r := r || pg_temp.res(public.my_cases()::text not like '%know about me%', 'the parent doesn''t see the teen''s message');
  r := r || pg_temp.res(pg_temp.refused('insert into public.support_messages (case_id, body) select id, ''x'' from public.support_cases') and pg_temp.refused('update public.support_cases set outcome = null'), 'messages only change through the app''s own steps');
  perform pg_temp.as_user(own);
  select (e ->> 'id')::uuid into c from jsonb_array_elements(public.owner_cases('all') -> 'cases') e where e ->> 'kind' = 'complaint' and e ->> 'family_id' = fa::text;
  r := r || pg_temp.res(pg_temp.refused(format('select public.owner_case_reply(%L, '''', true, null)', c)), 'a complaint can''t close without saying how it ended');
  perform public.owner_case_reply(c, 'Sorry about Monday. It is fixed.'); perform public.owner_case_reply(c, '', true, 'Apologised and explained the outage.');
  perform pg_temp.as_admin();
  r := r || pg_temp.res((select status = 'closed' and acked_at is not null and outcome like 'Apologised%' and due_on = private.syd_today() + 30 from public.support_cases where id = c), 'the register holds the dates and the outcome');
  r := r || pg_temp.res(exists (select 1 from public.notifications where user_id = pa and title = 'We answered your message' and url = '/parent/help/messages'), 'the parent is told about the answer');
  perform pg_temp.as_user(cpa); perform public.case_reply((select ref from public.support_cases where id = c), 'It broke again');
  r := r || pg_temp.res((select status from public.support_cases where id = c) = 'open', 'writing back opens it again');
  perform pg_temp.as_user(svc);
  r := r || pg_temp.res(public.svc_visitor_help('cant_login', 'someone@example.com', 'I can''t log in', '10.9.8.7') ~ '^TI-', 'help works without logging in');
  for n in 1..4 loop perform public.svc_visitor_help('other', 'someone@example.com', 'hello again', '10.9.8.7'); end loop;
  r := r || pg_temp.res(public.svc_visitor_help('other', 'someone@example.com', 'hello again', '10.9.8.7') = 'limited', 'five an hour from one network');
  perform pg_temp.as_user(anon); r := r || pg_temp.res(pg_temp.refused('select public.svc_visitor_help(''other'', ''a@b.co'', ''hello'', ''1'')') and pg_temp.refused('select 1 from public.support_cases'), 'visitors can''t reach the tables');

  -- ------------------------------------------------------------------ emails
  perform pg_temp.as_admin();
  insert into private.email_outbox (user_id, family_id, kind, subject, body) values (pa, fa, 'news', 'News', 'New'), (ta, fa, 'news', 'News', 'New');
  perform pg_temp.as_user(svc); j := public.svc_email_claim(200);
  r := r || pg_temp.res(not exists (select 1 from jsonb_array_elements(j) e where e ->> 'subject' = 'News'), 'no news without consent, and never to a teen');
  perform pg_temp.as_user(cpa); insert into public.notification_prefs (user_id, family_id, news) values (pa, fa, true) on conflict (user_id) do update set news = true; perform pg_temp.as_admin();
  insert into private.email_outbox (user_id, family_id, kind, subject, body) values (pa, fa, 'news', 'News 2', 'New');
  perform pg_temp.as_user(svc); j := public.svc_email_claim(200); s := null; select e ->> 'unsubscribe' into s from jsonb_array_elements(j) e where e ->> 'subject' = 'News 2';
  perform pg_temp.as_user(anon); r := r || pg_temp.res(s is not null and public.unsubscribe(s::uuid) and not public.unsubscribe(gen_random_uuid()), 'with consent it is sent, with a link that stops it');
  perform pg_temp.as_user(cpa); r := r || pg_temp.res(not (select news from public.notification_prefs where user_id = pa), 'the link really stops it');
  perform pg_temp.as_admin(); select email into x from auth.users where id = pa; perform private.other_event('email', 'email.bounced', null, jsonb_build_object('email', x));
  r := r || pg_temp.res(exists (select 1 from public.notifications where user_id = pa and title like 'Your emails aren%'), 'an address that bounces is shown in the app');

  -- ------------------------------------------------------------------ the owner's console
  select username into s from public.teens where id = ta;
  perform pg_temp.as_user(own);
  r := r || pg_temp.res(jsonb_array_length(public.owner_find(x)) = 1 and jsonb_array_length(public.owner_find(s)) = 1 and pg_temp.refused('select public.owner_find(''a'')'), 'the owner finds a family by email or username, exactly');
  r := r || pg_temp.res(pg_temp.refused(format('select public.owner_family(%L, '''')', fa)), 'opening a family needs a reason');
  j := public.owner_family(fa, 'Checking a complaint');
  r := r || pg_temp.res(j::text not like '%Mia%' and j::text not like '%' || s || '%' and j::text not like '%' || x || '%' and j::text not like '%date_of_birth%', 'the page has no nicknames, usernames, addresses or birth dates');
  perform pg_temp.as_admin();
  r := r || pg_temp.res(exists (select 1 from private.owner_log where action = 'family_opened' and detail ->> 'reason' = 'Checking a complaint') and exists (select 1 from public.audit_log where family_id = fa and action = 'support_looked'), 'looking is recorded on both sides');
  perform pg_temp.as_user(cpa); r := r || pg_temp.res(pg_temp.refused('select public.owner_cases()') and pg_temp.refused('select public.owner_figures()') and pg_temp.refused('select public.owner_alerts()') and pg_temp.refused(format('select public.owner_family(%L, ''hello'')', fb)), 'a parent can''t open any of it');
  perform pg_temp.as_user(own || '{"aal":"aal1"}'); r := r || pg_temp.res(pg_temp.refused('select public.owner_cases()'), 'nor the owner without the authenticator');
  perform pg_temp.as_user(own || '{"app_metadata":{"staff":"viewer"}}'); r := r || pg_temp.res(not pg_temp.refused('select public.owner_figures()') and pg_temp.refused('select public.owner_cases()') and pg_temp.refused('select public.owner_notice(true, ''Something is broken'')'), 'a view-only helper sees figures and nothing else');
  perform pg_temp.as_user(own); j := public.owner_figures();
  r := r || pg_temp.res(jsonb_array_length(j -> 'weeks') = 12, 'twelve weeks of figures');
  perform public.owner_notice(true, 'We are doing some work tonight.', 'info', 2); perform pg_temp.as_user(anon);
  r := r || pg_temp.res((select is_on from public.app_notice), 'the message to everyone shows, even signed out');
  r := r || pg_temp.res(pg_temp.refused('update public.app_notice set text = ''x''') and public.health() ? 'ok', 'visitors can only read it');
  perform pg_temp.as_admin(); insert into private.flags (family_id, kind, detail, created_at) values (fa, 'test', '{}', now() - interval '5 hours'); perform private.alert_tick(); perform private.alert_tick();
  r := r || pg_temp.res((select count(*) from private.owner_alerts where key = 'flags' and cleared_at is null) = 1 and (select count(*) from private.email_outbox where user_id = own_id and body like '%waiting for you%') = 1, 'the owner is emailed once about a waiting check');
  update private.flags set reviewed_at = now(); perform private.alert_tick();
  r := r || pg_temp.res(not exists (select 1 from private.owner_alerts where key = 'flags' and cleared_at is null), 'and the alert clears itself');

  -- ------------------------------------------------------------------ turning 18
  update public.teen_legal set date_of_birth = ((private.syd_today() + 25) - interval '18 years')::date where teen_id = ta;
  perform private.birthday_tick();
  r := r || pg_temp.res(exists (select 1 from public.notifications where user_id = pa and kind = 'birthday') and exists (select 1 from public.notifications where user_id = ta and kind = 'birthday'), 'both are told ahead of the birthday');
  select count(*) into n from public.notifications where kind = 'birthday' and user_id in (pa, ta); perform private.birthday_tick();
  r := r || pg_temp.res(n = (select count(*) from public.notifications where kind = 'birthday' and user_id in (pa, ta)), 'once per step');
  -- the parent can't put the day off, before it or after it
  update public.identity_checks set status = 'verified', needs = null, method = 'stub_auto' where family_id = fa; perform pg_temp.as_user(cpa);
  s := pg_temp.says(format('select public.save_teen_legal(%L, %L)', ta, (select jsonb_build_object('legal_first_name', legal_first_name, 'legal_last_name', legal_last_name, 'date_of_birth', date_of_birth, 'relationship', 'parent') from public.teen_legal where teen_id = ta) || '{"date_of_birth":"2011-01-01"}'::jsonb)); r := r || pg_temp.res(s like '%[teen_locked]', 'before 18: the parent can''t move the birth date once the account is set up · ' || s);
  s := pg_temp.says(format('select public.save_teen_legal(%L, %L)', ta, (select jsonb_build_object('legal_first_name', legal_first_name, 'legal_last_name', legal_last_name, 'date_of_birth', date_of_birth, 'relationship', 'parent') from public.teen_legal where teen_id = ta) || '{}'::jsonb)); r := r || pg_temp.res(s = 'ran' and (select bool_and((el ->> 'locked')::boolean) from jsonb_array_elements(public.account_state() -> 'teens') el where el ->> 'teen_id' = ta::text), 'saving the same details again is fine, and the screen knows they are locked · ' || s);
  perform pg_temp.as_user(svc); s := pg_temp.says(format('select public.svc_handover_begin(%L, ''mia@example.com'')', ta)); r := r || pg_temp.res(s like '%18th birthday%', 'not before the day · ' || s);
  perform pg_temp.as_admin(); update public.teen_legal set date_of_birth = (private.syd_today() - interval '18 years')::date where teen_id = ta; perform private.birthday_tick();
  r := r || pg_temp.res((select age_band from public.teens where id = ta) = 18, 'the age follows the birth date');
  update public.identity_checks set status = 'failed', method = 'stub_auto' where family_id = fa; perform pg_temp.as_user(cpa);
  r := r || pg_temp.res(pg_temp.says(format('select public.save_teen_legal(%L, %L)', ta, (select jsonb_build_object('legal_first_name', legal_first_name, 'legal_last_name', legal_last_name, 'date_of_birth', date_of_birth, 'relationship', 'parent') from public.teen_legal where teen_id = ta) || '{"date_of_birth":"2011-01-01"}'::jsonb)) like '%[teen_locked]' and pg_temp.says(format('select public.save_teen_legal(%L, %L)', ta, (select jsonb_build_object('legal_first_name', legal_first_name, 'legal_last_name', legal_last_name, 'date_of_birth', date_of_birth, 'relationship', 'parent') from public.teen_legal where teen_id = ta) || '{"legal_last_name":"Other"}'::jsonb)) like '%[teen_locked]', 'after 18: neither the birth date nor the name, whatever the identity check says');
  perform pg_temp.as_admin(); update public.identity_checks set status = 'needs_more_info', needs = 'details' where family_id = fa; perform pg_temp.as_user(cpa);
  r := r || pg_temp.res(pg_temp.says(format('select public.save_teen_legal(%L, %L)', ta, (select jsonb_build_object('legal_first_name', legal_first_name, 'legal_last_name', legal_last_name, 'date_of_birth', date_of_birth, 'relationship', 'parent') from public.teen_legal where teen_id = ta) || '{"date_of_birth":"2011-01-01"}'::jsonb)) like '%[teen_locked]', 'a check that asks for details doesn''t unlock them by itself');
  perform pg_temp.as_user(own); perform public.owner_identity(fa, 'needs_more_info', 'The birth date you gave has a mistake.', 'details'); perform pg_temp.as_user(cpa);
  s := pg_temp.says(format('select public.save_teen_legal(%L, %L)', ta, jsonb_build_object('legal_first_name', 'Mia', 'legal_last_name', 'Test', 'date_of_birth', ((now() at time zone 'Australia/Sydney')::date - interval '18 years 2 days')::date, 'relationship', 'parent')));
  perform pg_temp.as_admin(); r := r || pg_temp.res(s = 'ran' and (select date_of_birth from public.teen_legal where teen_id = ta) = (private.syd_today() - interval '18 years 2 days')::date and exists (select 1 from public.notifications where user_id = ta and title = 'Your account details were changed'), 'a mistake we agreed to fix can be put right after 18, and the young adult is told · ' || s);
  update public.identity_checks set status = 'verified' where family_id = fa;
  update public.orders set status = 'cancelled' where teen_id = ta and status not in ('filled', 'cancelled');
  update public.withdrawals set status = 'failed' where teen_id = ta and status in ('requested', 'pending');
  update public.settlements set settled_at = now() where teen_id = ta and settled_at is null;
  select value into v from private.value_at(ta, private.syd_today()); select free_cash + steady_cash into v2 from public.wallets where teen_id = ta;
  perform pg_temp.as_user(cta); r := r || pg_temp.res((public.handover_state() ->> 'can_start')::boolean, 'the young adult can start');
  c := gen_random_uuid(); perform pg_temp.as_user(svc); a := public.svc_handover_begin(ta, 'typo-s15c@example.com'); perform pg_temp.as_admin();
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values (c, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'typo-s15c@example.com', '{"provider":"email","test_account":true}', '{"family_name":"Mia","display_name":"Mia","consent":"true"}', now() - interval '1 hour', now());
  perform pg_temp.as_user(svc); r := r || pg_temp.res(pg_temp.refused(format('select public.svc_handover_login(%L, %L)', a, c)), 'an address someone else is signing up with is never taken over');
  perform pg_temp.as_admin(); update auth.users set created_at = now() where id = c; perform pg_temp.as_user(svc); perform public.svc_handover_login(a, c);
  a := public.svc_handover_begin(ta, 'mia-s15c@example.com'); perform pg_temp.as_admin();
  r := r || pg_temp.res(not exists (select 1 from auth.users where id = c) and exists (select 1 from public.handovers where id = a and new_parent is null), 'a mistyped email can be started again');
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values (ya, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'mia-s15c@example.com', '', null, '{"provider":"email","test_account":true}', '{"family_name":"Mia","display_name":"Mia","consent":"true"}', now(), now());
  perform pg_temp.as_user(svc); perform public.svc_handover_login(a, ya); perform pg_temp.as_admin(); update auth.users set email_confirmed_at = now() where id = ya; select family_id into fy from public.parents where id = ya;
  r := r || pg_temp.res((select own_name from public.families where id = fy), 'the new family is in their own name');
  perform private.handover_tick(); r := r || pg_temp.res((select family_id from public.teens where id = ta) = fa, 'nothing moves while steps are left');
  cya := jsonb_build_object('sub', ya, 'role', 'authenticated', 'aal', 'aal2', 'session_id', gen_random_uuid(), 'app_metadata', jsonb_build_object('role', 'parent', 'family_id', fy), 'amr', cpa -> 'amr');
  perform pg_temp.as_user(cya); r := r || pg_temp.res(public.handover_state() ->> 'as' = 'new_owner' and (public.handover_state() -> 'steps' ->> 'identity') = 'false' and (select count(*) from public.teens) = 0, 'the new owner sees the steps left, and no money yet');
  perform pg_temp.as_user(cpa); s := pg_temp.says(format('select public.request_withdrawal(%L, 1, ''s15c-key-w9'', ''school'')', ta)); r := r || pg_temp.res(s like '%own name%[handover]', 'once it has started, the parent can''t take money out · ' || s);
  r := r || pg_temp.res(pg_temp.says(format('select public.save_teen_legal(%L, %L)', ta, (select jsonb_build_object('legal_first_name', legal_first_name, 'legal_last_name', legal_last_name, 'date_of_birth', date_of_birth, 'relationship', 'parent') from public.teen_legal where teen_id = ta) || '{"legal_first_name":"Other"}'::jsonb)) like '%[teen_locked]', 'nor change the name it has to match');
  s := pg_temp.says(format('select public.start_closing(%L)', ta)); r := r || pg_temp.res(s like '%[handover]', 'nor close the account · ' || s);
  r := r || pg_temp.res(not (public.handover_state(ta) -> 'steps') ? 'parent' and to_regprocedure('public.agree_handover(uuid, boolean)') is null, 'there is no parent''s yes among the steps');
  perform pg_temp.as_admin(); insert into public.money_freezes (family_id, reason) values (fa, 'owner'), (fb, 'parent');
  update public.money_freezes set by_owner = true where family_id = fa;
  insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at) values (gen_random_uuid(), ya, 'x', 'totp', 'verified', now(), now());
  insert into public.identity_checks (parent_id, family_id, status, method, decided_at) values (ya, fy, 'verified', 'stub_auto', now());
  insert into public.document_acceptances (parent_id, family_id, document_id) select ya, fy, d.id from private.docs_to_accept() d;
  insert into public.nominated_accounts (family_id, account_name, bsb, account_last3) values (fy, 'Mia Test', '062000', '456');
  insert into public.parent_legal (parent_id, family_id, legal_first_name, legal_last_name, date_of_birth, address_line1, suburb, state, postcode, mobile, tax_resident_au) select ya, fy, 'Ann', 'Test', '1980-01-01', '1 Test St', 'Sydney', 'NSW', '2000', '0400000000', true;
  perform private.handover_tick(); perform pg_temp.as_user(cya);
  r := r || pg_temp.res(not exists (select 1 from public.teens) and (public.handover_state() ->> 'details_differ')::boolean, 'somebody else''s identity can''t take the account over');
  perform pg_temp.as_admin(); update public.parent_legal p set legal_first_name = upper(t.legal_first_name), legal_last_name = t.legal_last_name, date_of_birth = t.date_of_birth from public.teen_legal t where p.parent_id = ya and t.teen_id = ta;
  update public.identity_checks set status = 'verified' where family_id = fy;
  insert into private.money_holds (family_id, until, why) values (fa, now() + interval '1 day', 'recovery') on conflict (family_id) do update set until = excluded.until;
  perform private.handover_tick(); r := r || pg_temp.res((select family_id from public.teens where id = ta) = fa, 'nor during the pause after a new authenticator'); delete from private.money_holds where family_id = fa;
  perform private.handover_tick(); r := r || pg_temp.res((select family_id from public.teens where id = ta) = fa, 'nor while we have frozen the account ourselves');
  update public.money_freezes set by_owner = false, reason = 'parent' where family_id = fa; delete from public.money_freezes where family_id = fb;
  -- left half done by the parent: a withdrawal their freeze stopped, and a payment that never started
  update public.withdrawals set status = 'requested', failed_at = null where id = (select id from public.withdrawals where teen_id = ta order by requested_at desc limit 1) returning amount into n;
  update public.wallets set free_cash = free_cash - n where teen_id = ta;
  insert into public.deposits (family_id, teen_id, method, source, amount, status, reference, provider, requested_by, idempotency_key, requested_at) values (fa, ta, 'bank_transfer', 'parent', 75, 'requested', 'TIOLD', 'stub', pa, 's15c-old-dep', now() - interval '2 days');
  insert into public.invites (teen_id, code, expires_at) values (ta, 'ZZZZ99', now() + interval '1 day');
  perform private.handover_tick();
  select string_agg(jsonb_build_object('s', status, 'steps', private.handover_steps(id), 'wait', private.handover_waits(teen_id))::text, '') into s from public.handovers where id = a;
  x := null;
  r := r || pg_temp.res((select family_id from public.teens where id = ta) = fy, 'with every step done, the account moves, with no yes from the parent and their money-out freeze on · ' || s || coalesce(' · ' || x, ''));
  r := r || pg_temp.res((select value from private.value_at(ta, private.syd_today())) = v and (select free_cash + steady_cash from public.wallets where teen_id = ta) = v2 and not exists (select 1 from public.orders where teen_id = ta and kind = 'sell'), 'the same value and cash, and nothing was sold');
  perform pg_temp.as_user(cpa); r := r || pg_temp.res((select count(*) from public.teens where id = ta) = 0 and (select count(*) from public.orders where teen_id = ta) = 0 and (select count(*) from public.wallets where teen_id = ta) = 0 and public.shared_with_me() -> 0 -> 'value' = 'null', 'the parent no longer sees inside');
  perform pg_temp.as_user(cya); perform public.share_with_parent(true); perform pg_temp.as_user(cpa); r := r || pg_temp.res((public.shared_with_me() -> 0 ->> 'value')::numeric is not null, 'unless the young adult shares the total');
  perform pg_temp.as_user(cya); r := r || pg_temp.res((select count(*) from public.teens) = 1 and (select count(*) from public.audit_log where details ->> 'teen_id' = ta::text) > 1, 'the new owner has the account and its history');
  perform pg_temp.as_admin(); r := r || pg_temp.res((select raw_app_meta_data ->> 'family_id' from auth.users where id = ta) = fy::text and exists (select 1 from private.kept_records) and not exists (select 1 from public.invites where teen_id = ta) and (select encrypted_password from auth.users where id = ta) = '', 'the garden login follows, its old PIN and invites end, and the trustee years are kept on record');

  -- what the privacy policy promises (25 December 2026)
  perform pg_temp.as_user(jsonb_build_object('sub', tb, 'role', 'authenticated', 'aal', 'aal1', 'app_metadata', jsonb_build_object('role', 'teen', 'family_id', fb)));
  perform public.ask_for_help('privacy', 'delete', 'Please delete my SECRETWORD information');
  perform pg_temp.as_user(cpb);
  r := r || pg_temp.res(not exists (select 1 from public.support_cases where kind = 'privacy') and not exists (select 1 from public.support_messages where body like '%SECRETWORD%') and public.my_cases()::text not like '%SECRETWORD%'
    and not exists (select 1 from public.audit_log where details::text like '%SECRETWORD%'), 'a teen''s own deletion request: the parent can''t see it');
  perform pg_temp.as_admin(); d0 := private.syd_today(); perform pg_temp.as_user(own);
  r := r || pg_temp.res(exists (select 1 from jsonb_array_elements(public.owner_cases() -> 'cases') e where e::text like '%SECRETWORD%' and e ->> 'who' = 'teen' and (e ->> 'due_on')::date = d0 + 30), 'and it reaches the owner''s queue, due in 30 days');
  perform pg_temp.as_admin(); select id into c from public.teens where family_id = fa limit 1;
  update public.wallets set free_cash = 0, steady_cash = 0 where teen_id = c;
  insert into public.orders (family_id, teen_id, kind, amount, status, placed_at, idempotency_key) values (fa, c, 'now', 50, 'waiting', now(), 's15g-only-order') returning id into o;
  perform pg_temp.as_user(svc);
  r := r || pg_temp.res(pg_temp.says(format('select public.svc_delete_family(%L)', fa)) like '%[money_left]', '"delete everything" is refused with only an open order left');
  perform pg_temp.as_admin(); delete from public.orders where id = o;
  update private.kept_records set keep_until = private.syd_today(); perform private.closing_tick(); n := (select count(*) from private.kept_records);
  update private.kept_records set keep_until = private.syd_today() - 1; perform private.closing_tick();
  r := r || pg_temp.res(n > 0 and not exists (select 1 from private.kept_records), 'kept records are there on their last day and gone the day after');

  -- an answered message nobody closed goes a year after our answer; one still waiting for us never does
  perform pg_temp.as_admin();
  insert into public.support_cases (id, ref, kind, category, who, status, due_on, created_at) values
    (md5('o1')::uuid, 'TI-O1', 'help', 'other', 'visitor', 'answered', current_date, now() - interval '3 years'), (md5('o2')::uuid, 'TI-O2', 'help', 'other', 'visitor', 'answered', current_date, now() - interval '3 years'),
    (md5('o3')::uuid, 'TI-O3', 'help', 'other', 'visitor', 'open', current_date, now() - interval '3 years'), (md5('o4')::uuid, 'TI-O4', 'complaint', 'other', 'visitor', 'answered', current_date, now() - interval '9 years'),
    (md5('o5')::uuid, 'TI-O5', 'complaint', 'other', 'visitor', 'answered', current_date, now() - interval '9 years');
  insert into public.support_messages (case_id, body, from_us, at) values (md5('o1')::uuid, 'x', true, now() - interval '2 years'), (md5('o2')::uuid, 'x', true, now() - interval '2 months'), (md5('o4')::uuid, 'x', true, now() - interval '8 years'), (md5('o5')::uuid, 'x', true, now() - interval '6 years');
  insert into private.provider_events (kind, event_id, type, subject_id, received_at) values ('payments', 'TI-late', 'payout.paid', gen_random_uuid(), now() - interval '100 days');
  perform private.housekeeping();
  r := r || pg_temp.res((select string_agg(ref, ',' order by ref) from public.support_cases where ref like 'TI-O_') = 'TI-O2,TI-O3,TI-O5' and not exists (select 1 from private.provider_events where event_id = 'TI-late'), 'help messages go a year after our answer and complaints after 7, closed or not; an open one stays');

  -- deleting a family takes its help messages; a complaint stays for its years, with nobody's id on it
  perform pg_temp.as_admin(); delete from public.support_cases where family_id = fb;
  insert into public.support_cases (ref, kind, category, user_id, family_id, who, due_on) values ('TI-T1', 'help', 'other', pb, fb, 'parent', current_date), ('TI-T2', 'help', 'other', tb, fb, 'teen', current_date), ('TI-T3', 'complaint', 'other', pb, fb, 'parent', current_date);
  perform private.delete_family(fb);
  r := r || pg_temp.res((select string_agg(ref || coalesce(family_id::text, '-') || coalesce(user_id::text, '-'), ',') from public.support_cases where ref like 'TI-T_') = 'TI-T3--', 'deleting a family takes its help messages, and leaves a complaint with nobody''s id');
  return query select unnest(r);
exception when others then
  get stacked diagnostics x = pg_exception_context;
  return query select unnest(r); return next 'FAIL | stopped: ' || sqlerrm || ' ' || left(x, 1500);
end $$;
select * from pg_temp.run_stage15c();
