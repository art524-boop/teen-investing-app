-- Stage 15a checks (migrations 062 and 063): jobs, steady-plan dates, fund quotes, teen login limits,
-- settings in the audit log, app errors, test clean-up, and the access tests that were missing.
-- Made-up families only (supabase/tests/fixtures/families.sql).
-- Never run this file by itself: it has no begin and no rollback, and would leave made-up families behind.
-- scripts/test-db.sh adds them on a local database, scripts/golive/wrap-tests.mjs for the live one.
do $$ begin if coalesce(current_setting('teen.wrapped', true), '') <> 'yes' then raise exception 'Run this through scripts/test-db.sh or scripts/golive/wrap-tests.mjs. By itself it would leave made-up families behind.'; end if; end $$;
create or replace function pg_temp.res(ok boolean, what text) returns text language sql as $$
  select case when ok then 'PASS' else 'FAIL' end || ' | ' || what
$$;
create or replace function pg_temp.refused(p_sql text) returns boolean language plpgsql as $$
declare n integer;
begin execute p_sql; get diagnostics n = row_count; return n = 0; exception when others then return true; end $$;
create or replace function pg_temp.as_user(c jsonb) returns void language plpgsql as $$
begin perform set_config('role', c ->> 'role', true); perform set_config('request.jwt.claims', c::text, true); end $$;
create or replace function pg_temp.as_admin() returns void language plpgsql as $$
begin perform set_config('role', 'postgres', true); perform set_config('request.jwt.claims', '', true); end $$;

create or replace function pg_temp.run_stage15a() returns setof text language plpgsql as $$
declare
  r text[] := '{}'; n int; m int; j jsonb; d date; s text; x text; v numeric;
  pa uuid; pb uuid; fa uuid; fb uuid; ta uuid; tb uuid; pla uuid; plb uuid; o uuid;
  cpa jsonb; cpb jsonb; cta jsonb; anon jsonb := '{"role":"anon"}'; svc jsonb := '{"role":"service_role"}';
  dev text := 'device-0000-0000-0001'; dev2 text := 'device-0000-0000-0002'; ua text; t timestamptz;
begin
  select p.id, p.family_id into pa, fa from public.parents p join auth.users u on u.id = p.id where u.email = 'e2e-parent-s12h@example.com';
  select p.id, p.family_id into pb, fb from public.parents p join auth.users u on u.id = p.id where u.email = 'e2e-parent-s12a@example.com';
  select id, username into ta, ua from public.teens where family_id = fa; select id into tb from public.teens where family_id = fb;
  cpa := jsonb_build_object('sub', pa, 'role', 'authenticated', 'aal', 'aal2', 'session_id', gen_random_uuid(), 'app_metadata', jsonb_build_object('role', 'parent', 'family_id', fa));
  cpb := jsonb_build_object('sub', pb, 'role', 'authenticated', 'aal', 'aal2', 'session_id', gen_random_uuid(), 'app_metadata', jsonb_build_object('role', 'parent', 'family_id', fb));
  cta := jsonb_build_object('sub', ta, 'role', 'authenticated', 'aal', 'aal1', 'session_id', gen_random_uuid(), 'app_metadata', jsonb_build_object('role', 'teen', 'family_id', fa));

  -- ------------------------------------------------------------------ dates
  r := r || pg_temp.res(private.next_due('2027-01-31', 'monthly', 31) = '2027-02-28', 'monthly: 31 January → 28 February');
  r := r || pg_temp.res(private.next_due('2027-02-28', 'monthly', 31) = '2027-03-31', 'monthly: …then back to 31 March (no drift)');
  r := r || pg_temp.res(private.next_due('2028-01-30', 'monthly', 30) = '2028-02-29', 'monthly: leap year, 30 January → 29 February');
  r := r || pg_temp.res(private.next_due('2027-12-31', 'monthly', 31) = '2028-01-31', 'monthly: over the new year');
  r := r || pg_temp.res(private.next_due('2027-04-01', 'weekly', null) = '2027-04-08' and private.next_due('2027-04-01', 'fortnightly', null) = '2027-04-15', 'weekly and fortnightly, over the end of daylight saving');

  -- ------------------------------------------------------------------ steady plans: backlog, and one failing family
  delete from public.plans where kind = 'steady';
  insert into public.nominated_accounts (family_id, account_name, bsb, account_last3) values (fa, 'Sam Test', '062000', '123'), (fb, 'Sam Test', '062000', '456');
  insert into public.identity_checks (parent_id, family_id, status, method, decided_at) values (pa, fa, 'verified', 'stub_auto', now()), (pb, fb, 'verified', 'stub_auto', now());
  insert into public.teen_legal (teen_id, family_id, legal_first_name, legal_last_name, date_of_birth, relationship, tfn_choice)
    values (ta, fa, 'Mia', 'Test', current_date - 5200, 'parent', 'not_provided'), (tb, fb, 'Bea', 'Test', current_date - 5200, 'parent', 'not_provided');
  insert into public.app_settings (key, value, note) values ('deposits_only', 0, 'test') on conflict (key) do update set value = 0;
  insert into public.wallets (teen_id, family_id) values (ta, fa), (tb, fb) on conflict do nothing;
  insert into public.plans (family_id, teen_id, kind, etf_split, amount, frequency, auto_amount, next_due, active)
    values (fa, ta, 'steady', '{"EX07":100}', 20, 'weekly', 100, private.syd_today() - 70, true) returning id into pla;
  insert into public.plans (family_id, teen_id, kind, etf_split, amount, frequency, auto_amount, next_due, active)
    values (fb, tb, 'steady', '{"EX07":100}', 50, 'weekly', 5000, private.syd_today(), true) returning id into plb;
  -- Family B's row is broken on purpose: its wallet update always fails.
  create or replace function pg_temp.boom() returns trigger language plpgsql as $f$ begin if new.steady_cash <> old.steady_cash and new.teen_id::text = current_setting('test.boom', true) then raise exception 'made-up failure'; end if; return new; end $f$;
  create trigger boom before update on public.wallets for each row execute function pg_temp.boom();
  perform set_config('test.boom', tb::text, true);
  perform set_config('app.now', to_char(private.syd_today() + time '09:30', 'YYYY-MM-DD HH24:MI:SS') || ' Australia/Sydney', true);
  perform private.steady_tick();
  select count(*) into n from public.deposits where teen_id = ta and source = 'steady_plan';
  r := r || pg_temp.res(n = 11, 'steady plan ten weeks behind: every due date is added once (' || n || ' of 11)');
  select count(*) into n from public.orders where teen_id = ta and kind = 'steady';
  r := r || pg_temp.res(n = 1, '…and invested as one order, not refused as a repeat (' || n || ')');
  select next_due into d from public.plans where id = pla;
  r := r || pg_temp.res(d = private.syd_today() + 7, '…next due is a week from today');
  select count(*) into n from private.job_failures where job = 'steady' and item = plb::text;
  r := r || pg_temp.res(n = 1, 'one family''s failure is saved and the other family still ran');
  select error into s from private.job_failures where job = 'steady' and item = plb::text;
  r := r || pg_temp.res(s like '%made-up failure%', '…with the reason');
  perform private.steady_tick();
  select count(*) into n from public.deposits where teen_id = ta and source = 'steady_plan';
  select attempts into m from private.job_failures where job = 'steady' and item = plb::text;
  r := r || pg_temp.res(n = 11 and m = 1, 'running again straight away adds nothing, and the failing one rests');
  perform set_config('test.boom', '', true);
  update private.job_failures set next_try_at = now() - interval '1 second';
  perform private.steady_tick();
  select count(*) into n from private.job_failures where job = 'steady';
  select count(*) into m from public.deposits where teen_id = tb and source = 'steady_plan';
  r := r || pg_temp.res(n = 0 and m = 1, 'once it works again, the failure is cleared and the deposit is there once');
  perform set_config('app.now', '', true);
  drop trigger boom on public.wallets;
  perform private.push_kick();
  r := r || pg_temp.res(private.config('functions_url') is null, 'no address set: the push job sends nothing');
  select count(*) into n from cron.job where jobname in ('market-tick', 'payments-tick', 'push-kick') and active;
  select count(*) into m from cron.job where jobname = 'minute-tick' and active and schedule = '* * * * *';
  r := r || pg_temp.res(n = 0 and m = 1, 'one job a minute instead of three');

  -- ------------------------------------------------------------------ fund quotes
  select count(*) into n from public.fund_quotes q join public.etf_quotes() e using (etf_code) where q.price = e.price and q.date = e.date and q.m1_pct is not distinct from e.m1_pct and q.y1_pct is not distinct from e.y1_pct;
  select count(*) into m from public.etfs;
  r := r || pg_temp.res(n = m, 'prepared quotes equal the worked-out ones for every fund (' || n || '/' || m || ')');
  select count(*) into n from public.fund_quotes q where q.spark_y1[array_length(q.spark_y1, 1)] = q.price;
  r := r || pg_temp.res(n = m, 'every one-year chart ends on today''s price');
  perform pg_temp.as_user(cpa);
  j := public.invest_snapshot();
  r := r || pg_temp.res(j ?& array['market', 'quotes', 'wallets', 'plans', 'orders', 'milestones', 'holdings'], 'invest_snapshot still has every part the live app reads');
  r := r || pg_temp.res(not (public.family_investments() ? 'quotes') and not (public.market_snapshot() ? 'orders'), 'the two lighter requests don''t overlap');
  r := r || pg_temp.res(not exists (select 1 from jsonb_array_elements(j -> 'plans') p where p ->> 'teen_id' <> ta::text), 'a parent''s investments hold only their own family');
  r := r || pg_temp.res(pg_temp.refused($q$update public.fund_quotes set price = 1$q$) and pg_temp.refused($q$insert into public.fund_quotes (etf_code, date, price) values ('EX07', now(), 1)$q$), 'nobody signed in can change a quote');
  perform pg_temp.as_user(anon);
  r := r || pg_temp.res(pg_temp.refused('select public.market_snapshot()') and pg_temp.refused('select public.family_investments()') and pg_temp.refused('select 1 from public.fund_quotes'), 'signed out: none of it');

  -- ------------------------------------------------------------------ teen login
  perform pg_temp.as_user(cpa);
  r := r || pg_temp.res(pg_temp.refused(format('select public.svc_teen_login_begin(%L, %L, %L)', ua, dev, '1.1.1.1')) and pg_temp.refused(format('select public.svc_teen_unlock(%L)', tb)), 'a signed-in user can''t call the server''s login functions');
  perform pg_temp.as_user(svc);
  j := public.svc_teen_login_begin(ua, dev, '10.0.0.1');
  perform public.svc_teen_login_end(ta, dev, '10.0.0.1', true, (j ->> 'known')::boolean, (j ->> 'attempt')::int);
  r := r || pg_temp.res((j ->> 'ok')::boolean and not (j ->> 'known')::boolean, 'first login on a phone: allowed, and the phone is remembered');
  for i in 1..5 loop
    j := public.svc_teen_login_begin(ua, dev2, '10.0.0.2');
    perform public.svc_teen_login_end(ta, dev2, '10.0.0.2', false, (j ->> 'known')::boolean, (j ->> 'attempt')::int);
  end loop;
  r := r || pg_temp.res(not (public.svc_teen_login_begin(ua, dev2, '10.0.0.2') ->> 'ok')::boolean, 'five wrong PINs on another phone: that login rests');
  j := public.svc_teen_login_begin(ua, dev, '10.0.0.1');
  r := r || pg_temp.res((j ->> 'ok')::boolean and (j ->> 'known')::boolean, '…but the teen''s own phone still works');
  perform public.svc_teen_login_undo(ta, dev, '10.0.0.1', true);
  for i in 1..5 loop
    j := public.svc_teen_login_begin(ua, dev, '10.0.0.1');
    perform public.svc_teen_login_end(ta, dev, '10.0.0.1', false, (j ->> 'known')::boolean, (j ->> 'attempt')::int);
  end loop;
  r := r || pg_temp.res(not (public.svc_teen_login_begin(ua, dev, '10.0.0.1') ->> 'ok')::boolean, 'five wrong PINs on the teen''s own phone: it rests too');
  perform pg_temp.as_admin();
  select count(*) into n from public.audit_log where family_id = fa and action = 'teen_login_locked';
  r := r || pg_temp.res(n = 2, 'each lock-out is in the audit log (' || n || ')');
  select count(*) into n from private.teen_devices where device_hash = dev;
  r := r || pg_temp.res(n = 0, 'the phone''s id is never stored, only a hash');
  perform pg_temp.as_user(cpb);
  r := r || pg_temp.res(pg_temp.refused(format('select public.unlock_teen(%L)', ta)), 'another family''s parent can''t unlock the teen');
  perform pg_temp.as_user(cta);
  r := r || pg_temp.res(pg_temp.refused(format('select public.unlock_teen(%L)', ta)), 'a teen can''t unlock themselves');
  perform pg_temp.as_user(cpa);
  perform public.unlock_teen(ta);
  perform pg_temp.as_admin();
  delete from private.login_tries;
  perform pg_temp.as_user(svc);
  r := r || pg_temp.res((public.svc_teen_login_begin(ua, dev, '10.0.0.1') ->> 'ok')::boolean and (public.svc_teen_login_begin(ua, dev2, '10.0.0.2') ->> 'ok')::boolean, 'Unlock now opens both phones');
  for i in 1..10 loop perform public.svc_teen_login_begin('nobody_' || i, 'device-0000-0000-0009', '10.0.0.9'); end loop;
  r := r || pg_temp.res(public.svc_teen_login_begin('nobody_x', 'device-0000-0000-0009', '10.0.0.10') ->> 'reason' = 'limited', 'one phone trying many usernames must wait');
  for i in 1..40 loop perform public.svc_teen_login_begin('nobody_' || i, null, '10.0.0.77'); end loop;
  r := r || pg_temp.res(public.svc_teen_login_begin('nobody_x', 'device-0000-0000-0010', '10.0.0.77') ->> 'reason' = 'limited', 'one network trying many usernames must wait');
  r := r || pg_temp.res((public.svc_teen_login_begin(ua, dev, '10.0.0.77') ->> 'ok')::boolean and public.svc_teen_login_begin(ua, 'device-0000-0000-0011', '10.0.0.77') ->> 'reason' = 'limited',
    'on that network the teen still gets in on their own phone, and nobody can on a new one');
  perform pg_temp.as_admin();
  r := r || pg_temp.res(private.pin_guarded('/rpc/unlock_teen') and private.pin_guarded('/rpc/request_withdrawal') and not private.pin_guarded('/rpc/family_snapshot'), 'unlocking asks for the parent PIN');

  -- ------------------------------------------------------------------ settings in the audit log
  select count(*) into m from public.audit_log where family_id = fa;
  perform pg_temp.as_user(cpa);
  update public.families set module_auto_credit = not module_auto_credit where id = fa;
  update public.teens set nickname = 'Alexa' where id = ta;
  perform pg_temp.as_admin();
  select count(*) into n from public.audit_log where family_id = fa and action in ('lesson_credits_setting', 'teen_profile_changed') and actor = pa;
  r := r || pg_temp.res(n = 2, 'changing a setting or a teen''s profile is recorded with who did it');
  select string_agg(details::text, '') into s from public.audit_log where family_id = fa and action = 'teen_profile_changed';
  r := r || pg_temp.res(s not like '%Alexa%', '…without copying the name into the log');
  r := r || pg_temp.res(pg_temp.refused(format('delete from public.audit_log where family_id = %L', fa)) and pg_temp.refused(format('update public.audit_log set action = %L where family_id = %L', 'x', fa)), 'the log can''t be changed, even by the database owner');

  -- ------------------------------------------------------------------ app errors
  delete from public.app_errors;
  perform set_config('request.headers', '{"x-real-ip":"10.1.1.1","user-agent":"test"}', true);
  perform pg_temp.as_user(anon);
  for i in 1..3 loop perform public.log_app_error('Failed for sam@example.com, order 7c9e6679-7425-40de-944b-e07fc1f90ae7 of $1,250.00, account 123 456 789', '/parent/invest', '0.11.0'); end loop;
  perform pg_temp.as_admin();
  select count(*), max(times), max(message) into n, m, s from public.app_errors;
  r := r || pg_temp.res(n = 1 and m = 3, 'the same error three times is one row that counts to 3');
  r := r || pg_temp.res(s not like '%sam@%' and s not like '%7c9e%' and s not like '%1,250%' and s not like '%456%', 'no address, id, amount or number is kept: ' || s);
  perform pg_temp.as_user(anon);
  for i in 1..40 loop perform public.log_app_error('Different error ' || chr(64 + i % 26 + 1) || chr(65 + i / 26), '/x', '0.11.0'); end loop;
  perform set_config('request.headers', '{"x-real-ip":"10.1.1.2","user-agent":"test"}', true);
  perform public.log_app_error('From somebody else', '/x', '0.11.0');
  perform pg_temp.as_admin();
  select count(*) into n from public.app_errors; select count(*) into m from public.app_errors where message = 'From somebody else';
  r := r || pg_temp.res(n <= 21 and m = 1, 'one phone can''t flood the list or crowd others out (' || n || ' rows)');
  update public.app_errors set created_at = now() - interval '91 days' where message = 'From somebody else';
  perform private.housekeeping();
  select count(*) into n from public.app_errors where message = 'From somebody else';
  r := r || pg_temp.res(n = 0, 'errors go after 90 days');

  -- ------------------------------------------------------------------ clearing test families
  update auth.users set raw_app_meta_data = raw_app_meta_data - 'test_account' where id = pb;
  update public.families set name = 'E2E looks like a test' where id = fb;
  r := r || pg_temp.res(exists (select 1 from private.test_families() where family_id = fa) and not exists (select 1 from private.test_families() where family_id = fb), 'only the server''s own flag counts, never a name or address');
  select count(*) into n from private.test_families(); select count(*) into m from public.families;
  begin perform private.delete_test_families(n + 1); s := 'ran'; exception when others then s := sqlerrm; end;
  r := r || pg_temp.res(s like 'Nothing was deleted%' and (select count(*) from public.families) = m, 'a wrong number deletes nothing');
  begin perform private.delete_test_families(); s := 'ran'; exception when others then s := sqlerrm; end;
  r := r || pg_temp.res(s like 'Run private.test_families_count%', 'the old one-step call no longer works');
  perform pg_temp.as_user(svc);
  r := r || pg_temp.res(pg_temp.refused('select private.delete_test_families(1)'), 'no signed-in or server key can run it, only the database owner');

  -- ------------------------------------------------------------------ access tests that were missing
  perform pg_temp.as_admin();
  insert into public.tour_progress (user_id, tour) select pa, 'parent' where to_regclass('public.tour_progress') is not null on conflict do nothing;
  perform pg_temp.as_user(cpb);
  select count(*) into n from public.tour_progress where user_id = pa;
  r := r || pg_temp.res(n = 0, 'tour progress: another parent sees nothing');
  r := r || pg_temp.res(pg_temp.refused($q$update public.etf_categories set title = 'x'$q$) and (select count(*) from public.etf_categories) > 0, 'fund kinds: everyone reads, nobody signed in changes');
  r := r || pg_temp.res(pg_temp.refused('select 1 from private.quiz_runs') and pg_temp.refused('select 1 from private.idempotency') and pg_temp.refused('select 1 from private.teen_devices') and pg_temp.refused('select 1 from private.job_failures') and pg_temp.refused('select 1 from private.app_config'), 'quiz answers, request keys, phones, jobs and settings: server only');
  perform pg_temp.as_user(cta);
  r := r || pg_temp.res(pg_temp.refused(format('update public.plans set amount = 1 where teen_id = %L', ta)) and pg_temp.refused(format('insert into public.plans (family_id, teen_id, kind, etf_split, amount) values (%L, %L, %L, %L, 100)', fa, ta, 'milestone', '{"EX07":100}')), 'a teen can''t write a plan');
  r := r || pg_temp.res(pg_temp.refused(format('insert into public.milestones (family_id, teen_id, level, amount, credits_total) values (%L, %L, 9, 100, 900)', fa, ta)) and pg_temp.refused(format('update public.milestones set amount = 1 where teen_id = %L', ta)), 'a teen can''t write a milestone');
  select id into o from public.orders where teen_id = ta limit 1;
  r := r || pg_temp.res(pg_temp.refused(format('select public.cancel_order(%L)', o)) and pg_temp.refused(format('update public.wallets set free_cash = 9999 where teen_id = %L', ta)), 'a teen can''t cancel an order or change the cash');

  -- ------------------------------------------------------------------ weather and badges
  perform pg_temp.as_admin();
  update public.app_settings set value = 0 where key = 'garden_2027';
  r := r || pg_temp.res(private.weather_month(private.syd_today()) = date_trunc('month', private.syd_today()::timestamp)::date, 'before the go-live step the weather stays as the live version words it');
  update public.app_settings set value = 1 where key = 'garden_2027';
  r := r || pg_temp.res(private.weather_month(date '2026-12-15') = date '2026-11-01' and private.weather_month(date '2026-12-31') = date '2026-11-01', 'the weather comes from the month that has finished, all month long');
  return query select unnest(r);
exception when others then
  get stacked diagnostics x = pg_exception_context;
  return query select unnest(r); return next 'FAIL | stopped: ' || sqlerrm || ' ' || left(x, 200);
end $$;
select * from pg_temp.run_stage15a();
