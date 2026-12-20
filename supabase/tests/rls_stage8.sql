-- Stage 8 checks: the one-call snapshots, the general-information tick and the quiz check
-- keep each family's data to itself.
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

create or replace function pg_temp.res(ok boolean, name text)
returns text language sql as $$ select (case when ok then 'PASS' else 'FAIL' end) || ' | ' || name $$;

create or replace function pg_temp.run_stage8_tests()
returns table (result text) language plpgsql as $$
declare
  r text[] := '{}';
  pa uuid := gen_random_uuid(); pb uuid := gen_random_uuid(); ta uuid := gen_random_uuid();
  fa uuid; fb uuid; c_pa jsonb; c_pb jsonb; c_ta jsonb; j jsonb; s text;
begin
  begin
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
      (pa, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 's8-a-' || pa || '@example.com', '', '{"provider":"email","test_account":true}', '{"family_name":"S8 Family A","display_name":"Sam","consent":"true"}', now(), now()),
      (pb, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 's8-b-' || pb || '@example.com', '', '{"provider":"email","test_account":true}', '{"family_name":"S8 Family B","display_name":"Bea","consent":"true"}', now(), now());
    select (raw_app_meta_data ->> 'family_id')::uuid into fa from auth.users where id = pa;
    select (raw_app_meta_data ->> 'family_id')::uuid into fb from auth.users where id = pb;
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
      (ta, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ta || '@teens.invalid', '', jsonb_build_object('role','teen','family_id',fa), '{}', now(), now());
    insert into public.teens (id, family_id, nickname, age_band, avatar, username, consent_at) values (ta, fa, 'Mia', 14, 'koala', 's8test_a1', now());
    c_pa := jsonb_build_object('sub', pa, 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role','parent','family_id',fa));
    c_pb := jsonb_build_object('sub', pb, 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role','parent','family_id',fb));
    c_ta := jsonb_build_object('sub', ta, 'role', 'authenticated', 'aal', 'aal1', 'app_metadata', jsonb_build_object('role','teen','family_id',fa));

    perform pg_temp.as_user(c_pa);
    j := public.family_snapshot();
    r := r || pg_temp.res(jsonb_array_length(j -> 'teens') = 1, 'family_snapshot: parent A sees their 1 teen');
    perform pg_temp.as_user(c_pb);
    j := public.family_snapshot();
    s := j::text;
    r := r || pg_temp.res(jsonb_array_length(j -> 'teens') = 0 and position('s8test_a1' in s) = 0 and position(ta::text in s) = 0, 'family_snapshot: parent B sees nothing of family A');
    j := public.invest_snapshot();
    r := r || pg_temp.res(position(ta::text in j::text) = 0, 'invest_snapshot: parent B sees nothing of family A');
    perform public.ack_general_info();
    perform pg_temp.as_user(c_pa);
    j := public.family_snapshot();
    r := r || pg_temp.res(j ->> 'general_info_ack_at' is null, 'ack by parent B does not mark parent A');
    perform pg_temp.as_user(c_ta);
    j := public.family_snapshot();
    r := r || pg_temp.res(jsonb_array_length(j -> 'teens') = 1, 'family_snapshot: teen sees their family');
    begin
      update public.parents set general_info_ack_at = now() where id = pa;
      r := r || pg_temp.res(not found, 'teen cannot set the parent ack (no rows changed)');
    exception when insufficient_privilege then r := r || text 'PASS | teen cannot set the parent ack';
    end;
    perform pg_temp.as_user(null);
    begin
      perform public.family_snapshot();
      r := r || text 'FAIL | anon must not call family_snapshot';
    exception when insufficient_privilege then r := r || text 'PASS | anonymous cannot call family_snapshot';
    end;
    begin
      perform public.etf_quotes();
      r := r || text 'FAIL | anon must not call etf_quotes';
    exception when insufficient_privilege then r := r || text 'PASS | anonymous cannot call etf_quotes';
    end;
    begin
      perform public.check_answer('m1', 'm1-q01', 0);
      r := r || text 'FAIL | anon must not call check_answer';
    exception when insufficient_privilege then r := r || text 'PASS | anonymous cannot call check_answer';
    end;
    raise exception 'stage8_tests_rollback';
  exception when others then
    if sqlerrm <> 'stage8_tests_rollback' then r := r || ('ERROR | ' || sqlerrm); end if;
  end;
  execute 'reset role';
  return query select unnest(r);
end $$;

select * from pg_temp.run_stage8_tests();
