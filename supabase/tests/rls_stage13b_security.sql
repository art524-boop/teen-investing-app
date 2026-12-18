-- Stage 13b security tidy-ups (migrations 046, 047). Runs inside one transaction and rolls back.
-- Needs one made-up test parent (e2e-parent-...@example.com). Prints PASS/FAIL lines.
create or replace function pg_temp.run_13b_security_tests() returns table(result text) language plpgsql as $$
declare
  r text[] := '{}'; n int; v int; pa uuid; fa uuid; pid uuid; d timestamptz;
begin
  begin
    -- Signed-in users can't run the server-only helpers or the PIN counter.
    r := r || ((case when not has_function_privilege('authenticated', 'private.weekly_data(uuid,timestamptz,timestamptz)', 'execute')
                      and not has_function_privilege('authenticated', 'private.push_enqueue(uuid,uuid,text,text,text,text,text)', 'execute')
                      and not has_function_privilege('authenticated', 'private.push_parents(uuid,text,text,text,text,text)', 'execute')
                      and not has_function_privilege('authenticated', 'private.make_weekly_summaries(boolean)', 'execute')
                      and not has_function_privilege('authenticated', 'private.parent_unlocked()', 'execute')
                      and not has_function_privilege('anon', 'private.weekly_data(uuid,timestamptz,timestamptz)', 'execute')
                 then 'PASS' else 'FAIL' end) || ' | server-only helpers can''t be run by signed-in or signed-out users');
    r := r || ((case when not has_function_privilege('authenticated', 'public.svc_parent_pin_begin(uuid)', 'execute')
                      and not has_function_privilege('anon', 'public.svc_parent_pin_end(uuid,boolean)', 'execute')
                      and has_function_privilege('service_role', 'public.svc_parent_pin_begin(uuid)', 'execute')
                 then 'PASS' else 'FAIL' end) || ' | only the server can use the PIN try counter');
    select count(*) into n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
     where s.nspname = 'public' and has_function_privilege('public', p.oid, 'execute') and p.prosecdef;
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' | no public SECURITY DEFINER function is open to PUBLIC (' || n || ')');

    -- GraphQL is refused at the request hook.
    perform set_config('request.path', '/rpc/graphql', true);
    begin
      perform hooks.pre_request();
      r := r || text 'FAIL | GraphQL requests are refused';
    exception when insufficient_privilege then
      r := r || ((case when sqlerrm like 'GraphQL is switched off%' then 'PASS' else 'FAIL' end) || ' | GraphQL requests are refused');
    end;
    perform set_config('request.path', '/rest/v1/etfs', true);
    perform hooks.pre_request();
    r := r || text 'PASS | ordinary requests still go through the hook';

    -- The PIN try counter.
    select p.id, p.family_id into pa, fa from public.parents p join auth.users u on u.id = p.id
     where u.email ilike 'e2e-parent-%@example.com' limit 1;
    if pa is null then raise exception 'needs a made-up test parent'; end if;
    insert into public.parent_pins (parent_id, family_id, device_id, pin_hash, failures)
    values (pa, fa, 'rls-test-device-0000', repeat('0', 64), 0) returning id into pid;
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

    v := public.svc_parent_pin_begin(pid);
    n := public.svc_parent_pin_end(pid, true);
    r := r || ((case when v = 1 and n = 0 then 'PASS' else 'FAIL' end) || ' | a right PIN clears the count');

    for i in 1..5 loop v := public.svc_parent_pin_begin(pid); end loop;  -- 5 tries in flight at once
    r := r || ((case when v = 5 and public.svc_parent_pin_begin(pid) is null then 'PASS' else 'FAIL' end)
               || ' | a 6th try at the same time gets no slot');
    n := public.svc_parent_pin_end(pid, false);
    select disabled_at into d from public.parent_pins where id = pid;
    r := r || ((case when n = 5 and d is not null then 'PASS' else 'FAIL' end) || ' | the 5th wrong PIN switches the PIN off');
    n := public.svc_parent_pin_end(pid, false);
    select disabled_at into d from public.parent_pins where id = pid;
    r := r || ((case when d is not null then 'PASS' else 'FAIL' end) || ' | a later wrong try never switches it back on');
    r := r || ((case when public.svc_parent_pin_end(pid, true) is null and public.svc_parent_pin_begin(pid) is null
                 then 'PASS' else 'FAIL' end) || ' | once off, even the right PIN is refused');

    perform set_config('request.jwt.claims', '{"role":"authenticated"}', true);
    begin
      perform public.svc_parent_pin_begin(pid);
      r := r || text 'FAIL | the counter refuses non-server callers';
    exception when others then r := r || text 'PASS | the counter refuses non-server callers'; end;

    raise exception 'sec13b_rollback';
  exception when others then
    if sqlerrm <> 'sec13b_rollback' then r := r || ('ERROR | ' || sqlerrm); end if;
  end;
  return query select unnest(r);
end $$;

select count(*) filter (where result like 'PASS%') as pass, count(*) as total,
       string_agg(result, ' ;; ') filter (where result not like 'PASS%') as problems
  from pg_temp.run_13b_security_tests() as t(result);
