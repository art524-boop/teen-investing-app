-- Stage 14 GO-LIVE ONLY. Apply this only after Yesh says "go live" for Stage 14 and the 0.10.0
-- app is deployed to the live site. Not applied while the PR is open (the live 0.9.1 app still
-- adds money with add_practice_money and signs parents up without a code).
-- To put everything back, run stage14_golive_undo.sql.
--
-- 1. Sign-up needs an invite code (demo parents made by the demo-login server function still get in).
-- 2. Money only arrives through deposits: steady-plan deposits wait for a verified account.
-- 3. The old way of adding money is locked: add_practice_money refuses every call with a clear
--    message. Signed-in phones can still call it, so an old app shows "Please update the app"
--    rather than "permission denied". The demo adds its money with private.server_add_money.
--
-- All in one transaction: if any step fails, nothing changes.
begin;

-- Stops here if the Stage 14 migrations this depends on (057, 058, 059) are missing.
do $$
begin
  if to_regprocedure('private.server_add_money(uuid, numeric, text)') is null then
    raise exception 'Migration 057 is missing: apply it first.';
  end if;
  if to_regclass('private.demo_signup_allow') is null then
    raise exception 'Migration 058 is missing: apply it first.';
  end if;
  -- On a new copy, Stage 15's 062 has already moved this check into private.steady_plan_run().
  if position('teen_account_open' in pg_get_functiondef('private.steady_tick()'::regprocedure)) = 0
     and to_regprocedure('private.steady_plan_run(uuid)') is null then
    raise exception 'Migration 059 is missing: apply it first.';
  end if;
  if position('add_practice_money' in pg_get_functiondef('private.demo_story(uuid, uuid, uuid)'::regprocedure)) > 0 then
    raise exception 'The demo story still calls add_practice_money.';
  end if;
end $$;

update public.app_settings set value = 1 where key in ('signup_requires_code', 'deposits_only');

create or replace function public.add_practice_money(p_teen uuid, p_amount numeric, p_idempotency_key text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  raise exception 'Please update the app. Money is now added by PayTo or bank transfer.' using errcode = 'P0001';
end $$;
revoke execute on function public.add_practice_money(uuid, numeric, text) from public, anon;
grant execute on function public.add_practice_money(uuid, numeric, text) to authenticated;

commit;

-- Check (expect: two rows with value 1; then true; then the "Please update the app" message):
-- select key, value from public.app_settings where key in ('signup_requires_code', 'deposits_only');
-- select position('Please update the app' in pg_get_functiondef('public.add_practice_money(uuid, numeric, text)'::regprocedure)) > 0;
-- select public.add_practice_money(gen_random_uuid(), 1);
