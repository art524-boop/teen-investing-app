-- Stage 5: Garden, Journey and the parent's Home portfolio. Read-only server functions; no new
-- money logic.
--
--   portfolio_history(teen, from, to)  daily practice value (filled order lines × that day's price)
--                                      and total put in. Parent: own family. Teen: only with
--                                      "show real values" on.
--   garden_state(teen, at)             v6 ordersBy / stgAt: one plant per ETF category held, its
--                                      growth step, features from finished topics, badges. Depends
--                                      only on deposits and months held — never on price — so it
--                                      never shrinks. No dollar amounts: teens can always read it.
--   month_weather(teen, month)         v6 wx / monthR / insights: sunny, partly cloudy or cloudy
--                                      from that month's return on the teen's holdings, with calm
--                                      notes. Numbers only for parents / "show real values".
--   journey(teen)                      credits over time, milestone timeline, topics finished,
--                                      badges (v6 tJourney).
-- Plus garden_ticks: a dollar-free row the teen can see, touched whenever one of their orders
-- fills, so the Garden updates live even when the teen can't read orders.

-- ---------------------------------------------------------------------------
-- Who may read a teen's garden / values
-- ---------------------------------------------------------------------------
create or replace function private.can_read_teen(p_teen uuid, p_values boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select
    -- the database owner (SQL editor, tests, jobs) with no signed-in user
    (auth.uid() is null and session_user = 'postgres')
    or (private.is_parent() and exists (select 1 from public.teens t where t.id = p_teen and t.family_id = private.jwt_family_id()))
    or (private.is_teen() and auth.uid() = p_teen
        and (not p_values or coalesce((select show_real_values from public.teens where id = p_teen), false)))
$$;

-- Whole months from a to b (v6 counts months held).
create or replace function private.months_between(a date, b date)
returns integer language sql immutable set search_path = '' as $$
  select case when b < a then 0 else (extract(year from age(b, a)) * 12 + extract(month from age(b, a)))::integer end
$$;

-- Filled order lines with the Sydney date they filled.
create or replace function private.filled_lines(p_teen uuid)
returns table (order_id uuid, kind text, etf_code text, category text, amount numeric, units numeric, d date)
language sql stable security definer set search_path = '' as $$
  select o.id, o.kind, l.etf_code, e.category, l.amount, l.units, (o.filled_at at time zone 'Australia/Sydney')::date
    from public.orders o
    join public.order_lines l on l.order_id = o.id
    join public.etfs e on e.code = l.etf_code
   where o.teen_id = p_teen and o.status = 'filled'
$$;

-- Practice value and total put in at the end of day d (latest trading-day prices up to d).
create or replace function private.value_at(p_teen uuid, p_d date)
returns table (value numeric, put_in numeric) language sql stable security definer set search_path = '' as $$
  with h as (select etf_code, sum(units) u, sum(amount) a from private.filled_lines(p_teen) where d <= p_d group by etf_code),
       px as (select h.etf_code, h.u, h.a,
                     (select p.price from public.prices p where p.etf_code = h.etf_code and p.date <= p_d order by p.date desc limit 1) price
                from h)
  select coalesce(round(sum(u * price), 2), 0), coalesce(sum(a), 0) from px
$$;

-- ---------------------------------------------------------------------------
-- portfolio_history
-- ---------------------------------------------------------------------------
create or replace function public.portfolio_history(p_teen uuid, p_from date default null, p_to date default null)
returns table (date date, value numeric, put_in numeric)
language plpgsql stable security definer set search_path = '' as $$
declare v_to date := least(coalesce(p_to, private.syd_today()), private.syd_today()); v_from date;
begin
  if not private.can_read_teen(p_teen, true) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select coalesce(p_from, min(d)) into v_from from private.filled_lines(p_teen);
  if v_from is null then return; end if;
  return query
  with lines as (select * from private.filled_lines(p_teen)),
       days as (select distinct p.date from public.prices p where p.date between v_from and v_to),
       held as (  -- units of each ETF held at the end of each trading day
         select dd.date, l.etf_code, sum(l.units) u
           from days dd join lines l on l.d <= dd.date
          group by dd.date, l.etf_code)
  select dd.date,
         coalesce((select round(sum(h.u * p.price), 2) from held h
                     join public.prices p on p.etf_code = h.etf_code and p.date = h.date
                    where h.date = dd.date), 0)::numeric,
         coalesce((select sum(l.amount) from lines l where l.d <= dd.date), 0)::numeric
    from days dd
   order by dd.date;
end $$;

-- ---------------------------------------------------------------------------
-- Weather (v6 monthR + wx). CLAUDE.md: sunny, partly cloudy or cloudy — never alarming.
-- ---------------------------------------------------------------------------
-- v6 monthR: (v1 − v0 − deposits) / (v0 + deposits) over one calendar month.
create or replace function private.month_return(p_teen uuid, p_month date)
returns numeric language plpgsql stable security definer set search_path = '' as $$
declare
  m0 date := date_trunc('month', p_month)::date;
  m1 date := least((date_trunc('month', p_month) + interval '1 month - 1 day')::date, private.syd_today());
  v0 numeric; p0 numeric; v1 numeric; p1 numeric; dp numeric;
begin
  select value, put_in into v0, p0 from private.value_at(p_teen, m0 - 1);
  select value, put_in into v1, p1 from private.value_at(p_teen, m1);
  dp := p1 - p0;
  if v0 + dp <= 0 then return null; end if;
  return (v1 - v0 - dp) / (v0 + dp);
end $$;

create or replace function private.wx(r numeric)
returns text language sql immutable set search_path = '' as $$
  select case when r is null or r >= 0.01 then 'sun' when r >= 0 then 'part' else 'cloud' end
$$;

-- v6 NOTES (per category) — calm, factual, never alarming.
create or replace function private.calm_note(p_cat text, p_month date)
returns text language sql immutable set search_path = '' as $$
  select (('{"au":["Big Australian banks and miners shared their latest results.","News about interest rates moved Australian shares."],'
    || '"sm":["Smaller companies moved more than big ones, as they often do.","Some smaller companies reported results."],'
    || '"gl":["Large overseas companies shared their latest results.","Changes in the Australian dollar affected overseas shares."],'
    || '"em":["News from fast-growing economies moved prices.","Commodity prices affected some emerging markets."],'
    || '"se":["News in technology and healthcare moved this group.","Focused funds moved more than the wider market."],'
    || '"pr":["Interest-rate news affected property owners.","Rent and building news moved property prices."],'
    || '"bo":["Interest-rate news moved bond prices a little.","Bonds paid their regular interest."],'
    || '"ca":["Cash earned its usual small amount of interest.","Cash stayed steady, as it usually does."],'
    || '"di":["The mix of shares and bonds kept moves smaller.","Shares and bonds moved in different ways, which smoothed things out."],'
    || '"et":["Companies in the screened list moved with the wider market.","The ethical rules stayed the same this month."]}')::jsonb
    -> p_cat ->> (private.v6_hash(p_cat || '|' || to_char(p_month, 'YYYY-MM')) % 2)::integer)
$$;

create or replace function private.wx_line(w text)
returns text language sql immutable set search_path = '' as $$
  select case w
    when 'sun' then 'A sunny month: prices rose a little.'
    when 'part' then 'A calm month: prices barely moved.'
    else 'A cloudy month: markets move around — your plants keep growing with time. Clouds pass.' end
$$;

create or replace function public.month_weather(p_teen uuid, p_month date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_month date := date_trunc('month', coalesce(p_month, private.syd_today()))::date;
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
  return jsonb_build_object('month', to_char(v_month, 'YYYY-MM'), 'weather', w, 'line', private.wx_line(w),
                            'categories', coalesce(cats, '[]'::jsonb))
      || case when v_values and r is not null then jsonb_build_object('pct', round(r * 100, 1)) else '{}'::jsonb end;
end $$;

-- ---------------------------------------------------------------------------
-- Badges (v6: task, mod, mile, dip, six, cert) as the date each was earned, up to p_at.
-- ---------------------------------------------------------------------------
create or replace function private.teen_badges(p_teen uuid, p_at date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  first_fill date;
  dip date;
  m date;
  cert date;
begin
  select min(d) into first_fill from private.filled_lines(p_teen);
  -- Held through a cloudy month: earned once a cloudy month has passed while invested (no selling).
  if first_fill is not null then
    m := date_trunc('month', first_fill)::date;
    while m + interval '1 month' <= p_at and dip is null and m < first_fill + interval '5 years' loop
      if private.wx(private.month_return(p_teen, m)) = 'cloud' then dip := (m + interval '1 month')::date; end if;
      m := (m + interval '1 month')::date;
    end loop;
  end if;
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
    'dip',  dip,
    'six',  case when first_fill + interval '6 months' <= p_at then (first_fill + interval '6 months')::date end,
    'cert', case when cert <= p_at then cert end));
end $$;

-- ---------------------------------------------------------------------------
-- garden_state (v6 heldCats / stgAt / doneBy)
-- ---------------------------------------------------------------------------
create or replace function public.garden_state(p_teen uuid, p_at date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_at date := least(coalesce(p_at, private.syd_today()), private.syd_today());
  plants jsonb; feats jsonb; n integer; first_fill date;
begin
  if not private.can_read_teen(p_teen, false) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  -- v6 stgAt: min(12, (orders in the category − 1) × 2 + months since its first order ÷ 2)
  with f as (select * from private.filled_lines(p_teen) where d <= v_at),
       c as (select category, count(distinct order_id) deposits, min(d) first_d,
                    array_agg(distinct etf_code order by etf_code) etfs
               from f group by category)
  select jsonb_agg(jsonb_build_object(
           'category', c.category, 'title', ec.title,
           'stage', least(12, (c.deposits - 1) * 2 + private.months_between(c.first_d, v_at) / 2),
           'deposits', c.deposits, 'since', c.first_d, 'etfs', to_jsonb(c.etfs))
         order by c.first_d, c.category),
         (select count(distinct order_id) from f), (select min(d) from f)
    into plants, n, first_fill
    from c join public.etf_categories ec on ec.code = c.category;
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

-- ---------------------------------------------------------------------------
-- journey (v6 tJourney): credits over time, milestones, topics finished, badges
-- ---------------------------------------------------------------------------
create or replace function public.journey(p_teen uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_values boolean;
begin
  if not private.can_read_teen(p_teen, false) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  v_values := private.can_read_teen(p_teen, true);
  return jsonb_build_object(
    -- credits added per day (v6 "Credits added over time": what was earned, not what was spent)
    'credits', coalesce((
      select jsonb_agg(jsonb_build_object('date', d, 'added', added, 'balance', bal) order by d) from (
        select d, sum(added) over (order by d) added, sum(chg) over (order by d) bal from (
          select (created_at at time zone 'Australia/Sydney')::date d,
                 sum(greatest(change, 0)) added, sum(change) chg
            from public.credit_ledger where teen_id = p_teen group by 1) x) y), '[]'::jsonb),
    'milestones', coalesce((
      select jsonb_agg(jsonb_build_object(
               'level', m.level, 'credits_total', m.credits_total, 'perk', m.perk,
               'reached_at', m.reached_at, 'approved_at', m.approved_at,
               'invested_at', (select o.filled_at from public.orders o where o.id = m.order_id and o.status = 'filled'))
             || case when v_values then jsonb_build_object('amount', m.amount) else '{}'::jsonb end
             order by m.level)
        from public.milestones m where m.teen_id = p_teen), '[]'::jsonb),
    'topics', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'sort_order', t.sort_order,
                                          'passed', x.passed, 'total', x.total, 'done_at', x.done_at) order by t.sort_order)
        from public.topics t
        join lateral (select count(mp.passed_at) passed, count(*) total,
                             case when count(mp.passed_at) = count(*) then max(mp.passed_at) end done_at
                        from public.modules mo
                        left join public.module_progress mp on mp.module_id = mo.id and mp.teen_id = p_teen
                       where mo.topic_id = t.id) x on true), '[]'::jsonb),
    'badges', private.teen_badges(p_teen, private.syd_today()));
end $$;

-- ---------------------------------------------------------------------------
-- garden_ticks: a dollar-free "something grew" signal the teen can subscribe to
-- ---------------------------------------------------------------------------
create table public.garden_ticks (
  teen_id    uuid primary key references public.teens (id) on delete cascade,
  family_id  uuid not null references public.families (id) on delete cascade,
  changed_at timestamptz not null default now()
);
alter table public.garden_ticks enable row level security;
create policy garden_ticks_parent on public.garden_ticks for select to authenticated
  using ((select private.is_parent()) and family_id = (select private.jwt_family_id()));
create policy garden_ticks_teen on public.garden_ticks for select to authenticated
  using ((select private.is_teen()) and teen_id = (select auth.uid()));
revoke all on public.garden_ticks from anon, authenticated;
grant select on public.garden_ticks to authenticated;
grant all on public.garden_ticks to service_role;

create or replace function private.after_order_filled()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'filled' and old.status is distinct from 'filled' then
    insert into public.garden_ticks (teen_id, family_id, changed_at) values (new.teen_id, new.family_id, now())
    on conflict (teen_id) do update set changed_at = excluded.changed_at;
  end if;
  return new;
end $$;
create trigger orders_garden_tick after update of status on public.orders
  for each row execute function private.after_order_filled();

alter publication supabase_realtime add table public.garden_ticks;

-- Fast reads for the history and garden (filled orders per teen).
create index orders_teen_filled on public.orders (teen_id, filled_at) where status = 'filled';

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on function public.portfolio_history(uuid, date, date), public.garden_state(uuid, date),
  public.month_weather(uuid, date), public.journey(uuid) from public, anon;
grant execute on function public.portfolio_history(uuid, date, date), public.garden_state(uuid, date),
  public.month_weather(uuid, date), public.journey(uuid) to authenticated, service_role;
revoke all on function private.can_read_teen(uuid, boolean), private.months_between(date, date),
  private.filled_lines(uuid), private.value_at(uuid, date), private.month_return(uuid, date), private.wx(numeric),
  private.calm_note(text, date), private.wx_line(text), private.teen_badges(uuid, date), private.after_order_filled()
  from public, anon, authenticated;
