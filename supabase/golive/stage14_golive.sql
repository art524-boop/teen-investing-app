-- Stage 14 GO-LIVE ONLY. Apply this only after Yesh says "go live" for Stage 14 and the 0.10.0
-- app is deployed to the live site. Not applied while the PR is open (the live 0.9.1 app still
-- adds money with add_practice_money and signs parents up without a code).
--
-- 1. Sign-up needs an invite code.
-- 2. Money only arrives through deposits: steady-plan deposits wait for a verified account.
-- 3. The old way of adding money is locked: add_practice_money refuses every call and nobody
--    signed in can call it. (Kept, not dropped, so old phones get a clear message.)

update public.app_settings set value = 1 where key in ('signup_requires_code', 'deposits_only');

create or replace function public.add_practice_money(p_teen uuid, p_amount numeric, p_idempotency_key text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  raise exception 'Please update the app. Money is now added by PayTo or bank transfer.' using errcode = '42501';
end $$;
revoke execute on function public.add_practice_money(uuid, numeric, text) from public, anon, authenticated;

-- Check (should return 2 rows with value 1, and false):
-- select key, value from public.app_settings where key in ('signup_requires_code', 'deposits_only');
-- select has_function_privilege('authenticated', 'public.add_practice_money(uuid, numeric, text)', 'execute');
