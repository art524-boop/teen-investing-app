-- Stage 13b audit: RLS test for public.module_attempts (the one table without its own test).
-- Uses two made-up test families (e2e-parent-…@example.com); everything is rolled back.
-- Run: paste into the SQL editor (or execute_sql); expect every row to start with PASS.
create or replace function pg_temp.run_module_attempts_tests() returns table(result text) language plpgsql as $$
declare
  r text[] := '{}'; n int; e text;
  pa uuid; fa uuid; ta uuid; pb uuid; fb uuid; tb uuid; ida public.module_attempts.id%type; idb public.module_attempts.id%type; m text;
  cl_pa jsonb; cl_pb jsonb; cl_ta jsonb; cl_tb jsonb;
begin
  begin
    select p.id, p.family_id, t.id into pa, fa, ta from public.parents p join auth.users u on u.id = p.id join public.teens t on t.family_id = p.family_id
     where u.email ilike 'e2e-parent-%@example.com' limit 1;
    select p.id, p.family_id, t.id into pb, fb, tb from public.parents p join auth.users u on u.id = p.id join public.teens t on t.family_id = p.family_id
     where u.email ilike 'e2e-parent-%@example.com' and p.family_id <> fa limit 1;
    if pa is null or pb is null then raise exception 'needs two made-up test families with a teen each'; end if;
    select id into m from public.modules order by id limit 1;
    insert into public.module_attempts (teen_id, family_id, module_id, score, answers) values (ta, fa, m, 8, '[]') returning id into ida;
    insert into public.module_attempts (teen_id, family_id, module_id, score, answers) values (tb, fb, m, 6, '[]') returning id into idb;
    cl_pa := jsonb_build_object('sub', pa, 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role', 'parent', 'family_id', fa));
    cl_pb := jsonb_build_object('sub', pb, 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role', 'parent', 'family_id', fb));
    cl_ta := jsonb_build_object('sub', ta, 'role', 'authenticated', 'app_metadata', jsonb_build_object('role', 'teen', 'family_id', fa));
    cl_tb := jsonb_build_object('sub', tb, 'role', 'authenticated', 'app_metadata', jsonb_build_object('role', 'teen', 'family_id', fb));

    perform set_config('request.jwt.claims', cl_pa::text, true);
    execute 'set local role authenticated';
    select count(*) into n from public.module_attempts where id = ida;
    r := r || ((case when n = 1 then 'PASS' else 'FAIL' end) || ' | a parent sees their own teen''s quiz attempt');
    select count(*) into n from public.module_attempts where id = idb;
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' | a parent from family A can''t see family B''s attempts');
    execute 'reset role';

    perform set_config('request.jwt.claims', (cl_pa || jsonb_build_object('aal', 'aal1'))::text, true);
    execute 'set local role authenticated';
    select count(*) into n from public.module_attempts where id = ida;
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' | a parent who hasn''t entered the authenticator code sees nothing');
    execute 'reset role';

    perform set_config('request.jwt.claims', cl_ta::text, true);
    execute 'set local role authenticated';
    select count(*) into n from public.module_attempts where id = ida;
    r := r || ((case when n = 1 then 'PASS' else 'FAIL' end) || ' | a teen sees their own attempts');
    select count(*) into n from public.module_attempts where id = idb;
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' | a teen can''t see another family''s attempts');
    begin
      insert into public.module_attempts (teen_id, family_id, module_id, score, answers) values (ta, fa, m, 10, '[]');
      r := r || text 'FAIL | a teen can''t write a quiz score directly';
    exception when insufficient_privilege then r := r || text 'PASS | a teen can''t write a quiz score directly'; end;
    begin
      update public.module_attempts set score = 10 where id = ida;
      get diagnostics n = row_count;
      r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' | a teen can''t change a score');
    exception when insufficient_privilege then r := r || text 'PASS | a teen can''t change a score'; end;
    begin
      delete from public.module_attempts where id = ida;
      get diagnostics n = row_count;
      r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' | a teen can''t delete an attempt');
    exception when insufficient_privilege then r := r || text 'PASS | a teen can''t delete an attempt'; end;
    execute 'reset role';

    perform set_config('request.jwt.claims', cl_pb::text, true);
    execute 'set local role authenticated';
    begin
      update public.module_attempts set score = 0 where id = idb;
      get diagnostics n = row_count;
      r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' | a parent can''t change a score either (server only)');
    exception when insufficient_privilege then r := r || text 'PASS | a parent can''t change a score either (server only)'; end;
    execute 'reset role';

    perform set_config('request.jwt.claims', '', true);
    execute 'set local role anon';
    begin
      select count(*) into n from public.module_attempts;
      r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' | signed out: nothing');
    exception when insufficient_privilege then r := r || text 'PASS | signed out: nothing'; end;
    execute 'reset role';

    raise exception 'module_attempts_rollback';
  exception when others then
    if sqlerrm <> 'module_attempts_rollback' then execute 'reset role'; r := r || ('ERROR | ' || sqlerrm); end if;
  end;
  return query select unnest(r);
end $$;

select count(*) filter (where result like 'PASS%') as pass, count(*) as total,
       string_agg(result, ' ;; ') filter (where result not like 'PASS%') as problems
  from pg_temp.run_module_attempts_tests() as t(result);
