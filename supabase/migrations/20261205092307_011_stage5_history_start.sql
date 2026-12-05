-- Stage 5 fix: portfolio history starts at the first fill, even when asked for an earlier date
-- (no run of $0 days at the start of a chart).
create or replace function public.portfolio_history(p_teen uuid, p_from date default null, p_to date default null)
returns table (date date, value numeric, put_in numeric)
language plpgsql stable security definer set search_path = '' as $$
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
         coalesce((select round(sum(h.u * p.price), 2) from held h
                     join public.prices p on p.etf_code = h.etf_code and p.date = h.date
                    where h.date = dd.date), 0)::numeric,
         coalesce((select sum(l.amount) from lines l where l.d <= dd.date), 0)::numeric
    from days dd
   order by dd.date;
end $$;
revoke all on function public.portfolio_history(uuid, date, date) from public, anon;
grant execute on function public.portfolio_history(uuid, date, date) to authenticated, service_role;
