-- Stage 5 tests: garden (plants per category, growth never shrinks, features from topics, time
-- slider), weather (cloudy month with a calm note), journey, portfolio history, access rules.
--
-- Run: paste into the Supabase SQL editor (or the MCP execute_sql tool). Builds test families,
-- buys with a moved clock (`app.now`) in mid-2026 (July 2026: EX07 fell about 9%), checks every
-- rule, then rolls everything back. Every row should start with PASS.

create or replace function pg_temp.as_user(p_claims jsonb)
returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', coalesce(p_claims, '{}'::jsonb)::text, true);
  if p_claims is null then execute 'set local role anon'; else execute 'set local role authenticated'; end if;
end $$;
create or replace function pg_temp.as_admin()
returns void language plpgsql as $$ begin execute 'reset role'; perform set_config('request.jwt.claims', '', true); end $$;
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
-- stage of one category in a garden_state result (-1 = not planted)
create or replace function pg_temp.stage(g jsonb, cat text)
returns int language sql as $$ select coalesce((select (p ->> 'stage')::int from jsonb_array_elements(g -> 'plants') p where p ->> 'category' = cat), -1) $$;

create or replace function pg_temp.run_stage5_tests()
returns table (result text)
language plpgsql as $$
declare
  r text[] := '{}';
  pa uuid := gen_random_uuid(); pb uuid := gen_random_uuid(); ta uuid := gen_random_uuid();
  fa uuid; fb uuid; c_pa jsonb; c_pb jsonb; c_ta jsonb;
  g jsonb; g2 jsonb; w jsonb; j jsonb; n bigint; s text; x numeric; y numeric; ok boolean;
  prev int; cur int; mo date; t0 timestamptz; ms numeric;
begin
  begin
    update public.app_settings set value = 1 where key = 'garden_2027'; -- the badge below; off on the live copy until the go-live's switch-on step
    perform pg_temp.as_admin();
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values (pa, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 's5-a-' || pa || '@example.com', '',
            '{"provider":"email","test_account":true}', '{"family_name":"S5 Family A","display_name":"Sam","consent":"true"}', now(), now()),
           (pb, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 's5-b-' || pb || '@example.com', '',
            '{"provider":"email","test_account":true}', '{"family_name":"S5 Family B","display_name":"Bea","consent":"true"}', now(), now());
    select (raw_app_meta_data ->> 'family_id')::uuid into fa from auth.users where id = pa;
    select (raw_app_meta_data ->> 'family_id')::uuid into fb from auth.users where id = pb;
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values (ta, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ta || '@teens.invalid', '',
            jsonb_build_object('role', 'teen', 'family_id', fa), '{}', now(), now());
    insert into public.teens (id, family_id, nickname, age_band, avatar, username, consent_at)
    values (ta, fa, 'Mia', 14, 'koala', 's5test_a1', now());
    c_pa := jsonb_build_object('sub', pa, 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role', 'parent', 'family_id', fa));
    c_pb := jsonb_build_object('sub', pb, 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role', 'parent', 'family_id', fb));
    c_ta := jsonb_build_object('sub', ta, 'role', 'authenticated', 'aal', 'aal1', 'app_metadata', jsonb_build_object('role', 'teen', 'family_id', fa));

    -- ---------------------------------------------------------- empty garden
    perform pg_temp.as_user(c_ta);
    g := public.garden_state(ta);
    r := r || pg_temp.res(jsonb_array_length(g -> 'plants') = 0 and (g ->> 'deposits')::int = 0, 'no investments: empty garden');
    w := public.month_weather(ta);
    r := r || pg_temp.res(w ->> 'weather' = 'sun' and jsonb_array_length(w -> 'categories') = 0, 'no investments: sunny, no category notes (v6: no return → sun)');

    -- ---------------------------------------------------------- first purchase (global shares) in June 2026
    perform pg_temp.as_user(c_pa);
    perform pg_temp.add_money(ta, 1000);
    perform pg_temp.at('2026-06-02 11:00+10');
    perform public.invest_now(ta, '[{"etf_code":"EX07","amount":100}]', 's5-jun-0001');
    perform pg_temp.as_admin();
    select count(*) into n from public.garden_ticks where teen_id = ta;
    r := r || pg_temp.res(n = 1, 'a fill touches garden_ticks (live signal the teen can see)');
    perform pg_temp.at('2026-12-04 12:00+11');
    perform pg_temp.as_user(c_ta);
    g := public.garden_state(ta, '2026-06-30');
    r := r || pg_temp.res(jsonb_array_length(g -> 'plants') = 1 and pg_temp.stage(g, 'gl') = 0, 'first fill: one plant, global shares (gum tree), stage 0');
    r := r || pg_temp.res(g::text !~ '\$|amount|value|price', 'garden_state has no dollar amounts');

    -- ---------------------------------------------------------- July: prices fell → cloudy, calm, no shrinking
    w := public.month_weather(ta, '2026-07-01');
    r := r || pg_temp.res(w ->> 'weather' = 'cloud', 'July 2026 (EX07 down ~9%): cloudy (' || (w ->> 'weather') || ')');
    r := r || pg_temp.res(w ->> 'line' like '%your plants keep growing with time%', 'cloudy line: "' || (w ->> 'line') || '"');
    r := r || pg_temp.res(w ? 'pct' and (w -> 'categories' -> 0) ? 'pct', 'teen sees the weather numbers too (Stage 7)');
    ok := true;
    for mo in select generate_series('2026-06-01'::date, '2026-12-01'::date, interval '1 month')::date loop
      w := public.month_weather(ta, mo);
      ok := ok and w::text !~* 'crash|loss|lose|lost|plunge|collapse|panic|bad';
    end loop;
    r := r || pg_temp.res(ok, 'no alarming words in any month''s weather (crash, loss, plunge…)');
    prev := -1; ok := true; s := '';
    for mo in select generate_series('2026-06-30'::date, '2026-12-03'::date, interval '1 month')::date loop
      cur := pg_temp.stage(public.garden_state(ta, mo), 'gl');
      ok := ok and cur >= prev; prev := cur; s := s || cur || ' ';
    end loop;
    r := r || pg_temp.res(ok, 'growth never shrinks through the cloudy month (stages by month: ' || trim(s) || ')');
    r := r || pg_temp.res(pg_temp.stage(public.garden_state(ta, '2026-08-02'), 'gl') = 1, 'two months held: growth step +1 (v6: 1 per 2 months)');

    -- ---------------------------------------------------------- second category + extra deposit
    perform pg_temp.as_user(c_pa);
    perform pg_temp.at('2026-08-04 11:00+10');
    perform public.invest_now(ta, '[{"etf_code":"EX21","amount":100}]', 's5-aug-0001');
    perform pg_temp.at('2026-09-01 11:00+10');
    perform public.invest_now(ta, '[{"etf_code":"EX08","amount":100}]', 's5-sep-0001');
    perform pg_temp.at('2026-12-04 12:00+11');
    perform pg_temp.as_user(c_ta);
    g := public.garden_state(ta, '2026-08-31');
    r := r || pg_temp.res(jsonb_array_length(g -> 'plants') = 2 and pg_temp.stage(g, 'bo') = 0
                          and (g -> 'plants' -> 0 ->> 'category') = 'gl' and (g -> 'plants' -> 1 ->> 'category') = 'bo',
                          'buying bonds adds a second plant (saltbush), in planting order');
    g2 := public.garden_state(ta, '2026-09-01');
    r := r || pg_temp.res(pg_temp.stage(g2, 'gl') = pg_temp.stage(g, 'gl') + 2 and jsonb_array_length(g2 -> 'plants') = 2,
                          'another global-shares deposit grows the gum tree by 2 steps (' || pg_temp.stage(g, 'gl') || ' → ' || pg_temp.stage(g2, 'gl') || ')');
    r := r || pg_temp.res((g2 -> 'plants' -> 0 -> 'etfs') = '["EX07","EX08"]'::jsonb, 'plant lists the ETFs it stands for (EX07, EX08)');

    -- ---------------------------------------------------------- time slider: earlier months
    g := public.garden_state(ta, '2026-06-30');
    r := r || pg_temp.res(jsonb_array_length(g -> 'plants') = 1 and (g ->> 'deposits')::int = 1, 'slider back to June: 1 plant, 1 deposit');
    g := public.garden_state(ta);
    r := r || pg_temp.res(jsonb_array_length(g -> 'plants') = 2 and (g ->> 'deposits')::int = 3, 'now: 2 plants, 3 deposits');
    g := public.garden_state(ta, '2030-01-01');
    r := r || pg_temp.res((g ->> 'at')::date = '2026-12-04', 'a future date is capped at today');

    -- ---------------------------------------------------------- features from finished topics
    perform pg_temp.as_admin();
    insert into public.module_progress (teen_id, module_id, attempts, best_score, last_score, passed_at, credit_status)
    values (ta, 'm1', 1, 9, 9, '2026-08-10 12:00+10', 'given');
    perform pg_temp.as_user(c_ta);
    r := r || pg_temp.res(jsonb_array_length(public.garden_state(ta) -> 'features') = 0, 'half a topic: no feature yet');
    perform pg_temp.as_admin();
    insert into public.module_progress (teen_id, module_id, attempts, best_score, last_score, passed_at, credit_status)
    values (ta, 'm2', 1, 10, 10, '2026-08-20 12:00+10', 'given');
    perform pg_temp.as_user(c_ta);
    r := r || pg_temp.res(public.garden_state(ta) -> 'features' = '[1]'::jsonb, 'topic 1 finished: its feature (bird bath) appears');
    r := r || pg_temp.res(public.garden_state(ta, '2026-08-15') -> 'features' = '[]'::jsonb, 'slider before it was finished: no bird bath');

    -- ---------------------------------------------------------- badges and journey
    j := public.journey(ta);
    r := r || pg_temp.res(j -> 'badges' ->> 'mod' = '2026-08-10' and j -> 'badges' ->> 'cert' = '2026-08-20',
                          'badges: first module passed, first topic certificate');
    r := r || pg_temp.res(j -> 'badges' ->> 'dip' = '2026-09-02', 'badge: held for 3 months (2 Jun → 2 Sep) → ' || coalesce(j -> 'badges' ->> 'dip', 'none'));
    r := r || pg_temp.res(j -> 'badges' ->> 'six' = '2026-12-02', 'badge: six months planted (2 Jun → 2 Dec)');
    r := r || pg_temp.res((j -> 'topics' -> 0 ->> 'passed')::int = 2 and j -> 'topics' -> 0 ->> 'done_at' is not null
                          and (j -> 'topics' -> 1 ->> 'passed')::int = 0, 'journey: topic 1 done (2 of 2), topic 2 not started');
    perform pg_temp.as_admin();
    insert into public.credit_ledger (teen_id, change, reason, source_type) values (ta, 40, 'Test', 'adjustment'), (ta, 25, 'Test', 'adjustment');
    perform pg_temp.as_user(c_ta);
    j := public.journey(ta);
    select coalesce(sum(change), 0) into x from public.credit_ledger where teen_id = ta;
    r := r || pg_temp.res((j -> 'credits' -> -1 ->> 'balance')::numeric = x and (j -> 'credits' -> -1 ->> 'added')::numeric = 65,
                          'journey credits match the ledger (balance ' || x || ', added 65)');

    -- ---------------------------------------------------------- portfolio history adds up
    perform pg_temp.as_user(c_pa);
    select h.value, h.put_in into x, y from public.portfolio_history(ta) h order by h.date desc limit 1;
    r := r || pg_temp.res(x = (select sum(value) from public.holdings where teen_id = ta) and y = 300,
                          'history today: value = holdings (units × price) $' || x || ', put in $' || y);
    select count(*) into n from public.portfolio_history(ta, '2026-06-01', '2026-06-30');
    r := r || pg_temp.res(n = (select count(distinct date) from public.prices where date between '2026-06-02' and '2026-06-30'), 'history: one point per trading day from the first fill');
    select h.value into x from public.portfolio_history(ta) h where h.date = '2026-06-02';
    r := r || pg_temp.res(x = round((select l.units from public.order_lines l join public.orders o on o.id = l.order_id where o.idempotency_key = 'now:s5-jun-0001')
                                  * (select price from public.prices where etf_code = 'EX07' and date = '2026-06-02'), 2), 'history on day 1: units × that day''s price');
    w := public.month_weather(ta, '2026-07-01');
    r := r || pg_temp.res((w ->> 'pct')::numeric < 0, 'parent sees the month''s % (' || (w ->> 'pct') || '%)');

    -- ---------------------------------------------------------- access
    perform pg_temp.as_user(c_ta);
    select count(*) into n from public.portfolio_history(ta);
    r := r || pg_temp.res(n > 100, 'teen reads their own value history (Stage 7)');
    r := r || pg_temp.res(public.month_weather(ta, '2026-07-01') ? 'pct', 'teen weather shows the % (Stage 7)');
    perform pg_temp.as_user(c_pb);
    begin
      perform public.garden_state(ta);
      r := r || text 'FAIL | another family cannot read the garden';
    exception when insufficient_privilege then r := r || text 'PASS | another family cannot read the garden'; end;
    begin
      perform public.journey(ta);
      r := r || text 'FAIL | another family cannot read the journey';
    exception when insufficient_privilege then r := r || text 'PASS | another family cannot read the journey'; end;
    begin
      perform * from public.portfolio_history(ta);
      r := r || text 'FAIL | another family cannot read the history';
    exception when insufficient_privilege then r := r || text 'PASS | another family cannot read the history'; end;
    select count(*) into n from public.garden_ticks where teen_id = ta;
    r := r || pg_temp.res(n = 0, 'another family cannot see garden_ticks');
    perform pg_temp.as_user(null);
    begin
      perform public.garden_state(ta);
      r := r || text 'FAIL | signed-out visitors cannot read the garden';
    exception when insufficient_privilege then r := r || text 'PASS | signed-out visitors cannot read the garden'; end;

    -- ---------------------------------------------------------- speed
    perform pg_temp.as_user(c_pa);
    t0 := clock_timestamp();
    perform public.garden_state(ta); perform public.month_weather(ta); perform * from public.portfolio_history(ta); perform public.journey(ta);
    ms := extract(epoch from clock_timestamp() - t0) * 1000;
    r := r || pg_temp.res(ms < 500, 'garden + weather + history + journey in ' || round(ms) || ' ms');

    raise exception 'stage5_tests_rollback';
  exception when others then
    if sqlerrm <> 'stage5_tests_rollback' then r := r || ('ERROR | ' || sqlerrm); end if;
  end;
  perform pg_temp.as_admin();
  return query select unnest(r);
end $$;

select * from pg_temp.run_stage5_tests();
