-- Stage 11 checks: garden layout and notes stay in their family, only the teen arranges their
-- garden (and only with unlocked items in spots that fit), only parents leave notes, the weather
-- scene is added without changing the old weather field, the practice wallet has no limit, and
-- the private demo copies are server-only.
--
-- Run: paste into the Supabase SQL editor (or the MCP execute_sql tool). Builds two test
-- families, checks every rule, then rolls everything back. Every row should start with PASS.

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

create or replace function pg_temp.run_stage11_tests()
returns table (result text) language plpgsql as $$
declare
  r text[] := '{}';
  pa uuid := gen_random_uuid(); pb uuid := gen_random_uuid(); ta uuid := gen_random_uuid();
  fa uuid; fb uuid; c_pa jsonb; c_pb jsonb; c_ta jsonb; j jsonb; n integer; x numeric; note uuid;
begin
  begin
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
      (pa, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 's11-a-' || pa || '@example.com', '', '{"provider":"email","test_account":true}', '{"family_name":"E2E S11 A","display_name":"Sam","consent":"true"}', now(), now()),
      (pb, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 's11-b-' || pb || '@example.com', '', '{"provider":"email","test_account":true}', '{"family_name":"E2E S11 B","display_name":"Bea","consent":"true"}', now(), now());
    select (raw_app_meta_data ->> 'family_id')::uuid into fa from auth.users where id = pa;
    select (raw_app_meta_data ->> 'family_id')::uuid into fb from auth.users where id = pb;
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
      (ta, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ta || '@teens.invalid', '', jsonb_build_object('role','teen','family_id',fa), '{}', now(), now());
    insert into public.teens (id, family_id, nickname, age_band, avatar, username, consent_at) values (ta, fa, 'Mia', 14, 'koala', 's11test_a1', now());
    if not exists (select 1 from public.wallets where teen_id = ta) then perform private.setup_invest_for_teen(ta); end if;
    c_pa := jsonb_build_object('sub', pa, 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role','parent','family_id',fa));
    c_pb := jsonb_build_object('sub', pb, 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role','parent','family_id',fb));
    c_ta := jsonb_build_object('sub', ta, 'role', 'authenticated', 'aal', 'aal1', 'app_metadata', jsonb_build_object('role','teen','family_id',fa));

    -- ------------------------------------------------------------ no practice wallet limit
    r := r || pg_temp.res(not exists (select 1 from public.app_settings where key = 'practice_wallet_max'), 'the practice_wallet_max setting is gone');
    perform pg_temp.as_user(c_pa);
    perform pg_temp.add_money(ta, 20000);
    perform pg_temp.add_money(ta, 250000.50);
    select free_cash into x from public.wallets where teen_id = ta;
    r := r || pg_temp.res(x = 270000.50, 'no wallet limit: $270,000.50 added in two goes ($' || x || ')');
    begin
      perform pg_temp.add_money(ta, 99999999999);
      r := r || text 'FAIL | an impossibly big amount is refused';
    exception when raise_exception then r := r || pg_temp.res(sqlerrm like '%too big%', 'an impossibly big amount is refused kindly: "' || sqlerrm || '"'); end;
    perform pg_temp.as_user(c_ta);
    begin
      perform public.add_practice_money(ta, 100);
      r := r || text 'FAIL | teen cannot add practice money';
    exception when insufficient_privilege or raise_exception then r := r || text 'PASS | teen cannot add practice money'; end;

    -- ------------------------------------------------------------ garden layout
    perform pg_temp.as_user(c_pa);
    begin
      perform public.save_garden('Dad''s garden');
      r := r || text 'FAIL | parent cannot arrange the teen''s garden';
    exception when insufficient_privilege then r := r || text 'PASS | parent cannot arrange the teen''s garden'; end;
    perform pg_temp.as_user(c_ta);
    j := public.save_garden('  Mia''s patch  ', null, null, true);
    r := r || pg_temp.res(j ->> 'name' = 'Mia''s patch' and j ->> 'fence' = 'rustic' and (j ->> 'sounds')::boolean, 'teen saves a name and sounds switch');
    j := public.save_garden(null, null, '{}'::jsonb, null);
    r := r || pg_temp.res(j ->> 'name' = 'Mia''s patch' and (j ->> 'sounds')::boolean, 'null arguments keep what is saved');
    begin
      perform public.save_garden(null, null, '{"birdbath":"S2"}');
      r := r || text 'FAIL | a locked item cannot be placed';
    exception when raise_exception then r := r || pg_temp.res(sqlerrm like '%unlocked%', 'a locked item cannot be placed'); end;
    begin
      perform public.save_garden(null, 'picket');
      r := r || text 'FAIL | a locked fence cannot be chosen';
    exception when raise_exception then r := r || pg_temp.res(sqlerrm like '%unlocked%', 'a locked fence cannot be chosen'); end;
    begin
      perform public.save_garden(null, null, '{"swimming_pool":"L1"}');
      r := r || text 'FAIL | unknown items are refused';
    exception when raise_exception then r := r || text 'PASS | unknown items are refused'; end;
    -- finish topic 1 (as the server would), then the bird bath unlocks
    perform pg_temp.as_admin();
    insert into public.module_progress (teen_id, module_id, attempts, best_score, last_score, passed_at, credit_status, updated_at)
    select ta, mo.id, 1, 9, 9, now(), 'given', now() from public.modules mo join public.topics t on t.id = mo.topic_id where t.sort_order = 1;
    perform pg_temp.as_user(c_ta);
    j := public.save_garden(null, null, '{"birdbath":"S5"}');
    r := r || pg_temp.res(j -> 'layout' ->> 'birdbath' = 'S5', 'after finishing topic 1 the bird bath can move to a small spot');
    begin
      perform public.save_garden(null, null, '{"birdbath":"L1"}');
      r := r || text 'FAIL | a small item cannot go in a large spot';
    exception when raise_exception then r := r || pg_temp.res(sqlerrm like '%fit%', 'a small item cannot go in a large spot'); end;
    begin
      perform public.save_garden(null, null, '{"birdbath":"S9"}');
      r := r || text 'FAIL | unknown spots are refused';
    exception when raise_exception then r := r || text 'PASS | unknown spots are refused'; end;
    begin
      update public.garden_layout set fence = 'hedge' where teen_id = ta;
      r := r || pg_temp.res(not found, 'teen cannot update garden_layout directly (no rows changed)');
    exception when insufficient_privilege then r := r || text 'PASS | teen cannot update garden_layout directly'; end;
    begin
      insert into public.garden_notes (family_id, teen_id, body) values (fa, ta, 'hi');
      r := r || text 'FAIL | teen cannot insert garden_notes directly';
    exception when insufficient_privilege then r := r || text 'PASS | teen cannot insert garden_notes directly'; end;

    -- ------------------------------------------------------------ garden notes
    begin
      perform public.post_garden_note(ta, 'From me');
      r := r || text 'FAIL | teen cannot post a parent note';
    exception when insufficient_privilege or raise_exception then r := r || text 'PASS | teen cannot post a parent note'; end;
    perform pg_temp.as_user(c_pb);
    begin
      perform public.post_garden_note(ta, 'Hello from family B');
      r := r || text 'FAIL | family B cannot leave a note for family A''s teen';
    exception when insufficient_privilege then r := r || text 'PASS | family B cannot leave a note for family A''s teen'; end;
    perform pg_temp.as_user(c_pa);
    begin
      perform public.post_garden_note(ta, repeat('x', 141));
      r := r || text 'FAIL | notes are at most 140 characters';
    exception when raise_exception then r := r || text 'PASS | notes are at most 140 characters'; end;
    j := public.post_garden_note(ta, 'Nice work on the bird bath!');
    note := (j ->> 'id')::uuid;
    r := r || pg_temp.res(j ->> 'author' = pa::text, 'parent A leaves a note for their teen');
    perform pg_temp.as_user(c_ta);
    j := public.react_garden_note(note, 'heart');
    r := r || pg_temp.res(j ->> 'reaction' = 'heart', 'teen reacts with a heart');
    begin
      perform public.react_garden_note(note, 'skull');
      r := r || text 'FAIL | only the listed reactions';
    exception when raise_exception then r := r || text 'PASS | only the listed reactions'; end;
    j := public.garden_home(ta);
    r := r || pg_temp.res(jsonb_array_length(j -> 'notes') = 1 and j -> 'notes' -> 0 ->> 'from' = 'Sam' and j -> 'layout' ->> 'name' = 'Mia''s patch'
                          and j ->> 'scene' in ('sun','part','cloud','rain','rainbow') and j -> 'unlocks' ? 'birdbath',
                          'garden_home: teen sees their note, layout, scene and unlocks');
    perform pg_temp.as_user(c_pa);
    select count(*) into n from public.garden_notes where teen_id = ta;
    r := r || pg_temp.res(n = 1, 'parent A reads their teen''s notes');
    select count(*) into n from public.garden_layout where teen_id = ta;
    r := r || pg_temp.res(n = 1, 'parent A reads their teen''s garden layout');
    perform pg_temp.as_user(c_pb);
    select count(*) into n from public.garden_notes;
    r := r || pg_temp.res(n = 0, 'parent B reads no notes from family A');
    select count(*) into n from public.garden_layout;
    r := r || pg_temp.res(n = 0, 'parent B reads no garden layouts from family A');
    begin
      perform public.garden_home(ta);
      r := r || text 'FAIL | parent B cannot open family A''s garden_home';
    exception when insufficient_privilege then r := r || text 'PASS | parent B cannot open family A''s garden_home'; end;
    begin
      perform public.react_garden_note(note, 'smile');
      r := r || text 'FAIL | parent cannot react as the teen';
    exception when insufficient_privilege then r := r || text 'PASS | parent cannot react as the teen'; end;
    begin
      perform public.delete_garden_note(note);
      r := r || text 'FAIL | parent B cannot delete family A''s note';
    exception when raise_exception then r := r || text 'PASS | parent B cannot delete family A''s note'; end;
    perform pg_temp.as_user(c_pa);
    perform public.delete_garden_note(note);
    select count(*) into n from public.garden_notes where teen_id = ta;
    r := r || pg_temp.res(n = 0, 'parent A takes back their note');

    -- ------------------------------------------------------------ weather scene
    j := public.month_weather(ta, null);
    r := r || pg_temp.res(j ->> 'weather' in ('sun','part','cloud') and j ->> 'scene' in ('sun','part','cloud','rain','rainbow') and j ? 'scene_line',
                          'month_weather keeps the 3 old values and adds scene + scene_line');

    -- ------------------------------------------------------------ anonymous and server-only
    perform pg_temp.as_user(null);
    begin
      perform public.garden_home(ta);
      r := r || text 'FAIL | anonymous cannot call garden_home';
    exception when insufficient_privilege then r := r || text 'PASS | anonymous cannot call garden_home'; end;
    begin
      perform count(*) from public.garden_notes;
      r := r || text 'FAIL | anonymous cannot read garden_notes';
    exception when insufficient_privilege then r := r || text 'PASS | anonymous cannot read garden_notes'; end;
    perform pg_temp.as_user(c_pa);
    begin
      perform public.svc_demo_code('x');
      r := r || text 'FAIL | parents cannot call svc_demo_code';
    exception when insufficient_privilege then r := r || text 'PASS | parents cannot call the demo service functions'; end;
    begin
      perform public.svc_demo_visit_get('x');
      r := r || text 'FAIL | parents cannot call svc_demo_visit_get';
    exception when insufficient_privilege then r := r || text 'PASS | parents cannot read demo copies'; end;
    begin
      perform count(*) from private.demo_visits;
      r := r || text 'FAIL | parents cannot read private.demo_visits';
    exception when insufficient_privilege then r := r || text 'PASS | parents cannot read private.demo_visits'; end;
    perform pg_temp.as_admin();
    r := r || pg_temp.res(exists (select 1 from cron.job where jobname = 'purge-demo-visits'), 'hourly job deletes demo copies after 24 hours');
    raise exception 'stage11_tests_rollback';
  exception when others then
    if sqlerrm <> 'stage11_tests_rollback' then r := r || ('ERROR | ' || sqlerrm); end if;
  end;
  execute 'reset role';
  return query select unnest(r);
end $$;

select * from pg_temp.run_stage11_tests();
