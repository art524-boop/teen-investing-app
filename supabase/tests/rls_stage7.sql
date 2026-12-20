-- Stage 7 tests: teens see everything about their own investments (no "show real values" switch),
-- never a sibling's or another family's, and still can't change anything.
--
-- Run: paste into the Supabase SQL editor (or MCP execute_sql). Builds two families (A has two
-- teens, Mia and Leo), invests for Mia with a moved clock, checks every rule, then rolls back.
-- Every row should start with PASS.

create or replace function pg_temp.as_user(p_claims jsonb)
returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', coalesce(p_claims, '{}'::jsonb)::text, true);
  if p_claims is null then execute 'set local role anon'; else execute 'set local role authenticated'; end if;
end $$;
create or replace function pg_temp.as_admin()
returns void language plpgsql as $$ begin execute 'reset role'; perform set_config('request.jwt.claims', '', true); end $$;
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

create or replace function pg_temp.run_stage7_tests()
returns table (result text) language plpgsql as $$
declare
  r text[] := '{}';
  pa uuid := gen_random_uuid(); pb uuid := gen_random_uuid(); ta uuid := gen_random_uuid(); ta2 uuid := gen_random_uuid(); tb uuid := gen_random_uuid();
  fa uuid; fb uuid; c_pa jsonb; c_pb jsonb; c_ta jsonb; c_ta2 jsonb; c_tb jsonb;
  n bigint; j jsonb; x numeric; y numeric; s text; oid uuid; f jsonb;
begin
  begin
    perform pg_temp.as_admin();
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values (pa, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 's7-a-' || pa || '@example.com', '', '{"provider":"email","test_account":true}', '{"family_name":"S7 A","display_name":"Sam","consent":"true"}', now(), now()),
           (pb, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 's7-b-' || pb || '@example.com', '', '{"provider":"email","test_account":true}', '{"family_name":"S7 B","display_name":"Bea","consent":"true"}', now(), now());
    select (raw_app_meta_data ->> 'family_id')::uuid into fa from auth.users where id = pa;
    select (raw_app_meta_data ->> 'family_id')::uuid into fb from auth.users where id = pb;
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values (ta, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ta || '@teens.invalid', '', jsonb_build_object('role','teen','family_id',fa), '{}', now(), now()),
           (ta2, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ta2 || '@teens.invalid', '', jsonb_build_object('role','teen','family_id',fa), '{}', now(), now()),
           (tb, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', tb || '@teens.invalid', '', jsonb_build_object('role','teen','family_id',fb), '{}', now(), now());
    insert into public.teens (id, family_id, nickname, age_band, avatar, username, consent_at) values
      (ta, fa, 'Mia', 14, 'koala', 's7_a1_' || left(ta::text, 6), now()), (ta2, fa, 'Leo', 16, 'owl', 's7_a2_' || left(ta2::text, 6), now()),
      (tb, fb, 'Bo', 15, 'fox', 's7_b1_' || left(tb::text, 6), now());
    c_pa := jsonb_build_object('sub', pa, 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role','parent','family_id',fa));
    c_pb := jsonb_build_object('sub', pb, 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role','parent','family_id',fb));
    c_ta := jsonb_build_object('sub', ta, 'role', 'authenticated', 'aal', 'aal1', 'app_metadata', jsonb_build_object('role','teen','family_id',fa));
    c_ta2 := jsonb_build_object('sub', ta2, 'role', 'authenticated', 'aal', 'aal1', 'app_metadata', jsonb_build_object('role','teen','family_id',fa));
    c_tb := jsonb_build_object('sub', tb, 'role', 'authenticated', 'aal', 'aal1', 'app_metadata', jsonb_build_object('role','teen','family_id',fb));

    -- Mia: $1,000 practice money, a $100 Level 1 milestone (EX07/EX21), $150 Invest now (EX07), a waiting order.
    perform pg_temp.as_user(c_pa);
    perform pg_temp.add_money(ta, 1000);
    perform pg_temp.add_money(ta2, 300);
    perform set_config('app.now', '2026-06-15 11:00+10', true);
    perform public.save_milestone_plan(ta, 100, '{"EX07":50,"EX21":50}', 'Pizza night');
    perform pg_temp.as_admin();
    insert into public.credit_ledger (teen_id, change, reason, source_type) values (ta, 100, 'Test credits', 'adjustment');
    perform pg_temp.as_user(c_pa);
    perform public.approve_milestone(ta, 1);
    perform public.invest_now(ta, '[{"etf_code":"EX07","amount":150}]', 's7-now-0001');
    perform public.invest_now(ta2, '[{"etf_code":"EX13","amount":100}]', 's7-leo-0001');
    perform set_config('app.now', '2026-06-13 12:00+10', true); -- Saturday: waits
    j := public.invest_now(ta, '[{"etf_code":"EX21","amount":60}]', 's7-wait-0001');
    oid := (j ->> 'order_id')::uuid;
    perform set_config('app.now', '', true);

    -- ---------- the teen reads all of their own money data (no switch)
    perform pg_temp.as_user(c_ta);
    select count(*) into n from public.wallets where teen_id = ta;
    r := r || pg_temp.res(n = 1, 'teen reads their own practice wallet');
    select free_cash into x from public.wallets where teen_id = ta;
    r := r || pg_temp.res(x = 690, 'teen sees free cash in dollars ($' || x || ')');
    select count(*) into n from public.plans where teen_id = ta;
    r := r || pg_temp.res(n = 2, 'teen reads both plans (milestone and steady)');
    select count(*) into n from public.orders where teen_id = ta;
    r := r || pg_temp.res(n = 3, 'teen reads every order: filled and waiting (' || n || ')');
    select count(*) into n from public.order_lines where teen_id = ta;
    r := r || pg_temp.res(n = 4, 'teen reads their order lines (' || n || ')');
    select count(*) into n from public.holdings where teen_id = ta;
    r := r || pg_temp.res(n = 2, 'teen reads their holdings (' || n || ')');
    select count(*) into n from public.milestones where teen_id = ta and amount = 100;
    r := r || pg_temp.res(n = 1, 'teen reads milestone amounts');
    select count(*) into n from public.portfolio_history(ta, null, null);
    r := r || pg_temp.res(n > 100, 'teen reads their value history (' || n || ' days)');
    j := public.journey(ta);
    r := r || pg_temp.res((j -> 'milestones' -> 0 ->> 'amount')::numeric = 100, 'Journey milestone timeline has the dollar amount');
    j := public.month_weather(ta, '2026-07-01');
    r := r || pg_temp.res(j ? 'pct', 'monthly weather includes the % change for the teen');

    -- ---------- teen_investments
    j := public.teen_investments(ta);
    select sum((e ->> 'value')::numeric), sum((e ->> 'put_in')::numeric) into x, y from jsonb_array_elements(j -> 'funds') e;
    r := r || pg_temp.res(jsonb_array_length(j -> 'funds') = 2 and (j ->> 'put_in')::numeric = 250 and y = 250, 'teen_investments: 2 funds, $250 put in');
    select sum(value) into y from public.holdings where teen_id = ta;
    r := r || pg_temp.res((j ->> 'value')::numeric = y and x = y, 'teen_investments total = holdings (same as the parent''s Home) ($' || y || ')');
    r := r || pg_temp.res((j ->> 'growth')::numeric = (j ->> 'value')::numeric - 250, 'growth = value − money put in');
    select sum((e ->> 'share_pct')::numeric) into x from jsonb_array_elements(j -> 'funds') e;
    r := r || pg_temp.res(abs(x - 100) <= 0.2, 'shares add up to 100% (' || x || ')');
    select e into f from jsonb_array_elements(j -> 'funds') e where e ->> 'code' = 'EX07';
    r := r || pg_temp.res(f ->> 'plant' is not null and f ->> 'what' is not null and f ->> 'description' is not null and f ->> 'learn_module' ~ '^m\d+$'
                          and f ->> 'first_bought' = '2026-06-15', 'fund card fields: plant, what it is, description, learn module, first bought (' || coalesce(f ->> 'plant', '?') || ', ' || coalesce(f ->> 'learn_module', '?') || ')');
    select string_agg((s.e ->> 'kind') || coalesce(':' || (s.e ->> 'level'), '') || '=' || (s.e ->> 'amount'), ',') into s from jsonb_array_elements(f -> 'sources') s(e);
    r := r || pg_temp.res(s = 'milestone:1=50.00,now=150.00', 'how it got there: Level 1 milestone and Invest now (' || coalesce(s, 'none') || ')');
    perform pg_temp.as_user(c_pa);
    r := r || pg_temp.res(public.teen_investments(ta) = j, 'the parent gets exactly the same figures');

    -- ---------- a sibling and another family see nothing
    perform pg_temp.as_user(c_ta2);
    select (select count(*) from public.wallets where teen_id = ta) + (select count(*) from public.orders where teen_id = ta)
         + (select count(*) from public.order_lines where teen_id = ta) + (select count(*) from public.plans where teen_id = ta)
         + (select count(*) from public.milestones where teen_id = ta) + (select count(*) from public.holdings where teen_id = ta) into n;
    r := r || pg_temp.res(n = 0, 'a sibling (Leo) sees none of Mia''s money (' || n || ')');
    select count(*) into n from public.wallets;
    r := r || pg_temp.res(n = 1, 'Leo reads only his own wallet');
    begin
      perform public.teen_investments(ta);
      r := r || text 'FAIL | a sibling can''t open Mia''s investments';
    exception when insufficient_privilege then r := r || text 'PASS | a sibling can''t open Mia''s investments'; end;
    begin
      perform * from public.portfolio_history(ta, null, null);
      r := r || text 'FAIL | a sibling can''t read Mia''s value history';
    exception when insufficient_privilege then r := r || text 'PASS | a sibling can''t read Mia''s value history'; end;
    j := public.activity_feed(ta, 'all', null, null, 40);
    r := r || pg_temp.res(not (j::text ilike '%EX07%') and j::text ilike '%EX13%', 'Leo asking for Mia''s activity gets only his own');
    perform pg_temp.as_user(c_tb);
    select (select count(*) from public.wallets where family_id = fa) + (select count(*) from public.orders where family_id = fa)
         + (select count(*) from public.order_lines where family_id = fa) + (select count(*) from public.plans where family_id = fa) into n;
    r := r || pg_temp.res(n = 0, 'a teen in another family sees nothing of family A (' || n || ')');
    begin
      perform public.teen_investments(ta);
      r := r || text 'FAIL | another family''s teen can''t open Mia''s investments';
    exception when insufficient_privilege then r := r || text 'PASS | another family''s teen can''t open Mia''s investments'; end;
    perform pg_temp.as_user(c_pb);
    begin
      perform public.teen_investments(ta);
      r := r || text 'FAIL | another family''s parent can''t open Mia''s investments';
    exception when insufficient_privilege then r := r || text 'PASS | another family''s parent can''t open Mia''s investments'; end;
    perform pg_temp.as_user(null);
    begin
      perform public.teen_investments(ta);
      r := r || text 'FAIL | signed out: no investments';
    exception when insufficient_privilege then r := r || text 'PASS | signed out: no investments'; end;

    -- ---------- teen activity: own money items only
    perform pg_temp.as_user(c_ta);
    j := public.activity_feed(null, 'all', null, null, 40);
    r := r || pg_temp.res(jsonb_array_length(j -> 'rows') >= 4 and not exists (select 1 from jsonb_array_elements(j -> 'rows') e where e ->> 'kind' <> 'money'),
                          'teen activity: money items only (' || jsonb_array_length(j -> 'rows') || ' rows)');
    r := r || pg_temp.res(j::text ilike '%Waiting%' and j::text ilike '%Deposit · To wallet%' and j::text ilike '%Milestone approved · Level 1%', 'teen activity: deposit, milestone and the waiting order');
    r := r || pg_temp.res(not (j::text ilike '%EX13%') and not (j::text ilike '%Leo%'), 'teen activity: nothing of Leo''s');
    j := public.activity_feed(null, 'tasks', null, null, 40);
    r := r || pg_temp.res(not exists (select 1 from jsonb_array_elements(j -> 'rows') e where e ->> 'kind' <> 'money'), 'teen asking for other kinds still gets money items only');

    -- ---------- still read-only for teens
    begin
      perform public.add_practice_money(ta, 100);
      r := r || text 'FAIL | teen cannot add practice money';
    exception when insufficient_privilege or raise_exception then r := r || text 'PASS | teen cannot add practice money'; end;
    begin
      perform public.invest_now(ta, '[{"etf_code":"EX07","amount":60}]', 's7-teen-0001');
      r := r || text 'FAIL | teen cannot invest';
    exception when insufficient_privilege then r := r || text 'PASS | teen cannot invest'; end;
    begin
      perform public.cancel_order(oid);
      r := r || text 'FAIL | teen cannot cancel a waiting order';
    exception when insufficient_privilege then r := r || text 'PASS | teen cannot cancel a waiting order'; end;
    begin
      perform public.save_steady_plan(ta, 50, 'weekly', '{"EX07":100}', 100);
      r := r || text 'FAIL | teen cannot change the steady plan';
    exception when insufficient_privilege then r := r || text 'PASS | teen cannot change the steady plan'; end;
    begin
      perform public.save_milestone_plan(ta, 500, '{"EX07":100}', 'x');
      r := r || text 'FAIL | teen cannot change the milestone plan';
    exception when insufficient_privilege then r := r || text 'PASS | teen cannot change the milestone plan'; end;
    begin
      perform public.approve_milestone(ta);
      r := r || text 'FAIL | teen cannot approve a milestone';
    exception when insufficient_privilege then r := r || text 'PASS | teen cannot approve a milestone'; end;
    begin
      update public.wallets set free_cash = 9999 where teen_id = ta;
      r := r || text 'FAIL | teen cannot write the wallet';
    exception when insufficient_privilege then r := r || text 'PASS | teen cannot write the wallet'; end;
    begin
      update public.orders set status = 'cancelled' where id = oid;
      r := r || text 'FAIL | teen cannot write orders';
    exception when insufficient_privilege then r := r || text 'PASS | teen cannot write orders'; end;
    begin
      insert into public.order_lines (order_id, teen_id, family_id, etf_code, amount) values (oid, ta, fa, 'EX07', 1);
      r := r || text 'FAIL | teen cannot write order lines';
    exception when insufficient_privilege then r := r || text 'PASS | teen cannot write order lines'; end;
    perform pg_temp.as_admin();
    select free_cash into x from public.wallets where teen_id = ta;
    select status into s from public.orders where id = oid;
    r := r || pg_temp.res(x = 690 and s = 'waiting', 'nothing changed after the teen''s attempts');

    -- ---------- the old switch is gone from the access rules
    select count(*) into n from pg_policies where schemaname = 'public' and (qual ilike '%show%values%' or with_check ilike '%show%values%');
    r := r || pg_temp.res(n = 0, 'no access rule mentions "show real values"');
    select count(*) into n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
     where ns.nspname in ('public', 'private') and p.prokind = 'f' and pg_get_functiondef(p.oid) ilike '%show_real_values%';
    r := r || pg_temp.res(n = 0, 'no function reads "show real values" (' || n || ')');
    select count(*) into n from information_schema.columns where table_schema = 'public' and table_name = 'teens' and column_name = 'show_real_values';
    r := r || pg_temp.res(n = 0, 'the show_real_values column is gone (migration 020)');
    raise exception 'stage7_tests_rollback';
  exception when others then
    if sqlerrm <> 'stage7_tests_rollback' then r := r || ('ERROR | ' || sqlerrm); end if;
  end;
  perform pg_temp.as_admin();
  return query select unnest(r);
end $$;

select * from pg_temp.run_stage7_tests();
