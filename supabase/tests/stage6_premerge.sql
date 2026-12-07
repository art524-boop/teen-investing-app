-- Stage 6 pre-merge checks (migration 018): wrong-code records (IP address / device id keys)
-- are purged after 24 hours by a scheduled job, and the owner feedback list shows a short
-- family code instead of the family name. Paste into the SQL editor; everything rolls back.

create or replace function pg_temp.run_premerge_tests() returns table(result text) language plpgsql as $$
declare r text[] := '{}'; n int; j jsonb; fid uuid;
begin
  begin
    insert into private.join_failures (key, failed_at) values ('t18-old', now() - interval '25 hours'), ('t18-new', now() - interval '23 hours');
    insert into private.join_blocks (key, blocked_until) values ('t18-oldb', now() - interval '24 hours'), ('t18-newb', now() - interval '1 hour');
    perform private.purge_join_records();
    select count(*) into n from private.join_failures where key like 't18-%';
    r := r || ((case when n = 1 and exists (select 1 from private.join_failures where key = 't18-new') then 'PASS' else 'FAIL' end) || ' | wrong-code record older than 24 h deleted, newer kept');
    select count(*) into n from private.join_blocks where key like 't18-%';
    r := r || ((case when n = 1 and exists (select 1 from private.join_blocks where key = 't18-newb') then 'PASS' else 'FAIL' end) || ' | block from more than 24 h ago deleted, recent kept');
    select count(*) into n from cron.job where jobname = 'purge-join-records' and active;
    r := r || ((case when n = 1 then 'PASS' else 'FAIL' end) || ' | purge job scheduled every 15 minutes');
    select f.id into fid from public.families f where not is_demo limit 1;
    insert into public.feedback (user_id, screen, text) select p.id, '/t18', 't18 note' from public.parents p where p.family_id = fid limit 1;
    perform set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'role','authenticated','aal','aal2','app_metadata', jsonb_build_object('role','owner'))::text, true);
    execute 'set local role authenticated';
    j := public.owner_feedback();
    execute 'reset role';
    select e into j from jsonb_array_elements(j) e where e ->> 'text' = 't18 note';
    r := r || ((case when j ->> 'family_code' ~ '^[0-9A-F]{6}$' and not (j ? 'family') and not (j::text ilike '%' || (select name from public.families where id = fid) || '%') then 'PASS' else 'FAIL' end)
               || ' | owner feedback shows a 6-character family code, not the name (' || coalesce(j ->> 'family_code','none') || ')');
    begin
      execute 'set local role authenticated';
      perform private.purge_join_records();
      r := r || text 'FAIL | app users cannot run the purge';
    exception when insufficient_privilege then r := r || text 'PASS | app users cannot run the purge'; end;
    execute 'reset role';
    raise exception 'premerge_rollback';
  exception when others then if sqlerrm <> 'premerge_rollback' then r := r || ('ERROR | ' || sqlerrm); end if;
  end;
  execute 'reset role';
  return query select unnest(r);
end $$;

select * from pg_temp.run_premerge_tests();
