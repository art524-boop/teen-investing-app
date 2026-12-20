-- Stage 14 GO-LIVE UNDO. Puts back what stage14_golive.sql changed, in one transaction:
-- sign-up without an invite code, money added the old way, and add_practice_money working
-- again exactly as it did before go-live (same body as migration 050 left it).
begin;

update public.app_settings set value = 0 where key in ('signup_requires_code', 'deposits_only');

create or replace function public.add_practice_money(p_teen uuid, p_amount numeric, p_idempotency_key text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := private.require_my_teen(p_teen);
  v_amt numeric := round(p_amount, 2);
  w public.wallets;
  v_result jsonb;
begin
  if p_idempotency_key is not null then
    select result into v_result from private.idempotency where key = 'add:' || p_idempotency_key and family_id = v_family;
    if found then return v_result; end if;
  end if;
  if v_amt is null or v_amt <= 0 then raise exception 'Enter an amount above $0.'; end if;
  select * into w from public.wallets where teen_id = p_teen for update;
  begin
    update public.wallets set free_cash = free_cash + v_amt, updated_at = now()
     where teen_id = p_teen returning * into w;
  exception when numeric_value_out_of_range then
    raise exception 'That amount is too big to add in one go.';
  end;
  perform private.audit(v_family, 'practice_money_added', v_amt, jsonb_build_object('teen_id', p_teen, 'free_cash', w.free_cash));
  v_result := jsonb_build_object('free_cash', w.free_cash, 'steady_cash', w.steady_cash, 'added', v_amt);
  if p_idempotency_key is not null then
    insert into private.idempotency (key, family_id, result) values ('add:' || p_idempotency_key, v_family, v_result);
  end if;
  return v_result;
end $$;
revoke execute on function public.add_practice_money(uuid, numeric, text) from public, anon;
grant execute on function public.add_practice_money(uuid, numeric, text) to authenticated;

commit;

-- Check (expect: two rows with value 0; then false):
-- select key, value from public.app_settings where key in ('signup_requires_code', 'deposits_only');
-- select position('Please update the app' in pg_get_functiondef('public.add_practice_money(uuid, numeric, text)'::regprocedure)) > 0;
