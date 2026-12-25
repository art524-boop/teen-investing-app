-- Stage 15b (M5, M6, M13, S6, S7, M18). Payments: PayTo agreements, steady deposits that can fail,
-- bank-change protection, freezing money out, and the one place every provider's answer comes in.

insert into public.app_settings (key, value, note) values
  ('bank_hold_hours', 24, 'Hours that withdrawals wait after the bank account is changed (24 to 48)'),
  ('payto_limit', 1000, 'Smallest per-payment limit asked for in a new PayTo agreement for adding money'),
  ('steady_retry_days', 3, 'Days before a steady-plan payment that failed is tried once more'),
  ('check_amount', 10000, 'Amounts at or above this show a "Please check this amount" step. It never blocks'),
  ('max_deposit', 1000000000, 'Safety limit for one deposit'),
  ('flag_withdrawal', 1000, 'A withdrawal this large soon after a new phone and a new bank account waits for the owner to look at it')
on conflict (key) do nothing;

-- ------------------------------------------------------------------ PayTo agreements
create table public.payto_agreements (
  id            uuid primary key default gen_random_uuid(),
  family_id     uuid not null references public.families(id) on delete cascade,
  teen_id       uuid not null references public.teens(id) on delete cascade,
  purpose       text not null check (purpose in ('add_money', 'steady')),
  max_amount    numeric(12,2) not null check (max_amount > 0),
  frequency     text not null check (frequency in ('any_time', 'weekly', 'fortnightly', 'monthly')),
  status        text not null default 'awaiting' check (status in ('awaiting', 'active', 'paused', 'cancelled', 'declined')),
  account_name  text not null, bsb text not null, account_last3 text not null,
  provider      text not null default 'stub',
  provider_ref  text,
  replaces      uuid references public.payto_agreements(id) on delete set null,
  status_reason text,
  requested_by  uuid,
  created_at    timestamptz not null default now(),
  approved_at   timestamptz,
  ended_at      timestamptz
);
create index payto_teen on public.payto_agreements (teen_id, purpose, created_at desc);
create index payto_family on public.payto_agreements (family_id);
create index payto_replaces on public.payto_agreements (replaces) where replaces is not null;
create unique index payto_one_active on public.payto_agreements (teen_id, purpose) where status in ('active', 'paused');
create unique index payto_one_awaiting on public.payto_agreements (teen_id, purpose) where status = 'awaiting';
alter table public.payto_agreements enable row level security;
create policy payto_parent on public.payto_agreements for select to authenticated using (
  (select private.is_parent()) and family_id = (select private.jwt_family_id()));
grant select on public.payto_agreements to authenticated;
grant select, insert, update, delete on public.payto_agreements to service_role;
alter publication supabase_realtime add table public.payto_agreements;

alter table public.deposits
  add column agreement_id uuid references public.payto_agreements(id) on delete set null,
  add column retry_of uuid references public.deposits(id) on delete set null;
create index deposits_agreement on public.deposits (agreement_id);
create index deposits_retry on public.deposits (retry_of) where retry_of is not null;

alter table public.plans
  add column retry_on date,
  add column retry_deposit uuid references public.deposits(id) on delete set null,
  add column paused_reason text check (paused_reason in ('payment_failed', 'agreement', 'needs_bank', 'closing'));
create index plans_retry on public.plans (retry_on) where retry_on is not null;
create index plans_retry_deposit on public.plans (retry_deposit) where retry_deposit is not null;

-- For test families only, the cents choose the bank's answer: .13 payment fails, .29 agreement declined, .31 agreement left waiting.
create or replace function private.test_cents(p_family uuid, p_amount numeric)
returns integer language sql stable security definer set search_path = '' as $$
  select case when p_family is not null and private.is_test_family(p_family)
     and not exists (select 1 from public.families f where f.id = p_family and f.is_demo) then (round(p_amount * 100) % 100)::integer else 0 end
$$;
revoke all on function private.test_cents(uuid, numeric) from public, anon, authenticated;

-- The agreement to use for this payment. If none covers it, a new one goes to the parent's bank for approval.
create or replace function private.payto_for(p_teen uuid, p_purpose text, p_amount numeric, p_frequency text)
returns public.payto_agreements language plpgsql security definer set search_path = '' as $$
declare a public.payto_agreements; na public.nominated_accounts; v_family uuid; v_max numeric; v_old uuid; v_cents integer;
begin
  select family_id into v_family from public.teens where id = p_teen;
  select * into na from public.nominated_accounts where family_id = v_family;
  if not found then return null; end if;
  select * into a from public.payto_agreements where teen_id = p_teen and purpose = p_purpose and status in ('active', 'paused') for update;
  if found then
    if a.max_amount >= p_amount and a.frequency = p_frequency and a.bsb = na.bsb and a.account_last3 = na.account_last3 and a.account_name = na.account_name then return a; end if;
    v_old := a.id;
  end if;
  select * into a from public.payto_agreements where teen_id = p_teen and purpose = p_purpose and status = 'awaiting' for update;
  if found then
    if a.max_amount >= p_amount and a.frequency = p_frequency and a.bsb = na.bsb and a.account_last3 = na.account_last3 then return a; end if;
    update public.payto_agreements set status = 'cancelled', status_reason = 'Replaced by a newer request.', ended_at = now() where id = a.id;
  end if;
  v_max := case when p_purpose = 'steady' then p_amount else greatest(p_amount, coalesce(private.setting('payto_limit'), 1000)) end;
  insert into public.payto_agreements (family_id, teen_id, purpose, max_amount, frequency, account_name, bsb, account_last3, provider, replaces, requested_by)
  values (v_family, p_teen, p_purpose, v_max, p_frequency, na.account_name, na.bsb, na.account_last3, private.provider('payments'), v_old, auth.uid())
  returning * into a;
  perform private.provider_call('payments', 'agreement.create', 'agreement:' || a.id, a.id, jsonb_build_object('max_amount', v_max, 'frequency', p_frequency, 'purpose', p_purpose));
  perform private.audit(v_family, 'agreement_requested', v_max, jsonb_build_object('teen_id', p_teen, 'agreement_id', a.id, 'purpose', p_purpose, 'frequency', p_frequency));
  if a.provider = 'stub' then
    v_cents := private.test_cents(v_family, p_amount);
    if v_cents = 29 then
      perform private.provider_event('payments', 'STUB-AG-' || a.id || ':declined', 'agreement.declined', a.id, '{}');
    elsif v_cents <> 31 then
      perform private.provider_event('payments', 'STUB-AG-' || a.id || ':approved', 'agreement.approved', a.id, '{}');
    end if;
    select * into a from public.payto_agreements where id = a.id;
  end if;
  return a;
end $$;

create or replace function private.agreement_answer(p_id uuid, p_type text, p_ref text)
returns text language plpgsql security definer set search_path = '' as $$
declare a public.payto_agreements; d record;
begin
  select * into a from public.payto_agreements where id = p_id for update;
  if not found then return 'unknown agreement'; end if;
  if p_type = 'agreement.approved' then
    if a.status <> 'awaiting' then return 'already ' || a.status; end if;
    update public.payto_agreements set status = 'cancelled', status_reason = 'Replaced by a new agreement.', ended_at = now()
     where teen_id = a.teen_id and purpose = a.purpose and status in ('active', 'paused');
    update public.payto_agreements set status = 'active', approved_at = now(), provider_ref = coalesce(p_ref, provider_ref) where id = a.id;
    perform private.audit(a.family_id, 'agreement_approved', a.max_amount, jsonb_build_object('teen_id', a.teen_id, 'agreement_id', a.id, 'purpose', a.purpose));
  elsif p_type in ('agreement.declined', 'agreement.cancelled') then
    if a.status in ('declined', 'cancelled') then return 'already ' || a.status; end if;
    update public.payto_agreements set status = case when p_type = 'agreement.declined' then 'declined' else 'cancelled' end, ended_at = now(),
           status_reason = case when p_type = 'agreement.declined' then 'Declined in your banking app.' else 'Cancelled in your banking app.' end where id = a.id;
    perform private.audit(a.family_id, case when p_type = 'agreement.declined' then 'agreement_declined' else 'agreement_cancelled' end, a.max_amount,
      jsonb_build_object('teen_id', a.teen_id, 'agreement_id', a.id, 'purpose', a.purpose));
    perform private.push_parents(a.family_id, 'agreement', 'PayTo approval ' || case when p_type = 'agreement.declined' then 'declined' else 'cancelled' end,
      'No money can move until you approve a new one.', null, '/parent/invest/money');
  end if;
  return 'applied';
end $$;
revoke all on function private.payto_for(uuid, text, numeric, text), private.agreement_answer(uuid, text, text) from public, anon, authenticated;

create or replace function public.change_agreement(p_id uuid, p_action text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.require_parent(); a public.payto_agreements;
begin
  perform private.require_recent_auth();
  select * into a from public.payto_agreements where id = p_id and family_id = v_family for update;
  if not found then raise exception 'That agreement wasn''t found.'; end if;
  if p_action = 'pause' and a.status = 'active' then update public.payto_agreements set status = 'paused' where id = a.id;
  elsif p_action = 'resume' and a.status = 'paused' then update public.payto_agreements set status = 'active' where id = a.id;
  elsif p_action = 'cancel' and a.status in ('active', 'paused', 'awaiting') then
    update public.payto_agreements set status = 'cancelled', status_reason = 'Cancelled by you.', ended_at = now() where id = a.id;
  elsif p_action not in ('pause', 'resume', 'cancel') or p_action is null then raise exception 'Choose pause, resume or cancel.';
  else return to_jsonb(a) || jsonb_build_object('repeat', true);
  end if;
  perform private.provider_call('payments', 'agreement.' || p_action, 'agreement:' || a.id || ':' || p_action || ':' || extract(epoch from clock_timestamp())::text, a.id);
  if p_action = 'cancel' and a.purpose = 'steady' then
    update public.plans set active = false, next_due = null, retry_on = null, retry_deposit = null, paused_reason = 'agreement', updated_at = now()
     where teen_id = a.teen_id and kind = 'steady' and active;
  end if;
  perform private.audit(v_family, 'agreement_' || case p_action when 'pause' then 'paused' when 'resume' then 'resumed' else 'cancelled' end, a.max_amount,
    jsonb_build_object('teen_id', a.teen_id, 'agreement_id', a.id, 'purpose', a.purpose));
  select * into a from public.payto_agreements where id = p_id;
  return to_jsonb(a);
end $$;
revoke all on function public.change_agreement(uuid, text) from public, anon;
grant execute on function public.change_agreement(uuid, text) to authenticated;
insert into private.pin_guarded_calls (path) values ('/rpc/change_agreement');

-- ------------------------------------------------------------------ deposits
create or replace function private.fail_deposit(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare d public.deposits; p public.plans; v_days integer := coalesce(private.setting('steady_retry_days'), 3)::integer; v_on date; nick text;
begin
  select * into d from public.deposits where id = p_id for update;
  if d.status in ('cleared', 'failed') then return; end if;
  update public.deposits set status = 'failed', failed_at = now(), fail_reason = p_reason where id = p_id;
  perform private.audit(d.family_id, 'deposit_failed', d.amount, jsonb_build_object('teen_id', d.teen_id, 'deposit_id', d.id, 'method', d.method, 'source', d.source));
  select nickname into nick from public.teens where id = d.teen_id;
  if d.source <> 'steady_plan' then
    perform private.push_parents(d.family_id, 'deposit', 'Payment didn''t go through', 'No money moved. Tap to see why.',
      private.money_cents(d.amount) || ' for ' || nick || ' didn''t go through. No money moved.', '/parent/invest/money');
    return;
  end if;
  select * into p from public.plans where teen_id = d.teen_id and kind = 'steady' for update;
  if d.retry_of is null and p.active then
    v_on := private.business_day(private.syd_today() + v_days);
    update public.plans set retry_on = v_on, retry_deposit = d.id where id = p.id;
    perform private.push_parents(d.family_id, 'steady', 'Steady plan payment didn''t go through', 'We''ll try once more on ' || to_char(v_on, 'FMDy FMDD Mon') || '. No money moved.',
      private.money_cents(d.amount) || ' for ' || nick || ' didn''t go through. We''ll try once more on ' || to_char(v_on, 'FMDy FMDD Mon') || '.', '/parent/invest/steady');
  else
    update public.plans set active = false, next_due = null, retry_on = null, retry_deposit = null, paused_reason = 'payment_failed', updated_at = now() where id = p.id;
    insert into public.audit_log (family_id, actor, action, amount, details)
    values (d.family_id, null, 'steady_plan_paused', d.amount, jsonb_build_object('teen_id', d.teen_id, 'reason', 'payment_failed', 'frequency', p.frequency));
    perform private.push_parents(d.family_id, 'steady', 'Steady plan paused', 'The payment didn''t go through twice, so the plan is paused. No money moved.', null, '/parent/invest/steady');
  end if;
end $$;

create or replace function private.clear_deposit(p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare d public.deposits; w public.wallets; nick text;
begin
  select * into d from public.deposits where id = p_id for update;
  if not found or d.status in ('cleared', 'failed') then return d.status; end if;
  if d.source = 'steady_plan' then
    update public.wallets set steady_cash = steady_cash + d.amount, updated_at = now() where teen_id = d.teen_id returning * into w;
  else
    update public.wallets set free_cash = free_cash + d.amount, updated_at = now() where teen_id = d.teen_id returning * into w;
  end if;
  update public.deposits set status = 'cleared', cleared_at = now() where id = p_id;
  select nickname into nick from public.teens where id = d.teen_id;
  if d.source = 'steady_plan' then
    update public.plans set retry_on = null, retry_deposit = null where teen_id = d.teen_id and kind = 'steady';
    insert into public.audit_log (family_id, actor, action, amount, details)
    values (d.family_id, null, 'steady_deposit', d.amount,
            jsonb_build_object('teen_id', d.teen_id, 'due', (d.requested_at at time zone 'Australia/Sydney')::date, 'deposit_id', d.id, 'steady_cash', w.steady_cash));
    -- A plan that is catching up on several due days invests once, after the last of them.
    if current_setting('app.steady_run', true) is distinct from 'on' then perform private.steady_invest(d.teen_id); end if;
  else
    perform private.audit(d.family_id, 'deposit_cleared', d.amount,
      jsonb_build_object('teen_id', d.teen_id, 'deposit_id', d.id, 'method', d.method, 'source', d.source, 'free_cash', w.free_cash));
    if d.requested_at < now() - interval '10 seconds' then
      perform private.push_parents(d.family_id, 'deposit', 'Money has arrived', 'Your payment for ' || nick || ' is in the cash account.',
        private.money_cents(d.amount) || ' for ' || nick || ' is in the cash account.', '/parent/invest/money');
    end if;
  end if;
  return 'cleared';
end $$;
revoke all on function private.fail_deposit(uuid, text), private.clear_deposit(uuid) from public, anon, authenticated;

-- The next step for one deposit. With a real provider only the hold and the agreement are checked here; the bank's answer comes in as an event.
create or replace function private.advance_deposit(p_id uuid, p_now boolean default false)
returns text language plpgsql security definer set search_path = '' as $$
declare d public.deposits; a public.payto_agreements; v_ref text;
begin
  select * into d from public.deposits where id = p_id for update;
  if not found or d.status in ('cleared', 'failed') then return d.status; end if;
  if d.agreement_id is not null and d.status = 'requested' then
    select * into a from public.payto_agreements where id = d.agreement_id;
    if a.status = 'awaiting' then return d.status; end if; -- waiting for the parent to approve it in their banking app
    if a.status <> 'active' then
      perform private.fail_deposit(d.id, case a.status when 'declined' then 'The PayTo request was declined in your banking app. No money moved.'
                                                       when 'paused' then 'The PayTo agreement is paused. No money moved.'
                                                       else 'The PayTo agreement was cancelled. No money moved.' end);
      return 'failed';
    end if;
  end if;
  if d.provider <> 'stub' then return d.status; end if;
  if d.status = 'requested' then
    -- Bank transfers are "seen arriving" on the next run; PayTo is authorised straight away.
    if d.method = 'bank_transfer' and (p_now or d.requested_at > now() - interval '30 seconds') then return d.status; end if;
    update public.deposits set status = 'pending', pending_at = now() where id = p_id returning * into d;
    if d.method = 'bank_transfer' then return d.status; end if;
  end if;
  -- pending
  v_ref := 'STUB-DEP-' || d.id;
  if private.payment_fails(d.family_id, d.amount) then
    perform private.provider_event('payments', v_ref || ':failed', 'payment.failed', d.id, '{"reason": "The bank declined this payment. No money moved."}');
  elsif not private.family_verified(d.family_id) or not private.teen_account_open(d.teen_id) then
    return 'pending';
  else
    perform private.provider_event('payments', v_ref || ':cleared', 'payment.cleared', d.id, '{}');
  end if;
  return (select status from public.deposits where id = p_id);
end $$;

create or replace function public.request_deposit(p_teen uuid, p_amount numeric, p_method text, p_idempotency_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := private.require_my_teen(p_teen);
  v_amt numeric := round(p_amount, 2);
  d public.deposits; a public.payto_agreements; v_demo boolean;
begin
  if p_idempotency_key is null or char_length(p_idempotency_key) < 8 then raise exception 'Missing idempotency key.'; end if;
  select * into d from public.deposits where family_id = v_family and idempotency_key = 'dep:' || p_idempotency_key;
  if found then return to_jsonb(d) || jsonb_build_object('repeat', true); end if;
  if v_amt is null or v_amt <= 0 then raise exception 'Enter an amount above $0.'; end if;
  if v_amt >= coalesce(private.setting('max_deposit'), 1000000000) then raise exception 'That amount is too big to add in one go.'; end if;
  if p_method is null or p_method not in ('payto', 'bank_transfer') then raise exception 'Choose PayTo or bank transfer.'; end if;
  if exists (select 1 from public.closures c where c.family_id = v_family and c.status in ('open', 'cooling') and (c.teen_id is null or c.teen_id = p_teen)) then
    raise exception 'This account is being closed, so money can''t be added.' using hint = 'closing';
  end if;
  v_demo := exists (select 1 from public.families f where f.id = v_family and f.is_demo);
  if p_method = 'payto' and not v_demo then
    if not exists (select 1 from public.nominated_accounts where family_id = v_family) then
      raise exception 'Add your bank account first. PayTo takes the money from it.' using hint = 'need_bank';
    end if;
    a := private.payto_for(p_teen, 'add_money', v_amt, 'any_time');
    if a.status = 'paused' then raise exception 'Your PayTo agreement is paused. Resume it in Money in and out, or use a bank transfer.' using hint = 'agreement_paused'; end if;
  end if;
  insert into public.deposits (family_id, teen_id, method, source, amount, status, reference, provider, provider_ref, requested_by, idempotency_key, agreement_id)
  values (v_family, p_teen, p_method, 'parent', v_amt, 'requested',
          'TI' || private.family_code(v_family) || upper(left(md5(p_teen::text), 3)), private.provider('payments'),
          case when private.provider('payments') = 'stub' then 'STUB-' || upper(left(md5(gen_random_uuid()::text), 10)) end, auth.uid(), 'dep:' || p_idempotency_key, a.id)
  on conflict (family_id, idempotency_key) do nothing returning * into d;
  if d.id is null then -- the same tap from two places at once
    select * into d from public.deposits where family_id = v_family and idempotency_key = 'dep:' || p_idempotency_key;
    return to_jsonb(d) || jsonb_build_object('repeat', true);
  end if;
  perform private.provider_call('payments', 'payment.collect', 'deposit:' || d.id, d.id, jsonb_build_object('amount', v_amt, 'method', p_method));
  perform private.audit(v_family, 'deposit_requested', v_amt, jsonb_build_object('teen_id', p_teen, 'deposit_id', d.id, 'method', p_method));
  perform private.advance_deposit(d.id, true);
  select * into d from public.deposits where id = d.id;
  return to_jsonb(d) || jsonb_build_object('free_cash', (select free_cash from public.wallets where teen_id = p_teen),
                                           'agreement', case when a.id is not null then jsonb_build_object('status', a.status, 'max_amount', a.max_amount) end,
                                           'verified', private.family_verified(v_family) and private.teen_account_open(p_teen));
end $$;

-- ------------------------------------------------------------------ steady plan
create or replace function private.steady_invest(p_teen uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare p public.plans; w public.wallets; v_lines jsonb; v_order uuid;
begin
  select * into p from public.plans where teen_id = p_teen and kind = 'steady' for update;
  if not found or not p.active then return null; end if;
  select * into w from public.wallets where teen_id = p_teen for update;
  if w.steady_cash < p.auto_amount or private.split_problem(p.etf_split, w.steady_cash) <> '' then return null; end if;
  if exists (select 1 from jsonb_object_keys(p.etf_split) k join public.etfs e on e.code = k where e.status in ('closed_to_new', 'closed')) then return null; end if;
  update public.wallets set steady_cash = 0, updated_at = now() where teen_id = p_teen;
  select jsonb_agg(jsonb_build_object('etf_code', etf_code, 'amount', amount)) into v_lines from private.split_lines(p.etf_split, w.steady_cash);
  -- One investment per day at most, and never the same day's money twice.
  v_order := private.place_order(p_teen, 'steady', v_lines, 'steady:' || p.id || ':' || private.syd_today() || ':' || (
    select count(*) from public.orders where teen_id = p_teen and kind = 'steady'));
  insert into public.audit_log (family_id, actor, action, amount, details)
  values (p.family_id, null, 'steady_auto_invest', w.steady_cash, jsonb_build_object('teen_id', p_teen, 'order_id', v_order, 'split', p.etf_split));
  return v_order;
end $$;
revoke all on function private.steady_invest(uuid) from public, anon, authenticated;

create or replace function private.steady_deposit(p_plan public.plans, p_due date, p_key text, p_retry_of uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; a public.payto_agreements; v_demo boolean; v_family uuid := p_plan.family_id;
begin
  v_demo := exists (select 1 from public.families f where f.id = v_family and f.is_demo);
  if not v_demo then a := private.payto_for(p_plan.teen_id, 'steady', p_plan.amount, p_plan.frequency); end if;
  insert into public.deposits (family_id, teen_id, method, source, amount, status, reference, provider, provider_ref, requested_at, idempotency_key, agreement_id, retry_of)
  values (v_family, p_plan.teen_id, 'payto', 'steady_plan', p_plan.amount, 'requested', 'TI' || private.family_code(v_family) || upper(left(md5(p_plan.teen_id::text), 3)),
          private.provider('payments'), case when private.provider('payments') = 'stub' then 'STUB-' || upper(left(md5(gen_random_uuid()::text), 10)) end, now(), p_key, a.id, p_retry_of)
  on conflict (family_id, idempotency_key) do nothing returning id into v_id;
  if v_id is not null then
    perform private.provider_call('payments', 'payment.collect', 'deposit:' || v_id, v_id, jsonb_build_object('amount', p_plan.amount, 'method', 'payto', 'due', p_due));
    perform private.advance_deposit(v_id, true);
  end if;
  return v_id;
end $$;
revoke all on function private.steady_deposit(public.plans, date, text, uuid) from public, anon, authenticated;

create or replace function private.steady_plan_run(p_plan uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare p public.plans; v_today date := private.syd_today(); v_due date; v_old uuid; v_bank boolean;
begin
  select * into p from public.plans where id = p_plan and kind = 'steady' and active and (next_due <= v_today or retry_on <= v_today) for update skip locked;
  if not found then return false; end if;
  v_bank := exists (select 1 from public.nominated_accounts where family_id = p.family_id) or exists (select 1 from public.families f where f.id = p.family_id and f.is_demo);
  if not v_bank then
    -- There is nowhere to collect from yet. The parent is told once; nothing is recorded as paid.
    while p.next_due <= v_today loop p.next_due := private.next_due(p.next_due, p.frequency, p.due_day); end loop;
    if p.paused_reason is distinct from 'needs_bank' then
      perform private.push_parents(p.family_id, 'steady', 'Steady plan needs your bank account', 'Add your bank account so the plan can collect its payments.', null, '/parent/invest/money');
    end if;
    update public.plans set next_due = p.next_due, paused_reason = 'needs_bank' where id = p.id;
    return true;
  end if;
  if p.paused_reason = 'needs_bank' then update public.plans set paused_reason = null where id = p.id; end if;
  perform set_config('app.steady_run', 'on', true);
  if p.retry_on <= v_today then
    v_old := p.retry_deposit;
    update public.plans set retry_on = null, retry_deposit = null where id = p.id;
    perform private.steady_deposit(p, v_today, 'steady:' || p.id || ':retry:' || v_old, v_old);
    select * into p from public.plans where id = p_plan for update;
  end if;
  while p.active and p.next_due <= v_today loop
    v_due := p.next_due;
    p.next_due := private.next_due(p.next_due, p.frequency, p.due_day);
    update public.plans set next_due = p.next_due where id = p.id;
    perform private.steady_deposit(p, v_due, 'steady:' || p.id || ':' || v_due);
    select active into p.active from public.plans where id = p.id;
  end loop;
  perform set_config('app.steady_run', '', true);
  perform private.steady_invest(p.teen_id);
  return true;
end $$;

create or replace function private.steady_tick()
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; n integer := 0; v_err text;
begin
  if private.syd_now()::time < time '09:00' then return 0; end if;
  for r in select id from public.plans p
            where kind = 'steady' and active and (next_due <= private.syd_today() or retry_on <= private.syd_today())
              and not private.job_item_resting('steady', p.id::text)
            order by next_due limit 200 loop
    begin
      if private.steady_plan_run(r.id) then n := n + 1; end if;
      perform private.job_item_ok('steady', r.id::text);
    exception when others then
      get stacked diagnostics v_err = message_text;
      perform private.job_item_failed('steady', r.id::text, sqlstate || ' ' || v_err);
    end;
  end loop;
  return n;
end $$;

create or replace function public.save_steady_plan(p_teen uuid, p_amount numeric, p_frequency text, p_split jsonb, p_auto_amount numeric, p_active boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := private.require_my_teen(p_teen);
  v_amt numeric := round(p_amount, 2);
  v_auto numeric := round(p_auto_amount, 2);
  v_problem text; old public.plans; v_next date; p public.plans; a public.payto_agreements; v_on boolean := coalesce(p_active, true);
begin
  if v_amt is null or v_amt <= 0 then raise exception 'Enter an amount above $0.'; end if;
  if v_amt >= 1e10 then raise exception 'That amount is too big.'; end if;
  if p_frequency not in ('weekly', 'fortnightly', 'monthly') then raise exception 'Choose weekly, fortnightly or monthly.'; end if;
  if v_auto is null or v_auto < 100 then raise exception 'The auto-invest amount must be at least $100.'; end if;
  perform private.check_split(p_split);
  v_problem := private.split_problem(p_split, v_auto);
  if v_problem <> '' then raise exception '%', v_problem; end if;
  if v_on and exists (select 1 from public.closures c where c.family_id = v_family and c.status in ('open', 'cooling') and (c.teen_id is null or c.teen_id = p_teen)) then
    raise exception 'This account is being closed, so the plan can''t start.' using hint = 'closing';
  end if;
  if v_on and exists (select 1 from jsonb_object_keys(p_split) k join public.etfs e on e.code = k where e.status in ('closed_to_new', 'closed')) then
    raise exception 'One of these funds isn''t taking new money. Choose another fund.' using hint = 'fund_closed';
  end if;

  select * into old from public.plans where teen_id = p_teen and kind = 'steady' for update;
  if old.next_due is not null and old.active and v_on and old.frequency = p_frequency then
    v_next := old.next_due;
  else
    v_next := private.syd_today() + case when private.syd_now()::time < time '09:00' then 0 else 1 end;
  end if;
  update public.plans set amount = v_amt, frequency = p_frequency, etf_split = p_split, auto_amount = v_auto,
         active = v_on, next_due = case when v_on then v_next end, updated_at = now(),
         retry_on = case when v_on then retry_on end, retry_deposit = case when v_on then retry_deposit end,
         paused_reason = case when v_on and not exists (select 1 from public.nominated_accounts where family_id = v_family)
                               and not exists (select 1 from public.families f where f.id = v_family and f.is_demo) then 'needs_bank' end
   where teen_id = p_teen and kind = 'steady' returning * into p;
  if v_on and p.paused_reason is null and not exists (select 1 from public.families f where f.id = v_family and f.is_demo) then
    a := private.payto_for(p_teen, 'steady', v_amt, p_frequency);
  end if;
  perform private.audit(v_family, case when p.active then 'steady_plan_saved' else 'steady_plan_paused' end, v_amt,
    jsonb_build_object('teen_id', p_teen, 'frequency', p_frequency, 'split', p_split, 'auto_amount', v_auto, 'next_due', p.next_due));
  return to_jsonb(p) || jsonb_build_object('agreement', case when a.id is not null then jsonb_build_object('status', a.status, 'max_amount', a.max_amount) end);
end $$;

-- ------------------------------------------------------------------ bank account changes, freezes and flags (S6, S7)
alter table public.nominated_accounts
  add column changed_at timestamptz,
  add column withdraw_from timestamptz; -- withdrawals wait until then after a change

create table public.money_freezes (
  id         uuid primary key default gen_random_uuid(),
  family_id  uuid not null references public.families(id) on delete cascade,
  by_owner   boolean not null default false,
  reason     text not null check (reason in ('parent', 'not_me', 'owner')),
  note       text,
  created_by uuid,
  created_at timestamptz not null default now(),
  lifted_at  timestamptz, lifted_by uuid
);
create unique index money_freezes_one on public.money_freezes (family_id) where lifted_at is null;
create index money_freezes_family on public.money_freezes (family_id);
alter table public.money_freezes enable row level security;
create policy money_freezes_parent on public.money_freezes for select to authenticated using (
  (select private.is_parent()) and family_id = (select private.jwt_family_id()));
grant select (id, family_id, by_owner, reason, created_at, lifted_at) on public.money_freezes to authenticated;
grant select, insert, update, delete on public.money_freezes to service_role;

create table private.flags (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families(id) on delete cascade,
  kind        text not null,
  subject_id  uuid,
  detail      jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  reviewed_at timestamptz, reviewed_by uuid,
  outcome     text check (outcome in ('fine', 'stopped')),
  note        text
);
create index flags_open on private.flags (created_at) where reviewed_at is null;
create index flags_family on private.flags (family_id);
alter table private.flags enable row level security;
alter table public.withdrawals add column hold text check (hold in ('check'));
-- What the money is for. The account belongs to the teen, so money out is for them. Empty on older app versions.
alter table public.withdrawals add column purpose text check (char_length(purpose) between 2 and 120);
alter table public.deposits add column bank_cleared_at timestamptz; -- the bank has paid, but the account isn't fully open yet

-- A code from the authenticator app in the last 5 minutes. The parent PIN alone isn't enough.
create or replace function private.require_authenticator()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (select 1 from public.families f where f.id = private.jwt_family_id() and f.is_demo) then return; end if;
  if coalesce((select max((a ->> 'timestamp')::bigint) from jsonb_array_elements(
        case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end) a
       where a ->> 'method' in ('totp', 'mfa/totp')), 0) > extract(epoch from now()) - 300 then return; end if;
  raise exception 'Enter the 6-digit code from your authenticator app to do this.' using errcode = '42501', hint = 'totp_required';
end $$;
create or replace function private.frozen(p_family uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.money_freezes where family_id = p_family and lifted_at is null)
$$;
revoke all on function private.require_authenticator(), private.frozen(uuid) from public, anon, authenticated;

create or replace function public.save_nominated_account(p_name text, p_bsb text, p_last3 text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := private.require_parent();
  v_name text := private.clean_text(p_name, 60);
  v_bsb text := regexp_replace(coalesce(p_bsb, ''), '[\s-]', '', 'g');
  v_last text := coalesce(p_last3, '');
  old public.nominated_accounts; v_until timestamptz; v_change boolean;
begin
  perform private.require_recent_auth();
  if v_name is null or char_length(v_name) < 2 then raise exception 'Enter the name on the bank account.'; end if;
  if v_bsb !~ '^[0-9]{6}$' then raise exception 'Enter a 6-digit BSB, like 062-000.'; end if;
  if v_last !~ '^[0-9]{3}$' then raise exception 'Enter the account number.'; end if;
  select * into old from public.nominated_accounts where family_id = v_family for update;
  if found and old.account_name = v_name and old.bsb = v_bsb and old.account_last3 = v_last then return public.account_state(); end if;
  v_change := old.family_id is not null;
  if v_change then
    if private.frozen(v_family) then raise exception 'Money out is frozen, so the bank account can''t be changed. Unfreeze it first.' using hint = 'frozen'; end if;
    perform private.require_authenticator();
    v_until := now() + make_interval(hours => least(greatest(coalesce(private.setting('bank_hold_hours'), 24), 24), 48)::integer);
  end if;
  insert into public.nominated_accounts as na (family_id, account_name, bsb, account_last3, updated_at, changed_at, withdraw_from)
  values (v_family, v_name, v_bsb, v_last, now(), case when v_change then now() end, v_until)
  on conflict (family_id) do update set account_name = excluded.account_name, bsb = excluded.bsb,
    account_last3 = excluded.account_last3, updated_at = now(), changed_at = excluded.changed_at, withdraw_from = excluded.withdraw_from;
  update public.plans set paused_reason = null where family_id = v_family and paused_reason = 'needs_bank';
  perform private.audit(v_family, case when v_change then 'bank_account_changed' else 'bank_account_saved' end, null, jsonb_build_object('bsb', v_bsb, 'last3', v_last));
  perform private.push_parents(v_family, 'bank', case when v_change then 'Bank account changed' else 'Bank account added' end,
    case when v_change then 'Withdrawals start again ' || to_char(v_until at time zone 'Australia/Sydney', 'FMDy FMDD Mon, FMHH12:MI am') || '. Wasn''t you? Freeze money out now.'
         else 'Wasn''t you? Freeze money out now.' end, null, '/parent/invest/money?s=safety');
  return public.account_state();
end $$;

create or replace function public.freeze_money_out(p_reason text default 'parent')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.require_parent(); v_reason text := case when p_reason = 'not_me' then 'not_me' else 'parent' end;
begin
  -- Freezing is always allowed straight away: no PIN stands between a parent and stopping money leaving.
  insert into public.money_freezes (family_id, reason, created_by) values (v_family, v_reason, auth.uid()) on conflict do nothing;
  if found then
    perform private.audit(v_family, 'money_frozen', null, jsonb_build_object('reason', v_reason));
    if v_reason = 'not_me' then insert into private.flags (family_id, kind, detail) values (v_family, 'not_me', '{}'); end if;
    perform private.push_parents(v_family, 'freeze', 'Money out is frozen', 'Nothing can be withdrawn until you unfreeze it with your authenticator code.', null, '/parent/invest/money?s=safety');
  end if;
  return public.money_safety();
end $$;

create or replace function public.unfreeze_money_out()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.require_parent(); f public.money_freezes;
begin
  perform private.require_authenticator();
  select * into f from public.money_freezes where family_id = v_family and lifted_at is null for update;
  if found then
    if f.by_owner then raise exception 'We paused money out to keep your family safe. Contact us from Help and we''ll sort it out together.' using hint = 'owner_freeze'; end if;
    update public.money_freezes set lifted_at = now(), lifted_by = auth.uid() where id = f.id;
    perform private.audit(v_family, 'money_unfrozen', null, '{}'::jsonb);
    perform private.push_parents(v_family, 'freeze', 'Money out is on again', 'Withdrawals can be made again.', null, '/parent/invest/money?s=safety');
  end if;
  return public.money_safety();
end $$;

create or replace function public.money_safety()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_family uuid := private.require_parent();
begin
  return jsonb_build_object(
    'frozen', (select jsonb_build_object('since', f.created_at, 'by_owner', f.by_owner, 'reason', f.reason) from public.money_freezes f where f.family_id = v_family and f.lifted_at is null),
    'bank_changed_at', (select changed_at from public.nominated_accounts where family_id = v_family),
    'withdraw_from', (select case when withdraw_from > now() then withdraw_from end from public.nominated_accounts where family_id = v_family),
    'check_amount', private.setting('check_amount'), 'max_deposit', private.setting('max_deposit'));
end $$;
revoke all on function public.freeze_money_out(text), public.unfreeze_money_out(), public.money_safety() from public, anon;
grant execute on function public.freeze_money_out(text), public.unfreeze_money_out(), public.money_safety() to authenticated;

-- One function with an extra optional answer, so an older app version still calls the same one.
drop function public.request_withdrawal(uuid, numeric, text);
create function public.request_withdrawal(p_teen uuid, p_amount numeric, p_idempotency_key text, p_purpose text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := private.require_my_teen(p_teen);
  v_amt numeric := round(p_amount, 2);
  na public.nominated_accounts; w public.wallets; x public.withdrawals; v_hold text; v_for text := nullif(btrim(p_purpose), '');
begin
  if p_idempotency_key is null or char_length(p_idempotency_key) < 8 then raise exception 'Missing idempotency key.'; end if;
  perform 1 from public.wallets where teen_id = p_teen for update;
  select * into x from public.withdrawals where family_id = v_family and idempotency_key = 'wd:' || p_idempotency_key;
  if found then return to_jsonb(x) || jsonb_build_object('repeat', true); end if;
  perform private.require_recent_auth();
  if exists (select 1 from public.families f where f.id = v_family and f.is_demo) then
    raise exception 'The demo family can''t withdraw money.';
  end if;
  if private.frozen(v_family) then raise exception 'Money out is frozen. Unfreeze it first.' using hint = 'frozen'; end if;
  if not private.family_verified(v_family) then
    raise exception 'Withdrawals open once your identity check is complete.' using hint = 'not_verified';
  end if;
  if not private.teen_account_open(p_teen) then
    raise exception 'Withdrawals open once this teen''s account details are complete.' using hint = 'need_teen';
  end if;
  select * into na from public.nominated_accounts where family_id = v_family;
  if not found then raise exception 'Add your bank account first.' using hint = 'need_bank'; end if;
  if na.withdraw_from > now() then
    raise exception 'Your bank account changed, so withdrawals start again %. This keeps your money safe.', to_char(na.withdraw_from at time zone 'Australia/Sydney', 'FMDy FMDD Mon, FMHH12:MI am') using hint = 'bank_hold';
  end if;
  if v_amt is null or v_amt <= 0 then raise exception 'Enter an amount above $0.'; end if;
  if char_length(v_for) not between 2 and 120 then raise exception 'Say what it''s for in 2 to 120 letters.'; end if;
  select * into w from public.wallets where teen_id = p_teen for update;
  if v_amt > w.free_cash then
    raise exception 'The cash account has % free to withdraw.', private.money(w.free_cash);
  end if;
  -- A new phone, a new bank account and a large withdrawal together: someone looks before it leaves.
  if v_amt >= coalesce(private.setting('flag_withdrawal'), 1000) and na.created_at < now() - interval '1 second'
     and coalesce(na.changed_at, na.created_at) > now() - interval '7 days'
     and exists (select 1 from public.parent_pins p where p.parent_id = auth.uid() and p.disabled_at is null and p.created_at > now() - interval '7 days')
     and exists (select 1 from public.parents p where p.id = auth.uid() and p.created_at < now() - interval '8 days') then
    v_hold := 'check';
  end if;
  update public.wallets set free_cash = free_cash - v_amt, updated_at = now() where teen_id = p_teen returning * into w;
  insert into public.withdrawals (family_id, teen_id, amount, status, account_name, bsb, account_last3, provider, provider_ref, requested_by, idempotency_key, hold, purpose)
  values (v_family, p_teen, v_amt, 'requested', na.account_name, na.bsb, na.account_last3, private.provider('payments'),
          case when private.provider('payments') = 'stub' then 'STUB-' || upper(left(md5(gen_random_uuid()::text), 10)) end, auth.uid(), 'wd:' || p_idempotency_key, v_hold, v_for)
  returning * into x;
  if v_hold is null then
    perform private.provider_call('payments', 'payment.pay_out', 'withdrawal:' || x.id, x.id, jsonb_build_object('amount', v_amt));
  else
    insert into private.flags (family_id, kind, subject_id, detail) values (v_family, 'new_phone_new_bank_large', x.id, jsonb_build_object('amount', v_amt));
  end if;
  perform private.audit(v_family, 'withdrawal_requested', v_amt, jsonb_strip_nulls(jsonb_build_object('teen_id', p_teen, 'withdrawal_id', x.id, 'free_cash', w.free_cash, 'purpose', v_for)));
  perform private.push_parents(v_family, 'withdrawal', 'Withdrawal requested', 'A withdrawal to your bank account was asked for. Wasn''t you? Freeze money out now.',
    private.money_cents(v_amt) || ' to the account ending ' || na.account_last3 || '. Wasn''t you? Freeze money out now.', '/parent/invest/money?s=safety');
  return to_jsonb(x) || jsonb_build_object('free_cash', w.free_cash);
end $$;
revoke all on function public.request_withdrawal(uuid, numeric, text, text) from public, anon;
grant execute on function public.request_withdrawal(uuid, numeric, text, text) to authenticated;

create or replace function private.finish_withdrawal(p_id uuid, p_paid boolean, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare x public.withdrawals;
begin
  select * into x from public.withdrawals where id = p_id for update;
  -- A bank can still send a paid withdrawal back.
  if not found or x.status = 'failed' or (x.status = 'paid' and p_paid) then return; end if;
  if p_paid then
    update public.withdrawals set status = 'paid', paid_at = now(), hold = null where id = p_id;
    perform private.audit(x.family_id, 'withdrawal_paid', x.amount, jsonb_build_object('teen_id', x.teen_id, 'withdrawal_id', x.id));
    perform private.push_parents(x.family_id, 'withdrawal', 'Withdrawal paid', 'The money is on its way to your bank account.',
      private.money_cents(x.amount) || ' was paid to the account ending ' || x.account_last3 || '.', '/parent/invest/money');
  else
    update public.withdrawals set status = 'failed', failed_at = now(), fail_reason = p_reason, hold = null where id = p_id;
    update public.wallets set free_cash = free_cash + x.amount, updated_at = now() where teen_id = x.teen_id;
    perform private.audit(x.family_id, 'withdrawal_failed', x.amount, jsonb_build_object('teen_id', x.teen_id, 'withdrawal_id', x.id));
    perform private.push_parents(x.family_id, 'withdrawal', 'Withdrawal didn''t go through', 'The money is back in the cash account.',
      private.money_cents(x.amount) || ' is back in the cash account.', '/parent/invest/money');
  end if;
end $$;
revoke all on function private.finish_withdrawal(uuid, boolean, text) from public, anon, authenticated;

create or replace function private.advance_withdrawal(p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare x public.withdrawals;
begin
  select * into x from public.withdrawals where id = p_id for update;
  if not found or x.status in ('paid', 'failed') then return x.status; end if;
  if x.hold is not null or private.frozen(x.family_id) or x.provider <> 'stub' then return x.status; end if;
  if x.status = 'requested' then
    if x.requested_at > now() - interval '30 seconds' then return x.status; end if;
    update public.withdrawals set status = 'pending', pending_at = now() where id = p_id;
    return 'pending';
  end if;
  if private.payment_fails(x.family_id, x.amount) then
    perform private.provider_event('payments', 'STUB-WD-' || x.id || ':failed', 'payout.failed', x.id, '{"reason": "The bank returned this payment. The money is back in the cash account."}');
  else
    perform private.provider_event('payments', 'STUB-WD-' || x.id || ':paid', 'payout.paid', x.id, '{}');
  end if;
  return (select status from public.withdrawals where id = p_id);
end $$;

-- Moves open payments along each minute. A payment that is only waiting for something (the account
-- to be opened, an agreement to be approved, a check, another provider) isn't picked up, so however
-- many wait they never hold up the rest. One that fails is tried again later and shows as stuck.
create or replace function private.payments_tick()
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; n integer := 0;
begin
  for r in select d.id from public.deposits d
            where d.status in ('requested', 'pending') and d.provider = 'stub'
              and not exists (select 1 from public.payto_agreements a where a.id = d.agreement_id and a.status = 'awaiting' and d.status = 'requested')
              and (d.status = 'requested' or (private.family_verified(d.family_id) and private.teen_account_open(d.teen_id)))
              and not private.job_item_resting('payments', 'deposit ' || d.id)
            order by d.requested_at limit 500 loop
    begin
      perform private.advance_deposit(r.id); n := n + 1;
      perform private.job_item_ok('payments', 'deposit ' || r.id);
    exception when others then perform private.job_item_failed('payments', 'deposit ' || r.id, sqlstate); end;
  end loop;
  -- Money that arrived while the account was still being opened.
  for r in select d.id from public.deposits d where d.status in ('requested', 'pending') and d.bank_cleared_at is not null
              and private.family_verified(d.family_id) and private.teen_account_open(d.teen_id) and not private.job_item_resting('payments', 'deposit ' || d.id) limit 500 loop
    begin
      perform private.clear_deposit(r.id); n := n + 1;
      perform private.job_item_ok('payments', 'deposit ' || r.id);
    exception when others then perform private.job_item_failed('payments', 'deposit ' || r.id, sqlstate); end;
  end loop;
  for r in select x.id from public.withdrawals x
            where x.status in ('requested', 'pending') and x.provider = 'stub' and x.hold is null and not private.frozen(x.family_id)
              and not private.job_item_resting('payments', 'withdrawal ' || x.id)
            order by x.requested_at limit 500 loop
    begin
      perform private.advance_withdrawal(r.id); n := n + 1;
      perform private.job_item_ok('payments', 'withdrawal ' || r.id);
    exception when others then perform private.job_item_failed('payments', 'withdrawal ' || r.id, sqlstate); end;
  end loop;
  return n;
end $$;


-- ------------------------------------------------------------------ every provider's answer comes in here
create or replace function private.provider_event(p_kind text, p_event_id text, p_type text, p_subject uuid, p_payload jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare v_id bigint; v_result text := 'applied'; v_reason text := nullif(p_payload ->> 'reason', '');
begin
  insert into private.provider_events (kind, event_id, type, subject_id, payload) values (p_kind, p_event_id, p_type, p_subject, coalesce(p_payload, '{}'::jsonb))
  on conflict (kind, event_id) do nothing returning id into v_id;
  if v_id is null then return 'repeat'; end if;
  -- Each provider may only speak about its own work: a price feed can't clear a payment.
  if not (case p_kind when 'broker' then p_type like 'order.%' when 'payments' then p_type ~ '^(agreement|payment|payout)\.' when 'prices' then p_type = 'price' else false end) then v_result := 'unknown type';
  elsif p_kind = 'broker' and not exists (select 1 from public.orders where id = p_subject) then v_result := 'unknown order';
  elsif p_type = 'order.accepted' then
    update public.orders set status = 'submitted', submitted_at = public.app_now(), broker_ref = coalesce(p_payload ->> 'ref', broker_ref) where id = p_subject and status = 'waiting';
  elsif p_type in ('order.part_filled', 'order.filled') then
    if (select status from public.orders where id = p_subject) not in ('waiting', 'submitted', 'part_filled') then v_result := 'too late';
    else perform private.apply_fill(p_subject, p_payload -> 'lines', p_type = 'order.filled', p_payload ->> 'ref'); end if;
  elsif p_type = 'order.rejected' then perform private.end_order(p_subject, 'rejected', coalesce(v_reason, 'The broker couldn''t place this order.'));
  elsif p_type = 'order.expired' then perform private.end_order(p_subject, 'expired', coalesce(v_reason, 'The order ran out of time.'));
  elsif p_type = 'order.cancelled' then perform private.end_order(p_subject, 'cancelled', null);
  elsif p_type like 'agreement.%' then v_result := private.agreement_answer(p_subject, p_type, p_payload ->> 'ref');
  elsif p_type = 'payment.pending' then update public.deposits set status = 'pending', pending_at = now() where id = p_subject and status = 'requested';
  elsif p_type = 'payment.cleared' then
    if exists (select 1 from public.deposits d where d.id = p_subject and private.family_verified(d.family_id) and private.teen_account_open(d.teen_id))
      then v_result := private.clear_deposit(p_subject); else
      update public.deposits set status = 'pending', pending_at = coalesce(pending_at, now()), bank_cleared_at = coalesce(bank_cleared_at, now()) where id = p_subject and status in ('requested', 'pending');
      v_result := 'held'; end if;
  elsif p_type = 'payment.failed' then perform private.fail_deposit(p_subject, coalesce(v_reason, 'The bank declined this payment. No money moved.'));
  elsif p_type = 'payout.paid' then perform private.finish_withdrawal(p_subject, true, null);
  elsif p_type = 'payout.failed' then perform private.finish_withdrawal(p_subject, false, coalesce(v_reason, 'The bank returned this payment. The money is back in the cash account.'));
  elsif p_type = 'price' then
    v_result := private.accept_price(p_payload ->> 'code', (p_payload ->> 'date')::date, (p_payload ->> 'price')::numeric);
    if v_result = 'saved' then perform private.refresh_quotes(); end if;
  else v_result := 'unknown type'; end if;
  -- An answer that came too late to use means our records and theirs may differ, so a person looks.
  if v_result = 'too late' or (p_type = 'payment.cleared' and v_result = 'failed') then
    insert into private.flags (family_id, kind, detail)
    select x.family_id, 'late_answer', jsonb_build_object('event', p_type, 'item', p_subject)
      from (select family_id from public.orders where id = p_subject union all select family_id from public.deposits where id = p_subject) x;
  end if;
  update private.provider_events set applied_at = now(), result = v_result where id = v_id;
  update private.provider_calls set status = case when p_type like '%.failed' or p_type in ('order.rejected', 'agreement.declined') then 'failed'
           when p_type in ('order.filled', 'payment.cleared', 'payout.paid', 'agreement.approved') then 'done' else 'accepted' end, updated_at = now()
   where subject_id = p_subject and status not in ('done', 'failed');
  return v_result;
end $$;
revoke all on function private.provider_event(text, text, text, uuid, jsonb) from public, anon, authenticated;

-- The signed webhook (Edge Function provider-webhook) calls this after it has checked the signature.
-- A stand-in is never driven from outside: only a provider that is switched on can send events.
create or replace function public.svc_provider_event(p_kind text, p_event_id text, p_type text, p_subject uuid, p_payload jsonb)
returns text language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_service();
  if private.provider(p_kind) = 'stub' then raise exception 'No provider is switched on for %.', p_kind; end if;
  return private.provider_event(p_kind, p_event_id, p_type, p_subject, p_payload);
end $$;
revoke all on function public.svc_provider_event(text, text, text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.svc_provider_event(text, text, text, uuid, jsonb) to service_role;

-- ------------------------------------------------------------------ the minute job: settlements and distributions join it
create or replace procedure private.run_step(p_job text, p_sql text, p_loop boolean default false)
language plpgsql as $$
declare n integer; k integer := 0; v_err text;
begin
  loop
    begin
      execute p_sql into n; perform private.job_done(p_job);
    exception when others then
      n := 0; get stacked diagnostics v_err = message_text; perform private.job_done(p_job, sqlstate || ' ' || v_err);
    end;
    k := k + 1;
    exit when not p_loop or coalesce(n, 0) < 200 or k >= 10;
  end loop;
end $$;
revoke all on procedure private.run_step(text, text, boolean) from public, anon, authenticated;

create or replace procedure private.minute_tick()
language plpgsql as $$
begin
  call private.run_step('prices', 'select private.ensure_prices()'); commit;
  call private.run_step('settlements', 'select private.settle_tick()', true); commit;
  call private.run_step('steady', 'select private.steady_tick()', true); commit;
  call private.run_step('distributions', 'select private.distribution_tick()'); commit;
  call private.run_step('orders', 'select private.fill_waiting_orders()', true); commit;
  call private.run_step('payments', 'select private.payments_tick()'); commit;
  call private.run_step('push', 'select 1 from (select private.push_kick()) x'); commit;
end $$;

-- Plans that are already on, in families with no bank account: tell the parent now, before a payment
-- is missed. The app shows the same thing on Home and on the plan. Each family hears it once.
create or replace function private.warn_plans_without_bank()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_family uuid; n integer := 0;
begin
  for v_family in
    with u as (update public.plans pl set paused_reason = 'needs_bank'
                where pl.kind = 'steady' and pl.active and pl.paused_reason is null
                  and not exists (select 1 from public.nominated_accounts a where a.family_id = pl.family_id)
                  and not exists (select 1 from public.families f where f.id = pl.family_id and f.is_demo)
                returning pl.family_id)
    select distinct family_id from u
  loop
    perform private.push_parents(v_family, 'steady', 'Steady plan needs your bank account', 'Add your bank account before the next payment, so the plan can collect it.', null, '/parent/invest/money');
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function private.warn_plans_without_bank() from public, anon, authenticated;
select private.warn_plans_without_bank();
