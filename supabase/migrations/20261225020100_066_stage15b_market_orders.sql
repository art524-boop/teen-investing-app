-- Stage 15b (F2, F5, M1, M2, M3, M14, G5). Additive: old rows keep their meaning, the live app keeps working.
--   1. Market calendar: public holidays and early closes, used by the clock, settlement and prices.
--   2. Prices: late or strange prices hold orders instead of filling them. Funds can pause, close, split or be renamed.
--   3. Orders: every state a broker can answer with, part fills, refunds, and selling (parents only).
--   4. Parcels: what each buy cost, used oldest first by each sale.
--   5. Distributions, paid to cash or reinvested.
--   6. Fees with start dates.

-- ------------------------------------------------------------------ 1. calendar
create table public.market_calendar (
  day       date primary key,
  name      text not null check (char_length(name) between 2 and 60),
  closes_at time, -- null = closed all day; otherwise the early close
  updated_at timestamptz not null default now()
);
alter table public.market_calendar enable row level security;
create policy market_calendar_read on public.market_calendar for select to authenticated using (true);
grant select on public.market_calendar to authenticated, anon;
grant select, insert, update, delete on public.market_calendar to service_role;
-- Source: ASX cash market trading calendar, read 25 December 2026. Early closes are 2:10 pm Sydney time.
insert into public.market_calendar (day, name, closes_at) values
  ('2026-01-01', 'New Year''s Day', null), ('2026-01-26', 'Australia Day', null), ('2026-04-03', 'Good Friday', null),
  ('2026-04-06', 'Easter Monday', null), ('2026-06-08', 'King''s Birthday', null), ('2026-12-24', 'Christmas Eve', '14:10'),
  ('2026-12-25', 'Christmas Day', null), ('2026-12-28', 'Boxing Day holiday', null), ('2026-12-31', 'New Year''s Eve', '14:10'),
  ('2027-01-01', 'New Year''s Day', null), ('2027-01-26', 'Australia Day', null), ('2027-03-26', 'Good Friday', null),
  ('2027-03-29', 'Easter Monday', null), ('2027-06-14', 'King''s Birthday', null), ('2027-12-24', 'Christmas Eve', '14:10'),
  ('2027-12-27', 'Christmas Day holiday', null), ('2027-12-28', 'Boxing Day holiday', null), ('2027-12-31', 'New Year''s Eve', '14:10');

create or replace function private.trading_day(p_d date)
returns boolean language sql stable security definer set search_path = '' as $$
  select extract(isodow from p_d) < 6
     and not exists (select 1 from public.market_calendar c where c.day = p_d and c.closes_at is null)
$$;
grant execute on function private.trading_day(date) to authenticated, anon, service_role;

create or replace function private.closing_time(p_d date)
returns time language sql stable security definer set search_path = '' as $$
  select coalesce((select c.closes_at from public.market_calendar c where c.day = p_d), time '16:00')
$$;
grant execute on function private.closing_time(date) to authenticated, anon, service_role;

create or replace function public.market_is_open(p_at timestamptz default null)
returns boolean language sql stable set search_path = '' as $$
  with l as (select coalesce(p_at, public.app_now()) at time zone 'Australia/Sydney' as t)
  select t::time >= time '10:00' and t::time < time '16:00'
     and private.trading_day(t::date) and t::time < private.closing_time(t::date) from l
$$;

create or replace function public.next_market_open(p_at timestamptz default null)
returns timestamptz language plpgsql stable set search_path = '' as $$
declare
  l timestamp := coalesce(p_at, public.app_now()) at time zone 'Australia/Sydney';
  d date := l::date;
begin
  if not (l::time < time '10:00' and private.trading_day(d)) then d := d + 1; end if;
  while not private.trading_day(d) loop d := d + 1; end loop;
  return (d + time '10:00') at time zone 'Australia/Sydney';
end $$;

create or replace function public.market_status()
returns jsonb language sql stable set search_path = '' as $$
  with s as (select public.app_now() as n, (public.app_now() at time zone 'Australia/Sydney')::date as d)
  select jsonb_build_object(
    'now', n,
    'open', public.market_is_open(),
    'next_open', public.next_market_open(),
    'closes_at', case when public.market_is_open() then (d + private.closing_time(d)) at time zone 'Australia/Sydney' end,
    'holiday', (select c.name from public.market_calendar c where c.day = d and c.closes_at is null),
    'early_close', (select c.name from public.market_calendar c where c.day = d and c.closes_at is not null)) from s
$$;

-- The first trading day on or after a day.
create or replace function private.business_day(p_d date)
returns date language plpgsql stable security definer set search_path = '' as $$
declare d date := p_d;
begin
  while not private.trading_day(d) loop d := d + 1; end loop;
  return d;
end $$;
revoke all on function private.business_day(date) from public, anon, authenticated;

create or replace function private.settle_date(p_d date)
returns date language sql stable security definer set search_path = '' as $$
  -- Two trading days after the trade.
  select d from (select p_d + i as d from generate_series(1, 16) i) x where private.trading_day(d) order by d offset 1 limit 1
$$;

-- True when next year's holidays haven't been entered and it is October or later.
create or replace function private.calendar_missing()
returns integer language sql stable security definer set search_path = '' as $$
  select y::integer from (select extract(year from private.syd_today()) + case when extract(month from private.syd_today()) >= 10 then 1 else 0 end as y) x
   where not exists (select 1 from public.market_calendar c where extract(year from c.day) = x.y)
$$;
revoke all on function private.calendar_missing() from public, anon, authenticated;

-- ------------------------------------------------------------------ 2. funds and prices
alter table public.etfs
  add column status text not null default 'open' check (status in ('open', 'closed_to_new', 'suspended', 'closed')),
  add column status_note text check (char_length(status_note) <= 200),
  add column former_code text,
  add column updated_at timestamptz not null default now();

create table private.price_checks (
  etf_code   text not null references public.etfs(code),
  date       date not null,
  price      numeric(14,4) not null check (price > 0),
  previous   numeric(14,4),
  reason     text not null,
  status     text not null default 'held' check (status in ('held', 'accepted', 'refused')),
  created_at timestamptz not null default now(),
  decided_at timestamptz, decided_by uuid,
  primary key (etf_code, date)
);
alter table private.price_checks enable row level security;

create table private.fund_events (
  id          bigint generated always as identity primary key,
  etf_code    text not null references public.etfs(code),
  type        text not null check (type in ('split', 'rename', 'suspend', 'resume', 'close_to_new', 'reopen', 'close')),
  detail      jsonb not null default '{}'::jsonb,
  happened_on date not null,
  created_at  timestamptz not null default now(),
  created_by  uuid
);
create index fund_events_code on private.fund_events (etf_code, happened_on);
alter table private.fund_events enable row level security;

insert into public.app_settings (key, value, note) values
  ('price_jump_percent', 25, 'A price that moves more than this in one trading day is held until the owner checks it'),
  ('parcel_method', 1, 'How a sale uses up older purchases: 1 = oldest first. Needs accountant review'),
  ('cgt_long_months', 12, 'Months held after which a gain is listed as "held more than 12 months". Needs accountant review'),
  ('stub_distributions', 0, '1 = example distributions are made each quarter (only useful with example prices)')
on conflict (key) do nothing;

-- One way in for every price, whoever sends it.
create or replace function private.accept_price(p_code text, p_date date, p_price numeric, p_checked boolean default false)
returns text language plpgsql security definer set search_path = '' as $$
declare prev numeric; lim numeric := coalesce(private.setting('price_jump_percent'), 25); v_split boolean;
begin
  if p_price is null or p_price <= 0 then return 'refused'; end if;
  if exists (select 1 from public.prices where etf_code = p_code and date = p_date) then return 'repeat'; end if;
  select price into prev from public.prices where etf_code = p_code and date < p_date order by date desc limit 1;
  select exists (select 1 from private.fund_events e where e.etf_code = p_code and e.type = 'split' and e.happened_on = p_date) into v_split;
  if not p_checked and not v_split and prev is not null and abs(p_price / prev - 1) * 100 > lim then
    insert into private.price_checks (etf_code, date, price, previous, reason) values (p_code, p_date, p_price, prev, 'jump')
    on conflict (etf_code, date) do nothing;
    return 'held';
  end if;
  insert into public.prices (etf_code, date, price) values (p_code, p_date, p_price) on conflict do nothing;
  return 'saved';
end $$;
revoke all on function private.accept_price(text, date, numeric, boolean) from public, anon, authenticated;

create or replace function private.write_prices(p_day date)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer := 0; r record;
begin
  if not private.trading_day(p_day) or private.provider('prices') <> 'stub' then return 0; end if;
  for r in
    select e.code,
           greatest(0.01, round(coalesce(prev.price, m.p0) * (1 + private.daily_return(e.code, e.category, m.mu, m.sd, p_day))::numeric, 4)) as price
      from public.etfs e
      join private.etf_model m on m.etf_code = e.code
      left join lateral (select p.price from public.prices p
                          where p.etf_code = e.code and p.date < p_day
                          order by p.date desc limit 1) prev on true
     where e.status <> 'closed'
       and not exists (select 1 from public.prices p where p.etf_code = e.code and p.date = p_day)
       and not exists (select 1 from private.price_checks c where c.etf_code = e.code and c.date = p_day)
  loop
    if private.accept_price(r.code, p_day, r.price) = 'saved' then n := n + 1; end if;
  end loop;
  return n;
end $$;

-- Why an order for this fund can't be filled right now ('' = it can).
create or replace function private.price_problem(p_code text)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when (select status from public.etfs where code = p_code) in ('suspended', 'closed') then 'fund_paused'
    when exists (select 1 from private.price_checks c where c.etf_code = p_code and c.status = 'held'
                  and c.date >= coalesce((select max(date) from public.prices p where p.etf_code = p_code and p.date <= private.syd_today()), c.date)) then 'price_check'
    when not exists (select 1 from public.prices p where p.etf_code = p_code and p.date = private.syd_today()) then 'price_late'
    else '' end
$$;
revoke all on function private.price_problem(text) from public, anon, authenticated;

-- ------------------------------------------------------------------ 3. orders
alter table public.orders
  drop constraint orders_kind_check, drop constraint orders_status_check,
  add constraint orders_kind_check check (kind in ('now', 'steady', 'milestone', 'sell', 'reinvest')),
  add constraint orders_status_check check (status in ('waiting', 'submitted', 'part_filled', 'filled', 'rejected', 'cancelled', 'expired')),
  add column asked_amount numeric(12,2),            -- what was asked for, when a fill ends up different
  add column refunded     numeric(12,2) not null default 0,
  add column submitted_at timestamptz,
  add column ended_at     timestamptz,              -- rejected, expired, or the rest of a part fill stopped
  add column reason       text,                     -- plain words for the parent
  add column hold_reason  text check (hold_reason in ('price_late', 'price_check', 'fund_paused')),
  add column settles_on   date,
  add column note         text check (char_length(note) <= 200), -- optional note to the teen with a sale
  add column retry_of     uuid references public.orders(id) on delete set null;
create index orders_retry_of on public.orders (retry_of) where retry_of is not null;
create index orders_open on public.orders (placed_at) where status in ('waiting', 'submitted', 'part_filled');
alter table public.order_lines
  drop constraint order_lines_amount_check, add constraint order_lines_amount_check check (amount >= 0),
  add column sell_units    numeric(18,6) check (sell_units > 0),
  add column filled_units  numeric(18,6) not null default 0,
  add column filled_amount numeric(12,2) not null default 0;

-- Each execution. Orders from before Stage 15 have none: their lines are read instead.
create table public.order_fills (
  id           bigint generated always as identity primary key,
  order_id     uuid references public.orders(id) on delete cascade, -- null for a split
  teen_id      uuid not null references public.teens(id) on delete cascade,
  family_id    uuid not null references public.families(id) on delete cascade,
  etf_code     text not null references public.etfs(code),
  side         text not null check (side in ('buy', 'sell', 'split')),
  units        numeric(18,6) not null,          -- plus for units in, minus for units out
  price        numeric(14,4),
  gross        numeric(12,2) not null default 0, -- dollars traded, before the fee
  cost         numeric(12,2) not null default 0, -- change in "put in": plus what a buy cost, minus what the sold units had cost
  filled_at    timestamptz not null,
  provider_ref text
);
create index order_fills_teen on public.order_fills (teen_id, etf_code, filled_at);
create index order_fills_order on public.order_fills (order_id);
create index order_fills_family on public.order_fills (family_id);
alter table public.order_fills enable row level security;
create policy order_fills_select on public.order_fills for select to authenticated using (
  ((select private.is_parent()) and family_id = (select private.jwt_family_id())) or ((select private.is_teen()) and teen_id = (select auth.uid())));
grant select on public.order_fills to authenticated;
grant select, insert, update, delete on public.order_fills to service_role;

-- Money from a sale, on its way for two trading days.
create table public.settlements (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references public.orders(id) on delete cascade,
  teen_id    uuid not null references public.teens(id) on delete cascade,
  family_id  uuid not null references public.families(id) on delete cascade,
  amount     numeric(12,2) not null check (amount >= 0),
  due_on     date not null,
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
create index settlements_open on public.settlements (due_on) where settled_at is null;
create index settlements_teen on public.settlements (teen_id);
create index settlements_order on public.settlements (order_id);
create index settlements_family on public.settlements (family_id);
alter table public.settlements enable row level security;
create policy settlements_select on public.settlements for select to authenticated using (
  ((select private.is_parent()) and family_id = (select private.jwt_family_id())) or ((select private.is_teen()) and teen_id = (select auth.uid())));
grant select on public.settlements to authenticated;
grant select, insert, update, delete on public.settlements to service_role;

-- ------------------------------------------------------------------ 4. parcels
create table private.parcels (
  id          bigint generated always as identity primary key,
  teen_id     uuid not null references public.teens(id) on delete cascade,
  family_id   uuid not null references public.families(id) on delete cascade,
  etf_code    text not null references public.etfs(code),
  order_id    uuid references public.orders(id) on delete cascade,
  fill_id     bigint references public.order_fills(id) on delete cascade,
  line_id     bigint references public.order_lines(id) on delete cascade,
  kind        text not null,
  level       integer,
  acquired_on date not null,
  units       numeric(18,6) not null check (units > 0),
  cost        numeric(12,2) not null, -- without the fee
  fee         numeric(12,2) not null default 0,
  units_left  numeric(18,6) not null check (units_left >= 0),
  cost_left   numeric(12,2) not null check (cost_left >= 0),
  fee_left    numeric(12,2) not null default 0 check (fee_left >= 0),
  unique (fill_id), unique (line_id)
);
create index parcels_teen on private.parcels (teen_id, etf_code, acquired_on, id);
create index parcels_family on private.parcels (family_id);
create index parcels_order on private.parcels (order_id);
alter table private.parcels enable row level security;

create table private.parcel_uses (
  id          bigint generated always as identity primary key,
  parcel_id   bigint not null references private.parcels(id) on delete cascade,
  fill_id     bigint not null references public.order_fills(id) on delete cascade,
  teen_id     uuid not null references public.teens(id) on delete cascade,
  etf_code    text not null,
  acquired_on date not null,
  sold_on     date not null,
  units       numeric(18,6) not null,
  cost        numeric(12,2) not null, -- cost base used, the buy fee included
  proceeds    numeric(12,2) not null  -- after the sale's fee
);
create index parcel_uses_teen on private.parcel_uses (teen_id, sold_on);
create index parcel_uses_parcel on private.parcel_uses (parcel_id);
create index parcel_uses_fill on private.parcel_uses (fill_id);
alter table private.parcel_uses enable row level security;

-- Buys from before Stage 15 get their parcel the first time one is needed. Nothing is changed, only written down.
create or replace function private.ensure_parcels(p_teen uuid)
returns void language sql security definer set search_path = '' as $$
  insert into private.parcels (teen_id, family_id, etf_code, order_id, line_id, kind, level, acquired_on, units, cost, fee, units_left, cost_left, fee_left)
  select o.teen_id, o.family_id, l.etf_code, o.id, l.id, o.kind, o.milestone_level, (o.filled_at at time zone 'Australia/Sydney')::date,
         l.units, l.amount, f.fee, l.units, l.amount, f.fee
    from public.orders o
    join public.order_lines l on l.order_id = o.id
    cross join lateral (select case when o.amount > 0 then round(o.fee * l.amount / o.amount, 2) else 0 end as fee) f
   where o.teen_id = p_teen and o.status = 'filled' and o.kind <> 'sell' and l.units > 0
     and not exists (select 1 from public.order_fills x where x.order_id = o.id)
  on conflict (line_id) do nothing
$$;
revoke all on function private.ensure_parcels(uuid) from public, anon, authenticated;

-- Units and dollars in and out, one row per execution. Everything about holdings is read from here.
create or replace function private.filled_lines(p_teen uuid)
returns table (order_id uuid, kind text, etf_code text, category text, amount numeric, units numeric, d date)
language sql stable security definer set search_path = '' as $$
  select f.order_id, coalesce(o.kind, 'split'), f.etf_code, e.category, f.cost, f.units, (f.filled_at at time zone 'Australia/Sydney')::date
    from public.order_fills f
    join public.etfs e on e.code = f.etf_code
    left join public.orders o on o.id = f.order_id
   where f.teen_id = p_teen
  union all
  select o.id, o.kind, l.etf_code, e.category, l.amount, l.units, (o.filled_at at time zone 'Australia/Sydney')::date
    from public.orders o
    join public.order_lines l on l.order_id = o.id
    join public.etfs e on e.code = l.etf_code
   where o.teen_id = p_teen and o.status = 'filled' and l.units > 0
     and not exists (select 1 from public.order_fills x where x.order_id = o.id)
$$;

create or replace view public.holdings with (security_invoker = true) as
  select s.teen_id, s.family_id, s.etf_code, sum(s.units)::numeric(18,6) as units, sum(s.amount)::numeric(12,2) as invested,
         lp.price, lp.date as price_date, round(sum(s.units) * lp.price, 2) as value
    from (select f.teen_id, f.family_id, f.etf_code, f.units, f.cost as amount from public.order_fills f
          union all
          select l.teen_id, l.family_id, l.etf_code, l.units, l.amount
            from public.order_lines l join public.orders o on o.id = l.order_id and o.status = 'filled'
           where l.units > 0 and not exists (select 1 from public.order_fills x where x.order_id = o.id)) s
    join public.latest_prices lp on lp.etf_code = s.etf_code
   group by s.teen_id, s.family_id, s.etf_code, lp.price, lp.date
  having sum(s.units) > 0;

create or replace function private.held_units(p_teen uuid, p_code text)
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(sum(units), 0) from private.filled_lines(p_teen) where etf_code = p_code
$$;
-- Units not already promised to another sale.
create or replace function private.free_units(p_teen uuid, p_code text)
returns numeric language sql stable security definer set search_path = '' as $$
  select private.held_units(p_teen, p_code) - coalesce((
    select sum(l.sell_units - l.filled_units) from public.order_lines l join public.orders o on o.id = l.order_id
     where o.teen_id = p_teen and o.kind = 'sell' and o.status in ('waiting', 'submitted', 'part_filled') and l.etf_code = p_code), 0)
$$;
revoke all on function private.held_units(uuid, text), private.free_units(uuid, text) from public, anon, authenticated;

-- ------------------------------------------------------------------ 6. fees (before the orders that use them)
create table public.fee_schedule (
  id         bigint generated always as identity primary key,
  kind       text not null check (kind in ('now', 'sell')), -- steady plan, milestone and reinvested orders are always $0
  flat       numeric(12,2) not null default 0 check (flat >= 0),
  percent    numeric(6,4) not null default 0 check (percent >= 0 and percent <= 5),
  starts_on  date not null,
  note       text check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  created_by uuid,
  unique (kind, starts_on)
);
alter table public.fee_schedule enable row level security;
create policy fee_schedule_read on public.fee_schedule for select to authenticated using (true);
grant select on public.fee_schedule to authenticated;
grant select, insert, update, delete on public.fee_schedule to service_role;

create or replace function private.order_fee(p_amount numeric, p_kind text)
returns numeric language sql stable security definer set search_path = '' as $$
  select case when p_kind not in ('now', 'sell') then 0 else coalesce(
    (select round(f.flat + p_amount * f.percent / 100, 2) from public.fee_schedule f
      where f.kind = p_kind and f.starts_on <= private.syd_today() order by f.starts_on desc limit 1),
    case when p_kind = 'now' then (select round(f.flat + p_amount * f.percent / 100, 2) from public.fee_settings f where f.key = 'order') end, 0) end
$$;
create or replace function private.order_fee(p_amount numeric)
returns numeric language sql stable security definer set search_path = '' as $$ select private.order_fee(p_amount, 'now') $$;
revoke all on function private.order_fee(numeric, text), private.order_fee(numeric) from public, anon, authenticated;

create or replace function public.fees_now()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'now', (select jsonb_build_object('flat', f.flat, 'percent', f.percent) from (
              select flat, percent, starts_on from public.fee_schedule where kind = 'now' and starts_on <= private.syd_today()
              union all select flat, percent, date '2000-01-01' from public.fee_settings where key = 'order' order by starts_on desc limit 1) f),
    'sell', coalesce((select jsonb_build_object('flat', f.flat, 'percent', f.percent) from public.fee_schedule f
              where f.kind = 'sell' and f.starts_on <= private.syd_today() order by f.starts_on desc limit 1), '{"flat": 0, "percent": 0}'),
    'coming', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'flat', flat, 'percent', percent, 'starts_on', starts_on, 'note', note) order by starts_on)
              from public.fee_schedule where starts_on > private.syd_today()), '[]'::jsonb))
$$;
revoke all on function public.fees_now() from public, anon;
grant execute on function public.fees_now() to authenticated;

-- ------------------------------------------------------------------ the life of an order
create or replace function private.kind_words(p_kind text, p_level integer default null)
returns text language sql immutable set search_path = '' as $$
  select case p_kind when 'now' then 'Invest now' when 'steady' then 'Steady plan' when 'milestone' then 'Milestone, Level ' || coalesce(p_level::text, '')
                     when 'sell' then 'Sale' when 'reinvest' then 'Reinvested distribution' else p_kind end
$$;

-- One answer from the broker: some or all of the order traded. p_lines: [{etf_code, units, price, amount}].
create or replace function private.apply_fill(p_order uuid, p_lines jsonb, p_final boolean, p_ref text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  o public.orders; l record; x jsonb; pc record; v_at timestamptz := public.app_now(); v_day date; v_fill bigint;
  v_units numeric; v_px numeric; v_gross numeric; v_cost numeric; v_take numeric; v_c numeric; v_f numeric; v_p numeric;
  v_net numeric; v_left numeric; v_uleft numeric; v_fee numeric; v_first boolean; v_total numeric; v_back numeric; v_sum numeric := 0;
begin
  select * into o from public.orders where id = p_order for update;
  if not found or o.status not in ('waiting', 'submitted', 'part_filled') then return; end if;
  v_day := (v_at at time zone 'Australia/Sydney')::date;
  v_first := o.status <> 'part_filled';
  perform 1 from public.wallets where teen_id = o.teen_id for update; -- one change at a time for each teen
  perform private.ensure_parcels(o.teen_id);

  for x in select value from jsonb_array_elements(p_lines) loop
    select * into l from public.order_lines where order_id = p_order and etf_code = x ->> 'etf_code' for update;
    if not found then raise exception 'The broker answered for a fund that isn''t in this order.'; end if;
    v_units := round((x ->> 'units')::numeric, 6); v_px := (x ->> 'price')::numeric;
    v_gross := round(coalesce((x ->> 'amount')::numeric, v_units * v_px), 2);
    if v_units is null or v_units <= 0 or v_px is null or v_px <= 0 then raise exception 'The broker''s answer has no units or price.'; end if;
    if o.kind = 'sell' then
      if v_units > l.sell_units - l.filled_units then raise exception 'The broker sold more units than were asked.'; end if;
      if v_units > private.held_units(o.teen_id, l.etf_code) then raise exception 'More units sold than held.'; end if;
      v_fee := case when v_first and v_sum = 0 then least(o.fee, v_gross) else 0 end;
      insert into public.order_fills (order_id, teen_id, family_id, etf_code, side, units, price, gross, cost, filled_at, provider_ref)
      values (o.id, o.teen_id, o.family_id, l.etf_code, 'sell', -v_units, v_px, v_gross, 0, v_at, p_ref) returning id into v_fill;
      v_net := v_gross - v_fee; v_left := v_net; v_uleft := v_units; v_cost := 0;
      for pc in select * from private.parcels where teen_id = o.teen_id and etf_code = l.etf_code and units_left > 0 order by acquired_on, id for update loop
        exit when v_uleft <= 0;
        v_take := least(pc.units_left, v_uleft);
        v_c := case when v_take = pc.units_left then pc.cost_left else round(pc.cost_left * v_take / pc.units_left, 2) end;
        v_f := case when v_take = pc.units_left then pc.fee_left else round(pc.fee_left * v_take / pc.units_left, 2) end;
        v_uleft := v_uleft - v_take;
        v_p := case when v_uleft = 0 then v_left else round(v_net * v_take / v_units, 2) end;
        v_left := v_left - v_p;
        update private.parcels set units_left = units_left - v_take, cost_left = cost_left - v_c, fee_left = fee_left - v_f where id = pc.id;
        insert into private.parcel_uses (parcel_id, fill_id, teen_id, etf_code, acquired_on, sold_on, units, cost, proceeds)
        values (pc.id, v_fill, o.teen_id, l.etf_code, pc.acquired_on, v_day, v_take, v_c + v_f, v_p);
        v_cost := v_cost + v_c;
      end loop;
      if v_uleft > 0 then raise exception 'The purchase records don''t cover this sale.'; end if;
      update public.order_fills set cost = -v_cost where id = v_fill;
      insert into public.settlements (order_id, teen_id, family_id, amount, due_on)
      values (o.id, o.teen_id, o.family_id, v_net, private.settle_date(v_day));
    else
      if v_gross > l.amount - l.filled_amount then raise exception 'The broker spent more than was asked.'; end if;
      insert into public.order_fills (order_id, teen_id, family_id, etf_code, side, units, price, gross, cost, filled_at, provider_ref)
      values (o.id, o.teen_id, o.family_id, l.etf_code, 'buy', v_units, v_px, v_gross, v_gross, v_at, p_ref) returning id into v_fill;
      v_fee := case when o.amount > 0 then round(o.fee * v_gross / o.amount, 2) else 0 end;
      insert into private.parcels (teen_id, family_id, etf_code, order_id, fill_id, kind, level, acquired_on, units, cost, fee, units_left, cost_left, fee_left)
      values (o.teen_id, o.family_id, l.etf_code, o.id, v_fill, o.kind, o.milestone_level, v_day, v_units, v_gross, v_fee, v_units, v_gross, v_fee);
    end if;
    update public.order_lines set filled_units = filled_units + v_units, filled_amount = filled_amount + v_gross,
           units = filled_units + v_units,
           price = case when filled_units = 0 then v_px else round((filled_amount + v_gross) / (filled_units + v_units), 4) end
     where id = l.id;
    v_sum := v_sum + v_gross;
  end loop;

  if not p_final then
    update public.orders set status = 'part_filled', asked_amount = coalesce(asked_amount, amount), hold_reason = null where id = p_order;
    return;
  end if;
  perform private.finish_order(p_order, null);
end $$;

-- Close an order that has traded at least something: what was bought or sold stands, the rest goes back.
create or replace function private.finish_order(p_order uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_total numeric; v_back numeric; v_day date; v_fee numeric;
begin
  select * into o from public.orders where id = p_order for update;
  select coalesce(sum(filled_amount), 0) into v_total from public.order_lines where order_id = p_order;
  v_back := case when o.kind = 'sell' then 0 else greatest(o.amount - v_total, 0) end;
  -- The fee is only for the part that traded, the same amount the purchase records carry.
  v_fee := case when v_back > 0 and o.fee > 0 then least(o.fee, coalesce((select sum(p.fee) from private.parcels p where p.order_id = p_order), 0)) else o.fee end;
  if v_back > 0 then
    update public.wallets set free_cash = free_cash + v_back + (o.fee - v_fee), updated_at = now() where teen_id = o.teen_id;
  end if;
  update public.order_lines set amount = filled_amount where order_id = p_order;
  v_day := private.syd_today();
  update public.orders set status = 'filled', filled_at = public.app_now(), hold_reason = null, asked_amount = coalesce(asked_amount, amount),
         amount = v_total, fee = v_fee, refunded = v_back, reason = p_reason, ended_at = case when p_reason is not null then public.app_now() end,
         settles_on = private.settle_date(v_day)
   where id = p_order;
  insert into public.audit_log (family_id, actor, action, amount, details)
  values (o.family_id, auth.uid(), case when o.kind = 'sell' then 'order_sold' else 'order_filled' end, v_total,
          jsonb_build_object('order_id', o.id, 'teen_id', o.teen_id, 'kind', o.kind, 'refunded', v_back, 'fee', v_fee,
            'lines', (select jsonb_agg(jsonb_build_object('etf_code', etf_code, 'amount', amount, 'units', units, 'price', price) order by etf_code)
                        from public.order_lines where order_id = p_order)));
end $$;

-- The broker said no, or the order ran out of time, before anything traded (or for the rest of a part fill).
create or replace function private.end_order(p_order uuid, p_status text, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if not found or o.status not in ('waiting', 'submitted', 'part_filled') then return; end if;
  if o.status = 'part_filled' then perform private.finish_order(p_order, p_reason); return; end if;
  if o.kind <> 'sell' then
    update public.wallets set free_cash = free_cash + o.amount + o.fee, updated_at = now() where teen_id = o.teen_id;
  end if;
  update public.orders set status = p_status, reason = p_reason, hold_reason = null, ended_at = public.app_now(),
         refunded = case when kind = 'sell' then 0 else amount + fee end,
         cancelled_at = case when p_status = 'cancelled' then public.app_now() end
   where id = p_order;
  perform private.audit(o.family_id, 'order_' || p_status, o.amount,
    jsonb_build_object('teen_id', o.teen_id, 'order_id', o.id, 'kind', o.kind, 'fee', o.fee, 'reason', p_reason));
end $$;
revoke all on function private.apply_fill(uuid, jsonb, boolean, text), private.finish_order(uuid, text), private.end_order(uuid, text, text),
  private.kind_words(text, integer) from public, anon, authenticated;

-- The stand-in broker. It fills at the current price while the market is open. For test families only,
-- the cents ask for another answer: .17 rejected, .19 filled in two goes, .23 half filled and then expired.
create or replace function private.fill_order(p_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_problem text; v_cents integer; v_lines jsonb; v_part numeric := 1; v_test boolean; v_ref text;
begin
  select * into o from public.orders where id = p_order for update;
  if not found or o.status not in ('waiting', 'submitted', 'part_filled') or private.provider('broker') <> 'stub' then return; end if;
  perform private.ensure_prices();
  select max(private.price_problem(etf_code)) into v_problem from public.order_lines where order_id = p_order;
  if v_problem <> '' then
    update public.orders set hold_reason = v_problem where id = p_order and hold_reason is distinct from v_problem;
    return;
  end if;
  v_test := private.is_test_family(o.family_id) and not exists (select 1 from public.families f where f.id = o.family_id and f.is_demo);
  v_cents := case when v_test then (round(coalesce(o.asked_amount, o.amount) * 100) % 100)::integer else 0 end;
  v_ref := 'STUB-' || upper(left(replace(p_order::text, '-', ''), 10));
  if v_cents = 17 and o.status <> 'part_filled' then
    perform private.provider_event('broker', v_ref || ':rejected', 'order.rejected', p_order, '{"reason": "The broker couldn''t place this order."}');
    return;
  elsif v_cents = 23 and o.status = 'part_filled' then
    perform private.provider_event('broker', v_ref || ':expired', 'order.expired', p_order, '{"reason": "Not enough units were on sale before the market closed, so only part of it traded."}');
    return;
  elsif v_cents in (19, 23) and o.status <> 'part_filled' then
    v_part := 0.5;
  end if;
  select jsonb_agg(jsonb_build_object('etf_code', s.etf_code, 'price', s.px,
           'units', case when o.kind = 'sell' then s.u else round(s.a / s.px, 6) end,
           'amount', case when o.kind = 'sell' then round(s.u * s.px, 2) else s.a end) order by s.etf_code) into v_lines
    from (select l.etf_code, private.current_price(l.etf_code) as px,
                 case when v_part < 1 then round(l.amount * v_part, 2) else l.amount - l.filled_amount end as a,
                 case when o.kind = 'sell' then case when v_part < 1 then round(l.sell_units * v_part, 6) else l.sell_units - l.filled_units end end as u
            from public.order_lines l where l.order_id = p_order) s;
  perform private.provider_event('broker', v_ref || ':fill:' || case when o.status = 'part_filled' then '2' else '1' end,
    case when v_part < 1 then 'order.part_filled' else 'order.filled' end, p_order, jsonb_build_object('lines', v_lines, 'ref', v_ref));
end $$;

create or replace function private.broker_submit(p_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_provider text := private.provider('broker');
begin
  perform private.provider_call('broker', 'order.place', 'order:' || p_order, p_order,
    (select jsonb_build_object('side', case when o.kind = 'sell' then 'sell' else 'buy' end,
              'lines', (select jsonb_agg(jsonb_build_object('etf_code', l.etf_code, 'amount', case when o.kind <> 'sell' then l.amount end, 'units', l.sell_units) order by l.etf_code)
                          from public.order_lines l where l.order_id = o.id)) from public.orders o where o.id = p_order));
  if v_provider <> 'stub' then
    update public.orders set broker = v_provider where id = p_order; -- the server worker sends it; the webhook answers
    return;
  end if;
  update public.orders set broker = 'stub', broker_ref = 'STUB-' || upper(left(replace(p_order::text, '-', ''), 10)) where id = p_order;
  update private.provider_calls set status = 'accepted', attempts = 1, updated_at = now(),
         provider_ref = 'STUB-' || upper(left(replace(p_order::text, '-', ''), 10)) where kind = 'broker' and key = 'order:' || p_order;
  if public.market_is_open() then perform private.fill_order(p_order); end if;
end $$;

create or replace function private.fill_waiting_orders()
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; n integer := 0; v_err text;
begin
  if not public.market_is_open() then return 0; end if;
  for r in select id from public.orders o where status in ('waiting', 'submitted', 'part_filled') and not private.job_item_resting('fill', o.id::text)
            order by placed_at limit 200 for update skip locked loop
    begin
      perform private.fill_order(r.id);
      n := n + 1;
      perform private.job_item_ok('fill', r.id::text);
    exception when others then
      get stacked diagnostics v_err = message_text;
      perform private.job_item_failed('fill', r.id::text, sqlstate || ' ' || v_err);
    end;
  end loop;
  return n;
end $$;

create or replace function private.place_order(p_teen uuid, p_kind text, p_lines jsonb, p_key text, p_level integer default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_total numeric; v_bad text;
begin
  select sum((x->>'amount')::numeric) into v_total from jsonb_array_elements(p_lines) x;
  -- A fund that is closed to new money can still be sold, and can still take its own distributions.
  if p_kind in ('now', 'steady', 'milestone') then
    select string_agg(e.short_name, ', ') into v_bad from jsonb_array_elements(p_lines) x join public.etfs e on e.code = x->>'etf_code' where e.status in ('closed_to_new', 'closed');
    if v_bad is not null then raise exception '% isn''t taking new money. Choose another fund.', v_bad using hint = 'fund_closed'; end if;
  end if;
  insert into public.orders (teen_id, kind, amount, fee, placed_at, placed_by, milestone_level, idempotency_key)
  values (p_teen, p_kind, v_total, private.order_fee(v_total, p_kind), public.app_now(), auth.uid(), p_level, p_key)
  returning id into v_id;
  insert into public.order_lines (order_id, teen_id, etf_code, amount, sell_units)
  select v_id, p_teen, x->>'etf_code', (x->>'amount')::numeric, (x->>'sell_units')::numeric from jsonb_array_elements(p_lines) x;
  perform private.broker_submit(v_id);
  return v_id;
end $$;

create or replace function private.order_result(p_order uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'order_id', o.id, 'kind', o.kind, 'status', o.status, 'amount', o.amount, 'fee', o.fee, 'reason', o.reason, 'refunded', o.refunded,
    'asked_amount', o.asked_amount, 'hold_reason', o.hold_reason, 'settles_on', o.settles_on,
    'placed_at', o.placed_at, 'filled_at', o.filled_at,
    'next_open', case when o.status = 'waiting' then public.next_market_open() end,
    'lines', (select jsonb_agg(jsonb_build_object('etf_code', l.etf_code, 'amount', l.amount, 'units', l.units, 'price', l.price) order by l.etf_code)
                from public.order_lines l where l.order_id = o.id))
  from public.orders o where o.id = p_order
$$;

create or replace function public.cancel_order(p_order uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.require_parent(); o public.orders;
begin
  select * into o from public.orders where id = p_order and family_id = v_family for update;
  if not found then raise exception 'Order not found.'; end if;
  if o.status = 'cancelled' then return jsonb_build_object('order_id', o.id, 'status', 'cancelled', 'repeat', true); end if;
  if o.kind = 'milestone' then raise exception 'Milestone orders can''t be cancelled.'; end if;
  if o.kind = 'reinvest' then raise exception 'A reinvested distribution can''t be cancelled.'; end if;
  if o.status in ('rejected', 'expired') then raise exception 'This order has already ended.'; end if;
  if o.status = 'filled' then raise exception 'This order has already been filled.'; end if;
  -- A connected broker has to agree first: the order may already be trading. Its answer ends the order and returns the cash.
  if private.provider('broker') <> 'stub' and not exists (select 1 from public.families f where f.id = v_family and f.is_demo) then
    perform private.provider_call('broker', 'order.cancel', 'cancel:' || o.id, o.id, '{}');
    return private.order_result(o.id) || jsonb_build_object('cancel_asked', true, 'free_cash', (select free_cash from public.wallets where teen_id = o.teen_id));
  end if;
  if o.status = 'part_filled' then
    perform private.finish_order(o.id, 'You stopped the rest of this order.');
  else
    perform private.end_order(o.id, 'cancelled', null);
  end if;
  return private.order_result(o.id) || jsonb_build_object('free_cash', (select free_cash from public.wallets where teen_id = o.teen_id));
end $$;

-- Try a rejected or expired order again with the same funds and amounts.
create or replace function public.retry_order(p_order uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.require_parent(); o public.orders; w public.wallets; v_lines jsonb; v_new uuid; v_fee numeric;
begin
  select * into o from public.orders where id = p_order and family_id = v_family for update;
  if not found then raise exception 'Order not found.'; end if;
  select id into v_new from public.orders where retry_of = p_order;
  if found then return private.order_result(v_new) || jsonb_build_object('repeat', true); end if;
  if o.status not in ('rejected', 'expired') or o.kind in ('sell', 'reinvest') then raise exception 'This order can''t be tried again.'; end if;
  v_fee := private.order_fee(o.amount, o.kind);
  select * into w from public.wallets where teen_id = o.teen_id for update;
  if w.free_cash < o.amount + v_fee then
    raise exception 'The wallet has % free. Add % to the wallet first.', private.money(w.free_cash), private.money(o.amount + v_fee - w.free_cash) using hint = 'add_money';
  end if;
  update public.wallets set free_cash = free_cash - o.amount - v_fee, updated_at = now() where teen_id = o.teen_id;
  select jsonb_agg(jsonb_build_object('etf_code', etf_code, 'amount', amount)) into v_lines from public.order_lines where order_id = o.id;
  v_new := private.place_order(o.teen_id, o.kind, v_lines, 'retry:' || o.id, o.milestone_level);
  update public.orders set retry_of = o.id where id = v_new;
  if o.kind = 'milestone' then update public.milestones set order_id = v_new where order_id = o.id; end if;
  perform private.audit(v_family, 'order_retried', o.amount, jsonb_build_object('teen_id', o.teen_id, 'order_id', v_new, 'first_order_id', o.id, 'kind', o.kind));
  return private.order_result(v_new);
end $$;

-- ------------------------------------------------------------------ selling
create or replace function private.sale_quote(p_teen uuid, p_code text, p_amount numeric, p_all boolean)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_free numeric := private.free_units(p_teen, p_code); v_px numeric := private.current_price(p_code); v_units numeric; v_gross numeric; v_fee numeric; v_day date;
begin
  if v_px is null or v_free <= 0 then raise exception 'There are no units of this fund to sell.'; end if;
  if p_all then v_units := v_free;
  else
    if p_amount is null or round(p_amount, 2) <= 0 then raise exception 'Enter an amount above $0.'; end if;
    if round(p_amount, 2) > round(v_free * v_px, 2) then raise exception 'You can sell up to % of this fund.', private.money_cents(round(v_free * v_px, 2)); end if;
    v_units := least(round(round(p_amount, 2) / v_px, 6), v_free);
    -- Never leave a scrap worth less than a dollar behind.
    if round((v_free - v_units) * v_px, 2) < 1 then v_units := v_free; end if;
  end if;
  if v_units <= 0 then raise exception 'That amount is too small to sell.'; end if;
  v_gross := round(v_units * v_px, 2); v_fee := least(private.order_fee(v_gross, 'sell'), v_gross);
  if v_gross <= 0 then raise exception 'That amount is too small to sell.'; end if;
  v_day := case when public.market_is_open() then private.syd_today() else (public.next_market_open() at time zone 'Australia/Sydney')::date end;
  return jsonb_build_object('etf_code', p_code, 'units', v_units, 'units_free', v_free, 'price', v_px,
    'price_date', (select max(date) from public.prices where etf_code = p_code and date <= private.syd_today()),
    'most', round(v_free * v_px, 2), 'all', v_units = v_free, 'gross', v_gross, 'fee', v_fee, 'net', v_gross - v_fee,
    'trade_day', v_day, 'cash_on', private.settle_date(v_day), 'market_open', public.market_is_open(),
    'problem', nullif(private.price_problem(p_code), 'price_late'));
end $$;
revoke all on function private.sale_quote(uuid, text, numeric, boolean) from public, anon, authenticated;

create or replace function public.quote_sale(p_teen uuid, p_etf text, p_amount numeric default null, p_all boolean default false)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_my_teen(p_teen);
  return private.sale_quote(p_teen, p_etf, p_amount, coalesce(p_all, false));
end $$;

create or replace function public.sell_units(p_teen uuid, p_etf text, p_amount numeric, p_all boolean, p_idempotency_key text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.require_my_teen(p_teen); v_key text := 'sell:' || coalesce(p_idempotency_key, ''); v_old uuid; q jsonb; v_id uuid; v_note text; v_res jsonb;
begin
  if p_idempotency_key is null or char_length(p_idempotency_key) < 8 then raise exception 'Missing idempotency key.'; end if;
  perform 1 from public.wallets where teen_id = p_teen for update; -- two phones, or a double tap: one at a time
  select id into v_old from public.orders where idempotency_key = v_key and family_id = v_family;
  if found then return private.order_result(v_old) || jsonb_build_object('repeat', true); end if;
  perform private.require_recent_auth();
  q := private.sale_quote(p_teen, p_etf, p_amount, coalesce(p_all, false));
  if q ->> 'problem' = 'fund_paused' then raise exception 'Trading in this fund is paused. You can sell when it starts again.'; end if;
  v_note := private.clean_text(p_note, 200);
  -- The note and the asked amount are saved first, so a sale that fills at once already has them.
  insert into public.orders (teen_id, kind, amount, asked_amount, fee, placed_at, placed_by, idempotency_key, note)
  values (p_teen, 'sell', (q ->> 'gross')::numeric, coalesce(case when not coalesce(p_all, false) then round(p_amount, 2) end, (q ->> 'gross')::numeric),
          (q ->> 'fee')::numeric, public.app_now(), auth.uid(), v_key, nullif(v_note, '')) returning id into v_id;
  insert into public.order_lines (order_id, teen_id, etf_code, amount, sell_units) values (v_id, p_teen, p_etf, (q ->> 'gross')::numeric, (q ->> 'units')::numeric);
  perform private.broker_submit(v_id);
  v_res := private.order_result(v_id);
  perform private.audit(v_family, 'sell_requested', (v_res ->> 'amount')::numeric,
    jsonb_build_object('teen_id', p_teen, 'order_id', v_id, 'etf_code', p_etf, 'units', q -> 'units', 'status', v_res ->> 'status', 'fee', q -> 'fee'));
  return v_res || jsonb_build_object('cash_on', coalesce(v_res ->> 'settles_on', q ->> 'cash_on'));
end $$;
revoke all on function public.quote_sale(uuid, text, numeric, boolean), public.sell_units(uuid, text, numeric, boolean, text, text), public.retry_order(uuid) from public, anon;
grant execute on function public.quote_sale(uuid, text, numeric, boolean), public.sell_units(uuid, text, numeric, boolean, text, text), public.retry_order(uuid) to authenticated;
insert into private.pin_guarded_calls (path) values ('/rpc/sell_units'), ('/rpc/retry_order');

-- Sale money becomes cash you can use or withdraw.
create or replace function private.settle_tick()
returns integer language plpgsql security definer set search_path = '' as $$
declare s record; n integer := 0;
begin
  if private.syd_now()::time < time '09:00' then return 0; end if;
  for s in select * from public.settlements where settled_at is null and due_on <= private.syd_today() order by due_on limit 200 for update skip locked loop
    update public.wallets set free_cash = free_cash + s.amount, updated_at = now() where teen_id = s.teen_id;
    update public.settlements set settled_at = public.app_now() where id = s.id;
    insert into public.audit_log (family_id, actor, action, amount, details)
    values (s.family_id, null, 'sale_settled', s.amount, jsonb_build_object('teen_id', s.teen_id, 'order_id', s.order_id));
    perform private.push_parents(s.family_id, 'sale', 'Sale money is ready', 'The money from your sale is in the cash account.',
                                 private.money_cents(s.amount) || ' from your sale is in the cash account.', '/parent/invest/money');
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function private.settle_tick() from public, anon, authenticated;

-- ------------------------------------------------------------------ 5. distributions
create table public.distributions (
  id         uuid primary key default gen_random_uuid(),
  etf_code   text not null references public.etfs(code),
  ex_date    date not null,
  pay_date   date not null,
  per_unit   numeric(14,6) not null check (per_unit > 0),
  status     text not null default 'announced' check (status in ('announced', 'paid')),
  created_at timestamptz not null default now(),
  check (pay_date >= ex_date),
  unique (etf_code, ex_date)
);
alter table public.distributions enable row level security;
create policy distributions_read on public.distributions for select to authenticated using (true);
grant select on public.distributions to authenticated;
grant select, insert, update, delete on public.distributions to service_role;

create table public.distribution_payments (
  id              uuid primary key default gen_random_uuid(),
  distribution_id uuid not null references public.distributions(id) on delete cascade,
  teen_id         uuid not null references public.teens(id) on delete cascade,
  family_id       uuid not null references public.families(id) on delete cascade,
  etf_code        text not null references public.etfs(code),
  units           numeric(18,6) not null,
  per_unit        numeric(14,6) not null,
  amount          numeric(12,2) not null check (amount > 0),
  choice          text not null check (choice in ('cash', 'reinvest')),
  order_id        uuid references public.orders(id) on delete set null,
  paid_at         timestamptz not null,
  unique (distribution_id, teen_id)
);
create index distribution_payments_teen on public.distribution_payments (teen_id, paid_at);
create index distribution_payments_family on public.distribution_payments (family_id);
create index distribution_payments_order on public.distribution_payments (order_id);
create index distribution_payments_fund on public.distribution_payments (etf_code);
alter table public.distribution_payments enable row level security;
create policy distribution_payments_select on public.distribution_payments for select to authenticated using (
  ((select private.is_parent()) and family_id = (select private.jwt_family_id())) or ((select private.is_teen()) and teen_id = (select auth.uid())));
grant select on public.distribution_payments to authenticated;
grant select, insert, update, delete on public.distribution_payments to service_role;

alter table public.wallets add column distribution_choice text not null default 'cash' check (distribution_choice in ('cash', 'reinvest'));

create or replace function public.set_distribution_choice(p_teen uuid, p_choice text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.require_my_teen(p_teen);
begin
  if p_choice is null or p_choice not in ('cash', 'reinvest') then raise exception 'Choose cash or reinvest.'; end if;
  update public.wallets set distribution_choice = p_choice, updated_at = now() where teen_id = p_teen;
  perform private.audit(v_family, 'distribution_choice', null, jsonb_build_object('teen_id', p_teen, 'choice', p_choice));
  return jsonb_build_object('choice', p_choice);
end $$;
revoke all on function public.set_distribution_choice(uuid, text) from public, anon;
grant execute on function public.set_distribution_choice(uuid, text) to authenticated;
insert into private.pin_guarded_calls (path) values ('/rpc/set_distribution_choice');

create or replace function private.pay_distribution(p_dist uuid, p_teen uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare d public.distributions; t public.teens; v_units numeric; v_amt numeric; v_choice text; v_id uuid; v_order uuid; v_name text;
begin
  select * into d from public.distributions where id = p_dist;
  select * into t from public.teens where id = p_teen;
  select distribution_choice into v_choice from public.wallets where teen_id = p_teen for update;
  -- Paid on the units held when the market closed the day before the ex-date.
  select coalesce(sum(units), 0) into v_units from private.filled_lines(p_teen) f where f.etf_code = d.etf_code and f.d < d.ex_date;
  v_amt := round(v_units * d.per_unit, 2);
  if v_units <= 0 or v_amt <= 0 then return false; end if;
  select short_name into v_name from public.etfs where code = d.etf_code;
  if v_choice = 'reinvest' and (select status from public.etfs where code = d.etf_code) in ('suspended', 'closed') then v_choice := 'cash'; end if;
  insert into public.distribution_payments (distribution_id, teen_id, family_id, etf_code, units, per_unit, amount, choice, paid_at)
  values (d.id, p_teen, t.family_id, d.etf_code, v_units, d.per_unit, v_amt, v_choice, public.app_now())
  on conflict (distribution_id, teen_id) do nothing returning id into v_id;
  if v_id is null then return false; end if;
  if v_choice = 'reinvest' then
    v_order := private.place_order(p_teen, 'reinvest', jsonb_build_array(jsonb_build_object('etf_code', d.etf_code, 'amount', v_amt)), 'reinvest:' || v_id);
    update public.distribution_payments set order_id = v_order where id = v_id;
  else
    update public.wallets set free_cash = free_cash + v_amt, updated_at = now() where teen_id = p_teen;
  end if;
  insert into public.audit_log (family_id, actor, action, amount, details)
  values (t.family_id, null, 'distribution_paid', v_amt, jsonb_build_object('teen_id', p_teen, 'etf_code', d.etf_code, 'units', v_units, 'choice', v_choice, 'payment_id', v_id));
  perform private.push_parents(t.family_id, 'distribution', 'Distribution paid', v_name || ' paid a distribution for ' || t.nickname || '.',
    v_name || ' paid ' || private.money_cents(v_amt) || ' for ' || t.nickname || case when v_choice = 'reinvest' then '. It is being reinvested.' else '. It is in the cash account.' end, '/parent/invest/money');
  return true;
end $$;

create or replace function private.distribution_tick()
returns integer language plpgsql security definer set search_path = '' as $$
declare d record; t record; n integer := 0; v_err text; v_failed boolean;
begin
  if private.syd_now()::time < time '09:00' then return 0; end if;
  for d in select * from public.distributions where status = 'announced' and pay_date <= private.syd_today() order by pay_date limit 20 loop
    v_failed := false;
    for t in select distinct x.teen_id from (
               select teen_id from public.order_fills where etf_code = d.etf_code
               union select teen_id from public.order_lines where etf_code = d.etf_code and units > 0) x
              where not exists (select 1 from public.distribution_payments p where p.distribution_id = d.id and p.teen_id = x.teen_id) loop
      begin
        if private.pay_distribution(d.id, t.teen_id) then n := n + 1; end if;
      exception when others then
        get stacked diagnostics v_err = message_text; v_failed := true;
        perform private.job_item_failed('distribution', d.id || ':' || t.teen_id, sqlstate || ' ' || v_err);
      end;
    end loop;
    if not v_failed then update public.distributions set status = 'paid' where id = d.id; end if;
  end loop;
  return n;
end $$;

-- Example distributions, only when the setting is on: one a quarter for each fund, about a quarter of a 3% yearly rate.
create or replace function private.stub_distributions()
returns integer language plpgsql security definer set search_path = '' as $$
declare q date := date_trunc('quarter', private.syd_today())::date; n integer;
begin
  if coalesce(private.setting('stub_distributions'), 0) <> 1 or private.provider('prices') <> 'stub' then return 0; end if;
  insert into public.distributions (etf_code, ex_date, pay_date, per_unit)
  select e.code, private.business_day(q), private.business_day(q + 14), round(private.current_price(e.code) * 0.0075, 6)
    from public.etfs e where e.status in ('open', 'closed_to_new') and private.current_price(e.code) > 0
  on conflict (etf_code, ex_date) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function private.pay_distribution(uuid, uuid), private.distribution_tick(), private.stub_distributions() from public, anon, authenticated;

-- A split: more (or fewer) units at a matching price. What was put in doesn't change.
create or replace function private.split_fund(p_code text, p_ratio numeric, p_on date)
returns integer language plpgsql security definer set search_path = '' as $$
declare t record; v_units numeric; n integer := 0;
begin
  if p_ratio is null or p_ratio <= 0 or p_ratio = 1 or p_ratio > 1000 then raise exception 'Enter how many new units replace each old one.'; end if;
  if exists (select 1 from private.fund_events where etf_code = p_code and type = 'split' and happened_on = p_on) then return 0; end if;
  if exists (select 1 from public.orders o join public.order_lines l on l.order_id = o.id where l.etf_code = p_code and o.status = 'part_filled') then
    raise exception 'An order for this fund is part way through. Try again when it has finished.';
  end if;
  insert into private.fund_events (etf_code, type, detail, happened_on, created_by) values (p_code, 'split', jsonb_build_object('ratio', p_ratio), p_on, auth.uid());
  for t in select distinct x.teen_id, x.family_id from (
             select teen_id, family_id from public.order_fills where etf_code = p_code
             union select teen_id, family_id from public.order_lines where etf_code = p_code and units > 0) x loop
    perform 1 from public.wallets where teen_id = t.teen_id for update;
    perform private.ensure_parcels(t.teen_id);
    update private.parcels set units_left = round(units_left * p_ratio, 6), units = round(units * p_ratio, 6) where teen_id = t.teen_id and etf_code = p_code;
    select coalesce(sum(units_left), 0) into v_units from private.parcels where teen_id = t.teen_id and etf_code = p_code;
    v_units := v_units - private.held_units(t.teen_id, p_code);
    if v_units <> 0 then
      insert into public.order_fills (teen_id, family_id, etf_code, side, units, filled_at)
      values (t.teen_id, t.family_id, p_code, 'split', v_units, (p_on + time '00:01') at time zone 'Australia/Sydney');
      n := n + 1;
    end if;
    update public.order_lines l set sell_units = round(sell_units * p_ratio, 6)
      from public.orders o where o.id = l.order_id and o.teen_id = t.teen_id and l.etf_code = p_code and o.kind = 'sell' and o.status in ('waiting', 'submitted');
  end loop;
  return n;
end $$;
revoke all on function private.split_fund(text, numeric, date) from public, anon, authenticated;

-- ------------------------------------------------------------------ what the orders tell people
create or replace function private.push_on_order()
returns trigger language plpgsql security definer set search_path = '' as $$
declare who text; nick text; v_names text; v_url text := '/parent/invest/orders';
begin
  if new.status = old.status and new.hold_reason is not distinct from old.hold_reason then return null; end if;
  select nickname into nick from public.teens where id = new.teen_id;
  if new.status = 'filled' and old.status <> 'filled' then
    if new.kind = 'sell' then
      select string_agg(e.short_name, ', ') into v_names from public.order_lines l join public.etfs e on e.code = l.etf_code where l.order_id = new.id;
      perform private.push_parents(new.family_id, 'sale', 'Sold', 'Part of ' || nick || '''s ' || v_names || ' was sold.',
        private.money_cents(new.amount) || ' of ' || v_names || ' was sold for ' || nick || '. The cash arrives ' || to_char(new.settles_on, 'FMDy FMDD Mon') || '.', v_url);
      return null;
    end if;
    if new.kind <> 'reinvest' then
      select display_name into who from public.parents where id = new.placed_by;
      who := coalesce(nullif(btrim(who), ''), 'Your parent');
      perform private.push_enqueue(new.teen_id, new.family_id, 'planted', 'Money planted 🌱',
        case new.kind when 'steady' then 'Your steady plan planted money in your garden.'
                      when 'milestone' then 'Your milestone was planted in your garden.'
                      else who || ' planted money in your garden.' end,
        case new.kind when 'steady' then 'Your steady plan planted ' || private.money_text(new.amount) || '.'
                      when 'milestone' then 'Your milestone planted ' || private.money_text(new.amount) || '.'
                      else who || ' planted ' || private.money_text(new.amount) || ' in your garden.' end,
        '/teen');
      -- An order that waited, or came back smaller, is worth telling the parent about.
      if new.refunded > 0 then
        perform private.push_parents(new.family_id, 'order', 'Order part filled', 'Part of an order for ' || nick || ' was bought. The rest is back in cash.',
          private.money_cents(new.amount) || ' of ' || private.money_cents(new.asked_amount) || ' was bought for ' || nick || '. ' || private.money_cents(new.refunded) || ' is back in cash.', v_url);
      elsif new.filled_at > new.placed_at + interval '10 minutes' or new.placed_by is null then
        perform private.push_parents(new.family_id, 'order', 'Order filled', 'An order for ' || nick || ' was bought.',
          private.money_cents(new.amount) || ' was invested for ' || nick || '.', v_url);
      end if;
    end if;
  elsif new.status in ('rejected', 'expired') and old.status is distinct from new.status then
    perform private.push_parents(new.family_id, 'order', case new.status when 'rejected' then 'Order not placed' else 'Order ran out of time' end,
      case when new.kind = 'sell' then 'A sale for ' || nick || ' didn''t go through. Nothing was sold.' else 'An order for ' || nick || ' didn''t go through. The money is back in cash.' end,
      null, v_url);
  elsif new.hold_reason is not null and old.hold_reason is distinct from new.hold_reason and new.hold_reason <> 'price_late' then
    perform private.push_parents(new.family_id, 'order', 'Order on hold', 'An order for ' || nick || ' is on hold for now. Tap to see why.', null, v_url);
  end if;
  return null;
exception when others then return null;
end $$;

-- ------------------------------------------------------------------ the garden after a sale
-- Growth already earned stays. A plant whose funds are no longer held says so.
create or replace function public.garden_state(p_teen uuid, p_at date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_at date := least(coalesce(p_at, private.syd_today()), private.syd_today());
  plants jsonb; feats jsonb; n integer; first_fill date;
begin
  if not private.can_read_teen(p_teen, false) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  with allf as (select * from private.filled_lines(p_teen) where d <= v_at),
       f as (select * from allf where kind in ('now', 'steady', 'milestone')),
       held as (select category, array_agg(etf_code order by etf_code) etfs
                  from (select category, etf_code from allf group by category, etf_code having sum(units) > 0) h group by category),
       c as (select category, count(distinct order_id) deposits, min(d) first_d,
                    array_agg(distinct etf_code order by etf_code) etfs
               from f group by category)
  select jsonb_agg(jsonb_build_object(
           'category', c.category, 'title', ec.title,
           'stage', least(12, (c.deposits - 1) * 2 + private.months_between(c.first_d, v_at) / 2),
           'deposits', c.deposits, 'since', c.first_d, 'etfs', to_jsonb(coalesce(h.etfs, c.etfs)), 'held', h.category is not null)
         order by c.first_d, c.category),
         (select count(distinct order_id) from f), (select min(d) from f)
    into plants, n, first_fill
    from c join public.etf_categories ec on ec.code = c.category left join held h on h.category = c.category;
  -- v6 doneBy: a topic adds its garden feature once all its modules are passed.
  select jsonb_agg(t.sort_order order by t.sort_order) into feats
    from public.topics t
   where not exists (
     select 1 from public.modules mo
      left join public.module_progress mp on mp.module_id = mo.id and mp.teen_id = p_teen
      where mo.topic_id = t.id
        and (mp.passed_at is null or (mp.passed_at at time zone 'Australia/Sydney')::date > v_at));
  return jsonb_build_object(
    'at', v_at,
    'plants', coalesce(plants, '[]'::jsonb),
    'deposits', coalesce(n, 0),
    'first_fill', first_fill,
    'started', (select (created_at at time zone 'Australia/Sydney')::date from public.teens where id = p_teen),
    'features', coalesce(feats, '[]'::jsonb),
    'badges', private.teen_badges(p_teen, v_at));
end $$;

-- The day something had been held without a break for this long. Buying and selling again starts the clock again.
create or replace function private.held_for_on(p_teen uuid, p_length interval)
returns date language sql stable security definer set search_path = '' as $$
  with days as (select d, sum(sum(units)) over (order by d) as u from private.filled_lines(p_teen) group by d),
       marks as (select d, u, lag(u) over (order by d) as before from days),
       starts as (select d, (select min(m2.d) from marks m2 where m2.d > m.d and m2.u <= 0) as ends from marks m where u > 0 and coalesce(before, 0) <= 0)
  select min((d + p_length)::date) from starts where ends is null or (d + p_length)::date <= ends
$$;
revoke all on function private.held_for_on(uuid, interval) from public, anon, authenticated;
