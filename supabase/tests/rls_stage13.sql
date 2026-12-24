-- Stage 13 checks (migrations 034–042): push subscriptions, notification settings, the push outbox,
-- weekly summaries, parent PIN tables and the PIN check before money and approval calls, trusted
-- tasks, slow-open logging. Uses existing made-up test families (e2e-…@example.com) and rolls
-- everything back. Paste into the SQL editor.

create or replace function pg_temp.run_stage13_tests() returns table(result text) language plpgsql as $$
declare
  r text[] := '{}'; n int; j jsonb; e text;
  pa uuid; fa uuid; pb uuid; fb uuid; ta uuid; sub uuid; dteen uuid; dfam uuid; tk uuid;
  old bigint := extract(epoch from now())::bigint - 400; fresh bigint := extract(epoch from now())::bigint - 30;
  cl_pa jsonb; cl_pb jsonb; cl_ta jsonb;
begin
  begin
    -- two made-up families (a parent each) and a teen in the first
    select p.id, p.family_id, t.id into pa, fa, ta from public.parents p join auth.users u on u.id = p.id join public.teens t on t.family_id = p.family_id
     where u.email ilike 'e2e-parent-%@example.com' and t.username is not null
       -- a parent without a parent PIN: the money checks below expect no PIN gate
       and not exists (select 1 from public.parent_pins pp where pp.parent_id = p.id) limit 1;
    select p.id, p.family_id into pb, fb from public.parents p join auth.users u on u.id = p.id
     where u.email ilike 'e2e-parent-%@example.com' and p.family_id <> fa
       and not exists (select 1 from public.parent_pins pp where pp.parent_id = p.id) limit 1;
    if pa is null or pb is null then raise exception 'needs two made-up test families (run stage13-api first)'; end if;
    cl_pa := jsonb_build_object('sub', pa, 'role', 'authenticated', 'aal', 'aal2', 'session_id', gen_random_uuid(), 'app_metadata', jsonb_build_object('role', 'parent', 'family_id', fa),
                                'amr', jsonb_build_array(jsonb_build_object('method', 'totp', 'timestamp', old)));
    cl_pb := jsonb_build_object('sub', pb, 'role', 'authenticated', 'aal', 'aal2', 'session_id', gen_random_uuid(), 'app_metadata', jsonb_build_object('role', 'parent', 'family_id', fb),
                                'amr', jsonb_build_array(jsonb_build_object('method', 'totp', 'timestamp', old)));
    -- Real sign-ins behind the made-up passes: a pass without one counts as logged out (Stage 15).
    insert into auth.sessions (id, user_id, created_at, updated_at) select (c ->> 'session_id')::uuid, (c ->> 'sub')::uuid, now(), now() from (values (cl_pa), (cl_pb)) v(c);
    cl_ta := jsonb_build_object('sub', ta, 'role', 'authenticated', 'app_metadata', jsonb_build_object('role', 'teen', 'family_id', fa));

    -- ------------------------------------------------ RLS on every new table
    select count(*) into n from pg_class c join pg_namespace s on s.oid = c.relnamespace
     where s.nspname = 'public' and c.relname in ('push_subscriptions', 'notification_prefs', 'push_outbox', 'weekly_summaries', 'parent_pins', 'parent_unlocks') and c.relrowsecurity;
    r := r || ((case when n = 6 then 'PASS' else 'FAIL' end) || ' | RLS is on for all 6 new tables (' || n || ')');

    -- ------------------------------------------------ push subscriptions: own rows, family from the sign-in
    perform set_config('request.jwt.claims', cl_ta::text, true);
    execute 'set local role authenticated';
    insert into public.push_subscriptions (user_id, family_id, endpoint, p256dh, auth) values (pb, fb, 'https://push.example.com/rls13-a', repeat('k', 40), repeat('a', 16)) returning id into sub;
    execute 'reset role';
    select count(*) into n from public.push_subscriptions where id = sub and user_id = ta and family_id = fa;
    r := r || ((case when n = 1 then 'PASS' else 'FAIL' end) || ' | a subscription is always saved for the signed-in teen and their family (not what the phone sends)');
    perform set_config('request.jwt.claims', cl_pb::text, true);
    execute 'set local role authenticated';
    select count(*) into n from public.push_subscriptions where id = sub;
    update public.push_subscriptions set endpoint = 'https://evil.example.com/x' where id = sub;
    execute 'reset role';
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' | a parent from another family can''t see the subscription');
    select count(*) into n from public.push_subscriptions where id = sub and endpoint = 'https://push.example.com/rls13-a';
    r := r || ((case when n = 1 then 'PASS' else 'FAIL' end) || ' | …or change it');
    perform set_config('request.jwt.claims', cl_pa::text, true);
    execute 'set local role authenticated';
    select count(*) into n from public.push_subscriptions where id = sub;
    execute 'reset role';
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' | the teen''s own parent can''t read the teen''s device subscription either');

    -- ------------------------------------------------ outbox, PIN tables: no app access at all
    foreach e in array array['push_outbox', 'parent_pins', 'parent_unlocks'] loop
      begin
        perform set_config('request.jwt.claims', cl_pa::text, true);
        execute 'set local role authenticated';
        execute format('select count(*) from public.%I', e) into n;
        execute 'reset role';
        r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' | the app reads nothing from ' || e);
      exception when insufficient_privilege then execute 'reset role'; r := r || ('PASS | the app can''t read ' || e);
      end;
    end loop;
    begin
      perform set_config('request.jwt.claims', cl_pa::text, true);
      execute 'set local role authenticated';
      perform public.svc_push_claim(10);
      execute 'reset role';
      r := r || text 'FAIL | a parent can''t claim pushes (server only)';
    exception when others then execute 'reset role'; r := r || text 'PASS | a parent can''t claim pushes (server only)'; end;
    begin
      perform set_config('request.jwt.claims', cl_ta::text, true);
      execute 'set local role authenticated';
      perform public.svc_push_keys();
      execute 'reset role';
      r := r || text 'FAIL | nobody but the server reads the push keys';
    exception when others then execute 'reset role'; r := r || text 'PASS | nobody but the server reads the push keys'; end;

    -- ------------------------------------------------ pushes are queued only for devices that subscribed, and follow the settings
    select count(*) into n from public.push_outbox where user_id = ta;
    perform private.push_enqueue(ta, fa, 'approved', 'Approved', 'Your task was approved', 'Approved: +3 credits', '/teen');
    select count(*) - n into n from public.push_outbox where user_id = ta;
    r := r || ((case when n = 1 then 'PASS' else 'FAIL' end) || ' | a push is queued for a teen with a subscribed phone');
    select body into e from public.push_outbox where user_id = ta order by id desc limit 1;
    r := r || ((case when e = 'Your task was approved' then 'PASS' else 'FAIL' end) || ' | lock-screen text has no amounts unless the person turns them on');
    perform set_config('request.jwt.claims', cl_ta::text, true); -- settings rows always belong to the signed-in person
    insert into public.notification_prefs (user_id, family_id, off) values (ta, fa, '{approved}') on conflict (user_id) do update set off = '{approved}';
    select count(*) into n from public.push_outbox where user_id = ta;
    perform private.push_enqueue(ta, fa, 'approved', 'Approved', 'x', null, '/teen');
    select count(*) - n into n from public.push_outbox where user_id = ta;
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' | a kind that is switched off is not queued');
    update public.push_subscriptions set failures = 999 where id = sub;
    select count(*) into n from public.push_outbox where user_id = ta;
    perform private.push_enqueue(ta, fa, 'planted', 'Planted', 'x', null, '/teen');
    select count(*) - n into n from public.push_outbox where user_id = ta;
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' | nothing is queued once the phone is turned off or gone');
    perform set_config('request.jwt.claims', cl_pb::text, true);
    execute 'set local role authenticated';
    select count(*) into n from public.notification_prefs where user_id = ta;
    execute 'reset role';
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' | another family can''t read notification settings');

    -- demo families can't subscribe
    select t.id, t.family_id into dteen, dfam from public.teens t join public.families f on f.id = t.family_id where f.is_demo limit 1;
    if dteen is not null then
      perform set_config('request.jwt.claims', jsonb_build_object('sub', dteen, 'role', 'authenticated', 'app_metadata', jsonb_build_object('role', 'teen', 'family_id', dfam))::text, true);
      begin
        execute 'set local role authenticated';
        perform public.save_push_subscription('https://push.example.com/rls13-demo', repeat('k', 40), repeat('a', 16), null);
        execute 'reset role';
        r := r || text 'FAIL | the demo family can''t turn on notifications';
      exception when others then execute 'reset role'; r := r || text 'PASS | the demo family can''t turn on notifications'; end;
    end if;

    -- ------------------------------------------------ trusted tasks
    perform set_config('request.jwt.claims', cl_pa::text, true);
    insert into public.tasks (family_id, teen_id, title, category, credits) values (fa, ta, 'RLS13 trusted', 'home', 4) returning id into tk;
    perform set_config('request.jwt.claims', cl_ta::text, true);
    begin
      execute 'set local role authenticated';
      perform public.set_task_trusted(tk, true);
      execute 'reset role';
      r := r || text 'FAIL | a teen can''t trust a task';
    exception when others then execute 'reset role'; r := r || text 'PASS | a teen can''t trust a task'; end;
    update public.tasks set trusted = true, trusted_by = pa where id = tk;
    select count(*) into n from public.tasks where id = tk and trusted;
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' | even a direct update can''t mark a task trusted (only set_task_trusted)');
    perform set_config('request.jwt.claims', cl_pb::text, true);
    begin
      execute 'set local role authenticated';
      perform public.set_task_trusted(tk, true);
      execute 'reset role';
      r := r || text 'FAIL | another family can''t trust this family''s task';
    exception when others then execute 'reset role'; r := r || text 'PASS | another family can''t trust this family''s task'; end;

    -- ------------------------------------------------ weekly summary
    insert into public.weekly_summaries (family_id, week_start, data) values (fa, current_date - 3, private.weekly_data(fa, now() - interval '7 days', now()));
    perform set_config('request.jwt.claims', cl_pb::text, true);
    execute 'set local role authenticated';
    select count(*) into n from public.weekly_summaries where family_id = fa;
    execute 'reset role';
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' | another family can''t read the weekly summary');
    perform set_config('request.jwt.claims', cl_pa::text, true);
    execute 'set local role authenticated';
    j := public.weekly_summary();
    execute 'reset role';
    r := r || ((case when j ? 'starter' and jsonb_array_length(j -> 'teens') >= 1 then 'PASS' else 'FAIL' end) || ' | the parent reads their week: each teen plus a conversation starter');
    r := r || ((case when private.make_weekly_summaries(false) = 0 or extract(dow from now() at time zone 'Australia/Sydney') = 0 then 'PASS' else 'FAIL' end) || ' | weekly summaries are only made on Sunday at 6 pm Sydney time');

    -- ------------------------------------------------ slow-open log
    select count(*) into n from public.app_errors;
    perform set_config('request.jwt.claims', cl_ta::text, true);
    execute 'set local role authenticated';
    perform public.log_slow_open(4000, 'garden', '0.9.0', '[]'::jsonb);
    -- fixed input (an id with an all-digit group, cut at 60 characters) so the check can't pass by luck
    perform public.log_slow_open(15000, 'garden', '0.9.0', jsonb_build_array(jsonb_build_object('t', 10, 'e', 'GET rpc/x someone@example.com 1234567 692a2ebc-5361-462a-9a0f-0123456789ab'),
      jsonb_build_object('t', 11, 'e', 'GET rest/v1/orders?teen_id=eq.' || gen_random_uuid() || '&x=' || gen_random_uuid())));
    execute 'reset role';
    select count(*) - n into n from public.app_errors;
    r := r || ((case when n = 1 then 'PASS' else 'FAIL' end) || ' | only opens over 10 s are logged');
    select details ->> 'steps' into e from public.app_errors order by created_at desc limit 1;
    r := r || ((case when e !~ '@example' and e !~ '1234567' and e !~* '[0-9a-f]{8}-' and e !~* '[0-9a-f]{6,}' then 'PASS' else 'FAIL' end) || ' | the timeline has no emails, numbers or ids');

    -- ------------------------------------------------ parent PIN check before money and approvals
    perform set_config('request.path', '/rpc/add_practice_money', true);
    perform set_config('request.jwt.claims', cl_pa::text, true);
    begin perform hooks.pre_request(); r := r || text 'PASS | no PIN set: nothing extra asked (as on the live app)';
    exception when others then r := r || text 'FAIL | no PIN set: nothing extra asked (as on the live app)'; end;
    insert into public.parent_pins (parent_id, family_id, device_id, pin_hash) values (pa, fa, 'rls13device000000001', 'x');
    begin perform hooks.pre_request(); r := r || text 'FAIL | PIN set, last log-in over 5 min ago: Add money refused';
    exception when others then r := r || ((case when sqlstate = '42501' then 'PASS' else 'FAIL' end) || ' | PIN set, last log-in over 5 min ago: Add money refused'); end;
    foreach e in array array['/rpc/decide_submission', '/rpc/approve_all', '/rpc/invest_now', '/rpc/approve_milestone', '/rpc/set_task_trusted'] loop
      perform set_config('request.path', e, true);
      begin perform hooks.pre_request(); r := r || ('FAIL | ' || e || ' is refused too');
      exception when others then r := r || ('PASS | ' || e || ' is refused too'); end;
    end loop;
    perform set_config('request.path', '/rpc/family_snapshot', true);
    begin perform hooks.pre_request(); r := r || text 'PASS | looking around (family_snapshot) never needs the PIN';
    exception when others then r := r || text 'FAIL | looking around (family_snapshot) never needs the PIN'; end;
    perform set_config('request.path', '/rpc/add_practice_money', true);
    insert into public.parent_unlocks (session_id, parent_id, device_id) values ((cl_pa ->> 'session_id')::uuid, pa, 'rls13device000000001');
    begin perform hooks.pre_request(); r := r || text 'PASS | after the PIN (this sign-in, last 5 min) Add money works';
    exception when others then r := r || text 'FAIL | after the PIN (this sign-in, last 5 min) Add money works'; end;
    cl_pa := cl_pa || jsonb_build_object('session_id', gen_random_uuid());
    insert into auth.sessions (id, user_id, created_at, updated_at) values ((cl_pa ->> 'session_id')::uuid, pa, now(), now());
    perform set_config('request.jwt.claims', cl_pa::text, true);
    begin perform hooks.pre_request(); r := r || text 'FAIL | an unlock on one sign-in doesn''t open another';
    exception when others then r := r || text 'PASS | an unlock on one sign-in doesn''t open another'; end;
    -- settings (migration 039): family, parent and teen changes need the PIN; reading them and tasks don't
    perform set_config('request.method', 'PATCH', true);
    foreach e in array array['/families', '/parents', '/teens'] loop
      perform set_config('request.path', e, true);
      begin perform hooks.pre_request(); r := r || ('FAIL | settings: changing ' || e || ' needs the PIN');
      exception when others then r := r || ('PASS | settings: changing ' || e || ' needs the PIN'); end;
    end loop;
    perform set_config('request.method', 'GET', true);
    begin perform hooks.pre_request(); r := r || text 'PASS | reading settings never needs the PIN';
    exception when others then r := r || text 'FAIL | reading settings never needs the PIN'; end;
    perform set_config('request.path', '/tasks', true);
    perform set_config('request.method', 'POST', true);
    begin perform hooks.pre_request(); r := r || text 'PASS | adding a task doesn''t need the PIN';
    exception when others then r := r || text 'FAIL | adding a task doesn''t need the PIN'; end;
    perform set_config('request.path', '/rpc/add_practice_money', true);
    perform set_config('request.jwt.claims', cl_pa::text, true);
    update public.parent_pins set disabled_at = now() where parent_id = pa;
    begin perform hooks.pre_request(); r := r || text 'FAIL | a PIN switched off after 5 wrong tries opens nothing';
    exception when others then r := r || text 'PASS | a PIN switched off after 5 wrong tries opens nothing'; end;
    perform set_config('request.jwt.claims', (cl_pa || jsonb_build_object('amr', jsonb_build_array(jsonb_build_object('method', 'totp', 'timestamp', fresh))))::text, true);
    begin perform hooks.pre_request(); r := r || text 'PASS | a full log-in (authenticator code) in the last 5 min works';
    exception when others then r := r || text 'FAIL | a full log-in (authenticator code) in the last 5 min works'; end;
    perform set_config('request.jwt.claims', cl_pb::text, true);
    begin perform hooks.pre_request(); r := r || text 'PASS | another parent without a PIN is never asked';
    exception when others then r := r || text 'FAIL | another parent without a PIN is never asked'; end;
    perform set_config('request.jwt.claims', cl_ta::text, true);
    begin perform hooks.pre_request(); r := r || text 'PASS | teens are never asked for the parent PIN';
    exception when others then r := r || text 'FAIL | teens are never asked for the parent PIN'; end;
    select count(*) into n from pg_roles where rolname = 'authenticator' and rolconfig::text ~ 'pgrst.db_pre_request=hooks.pre_request';
    r := r || ((case when n = 1 then 'PASS' else 'FAIL' end) || ' | the check is switched on for the API (pgrst.db_pre_request)');

    raise exception 'stage13_rollback';
  exception when others then if sqlerrm <> 'stage13_rollback' then r := r || ('ERROR | ' || sqlerrm); end if;
  end;
  execute 'reset role';
  return query select unnest(r);
end $$;

select * from pg_temp.run_stage13_tests();
