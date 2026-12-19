-- Stage 14 (part 3: money). Payments stub (deposits, withdrawals), stub broker, $0 fee,
-- steady-plan deposit records, statements and confirmations. See 049 for the live-safety notes.

-- ================================================================ payments (stub provider)

-- Test families only: an amount ending in 13 cents fails at the bank, like a payment sandbox.
create or replace function private.payment_fails(p_family uuid, p_amount numeric)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_family is not null and private.is_test_family(p_family)
     and not exists (select 1 from public.families f where f.id = p_family and f.is_demo)
     and (round(p_amount * 100) % 100) = 13
$$;

-- Moves one deposit along: requested -> pending -> cleared (or failed). Money reaches the cash
-- account (or the steady plan) only when it clears, and only for a verified account.
create or replace function private.advance_deposit(p_id uuid, p_now boolean default false)
returns text language plpgsql security definer set search_path = '' as $$
declare d public.deposits; w public.wallets;
begin
  select * into d from public.deposits where id = p_id for update;
  if not found or d.status in ('cleared', 'failed') then return d.status; end if;
  if d.status = 'requested' then
    -- Bank transfers are "seen arriving" on the next run; PayTo is authorised straight away.
    if d.method = 'bank_transfer' and not p_now and d.requested_at > now() - interval '30 seconds' then return d.status; end if;
    if d.method = 'bank_transfer' and p_now then return d.status; end if;
    update public.deposits set status = 'pending', pending_at = now() where id = p_id returning * into d;
    if d.method = 'bank_transfer' then return d.status; end if;
  end if;
  -- pending
  if private.payment_fails(d.family_id, d.amount) then
    update public.deposits set status = 'failed', failed_at = now(), fail_reason = 'The bank declined this payment. No money moved.' where id = p_id;
    perform private.audit(d.family_id, 'deposit_failed', d.amount, jsonb_build_object('teen_id', d.teen_id, 'deposit_id', d.id, 'method', d.method));
    return 'failed';
  end if;
  if not private.family_verified(d.family_id) then return 'pending'; end if;
  if d.source = 'steady_plan' then
    update public.wallets set steady_cash = steady_cash + d.amount, updated_at = now() where teen_id = d.teen_id returning * into w;
  else
    update public.wallets set free_cash = free_cash + d.amount, updated_at = now() where teen_id = d.teen_id returning * into w;
  end if;
  update public.deposits set status = 'cleared', cleared_at = now() where id = p_id;
  perform private.audit(d.family_id, 'deposit_cleared', d.amount,
    jsonb_build_object('teen_id', d.teen_id, 'deposit_id', d.id, 'method', d.method, 'source', d.source, 'free_cash', w.free_cash));
  return 'cleared';
end $$;

create or replace function public.request_deposit(p_teen uuid, p_amount numeric, p_method text, p_idempotency_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := private.require_my_teen(p_teen);
  v_amt numeric := round(p_amount, 2);
  d public.deposits;
  v_status text;
begin
  if p_idempotency_key is null or char_length(p_idempotency_key) < 8 then raise exception 'Missing idempotency key.'; end if;
  select * into d from public.deposits where family_id = v_family and idempotency_key = 'dep:' || p_idempotency_key;
  if found then return to_jsonb(d) || jsonb_build_object('repeat', true); end if;
  if v_amt is null or v_amt <= 0 then raise exception 'Enter an amount above $0.'; end if;
  if v_amt >= 1000000000 then raise exception 'That amount is too big to add in one go.'; end if;
  if p_method is null or p_method not in ('payto', 'bank_transfer') then raise exception 'Choose PayTo or bank transfer.'; end if;
  if p_method = 'payto' and not exists (select 1 from public.nominated_accounts where family_id = v_family)
     and not exists (select 1 from public.families f where f.id = v_family and f.is_demo) then
    raise exception 'Add your bank account first. PayTo takes the money from it.' using hint = 'need_bank';
  end if;
  insert into public.deposits (family_id, teen_id, method, source, amount, status, reference, provider_ref, requested_by, idempotency_key)
  values (v_family, p_teen, p_method, 'parent', v_amt, 'requested',
          'TI' || private.family_code(v_family) || upper(left(md5(p_teen::text), 3)),
          'STUB-' || upper(left(md5(gen_random_uuid()::text), 10)), auth.uid(), 'dep:' || p_idempotency_key)
  returning * into d;
  perform private.audit(v_family, 'deposit_requested', v_amt, jsonb_build_object('teen_id', p_teen, 'deposit_id', d.id, 'method', p_method));
  v_status := private.advance_deposit(d.id, true);
  select * into d from public.deposits where id = d.id;
  return to_jsonb(d) || jsonb_build_object('free_cash', (select free_cash from public.wallets where teen_id = p_teen),
                                           'verified', private.family_verified(v_family));
end $$;

create or replace function private.advance_withdrawal(p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare x public.withdrawals;
begin
  select * into x from public.withdrawals where id = p_id for update;
  if not found or x.status in ('paid', 'failed') then return x.status; end if;
  if x.status = 'requested' then
    if x.requested_at > now() - interval '30 seconds' then return x.status; end if;
    update public.withdrawals set status = 'pending', pending_at = now() where id = p_id;
    return 'pending';
  end if;
  if private.payment_fails(x.family_id, x.amount) then
    update public.withdrawals set status = 'failed', failed_at = now(), fail_reason = 'The bank returned this payment. The money is back in the cash account.' where id = p_id;
    update public.wallets set free_cash = free_cash + x.amount, updated_at = now() where teen_id = x.teen_id;
    perform private.audit(x.family_id, 'withdrawal_failed', x.amount, jsonb_build_object('teen_id', x.teen_id, 'withdrawal_id', x.id));
    return 'failed';
  end if;
  update public.withdrawals set status = 'paid', paid_at = now() where id = p_id;
  perform private.audit(x.family_id, 'withdrawal_paid', x.amount, jsonb_build_object('teen_id', x.teen_id, 'withdrawal_id', x.id));
  return 'paid';
end $$;

create or replace function public.request_withdrawal(p_teen uuid, p_amount numeric, p_idempotency_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := private.require_my_teen(p_teen);
  v_amt numeric := round(p_amount, 2);
  na public.nominated_accounts;
  w public.wallets;
  x public.withdrawals;
begin
  if p_idempotency_key is null or char_length(p_idempotency_key) < 8 then raise exception 'Missing idempotency key.'; end if;
  select * into x from public.withdrawals where family_id = v_family and idempotency_key = 'wd:' || p_idempotency_key;
  if found then return to_jsonb(x) || jsonb_build_object('repeat', true); end if;
  perform private.require_recent_auth();
  if exists (select 1 from public.families f where f.id = v_family and f.is_demo) then
    raise exception 'The demo family can''t withdraw money.';
  end if;
  if not private.family_verified(v_family) then
    raise exception 'Withdrawals open once your identity check is complete.' using hint = 'not_verified';
  end if;
  select * into na from public.nominated_accounts where family_id = v_family;
  if not found then raise exception 'Add your bank account first.' using hint = 'need_bank'; end if;
  if v_amt is null or v_amt <= 0 then raise exception 'Enter an amount above $0.'; end if;
  select * into w from public.wallets where teen_id = p_teen for update;
  if v_amt > w.free_cash then
    raise exception 'The cash account has % free to withdraw.', private.money(w.free_cash);
  end if;
  update public.wallets set free_cash = free_cash - v_amt, updated_at = now() where teen_id = p_teen returning * into w;
  insert into public.withdrawals (family_id, teen_id, amount, status, account_name, bsb, account_last3, provider_ref, requested_by, idempotency_key)
  values (v_family, p_teen, v_amt, 'requested', na.account_name, na.bsb, na.account_last3,
          'STUB-' || upper(left(md5(gen_random_uuid()::text), 10)), auth.uid(), 'wd:' || p_idempotency_key)
  returning * into x;
  perform private.audit(v_family, 'withdrawal_requested', v_amt, jsonb_build_object('teen_id', p_teen, 'withdrawal_id', x.id, 'free_cash', w.free_cash));
  return to_jsonb(x) || jsonb_build_object('free_cash', w.free_cash);
end $$;

-- Every minute (cron): moves open deposits and withdrawals along. One failure never stops the rest.
create or replace function private.payments_tick()
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; n integer := 0;
begin
  for r in select id from public.deposits where status in ('requested', 'pending') order by requested_at limit 500 loop
    begin perform private.advance_deposit(r.id); n := n + 1;
    exception when others then raise warning 'payments_tick: deposit step failed (sqlstate %)', sqlstate; end;
  end loop;
  for r in select id from public.withdrawals where status in ('requested', 'pending') order by requested_at limit 500 loop
    begin perform private.advance_withdrawal(r.id); n := n + 1;
    exception when others then raise warning 'payments_tick: withdrawal step failed (sqlstate %)', sqlstate; end;
  end loop;
  return n;
end $$;

-- ================================================================ orders: fee and stub broker

create or replace function private.order_fee(p_amount numeric)
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce((select round(f.flat + p_amount * f.percent / 100, 2) from public.fee_settings f where f.key = 'order'), 0)
$$;

-- The stub broker: gives the order a reference and fills it at the day's price inside market hours.
-- A real broker is plugged in here later; the screens and rules don't change.
create or replace function private.broker_submit(p_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.orders set broker = 'stub', broker_ref = 'STUB-' || upper(left(replace(p_order::text, '-', ''), 10))
   where id = p_order;
  if public.market_is_open() then
    perform private.fill_order(p_order);
  end if;
end $$;

create or replace function private.place_order(p_teen uuid, p_kind text, p_lines jsonb, p_key text, p_level integer default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_total numeric;
begin
  select sum((x->>'amount')::numeric) into v_total from jsonb_array_elements(p_lines) x;
  insert into public.orders (teen_id, kind, amount, fee, placed_at, placed_by, milestone_level, idempotency_key)
  values (p_teen, p_kind, v_total, case when p_kind = 'now' then private.order_fee(v_total) else 0 end,
          public.app_now(), auth.uid(), p_level, p_key)
  returning id into v_id;
  insert into public.order_lines (order_id, teen_id, etf_code, amount)
  select v_id, p_teen, x->>'etf_code', (x->>'amount')::numeric from jsonb_array_elements(p_lines) x;
  perform private.broker_submit(v_id);
  return v_id;
end $$;

create or replace function public.invest_now(p_teen uuid, p_lines jsonb, p_idempotency_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := private.require_my_teen(p_teen);
  v_min numeric := private.setting('min_per_etf');
  v_key text := 'now:' || coalesce(p_idempotency_key, '');
  v_existing uuid;
  v_lines jsonb;
  v_total numeric;
  v_fee numeric;
  v_bad text;
  w public.wallets;
  v_order uuid;
  v_res jsonb;
begin
  if p_idempotency_key is null or char_length(p_idempotency_key) < 8 then
    raise exception 'Missing idempotency key.';
  end if;
  select id into v_existing from public.orders where idempotency_key = v_key and family_id = v_family;
  if found then return private.order_result(v_existing) || jsonb_build_object('repeat', true); end if;

  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Add an amount for at least one ETF.';
  end if;
  select jsonb_agg(jsonb_build_object('etf_code', x->>'etf_code', 'amount', round((x->>'amount')::numeric, 2)) order by x->>'etf_code'),
         sum(round((x->>'amount')::numeric, 2))
    into v_lines, v_total
    from jsonb_array_elements(p_lines) x;
  if exists (select 1 from jsonb_array_elements(v_lines) x
              where not exists (select 1 from public.etfs e where e.code = x->>'etf_code')) then
    raise exception 'Unknown ETF in the order.';
  end if;
  if (select count(distinct x->>'etf_code') from jsonb_array_elements(v_lines) x) <> jsonb_array_length(v_lines) then
    raise exception 'Each ETF can only appear once in an order.';
  end if;
  select string_agg(x->>'etf_code', ', ') into v_bad from jsonb_array_elements(v_lines) x
   where (x->>'amount')::numeric < v_min;
  if v_bad is not null then
    raise exception 'Each ETF in an order must be at least %. Change: %.', private.money(v_min), v_bad;
  end if;

  v_fee := private.order_fee(v_total);
  select * into w from public.wallets where teen_id = p_teen for update;
  if v_total + v_fee > w.free_cash then
    raise exception 'The wallet has % free. Add % to the wallet first.', private.money(w.free_cash), private.money(v_total + v_fee - w.free_cash)
      using hint = 'add_money';
  end if;
  update public.wallets set free_cash = free_cash - v_total - v_fee, updated_at = now() where teen_id = p_teen;
  v_order := private.place_order(p_teen, 'now', v_lines, v_key);
  v_res := private.order_result(v_order);
  perform private.audit(v_family, 'invest_now', v_total,
    jsonb_build_object('teen_id', p_teen, 'order_id', v_order, 'status', v_res->>'status', 'lines', v_res->'lines', 'fee', v_fee));
  return v_res;
end $$;

create or replace function public.cancel_order(p_order uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := private.require_parent();
  o public.orders;
  w public.wallets;
begin
  select * into o from public.orders where id = p_order and family_id = v_family for update;
  if not found then raise exception 'Order not found.'; end if;
  if o.status = 'cancelled' then return jsonb_build_object('order_id', o.id, 'status', 'cancelled', 'repeat', true); end if;
  if o.kind = 'milestone' then raise exception 'Milestone orders can''t be cancelled.'; end if;
  if o.status <> 'waiting' then raise exception 'This order has already been filled.'; end if;
  update public.orders set status = 'cancelled', cancelled_at = public.app_now() where id = p_order;
  update public.wallets set free_cash = free_cash + o.amount + o.fee, updated_at = now()
   where teen_id = o.teen_id returning * into w;
  perform private.audit(v_family, 'order_cancelled', o.amount,
    jsonb_build_object('teen_id', o.teen_id, 'order_id', o.id, 'kind', o.kind, 'fee', o.fee));
  return jsonb_build_object('order_id', o.id, 'status', 'cancelled', 'free_cash', w.free_cash);
end $$;

-- Steady plan: each due-day amount is now also a PayTo deposit record. Once "deposits_only" is on
-- (go-live), an account that isn't verified yet keeps it pending instead of adding it.
create or replace function private.steady_tick()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  p public.plans;
  w public.wallets;
  v_today date := private.syd_today();
  v_lines jsonb;
  v_amt numeric;
  v_order uuid;
  v_hold boolean;
  n integer := 0;
  k integer;
begin
  if private.syd_now()::time < time '09:00' then return 0; end if;
  for p in select * from public.plans
            where kind = 'steady' and active and next_due <= v_today
            for update skip locked loop
    select * into w from public.wallets where teen_id = p.teen_id for update;
    v_hold := coalesce(private.setting('deposits_only'), 0) = 1 and not private.family_verified(p.family_id);
    k := 0;
    while p.next_due <= v_today and k < 8 loop
      if v_hold then
        insert into public.deposits (family_id, teen_id, method, source, amount, status, reference, provider_ref, pending_at, idempotency_key)
        values (p.family_id, p.teen_id, 'payto', 'steady_plan', p.amount, 'pending',
                'TI' || private.family_code(p.family_id) || upper(left(md5(p.teen_id::text), 3)),
                'STUB-' || upper(left(md5(gen_random_uuid()::text), 10)), now(), 'steady:' || p.id || ':' || p.next_due)
        on conflict (family_id, idempotency_key) do nothing;
      else
        update public.wallets set steady_cash = steady_cash + p.amount, updated_at = now()
         where teen_id = p.teen_id returning * into w;
        insert into public.deposits (family_id, teen_id, method, source, amount, status, reference, provider_ref,
                                     pending_at, cleared_at, idempotency_key)
        values (p.family_id, p.teen_id, 'payto', 'steady_plan', p.amount, 'cleared',
                'TI' || private.family_code(p.family_id) || upper(left(md5(p.teen_id::text), 3)),
                'STUB-' || upper(left(md5(gen_random_uuid()::text), 10)), now(), now(), 'steady:' || p.id || ':' || p.next_due)
        on conflict (family_id, idempotency_key) do nothing;
        insert into public.audit_log (family_id, actor, action, amount, details)
        values (p.family_id, null, 'steady_deposit', p.amount,
                jsonb_build_object('teen_id', p.teen_id, 'due', p.next_due, 'steady_cash', w.steady_cash));
      end if;
      p.next_due := p.next_due + case p.frequency when 'weekly' then interval '7 days'
                                                  when 'fortnightly' then interval '14 days'
                                                  else interval '1 month' end;
      k := k + 1;
    end loop;
    update public.plans set next_due = p.next_due where id = p.id;
    n := n + 1;
    if w.steady_cash >= p.auto_amount and private.split_problem(p.etf_split, w.steady_cash) = '' then
      v_amt := w.steady_cash;
      update public.wallets set steady_cash = 0, updated_at = now() where teen_id = p.teen_id;
      select jsonb_agg(jsonb_build_object('etf_code', etf_code, 'amount', amount)) into v_lines
        from private.split_lines(p.etf_split, v_amt);
      v_order := private.place_order(p.teen_id, 'steady', v_lines, 'steady:' || p.id || ':' || v_today);
      insert into public.audit_log (family_id, actor, action, amount, details)
      values (p.family_id, null, 'steady_auto_invest', v_amt,
              jsonb_build_object('teen_id', p.teen_id, 'order_id', v_order, 'split', p.etf_split));
    end if;
  end loop;
  return n;
end $$;

-- ================================================================ statements and confirmations

create or replace function private.settle_date(p_d date)
returns date language sql immutable set search_path = '' as $$
  -- T+2 business days (weekends only, like the market clock)
  select d from (select p_d + i as d from generate_series(1, 6) i) x
   where extract(isodow from d) < 6 order by d offset 1 limit 1
$$;

create or replace function public.trade_confirmation(p_order uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_family uuid := private.require_parent(); o public.orders; v_day date;
begin
  select * into o from public.orders where id = p_order and family_id = v_family;
  if not found then raise exception 'Order not found.'; end if;
  if o.status <> 'filled' then raise exception 'A confirmation is made once the order has bought.'; end if;
  v_day := (o.filled_at at time zone 'Australia/Sydney')::date;
  return jsonb_build_object(
    'number', 'TC-' || upper(left(replace(o.id::text, '-', ''), 10)),
    'order_id', o.id, 'teen_id', o.teen_id, 'kind', o.kind,
    'account_name', private.account_name(o.teen_id),
    'nickname', (select nickname from public.teens where id = o.teen_id),
    'placed_at', o.placed_at, 'filled_at', o.filled_at, 'settles_on', private.settle_date(v_day),
    'broker_ref', coalesce(o.broker_ref, 'STUB-' || upper(left(replace(o.id::text, '-', ''), 10))),
    'amount', o.amount, 'fee', o.fee, 'total', o.amount + o.fee,
    'lines', (select jsonb_agg(jsonb_build_object('etf_code', l.etf_code, 'name', e.name, 'units', l.units, 'price', l.price, 'amount', l.amount) order by l.etf_code)
                from public.order_lines l join public.etfs e on e.code = l.etf_code where l.order_id = o.id));
end $$;

create or replace function private.holdings_on(p_teen uuid, p_d date)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('etf_code', h.etf_code, 'name', e.name, 'units', round(h.u, 6), 'cost', h.a,
           'price', h.price, 'value', round(h.u * coalesce(h.price, 0), 2)) order by h.etf_code), '[]'::jsonb)
    from (select f.etf_code, sum(f.units) u, sum(f.amount) a,
                 (select p.price from public.prices p where p.etf_code = f.etf_code and p.date <= p_d order by p.date desc limit 1) price
            from private.filled_lines(p_teen) f where f.d <= p_d group by f.etf_code) h
    join public.etfs e on e.code = h.etf_code
$$;

create or replace function public.monthly_statement(p_teen uuid, p_month date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_family uuid := private.require_my_teen(p_teen);
  v_from date := date_trunc('month', p_month)::date;
  v_to date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
  v_open record; v_close record;
begin
  if v_from > private.syd_today() then raise exception 'That month hasn''t started yet.'; end if;
  select * into v_open from private.value_at(p_teen, v_from - 1);
  select * into v_close from private.value_at(p_teen, least(v_to, private.syd_today()));
  return jsonb_build_object(
    'account_name', private.account_name(p_teen),
    'nickname', (select nickname from public.teens where id = p_teen),
    'reference', 'TI' || private.family_code(v_family) || upper(left(md5(p_teen::text), 3)),
    'from', v_from, 'to', v_to, 'made_on', private.syd_today(),
    'opening_value', v_open.value, 'closing_value', v_close.value, 'put_in_total', v_close.put_in,
    'cash_now', case when v_to >= private.syd_today() then (select free_cash + steady_cash from public.wallets where teen_id = p_teen) end,
    'deposits', (select coalesce(jsonb_agg(jsonb_build_object('date', (coalesce(d.cleared_at, d.requested_at) at time zone 'Australia/Sydney')::date,
                    'method', d.method, 'source', d.source, 'amount', d.amount, 'status', d.status) order by coalesce(d.cleared_at, d.requested_at)), '[]'::jsonb)
                   from public.deposits d where d.teen_id = p_teen
                    and (coalesce(d.cleared_at, d.failed_at, d.requested_at) at time zone 'Australia/Sydney')::date between v_from and v_to),
    'withdrawals', (select coalesce(jsonb_agg(jsonb_build_object('date', (x.requested_at at time zone 'Australia/Sydney')::date,
                    'amount', x.amount, 'status', x.status, 'to', x.account_name || ' · BSB ' || left(x.bsb, 3) || '-' || right(x.bsb, 3) || ' · ending ' || x.account_last3)
                    order by x.requested_at), '[]'::jsonb)
                   from public.withdrawals x where x.teen_id = p_teen
                    and (x.requested_at at time zone 'Australia/Sydney')::date between v_from and v_to),
    'orders', (select coalesce(jsonb_agg(jsonb_build_object('date', (o.filled_at at time zone 'Australia/Sydney')::date, 'kind', o.kind,
                    'number', 'TC-' || upper(left(replace(o.id::text, '-', ''), 10)), 'order_id', o.id,
                    'amount', o.amount, 'fee', o.fee,
                    'funds', (select string_agg(l.etf_code, ', ' order by l.etf_code) from public.order_lines l where l.order_id = o.id))
                    order by o.filled_at), '[]'::jsonb)
                from public.orders o where o.teen_id = p_teen and o.status = 'filled'
                 and (o.filled_at at time zone 'Australia/Sydney')::date between v_from and v_to),
    'fees', (select coalesce(sum(o.fee), 0) from public.orders o where o.teen_id = p_teen and o.status = 'filled'
              and (o.filled_at at time zone 'Australia/Sydney')::date between v_from and v_to),
    'holdings', private.holdings_on(p_teen, least(v_to, private.syd_today())));
end $$;

-- Annual tax summary for an Australian financial year (1 July to 30 June); p_fy is the year it ends.
create or replace function public.tax_summary(p_teen uuid, p_fy integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_family uuid := private.require_my_teen(p_teen);
  v_from date := make_date(p_fy - 1, 7, 1);
  v_to date := make_date(p_fy, 6, 30);
  v_end date;
begin
  if p_fy < 2000 or p_fy > 2100 then raise exception 'Choose a financial year.'; end if;
  if v_from > private.syd_today() then raise exception 'That financial year hasn''t started yet.'; end if;
  v_end := least(v_to, private.syd_today());
  return jsonb_build_object(
    'account_name', private.account_name(p_teen),
    'nickname', (select nickname from public.teens where id = p_teen),
    'reference', 'TI' || private.family_code(v_family) || upper(left(md5(p_teen::text), 3)),
    'fy', p_fy, 'from', v_from, 'to', v_to, 'complete', v_to < private.syd_today(), 'made_on', private.syd_today(),
    'deposits_total', (select coalesce(sum(d.amount), 0) from public.deposits d where d.teen_id = p_teen and d.status = 'cleared'
                        and (d.cleared_at at time zone 'Australia/Sydney')::date between v_from and v_to),
    'withdrawals_total', (select coalesce(sum(x.amount), 0) from public.withdrawals x where x.teen_id = p_teen and x.status = 'paid'
                        and (x.paid_at at time zone 'Australia/Sydney')::date between v_from and v_to),
    'purchases', (select coalesce(jsonb_agg(jsonb_build_object('etf_code', s.etf_code, 'name', e.name, 'amount', s.a, 'units', round(s.u, 6)) order by s.etf_code), '[]'::jsonb)
                    from (select f.etf_code, sum(f.amount) a, sum(f.units) u from private.filled_lines(p_teen) f
                           where f.d between v_from and v_to group by f.etf_code) s join public.etfs e on e.code = s.etf_code),
    'fees', (select coalesce(sum(o.fee), 0) from public.orders o where o.teen_id = p_teen and o.status = 'filled'
              and (o.filled_at at time zone 'Australia/Sydney')::date between v_from and v_to),
    'distributions', '[]'::jsonb,
    'sales', '[]'::jsonb,
    'holdings', private.holdings_on(p_teen, v_end));
end $$;

-- ================================================================ grants
do $$
declare f text;
begin
  foreach f in array array[
    'public.request_deposit(uuid, numeric, text, text)', 'public.request_withdrawal(uuid, numeric, text)',
    'public.trade_confirmation(uuid)', 'public.monthly_statement(uuid, date)', 'public.tax_summary(uuid, integer)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array[
    'private.payment_fails(uuid, numeric)', 'private.advance_deposit(uuid, boolean)', 'private.advance_withdrawal(uuid)',
    'private.payments_tick()', 'private.order_fee(numeric)', 'private.broker_submit(uuid)', 'private.settle_date(date)',
    'private.holdings_on(uuid, date)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;

-- ================================================================ every minute: the stub payments provider
select cron.schedule('payments-tick', '* * * * *', 'select private.payments_tick()')
 where not exists (select 1 from cron.job where jobname = 'payments-tick');
