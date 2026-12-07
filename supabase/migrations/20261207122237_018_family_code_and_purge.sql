-- Stage 6 pre-merge decisions.
-- 1. Owner screen: feedback shows a short family code instead of the family name.
--    The code is the first 6 characters of an MD5 of the family id, so the owners can tell
--    which family sent several notes (and match it in the database for support) without
--    seeing the family's name on screen. The demo family shows "DEMO".
-- 2. Wrong invite/demo code records (keys are an IP address or a device id) are deleted
--    24 hours after the wrong code, by a scheduled job every 15 minutes.

create or replace function private.family_code(p_family uuid)
returns text language sql immutable set search_path = '' as $$
  select upper(left(md5(p_family::text), 6))
$$;
revoke all on function private.family_code(uuid) from public, anon, authenticated;

create or replace function public.owner_feedback()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_owner();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', fb.id, 'screen', fb.screen, 'text', fb.text, 'created_at', fb.created_at, 'done_at', fb.done_at,
      'from', case when p.id is not null then 'parent' when t.id is not null then 'teen' else 'signed out' end,
      'family_code', case when f.is_demo then 'DEMO' when f.id is not null then private.family_code(f.id) end)
      order by fb.done_at nulls first, fb.created_at desc)
    from public.feedback fb
    left join public.parents p on p.id = fb.user_id
    left join public.teens t on t.id = fb.user_id
    left join public.families f on f.id = coalesce(p.family_id, t.family_id)), '[]'::jsonb);
end $$;

-- Wrong-code records: a failure row is kept 24 hours; a block row (15 minutes long) is
-- removed 24 hours after the wrong code that caused it (block end + 23 h 45 min).
create or replace function private.purge_join_records()
returns integer language plpgsql security definer set search_path = '' as $$
declare a integer; b integer;
begin
  delete from private.join_failures where failed_at < now() - interval '24 hours';
  get diagnostics a = row_count;
  delete from private.join_blocks where blocked_until < now() - interval '23 hours 45 minutes';
  get diagnostics b = row_count;
  return a + b;
end $$;
revoke all on function private.purge_join_records() from public, anon, authenticated;

select cron.unschedule('purge-join-records') where exists (select 1 from cron.job where jobname = 'purge-join-records');
select cron.schedule('purge-join-records', '7,22,37,52 * * * *', 'select private.purge_join_records()');
