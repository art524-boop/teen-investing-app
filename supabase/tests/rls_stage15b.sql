-- Stage 15b checks (migrations 065 to 069). One made-up family adds money, invests three ways, gets a
-- distribution, sells, withdraws and closes; then every failure. After each step the records must agree
-- to the cent (private.reconcile_teen finds nothing).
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
create or replace function pg_temp.agree(p_teen uuid, what text) returns text language plpgsql as $$
declare x text; w public.wallets; h numeric; s jsonb; v record; keep_role text := current_user; keep_jwt text := current_setting('request.jwt.claims', true);
begin
  perform set_config('role', 'postgres', true); perform set_config('request.jwt.claims', '', true);
  select string_agg(kind || ' ' || detail::text, '; ') into x from private.reconcile_teen(p_teen) where kind not in ('stuck withdrawal', 'stuck deposit'); -- payments carry the real clock, orders the test's
  select * into w from public.wallets where teen_id = p_teen;
  select coalesce(sum(value), 0) into h from public.holdings where teen_id = p_teen;
  s := private.statement_data(p_teen, private.syd_today());
  select * into v from private.value_at(p_teen, private.syd_today());
  if (s ->> 'closing_value')::numeric <> h or v.value <> h then x := concat_ws('; ', x, 'statement ' || (s ->> 'closing_value') || ', holdings ' || h || ', chart ' || v.value); end if;
  if (s ->> 'cash_closing')::numeric <> w.free_cash + w.steady_cash then x := concat_ws('; ', x, 'statement cash ' || (s ->> 'cash_closing') || ', cash ' || (w.free_cash + w.steady_cash)); end if;
  if v.put_in <> coalesce((select sum(cost) from private.held_by_source(p_teen)), 0) then x := concat_ws('; ', x, 'put in by source'); end if;
  perform set_config('role', keep_role, true); perform set_config('request.jwt.claims', coalesce(keep_jwt, ''), true);
  return pg_temp.res(x is null, 'agrees to the cent: ' || what || coalesce(' · ' || x, ''));
end $$;

-- The same server functions, callable while the test is signed in as a family.
create or replace function pg_temp.business_day(d date) returns date language sql security definer as $$ select private.business_day(d) $$;
create or replace function pg_temp.settle_date(d date) returns date language sql security definer as $$ select private.settle_date(d) $$;
create or replace function pg_temp.value_at(t uuid, d date) returns table (value numeric, put_in numeric) language sql security definer as $$ select * from private.value_at(t, d) $$;

create or replace function pg_temp.syd_today() returns date language sql security definer as $$ select private.syd_today() $$;

-- Every table that still holds any of these ids, in any column.
create or replace function pg_temp.names_left(p_ids text[]) returns text language plpgsql as $$
declare t record; n boolean; o text := '';
begin
  for t in select nspname, relname from pg_class c join pg_namespace ns on ns.oid = c.relnamespace where c.relkind in ('r', 'p') and nspname in ('public', 'private', 'auth') and relname <> 'kept_records' order by 1, 2 loop
    execute format('select exists (select 1 from %I.%I x, unnest($1) i where strpos(x::text, i) > 0)', t.nspname, t.relname) into n using p_ids;
    if n then o := o || t.relname || ' '; end if;
  end loop;
  return coalesce(nullif(o, ''), 'none');
end $$;
create or replace function pg_temp.run_stage15b() returns setof text language plpgsql as $$
declare
  gone text[];
  r text[] := '{}'; n int; m int; j jsonb; q jsonb; s text; x text; v numeric; y numeric; d0 date; d1 date; d2 date; sd date;
  pa uuid := gen_random_uuid(); pb uuid := gen_random_uuid(); ta uuid := gen_random_uuid(); tb uuid := gen_random_uuid(); t2 uuid := gen_random_uuid(); fa uuid; fb uuid; o uuid; o2 uuid; a uuid; w public.wallets; w0 public.wallets;
  cpa jsonb; cpb jsonb; cta jsonb; cold jsonb; anon jsonb := '{"role":"anon"}'; svc jsonb := '{"role":"service_role"}'; own jsonb;
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
    (pa, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'e2e-parent-s15b-a@example.com', '', now(), '{"provider":"email","test_account":true}', '{"family_name":"S15 Family A","display_name":"Ann","consent":"true"}', now(), now()),
    (pb, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'e2e-parent-s15b-b@example.com', '', now(), '{"provider":"email","test_account":true}', '{"family_name":"S15 Family B","display_name":"Bea","consent":"true"}', now(), now());
  select family_id into fa from public.parents where id = pa; select family_id into fb from public.parents where id = pb;
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    select i, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', i || '@teens.invalid', '', jsonb_build_object('role', 'teen', 'family_id', f), '{}', now(), now() from (values (ta, fa), (t2, fa), (tb, fb)) z(i, f);
  insert into public.teens (id, family_id, nickname, age_band, avatar, username, consent_at) values (ta, fa, 'Mia', 14, 'koala', 's15b_a1', now()), (t2, fa, 'Leo', 13, 'owl', 's15b_a2', now()), (tb, fb, 'Zoe', 15, 'frog', 's15b_b1', now());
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

  -- ------------------------------------------------------------------ the calendar
  r := r || pg_temp.res(not public.market_is_open('2026-12-25 11:00+11') and public.market_is_open('2026-12-24 14:09+11') and not public.market_is_open('2026-12-24 14:10+11'), 'closed on Christmas Day; Christmas Eve closes at 2:10 pm');
  r := r || pg_temp.res(public.next_market_open('2026-12-24 15:00+11') = '2026-12-29 10:00+11', 'after Christmas Eve the next open is Tuesday 29 December');
  r := r || pg_temp.res(pg_temp.settle_date('2026-12-23') = '2026-12-29' and pg_temp.settle_date('2026-04-01') = '2026-04-07', 'settlement skips public holidays (Christmas and Easter)');
  r := r || pg_temp.res(private.calendar_missing() is null, 'next year''s holidays are in');
  perform set_config('app.now', '2028-01-10 12:00:00+11', true);
  r := r || pg_temp.res(private.calendar_missing() = 2028, 'a year without holidays is reported');

  d0 := pg_temp.business_day((now() at time zone 'Australia/Sydney')::date + 1);
  while private.closing_time(d0) < time '16:00' or private.closing_time(pg_temp.business_day(d0 + 1)) < time '16:00' loop d0 := pg_temp.business_day(d0 + 1); end loop;
  perform pg_temp.at(d0, '11:00');

  -- ------------------------------------------------------------------ money in: PayTo agreement and bank transfer
  perform pg_temp.as_user(cpa);
  s := pg_temp.says(format('select public.request_deposit(%L, 500, %L, %L)', ta, 'payto', 'key-0000-1'));
  r := r || pg_temp.res(s like '%[need_bank]', 'PayTo needs a bank account first');
  perform public.save_nominated_account('Ann Test', '062-000', '123');
  j := public.request_deposit(ta, 2000, 'payto', 'key-0000-2');
  r := r || pg_temp.res(j ->> 'status' = 'cleared' and (j ->> 'free_cash')::numeric = 2000 and j #>> '{agreement,status}' = 'active', 'PayTo: agreement approved, $2,000 cleared');
  j := public.request_deposit(ta, 2000, 'payto', 'key-0000-2');
  select free_cash into v from public.wallets where teen_id = ta;
  r := r || pg_temp.res((j ->> 'repeat')::boolean and v = 2000, 'a double tap adds the money once');
  select count(*) into n from public.payto_agreements where teen_id = ta;
  perform public.request_deposit(ta, 100, 'payto', 'key-0000-3');
  select count(*) into m from public.payto_agreements where teen_id = ta;
  r := r || pg_temp.res(n = 1 and m = 1, 'a smaller payment uses the same agreement');
  perform public.request_deposit(ta, 5000, 'payto', 'key-0000-4');
  select count(*) filter (where status = 'active'), count(*) filter (where status = 'cancelled') into n, m from public.payto_agreements where teen_id = ta;
  r := r || pg_temp.res(n = 1 and m = 1, 'a payment over the limit asks for a new agreement and ends the old one');
  j := public.request_deposit(ta, 9000.29, 'payto', 'key-0000-5');
  r := r || pg_temp.res(j ->> 'status' = 'failed' and j ->> 'fail_reason' like '%declined in your banking app%', 'agreement declined: no money moves, and the reason is plain');
  j := public.request_deposit(ta, 70.13, 'payto', 'key-0000-6');
  r := r || pg_temp.res(j ->> 'status' = 'failed' and (j ->> 'free_cash')::numeric = 7100, 'payment declined by the bank: cash unchanged');
  j := public.request_deposit(ta, 9500.31, 'payto', 'key-0000-7');
  r := r || pg_temp.res(j ->> 'status' = 'requested' and j #>> '{agreement,status}' = 'awaiting', 'agreement not answered yet: the payment waits');
  r := r || pg_temp.agree(ta, 'after deposits');
  select count(*) into n from public.notifications where kind in ('deposit', 'agreement', 'bank');
  r := r || pg_temp.res(n >= 3, 'the parent is told about the bank account, the declined agreement and the failed payment (' || n || ')');
  perform pg_temp.as_user(cta);
  select count(*) into n from public.notifications where kind in ('deposit', 'agreement', 'bank');
  r := r || pg_temp.res(n = 0 and (select count(*) from public.payto_agreements) = 0, 'the teen sees none of that');

  -- ------------------------------------------------------------------ invest three ways
  perform pg_temp.as_user(cpa);
  perform public.invest_now(ta, '[{"etf_code":"EX07","amount":300},{"etf_code":"EX15","amount":151.55}]', 'buy-0000-1');
  j := public.save_steady_plan(ta, 100, 'weekly', '{"EX21":100}', 100, true);
  r := r || pg_temp.res(j #>> '{agreement,status}' = 'active', 'steady plan: its own agreement');
  begin -- a plan from before bank accounts were needed; undone again by the exception
    perform pg_temp.as_admin(); delete from public.nominated_accounts where family_id = fa;
    s := private.warn_plans_without_bank()::text; s := s || '/' || private.warn_plans_without_bank();
    s := s || '/' || (select paused_reason || active from public.plans where teen_id = ta and kind = 'steady')
      || '/' || (select count(*) from public.notifications where user_id = pa and title = 'Steady plan needs your bank account');
    raise exception '%', s;
  exception when others then s := sqlerrm; end;
  r := r || pg_temp.res(s = '1/0/needs_banktrue/1', 'a plan with no bank account: the parent is told once, before a payment is missed · ' || s);
  perform pg_temp.as_user(cpa);
  perform pg_temp.as_admin();
  insert into public.credit_ledger (teen_id, change, reason, source_type) values (ta, 100, 'test', 'task');
  perform pg_temp.as_user(cpa);
  perform public.save_milestone_plan(ta, 100, '{"EX07":100}', 'Movie night');
  perform public.approve_milestone(ta);
  r := r || pg_temp.agree(ta, 'invest now and milestone');
  perform pg_temp.as_admin(); d1 := pg_temp.business_day(d0 + 1); perform pg_temp.at(d1, '09:01'); perform private.ensure_prices(); perform private.steady_tick();
  select status into s from public.orders where teen_id = ta and kind = 'steady';
  r := r || pg_temp.res(s = 'waiting', 'steady plan: collected at 9 am, invested as one order that waits for 10 am');
  r := r || pg_temp.agree(ta, 'steady order waiting (cash held)');
  perform pg_temp.as_user(cpa);
  select (w1 ->> 'held_cash')::numeric into v from jsonb_array_elements(public.family_investments() -> 'wallets') w1 where w1 ->> 'teen_id' = ta::text;
  r := r || pg_temp.res(v = 100, 'cash held for orders shows $100');
  perform pg_temp.as_admin(); perform pg_temp.at(d1, '10:01'); perform private.fill_waiting_orders();
  r := r || pg_temp.agree(ta, 'steady order filled');
  select count(*) into n from public.orders where teen_id = ta and status = 'filled' and settles_on = pg_temp.settle_date((filled_at at time zone 'Australia/Sydney')::date);
  r := r || pg_temp.res(n = 3, 'three orders filled, each with its settlement day');

  -- ------------------------------------------------------------------ distribution: cash, then reinvested
  insert into public.distributions (etf_code, ex_date, pay_date, per_unit) values ('EX07', d1, d1, 0.5);
  select sum(units) into v from private.filled_lines(ta) where etf_code = 'EX07' and d < d1;
  select free_cash into y from public.wallets where teen_id = ta;
  perform private.distribution_tick(); perform private.distribution_tick();
  select * into w from public.wallets where teen_id = ta;
  r := r || pg_temp.res(w.free_cash = y + round(v * 0.5, 2) and round(v * 0.5, 2) > 0, 'distribution paid to cash once, on units held before the ex-date (' || round(v * 0.5, 2) || ')');
  r := r || pg_temp.agree(ta, 'distribution to cash');
  perform pg_temp.as_user(cpa); perform public.set_distribution_choice(ta, 'reinvest'); perform pg_temp.as_admin();
  insert into public.distributions (etf_code, ex_date, pay_date, per_unit) values ('EX15', pg_temp.business_day(d1 + 1), pg_temp.business_day(d1 + 1), 0.25);
  perform pg_temp.at(pg_temp.business_day(d1 + 1), '10:05'); perform private.ensure_prices(); perform private.distribution_tick();
  select count(*) into n from public.orders where teen_id = ta and kind = 'reinvest' and status = 'filled';
  select * into w0 from public.wallets where teen_id = ta;
  r := r || pg_temp.res(n = 1 and w0.free_cash = w.free_cash, 'distribution reinvested: units bought, cash unchanged');
  r := r || pg_temp.agree(ta, 'distribution reinvested');
  j := public.garden_state(ta);
  r := r || pg_temp.res((j ->> 'deposits')::int = 3, 'a reinvested distribution doesn''t grow the garden');

  -- ------------------------------------------------------------------ selling
  perform pg_temp.as_user(cta);
  r := r || pg_temp.res(pg_temp.refused(format('select public.sell_units(%L, %L, 50, false, %L)', ta, 'EX07', 'sell-000-0')) and pg_temp.refused(format('select public.quote_sale(%L, %L, 50)', ta, 'EX07')), 'a teen can''t sell');
  perform pg_temp.as_user(cpb);
  r := r || pg_temp.res(pg_temp.refused(format('select public.sell_units(%L, %L, 50, false, %L)', ta, 'EX07', 'sell-000-0')) and pg_temp.refused(format('select public.trade_confirmation(id) from public.orders where teen_id = %L', ta)) and (select count(*) from public.order_fills) = 0 and (select count(*) from public.settlements) = 0, 'another parent can''t sell, or see the fills');
  perform pg_temp.as_user(cold);
  s := pg_temp.says(format('select public.sell_units(%L, %L, 50, false, %L)', ta, 'EX07', 'sell-000-0'));
  r := r || pg_temp.res(s like '%[totp_required]' or s like '%[pin_required]', 'selling needs the PIN or a fresh code');
  perform pg_temp.as_user(cpa);
  q := public.quote_sale(ta, 'EX07', 120.5);
  r := r || pg_temp.res((q ->> 'gross')::numeric between 120.49 and 120.51 and (q ->> 'fee')::numeric = 0 and (q ->> 'cash_on')::date = pg_temp.settle_date(pg_temp.syd_today()), 'the quote shows units, proceeds, fee and the day the cash arrives');
  r := r || pg_temp.res(pg_temp.says(format('select public.quote_sale(%L, %L, 99999)', ta, 'EX07')) like 'You can sell up to%', 'more than is held: refused, with the most that can be sold');
  select put_in into v from pg_temp.value_at(ta, pg_temp.syd_today());
  j := public.sell_units(ta, 'EX07', 120.5, false, 'sell-000-1', 'For the school trip.'); o := (j ->> 'order_id')::uuid; sd := (j ->> 'settles_on')::date;
  r := r || pg_temp.res(j ->> 'status' = 'filled' and (j ->> 'amount')::numeric = (q ->> 'gross')::numeric, 'sold at once while the market is open, for the quoted amount');
  j := public.sell_units(ta, 'EX07', 120.5, false, 'sell-000-1');
  r := r || pg_temp.res((j ->> 'repeat')::boolean and (j ->> 'order_id')::uuid = o, 'a double tap sells once');
  r := r || pg_temp.agree(ta, 'part of a fund sold');
  select free_cash into y from public.wallets where teen_id = ta;
  r := r || pg_temp.res(y = w0.free_cash, 'the money isn''t cash yet: it settles first');
  s := pg_temp.says(format('select public.request_withdrawal(%L, %s, %L, ''school'')', ta, y + 1, 'wd-00000-1'));
  r := r || pg_temp.res(s like '%free to withdraw%', 'settling money can''t be withdrawn');
  j := public.trade_confirmation(o);
  r := r || pg_temp.res(j ->> 'side' = 'sell' and (j ->> 'amount')::numeric = (q ->> 'gross')::numeric and j ->> 'broker_ref' is null and (j ->> 'settles_on')::date = sd, 'the confirmation says sold, for the same amount, with no stand-in reference');
  j := public.tax_summary(ta, (extract(year from pg_temp.syd_today()) + case when extract(month from pg_temp.syd_today()) >= 7 then 1 else 0 end)::int);
  r := r || pg_temp.res((j ->> 'sales_total')::numeric = (q ->> 'gross')::numeric and (j #>> '{gains,net}')::numeric = (q ->> 'gross')::numeric + (select put_in from pg_temp.value_at(ta, pg_temp.syd_today())) - v and (j ->> 'distributions_total')::numeric > 0 and jsonb_array_length(j -> 'distributions') = 2,
    'tax summary: sale, gain (proceeds less what the units cost) and both distributions');
  perform pg_temp.as_user(cta);
  j := public.teen_investments(ta);
  r := r || pg_temp.res(j #>> '{sales,0,note}' = 'For the school trip.' and (j ->> 'value')::numeric = (select sum(value) from public.holdings where teen_id = ta), 'the teen sees the sale, the note, and the same total');
  select string_agg(row_ ->> 'title', '|') into s from jsonb_array_elements(public.activity_feed() -> 'rows') row_;
  r := r || pg_temp.res(s like '%Sell%' and s not like '%PayTo%' and s not like '%didn''t go through%' and s not like '%Bank%', 'the teen''s activity shows the sale and none of the bank details');
  perform pg_temp.as_user(cpa);
  -- all of the rest, before the market opens: two sales can't promise the same units
  perform pg_temp.as_admin(); d2 := pg_temp.business_day(pg_temp.syd_today() + 1); perform pg_temp.at(d2, '08:00'); perform private.ensure_prices(); perform pg_temp.as_user(cpa);
  j := public.sell_units(ta, 'EX07', null, true, 'sell-000-2'); o2 := (j ->> 'order_id')::uuid;
  r := r || pg_temp.res(j ->> 'status' = 'waiting' and pg_temp.says(format('select public.sell_units(%L, %L, null, true, %L)', ta, 'EX07', 'sell-000-3')) like 'There are no units%', 'units already being sold can''t be sold twice (two phones)');
  perform public.cancel_order(o2);
  j := public.sell_units(ta, 'EX07', null, true, 'sell-000-4');
  r := r || pg_temp.res(j ->> 'status' = 'waiting', 'a waiting sale can be cancelled, and the units are free again');
  perform pg_temp.as_admin(); perform pg_temp.at(d2, '10:01'); perform private.fill_waiting_orders();
  r := r || pg_temp.agree(ta, 'a whole fund sold');
  r := r || pg_temp.res(not exists (select 1 from public.holdings where teen_id = ta and etf_code = 'EX07'), 'nothing of that fund is left');
  j := public.garden_state(ta);
  r := r || pg_temp.res((j ->> 'deposits')::int = 3 and exists (select 1 from jsonb_array_elements(j -> 'plants') p where p -> 'etfs' ? 'EX07' and (p ->> 'held')::boolean = false), 'the plant keeps its growth and says the fund is no longer held');
  perform pg_temp.at(sd, '09:05'); perform private.ensure_prices(); perform private.settle_tick(); perform private.settle_tick();
  select free_cash into v from public.wallets where teen_id = ta;
  r := r || pg_temp.res(v = y + (q ->> 'gross')::numeric, 'two trading days later the sale money is cash, once');
  r := r || pg_temp.agree(ta, 'sale settled');

  -- ------------------------------------------------------------------ the broker says no, part fills, late and odd prices
  perform pg_temp.at(sd, '11:00'); perform pg_temp.as_user(cpa);
  select free_cash into y from public.wallets where teen_id = ta;
  j := public.invest_now(ta, '[{"etf_code":"EX07","amount":60.17}]', 'buy-0000-2'); o := (j ->> 'order_id')::uuid;
  r := r || pg_temp.res(j ->> 'status' = 'rejected' and j ->> 'reason' like '%couldn''t place%' and (select free_cash from public.wallets where teen_id = ta) = y, 'rejected: a plain reason, and the money is back');
  r := r || pg_temp.agree(ta, 'rejected order');
  j := public.retry_order(o); perform public.retry_order(o);
  select count(*) into n from public.orders where retry_of = o;
  r := r || pg_temp.res(n = 1 and (select free_cash from public.wallets where teen_id = ta) = y, 'trying again makes one new order (rejected again here)');
  j := public.invest_now(ta, '[{"etf_code":"EX07","amount":80.19}]', 'buy-0000-3'); o := (j ->> 'order_id')::uuid;
  r := r || pg_temp.res(j ->> 'status' = 'part_filled', 'part filled');
  r := r || pg_temp.agree(ta, 'part-filled order');
  perform pg_temp.as_admin(); perform private.fill_waiting_orders();
  r := r || pg_temp.res((select status = 'filled' and amount = 80.19 and refunded = 0 from public.orders where id = o) and (select count(*) = 2 from public.order_fills where order_id = o), '…then the rest: one order, two fills, the full amount');
  r := r || pg_temp.agree(ta, 'part fill completed');
  perform pg_temp.as_user(cpa); select free_cash into y from public.wallets where teen_id = ta;
  j := public.invest_now(ta, '[{"etf_code":"EX07","amount":60.23}]', 'buy-0000-4'); o := (j ->> 'order_id')::uuid;
  perform pg_temp.as_admin(); perform private.fill_waiting_orders();
  select amount, refunded into v from public.orders where id = o;
  r := r || pg_temp.res((select status = 'filled' and refunded > 0 and amount + refunded = 60.23 from public.orders where id = o) and (select free_cash from public.wallets where teen_id = ta) = y - v, 'half filled then expired: the rest of the money is back');
  r := r || pg_temp.agree(ta, 'expired part fill');
  perform pg_temp.as_user(cpa);
  j := public.sell_units(ta, 'EX15', 50.19, false, 'sell-000-5'); perform pg_temp.as_admin(); perform private.fill_waiting_orders();
  r := r || pg_temp.agree(ta, 'part-filled sale');
  delete from public.prices where etf_code = 'EX21' and date = pg_temp.syd_today();
  insert into private.price_checks (etf_code, date, price, previous, reason) values ('EX21', pg_temp.syd_today(), 1, 50, 'jump');
  perform pg_temp.as_user(cpa);
  j := public.invest_now(ta, '[{"etf_code":"EX21","amount":60}]', 'buy-0000-5'); o := (j ->> 'order_id')::uuid;
  r := r || pg_temp.res(j ->> 'status' = 'waiting' and j ->> 'hold_reason' = 'price_check', 'an odd price holds the order instead of filling it');
  perform pg_temp.as_admin();
  update private.price_checks set status = 'refused' where etf_code = 'EX21'; perform private.fill_waiting_orders();
  r := r || pg_temp.res((select hold_reason from public.orders where id = o) = 'price_late', 'no price today: still held, as late');
  perform private.accept_price('EX21', pg_temp.syd_today(), (select price from public.prices where etf_code = 'EX21' order by date desc limit 1), true); perform private.fill_waiting_orders();
  r := r || pg_temp.res((select status from public.orders where id = o) = 'filled', 'the price arrives: filled');
  r := r || pg_temp.res(private.accept_price('EX21', pg_temp.business_day(pg_temp.syd_today() + 1), 1000) = 'held', 'a jump over the limit is held, not published');
  update public.etfs set status = 'suspended' where code = 'EX15'; perform pg_temp.as_user(cpa);
  r := r || pg_temp.res(pg_temp.says(format('select public.sell_units(%L, %L, 10, false, %L)', ta, 'EX15', 'sell-000-6')) like 'Trading in this fund is paused%', 'a paused fund can''t be sold');
  perform pg_temp.as_admin(); update public.etfs set status = 'closed_to_new' where code = 'EX15'; perform pg_temp.as_user(cpa);
  r := r || pg_temp.res(pg_temp.says(format('select public.invest_now(%L, %L, %L)', ta, '[{"etf_code":"EX15","amount":60}]', 'buy-0000-6')) like '%taking new money%', 'a fund closed to new money can''t be bought');
  perform pg_temp.as_admin();
  select sum(value) into v from public.holdings where teen_id = ta; select units into y from public.holdings where teen_id = ta and etf_code = 'EX15';
  perform private.split_fund('EX15', 3, pg_temp.syd_today()); perform private.split_fund('EX15', 3, pg_temp.syd_today());
  r := r || pg_temp.res(abs((select units from public.holdings where teen_id = ta and etf_code = 'EX15') - y * 3) < 0.00001, 'a 3-for-1 split triples the units, once');
  r := r || pg_temp.agree(ta, 'after a split');
  update public.etfs set status = 'open' where code = 'EX15';

  -- ------------------------------------------------------------------ fees
  perform pg_temp.as_admin();
  insert into public.fee_schedule (kind, flat, percent, starts_on) values ('sell', 2, 0, pg_temp.syd_today()), ('now', 5, 0, pg_temp.syd_today() + 40);
  perform pg_temp.as_user(cpa);
  q := public.quote_sale(ta, 'EX15', 30); j := public.sell_units(ta, 'EX15', 30, false, 'sell-000-7');
  r := r || pg_temp.res((q ->> 'net')::numeric = (q ->> 'gross')::numeric - 2 and (select amount from public.settlements where order_id = (j ->> 'order_id')::uuid) = (q ->> 'net')::numeric, 'a sale fee is shown first, then taken from the proceeds');
  r := r || pg_temp.agree(ta, 'sale with a fee');
  j := public.fees_now();
  r := r || pg_temp.res((j #>> '{now,flat}')::numeric = 0 and jsonb_array_length(j -> 'coming') = 1, 'a coming fee is announced and not charged yet');

  -- ------------------------------------------------------------------ steady plan failures
  perform public.save_steady_plan(ta, 40.13, 'weekly', '{"EX21":100}', 100, false);
  perform public.save_steady_plan(ta, 40.13, 'weekly', '{"EX21":100}', 100, true);
  perform pg_temp.as_admin(); d2 := pg_temp.syd_today() + 1; perform pg_temp.at(d2, '09:01'); perform private.steady_tick();
  select retry_on into d2 from public.plans where teen_id = ta and kind = 'steady';
  r := r || pg_temp.res(d2 is not null and private.trading_day(d2) and (select steady_cash from public.wallets where teen_id = ta) = 0, 'a failed steady payment never counts, and has a day it will be tried again');
  perform pg_temp.at(d2, '09:01'); perform private.ensure_prices(); perform private.settle_tick(); perform private.steady_tick();
  r := r || pg_temp.res((select not active and paused_reason = 'payment_failed' from public.plans where teen_id = ta and kind = 'steady'), '…failing twice pauses the plan');
  r := r || pg_temp.agree(ta, 'after failed steady payments');
  r := r || pg_temp.res((select count(*) from public.notifications where user_id = ta and kind in ('steady', 'deposit')) = 0 and (select count(*) from public.notifications where user_id = pa and kind = 'steady') >= 2, 'the parent hears about both; the teen gets no alarm');

  -- ------------------------------------------------------------------ withdrawals, bank change, freeze
  perform pg_temp.as_user(cpa);
  perform public.request_withdrawal(ta, 200, 'wd-00000-2', 'school'); perform public.request_withdrawal(ta, 200, 'wd-00000-2', 'school');
  r := r || pg_temp.agree(ta, 'withdrawal started');
  r := r || pg_temp.res((select count(*) from public.withdrawals where teen_id = ta) = 1, 'a double tap withdraws once');
  perform public.freeze_money_out('not_me');
  perform pg_temp.as_admin(); update public.withdrawals set requested_at = now() - interval '2 minutes' where teen_id = ta; perform private.payments_tick();
  r := r || pg_temp.res((select status from public.withdrawals where teen_id = ta) = 'requested', 'frozen: a withdrawal on its way stops');
  perform pg_temp.as_user(cpa);
  r := r || pg_temp.res(pg_temp.says(format('select public.request_withdrawal(%L, 10, %L)', ta, 'wd-00000-3')) like '%[frozen]' and pg_temp.says('select public.save_nominated_account(''Ann Test'', ''033-000'', ''999'')') like '%[frozen]', 'frozen: no new withdrawal and no bank change');
  perform pg_temp.as_user(cold);
  r := r || pg_temp.res(pg_temp.says('select public.unfreeze_money_out()') like '%[totp_required]', 'unfreezing needs the authenticator');
  perform pg_temp.as_user(cpa); perform public.unfreeze_money_out();
  perform pg_temp.as_admin(); perform private.payments_tick(); perform private.payments_tick();
  r := r || pg_temp.res((select status from public.withdrawals where teen_id = ta) = 'paid', 'unfrozen: it is paid');
  perform pg_temp.as_user(cpa); perform public.request_withdrawal(ta, 50.13, 'wd-00000-4', 'school');
  perform pg_temp.as_admin(); update public.withdrawals set requested_at = now() - interval '2 minutes' where status = 'requested'; perform private.payments_tick(); perform private.payments_tick();
  r := r || pg_temp.agree(ta, 'a withdrawal paid and one returned');
  perform pg_temp.as_user(cold);
  r := r || pg_temp.res(pg_temp.says('select public.save_nominated_account(''Ann Test'', ''033-000'', ''999'')') like '%[%_required]', 'changing the bank account needs the authenticator');
  perform pg_temp.as_user(cpa); perform public.save_nominated_account('Ann Test', '033-000', '999');
  r := r || pg_temp.res(pg_temp.says(format('select public.request_withdrawal(%L, 10, %L)', ta, 'wd-00000-5')) like '%[bank_hold]', 'after a bank change, withdrawals wait 24 hours');
  perform pg_temp.as_admin(); update public.nominated_accounts set withdraw_from = now() - interval '1 minute', created_at = now() - interval '2 days' where family_id = fa;
  update public.parents set created_at = now() - interval '30 days' where id = pa; insert into public.parent_pins (parent_id, family_id, device_id, pin_hash) values (pa, fa, 'device-0000-0000-0009', 'x');
  perform pg_temp.as_user(cpa); j := public.request_withdrawal(ta, 1500, 'wd-00000-6', 'school');
  perform pg_temp.as_admin(); update public.withdrawals set requested_at = now() - interval '2 minutes' where status = 'requested'; perform private.payments_tick();
  r := r || pg_temp.res(j ->> 'hold' = 'check' and (select status from public.withdrawals where id = (j ->> 'id')::uuid) = 'requested' and (select count(*) from private.flags where family_id = fa and kind = 'new_phone_new_bank_large') = 1, 'new phone, new bank account and a large withdrawal: it waits for a person');
  perform pg_temp.as_user(cta); r := r || pg_temp.res(pg_temp.refused('select 1 from private.flags') and (select count(*) from public.money_freezes) = 0, 'flags and freezes are never shown to the teen');
  perform pg_temp.as_user(own); perform public.owner_flag_review((select (f ->> 'id')::uuid from jsonb_array_elements(public.owner_money() -> 'flags') f where f ->> 'kind' = 'new_phone_new_bank_large'), false, 'test');
  r := r || pg_temp.res(public.owner_money() ->> 'frozen' like '%true%', '…and money out is frozen until the owner lifts it'); perform public.owner_freeze(fa, false);
  r := r || pg_temp.agree(ta, 'the owner stopped it: the money is back');
  perform pg_temp.as_user(cpa); r := r || pg_temp.res(pg_temp.refused('select public.owner_money()') and pg_temp.refused('select public.owner_fee_save(''now'', 1, 0, current_date + 60)'), 'a parent can''t use the owner''s tools');

  -- ------------------------------------------------------------------ month end: a statement that stays put
  perform pg_temp.as_admin(); d2 := (date_trunc('month', pg_temp.syd_today()) + interval '1 month')::date;
  perform pg_temp.at(d2, '07:30'); perform private.ensure_prices(); perform private.statement_tick();
  perform pg_temp.as_user(cpa); j := public.monthly_statement(ta, d2 - 1);
  r := r || pg_temp.res((j ->> 'final')::boolean and (j ->> 'version')::int = 1 and j ->> 'number' like 'ST-%-1', 'last month''s statement is final and numbered');
  perform pg_temp.as_admin(); update public.nominated_accounts set updated_at = now() where family_id = fa; perform private.statement_tick();
  select count(*) into n from public.statements where teen_id = ta and month = date_trunc('month', d2 - 1)::date;
  r := r || pg_temp.res(n = 1, 'checking again changes nothing');
  insert into public.deposits (family_id, teen_id, method, source, amount, status, reference, cleared_at, requested_at, idempotency_key) values (fa, ta, 'bank_transfer', 'parent', 10, 'cleared', 'TEST', ((d2 - 1) + time '12:00') at time zone 'Australia/Sydney', ((d2 - 1) + time '12:00') at time zone 'Australia/Sydney', 'late-record-1');
  update public.wallets set free_cash = free_cash + 10 where teen_id = ta; perform private.statement_tick();
  select count(*), max(version) into n, m from public.statements where teen_id = ta and month = date_trunc('month', d2 - 1)::date;
  r := r || pg_temp.res(n = 2 and m = 2, 'a correction makes version 2 and keeps version 1');
  perform pg_temp.as_user(svc); r := r || pg_temp.res(pg_temp.refused('update public.statements set data = ''{}''') and pg_temp.refused('delete from public.statements'), 'nobody can change or remove a statement');
  perform pg_temp.as_user(cta); r := r || pg_temp.res((select count(*) from public.statements) = 0, 'statements are for the parent');
  perform pg_temp.as_user(cpb); r := r || pg_temp.res((select count(*) from public.statements where family_id = fa) = 0 and (select count(*) from public.distribution_payments) = 0 and (select count(*) from public.payto_agreements) = 0 and (select count(*) from public.closures) = 0 and (select count(*) from public.notifications where family_id = fa) = 0, 'another family sees none of these records');

  -- ------------------------------------------------------------------ nightly check, paging, export
  perform pg_temp.as_admin(); update public.wallets set free_cash = free_cash + 0.01 where teen_id = tb; perform private.reconcile();
  select detail ->> 'difference' into s from private.recon_issues where teen_id = tb and kind = 'cash' and fixed_at is null;
  r := r || pg_temp.res(s::numeric = 0.01, 'one cent out of place is found');
  update public.wallets set free_cash = free_cash - 0.01 where teen_id = tb; perform private.reconcile();
  r := r || pg_temp.res(not exists (select 1 from private.recon_issues where teen_id in (ta, tb) and fixed_at is null), 'put right: the difference is closed, and family A has none');
  perform pg_temp.as_user(cpa);
  j := public.orders_page(ta, null, null, null, 2); q := public.orders_page(ta, null, null, (j #>> '{rows,1,placed_at}')::timestamptz, 100, (j #>> '{rows,1,id}')::uuid);
  r := r || pg_temp.res((j ->> 'more')::boolean and jsonb_array_length(j -> 'rows') = 2 and jsonb_array_length(q -> 'rows') + 2 = (select count(*) from public.orders where teen_id = ta), 'orders come a page at a time, back to the first');
  j := public.money_page(ta); r := r || pg_temp.res((select count(distinct x1 ->> 'type') from jsonb_array_elements(j -> 'rows') x1) >= 4, 'money in and out lists deposits, withdrawals, sales and distributions');
  j := public.export_records(); r := r || pg_temp.res(jsonb_array_length(j -> 'orders') > 5 and jsonb_array_length(j -> 'sales') >= 3 and jsonb_array_length(j -> 'cash') > 10 and (select sum((c ->> 'amount')::numeric) from jsonb_array_elements(j -> 'cash') c where c ->> 'teen' = 'Mia') = (select free_cash + steady_cash from public.wallets where teen_id = ta), 'the download has every record, and its cash adds up to the balance');
  perform pg_temp.as_user(cold); r := r || pg_temp.res(pg_temp.refused('select public.export_records()'), 'the download needs the PIN');
  perform pg_temp.as_user(cta); r := r || pg_temp.res(pg_temp.refused('select public.export_records()') and pg_temp.refused('select public.money_page()') and (public.orders_page() is not null), 'a teen can page their own orders and nothing else');

  -- ------------------------------------------------------------------ providers
  perform pg_temp.as_admin();
  r := r || pg_temp.res(pg_temp.refused('update private.providers set live = true, provider = ''real'' where kind = ''broker''') and pg_temp.refused('update private.providers set live = true, keys_ready = true where kind = ''broker'''), 'a real provider won''t start without its keys, and the stand-in can''t be called live');
  r := r || pg_temp.res(private.provider_event('prices', 'evt-x1', 'payment.cleared', (select id from public.deposits limit 1), '{}') = 'unknown type' and private.provider_event('payments', 'evt-x2', 'order.filled', (select id from public.orders limit 1), '{}') = 'unknown type', 'each provider can only speak about its own work');
  perform pg_temp.as_user(svc); r := r || pg_temp.res(pg_temp.says('select public.svc_provider_event(''broker'', ''evt-1'', ''order.filled'', null, ''{}'')') like 'No provider is switched on%', 'outside events are refused while the stand-in is on');
  perform pg_temp.as_admin(); update private.providers set live = true, keys_ready = true, provider = 'testbroker' where kind = 'broker';
  d2 := pg_temp.business_day(d2); perform pg_temp.at(d2, '11:00'); perform private.ensure_prices(); perform private.settle_tick(); perform pg_temp.as_user(cpa); select free_cash into y from public.wallets where teen_id = ta;
  j := public.invest_now(ta, '[{"etf_code":"EX07","amount":100}]', 'buy-0000-9'); o := (j ->> 'order_id')::uuid;
  r := r || pg_temp.res(j ->> 'status' = 'waiting' and pg_temp.says('select 1') = 'ran', 'a real broker answers later: the order waits');
  perform pg_temp.as_user(svc);
  perform public.svc_provider_event('broker', 'evt-10', 'order.accepted', o, '{"ref":"BRK-1"}');
  perform public.svc_provider_event('broker', 'evt-11', 'order.part_filled', o, '{"lines":[{"etf_code":"EX07","units":1,"price":40}]}');
  s := public.svc_provider_event('broker', 'evt-11', 'order.part_filled', o, '{"lines":[{"etf_code":"EX07","units":1,"price":40}]}');
  x := public.svc_provider_event('broker', 'evt-12', 'order.filled', o, '{"lines":[{"etf_code":"EX07","units":1.4,"price":41}]}');
  perform pg_temp.as_admin();
  r := r || pg_temp.res(s = 'repeat' and x = 'applied' and (select status = 'filled' and amount = 97.40 and refunded = 2.60 and broker_ref = 'BRK-1' from public.orders where id = o), 'signed events in order, a repeat ignored, the unspent $2.60 returned');
  r := r || pg_temp.agree(ta, 'a real broker''s fills');
  update private.providers set live = false, provider = 'stub' where kind = 'broker';

  -- ------------------------------------------------------------------ fees, a bounced payout, corrections, the owner's stop
  insert into public.fee_schedule (kind, flat, percent, starts_on) values ('now', 0, 2, private.syd_today()) on conflict (kind, starts_on) do update set percent = 2;
  perform private.follow_fees();
  perform pg_temp.as_user(cpa); select free_cash into y from public.wallets where teen_id = ta;
  j := public.invest_now(ta, '[{"etf_code":"EX07","amount":70.23}]', 'fee-0000-1'); o := (j ->> 'order_id')::uuid;
  perform pg_temp.as_admin(); perform private.fill_waiting_orders();
  r := r || pg_temp.res((select status = 'filled' and refunded > 0 and fee = round(amount * 0.02, 2) from public.orders where id = o) and (select free_cash from public.wallets where teen_id = ta) = y - (select amount + fee from public.orders where id = o)
         and (select percent from public.fee_settings where key = 'order') = 2, 'half filled with a fee: only that half''s fee is kept, and older apps see the same fee');
  r := r || pg_temp.agree(ta, 'part fill with a fee');
  delete from public.fee_schedule where percent = 2; update public.fee_settings set percent = 0 where key = 'order';
  select id into a from public.withdrawals where teen_id = ta and status = 'paid' order by requested_at desc limit 1; select free_cash into y from public.wallets where teen_id = ta;
  perform private.provider_event('payments', 'evt-bounce', 'payout.failed', a, '{}'); perform private.provider_event('payments', 'evt-bounce-2', 'payout.failed', a, '{}');
  r := r || pg_temp.res((select free_cash from public.wallets where teen_id = ta) = y + (select amount from public.withdrawals where id = a), 'a paid withdrawal the bank sends back returns to the cash account, once');
  r := r || pg_temp.agree(ta, 'bounced withdrawal');
  j := private.statement_data(ta, private.syd_today());
  r := r || pg_temp.res(private.statement_core(j) = private.statement_core(j || '{"nickname": "New name", "account_name": "Someone else"}') and private.statement_core(j) <> private.statement_core(j || '{"cash_closing": 1}'), 'a new name isn''t a corrected statement; a changed figure is');
  insert into private.flags (family_id, kind) values (fb, 'large_new_bank') returning id into a;
  perform pg_temp.as_user(own); perform public.owner_flag_review(a, false); perform pg_temp.as_admin();
  r := r || pg_temp.res(private.frozen(fb), 'the owner''s "Stop it" also freezes money out');

  -- ------------------------------------------------------------------ closing
  update public.wallets set steady_cash = 35, free_cash = free_cash - 35 where teen_id = ta and free_cash > 35;
  insert into public.deposits (family_id, teen_id, method, source, amount, status, reference) values (fa, t2, 'payto', 'parent', 40, 'requested', 'X') returning id into a;
  select free_cash + steady_cash into y from public.wallets where teen_id = ta;
  perform pg_temp.as_user(cpa);
  perform public.start_closing(t2); r := r || pg_temp.res((select status = 'failed' from public.deposits where id = a), 'closing stops a payment that hadn''t arrived'); perform public.stop_closing(t2);
  j := public.start_closing(ta);
  r := r || pg_temp.res((select steady_cash = 0 and free_cash = y from public.wallets where teen_id = ta), 'closing moves the plan''s savings back to the cash account');
  r := r || pg_temp.res(j ->> 'status' = 'open' and not (j ->> 'clear')::boolean and pg_temp.says(format('select public.confirm_closing(%L)', ta)) like '%[money_left]' and pg_temp.says(format('select public.request_deposit(%L, 10, %L, %L)', ta, 'payto', 'key-0000-9')) like '%[closing]', 'closing with money left: refused, with what is left; nothing new can be added');
  perform pg_temp.as_user(svc); r := r || pg_temp.res(pg_temp.says(format('select public.svc_delete_family(%L)', fa)) like '%[money_left]', '"delete everything" is refused while money remains');
  perform pg_temp.as_user(cpa);
  for s in select etf_code from public.holdings where teen_id = ta loop perform public.sell_units(ta, s, null, true, 'close-sell-' || s); end loop;
  perform pg_temp.as_admin(); perform pg_temp.at(pg_temp.business_day(d2 + 10), '11:00'); perform private.ensure_prices(); perform private.settle_tick(); perform private.fill_waiting_orders();
  perform pg_temp.at(pg_temp.business_day(d2 + 25), '11:00'); perform private.ensure_prices(); perform private.settle_tick();
  update public.nominated_accounts set changed_at = null, created_at = now() - interval '30 days' where family_id = fa;
  select * into w from public.wallets where teen_id = ta;
  perform pg_temp.as_user(cpa); perform public.request_withdrawal(ta, w.free_cash, 'wd-00000-9', 'school');
  perform pg_temp.as_admin(); update public.withdrawals set requested_at = now() - interval '2 minutes' where status = 'requested'; perform private.payments_tick(); perform private.payments_tick();
  r := r || pg_temp.agree(ta, 'everything sold and withdrawn');
  perform pg_temp.as_user(cpa); j := public.confirm_closing(ta);
  r := r || pg_temp.res(j ->> 'status' = 'cooling' and (j ->> 'closes_at')::timestamptz > now() + interval '6 days', 'clear: a seven-day pause starts');
  j := public.stop_closing(ta); r := r || pg_temp.res(j ->> 'status' = 'none', 'it can be undone');
  perform public.start_closing(ta); perform public.confirm_closing(ta);
  perform pg_temp.as_admin(); update public.closures set closes_at = now() - interval '1 minute' where teen_id = ta; select count(*) into n from private.kept_records; perform private.closing_tick();
  r := r || pg_temp.res(not exists (select 1 from public.teens where id = ta) and not exists (select 1 from auth.users where id = ta) and exists (select 1 from public.teens where id = t2) and exists (select 1 from public.families where id = fa), 'one teen is removed; the rest of the family stays');
  select data into j from private.kept_records order by keep_until desc limit 1;
  r := r || pg_temp.res((select count(*) from private.kept_records) = n + 1 and jsonb_array_length(j -> 'orders') > 5 and j::text not like '%Mia%' and j::text not like '%s15b_a1%' and j::text not like '%school trip%', 'money records are kept until ' || (select max(keep_until) from private.kept_records) || ', without nickname, username or notes');
  perform pg_temp.as_user(svc); r := r || pg_temp.res(pg_temp.refused('select 1 from private.kept_records'), 'kept records can''t be read by the app');
  perform pg_temp.as_admin();
  select array_agg(i::text) into gone from (select fa i union select id from public.parents where family_id = fa union select id from public.teens where family_id = fa union select id from public.deposits where family_id = fa
     union select id from public.withdrawals where family_id = fa union select id from public.orders where family_id = fa union select id from public.payto_agreements where family_id = fa) z;
  perform private.provider_call('identity', 'identity.check', 'identity:s15b-gone', pa); insert into private.provider_events (kind, event_id, type, subject_id) values ('identity', 's15b-gone', 'identity.verified', pa);
  insert into auth.audit_log_entries (id, payload, created_at, ip_address) values (gen_random_uuid(), json_build_object('actor_id', pa, 'action', 'login'), now(), '203.0.113.9');
  r := r || pg_temp.res(pg_temp.names_left(gone) like '%provider_calls%' and pg_temp.names_left(gone) like '%audit_log_entries%', 'before deleting, provider records and the sign-in log name the family (so the next check means something)');
  perform pg_temp.as_user(svc); perform public.svc_delete_family(fa); perform pg_temp.as_admin();
  r := r || pg_temp.res(pg_temp.names_left(gone) = 'none', 'after deleting, no table holds the family''s, a person''s or a payment''s id, except money records kept by law · ' || pg_temp.names_left(gone));
  r := r || pg_temp.res(not exists (select 1 from public.families where id = fa) and not exists (select 1 from public.notifications where family_id = fa) and not exists (select 1 from private.email_outbox where family_id = fa), 'a family with nothing left can be deleted, alerts and queued emails too');
  perform pg_temp.as_user(anon);
  r := r || pg_temp.res(pg_temp.refused('select 1 from public.notifications') and pg_temp.refused('select 1 from public.statements') and pg_temp.refused('select public.fees_now()') and pg_temp.refused('select public.money_safety()'), 'signed out: nothing');
  return query select unnest(r);
exception when others then
  get stacked diagnostics x = pg_exception_context;
  return query select unnest(r); return next 'FAIL | stopped: ' || sqlerrm || ' ' || left(x, 500);
end $$;
select * from pg_temp.run_stage15b();
