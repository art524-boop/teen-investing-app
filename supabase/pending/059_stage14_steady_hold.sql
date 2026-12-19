-- PENDING: not applied yet. Waits for Yesh to approve the Supabase prompt; then it moves to supabase/migrations/ with its version.
-- Stage 14, go-live review round 2. Additive and harmless to live 0.9.1 (the hold only applies
-- once deposits_only is on, which happens at go-live).
--
-- 1. The steady plan's daily job holds a teen's steady-plan money (pending deposit, no cash, no
--    auto-invest) until the family is verified AND that teen's account is open (legal details and
--    tax file number choice saved), the same rule as every other deposit since migration 057.
-- 2. private.delete_test_families() (run by hand to tidy up) only removes families the server
--    flagged as test families, never a family just because it's named "E2E…".
do $$
declare v_def text; v_new text;
begin
  v_def := pg_get_functiondef('private.steady_tick()'::regprocedure);
  v_new := replace(v_def,
    'v_hold := coalesce(private.setting(''deposits_only''), 0) = 1 and not private.family_verified(p.family_id);',
    'v_hold := coalesce(private.setting(''deposits_only''), 0) = 1'
      || ' and (not private.family_verified(p.family_id) or not private.teen_account_open(p.teen_id));');
  if v_new = v_def then raise exception 'steady_tick: hold rule not found'; end if;
  execute v_new;
end $$;

create or replace function private.delete_test_families()
returns integer language plpgsql security definer set search_path = '' as $$
declare f record; n integer := 0;
begin
  for f in select id from public.families
            where name like 'E2E%' and not is_demo and private.is_test_family(id) loop
    perform private.delete_family(f.id);
    n := n + 1;
  end loop;
  -- test parents whose family is already gone (only the server-flagged made-up ones)
  perform set_config('app.deleting_family', 'on', true);
  delete from auth.users u
   where u.email like 'e2e-parent-%@example.com' and u.raw_app_meta_data ->> 'test_account' = 'true'
     and not exists (select 1 from public.parents p where p.id = u.id);
  return n;
end $$;
revoke all on function private.delete_test_families() from public, anon, authenticated;
