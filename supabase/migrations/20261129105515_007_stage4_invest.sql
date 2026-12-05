-- Stage 4: practice wallet, prices, Invest now, market hours, steady plan, milestones.
--
-- Tables: app_settings, etf_categories, etfs, prices, wallets, plans, orders, order_lines, milestones
-- (+ private.etf_model, private.idempotency; view holdings).
--
-- Rules (CLAUDE.md wins over v6):
--   * Practice money only. Money is numeric rounded to cents; units numeric rounded to 6 decimals.
--   * Every money change happens inside a SECURITY DEFINER function below: one transaction, rows
--     locked FOR UPDATE, idempotent, and written to audit_log. Nobody can write these tables directly.
--   * The market clock is Australia/Sydney: open Mon–Fri 10:00–16:00 (no public holidays yet).
--     Every function reads the time from public.app_now(), which tests can move with
--     `set local app.now = '...'`.
--   * Prices are made up with v6's seeded priceSource (same hash, mulberry32 and gauss; funds in a
--     category share a market factor), stepped daily instead of monthly: one price per ETF per
--     trading day. 3 years are backfilled here; a pg_cron job writes each new trading day.
--   * Milestones copy v6's credit accounting: Z = milestone amount, mileBase = sum of invested
--     milestone amounts, mileTotal = mileBase + credits, mileNext = mileBase + Z. Approving takes Z
--     credits from the balance (a ledger row) and invests Z dollars. No upper limit, no credit cap.

-- ---------------------------------------------------------------------------
-- Settings and the clock
-- ---------------------------------------------------------------------------
create table public.app_settings (
  key   text primary key,
  value numeric not null,
  note  text not null
);
insert into public.app_settings (key, value, note) values
  ('min_per_etf', 50, 'Smallest amount per ETF in any order (dollars)'),
  ('practice_wallet_max', 5000, 'Most practice money the free wallet can hold (dollars)');

create or replace function private.setting(p_key text)
returns numeric language sql stable set search_path = '' as $$
  select value from public.app_settings where key = p_key
$$;

-- The one clock every Stage 4 function uses. Tests: `set local app.now = '2026-12-01 19:00+11'`.
create or replace function public.app_now()
returns timestamptz language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('app.now', true), '')::timestamptz, now())
$$;

create or replace function private.syd_now()
returns timestamp language sql stable set search_path = '' as $$
  select public.app_now() at time zone 'Australia/Sydney'
$$;

create or replace function private.syd_today()
returns date language sql stable set search_path = '' as $$
  select (public.app_now() at time zone 'Australia/Sydney')::date
$$;

create or replace function public.market_is_open(p_at timestamptz default null)
returns boolean language sql stable set search_path = '' as $$
  with l as (select coalesce(p_at, public.app_now()) at time zone 'Australia/Sydney' as t)
  select extract(isodow from t) between 1 and 5 and t::time >= time '10:00' and t::time < time '16:00' from l
$$;

-- Next 10:00 Sydney on a weekday that is still ahead of p_at.
create or replace function public.next_market_open(p_at timestamptz default null)
returns timestamptz language plpgsql stable set search_path = '' as $$
declare
  l timestamp := coalesce(p_at, public.app_now()) at time zone 'Australia/Sydney';
  d date := l::date;
begin
  if not (extract(isodow from d) between 1 and 5 and l::time < time '10:00') then
    d := d + 1;
  end if;
  while extract(isodow from d) > 5 loop d := d + 1; end loop;
  return (d + time '10:00') at time zone 'Australia/Sydney';
end $$;

-- What the app shows: open now? when does it open / close? (server time, so phones can't drift)
create or replace function public.market_status()
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'now', public.app_now(),
    'open', public.market_is_open(),
    'next_open', public.next_market_open(),
    'closes_at', case when public.market_is_open()
                      then ((public.app_now() at time zone 'Australia/Sydney')::date + time '16:00') at time zone 'Australia/Sydney' end)
$$;

-- ---------------------------------------------------------------------------
-- ETFs (31 made-up "EX" funds from v6) and prices
-- ---------------------------------------------------------------------------
create table public.etf_categories (
  code       text primary key,
  title      text not null,
  purpose    text not null,
  moves      text not null,
  sort_order smallint not null
);

create table public.etfs (
  code        text primary key,
  name        text not null,
  short_name  text not null,
  category    text not null references public.etf_categories (code),
  fee         numeric(4, 2) not null,          -- yearly fee, % (made up)
  risk        text not null check (risk in ('Lowest', 'Lower', 'Medium', 'Higher', 'Highest')),
  description text not null
);

-- Price model per fund, exactly as v6 derives it: r = mul(hash(id)); mu = c.mu*(.9+r()*.2) ...
create table private.etf_model (
  etf_code text primary key references public.etfs (code) on delete cascade,
  mu       float8 not null,   -- v6 monthly drift
  sd       float8 not null,   -- v6 monthly spread
  p0       numeric not null   -- v6 starting price
);

create table public.prices (
  etf_code text not null references public.etfs (code) on delete cascade,
  date     date not null check (extract(isodow from date) between 1 and 5),
  price    numeric(14, 4) not null check (price > 0),
  primary key (etf_code, date)
);
create index prices_date on public.prices (date);

-- v6 PRNG, bit for bit: FNV-style hash, mulberry32 and Box-Muller gauss.
create or replace function private.imul(x bigint, y bigint)
returns bigint language sql immutable set search_path = '' as $$
  select (((((x >> 16) * (y & 65535) + (x & 65535) * (y >> 16)) & 65535) << 16) + (x & 65535) * (y & 65535)) & 4294967295
$$;

create or replace function private.v6_hash(s text)
returns bigint language plpgsql immutable set search_path = '' as $$
declare h bigint := 2166136261; i int;
begin
  for i in 1..length(s) loop
    h := private.imul(h # ascii(substr(s, i, 1)), 16777619);
  end loop;
  return h;
end $$;

create or replace function private.v6_gauss(p_seed bigint)
returns float8 language plpgsql immutable set search_path = '' as $$
declare a bigint := p_seed; t bigint; r1 float8; r2 float8; k int;
begin
  for k in 1..2 loop
    a := (a + 1831565813) & 4294967295;                      -- 0x6D2B79F5
    t := private.imul(a # (a >> 15), 1 | a);
    t := ((t + private.imul(t # (t >> 7), 61 | t)) & 4294967295) # t;
    if k = 1 then r1 := (t # (t >> 14))::float8 / 4294967296;
    else r2 := (t # (t >> 14))::float8 / 4294967296; end if;
  end loop;
  if r1 = 0 then r1 := 1e-9; end if;
  return sqrt(-2 * ln(r1)) * cos(2 * pi() * r2);
end $$;

-- v6 monthlyReturn = mu + sd*(.8a + .6b). Daily: mu/21 and sd/sqrt(21) (about 21 trading days a
-- month), seeded by the date instead of the month number.
create or replace function private.daily_return(p_code text, p_cat text, p_mu float8, p_sd float8, p_day date)
returns float8 language sql immutable set search_path = '' as $$
  select p_mu / 21 + p_sd / sqrt(21) * (
           0.8 * private.v6_gauss(private.v6_hash('cat|' || p_cat || '|' || p_day::text))
         + 0.6 * private.v6_gauss(private.v6_hash('fund|' || p_code || '|' || p_day::text)))
$$;

-- Write one trading day's prices (missing ones only). Weekends: nothing.
create or replace function private.write_prices(p_day date)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if extract(isodow from p_day) > 5 then return 0; end if;
  insert into public.prices (etf_code, date, price)
  select e.code, p_day,
         greatest(0.01, round(coalesce(prev.price, m.p0) * (1 + private.daily_return(e.code, e.category, m.mu, m.sd, p_day))::numeric, 4))
    from public.etfs e
    join private.etf_model m on m.etf_code = e.code
    left join lateral (select p.price from public.prices p
                        where p.etf_code = e.code and p.date < p_day
                        order by p.date desc limit 1) prev on true
   where not exists (select 1 from public.prices p where p.etf_code = e.code and p.date = p_day)
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Catch up every trading day from the last stored price to today (Sydney).
create or replace function private.ensure_prices()
returns integer language plpgsql security definer set search_path = '' as $$
declare d date; last_day date; n integer := 0;
begin
  select max(date) into last_day from public.prices;
  if last_day is null then last_day := private.syd_today() - interval '3 years' - interval '1 day'; end if;
  d := last_day + 1;
  while d <= private.syd_today() loop
    n := n + private.write_prices(d);
    d := d + 1;
  end loop;
  return n;
end $$;

-- Current price = the latest trading day's price up to today.
create or replace function private.current_price(p_code text)
returns numeric language sql stable set search_path = '' as $$
  select price from public.prices where etf_code = p_code and date <= private.syd_today()
  order by date desc limit 1
$$;

create view public.latest_prices with (security_invoker = true) as
  select distinct on (p.etf_code) p.etf_code, p.date, p.price
    from public.prices p
   where p.date <= (public.app_now() at time zone 'Australia/Sydney')::date
   order by p.etf_code, p.date desc;

-- ---------------------------------------------------------------------------
-- Wallets, plans, orders, order lines, milestones
-- ---------------------------------------------------------------------------
create table public.wallets (
  teen_id     uuid primary key references public.teens (id) on delete cascade,
  family_id   uuid not null references public.families (id) on delete cascade,
  free_cash   numeric(12, 2) not null default 0 check (free_cash >= 0),
  steady_cash numeric(12, 2) not null default 0 check (steady_cash >= 0),
  updated_at  timestamptz not null default now()
);
create index wallets_family on public.wallets (family_id);

create table public.plans (
  id          uuid primary key default gen_random_uuid(),
  teen_id     uuid not null references public.teens (id) on delete cascade,
  family_id   uuid not null references public.families (id) on delete cascade,
  kind        text not null check (kind in ('milestone', 'steady')),
  etf_split   jsonb not null default '{}'::jsonb,   -- {"EX07": 50, "EX21": 50} (whole percents)
  amount      numeric(12, 2) not null check (amount > 0),  -- milestone: Z; steady: each deposit
  frequency   text check (frequency in ('weekly', 'fortnightly', 'monthly')),
  auto_amount numeric(12, 2) check (auto_amount >= 100),
  next_due    date,
  perk        text check (char_length(perk) <= 60),
  active      boolean not null default false,
  updated_at  timestamptz not null default now(),
  unique (teen_id, kind),
  check (kind = 'milestone' or (frequency is not null and auto_amount is not null))
);
create index plans_family on public.plans (family_id);

create table public.orders (
  id              uuid primary key default gen_random_uuid(),
  teen_id         uuid not null references public.teens (id) on delete cascade,
  family_id       uuid not null references public.families (id) on delete cascade,
  kind            text not null check (kind in ('now', 'steady', 'milestone')),
  amount          numeric(12, 2) not null check (amount > 0),
  status          text not null default 'waiting' check (status in ('waiting', 'filled', 'cancelled')),
  placed_at       timestamptz not null,
  filled_at       timestamptz,
  cancelled_at    timestamptz,
  placed_by       uuid,
  milestone_level integer,
  idempotency_key text not null unique check (char_length(idempotency_key) between 8 and 120)
);
create index orders_teen on public.orders (teen_id, placed_at desc);
create index orders_family on public.orders (family_id);
create index orders_waiting on public.orders (placed_at) where status = 'waiting';

create table public.order_lines (
  id        bigint generated always as identity primary key,
  order_id  uuid not null references public.orders (id) on delete cascade,
  teen_id   uuid not null references public.teens (id) on delete cascade,
  family_id uuid not null references public.families (id) on delete cascade,
  etf_code  text not null references public.etfs (code),
  amount    numeric(12, 2) not null check (amount > 0),
  units     numeric(18, 6),
  price     numeric(14, 4),
  unique (order_id, etf_code)
);
create index order_lines_teen on public.order_lines (teen_id, etf_code);
create index order_lines_family on public.order_lines (family_id);

create table public.milestones (
  id            uuid primary key default gen_random_uuid(),
  teen_id       uuid not null references public.teens (id) on delete cascade,
  family_id     uuid not null references public.families (id) on delete cascade,
  level         integer not null check (level >= 1),
  amount        numeric(12, 2) not null check (amount >= 100),
  credits_total integer not null,     -- v6 "total": mileBase + amount at this level
  perk          text,
  reached_at    timestamptz not null,
  approved_at   timestamptz,
  approved_by   uuid,
  order_id      uuid references public.orders (id) on delete set null,
  unique (teen_id, level)
);
create index milestones_family on public.milestones (family_id);
create unique index milestones_one_pending on public.milestones (teen_id) where approved_at is null;

-- Holdings = filled order lines × latest price.
create view public.holdings with (security_invoker = true) as
  select l.teen_id, l.family_id, l.etf_code,
         sum(l.units)::numeric(18, 6) as units,
         sum(l.amount)::numeric(12, 2) as invested,
         lp.price, lp.date as price_date,
         round(sum(l.units) * lp.price, 2) as value
    from public.order_lines l
    join public.orders o on o.id = l.order_id and o.status = 'filled'
    join public.latest_prices lp on lp.etf_code = l.etf_code
   group by l.teen_id, l.family_id, l.etf_code, lp.price, lp.date;

-- Idempotency for actions that don't create an order (adding practice money).
create table private.idempotency (
  key        text primary key,
  family_id  uuid not null references public.families (id) on delete cascade,
  result     jsonb not null,
  created_at timestamptz not null default now()
);

-- Milestone credits use the ledger: allow a 'milestone' source.
alter table public.credit_ledger drop constraint credit_ledger_source_type_check;
alter table public.credit_ledger add constraint credit_ledger_source_type_check
  check (source_type in ('task', 'shoutout', 'module', 'adjustment', 'milestone'));

-- family_id always comes from the teen.
create trigger wallets_family before insert on public.wallets
  for each row execute function private.set_family_from_teen();
create trigger plans_family before insert on public.plans
  for each row execute function private.set_family_from_teen();
create trigger orders_family before insert on public.orders
  for each row execute function private.set_family_from_teen();
create trigger order_lines_family before insert on public.order_lines
  for each row execute function private.set_family_from_teen();
create trigger milestones_family before insert on public.milestones
  for each row execute function private.set_family_from_teen();

-- ---------------------------------------------------------------------------
-- Every teen gets a wallet, a milestone plan ($100, no split yet) and v6's default steady plan (off).
-- ---------------------------------------------------------------------------
create or replace function private.setup_invest_for_teen(p_teen uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.wallets (teen_id) values (p_teen) on conflict do nothing;
  insert into public.plans (teen_id, kind, amount, perk) values (p_teen, 'milestone', 100, 'Movie night')
    on conflict do nothing;
  insert into public.plans (teen_id, kind, amount, frequency, auto_amount, etf_split, active)
    values (p_teen, 'steady', 25, 'fortnightly', 100, '{"EX07": 50, "EX21": 50}', false)
    on conflict do nothing;
end $$;

create or replace function private.after_teen_insert_invest()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.setup_invest_for_teen(new.id);
  return new;
end $$;
create trigger teens_invest_setup after insert on public.teens
  for each row execute function private.after_teen_insert_invest();

-- ---------------------------------------------------------------------------
-- Helpers for the money functions
-- ---------------------------------------------------------------------------
create or replace function private.money(p numeric)
returns text language sql immutable set search_path = '' as $$
  select '$' || case when p = trunc(p) then to_char(p, 'FM999,999,999,990') else to_char(p, 'FM999,999,999,990.00') end
$$;

-- Parent (aal2) acting on a teen in their own family. Returns the family id.
create or replace function private.require_my_teen(p_teen uuid)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v_family uuid := private.require_parent();
begin
  if not exists (select 1 from public.teens where id = p_teen and family_id = v_family) then
    raise exception 'That teen is not in your family.' using errcode = '42501';
  end if;
  return v_family;
end $$;

create or replace function private.audit(p_family uuid, p_action text, p_amount numeric, p_details jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_log (family_id, actor, action, amount, details)
  values (p_family, auth.uid(), p_action, p_amount, p_details)
$$;

-- Check a split: whole percents, known ETFs, totals 100.
create or replace function private.check_split(p_split jsonb)
returns void language plpgsql stable set search_path = '' as $$
declare k text; v jsonb; total numeric := 0;
begin
  if p_split is null or jsonb_typeof(p_split) <> 'object' or p_split = '{}'::jsonb then
    raise exception 'Choose at least one ETF for the plan.';
  end if;
  for k, v in select * from jsonb_each(p_split) loop
    if not exists (select 1 from public.etfs where code = k) then
      raise exception 'Unknown ETF: %', k;
    end if;
    if jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric <= 0 or (v #>> '{}')::numeric <> trunc((v #>> '{}')::numeric) then
      raise exception 'Each ETF share must be a whole percent above 0.';
    end if;
    total := total + (v #>> '{}')::numeric;
  end loop;
  if total <> 100 then
    raise exception '%', format('The plan adds up to %s%%. It must add up to 100%%.', total);
  end if;
end $$;

-- v6 splitParts: each ETF gets amount × share, rounded to cents; the last line takes the leftover
-- cent so the lines always add up to the amount exactly.
create or replace function private.split_lines(p_split jsonb, p_amount numeric)
returns table (etf_code text, amount numeric) language sql immutable set search_path = '' as $$
  with s as (
    select key as code, (value #>> '{}')::numeric as pct,
           round(p_amount * (value #>> '{}')::numeric / 100, 2) as part,
           row_number() over (order by key) as rn, count(*) over () as n
      from jsonb_each(p_split)
     where (value #>> '{}')::numeric > 0)
  select code,
         case when rn = n then p_amount - coalesce(sum(part) over (order by rn rows between unbounded preceding and 1 preceding), 0)
              else part end
    from s order by rn
$$;

-- The v6 minimum check for a split at an amount: '' or the problem in words.
create or replace function private.split_problem(p_split jsonb, p_amount numeric)
returns text language plpgsql stable set search_path = '' as $$
declare v_min numeric := private.setting('min_per_etf'); bad text;
begin
  select string_agg(etf_code || ' would be ' || private.money(amount), ', ' order by etf_code) into bad
    from private.split_lines(p_split, p_amount) where amount < v_min;
  if bad is null then return ''; end if;
  return format('Each ETF in an order must be at least %s. At %s, %s. Use fewer ETFs, or larger shares.',
                private.money(v_min), private.money(p_amount), bad);
end $$;

-- Fill a waiting order at the current price.
create or replace function private.fill_order(p_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.orders; l record; px numeric;
begin
  select * into o from public.orders where id = p_order for update;
  if o.status <> 'waiting' then return; end if;
  perform private.ensure_prices();
  for l in select id, etf_code, amount from public.order_lines where order_id = p_order for update loop
    px := private.current_price(l.etf_code);
    if px is null then raise exception 'No price for % yet.', l.etf_code; end if;
    update public.order_lines set price = px, units = round(l.amount / px, 6) where id = l.id;
  end loop;
  update public.orders set status = 'filled', filled_at = public.app_now() where id = p_order;
  insert into public.audit_log (family_id, actor, action, amount, details)
  values (o.family_id, null, 'order_filled', o.amount,
          jsonb_build_object('order_id', o.id, 'teen_id', o.teen_id, 'kind', o.kind,
            'lines', (select jsonb_agg(jsonb_build_object('etf_code', etf_code, 'amount', amount, 'units', units, 'price', price) order by etf_code)
                        from public.order_lines where order_id = p_order)));
end $$;

-- Create an order (money already taken from the wallet by the caller); fill now if the market is open.
create or replace function private.place_order(p_teen uuid, p_kind text, p_lines jsonb, p_key text, p_level integer default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_total numeric;
begin
  select sum((x->>'amount')::numeric) into v_total from jsonb_array_elements(p_lines) x;
  insert into public.orders (teen_id, kind, amount, placed_at, placed_by, milestone_level, idempotency_key)
  values (p_teen, p_kind, v_total, public.app_now(), auth.uid(), p_level, p_key)
  returning id into v_id;
  insert into public.order_lines (order_id, teen_id, etf_code, amount)
  select v_id, p_teen, x->>'etf_code', (x->>'amount')::numeric from jsonb_array_elements(p_lines) x;
  if public.market_is_open() then
    perform private.fill_order(v_id);
  end if;
  return v_id;
end $$;

create or replace function private.order_result(p_order uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'order_id', o.id, 'kind', o.kind, 'status', o.status, 'amount', o.amount,
    'placed_at', o.placed_at, 'filled_at', o.filled_at,
    'next_open', case when o.status = 'waiting' then public.next_market_open() end,
    'lines', (select jsonb_agg(jsonb_build_object('etf_code', l.etf_code, 'amount', l.amount, 'units', l.units, 'price', l.price) order by l.etf_code)
                from public.order_lines l where l.order_id = o.id))
  from public.orders o where o.id = p_order
$$;

-- ---------------------------------------------------------------------------
-- Money functions (parent only)
-- ---------------------------------------------------------------------------
create or replace function public.add_practice_money(p_teen uuid, p_amount numeric, p_idempotency_key text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := private.require_my_teen(p_teen);
  v_max numeric := private.setting('practice_wallet_max');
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
  if w.free_cash + v_amt > v_max then
    raise exception 'The practice wallet can hold up to %. You can add up to % more.',
      private.money(v_max), private.money(greatest(0, v_max - w.free_cash));
  end if;
  update public.wallets set free_cash = free_cash + v_amt, updated_at = now()
   where teen_id = p_teen returning * into w;
  perform private.audit(v_family, 'practice_money_added', v_amt, jsonb_build_object('teen_id', p_teen, 'free_cash', w.free_cash));
  v_result := jsonb_build_object('free_cash', w.free_cash, 'steady_cash', w.steady_cash, 'added', v_amt);
  if p_idempotency_key is not null then
    insert into private.idempotency (key, family_id, result) values ('add:' || p_idempotency_key, v_family, v_result);
  end if;
  return v_result;
end $$;

-- p_lines: [{"etf_code": "EX07", "amount": 60}, ...]
create or replace function public.invest_now(p_teen uuid, p_lines jsonb, p_idempotency_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := private.require_my_teen(p_teen);
  v_min numeric := private.setting('min_per_etf');
  v_key text := 'now:' || coalesce(p_idempotency_key, '');
  v_existing uuid;
  v_lines jsonb;
  v_total numeric;
  v_bad text;
  w public.wallets;
  v_order uuid;
  v_res jsonb;
begin
  if p_idempotency_key is null or char_length(p_idempotency_key) < 8 then
    raise exception 'Missing idempotency key.';
  end if;
  -- A double tap returns the first order.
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

  select * into w from public.wallets where teen_id = p_teen for update;
  if v_total > w.free_cash then
    raise exception 'The wallet has % free. Add % to the wallet first.', private.money(w.free_cash), private.money(v_total - w.free_cash)
      using hint = 'add_money';
  end if;
  update public.wallets set free_cash = free_cash - v_total, updated_at = now() where teen_id = p_teen;
  v_order := private.place_order(p_teen, 'now', v_lines, v_key);
  v_res := private.order_result(v_order);
  perform private.audit(v_family, 'invest_now', v_total,
    jsonb_build_object('teen_id', p_teen, 'order_id', v_order, 'status', v_res->>'status', 'lines', v_res->'lines'));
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
  -- v6: the money goes back to the wallet.
  update public.wallets set free_cash = free_cash + o.amount, updated_at = now()
   where teen_id = o.teen_id returning * into w;
  perform private.audit(v_family, 'order_cancelled', o.amount,
    jsonb_build_object('teen_id', o.teen_id, 'order_id', o.id, 'kind', o.kind));
  return jsonb_build_object('order_id', o.id, 'status', 'cancelled', 'free_cash', w.free_cash);
end $$;

-- First deposit: today if it's before 09:00 Sydney, otherwise tomorrow.
create or replace function public.save_steady_plan(
  p_teen uuid, p_amount numeric, p_frequency text, p_split jsonb, p_auto_amount numeric, p_active boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := private.require_my_teen(p_teen);
  v_amt numeric := round(p_amount, 2);
  v_auto numeric := round(p_auto_amount, 2);
  v_problem text;
  old public.plans;
  v_next date;
  p public.plans;
begin
  if v_amt is null or v_amt <= 0 then raise exception 'Enter an amount above $0.'; end if;
  if v_amt > private.setting('practice_wallet_max') then
    raise exception 'Each deposit can be up to %.', private.money(private.setting('practice_wallet_max'));
  end if;
  if p_frequency not in ('weekly', 'fortnightly', 'monthly') then raise exception 'Choose weekly, fortnightly or monthly.'; end if;
  if v_auto is null or v_auto < 100 then raise exception 'The auto-invest amount must be at least $100.'; end if;
  perform private.check_split(p_split);
  v_problem := private.split_problem(p_split, v_auto);
  if v_problem <> '' then raise exception '%', v_problem; end if;

  select * into old from public.plans where teen_id = p_teen and kind = 'steady' for update;
  if old.next_due is not null and old.active and coalesce(p_active, true) and old.frequency = p_frequency then
    v_next := old.next_due;
  else
    v_next := private.syd_today() + case when private.syd_now()::time < time '09:00' then 0 else 1 end;
  end if;
  update public.plans set amount = v_amt, frequency = p_frequency, etf_split = p_split, auto_amount = v_auto,
         active = coalesce(p_active, true), next_due = case when coalesce(p_active, true) then v_next end, updated_at = now()
   where teen_id = p_teen and kind = 'steady' returning * into p;
  perform private.audit(v_family, case when p.active then 'steady_plan_saved' else 'steady_plan_paused' end, v_amt,
    jsonb_build_object('teen_id', p_teen, 'frequency', p_frequency, 'split', p_split, 'auto_amount', v_auto, 'next_due', p.next_due));
  return to_jsonb(p);
end $$;

-- ---------------------------------------------------------------------------
-- Milestones (v6: Z, mileBase, mileTotal, mileNext, invest)
-- ---------------------------------------------------------------------------
-- Mark the next level reached when credits >= Z (and un-mark it if Z was raised above the credits).
create or replace function private.refresh_milestone(p_teen uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_z numeric; v_perk text; v_credits integer; v_base numeric; v_level integer;
  pend public.milestones;
begin
  select amount, perk into v_z, v_perk from public.plans where teen_id = p_teen and kind = 'milestone';
  if v_z is null then return; end if;
  select coalesce(sum(change), 0) into v_credits from public.credit_ledger where teen_id = p_teen;
  select coalesce(sum(amount), 0), count(*) + 1 into v_base, v_level
    from public.milestones where teen_id = p_teen and approved_at is not null;
  select * into pend from public.milestones where teen_id = p_teen and approved_at is null for update;
  if v_credits >= v_z then
    if pend.id is null then
      insert into public.milestones (teen_id, level, amount, credits_total, perk, reached_at)
      values (p_teen, v_level, v_z, (v_base + v_z)::integer, v_perk, public.app_now());
      insert into public.audit_log (family_id, actor, action, amount, details)
      select family_id, auth.uid(), 'milestone_reached', v_z,
             jsonb_build_object('teen_id', p_teen, 'level', v_level, 'credits_total', (v_base + v_z)::integer)
        from public.teens where id = p_teen;
    elsif pend.amount <> v_z or pend.perk is distinct from v_perk then
      update public.milestones set amount = v_z, credits_total = (v_base + v_z)::integer, perk = v_perk where id = pend.id;
    end if;
  elsif pend.id is not null then
    delete from public.milestones where id = pend.id;
  end if;
end $$;

create or replace function private.after_ledger_insert_milestone()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.refresh_milestone(new.teen_id);
  return new;
end $$;
create trigger credit_ledger_milestone after insert on public.credit_ledger
  for each row execute function private.after_ledger_insert_milestone();

create or replace function public.save_milestone_plan(p_teen uuid, p_amount numeric, p_split jsonb, p_perk text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := private.require_my_teen(p_teen);
  v_problem text;
  p public.plans;
begin
  if p_amount is null or p_amount < 100 then raise exception 'The milestone amount must be at least $100.'; end if;
  if p_amount <> trunc(p_amount) then raise exception 'Use a whole-dollar amount (1 credit stands for $1).'; end if;
  if p_amount > 100000000 then raise exception 'That amount is too large.'; end if;
  perform private.check_split(p_split);
  v_problem := private.split_problem(p_split, p_amount);
  if v_problem <> '' then raise exception '%', v_problem; end if;
  update public.plans set amount = p_amount, etf_split = p_split, perk = nullif(trim(coalesce(p_perk, '')), ''),
         active = true, updated_at = now()
   where teen_id = p_teen and kind = 'milestone' returning * into p;
  perform private.refresh_milestone(p_teen);
  perform private.audit(v_family, 'milestone_plan_saved', p_amount,
    jsonb_build_object('teen_id', p_teen, 'split', p_split, 'perk', p.perk));
  return to_jsonb(p);
end $$;

-- v6 invest(): take Z credits, move Z dollars from the wallet into a milestone order (can't be
-- cancelled), record the milestone, unlock the next learning topic. p_level guards double taps.
create or replace function public.approve_milestone(p_teen uuid, p_level integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := private.require_my_teen(p_teen);
  plan public.plans;
  m public.milestones;
  w public.wallets;
  v_problem text;
  v_lines jsonb;
  v_order uuid;
  v_unlocked integer;
begin
  select * into plan from public.plans where teen_id = p_teen and kind = 'milestone' for update;
  if p_level is not null then
    select * into m from public.milestones where teen_id = p_teen and level = p_level and approved_at is not null;
    if found then
      return jsonb_build_object('milestone_id', m.id, 'level', m.level, 'repeat', true) || jsonb_build_object('order', private.order_result(m.order_id));
    end if;
  end if;
  select * into m from public.milestones where teen_id = p_teen and approved_at is null for update;
  if not found then raise exception 'No milestone is waiting for approval.'; end if;
  if p_level is not null and m.level <> p_level then raise exception 'This milestone has changed. Refresh and try again.'; end if;

  if plan.etf_split = '{}'::jsonb then raise exception 'Set up the milestone plan first.'; end if;
  v_problem := private.split_problem(plan.etf_split, m.amount);
  if v_problem <> '' then raise exception '%', v_problem; end if;

  select * into w from public.wallets where teen_id = p_teen for update;
  if w.free_cash < m.amount then
    raise exception 'The wallet has % free. Add % to the wallet first.', private.money(w.free_cash), private.money(m.amount - w.free_cash)
      using hint = 'add_money';
  end if;

  update public.wallets set free_cash = free_cash - m.amount, updated_at = now() where teen_id = p_teen;
  select jsonb_agg(jsonb_build_object('etf_code', etf_code, 'amount', amount)) into v_lines
    from private.split_lines(plan.etf_split, m.amount);
  v_order := private.place_order(p_teen, 'milestone', v_lines, 'milestone:' || p_teen || ':' || m.level, m.level);
  update public.milestones set approved_at = public.app_now(), approved_by = auth.uid(), order_id = v_order where id = m.id;
  -- v6 resets the perk once it's been earned.
  update public.plans set perk = null, updated_at = now() where id = plan.id;
  -- Credits: v6 subtracts Z from the balance (this may mark the next level reached straight away).
  insert into public.credit_ledger (teen_id, change, reason, source_type, source_id)
  values (p_teen, -m.amount::integer, 'Level ' || m.level || ' milestone invested', 'milestone', m.id);
  v_unlocked := public.unlock_next_topic(p_teen);
  perform private.audit(v_family, 'milestone_approved', m.amount,
    jsonb_build_object('teen_id', p_teen, 'level', m.level, 'order_id', v_order, 'perk', m.perk,
                       'split', plan.etf_split, 'unlocked_level', v_unlocked));
  return jsonb_build_object('milestone_id', m.id, 'level', m.level, 'unlocked_level', v_unlocked,
                            'order', private.order_result(v_order));
end $$;

-- ---------------------------------------------------------------------------
-- Scheduled work (pg_cron, every minute): prices, steady plan at 09:00, fill at the open
-- ---------------------------------------------------------------------------
create or replace function private.steady_tick()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  p public.plans;
  w public.wallets;
  v_today date := private.syd_today();
  v_lines jsonb;
  v_amt numeric;
  v_order uuid;
  n integer := 0;
  k integer;
begin
  if private.syd_now()::time < time '09:00' then return 0; end if;
  for p in select * from public.plans
            where kind = 'steady' and active and next_due <= v_today
            for update skip locked loop
    select * into w from public.wallets where teen_id = p.teen_id for update;
    k := 0;
    -- Deposit for each due day (catches up if the job was down), at most 8 at once.
    while p.next_due <= v_today and k < 8 loop
      update public.wallets set steady_cash = steady_cash + p.amount, updated_at = now()
       where teen_id = p.teen_id returning * into w;
      insert into public.audit_log (family_id, actor, action, amount, details)
      values (p.family_id, null, 'steady_deposit', p.amount,
              jsonb_build_object('teen_id', p.teen_id, 'due', p.next_due, 'steady_cash', w.steady_cash));
      p.next_due := p.next_due + case p.frequency when 'weekly' then interval '7 days'
                                                  when 'fortnightly' then interval '14 days'
                                                  else interval '1 month' end;
      k := k + 1;
    end loop;
    update public.plans set next_due = p.next_due where id = p.id;
    n := n + 1;
    -- v6 steadyCheck: once steady cash reaches the auto amount, invest all of it using the split.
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

create or replace function private.fill_waiting_orders()
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; n integer := 0;
begin
  if not public.market_is_open() then return 0; end if;
  for r in select id from public.orders where status = 'waiting' order by placed_at for update skip locked loop
    perform private.fill_order(r.id);
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function private.market_tick()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a integer; b integer; c integer;
begin
  a := private.ensure_prices();      -- today's prices exist before the open
  b := private.steady_tick();        -- 09:00 Sydney deposits and auto-invest
  c := private.fill_waiting_orders(); -- at or after 10:00 on a weekday
  return jsonb_build_object('prices', a, 'steady_plans', b, 'filled', c);
end $$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.app_settings enable row level security;
alter table public.etf_categories enable row level security;
alter table public.etfs enable row level security;
alter table public.prices enable row level security;
alter table public.wallets enable row level security;
alter table public.plans enable row level security;
alter table public.orders enable row level security;
alter table public.order_lines enable row level security;
alter table public.milestones enable row level security;
alter table private.etf_model enable row level security;
alter table private.idempotency enable row level security;

-- Reference data: every signed-in user reads.
create policy app_settings_read on public.app_settings for select to authenticated using (true);
create policy etf_categories_read on public.etf_categories for select to authenticated using (true);
create policy etfs_read on public.etfs for select to authenticated using (true);
create policy prices_read on public.prices for select to authenticated using (true);

-- Does this teen's parent show real dollar values?
create or replace function private.teen_shows_values()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select show_real_values from public.teens where id = auth.uid()), false)
$$;

-- Parents: their own family. Teens: milestones and the milestone plan always (credits, no dollars
-- needed); wallet, orders and order lines only when "show real values" is on.
create policy wallets_select_parent on public.wallets for select to authenticated
  using ((select private.is_parent()) and family_id = (select private.jwt_family_id()));
create policy wallets_select_teen on public.wallets for select to authenticated
  using ((select private.is_teen()) and teen_id = (select auth.uid()) and (select private.teen_shows_values()));

create policy plans_select_parent on public.plans for select to authenticated
  using ((select private.is_parent()) and family_id = (select private.jwt_family_id()));
create policy plans_select_teen on public.plans for select to authenticated
  using ((select private.is_teen()) and teen_id = (select auth.uid())
         and (kind = 'milestone' or (select private.teen_shows_values())));

create policy orders_select_parent on public.orders for select to authenticated
  using ((select private.is_parent()) and family_id = (select private.jwt_family_id()));
create policy orders_select_teen on public.orders for select to authenticated
  using ((select private.is_teen()) and teen_id = (select auth.uid()) and (select private.teen_shows_values()));

create policy order_lines_select_parent on public.order_lines for select to authenticated
  using ((select private.is_parent()) and family_id = (select private.jwt_family_id()));
create policy order_lines_select_teen on public.order_lines for select to authenticated
  using ((select private.is_teen()) and teen_id = (select auth.uid()) and (select private.teen_shows_values()));

create policy milestones_select_parent on public.milestones for select to authenticated
  using ((select private.is_parent()) and family_id = (select private.jwt_family_id()));
create policy milestones_select_teen on public.milestones for select to authenticated
  using ((select private.is_teen()) and teen_id = (select auth.uid()));

-- Grants: read only. Every write goes through the functions above.
revoke all on public.app_settings, public.etf_categories, public.etfs, public.prices, public.wallets,
  public.plans, public.orders, public.order_lines, public.milestones, public.holdings, public.latest_prices
  from anon, authenticated;
grant select on public.app_settings, public.etf_categories, public.etfs, public.prices, public.wallets,
  public.plans, public.orders, public.order_lines, public.milestones, public.holdings, public.latest_prices
  to authenticated;
grant all on public.app_settings, public.etf_categories, public.etfs, public.prices, public.wallets,
  public.plans, public.orders, public.order_lines, public.milestones, public.holdings, public.latest_prices
  to service_role;

revoke all on function
  public.app_now(), public.market_is_open(timestamptz), public.next_market_open(timestamptz), public.market_status(),
  public.add_practice_money(uuid, numeric, text), public.invest_now(uuid, jsonb, text), public.cancel_order(uuid),
  public.save_steady_plan(uuid, numeric, text, jsonb, numeric, boolean), public.save_milestone_plan(uuid, numeric, jsonb, text),
  public.approve_milestone(uuid, integer)
  from public, anon;
grant execute on function
  public.app_now(), public.market_is_open(timestamptz), public.next_market_open(timestamptz), public.market_status(),
  public.add_practice_money(uuid, numeric, text), public.invest_now(uuid, jsonb, text), public.cancel_order(uuid),
  public.save_steady_plan(uuid, numeric, text, jsonb, numeric, boolean), public.save_milestone_plan(uuid, numeric, jsonb, text),
  public.approve_milestone(uuid, integer)
  to authenticated, service_role;

revoke all on function
  private.setting(text), private.syd_now(), private.syd_today(), private.imul(bigint, bigint), private.v6_hash(text),
  private.v6_gauss(bigint), private.daily_return(text, text, float8, float8, date), private.write_prices(date),
  private.ensure_prices(), private.current_price(text), private.setup_invest_for_teen(uuid), private.after_teen_insert_invest(),
  private.money(numeric), private.require_my_teen(uuid), private.audit(uuid, text, numeric, jsonb), private.check_split(jsonb),
  private.split_lines(jsonb, numeric), private.split_problem(jsonb, numeric), private.fill_order(uuid),
  private.place_order(uuid, text, jsonb, text, integer), private.order_result(uuid), private.refresh_milestone(uuid),
  private.after_ledger_insert_milestone(), private.steady_tick(), private.fill_waiting_orders(), private.market_tick(),
  private.teen_shows_values()
  from public, anon, authenticated;
-- RLS policies call this one as the signed-in user.
grant execute on function private.teen_shows_values() to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime: both phones see wallet, orders, plans and milestones change live.
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table public.wallets, public.plans, public.orders, public.order_lines, public.milestones;

-- ---------------------------------------------------------------------------
-- Schedule: every minute (the function itself checks Sydney weekday / 09:00 / 10:00–16:00).
-- ---------------------------------------------------------------------------
select cron.schedule('market-tick', '* * * * *', 'select private.market_tick()');
