-- Stage 8: one row per ETF with its latest price, so lists never depend on a row limit.
-- The latest price is the same one `latest_prices` (and so holdings, Home and My investments) uses.
-- "1 month" is rolling everywhere: the price on the last trading day on or before
-- (latest date − 1 month). "12 months" works the same way.
create or replace function public.etf_quotes()
returns table (etf_code text, date date, price numeric, m1_date date, m1_price numeric, m1_pct numeric,
               y1_pct numeric, spark numeric[])
language sql stable security invoker set search_path = '' as $$
  select lp.etf_code, lp.date, lp.price,
         m1.date, m1.price,
         case when m1.price > 0 then round((lp.price / m1.price - 1) * 100, 2) end,
         case when y1.price > 0 then round((lp.price / y1.price - 1) * 100, 2) end,
         sp.spark
    from public.latest_prices lp
    left join lateral (select p.date, p.price from public.prices p
                        where p.etf_code = lp.etf_code and p.date <= (lp.date - interval '1 month')::date
                        order by p.date desc limit 1) m1 on true
    left join lateral (select p.price from public.prices p
                        where p.etf_code = lp.etf_code and p.date <= (lp.date - interval '12 months')::date
                        order by p.date desc limit 1) y1 on true
    left join lateral (select array_agg(s.price order by s.date) as spark
                         from (select p.date, p.price from public.prices p
                                where p.etf_code = lp.etf_code and p.date <= lp.date
                                order by p.date desc limit 23) s) sp on true
   order by lp.etf_code
$$;
revoke all on function public.etf_quotes() from public, anon;
grant execute on function public.etf_quotes() to authenticated;
