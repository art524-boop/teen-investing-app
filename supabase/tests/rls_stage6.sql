-- Stage 6 tests: earlier access rules still hold after the policy merge (migration 015), Activity
-- feed (parent only, own family, chips, search, paging), owner screen (owner
-- role; password only since migration 027), app_errors masks personal data, demo hardening, and "Delete our family's data" (no rows
-- left anywhere, auth users gone, anonymous deletion_log row, demo family refused).
--
-- Run: paste into the Supabase SQL editor. Everything is rolled back at the end, so nothing is
-- really deleted. Every row should start with PASS.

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

create or replace function pg_temp.run_stage6_tests()
returns table (result text) language plpgsql as $$
declare
  r text[] := '{}';
  pa uuid := gen_random_uuid(); pb uuid := gen_random_uuid(); ta uuid := gen_random_uuid(); ta2 uuid := gen_random_uuid(); tb uuid := gen_random_uuid();
  fa uuid; fb uuid; c_pa jsonb; c_pa1 jsonb; c_pb jsonb; c_ta jsonb; n bigint; j jsonb; demo uuid; h text; tbl record; left_over text := '';
begin
  begin
    perform pg_temp.as_admin();
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values (pa, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 's6-a-' || pa || '@example.com', '', '{"provider":"email","test_account":true}', '{"family_name":"S6 A","display_name":"Sam","consent":"true"}', now(), now()),
           (pb, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 's6-b-' || pb || '@example.com', '', '{"provider":"email","test_account":true}', '{"family_name":"S6 B","display_name":"Bea","consent":"true"}', now(), now());
    select (raw_app_meta_data ->> 'family_id')::uuid into fa from auth.users where id = pa;
    select (raw_app_meta_data ->> 'family_id')::uuid into fb from auth.users where id = pb;
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values (ta, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ta || '@teens.invalid', '', jsonb_build_object('role','teen','family_id',fa), '{}', now(), now()),
           (ta2, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ta2 || '@teens.invalid', '', jsonb_build_object('role','teen','family_id',fa), '{}', now(), now()),
           (tb, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', tb || '@teens.invalid', '', jsonb_build_object('role','teen','family_id',fb), '{}', now(), now());
    insert into public.teens (id, family_id, nickname, age_band, avatar, username, consent_at) values
      (ta, fa, 'Mia', 14, 'koala', 's6_a1_' || left(ta::text, 6), now()), (ta2, fa, 'Leo', 16, 'owl', 's6_a2_' || left(ta2::text, 6), now()),
      (tb, fb, 'Bo', 15, 'fox', 's6_b1_' || left(tb::text, 6), now());
    c_pa := jsonb_build_object('sub', pa, 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role','parent','family_id',fa));
    c_pa1 := jsonb_build_object('sub', pa, 'role', 'authenticated', 'aal', 'aal1', 'app_metadata', jsonb_build_object('role','parent','family_id',fa));
    c_pb := jsonb_build_object('sub', pb, 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role','parent','family_id',fb));
    c_ta := jsonb_build_object('sub', ta, 'role', 'authenticated', 'aal', 'aal1', 'app_metadata', jsonb_build_object('role','teen','family_id',fa));
    perform pg_temp.as_user(c_pa);
    perform pg_temp.add_money(ta, 500);
    perform set_config('app.now', '2026-11-24 11:00+11', true);
    perform public.invest_now(ta, '[{"etf_code":"EX07","amount":100}]', 's6-order-0001');
    perform set_config('app.now', '', true);

    -- ---------- merged SELECT policies (migration 015): earlier rules still hold
    select count(*) into n from public.teens;
    r := r || pg_temp.res(n = 2, 'parent sees their 2 teens, not family B''s (' || n || ')');
    perform pg_temp.as_user(c_pa1);
    select (select count(*) from public.teens) + (select count(*) from public.tasks) + (select count(*) from public.wallets) + (select count(*) from public.orders) into n;
    r := r || pg_temp.res(n = 0, 'parent without the authenticator sees nothing (' || n || ')');
    perform pg_temp.as_user(c_ta);
    select count(*) into n from public.teens;
    r := r || pg_temp.res(n = 1, 'teen sees only their own teens row');
    select count(*) into n from public.tasks where teen_id <> ta;
    r := r || pg_temp.res(n = 0, 'teen sees no sibling tasks');
    select count(*) into n from public.plans;
    r := r || pg_temp.res(n = 2, 'teen reads both their plans (' || n || ')');
    begin
      perform public.add_practice_money(ta, 100);
      r := r || text 'FAIL | teen cannot move money';
    exception when insufficient_privilege or raise_exception then r := r || text 'PASS | teen cannot move money'; end;
    begin
      update public.wallets set free_cash = 9999 where teen_id = ta;
      r := r || text 'FAIL | teen cannot write the wallet';
    exception when insufficient_privilege then r := r || text 'PASS | teen cannot write the wallet'; end;
    select (select count(*) from public.wallets) * 100 + (select count(*) from public.orders) * 10 + (select count(*) from public.plans) into n;
    r := r || pg_temp.res(n = 112, 'teen reads own wallet, order and both plans (' || n || ')');
    perform pg_temp.as_user(c_pb);
    select (select count(*) from public.wallets where teen_id = ta) + (select count(*) from public.orders where teen_id = ta)
         + (select count(*) from public.order_lines where teen_id = ta) + (select count(*) from public.plans where teen_id = ta)
         + (select count(*) from public.milestones where teen_id = ta) + (select count(*) from public.teens where family_id = fa)
         + (select count(*) from public.credit_ledger where family_id = fa) into n;
    r := r || pg_temp.res(n = 0, 'family B sees nothing of family A (' || n || ')');

    -- ---------- Activity feed
    j := public.activity_feed();
    r := r || pg_temp.res(not (j::text ilike '%Mia%'), 'family B''s activity feed shows nothing of family A');
    perform pg_temp.as_user(c_ta);
    j := public.activity_feed();
    r := r || pg_temp.res(not exists (select 1 from jsonb_array_elements(j -> 'rows') e where e ->> 'kind' <> 'money'), 'teens get only their own money items from the activity feed (Stage 7)');
    perform pg_temp.as_user(c_pa);
    j := public.activity_feed(null, 'money', 'EX07', null, 10);
    r := r || pg_temp.res(jsonb_array_length(j -> 'rows') = 1 and j -> 'rows' -> 0 ->> 'status' = 'Filled' and j -> 'rows' -> 0 ->> 'title' = 'Buy · Invest now'
                          and j -> 'rows' -> 0 ->> 'amount' = '$100.00',
                          'activity: Money + search "EX07" finds the filled $100.00 order (' || coalesce(j -> 'rows' -> 0 ->> 'title', 'none') || ')');
    j := public.activity_feed(null, 'all', '500', null, 10);
    r := r || pg_temp.res(jsonb_array_length(j -> 'rows') = 1 and j -> 'rows' -> 0 ->> 'title' = 'Deposit · Cash account' and j -> 'rows' -> 0 ->> 'who' = 'Sam',
                          'activity: search by amount finds "Deposit · Cash account" by Sam');
    j := public.activity_feed(null, 'tasks', null, null, 40);
    r := r || pg_temp.res(not (j::text ilike '%Deposit%'), 'activity: Tasks chip leaves out deposits');
    j := public.activity_feed(ta2, 'all', null, null, 40);
    r := r || pg_temp.res(not (j::text ilike '%EX07%'), 'activity: teen filter (Leo) leaves out Mia''s order');
    j := public.activity_feed(null, 'all', null, null, 1);
    r := r || pg_temp.res(jsonb_array_length(j -> 'rows') = 1 and j ->> 'next' is not null, 'activity paging: 1 row and a next cursor');

    -- ---------- owner screen
    perform pg_temp.as_user(c_ta);
    begin
      perform public.owner_stats();
      r := r || text 'FAIL | a teen cannot open owner numbers';
    exception when insufficient_privilege then r := r || text 'PASS | a teen cannot open owner numbers'; end;
    perform pg_temp.as_user(c_pa);
    begin
      perform public.owner_feedback();
      r := r || text 'FAIL | a parent cannot open owner feedback';
    exception when insufficient_privilege then r := r || text 'PASS | a parent cannot open owner feedback'; end;
    perform pg_temp.as_user(null);
    perform public.log_app_error('Test error for jane@example.com id 0f8fad5b-d9cb-469f-a165-70867728950e acct 123456789', '/parent/x', 's6test', 'error');
    perform pg_temp.as_admin();
    select count(*) into n from public.app_errors where message = 'Test error for [email] id [id] acct [number]' and version = 's6test';
    r := r || pg_temp.res(n = 1, 'app_errors masks emails, ids and long numbers');
    perform pg_temp.as_user(jsonb_build_object('sub', gen_random_uuid(), 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role','owner')));
    j := public.owner_stats();
    r := r || pg_temp.res((j ->> 'errors_total')::int >= 1 and j ? 'weeks', 'owner (with authenticator) reads usage numbers');
    -- Migration 054 (Stage 14) undoes 027: the owner needs the authenticator again.
    perform pg_temp.as_user(jsonb_build_object('sub', gen_random_uuid(), 'role', 'authenticated', 'aal', 'aal1', 'app_metadata', jsonb_build_object('role','owner')));
    begin
      perform public.owner_stats();
      r := r || pg_temp.res(false, 'owner with password only is refused (migration 054)');
    exception when others then
      r := r || pg_temp.res(sqlstate = '42501', 'owner with password only is refused (migration 054)');
    end;
    perform pg_temp.as_user(jsonb_build_object('sub', gen_random_uuid(), 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role','parent', 'family_id', gen_random_uuid())));
    begin
      perform public.owner_stats();
      r := r || text 'FAIL | a parent (even with the authenticator) must not read owner numbers';
    exception when insufficient_privilege then r := r || text 'PASS | a parent (even with the authenticator) cannot read owner numbers'; end;

    -- ---------- demo hardening
    perform pg_temp.as_admin();
    -- Stage 11: each visitor gets a private copy (also is_demo), listed in private.demo_visits.
    select count(*) into n from public.families f where f.is_demo
       and not exists (select 1 from private.demo_family d join public.parents p on p.id = d.parent_id where p.family_id = f.id)
       and not exists (select 1 from private.demo_visits v where v.family_id = f.id);
    r := r || pg_temp.res(n = 0, 'only the shared demo and visitors'' private copies are marked as demo (' || n || ' others)');
    select code_hash into h from private.demo_family;
    if h is not null then
      j := public.svc_demo_get(h);
      r := r || pg_temp.res(j is not null and not (j ? 'code_hash') and coalesce((j ->> 'refused')::boolean, false) = false, 'the right demo code opens the demo (hash never returned)');
      r := r || pg_temp.res(public.svc_demo_get(repeat('0', 64)) is null, 'a wrong demo code opens nothing');
      update private.demo_family set parent_id = pa, teen_id = ta;
      r := r || pg_temp.res((public.svc_demo_get(h) ->> 'refused')::boolean, 'pointed at a real (non-demo) family: refused');
      update public.app_settings set value = 0 where key = 'demo_enabled';
      r := r || pg_temp.res((public.svc_demo_get(h) ->> 'disabled')::boolean, 'demo_enabled = 0: the demo is switched off');
    end if;
    select id into demo from public.families where is_demo limit 1;
    if demo is not null then
      begin
        perform private.delete_family(demo);
        r := r || text 'FAIL | the demo family cannot be deleted';
      exception when others then r := r || text 'PASS | the demo family cannot be deleted'; end;
    end if;
    begin
      perform pg_temp.as_user(c_pa);
      perform public.svc_delete_family(fa);
      r := r || text 'FAIL | a parent cannot call the server-only delete directly';
    exception when insufficient_privilege then r := r || text 'PASS | a parent cannot call the server-only delete directly'; end;

    -- ---------- delete our family's data
    perform pg_temp.as_admin();
    insert into public.feedback (user_id, screen, text) values (pa, '/parent', 's6 feedback');
    select count(*) into n from public.deletion_log;
    perform private.delete_family(fa);
    for tbl in
      select c.table_name from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
       where c.table_schema = 'public' and c.column_name = 'family_id' and t.table_type = 'BASE TABLE'
    loop
      execute format('select count(*) from public.%I where family_id = $1', tbl.table_name) into n using fa;
      if n > 0 then left_over := left_over || tbl.table_name || '=' || n || ' '; end if;
    end loop;
    select count(*) into n from public.families where id = fa;
    if n > 0 then left_over := left_over || 'families '; end if;
    r := r || pg_temp.res(left_over = '', 'after delete: no rows left for the family in any table ' || left_over);
    select count(*) into n from auth.users where id in (pa, ta, ta2);
    r := r || pg_temp.res(n = 0, 'after delete: parent and both teen logins are gone (' || n || ')');
    select count(*) into n from auth.sessions where user_id in (pa, ta, ta2);
    r := r || pg_temp.res(n = 0, 'after delete: no sessions left (every phone signed out)');
    select count(*) into n from public.feedback where user_id in (pa, ta, ta2);
    r := r || pg_temp.res(n = 0, 'after delete: their feedback is gone');
    select count(*) into n from public.deletion_log where deleted_on = (now() at time zone 'Australia/Sydney')::date and teens = 2;
    r := r || pg_temp.res(n >= 1, 'deletion_log keeps an anonymous row (date and 2 teens)');
    select count(*) into n from public.teens where family_id = fb;
    r := r || pg_temp.res(n = 1, 'family B is untouched');
    raise exception 'stage6_tests_rollback';
  exception when others then
    if sqlerrm <> 'stage6_tests_rollback' then r := r || ('ERROR | ' || sqlerrm); end if;
  end;
  perform pg_temp.as_admin();
  return query select unnest(r);
end $$;

select * from pg_temp.run_stage6_tests();
