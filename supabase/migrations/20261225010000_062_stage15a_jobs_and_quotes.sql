-- Stage 15a: scheduled jobs that can't stop each other, prepared fund quotes, and small fixes.
-- Items: Q3, O8, M8, M10, M11, M12, G1, T6. Only adds or replaces; 0.10.0 keeps working on it.

-- ---------------------------------------------------------------------------
-- Settings that are words, not numbers (app_settings holds numbers only)
-- ---------------------------------------------------------------------------
create table private.app_config (
  key        text primary key,
  value      text not null default '',
  note       text not null,
  updated_at timestamptz not null default now()
);
alter table private.app_config enable row level security;
insert into private.app_config (key, value, note) values
  ('functions_url', '', 'Address of the server functions, e.g. https://<project>.supabase.co/functions/v1. Empty: nothing is sent.');

create or replace function private.config(p_key text)
returns text language sql stable security definer set search_path = '' as $$
  select nullif(btrim(value), '') from private.app_config where key = p_key
$$;
revoke execute on function private.config(text) from public, anon, authenticated;

-- The address used to be written into this function. Now it does nothing until it is set.
create or replace function private.push_kick()
returns void language plpgsql security definer set search_path = '' as $$
declare v_url text := private.config('functions_url');
begin
  if v_url is null then return; end if;
  if exists (select 1 from public.push_outbox where sent_at is null and attempts < 5) then
    perform net.http_post(url := v_url || '/push-dispatch', body := '{}'::jsonb,
                          headers := '{"Content-Type": "application/json"}'::jsonb, timeout_milliseconds := 20000);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Job health: one row per job, and one per item that keeps failing
-- ---------------------------------------------------------------------------
create table private.job_health (
  job              text primary key,
  last_started_at  timestamptz,
  last_ok_at       timestamptz,
  last_failed_at   timestamptz,
  last_error       text,
  failures_in_row  integer not null default 0,
  late_after       interval not null default interval '10 minutes'
);
alter table private.job_health enable row level security;

create table private.job_failures (
  job         text not null,
  item        text not null,
  attempts    integer not null default 1,
  error       text,
  first_at    timestamptz not null default now(),
  last_at     timestamptz not null default now(),
  next_try_at timestamptz not null,
  primary key (job, item)
);
alter table private.job_failures enable row level security;

create or replace function private.job_done(p_job text, p_error text default null)
returns void language sql security definer set search_path = '' as $$
  insert into private.job_health as h (job, last_started_at, last_ok_at, last_failed_at, last_error, failures_in_row)
  values (p_job, now(), case when p_error is null then clock_timestamp() end, case when p_error is not null then clock_timestamp() end,
          left(p_error, 200), case when p_error is null then 0 else 1 end)
  on conflict (job) do update
    set last_started_at = excluded.last_started_at,
        last_ok_at      = coalesce(excluded.last_ok_at, h.last_ok_at),
        last_failed_at  = coalesce(excluded.last_failed_at, h.last_failed_at),
        last_error      = coalesce(excluded.last_error, h.last_error),
        failures_in_row = case when p_error is null then 0 else h.failures_in_row + 1 end
$$;

-- An item that fails is tried again after 1, 2, 4 ... minutes (at most an hour), so it never
-- holds up the others. Only the error kind is kept, never a person's details.
create or replace function private.job_item_failed(p_job text, p_item text, p_error text)
returns void language sql security definer set search_path = '' as $$
  insert into private.job_failures as f (job, item, error, next_try_at)
  values (p_job, p_item, left(p_error, 200), now() + interval '1 minute')
  on conflict (job, item) do update
    set attempts = f.attempts + 1, error = excluded.error, last_at = now(),
        next_try_at = now() + least(interval '1 hour', interval '1 minute' * power(2, least(f.attempts, 6)))
$$;
create or replace function private.job_item_ok(p_job text, p_item text)
returns void language sql security definer set search_path = '' as $$
  delete from private.job_failures where job = p_job and item = p_item
$$;
create or replace function private.job_item_resting(p_job text, p_item text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.job_failures where job = p_job and item = p_item and next_try_at > now())
$$;
revoke execute on function private.job_done(text, text), private.job_item_failed(text, text, text),
  private.job_item_ok(text, text), private.job_item_resting(text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Steady plan dates (M10) and any backlog (M11)
-- ---------------------------------------------------------------------------
alter table public.plans add column if not exists due_day smallint check (due_day between 1 and 31);
comment on column public.plans.due_day is 'Monthly plans: the day of the month chosen. Short months use their last day.';

create or replace function private.next_due(p_from date, p_frequency text, p_day integer default null)
returns date language sql immutable set search_path = '' as $$
  select case p_frequency
    when 'weekly' then p_from + 7
    when 'fortnightly' then p_from + 14
    else (select least(m + coalesce(p_day, extract(day from p_from)::integer) - 1, (m + interval '1 month')::date - 1)
            from (select (date_trunc('month', p_from) + interval '1 month')::date as m) x)
  end
$$;
revoke execute on function private.next_due(date, text, integer) from public, anon, authenticated;

create or replace function private.plan_due_day()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.kind <> 'steady' or new.frequency is distinct from 'monthly' or new.next_due is null then
    new.due_day := null;
  elsif new.due_day is null or tg_op = 'INSERT' or old.frequency is distinct from 'monthly' or old.next_due is null then
    new.due_day := extract(day from new.next_due);
  end if;
  return new;
end $$;
revoke execute on function private.plan_due_day() from public, anon, authenticated;
create trigger plans_due_day before insert or update of frequency, next_due on public.plans
  for each row execute function private.plan_due_day();
update public.plans set due_day = extract(day from next_due)
 where kind = 'steady' and frequency = 'monthly' and next_due is not null and due_day is null;

-- One plan's due deposits, then one order if there is enough. Each due date counts exactly once:
-- the deposit row is written first, and the money is only added if that row is new.
create or replace function private.steady_plan_run(p_plan uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  p public.plans; w public.wallets;
  v_today date := private.syd_today();
  v_ref text; v_hold boolean; v_last date; v_new uuid; v_lines jsonb; v_amt numeric; v_order uuid;
begin
  select * into p from public.plans
   where id = p_plan and kind = 'steady' and active and next_due <= v_today for update skip locked;
  if not found then return false; end if;
  select * into w from public.wallets where teen_id = p.teen_id for update;
  v_hold := coalesce(private.setting('deposits_only'), 0) = 1
            and (not private.family_verified(p.family_id) or not private.teen_account_open(p.teen_id));
  v_ref := 'TI' || private.family_code(p.family_id) || upper(left(md5(p.teen_id::text), 3));
  while p.next_due <= v_today loop
    v_last := p.next_due;
    insert into public.deposits (family_id, teen_id, method, source, amount, status, reference, provider_ref, pending_at, cleared_at, idempotency_key)
    values (p.family_id, p.teen_id, 'payto', 'steady_plan', p.amount, case when v_hold then 'pending' else 'cleared' end, v_ref,
            'STUB-' || upper(left(md5(gen_random_uuid()::text), 10)), now(), case when not v_hold then now() end,
            'steady:' || p.id || ':' || p.next_due)
    on conflict (family_id, idempotency_key) do nothing
    returning id into v_new;
    if v_new is not null and not v_hold then
      update public.wallets set steady_cash = steady_cash + p.amount, updated_at = now()
       where teen_id = p.teen_id returning * into w;
      insert into public.audit_log (family_id, actor, action, amount, details)
      values (p.family_id, null, 'steady_deposit', p.amount,
              jsonb_build_object('teen_id', p.teen_id, 'due', p.next_due, 'steady_cash', w.steady_cash));
    end if;
    p.next_due := private.next_due(p.next_due, p.frequency, p.due_day);
  end loop;
  update public.plans set next_due = p.next_due where id = p.id;
  if w.steady_cash >= p.auto_amount and private.split_problem(p.etf_split, w.steady_cash) = '' then
    v_amt := w.steady_cash;
    update public.wallets set steady_cash = 0, updated_at = now() where teen_id = p.teen_id;
    select jsonb_agg(jsonb_build_object('etf_code', etf_code, 'amount', amount)) into v_lines
      from private.split_lines(p.etf_split, v_amt);
    v_order := private.place_order(p.teen_id, 'steady', v_lines, 'steady:' || p.id || ':' || v_last);
    insert into public.audit_log (family_id, actor, action, amount, details)
    values (p.family_id, null, 'steady_auto_invest', v_amt,
            jsonb_build_object('teen_id', p.teen_id, 'order_id', v_order, 'split', p.etf_split));
  end if;
  return true;
end $$;
revoke execute on function private.steady_plan_run(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- One family's problem never stops another's (M12)
-- ---------------------------------------------------------------------------
create or replace function private.steady_tick()
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; n integer := 0; v_err text;
begin
  if private.syd_now()::time < time '09:00' then return 0; end if;
  for r in select id from public.plans p
            where kind = 'steady' and active and next_due <= private.syd_today()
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

create or replace function private.fill_waiting_orders()
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; n integer := 0; v_err text;
begin
  if not public.market_is_open() then return 0; end if;
  for r in select id from public.orders o where status = 'waiting' and not private.job_item_resting('fill', o.id::text)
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

-- ---------------------------------------------------------------------------
-- Fund quotes are prepared once when a day's prices arrive (Q3)
-- ---------------------------------------------------------------------------
create table public.fund_quotes (
  etf_code text primary key references public.etfs (code),
  date     date not null,
  price    numeric(14,4) not null,
  m1_date  date,
  m1_price numeric(14,4),
  m1_pct   numeric,
  y1_pct   numeric,
  spark    numeric[],
  spark_y1 numeric[],
  first_date date,
  updated_at timestamptz not null default now()
);
comment on table public.fund_quotes is 'One prepared row per fund, rebuilt when new prices arrive. The same for everybody.';
alter table public.fund_quotes enable row level security;
create policy fund_quotes_read on public.fund_quotes for select to authenticated using (true);
grant select on public.fund_quotes to authenticated;
grant all on public.fund_quotes to service_role;

create or replace function private.refresh_quotes()
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  insert into public.fund_quotes (etf_code, date, price, m1_date, m1_price, m1_pct, y1_pct, spark, spark_y1, first_date, updated_at)
  select q.etf_code, q.date, q.price, q.m1_date, q.m1_price, q.m1_pct, q.y1_pct, q.spark,
         -- about one point a week over the last year, ending on the latest price
         (select array_agg(s.price order by s.date) from (
            select p.date, p.price, row_number() over (order by p.date desc) as rn from public.prices p
             where p.etf_code = q.etf_code and p.date <= q.date and p.date >= (q.date - interval '12 months')::date) s
           where (s.rn - 1) % 5 = 0),
         (select min(p.date) from public.prices p where p.etf_code = q.etf_code), now()
    from public.etf_quotes() q
  on conflict (etf_code) do update
    set date = excluded.date, price = excluded.price, m1_date = excluded.m1_date, m1_price = excluded.m1_price, m1_pct = excluded.m1_pct,
        y1_pct = excluded.y1_pct, spark = excluded.spark, spark_y1 = excluded.spark_y1, first_date = excluded.first_date, updated_at = now();
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function private.refresh_quotes() from public, anon, authenticated;

create or replace function private.ensure_prices()
returns integer language plpgsql security definer set search_path = '' as $$
declare d date; last_day date; v_today date := private.syd_today(); n integer := 0;
begin
  select max(date) into last_day from public.prices;
  if last_day >= v_today then return 0; end if;
  if last_day is null then last_day := v_today - interval '3 years' - interval '1 day'; end if;
  d := last_day + 1;
  while d <= v_today loop
    n := n + private.write_prices(d);
    d := d + 1;
  end loop;
  if n > 0 then perform private.refresh_quotes(); end if;
  return n;
end $$;
select private.refresh_quotes();

-- The quotes for today, from the prepared rows. A test that moves the clock gets them worked out.
create or replace function private.quotes_json()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(case when nullif(current_setting('app.now', true), '') is null
    then (select jsonb_agg(to_jsonb(q) - 'updated_at' order by q.etf_code) from public.fund_quotes q)
    else (select jsonb_agg(to_jsonb(q)) from public.etf_quotes() q) end, '[]'::jsonb)
$$;
revoke execute on function private.quotes_json() from public, anon;
grant execute on function private.quotes_json() to authenticated;
grant execute on function private.quotes_json() to authenticated;

-- Market clock and prices: the same for everybody, asked for once per app start and once a day.
create or replace function public.market_snapshot()
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('market', public.market_status(), 'quotes', private.quotes_json())
$$;
revoke execute on function public.market_snapshot() from public, anon;
grant execute on function public.market_snapshot() to authenticated;

-- One family's own investing data (small). Orders: every waiting one and the newest 200.
create or replace function public.family_investments()
returns jsonb language sql stable set search_path = '' as $$
  with ord as (
    (select * from public.orders order by placed_at desc limit 200)
    union
    (select * from public.orders where status = 'waiting')),
  ln as (
    select l.order_id, jsonb_agg(jsonb_build_object('order_id', l.order_id, 'etf_code', l.etf_code, 'amount', l.amount,
                                                    'units', l.units, 'price', l.price) order by l.etf_code) as lines
      from public.order_lines l where l.order_id in (select id from ord) group by l.order_id)
  select jsonb_build_object(
    'wallets', coalesce((select jsonb_agg(jsonb_build_object('teen_id', w.teen_id, 'free_cash', w.free_cash, 'steady_cash', w.steady_cash))
                         from public.wallets w), '[]'),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('teen_id', p.teen_id, 'kind', p.kind, 'etf_split', p.etf_split, 'amount', p.amount,
                         'frequency', p.frequency, 'auto_amount', p.auto_amount, 'next_due', p.next_due, 'due_day', p.due_day, 'perk', p.perk, 'active', p.active))
                         from public.plans p), '[]'),
    'orders', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'teen_id', o.teen_id, 'kind', o.kind, 'amount', o.amount,
                         'status', o.status, 'placed_at', o.placed_at, 'filled_at', o.filled_at, 'cancelled_at', o.cancelled_at,
                         'milestone_level', o.milestone_level, 'lines', coalesce(ln.lines, '[]')) order by o.placed_at desc)
                         from ord o left join ln on ln.order_id = o.id), '[]'),
    'milestones', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'teen_id', m.teen_id, 'level', m.level, 'amount', m.amount,
                         'credits_total', m.credits_total, 'perk', m.perk, 'reached_at', m.reached_at, 'approved_at', m.approved_at,
                         'order_id', m.order_id) order by m.level) from public.milestones m), '[]'),
    'holdings', coalesce((select jsonb_agg(jsonb_build_object('teen_id', h.teen_id, 'etf_code', h.etf_code, 'units', h.units,
                         'invested', h.invested, 'price', h.price, 'value', h.value)) from public.holdings h), '[]'))
$$;
revoke execute on function public.family_investments() from public, anon;
grant execute on function public.family_investments() to authenticated;

-- The 0.10.0 app still asks for everything at once: same answer, now from the prepared rows.
create or replace function public.invest_snapshot()
returns jsonb language sql stable set search_path = '' as $$
  select public.market_snapshot() || public.family_investments()
$$;

-- The four foreign keys without an index
create index if not exists quiz_runs_module on private.quiz_runs (module_id);
create index if not exists garden_layout_family on public.garden_layout (family_id);
create index if not exists garden_notes_family on public.garden_notes (family_id);
create index if not exists garden_notes_author on public.garden_notes (author);

-- ---------------------------------------------------------------------------
-- One job a minute instead of three (O8). Each step commits by itself.
-- ---------------------------------------------------------------------------
create or replace procedure private.minute_tick()
language plpgsql as $$
declare n integer; k integer; v_err text;
begin
  begin
    n := private.ensure_prices(); perform private.job_done('prices');
  exception when others then
    get stacked diagnostics v_err = message_text; perform private.job_done('prices', sqlstate || ' ' || v_err);
  end;
  commit;
  k := 0;
  loop
    begin
      n := private.steady_tick(); perform private.job_done('steady');
    exception when others then
      n := 0; get stacked diagnostics v_err = message_text; perform private.job_done('steady', sqlstate || ' ' || v_err);
    end;
    commit; k := k + 1;
    exit when n < 200 or k >= 10;
  end loop;
  k := 0;
  loop
    begin
      n := private.fill_waiting_orders(); perform private.job_done('orders');
    exception when others then
      n := 0; get stacked diagnostics v_err = message_text; perform private.job_done('orders', sqlstate || ' ' || v_err);
    end;
    commit; k := k + 1;
    exit when n < 200 or k >= 10;
  end loop;
  begin
    n := private.payments_tick(); perform private.job_done('payments');
  exception when others then
    get stacked diagnostics v_err = message_text; perform private.job_done('payments', sqlstate || ' ' || v_err);
  end;
  commit;
  begin
    perform private.push_kick(); perform private.job_done('push');
  exception when others then
    get stacked diagnostics v_err = message_text; perform private.job_done('push', sqlstate || ' ' || v_err);
  end;
  commit;
end $$;
revoke execute on procedure private.minute_tick() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname in ('market-tick', 'payments-tick', 'push-kick');
select cron.schedule('minute-tick', '* * * * *', 'call private.minute_tick()');
-- The others start at different minutes, away from the top of the hour.
select cron.schedule('reopen-weekly-tasks', '3-59/10 * * * *', 'select private.reopen_weekly_tasks()');
select cron.schedule('purge-join-records', '26 * * * *', 'select private.purge_join_records()');

-- What needs attention: late, failing, or items stuck for more than three tries.
create or replace function private.job_problems()
returns table (job text, problem text, since timestamptz) language sql stable security definer set search_path = '' as $$
  select h.job, 'late', h.last_ok_at from private.job_health h where h.last_ok_at < now() - h.late_after
  union all
  select h.job, 'failing: ' || h.failures_in_row || ' times in a row', h.last_failed_at from private.job_health h where h.failures_in_row >= 3
  union all
  select f.job, 'stuck: ' || count(*) || ' item(s)', min(f.first_at) from private.job_failures f where f.attempts >= 4 group by f.job
$$;
revoke execute on function private.job_problems() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Garden weather is set once a month (G1)
-- ---------------------------------------------------------------------------
-- This month shows the weather of the last finished month, so it stays put all month. A finished
-- month keeps its own. Off until the go-live step sets garden_2027: the version live before then
-- says "so far" about this month and has the old name for the badge below.
insert into public.app_settings (key, value, note) values ('garden_2027', 0, 'Weather set once a month, and the Held for 3 months badge: 1 = on') on conflict (key) do nothing;
create or replace function private.weather_month(p_month date)
returns date language sql stable security definer set search_path = '' as $$
  select case when private.setting('garden_2027') = 1 and date_trunc('month', p_month) >= date_trunc('month', private.syd_today()::timestamp)
              then (date_trunc('month', private.syd_today()::timestamp) - interval '1 month')::date
              else date_trunc('month', p_month)::date end
$$;
revoke execute on function private.weather_month(date) from public, anon, authenticated;

create or replace function private.wx_scene(p_teen uuid, p_month date)
returns text language plpgsql stable security definer set search_path = '' as $$
declare m date := private.weather_month(p_month); r numeric; prev numeric;
begin
  r := private.month_return(p_teen, m);
  if r is null then return 'sun'; end if;
  if r < -0.02 then return 'rain'; end if;
  if r < 0 then return 'cloud'; end if;
  prev := private.month_return(p_teen, (m - interval '1 month')::date);
  if prev is not null and prev < 0 then return 'rainbow'; end if;
  return private.wx(r);
end $$;

-- ---------------------------------------------------------------------------
-- "Held for 3 months" instead of a badge that needed a price fall (T6)
-- ---------------------------------------------------------------------------
create table private.kept_badges (
  teen_id   uuid not null references public.teens (id) on delete cascade,
  badge     text not null,
  earned_on date not null,
  primary key (teen_id, badge)
);
comment on table private.kept_badges is 'Badges a teen keeps whatever happens to the rule that gave them.';
alter table private.kept_badges enable row level security;
-- Everyone who has the old badge keeps it.
insert into private.kept_badges (teen_id, badge, earned_on)
select t.id, 'dip', (private.teen_badges(t.id, private.syd_today()) ->> 'dip')::date
  from public.teens t where private.teen_badges(t.id, private.syd_today()) ? 'dip';

create or replace function private.teen_badges(p_teen uuid, p_at date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare first_fill date; v_kept date; v_held date; cert date;
begin
  select min(d) into first_fill from private.filled_lines(p_teen);
  select earned_on into v_kept from private.kept_badges where teen_id = p_teen and badge = 'dip';
  v_held := least(v_kept, case when private.setting('garden_2027') = 1 then (first_fill + interval '3 months')::date end);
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
    'six',  case when first_fill + interval '6 months' <= p_at then (first_fill + interval '6 months')::date end,
    'cert', case when cert <= p_at then cert end));
end $$;

CREATE OR REPLACE FUNCTION public.month_weather(p_teen uuid, p_month date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_month date := private.weather_month(coalesce(p_month, private.syd_today()));
  v_end date := least((v_month + interval '1 month - 1 day')::date, private.syd_today());
  v_values boolean;
  r numeric;
  w text;
  cats jsonb;
begin
  if not private.can_read_teen(p_teen, false) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  v_values := private.can_read_teen(p_teen, true);
  r := private.month_return(p_teen, v_month);
  w := private.wx(r);
  -- v6 insights: per category held by the end of the month, the average move of its held funds.
  with held as (select distinct etf_code, category from private.filled_lines(p_teen) where d <= v_end),
       mv as (
         select h.category, h.etf_code,
                (select p.price from public.prices p where p.etf_code = h.etf_code and p.date <= v_end order by p.date desc limit 1)
              / nullif((select p.price from public.prices p where p.etf_code = h.etf_code and p.date < v_month order by p.date desc limit 1), 0) - 1 as chg
           from held h),
       c as (select category, avg(chg) chg from mv group by category)
  select jsonb_agg(jsonb_build_object('category', c.category, 'title', ec.title, 'weather', private.wx(c.chg),
                                      'note', private.calm_note(c.category, v_month))
                   || case when v_values then jsonb_build_object('pct', round(coalesce(c.chg, 0) * 100, 1)) else '{}'::jsonb end
                   order by ec.sort_order)
    into cats
    from c join public.etf_categories ec on ec.code = c.category;
  return jsonb_build_object('month', to_char(v_month, 'YYYY-MM'), 'weather', w, 'line', private.wx_line(w), 'scene', private.wx_scene(p_teen, v_month),
                            'scene_line', private.wx_scene_line(private.wx_scene(p_teen, v_month)),
                            'categories', coalesce(cats, '[]'::jsonb))
      || case when v_values and r is not null then jsonb_build_object('pct', round(r * 100, 1)) else '{}'::jsonb end;
end $function$
;

-- The credits history says "approved"; the app says "invested" only once the order has filled (M8).
CREATE OR REPLACE FUNCTION public.approve_milestone(p_teen uuid, p_level integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  values (p_teen, -m.amount::integer, 'Level ' || m.level || ' milestone approved', 'milestone', m.id);
  v_unlocked := public.unlock_next_topic(p_teen);
  perform private.audit(v_family, 'milestone_approved', m.amount,
    jsonb_build_object('teen_id', p_teen, 'level', m.level, 'order_id', v_order, 'perk', m.perk,
                       'split', plan.etf_split, 'unlocked_level', v_unlocked));
  return jsonb_build_object('milestone_id', m.id, 'level', m.level, 'unlocked_level', v_unlocked,
                            'order', private.order_result(v_order));
end $function$
;
