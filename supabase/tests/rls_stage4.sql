-- Stage 4 tests: market clock, prices, wallet, Invest now, waiting orders, cancel, steady plan,
-- milestones, holdings, RLS and audit.
--
-- Run: paste into the Supabase SQL editor (or the MCP execute_sql tool). Builds two test
-- families, moves the clock with `app.now`, checks every rule, then rolls everything back.
-- Every row should start with PASS. Times are Sydney (AEDT, +11) on past trading days so
-- the stored prices are used.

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

create or replace function pg_temp.at(p text)
returns void language sql as $$ select set_config('app.now', p, true) $$;

-- Tops up a wallet the way the server does (private.server_add_money), then carries on as the same user.
-- add_practice_money is locked at go-live, so the tests no longer use it to put money in.
create or replace function pg_temp.add_money(p_teen uuid, p_amount numeric, p_key text default null)
returns jsonb language plpgsql as $$
declare v_role text := current_user; j jsonb;
begin
  execute 'reset role';
  j := private.server_add_money(p_teen, p_amount, p_key);
  execute format('set local role %I', v_role);
  return j;
end $$;

create or replace function pg_temp.res(ok boolean, name text)
returns text language sql as $$ select (case when ok then 'PASS' else 'FAIL' end) || ' | ' || name $$;

create or replace function pg_temp.run_stage4_tests()
returns table (result text)
language plpgsql as $$
declare
  r text[] := '{}';
  pa uuid := gen_random_uuid(); pb uuid := gen_random_uuid();
  ta uuid := gen_random_uuid();
  fa uuid; fb uuid;
  c_pa jsonb; c_pb jsonb; c_ta jsonb;
  n bigint; s text; j jsonb; j2 jsonb; x numeric; y numeric; px numeric; oid uuid; oid2 uuid; ok boolean;
begin
  begin
    perform pg_temp.as_admin();
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values
      (pa, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 's4-a-' || pa || '@example.com', '',
       '{"provider":"email","test_account":true}', '{"family_name":"S4 Family A","display_name":"Sam","consent":"true"}', now(), now()),
      (pb, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 's4-b-' || pb || '@example.com', '',
       '{"provider":"email","test_account":true}', '{"family_name":"S4 Family B","display_name":"Bea","consent":"true"}', now(), now());
    select (raw_app_meta_data ->> 'family_id')::uuid into fa from auth.users where id = pa;
    select (raw_app_meta_data ->> 'family_id')::uuid into fb from auth.users where id = pb;
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values (ta, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ta || '@teens.invalid', '',
            jsonb_build_object('role', 'teen', 'family_id', fa), '{}', now(), now());
    insert into public.teens (id, family_id, nickname, age_band, avatar, username, consent_at)
    values (ta, fa, 'Mia', 14, 'koala', 's4test_a1', now());
    -- Family A's account is open (identity verified, Mia's details and TFN choice saved), so steady-plan
    -- deposits clear after go-live too (deposits_only = 1). Family B stays unopened.
    insert into public.identity_checks (parent_id, family_id, status, method, submitted_at, decided_at)
    values (pa, fa, 'verified', 'stub_auto', now(), now());
    insert into public.teen_legal (teen_id, family_id, legal_first_name, legal_last_name, date_of_birth, relationship, tfn_choice, tfn_choice_at)
    values (ta, fa, 'Mia', 'Test', (current_date - interval '14 years')::date, 'parent', 'not_provided', now());
    -- Steady payments are collected from a bank account.
    insert into public.nominated_accounts (family_id, account_name, bsb, account_last3) values (fa, 'Ann Test', '062000', '123');

    c_pa := jsonb_build_object('sub', pa, 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role', 'parent', 'family_id', fa));
    c_pb := jsonb_build_object('sub', pb, 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role', 'parent', 'family_id', fb));
    c_ta := jsonb_build_object('sub', ta, 'role', 'authenticated', 'aal', 'aal1', 'app_metadata', jsonb_build_object('role', 'teen', 'family_id', fa));

    select count(*) into n from public.wallets w join public.plans p on p.teen_id = w.teen_id where w.teen_id = ta;
    r := r || pg_temp.res(n = 2, 'a new teen gets a wallet, a milestone plan and a steady plan');

    -- ---------------------------------------------------------- reference data
    perform pg_temp.as_user(c_ta);
    select count(*) into n from public.etfs;
    r := r || pg_temp.res(n = 31, '31 ETFs (' || n || ')');
    select count(distinct category) into n from public.etfs;
    r := r || pg_temp.res(n = 10, '10 categories');
    select count(distinct date) into n from public.prices where date >= (current_date - interval '3 years')::date + 7;
    r := r || pg_temp.res(n >= 770, '3 years of daily trading-day prices (' || n || ' days)');
    select count(*) into n from public.prices where extract(isodow from date) > 5;
    r := r || pg_temp.res(n = 0, 'no weekend prices');
    select count(*) into n from (select date from public.prices group by date having count(*) <> 31) d;
    r := r || pg_temp.res(n = 0, 'every trading day has a price for all 31 ETFs');
    select value into x from public.app_settings where key = 'min_per_etf';
    r := r || pg_temp.res(x = 50 and not exists (select 1 from public.app_settings where key = 'practice_wallet_max'),
                          'settings: min_per_etf 50, no practice wallet limit');
    perform pg_temp.as_admin();
    select private.v6_gauss(private.v6_hash('cat|au|2026-11-30')) into x;
    r := r || pg_temp.res(abs(x - 0.2562866801507487) < 1e-12, 'price generator matches v6 JavaScript bit for bit');
    select price into x from public.prices where etf_code = 'EX07' and date = '2026-11-24';
    select price into y from public.prices where etf_code = 'EX07' and date = '2026-11-23';
    select round(y * (1 + private.daily_return('EX07', 'gl', m.mu, m.sd, '2026-11-24'))::numeric, 4) into px from private.etf_model m where etf_code = 'EX07';
    r := r || pg_temp.res(x = px, 'each day''s price = previous price × (1 + v6 return stepped daily)');

    -- ---------------------------------------------------------- clock
    r := r || pg_temp.res(public.market_is_open('2026-11-24 11:00+11'), 'Tue 11:00 Sydney: open');
    r := r || pg_temp.res(not public.market_is_open('2026-11-24 09:59+11') and not public.market_is_open('2026-11-24 16:00+11'), '09:59 and 16:00: closed');
    r := r || pg_temp.res(not public.market_is_open('2026-11-21 12:00+11'), 'Saturday noon: closed');
    r := r || pg_temp.res(public.next_market_open('2026-11-25 19:00+11') = '2026-11-26 10:00+11', 'Wed evening → opens Thu 10:00');
    r := r || pg_temp.res(public.next_market_open('2026-11-27 16:30+11') = '2026-11-30 10:00+11', 'Fri 16:30 → opens Mon 10:00');
    r := r || pg_temp.res(public.next_market_open('2026-11-21 09:00+11') = '2026-11-23 10:00+11', 'Saturday → opens Mon 10:00');
    r := r || pg_temp.res(public.next_market_open('2026-11-24 08:00+11') = '2026-11-24 10:00+11', 'Tue 08:00 → opens today 10:00');
    r := r || pg_temp.res(public.next_market_open('2026-04-02 17:00+11') = '2026-04-07 10:00+10', 'daylight saving ends over Easter: Tue open is 10:00 AEST (+10)');
    r := r || pg_temp.res(public.next_market_open('2026-10-02 17:00+10') = '2026-10-05 10:00+11', 'daylight saving starts: Mon open is 10:00 AEDT (+11)');
    perform pg_temp.at('2026-11-25 19:00+11');
    r := r || pg_temp.res(public.app_now() = '2026-11-25 19:00+11' and (public.market_status() ->> 'open')::boolean = false, 'app_now() follows the test clock');

    -- ---------------------------------------------------------- teens and other families can't move money
    perform pg_temp.as_user(c_ta);
    begin
      perform public.add_practice_money(ta, 100);
      r := r || text 'FAIL | teen cannot add practice money';
    exception when insufficient_privilege or raise_exception then r := r || text 'PASS | teen cannot add practice money'; end;
    begin
      perform private.server_add_money(ta, 100);
      r := r || text 'FAIL | nobody signed in can call the server top-up';
    exception when insufficient_privilege then r := r || text 'PASS | nobody signed in can call the server top-up'; end;
    begin
      perform public.invest_now(ta, '[{"etf_code":"EX07","amount":60}]', 'teen-try-0001');
      r := r || text 'FAIL | teen cannot invest';
    exception when insufficient_privilege then r := r || text 'PASS | teen cannot invest'; end;
    begin
      perform public.save_milestone_plan(ta, 100, '{"EX07":100}', 'x');
      r := r || text 'FAIL | teen cannot change the milestone plan';
    exception when insufficient_privilege then r := r || text 'PASS | teen cannot change the milestone plan'; end;
    begin
      perform public.save_steady_plan(ta, 25, 'weekly', '{"EX07":100}', 100);
      r := r || text 'FAIL | teen cannot change the steady plan';
    exception when insufficient_privilege then r := r || text 'PASS | teen cannot change the steady plan'; end;
    begin
      perform public.approve_milestone(ta);
      r := r || text 'FAIL | teen cannot approve a milestone';
    exception when insufficient_privilege then r := r || text 'PASS | teen cannot approve a milestone'; end;
    begin
      update public.wallets set free_cash = 999 where teen_id = ta;
      r := r || text 'FAIL | teen cannot write the wallet';
    exception when insufficient_privilege then r := r || text 'PASS | teen cannot write the wallet'; end;
    begin
      insert into public.prices (etf_code, date, price) values ('EX07', '2026-11-30', 1);
      r := r || text 'FAIL | nobody writes prices from the app';
    exception when insufficient_privilege then r := r || text 'PASS | nobody writes prices from the app'; end;
    begin
      perform private.market_tick();
      r := r || text 'FAIL | teen cannot run the market job';
    exception when insufficient_privilege then r := r || text 'PASS | teen cannot run the market job'; end;

    perform pg_temp.as_user(c_pa);
    begin
      insert into public.orders (teen_id, family_id, kind, amount, placed_at, idempotency_key) values (ta, fa, 'now', 60, now(), 'direct-insert-1');
      r := r || text 'FAIL | parent cannot write orders directly (only through functions)';
    exception when insufficient_privilege then r := r || text 'PASS | parent cannot write orders directly (only through functions)'; end;

    perform pg_temp.as_user(c_pb);
    begin
      perform public.add_practice_money(ta, 100);
      r := r || text 'FAIL | family B cannot add money to family A''s teen';
    exception when insufficient_privilege or raise_exception then r := r || text 'PASS | family B cannot add money to family A''s teen'; end;

    -- ---------------------------------------------------------- practice money
    perform pg_temp.as_user(c_pa);
    j := pg_temp.add_money(ta, 1000, 'add-key-0001');
    j2 := pg_temp.add_money(ta, 1000, 'add-key-0001');
    select free_cash into x from public.wallets where teen_id = ta;
    r := r || pg_temp.res(x = 1000, 'add money (server path): double tap adds once ($' || x || ')');
    -- (No wallet limit since Stage 11: see rls_stage11.sql.)

    -- ---------------------------------------------------------- invest now, market open
    perform pg_temp.at('2026-11-24 11:00+11');
    j := public.invest_now(ta, '[{"etf_code":"EX07","amount":60},{"etf_code":"EX21","amount":"75.50"}]', 'now-open-0001');
    select price into px from public.prices where etf_code = 'EX07' and date = '2026-11-24';
    r := r || pg_temp.res(j ->> 'status' = 'filled', 'open market: Invest now fills straight away');
    r := r || pg_temp.res((j -> 'lines' -> 0 ->> 'price')::numeric = px and (j -> 'lines' -> 0 ->> 'units')::numeric = round(60 / px, 6),
                          'filled at that day''s price; units = amount ÷ price to 6 decimals');
    select free_cash into x from public.wallets where teen_id = ta;
    r := r || pg_temp.res(x = 864.50, 'free cash down by the order ($' || x || ')');
    j2 := public.invest_now(ta, '[{"etf_code":"EX07","amount":60},{"etf_code":"EX21","amount":"75.50"}]', 'now-open-0001');
    select count(*) into n from public.orders where idempotency_key = 'now:now-open-0001';
    select free_cash into x from public.wallets where teen_id = ta;
    r := r || pg_temp.res(n = 1 and x = 864.50 and (j2 ->> 'repeat')::boolean, 'double tap: one order, charged once');
    begin
      perform public.invest_now(ta, '[{"etf_code":"EX07","amount":49.99}]', 'now-small-0001');
      r := r || text 'FAIL | under $50 per ETF is refused';
    exception when raise_exception then
      r := r || pg_temp.res(sqlerrm like 'Each ETF in an order must be at least $50%', 'under $50 per ETF is refused: "' || sqlerrm || '"');
    end;
    begin
      perform public.invest_now(ta, '[{"etf_code":"EX07","amount":900}]', 'now-big-00001');
      r := r || text 'FAIL | more than free cash is refused';
    exception when raise_exception then
      r := r || pg_temp.res(sqlerrm = 'The wallet has $864.50 free. Add $35.50 to the wallet first.', 'more than free cash is refused: "' || sqlerrm || '"');
    end;
    select count(*) into n from public.orders where teen_id = ta;
    r := r || pg_temp.res(n = 1, 'refused orders leave nothing behind');

    -- ---------------------------------------------------------- weekday evening: waits, cancel returns money
    perform pg_temp.at('2026-11-25 19:00+11');
    j := public.invest_now(ta, '[{"etf_code":"EX08","amount":100}]', 'now-eve-00001');
    r := r || pg_temp.res(j ->> 'status' = 'waiting' and (j ->> 'next_open')::timestamptz = '2026-11-26 10:00+11',
                          'weekday evening: waits, opens Thu 10:00 (' || (j ->> 'next_open') || ')');
    select free_cash into x from public.wallets where teen_id = ta;
    r := r || pg_temp.res(x = 764.50, 'waiting order reserves the money');
    oid := (j ->> 'order_id')::uuid;
    j := public.cancel_order(oid);
    select free_cash into x from public.wallets where teen_id = ta;
    r := r || pg_temp.res(j ->> 'status' = 'cancelled' and x = 864.50, 'cancel: money back in the wallet');
    j := public.cancel_order(oid);
    select free_cash into x from public.wallets where teen_id = ta;
    r := r || pg_temp.res((j ->> 'repeat')::boolean and x = 864.50, 'cancel twice: money returned once');

    -- ---------------------------------------------------------- weekend: waits, fills at the next open
    perform pg_temp.at('2026-11-21 09:00+11');
    j := public.invest_now(ta, '[{"etf_code":"EX13","amount":"50"}]', 'now-wknd-0001');
    oid := (j ->> 'order_id')::uuid;
    r := r || pg_temp.res(j ->> 'status' = 'waiting' and (j ->> 'next_open')::timestamptz = '2026-11-23 10:00+11', 'weekend: waits until Mon 10:00');
    perform pg_temp.as_admin();
    perform pg_temp.at('2026-11-23 09:59+11');
    perform private.market_tick();
    select status into s from public.orders where id = oid;
    r := r || pg_temp.res(s = 'waiting', 'Mon 09:59: still waiting');
    perform pg_temp.at('2026-11-23 10:00+11');
    perform private.market_tick();
    select o.status, l.price into s, x from public.orders o join public.order_lines l on l.order_id = o.id where o.id = oid;
    select price into px from public.prices where etf_code = 'EX13' and date = '2026-11-23';
    r := r || pg_temp.res(s = 'filled' and x = px, 'Mon 10:00: the job fills it at Monday''s price');
    perform pg_temp.as_user(c_pa);
    begin
      perform public.cancel_order(oid);
      r := r || text 'FAIL | a filled order can''t be cancelled';
    exception when raise_exception then r := r || text 'PASS | a filled order can''t be cancelled'; end;

    -- ---------------------------------------------------------- steady plan
    perform pg_temp.at('2026-11-09 08:00+11');
    begin
      perform public.save_steady_plan(ta, 50, 'weekly', '{"EX07":50,"EX21":40}', 100);
      r := r || text 'FAIL | split must total 100%';
    exception when raise_exception then r := r || pg_temp.res(sqlerrm like '%90%%100%', 'split must total 100%: "' || sqlerrm || '"'); end;
    begin
      perform public.save_steady_plan(ta, 50, 'weekly', '{"EX07":100}', 99);
      r := r || text 'FAIL | auto-invest at least $100';
    exception when raise_exception then r := r || text 'PASS | auto-invest amount must be at least $100'; end;
    begin
      perform public.save_steady_plan(ta, 50, 'weekly', '{"EX07":34,"EX21":33,"EX25":33}', 100);
      r := r || text 'FAIL | each ETF''s share of the auto amount ≥ $50';
    exception when raise_exception then
      r := r || pg_temp.res(sqlerrm like 'Each ETF in an order must be at least $50%', 'each ETF''s share of the auto amount must be ≥ $50 (v6 warning)');
    end;
    j := public.save_steady_plan(ta, 50, 'weekly', '{"EX07":50,"EX21":50}', 100);
    r := r || pg_temp.res((j ->> 'next_due')::date = '2026-11-09' and (j ->> 'active')::boolean, 'steady plan saved; first deposit today at 09:00');
    perform pg_temp.as_admin();
    perform pg_temp.at('2026-11-09 08:59+11'); perform private.market_tick();
    select steady_cash into x from public.wallets where teen_id = ta;
    r := r || pg_temp.res(x = 0, '08:59: no deposit yet');
    perform pg_temp.at('2026-11-09 09:00+11'); perform private.market_tick(); perform private.market_tick();
    select steady_cash into x from public.wallets where teen_id = ta;
    select to_jsonb(next_due) into j2 from public.plans where teen_id = ta and kind = 'steady';
    r := r || pg_temp.res(x = 50 and (j2 #>> '{}')::date = '2026-11-16', '09:00 on the due day: $50 deposited once, next due in a week');
    select count(*) into n from public.orders where teen_id = ta and kind = 'steady';
    r := r || pg_temp.res(n = 0, 'below the auto amount: no order yet');
    perform pg_temp.at('2026-11-16 09:00+11'); perform private.market_tick();
    select steady_cash into x from public.wallets where teen_id = ta;
    select id, status, amount into oid, s, y from public.orders where teen_id = ta and kind = 'steady';
    r := r || pg_temp.res(x = 0 and s = 'waiting' and y = 100, 'steady cash reaches $100: auto-invests $100, waits for 10:00');
    select string_agg(etf_code || '=' || amount, ',' order by etf_code) into s from public.order_lines where order_id = oid;
    r := r || pg_temp.res(s = 'EX07=50.00,EX21=50.00', 'auto-invest uses the split (' || s || ')');
    perform pg_temp.at('2026-11-16 10:00+11'); perform private.market_tick();
    select status into s from public.orders where id = oid;
    r := r || pg_temp.res(s = 'filled', 'steady order fills at the open');

    -- ---------------------------------------------------------- milestones: $100
    perform pg_temp.at('2026-11-24 12:00+11');
    insert into public.credit_ledger (teen_id, change, reason, source_type) values (ta, 90, 'Test credits', 'adjustment');
    select count(*) into n from public.milestones where teen_id = ta;
    r := r || pg_temp.res(n = 0, '90 of 100 credits: not reached');
    insert into public.credit_ledger (teen_id, change, reason, source_type) values (ta, 15, 'Test credits', 'adjustment');
    select level::text || '/' || amount || '/' || credits_total into s from public.milestones where teen_id = ta and approved_at is null;
    r := r || pg_temp.res(s = '1/100.00/100', '105 credits: Level 1 reached (level/amount/total ' || coalesce(s, 'none') || ')');
    perform pg_temp.as_user(c_pa);
    begin
      perform public.approve_milestone(ta, 1);
      r := r || text 'FAIL | needs a milestone plan first';
    exception when raise_exception then r := r || pg_temp.res(sqlerrm = 'Set up the milestone plan first.', 'approve without a split: "Set up the milestone plan first."'); end;
    begin
      perform public.save_milestone_plan(ta, 99, '{"EX07":100}', 'Pizza');
      r := r || text 'FAIL | milestone at least $100';
    exception when raise_exception then r := r || text 'PASS | milestone amount must be at least $100'; end;
    j := public.save_milestone_plan(ta, 100, '{"EX07":50,"EX21":50}', 'Pizza night');
    -- make the wallet short: invest most of it first
    perform public.invest_now(ta, '[{"etf_code":"EX01","amount":800}]', 'now-drain-0001');
    begin
      perform public.approve_milestone(ta, 1);
      r := r || text 'FAIL | short wallet is refused';
    exception when raise_exception then
      get stacked diagnostics s = pg_exception_hint;
      r := r || pg_temp.res(sqlerrm = 'The wallet has $14.50 free. Add $85.50 to the wallet first.' and s = 'add_money',
                            'short wallet: "' || sqlerrm || '" (offers Add practice money)');
    end;
    perform pg_temp.add_money(ta, 100);
    select unlocked_level into n from public.teens where id = ta;
    j := public.approve_milestone(ta, 1);
    r := r || pg_temp.res(j -> 'order' ->> 'kind' = 'milestone' and j -> 'order' ->> 'status' = 'filled', 'approve: $100 milestone order placed (market open → filled)');
    select free_cash into x from public.wallets where teen_id = ta;
    r := r || pg_temp.res(x = 14.50, 'approve: $100 moved out of free cash');
    select coalesce(sum(change), 0) into y from public.credit_ledger where teen_id = ta;
    r := r || pg_temp.res(y = 5, 'approve: 100 credits taken, as in v6 (balance ' || y || ')');
    select unlocked_level - n into n from public.teens where id = ta;
    r := r || pg_temp.res(n = 1, 'approve: the next learning topic unlocks');
    select approved_at is not null and perk = 'Pizza night' into ok from public.milestones where teen_id = ta and level = 1;
    r := r || pg_temp.res(ok, 'milestone recorded with its perk');
    j2 := public.approve_milestone(ta, 1);
    select count(*) into n from public.orders where teen_id = ta and kind = 'milestone';
    r := r || pg_temp.res((j2 ->> 'repeat')::boolean and n = 1, 'double tap on approve: one milestone order');
    perform pg_temp.at('2026-11-25 19:00+11');
    perform pg_temp.add_money(ta, 100);
    perform public.save_milestone_plan(ta, 100, '{"EX07":100}', null);
    perform pg_temp.as_admin();
    insert into public.credit_ledger (teen_id, change, reason, source_type) select ta, 95, 'Test credits', 'adjustment';
    perform pg_temp.as_user(c_pa);
    j := public.approve_milestone(ta, 2);
    oid := (j -> 'order' ->> 'order_id')::uuid;
    r := r || pg_temp.res(j -> 'order' ->> 'status' = 'waiting', 'milestone approved after hours: waits for the open');
    begin
      perform public.cancel_order(oid);
      r := r || text 'FAIL | milestone orders can''t be cancelled';
    exception when raise_exception then
      r := r || pg_temp.res(sqlerrm = 'Milestone orders can''t be cancelled.', 'milestone orders can''t be cancelled');
    end;

    -- ---------------------------------------------------------- milestones: $2,500 (no upper limit)
    perform public.save_milestone_plan(ta, 2500, '{"EX07":60,"EX21":40}', 'Weekend away');
    select coalesce(sum(change), 0) into y from public.credit_ledger where teen_id = ta;
    perform pg_temp.as_admin();
    insert into public.credit_ledger (teen_id, change, reason, source_type) values (ta, 2400, 'Test credits', 'adjustment');
    select count(*) into n from public.milestones where teen_id = ta and approved_at is null;
    r := r || pg_temp.res(n = 0, '$2,500 milestone: ' || (y + 2400) || ' credits is not enough');
    insert into public.credit_ledger (teen_id, change, reason, source_type) values (ta, 100, 'Test credits', 'adjustment');
    select level::text || '/' || amount || '/' || credits_total into s from public.milestones where teen_id = ta and approved_at is null;
    r := r || pg_temp.res(s = '3/2500.00/2700', '$2,500: Level 3 reached at mileNext = 100+100+2500 (' || coalesce(s, 'none') || ')');
    perform pg_temp.as_user(c_pa);
    perform public.save_milestone_plan(ta, 3000, '{"EX07":60,"EX21":40}', 'Weekend away');
    select count(*) into n from public.milestones where teen_id = ta and approved_at is null;
    r := r || pg_temp.res(n = 0, 'raising the amount above the credits un-marks it');
    perform public.save_milestone_plan(ta, 2500, '{"EX07":60,"EX21":40}', 'Weekend away');
    select count(*) into n from public.milestones where teen_id = ta and approved_at is null;
    r := r || pg_temp.res(n = 1, 'lowering it again marks it reached');
    perform pg_temp.add_money(ta, 2500);
    perform pg_temp.at('2026-11-24 13:00+11');
    j := public.approve_milestone(ta, 3);
    select string_agg(etf_code || '=' || amount, ',' order by etf_code) into s from public.order_lines where order_id = (j -> 'order' ->> 'order_id')::uuid;
    r := r || pg_temp.res(s = 'EX07=1500.00,EX21=1000.00' and j -> 'order' ->> 'status' = 'filled', '$2,500 approved and invested using the split (' || s || ')');

    -- ---------------------------------------------------------- holdings add up
    perform pg_temp.at('2026-11-27 12:00+11');
    perform pg_temp.as_admin();
    perform private.fill_waiting_orders();
    perform pg_temp.as_user(c_pa);
    select count(*) into n from public.orders where teen_id = ta and status = 'waiting';
    r := r || pg_temp.res(n = 0, 'all waiting orders filled at the next open');
    select sum(h.invested), sum(h.value) into x, y from public.holdings h where h.teen_id = ta;
    select sum(o.amount) into px from public.orders o where o.teen_id = ta and o.status = 'filled';
    r := r || pg_temp.res(x = px, 'holdings: amount put in = sum of filled orders ($' || x || ')');
    select sum(round(t.u * lp.price, 2)) into px
      from (select l.etf_code, sum(l.units) u from public.order_lines l join public.orders o on o.id = l.order_id
             where o.teen_id = ta and o.status = 'filled' group by l.etf_code) t
      join public.prices lp on lp.etf_code = t.etf_code and lp.date = '2026-11-27';
    r := r || pg_temp.res(y = px, 'holdings: value = units × latest price ($' || y || ')');

    -- ---------------------------------------------------------- RLS: teen and other family
    perform pg_temp.as_user(c_ta);
    select count(*) into n from public.milestones;
    r := r || pg_temp.res(n = 3, 'teen reads their own milestones');
    select count(*) into n from public.plans;
    r := r || pg_temp.res(n = 2, 'teen reads both their plans (Stage 7: teens see their investments)');
    select (select count(*) from public.wallets), (select count(*) from public.order_lines) into n, x;
    r := r || pg_temp.res(n = 1 and x > 0, 'teen reads their wallet and order lines (Stage 7)');
    perform pg_temp.as_user(c_pb);
    select (select count(*) from public.wallets where teen_id = ta) + (select count(*) from public.orders where teen_id = ta)
         + (select count(*) from public.order_lines where teen_id = ta) + (select count(*) from public.milestones where teen_id = ta)
         + (select count(*) from public.plans where teen_id = ta) into n;
    r := r || pg_temp.res(n = 0, 'family B sees none of family A''s money');
    perform pg_temp.as_user(null);
    begin
      select count(*) into n from public.etfs;
      r := r || pg_temp.res(n = 0, 'signed-out visitors read nothing');
    exception when insufficient_privilege then r := r || text 'PASS | signed-out visitors read nothing'; end;

    -- ---------------------------------------------------------- audit
    perform pg_temp.as_admin();
    select string_agg(distinct action, ',' order by action) into s from public.audit_log
     where family_id = fa and action in ('practice_money_added', 'invest_now', 'order_cancelled', 'order_filled', 'steady_plan_saved',
                                         'steady_deposit', 'steady_auto_invest', 'milestone_plan_saved', 'milestone_reached', 'milestone_approved', 'topic_unlocked');
    r := r || pg_temp.res(s = 'invest_now,milestone_approved,milestone_plan_saved,milestone_reached,order_cancelled,order_filled,practice_money_added,steady_auto_invest,steady_deposit,steady_plan_saved,topic_unlocked',
                          'every money action is in audit_log (' || coalesce(s, 'none') || ')');
    select count(*) into n from public.orders o where o.teen_id = ta and o.status = 'filled'
       and not exists (select 1 from public.audit_log a where a.action = 'order_filled' and a.details ->> 'order_id' = o.id::text);
    r := r || pg_temp.res(n = 0, 'every fill has an audit entry');

    raise exception 'stage4_tests_rollback';
  exception when others then
    if sqlerrm <> 'stage4_tests_rollback' then
      r := r || ('ERROR | ' || sqlerrm);
    end if;
  end;
  perform pg_temp.as_admin();
  return query select unnest(r);
end $$;

select * from pg_temp.run_stage4_tests();
