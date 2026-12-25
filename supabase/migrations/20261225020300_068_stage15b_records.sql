-- Stage 15b (M3, M9, M15, M16, M17, M7 for new demo copies). Records that agree, stay put and can all be opened.

insert into public.app_settings (key, value, note) values
  ('recon_stuck_days', 3, 'Trading days before an order, payment or settlement still open counts as stuck')
on conflict (key) do nothing;

-- ------------------------------------------------------------------ every movement of cash, one line each
create or replace function private.cash_lines(p_teen uuid)
returns table (at timestamptz, what text, amount numeric, ref uuid)
language sql stable security definer set search_path = '' as $$
  select d.cleared_at, case d.source when 'steady_plan' then 'steady_deposit' else 'deposit' end, d.amount, d.id from public.deposits d where d.teen_id = p_teen and d.status = 'cleared'
  union all -- money from before deposits had records
  select l.created_at, 'older_money', l.amount, null from public.audit_log l
   where l.action = 'practice_money_added' and l.details ->> 'teen_id' = p_teen::text and not (l.details ? 'deposit_id')
     and l.family_id = (select family_id from public.teens where id = p_teen)
  union all
  select l.created_at, 'older_money', l.amount, null from public.audit_log l
   where l.action = 'steady_deposit' and l.details ->> 'teen_id' = p_teen::text and not (l.details ? 'deposit_id')
     and l.family_id = (select family_id from public.teens where id = p_teen)
     and not exists (select 1 from public.deposits d where d.teen_id = p_teen and d.source = 'steady_plan' and d.status = 'cleared'
                      and d.idempotency_key like 'steady:%:' || (l.details ->> 'due'))
  union all
  select w.requested_at, 'withdrawal', -w.amount, w.id from public.withdrawals w where w.teen_id = p_teen
  union all
  select w.failed_at, 'withdrawal_returned', w.amount, w.id from public.withdrawals w where w.teen_id = p_teen and w.status = 'failed'
  union all
  select o.placed_at, 'buy', -(coalesce(o.asked_amount, o.amount) + o.fee), o.id from public.orders o where o.teen_id = p_teen and o.kind <> 'sell'
  union all
  select coalesce(o.ended_at, o.cancelled_at, o.filled_at), 'refund',
         case when o.status in ('cancelled', 'rejected', 'expired') then o.amount + o.fee else o.refunded end, o.id
    from public.orders o where o.teen_id = p_teen and o.kind <> 'sell' and (o.status in ('cancelled', 'rejected', 'expired') or o.refunded > 0)
  union all
  select s.settled_at, 'sale', s.amount, s.order_id from public.settlements s where s.teen_id = p_teen and s.settled_at is not null
  union all
  select p.paid_at, 'distribution', p.amount, p.id from public.distribution_payments p where p.teen_id = p_teen
$$;

create or replace function private.cash_on(p_teen uuid, p_d date)
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount), 0) from private.cash_lines(p_teen) where (at at time zone 'Australia/Sydney')::date <= p_d
$$;
revoke all on function private.cash_lines(uuid), private.cash_on(uuid, date) from public, anon, authenticated;

-- ------------------------------------------------------------------ holdings, value and history: one way of rounding
create or replace function private.holdings_on(p_teen uuid, p_d date)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('etf_code', h.etf_code, 'name', e.name, 'units', round(h.u, 6), 'cost', h.a,
           'price', h.price, 'price_date', h.pd, 'value', round(h.u * coalesce(h.price, 0), 2)) order by h.etf_code), '[]'::jsonb)
    from (select f.etf_code, sum(f.units) u, sum(f.amount) a, px.price, px.date pd
            from private.filled_lines(p_teen) f
            left join lateral (select p.price, p.date from public.prices p where p.etf_code = f.etf_code and p.date <= p_d order by p.date desc limit 1) px on true
           where f.d <= p_d group by f.etf_code, px.price, px.date having sum(f.units) > 0) h
    join public.etfs e on e.code = h.etf_code
$$;

create or replace function private.value_at(p_teen uuid, p_d date)
returns table (value numeric, put_in numeric) language sql stable security definer set search_path = '' as $$
  select coalesce(sum((h ->> 'value')::numeric), 0), coalesce(sum((h ->> 'cost')::numeric), 0) from jsonb_array_elements(private.holdings_on(p_teen, p_d)) h
$$;

create or replace function public.portfolio_history(p_teen uuid, p_from date default null, p_to date default null)
returns table (date date, value numeric, put_in numeric) language plpgsql stable security definer set search_path = '' as $$
declare v_to date := least(coalesce(p_to, private.syd_today()), private.syd_today()); v_first date; v_from date;
begin
  if not private.can_read_teen(p_teen, true) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select min(d) into v_first from private.filled_lines(p_teen);
  if v_first is null then return; end if;
  v_from := greatest(coalesce(p_from, v_first), v_first);
  return query
  with lines as (select * from private.filled_lines(p_teen)),
       days as (select distinct p.date from public.prices p where p.date between v_from and v_to),
       held as (
         select dd.date, l.etf_code, sum(l.units) u
           from days dd join lines l on l.d <= dd.date
          group by dd.date, l.etf_code)
  select dd.date,
         coalesce((select sum(round(h.u * p.price, 2)) from held h -- the last price known that day, as everywhere else
                     cross join lateral (select x.price from public.prices x where x.etf_code = h.etf_code and x.date <= h.date order by x.date desc limit 1) p
                    where h.date = dd.date), 0)::numeric,
         coalesce((select sum(l.amount) from lines l where l.d <= dd.date), 0)::numeric
    from days dd
   order by dd.date;
end $$;

-- Where the units held today came from. Sales use the oldest units first, so the parts always add up.
create or replace function private.held_by_source(p_teen uuid)
returns table (etf_code text, kind text, level integer, units numeric, cost numeric, first_on date)
language sql stable security definer set search_path = '' as $$
  select x.etf_code, x.kind, x.level, sum(x.units), sum(x.cost), min(x.d) from (
    select p.etf_code, p.kind, p.level, p.units_left as units, p.cost_left as cost, p.acquired_on as d from private.parcels p
     where p.teen_id = p_teen and p.units_left > 0 and private.can_read_teen(p_teen, true)
    union all
    select l.etf_code, o.kind, o.milestone_level, l.units, l.amount, (o.filled_at at time zone 'Australia/Sydney')::date
      from public.orders o join public.order_lines l on l.order_id = o.id
     where o.teen_id = p_teen and o.status = 'filled' and l.units > 0 and private.can_read_teen(p_teen, true)
       and not exists (select 1 from private.parcels p where p.teen_id = p_teen)) x
  group by 1, 2, 3
$$;
revoke all on function private.held_by_source(uuid) from public, anon;
grant execute on function private.held_by_source(uuid) to authenticated, service_role;

create or replace function public.teen_investments(p_teen uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare funds jsonb; tot_v numeric; tot_p numeric; first_d date;
begin
  if not private.can_read_teen(p_teen, true) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  with fl as (select * from private.filled_lines(p_teen)),
       h as (select etf_code, sum(units) u, sum(amount) put_in, min(d) first_d from fl group by etf_code having sum(units) > 0),
       src as (select s.etf_code, jsonb_agg(jsonb_build_object('kind', s.kind, 'level', s.level, 'amount', s.cost) order by s.first_on, s.level) sources
                 from private.held_by_source(p_teen) s group by s.etf_code),
       dist as (select p.etf_code, sum(p.amount) total from public.distribution_payments p where p.teen_id = p_teen group by p.etf_code),
       v0 as (
         select h.*, lp.price, lp.date price_date, round(h.u * lp.price, 2) as value
           from h join public.latest_prices lp on lp.etf_code = h.etf_code),
       v as (select v0.*, sum(v0.value) over () as tot from v0)
  select jsonb_agg(jsonb_build_object(
           'code', e.code, 'name', e.name, 'short_name', e.short_name, 'category', e.category,
           'category_title', c.title, 'plant', private.plant_name(e.category),
           'what', c.purpose, 'moves', c.moves, 'description', e.description, 'fee', e.fee, 'risk', e.risk,
           'units', v.u, 'price', v.price, 'price_date', v.price_date,
           'value', v.value, 'put_in', v.put_in,
           'growth', v.value - v.put_in,
           'growth_pct', case when v.put_in > 0 then round((v.value - v.put_in) / v.put_in * 100, 1) else 0 end,
           'share_pct', case when v.tot > 0 then round(v.value / v.tot * 100, 1) else 0 end,
           'first_bought', v.first_d, 'sources', coalesce(s.sources, '[]'::jsonb), 'distributions', coalesce(di.total, 0),
           'learn_module', private.learn_module_for(e.category)) order by v.value desc, e.code),
         sum(v.value), sum(v.put_in), min(v.first_d)
    into funds, tot_v, tot_p, first_d
    from v join public.etfs e on e.code = v.etf_code
           join public.etf_categories c on c.code = e.category
           left join src s on s.etf_code = v.etf_code
           left join dist di on di.etf_code = v.etf_code;
  return jsonb_build_object(
    'funds', coalesce(funds, '[]'::jsonb),
    'value', coalesce(tot_v, 0), 'put_in', coalesce(tot_p, 0), 'growth', coalesce(tot_v, 0) - coalesce(tot_p, 0),
    'growth_pct', case when coalesce(tot_p, 0) > 0 then round((tot_v - tot_p) / tot_p * 100, 1) else 0 end,
    'first_bought', first_d,
    'distributions', coalesce((select sum(amount) from public.distribution_payments where teen_id = p_teen), 0),
    'sales', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'on', o.filled_at, 'amount', o.amount, 'note', o.note,
                         'fund', (select string_agg(e.short_name, ', ') from public.order_lines l join public.etfs e on e.code = l.etf_code where l.order_id = o.id)) order by o.filled_at desc)
                         from public.orders o where o.teen_id = p_teen and o.kind = 'sell' and o.status = 'filled'), '[]'::jsonb));
end $$;

-- ------------------------------------------------------------------ badges that time earns
create or replace function private.teen_badges(p_teen uuid, p_at date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_kept date; v_held date; v_six date; cert date;
begin
  select earned_on into v_kept from private.kept_badges where teen_id = p_teen and badge = 'dip';
  v_held := least(v_kept, case when private.setting('garden_2027') = 1 then private.held_for_on(p_teen, interval '3 months') end);
  v_six := private.held_for_on(p_teen, interval '6 months');
  select min(done) into cert from (
    select max((mp.passed_at at time zone 'Australia/Sydney')::date) done, count(mp.passed_at) n, count(*) total
      from public.modules mo
      left join public.module_progress mp on mp.module_id = mo.id and mp.teen_id = p_teen
     group by mo.topic_id) t
   where n = total;
  return jsonb_strip_nulls(jsonb_build_object(
    'task', (select min((s.decided_at at time zone 'Australia/Sydney')::date) from public.task_submissions s
              where s.teen_id = p_teen and s.decision = 'approved' and (s.decided_at at time zone 'Australia/Sydney')::date <= p_at),
    'mod',  (select min((passed_at at time zone 'Australia/Sydney')::date) from public.module_progress
              where teen_id = p_teen and passed_at is not null and (passed_at at time zone 'Australia/Sydney')::date <= p_at),
    'mile', (select min((approved_at at time zone 'Australia/Sydney')::date) from public.milestones
              where teen_id = p_teen and approved_at is not null and (approved_at at time zone 'Australia/Sydney')::date <= p_at),
    'dip',  case when v_held <= p_at then v_held end, -- the key keeps its old name; it now means "Held for 3 months"
    'six',  case when v_six <= p_at then v_six end,
    'cert', case when cert <= p_at then cert end));
end $$;

-- ------------------------------------------------------------------ confirmation, tax summary, statements
create or replace function private.shown_ref(p_ref text)
returns text language sql immutable set search_path = '' as $$ select case when p_ref like 'STUB-%' then null else p_ref end $$;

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
    'order_id', o.id, 'teen_id', o.teen_id, 'kind', o.kind, 'side', case when o.kind = 'sell' then 'sell' else 'buy' end,
    'account_name', private.account_name(o.teen_id),
    'nickname', (select nickname from public.teens where id = o.teen_id),
    'placed_at', o.placed_at, 'filled_at', o.filled_at, 'settles_on', coalesce(o.settles_on, private.settle_date(v_day)),
    'broker_ref', private.shown_ref(o.broker_ref),
    'amount', o.amount, 'fee', o.fee, 'total', case when o.kind = 'sell' then o.amount - o.fee else o.amount + o.fee end,
    'asked_amount', o.asked_amount, 'refunded', o.refunded, 'reason', o.reason,
    'lines', (select jsonb_agg(jsonb_build_object('etf_code', l.etf_code, 'name', e.name, 'units', l.units, 'price', l.price, 'amount', l.amount) order by l.etf_code)
                from public.order_lines l join public.etfs e on e.code = l.etf_code where l.order_id = o.id and l.units > 0));
end $$;

create or replace function private.sales_between(p_teen uuid, p_from date, p_to date)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('order_id', s.order_id, 'number', 'TC-' || upper(left(replace(s.order_id::text, '-', ''), 10)), 'etf_code', s.etf_code, 'name', e.name,
           'bought_on', s.acquired_on, 'sold_on', s.sold_on, 'units', s.units, 'cost', s.cost, 'proceeds', s.proceeds, 'gain', s.proceeds - s.cost,
           'long', s.sold_on > (s.acquired_on + make_interval(months => coalesce(private.setting('cgt_long_months'), 12)::integer))::date) order by s.sold_on, s.etf_code, s.acquired_on), '[]'::jsonb)
    from (select f.order_id, u.etf_code, u.acquired_on, u.sold_on, sum(u.units) units, sum(u.cost) cost, sum(u.proceeds) proceeds
            from private.parcel_uses u join public.order_fills f on f.id = u.fill_id
           where u.teen_id = p_teen and u.sold_on between p_from and p_to group by 1, 2, 3, 4) s
    join public.etfs e on e.code = s.etf_code
$$;
create or replace function private.distributions_between(p_teen uuid, p_from date, p_to date)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('etf_code', p.etf_code, 'name', e.name, 'paid_on', (p.paid_at at time zone 'Australia/Sydney')::date,
           'units', p.units, 'per_unit', p.per_unit, 'amount', p.amount, 'choice', p.choice) order by p.paid_at, p.etf_code), '[]'::jsonb)
    from public.distribution_payments p join public.etfs e on e.code = p.etf_code
   where p.teen_id = p_teen and (p.paid_at at time zone 'Australia/Sydney')::date between p_from and p_to
$$;
create or replace function private.older_money(p_teen uuid, p_from date, p_to date)
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount), 0) from private.cash_lines(p_teen) where what = 'older_money' and (at at time zone 'Australia/Sydney')::date between p_from and p_to
$$;
revoke all on function private.shown_ref(text), private.sales_between(uuid, date, date), private.distributions_between(uuid, date, date), private.older_money(uuid, date, date)
  from public, anon, authenticated;

create or replace function public.tax_summary(p_teen uuid, p_fy integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_family uuid := private.require_my_teen(p_teen);
  v_from date := make_date(p_fy - 1, 7, 1);
  v_to date := make_date(p_fy, 6, 30);
  v_end date; v_sales jsonb; v_dist jsonb;
begin
  if p_fy < 2000 or p_fy > 2100 then raise exception 'Choose a financial year.'; end if;
  if v_from > private.syd_today() then raise exception 'That financial year hasn''t started yet.'; end if;
  v_end := least(v_to, private.syd_today());
  v_sales := private.sales_between(p_teen, v_from, v_to);
  v_dist := private.distributions_between(p_teen, v_from, v_to);
  return jsonb_build_object(
    'account_name', private.account_name(p_teen),
    'nickname', (select nickname from public.teens where id = p_teen),
    'reference', 'TI' || private.family_code(v_family) || upper(left(md5(p_teen::text), 3)),
    'fy', p_fy, 'from', v_from, 'to', v_to, 'complete', v_to < private.syd_today(), 'made_on', private.syd_today(),
    'deposits_total', (select coalesce(sum(d.amount), 0) from public.deposits d where d.teen_id = p_teen and d.status = 'cleared'
                        and (d.cleared_at at time zone 'Australia/Sydney')::date between v_from and v_to),
    'older_money', private.older_money(p_teen, v_from, v_to),
    'withdrawals_total', (select coalesce(sum(x.amount), 0) from public.withdrawals x where x.teen_id = p_teen and x.status = 'paid'
                        and (x.paid_at at time zone 'Australia/Sydney')::date between v_from and v_to),
    'purchases', (select coalesce(jsonb_agg(jsonb_build_object('etf_code', s.etf_code, 'name', e.name, 'amount', s.a, 'units', round(s.u, 6)) order by s.etf_code), '[]'::jsonb)
                    from (select f.etf_code, sum(f.amount) a, sum(f.units) u from private.filled_lines(p_teen) f
                           where f.kind not in ('sell', 'split') and f.d between v_from and v_to group by f.etf_code) s join public.etfs e on e.code = s.etf_code),
    'fees', (select coalesce(sum(o.fee), 0) from public.orders o where o.teen_id = p_teen and o.status = 'filled'
              and (o.filled_at at time zone 'Australia/Sydney')::date between v_from and v_to),
    'distributions', v_dist,
    'distributions_total', (select coalesce(sum((x ->> 'amount')::numeric), 0) from jsonb_array_elements(v_dist) x),
    'sales', v_sales,
    'sales_total', (select coalesce(sum((x ->> 'proceeds')::numeric), 0) from jsonb_array_elements(v_sales) x),
    'gains', jsonb_build_object(
      'long', (select coalesce(sum((x ->> 'gain')::numeric), 0) from jsonb_array_elements(v_sales) x where (x ->> 'gain')::numeric > 0 and (x ->> 'long')::boolean),
      'short', (select coalesce(sum((x ->> 'gain')::numeric), 0) from jsonb_array_elements(v_sales) x where (x ->> 'gain')::numeric > 0 and not (x ->> 'long')::boolean),
      'losses', (select coalesce(-sum((x ->> 'gain')::numeric), 0) from jsonb_array_elements(v_sales) x where (x ->> 'gain')::numeric < 0),
      'net', (select coalesce(sum((x ->> 'gain')::numeric), 0) from jsonb_array_elements(v_sales) x),
      'long_months', coalesce(private.setting('cgt_long_months'), 12), 'method', 'oldest_first'),
    'holdings', private.holdings_on(p_teen, v_end));
end $$;

create table public.statements (
  id         uuid primary key default gen_random_uuid(),
  teen_id    uuid not null references public.teens(id) on delete cascade,
  family_id  uuid not null references public.families(id) on delete cascade,
  month      date not null check (extract(day from month) = 1),
  version    integer not null default 1,
  number     text not null,
  data       jsonb not null,
  made_at    timestamptz not null default now(),
  reason     text,
  unique (teen_id, month, version)
);
create index statements_family on public.statements (family_id, month desc);
alter table public.statements enable row level security;
create policy statements_parent on public.statements for select to authenticated using (
  (select private.is_parent()) and family_id = (select private.jwt_family_id()));
grant select on public.statements to authenticated;
grant select, insert on public.statements to service_role; -- never changed, only added to

create or replace function private.statement_data(p_teen uuid, p_month date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_family uuid := (select family_id from public.teens where id = p_teen);
  v_from date := date_trunc('month', p_month)::date;
  v_to date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
  v_day date := least((date_trunc('month', p_month) + interval '1 month - 1 day')::date, private.syd_today());
  v_opening numeric; v_closing record;
begin
  -- Each value is the sum of the holdings listed for that day, so it always equals their total.
  select value into v_opening from private.value_at(p_teen, v_from - 1);
  select * into v_closing from private.value_at(p_teen, v_day);
  return jsonb_build_object(
    'account_name', private.account_name(p_teen),
    'nickname', (select nickname from public.teens where id = p_teen),
    'reference', 'TI' || private.family_code(v_family) || upper(left(md5(p_teen::text), 3)),
    'from', v_from, 'to', v_to,
    'opening_value', v_opening, 'closing_value', v_closing.value, 'put_in_total', v_closing.put_in,
    'cash_opening', private.cash_on(p_teen, v_from - 1), 'cash_closing', private.cash_on(p_teen, v_day),
    'cash_now', case when v_to >= private.syd_today() then (select free_cash + steady_cash from public.wallets where teen_id = p_teen) end,
    'saved_now', case when v_to >= private.syd_today() then (select steady_cash from public.wallets where teen_id = p_teen) end,
    'older_money', private.older_money(p_teen, v_from, v_to),
    'deposits', (select coalesce(jsonb_agg(jsonb_build_object('date', (coalesce(d.cleared_at, d.requested_at) at time zone 'Australia/Sydney')::date,
                    'method', d.method, 'source', d.source, 'amount', d.amount, 'status', d.status) order by coalesce(d.cleared_at, d.requested_at)), '[]'::jsonb)
                   from public.deposits d where d.teen_id = p_teen
                    and (coalesce(d.cleared_at, d.failed_at, d.requested_at) at time zone 'Australia/Sydney')::date between v_from and v_to),
    'withdrawals', (select coalesce(jsonb_agg(jsonb_build_object('date', (x.requested_at at time zone 'Australia/Sydney')::date,
                    'amount', x.amount, 'status', x.status, 'to', x.account_name || ' · BSB ' || left(x.bsb, 3) || '-' || right(x.bsb, 3) || ' · ending ' || x.account_last3 || coalesce(' · For ' || x.purpose, ''))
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
    'distributions', private.distributions_between(p_teen, v_from, v_to),
    'sales', private.sales_between(p_teen, v_from, v_to),
    'fees', (select coalesce(sum(o.fee), 0) from public.orders o where o.teen_id = p_teen and o.status = 'filled'
              and (o.filled_at at time zone 'Australia/Sydney')::date between v_from and v_to),
    'holdings', private.holdings_on(p_teen, v_day));
end $$;

-- What a statement says about money: a new nickname, or a payment that finished later, isn't a correction.
create or replace function private.statement_core(p jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select (p - 'nickname' - 'account_name') || jsonb_build_object(
    'deposits', (select coalesce(jsonb_agg(d), '[]'::jsonb) from jsonb_array_elements(coalesce(p -> 'deposits', '[]'::jsonb)) d where d ->> 'status' = 'cleared'),
    'withdrawals', (select coalesce(jsonb_agg(w - 'status' - 'date'), '[]'::jsonb) from jsonb_array_elements(coalesce(p -> 'withdrawals', '[]'::jsonb)) w where w ->> 'status' <> 'failed'))
$$;
-- A finished month is written down once. If the numbers behind it ever change, a new version is added and the old one stays.
create or replace function private.fix_statement(p_teen uuid, p_month date)
returns public.statements language plpgsql security definer set search_path = '' as $$
declare s public.statements; v jsonb; v_month date := date_trunc('month', p_month)::date;
begin
  if (v_month + interval '1 month')::date > private.syd_today() then raise exception 'That month isn''t over yet.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('statement:' || p_teen || v_month, 0));
  select * into s from public.statements where teen_id = p_teen and month = v_month order by version desc limit 1;
  v := private.statement_data(p_teen, v_month) - 'cash_now' - 'saved_now';
  if found and private.statement_core(s.data) = private.statement_core(v) then return s; end if;
  insert into public.statements (teen_id, family_id, month, version, number, data, reason)
  select t.id, t.family_id, v_month, coalesce(s.version, 0) + 1,
         'ST-' || private.family_code(t.family_id) || upper(left(md5(t.id::text), 3)) || '-' || to_char(v_month, 'YYYYMM') || '-' || (coalesce(s.version, 0) + 1),
         v, case when s.id is not null then 'Corrected' end
    from public.teens t where t.id = p_teen returning * into s;
  return s;
end $$;
revoke all on function private.statement_core(jsonb), private.statement_data(uuid, date), private.fix_statement(uuid, date) from public, anon, authenticated;

create or replace function public.monthly_statement(p_teen uuid, p_month date)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_family uuid := private.require_my_teen(p_teen); v_month date := date_trunc('month', p_month)::date; s public.statements;
begin
  if v_month > private.syd_today() then raise exception 'That month hasn''t started yet.'; end if;
  if (v_month + interval '1 month')::date <= private.syd_today() then
    select * into s from public.statements where teen_id = p_teen and month = v_month order by version desc limit 1;
    if not found then s := private.fix_statement(p_teen, v_month); end if;
    return s.data || jsonb_build_object('final', true, 'number', s.number, 'version', s.version, 'made_on', (s.made_at at time zone 'Australia/Sydney')::date,
      'corrected', s.version > 1);
  end if;
  return private.statement_data(p_teen, v_month) || jsonb_build_object('final', false, 'made_on', private.syd_today());
end $$;

-- Early each month: write last month's statements and tell the parent. Every night: check the last two again.
create or replace function private.statement_tick()
returns integer language plpgsql security definer set search_path = '' as $$
declare f record; t record; m date; v_last date := (date_trunc('month', private.syd_today()) - interval '1 month')::date; n integer := 0; v_new boolean; v_before integer; s public.statements; v_err text; v_fixed boolean;
begin
  for f in select id from public.families where not is_demo loop
    v_new := false; v_fixed := false;
    for t in select id from public.teens where family_id = f.id
               and exists (select 1 from private.cash_lines(id) c where (c.at at time zone 'Australia/Sydney')::date < date_trunc('month', private.syd_today())::date) loop
      foreach m in array array[(v_last - interval '1 month')::date, v_last] loop
        begin
          select coalesce(max(version), 0) into v_before from public.statements where teen_id = t.id and month = m;
          if m < v_last and v_before = 0 then continue; end if; -- older months are written when they are first opened
          s := private.fix_statement(t.id, m);
          if s.version > v_before then n := n + 1; if v_before = 0 then v_new := true; else v_fixed := true; end if; end if;
        exception when others then
          get stacked diagnostics v_err = message_text;
          perform private.job_item_failed('statements', t.id::text, sqlstate || ' ' || v_err);
        end;
      end loop;
    end loop;
    if v_new then perform private.push_parents(f.id, 'statement', 'Your statement is ready', 'The statement for ' || to_char(v_last, 'FMMonth') || ' is ready to read or save.', null, '/parent/statements'); end if;
    if v_fixed then perform private.push_parents(f.id, 'statement', 'A statement was corrected', 'A new version is ready. The first one is kept too.', null, '/parent/statements'); end if;
  end loop;
  return n;
end $$;
revoke all on function private.statement_tick() from public, anon, authenticated;

-- ------------------------------------------------------------------ paged history: nothing drops off the end
create or replace function public.orders_page(p_teen uuid default null, p_year integer default null, p_type text default null, p_before timestamptz default null, p_limit integer default 30, p_before_id uuid default null)
returns jsonb language sql stable set search_path = '' as $$
  with o as (
    select * from public.orders o
     where (p_teen is null or o.teen_id = p_teen)
       and (p_year is null or extract(year from o.placed_at at time zone 'Australia/Sydney') = p_year)
       and (p_type is null or case p_type when 'open' then o.status in ('waiting', 'submitted', 'part_filled') when 'ended' then o.status in ('cancelled', 'rejected', 'expired') else o.kind = p_type end)
       and (p_before is null or o.placed_at < p_before or (o.placed_at = p_before and o.id < p_before_id))
     order by o.placed_at desc, o.id desc limit least(greatest(coalesce(p_limit, 30), 1), 100) + 1),
  j as (
    select o.placed_at, to_jsonb(o) - 'idempotency_key' - 'broker' - 'broker_ref' - 'family_id' || jsonb_build_object('lines', coalesce(
             (select jsonb_agg(jsonb_build_object('order_id', l.order_id, 'etf_code', l.etf_code, 'amount', l.amount, 'units', l.units, 'price', l.price, 'sell_units', l.sell_units) order by l.etf_code)
                from public.order_lines l where l.order_id = o.id), '[]'::jsonb)) as r, o.id, row_number() over (order by o.placed_at desc, o.id desc) n from o)
  select jsonb_build_object('rows', coalesce(jsonb_agg(r order by n) filter (where n <= least(greatest(coalesce(p_limit, 30), 1), 100)), '[]'::jsonb),
                            'more', count(*) > least(greatest(coalesce(p_limit, 30), 1), 100)) from j
$$;

create or replace function public.money_page(p_teen uuid default null, p_year integer default null, p_type text default null, p_before timestamptz default null, p_limit integer default 30, p_before_id uuid default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  with fam as (select private.require_parent() as id),
  x as (
    select 'deposit' as type, d.id, d.teen_id, d.requested_at as at, d.amount, d.status, d.method, d.source, d.reference, d.fail_reason as reason,
           d.cleared_at as done_at, null::text as account, null::text as hold, null::text as etf_code, null::text as choice, null::date as due_on
      from public.deposits d, fam where d.family_id = fam.id
    union all
    select 'withdrawal', w.id, w.teen_id, w.requested_at, w.amount, w.status, null, null, null, w.fail_reason, w.paid_at,
           w.account_name || ' · ending ' || w.account_last3 || coalesce(' · For ' || w.purpose, ''), w.hold, null, null, null from public.withdrawals w, fam where w.family_id = fam.id
    union all
    select 'distribution', p.id, p.teen_id, p.paid_at, p.amount, 'paid', null, null, null, null, p.paid_at, null, null, p.etf_code, p.choice, null
      from public.distribution_payments p, fam where p.family_id = fam.id
    union all
    select 'sale', s.id, s.teen_id, s.created_at, s.amount, case when s.settled_at is null then 'settling' else 'cleared' end, null, null, null, null, s.settled_at, null, null,
           (select l.etf_code from public.order_lines l where l.order_id = s.order_id limit 1), null, s.due_on from public.settlements s, fam where s.family_id = fam.id
    union all
    select 'older', md5(l.id::text)::uuid, (l.details ->> 'teen_id')::uuid, l.created_at, l.amount, 'cleared', null, null, null, null, l.created_at, null, null, null, null, null
      from public.audit_log l, fam where l.family_id = fam.id and l.action = 'practice_money_added' and not (l.details ? 'deposit_id')),
  y as (
    select x.*, row_number() over (order by at desc, id desc) n from x
     where (p_teen is null or teen_id = p_teen) and (p_type is null or type = p_type)
       and (p_year is null or extract(year from at at time zone 'Australia/Sydney') = p_year) and (p_before is null or at < p_before or (at = p_before and id < p_before_id))
     order by at desc, id desc limit least(greatest(coalesce(p_limit, 30), 1), 100) + 1)
  select jsonb_build_object('rows', coalesce(jsonb_agg(to_jsonb(y) - 'n' order by n) filter (where n <= least(greatest(coalesce(p_limit, 30), 1), 100)), '[]'::jsonb),
                            'more', count(*) > least(greatest(coalesce(p_limit, 30), 1), 100)) from y
$$;

create or replace function public.history_page(p_kind text, p_teen uuid default null, p_before timestamptz default null, p_limit integer default 30, p_before_id text default null)
returns jsonb language plpgsql stable set search_path = '' as $$
declare v jsonb; n integer := least(greatest(coalesce(p_limit, 30), 1), 100);
begin
  if p_kind = 'credits' then
    select jsonb_agg(to_jsonb(x) order by x.created_at desc, x.id desc) into v from (select id, teen_id, change, reason, source_type, created_at from public.credit_ledger
      where (p_teen is null or teen_id = p_teen) and (p_before is null or created_at < p_before or (created_at = p_before and id < p_before_id::bigint)) order by created_at desc, id desc limit n + 1) x;
  elsif p_kind = 'submissions' then
    select jsonb_agg(to_jsonb(x) order by x.submitted_at desc) into v from (select s.id, s.task_id, s.teen_id, s.note, s.submitted_at, s.submitted_at as created_at, s.decision, s.reason, s.credits_given, s.decided_at, t.title
      from public.task_submissions s join public.tasks t on t.id = s.task_id
      where (p_teen is null or s.teen_id = p_teen) and (p_before is null or s.submitted_at < p_before or (s.submitted_at = p_before and s.id < p_before_id::uuid)) order by s.submitted_at desc, s.id desc limit n + 1) x;
  elsif p_kind = 'ideas' then
    select jsonb_agg(to_jsonb(x) order by x.created_at desc) into v from (select id, teen_id, title, credits_asked, status, final_title, final_credits, created_at, decided_at from public.task_ideas
      where (p_teen is null or teen_id = p_teen) and (p_before is null or created_at < p_before or (created_at = p_before and id < p_before_id::uuid)) order by created_at desc, id desc limit n + 1) x;
  elsif p_kind = 'shoutouts' then
    select jsonb_agg(to_jsonb(x) order by x.created_at desc) into v from (select id, teen_id, text, status, reason, credits_given, created_at, decided_at from public.shoutouts
      where (p_teen is null or teen_id = p_teen) and (p_before is null or created_at < p_before or (created_at = p_before and id < p_before_id::uuid)) order by created_at desc, id desc limit n + 1) x;
  else raise exception 'Unknown history.'; end if;
  v := coalesce(v, '[]'::jsonb);
  return jsonb_build_object('rows', case when jsonb_array_length(v) > n then v - n else v end, 'more', jsonb_array_length(v) > n);
end $$;
revoke all on function public.orders_page(uuid, integer, text, timestamptz, integer, uuid), public.money_page(uuid, integer, text, timestamptz, integer, uuid), public.history_page(text, uuid, timestamptz, integer, text) from public, anon;
grant execute on function public.orders_page(uuid, integer, text, timestamptz, integer, uuid), public.money_page(uuid, integer, text, timestamptz, integer, uuid), public.history_page(text, uuid, timestamptz, integer, text) to authenticated;

-- ------------------------------------------------------------------ what the app loads
create or replace function public.family_investments()
returns jsonb language sql stable set search_path = '' as $$
  with ord as (
    (select * from public.orders order by placed_at desc limit 200)
    union
    (select * from public.orders where status in ('waiting', 'submitted', 'part_filled'))),
  ln as (
    select l.order_id, jsonb_agg(jsonb_build_object('order_id', l.order_id, 'etf_code', l.etf_code, 'amount', l.amount,
                                                    'units', l.units, 'price', l.price, 'filled_amount', l.filled_amount, 'sell_units', l.sell_units) order by l.etf_code) as lines
      from public.order_lines l where l.order_id in (select id from ord) group by l.order_id)
  select jsonb_build_object(
    'wallets', coalesce((select jsonb_agg(jsonb_build_object('teen_id', w.teen_id, 'free_cash', w.free_cash, 'steady_cash', w.steady_cash, 'distribution_choice', w.distribution_choice,
                         'held_cash', coalesce((select sum(o.amount + o.fee - (select coalesce(sum(l.filled_amount), 0) from public.order_lines l where l.order_id = o.id))
                                                  from public.orders o where o.teen_id = w.teen_id and o.kind <> 'sell' and o.status in ('waiting', 'submitted', 'part_filled')), 0),
                         'settling_cash', coalesce((select sum(s.amount) from public.settlements s where s.teen_id = w.teen_id and s.settled_at is null), 0),
                         'settles_on', (select min(s.due_on) from public.settlements s where s.teen_id = w.teen_id and s.settled_at is null)))
                         from public.wallets w), '[]'),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('teen_id', p.teen_id, 'started', p.active or p.next_due is not null or p.paused_reason is not null or exists (select 1 from public.deposits d where d.teen_id = p.teen_id and d.source = 'steady')
                           or p.updated_at > (select t.created_at from public.teens t where t.id = p.teen_id) + interval '10 seconds'
                           or exists (select 1 from public.audit_log l where l.family_id = p.family_id and l.action in ('steady_plan_saved', 'steady_plan_paused') and l.details ->> 'teen_id' = p.teen_id::text), 'kind', p.kind, 'etf_split', p.etf_split, 'amount', p.amount,
                         'frequency', p.frequency, 'auto_amount', p.auto_amount, 'next_due', p.next_due, 'due_day', p.due_day, 'perk', p.perk, 'active', p.active,
                         'retry_on', p.retry_on, 'paused_reason', p.paused_reason))
                         from public.plans p), '[]'),
    'orders', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'teen_id', o.teen_id, 'kind', o.kind, 'amount', o.amount,
                         'status', o.status, 'placed_at', o.placed_at, 'filled_at', o.filled_at, 'cancelled_at', o.cancelled_at, 'ended_at', o.ended_at,
                         'milestone_level', o.milestone_level, 'fee', o.fee, 'asked_amount', o.asked_amount, 'refunded', o.refunded, 'reason', o.reason,
                         'hold_reason', o.hold_reason, 'settles_on', o.settles_on, 'note', o.note, 'retry_of', o.retry_of, 'lines', coalesce(ln.lines, '[]')) order by o.placed_at desc)
                         from ord o left join ln on ln.order_id = o.id), '[]'),
    'milestones', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'teen_id', m.teen_id, 'level', m.level, 'amount', m.amount,
                         'credits_total', m.credits_total, 'perk', m.perk, 'reached_at', m.reached_at, 'approved_at', m.approved_at,
                         'order_id', m.order_id) order by m.level) from public.milestones m), '[]'),
    'sources', coalesce((select jsonb_agg(jsonb_build_object('teen_id', w.teen_id, 'etf_code', s.etf_code, 'kind', s.kind, 'units', s.units, 'cost', s.cost))
                         from public.wallets w cross join lateral private.held_by_source(w.teen_id) s), '[]'),
    'holdings', coalesce((select jsonb_agg(jsonb_build_object('teen_id', h.teen_id, 'etf_code', h.etf_code, 'units', h.units,
                         'invested', h.invested, 'price', h.price, 'value', h.value, 'price_date', h.price_date)) from public.holdings h), '[]'))
$$;

-- ------------------------------------------------------------------ export
create or replace function public.export_records()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.require_parent(); v jsonb;
begin
  perform private.require_recent_auth();
  with nm as (select id, nickname from public.teens where family_id = v_family)
  select jsonb_build_object(
    'made_on', private.syd_today(),
    'teens', (select coalesce(jsonb_agg(jsonb_build_object('teen', nickname, 'account_name', private.account_name(id))), '[]') from nm),
    'orders', (select coalesce(jsonb_agg(jsonb_build_object('teen', nm.nickname, 'number', case when o.status = 'filled' then 'TC-' || upper(left(replace(o.id::text, '-', ''), 10)) end,
        'side', case when o.kind = 'sell' then 'Sell' else 'Buy' end, 'how', private.kind_words(o.kind, o.milestone_level), 'placed', o.placed_at, 'finished', coalesce(o.filled_at, o.ended_at, o.cancelled_at),
        'status', o.status, 'fund', l.etf_code, 'fund_name', e.name, 'units', l.units, 'price', l.price, 'amount', l.amount, 'order_fee', o.fee, 'settles', o.settles_on) order by o.placed_at, l.etf_code), '[]')
        from public.orders o join nm on nm.id = o.teen_id join public.order_lines l on l.order_id = o.id join public.etfs e on e.code = l.etf_code),
    'deposits', (select coalesce(jsonb_agg(jsonb_build_object('teen', nm.nickname, 'asked', d.requested_at, 'cleared', d.cleared_at, 'method', d.method, 'for', d.source, 'amount', d.amount, 'status', d.status, 'reference', d.reference) order by d.requested_at), '[]')
        from public.deposits d join nm on nm.id = d.teen_id),
    'withdrawals', (select coalesce(jsonb_agg(jsonb_build_object('teen', nm.nickname, 'asked', w.requested_at, 'paid', w.paid_at, 'amount', w.amount, 'status', w.status, 'to', w.account_name, 'bsb', w.bsb, 'account_ending', w.account_last3, 'for', w.purpose) order by w.requested_at), '[]')
        from public.withdrawals w join nm on nm.id = w.teen_id),
    'distributions', (select coalesce(jsonb_agg(jsonb_build_object('teen', nm.nickname, 'paid', p.paid_at, 'fund', p.etf_code, 'units', p.units, 'per_unit', p.per_unit, 'amount', p.amount, 'choice', p.choice) order by p.paid_at), '[]')
        from public.distribution_payments p join nm on nm.id = p.teen_id),
    'sales', (select coalesce(jsonb_agg(x || jsonb_build_object('teen', nm.nickname)), '[]') from nm cross join lateral jsonb_array_elements(private.sales_between(nm.id, date '2000-01-01', private.syd_today())) x),
    'cash', (select coalesce(jsonb_agg(jsonb_build_object('teen', nm.nickname, 'when', c.at, 'what', c.what, 'amount', c.amount) order by c.at), '[]') from nm cross join lateral private.cash_lines(nm.id) c),
    'activity', (select coalesce(jsonb_agg(jsonb_build_object('when', l.created_at, 'what', coalesce((select w.words from private.action_words w where w.action = l.action), initcap(replace(l.action, '_', ' '))),
        'teen', (select nickname from nm where nm.id::text = l.details ->> 'teen_id'), 'amount', l.amount) order by l.created_at), '[]') from public.audit_log l where l.family_id = v_family),
    'credits', (select coalesce(jsonb_agg(jsonb_build_object('teen', nm.nickname, 'when', c.created_at, 'change', c.change, 'reason', c.reason) order by c.created_at), '[]') from public.credit_ledger c join nm on nm.id = c.teen_id)) into v;
  perform private.audit(v_family, 'records_exported', null, '{}'::jsonb);
  return v;
end $$;
revoke all on function public.export_records() from public, anon;
grant execute on function public.export_records() to authenticated;
insert into private.pin_guarded_calls (path) values ('/rpc/export_records');

-- ------------------------------------------------------------------ nightly reconciliation: reads everything, changes nothing
create table private.recon_runs (
  id bigint generated always as identity primary key, ran_at timestamptz not null default now(), teens integer not null, differences integer not null
);
create table private.recon_issues (
  id         bigint generated always as identity primary key,
  family_id  uuid not null references public.families(id) on delete cascade,
  teen_id    uuid not null references public.teens(id) on delete cascade,
  kind       text not null,
  item       text not null default '',
  detail     jsonb not null default '{}'::jsonb,
  first_seen timestamptz not null default now(),
  last_seen  timestamptz not null default now(),
  fixed_at   timestamptz
);
create unique index recon_issues_open on private.recon_issues (teen_id, kind, item) where fixed_at is null;
create index recon_issues_family on private.recon_issues (family_id);
alter table private.recon_runs enable row level security;
alter table private.recon_issues enable row level security;

create or replace function private.reconcile_teen(p_teen uuid)
returns table (kind text, item text, detail jsonb) language plpgsql stable security definer set search_path = '' as $$
declare w public.wallets; v_cash numeric; v_days integer := coalesce(private.setting('recon_stuck_days'), 3)::integer; v_late date;
begin
  select * into w from public.wallets where teen_id = p_teen;
  select coalesce(sum(amount), 0) into v_cash from private.cash_lines(p_teen);
  if v_cash <> w.free_cash + w.steady_cash then
    return query select 'cash', '', jsonb_build_object('wallet', w.free_cash + w.steady_cash, 'records', v_cash, 'difference', w.free_cash + w.steady_cash - v_cash);
  end if;
  return query select 'negative units', f.etf_code, jsonb_build_object('units', sum(f.units)) from private.filled_lines(p_teen) f group by f.etf_code having sum(f.units) < 0;
  if exists (select 1 from private.parcels p where p.teen_id = p_teen) then
    return query
      select 'parcels', coalesce(a.etf_code, b.etf_code), jsonb_build_object('units_held', a.u, 'units_in_parcels', b.u, 'cost_held', a.c, 'cost_in_parcels', b.c)
        from (select f.etf_code, sum(f.units) u, sum(f.amount) c from private.filled_lines(p_teen) f group by f.etf_code) a
        full join (select p.etf_code, sum(p.units_left) u, sum(p.cost_left) c from private.parcels p where p.teen_id = p_teen group by p.etf_code) b on b.etf_code = a.etf_code
       where coalesce(a.u, 0) <> coalesce(b.u, 0) or coalesce(a.c, 0) <> coalesce(b.c, 0);
  end if;
  return query select 'order total', o.id::text, jsonb_build_object('order', o.amount, 'lines', sum(l.amount)) from public.orders o join public.order_lines l on l.order_id = o.id
     where o.teen_id = p_teen group by o.id, o.amount having o.amount <> sum(l.amount);
  -- the trading day this many trading days ago
  select d into v_late from (select private.syd_today() - i as d from generate_series(1, 30) i) x where private.trading_day(d) order by d desc offset v_days - 1 limit 1;
  return query select 'stuck order', o.id::text, jsonb_build_object('status', o.status, 'hold', o.hold_reason, 'placed', o.placed_at) from public.orders o
     where o.teen_id = p_teen and o.status in ('waiting', 'submitted', 'part_filled') and (o.placed_at at time zone 'Australia/Sydney')::date < v_late;
  return query select 'stuck deposit', d.id::text, jsonb_build_object('status', d.status, 'asked', d.requested_at) from public.deposits d
     where d.teen_id = p_teen and d.status in ('requested', 'pending') and not exists (select 1 from public.payto_agreements a where a.id = d.agreement_id and a.status = 'awaiting') and private.family_verified(d.family_id) and private.teen_account_open(p_teen) and (d.requested_at at time zone 'Australia/Sydney')::date < v_late;
  return query select 'stuck withdrawal', x.id::text, jsonb_build_object('status', x.status, 'asked', x.requested_at) from public.withdrawals x
     where x.teen_id = p_teen and x.status in ('requested', 'pending') and x.hold is null and not private.frozen(x.family_id) and (x.requested_at at time zone 'Australia/Sydney')::date < v_late;
  return query select 'late settlement', s.id::text, jsonb_build_object('due', s.due_on, 'amount', s.amount) from public.settlements s
     where s.teen_id = p_teen and s.settled_at is null and s.due_on < private.syd_today();
end $$;

create or replace function private.reconcile()
returns integer language plpgsql security definer set search_path = '' as $$
declare t record; r record; n integer := 0; k integer := 0; v_start timestamptz := clock_timestamp(); v_new integer := 0; ow record;
begin
  for t in select id, family_id from public.teens order by id loop
    k := k + 1;
    for r in select * from private.reconcile_teen(t.id) loop
      n := n + 1;
      update private.recon_issues i set last_seen = clock_timestamp(), detail = r.detail where i.teen_id = t.id and i.kind = r.kind and i.item = r.item and i.fixed_at is null;
      if not found then
        insert into private.recon_issues (family_id, teen_id, kind, item, detail, last_seen) values (t.family_id, t.id, r.kind, r.item, r.detail, clock_timestamp()); v_new := v_new + 1;
      end if;
    end loop;
  end loop;
  update private.recon_issues set fixed_at = now() where fixed_at is null and last_seen < v_start;
  insert into private.recon_runs (teens, differences) values (k, n);
  delete from private.recon_runs where ran_at < now() - interval '400 days';
  return n;
end $$;
revoke all on function private.reconcile_teen(uuid), private.reconcile() from public, anon, authenticated;

insert into private.job_health (job, late_after) values ('reconcile', interval '26 hours'), ('statements', interval '26 hours') on conflict (job) do nothing;
create or replace procedure private.nightly_money()
language plpgsql as $$
begin
  call private.run_step('statements', 'select private.statement_tick()'); commit;
  call private.run_step('reconcile', 'select private.reconcile()'); commit;
  call private.run_step('distribution_stub', 'select private.stub_distributions()'); commit;
end $$;
revoke all on procedure private.nightly_money() from public, anon, authenticated;
select cron.schedule('nightly-money', '20 20 * * *', 'call private.nightly_money()'); -- 6:20 or 7:20 am in Sydney

-- ------------------------------------------------------------------ activity: sales, refunds and the new events
insert into private.action_words (action, words) values
  ('deposit_failed', 'Deposit didn''t go through'), ('withdrawal_paid', 'Withdrawal paid'), ('withdrawal_failed', 'Withdrawal returned to cash'),
  ('order_rejected', 'Order not placed'), ('order_expired', 'Order ran out of time'), ('order_retried', 'Order tried again'), ('sale_settled', 'Sale money ready'),
  ('distribution_paid', 'Distribution paid'), ('distribution_choice', 'Distribution choice saved'),
  ('agreement_requested', 'PayTo approval asked for'), ('agreement_approved', 'PayTo agreement approved'), ('agreement_declined', 'PayTo approval declined'),
  ('agreement_paused', 'PayTo agreement paused'), ('agreement_resumed', 'PayTo agreement resumed'), ('agreement_cancelled', 'PayTo agreement cancelled'),
  ('bank_account_changed', 'Bank account changed'), ('money_frozen', 'Money out frozen'), ('money_unfrozen', 'Money out unfrozen'), ('records_exported', 'Records downloaded'),
  ('closing_started', 'Account closing started'), ('closing_confirmed', 'Account closing confirmed'), ('closing_stopped', 'Account closing stopped'), ('account_closed', 'Account closed')
on conflict (action) do update set words = excluded.words;

do $$
declare f text := pg_get_functiondef('public.activity_feed(uuid,text,text,timestamptz,integer)'::regprocedure);
  procedure_changes text[][] := array[
    ['''order_cancelled'', ''steady_auto_invest''))', '''order_cancelled'', ''steady_auto_invest'', ''sell_requested'', ''order_sold'')
            and not (v_is_teen and (l.action like ''agreement%'' or l.action like ''bank%'' or l.action in (''deposit_failed'', ''deposit_requested'', ''withdrawal_requested'', ''withdrawal_failed'', ''order_rejected'', ''order_expired'', ''order_retried'')
                  or (l.action = ''steady_plan_paused'' and l.actor is null))))'],
    ['''milestone_plan_saved'', ''milestone_approved'') then ''money''', '''milestone_plan_saved'', ''milestone_approved'') or a.action like ''deposit%'' or a.action like ''withdrawal%'' or a.action like ''distribution%'' or a.action like ''agreement%''
                       or a.action in (''sale_settled'', ''order_rejected'', ''order_expired'', ''order_retried'', ''money_frozen'', ''money_unfrozen'', ''bank_account_changed'') then ''money'''],
    ['when a.action in (''practice_money_added'', ''steady_deposit'') then ''deposit''', 'when a.action in (''practice_money_added'', ''steady_deposit'', ''sale_settled'') or a.action like ''deposit%'' or a.action like ''withdrawal%'' or a.action like ''distribution%'' then ''deposit'''],
    ['case when a.action in (''practice_money_added'', ''steady_deposit'', ''milestone_approved'') and', 'case when (a.action in (''practice_money_added'', ''steady_deposit'', ''milestone_approved'', ''sale_settled'', ''distribution_paid'') or a.action like ''deposit%'' or a.action like ''withdrawal%'') and'],
    ['case o.kind when ''milestone'' then ''milestone'' else ''buy'' end as icon', 'case o.kind when ''milestone'' then ''milestone'' when ''sell'' then ''sell'' else ''buy'' end as icon'],
    ['''Buy · '' || case o.kind when ''now'' then ''Invest now'' when ''steady'' then ''Steady plan''', 'case when o.kind = ''sell'' then ''Sell'' else ''Buy · '' end || case o.kind when ''sell'' then '''' when ''reinvest'' then ''Reinvested distribution'' when ''now'' then ''Invest now'' when ''steady'' then ''Steady plan'''],
    ['case o.status when ''filled'' then ''Filled'' when ''waiting'' then ''Waiting'' when ''cancelled'' then ''Cancelled'' else ''Failed'' end', 'case o.status when ''filled'' then case when o.kind = ''sell'' then ''Sold'' when o.refunded > 0 then ''Part filled'' else ''Filled'' end when ''waiting'' then ''Waiting'' when ''submitted'' then ''Waiting'' when ''part_filled'' then ''Part filled'' when ''cancelled'' then ''Cancelled'' when ''expired'' then ''Ran out of time'' else ''Not placed'' end'],
    ['''cancelled_at'', o.cancelled_at, ''amount'', o.amount,', '''cancelled_at'', o.cancelled_at, ''amount'', o.amount, ''fee'', o.fee, ''reason'', o.reason, ''refunded'', o.refunded, ''note'', o.note, ''settles_on'', o.settles_on,']];
  i integer;
begin
  for i in 1 .. array_length(procedure_changes, 1) loop
    if position(procedure_changes[i][1] in f) = 0 then raise exception 'activity_feed has changed: step % not found', i; end if;
    f := replace(f, procedure_changes[i][1], procedure_changes[i][2]);
  end loop;
  execute f;
  f := pg_get_functiondef('private.weekly_data(uuid,timestamptz,timestamptz)'::regprocedure);
  if position('o.status = ''filled'' and o.filled_at >=' in f) = 0 then raise exception 'weekly_data has changed'; end if;
  execute replace(f, 'o.status = ''filled'' and o.filled_at >=', 'o.status = ''filled'' and o.kind in (''now'', ''steady'', ''milestone'') and o.filled_at >=');
end $$;

-- ------------------------------------------------------------------ M7: the demo story keeps proper deposit records
create or replace function private.demo_deposit(p_teen uuid, p_amount numeric, p_source text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_family uuid := (select family_id from public.teens where id = p_teen); d uuid; w public.wallets; v_at timestamptz := public.app_now();
begin
  if not exists (select 1 from public.families where id = v_family and is_demo) then raise exception 'Not a demo family'; end if;
  insert into public.deposits (family_id, teen_id, method, source, amount, status, reference, provider_ref, requested_at, pending_at, cleared_at, idempotency_key)
  values (v_family, p_teen, 'payto', p_source, p_amount, 'cleared', 'TI' || private.family_code(v_family) || upper(left(md5(p_teen::text), 3)),
          'STUB-' || upper(left(md5(gen_random_uuid()::text), 10)), v_at, v_at, v_at, 'demo:' || p_source || ':' || gen_random_uuid()) returning id into d;
  update public.wallets set free_cash = free_cash + case when p_source = 'parent' then p_amount else 0 end,
         steady_cash = steady_cash + case when p_source = 'steady_plan' then p_amount else 0 end, updated_at = v_at where teen_id = p_teen returning * into w;
  insert into public.audit_log (family_id, actor, action, amount, details)
  values (v_family, null, case when p_source = 'parent' then 'deposit_cleared' else 'steady_deposit' end, p_amount,
          jsonb_build_object('teen_id', p_teen, 'deposit_id', d, 'due', (v_at at time zone 'Australia/Sydney')::date, 'steady_cash', w.steady_cash));
end $$;
revoke all on function private.demo_deposit(uuid, numeric, text) from public, anon, authenticated;

do $$
declare f text := pg_get_functiondef('private.demo_story(uuid,uuid,uuid)'::regprocedure); a integer; b integer;
begin
  if position('perform private.server_add_money(v_teen, 1500);' in f) = 0 or position('delete from public.orders where family_id = v_family;' in f) = 0 then raise exception 'demo_story has changed'; end if;
  f := replace(f, 'perform private.server_add_money(v_teen, 1500);', 'perform private.demo_deposit(v_teen, 1500, ''parent'');');
  f := replace(f, 'delete from public.orders where family_id = v_family;',
    'delete from public.distribution_payments where family_id = v_family;
  delete from public.settlements where family_id = v_family;
  delete from private.parcels where family_id = v_family;
  delete from public.order_fills where family_id = v_family;
  delete from public.deposits where family_id = v_family;
  delete from public.withdrawals where family_id = v_family;
  delete from public.payto_agreements where family_id = v_family;
  delete from public.statements where family_id = v_family;
  delete from public.notifications where family_id = v_family;
  delete from public.orders where family_id = v_family;');
  -- the steady deposit: from the wallet update to the end of its audit row
  a := position('update public.wallets set steady_cash = steady_cash + 50' in f);
  b := position('update public.plans set next_due = (now()' in f);
  if a = 0 or b = 0 or b < a then raise exception 'demo_story has changed (steady deposit)'; end if;
  f := left(f, a - 1) || 'perform private.demo_deposit(v_teen, 50, ''steady_plan'');' || chr(10) || '  ' || substr(f, b);
  execute f;
end $$;
