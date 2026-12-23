-- NEEDS YESH. NOT APPLIED. To apply: move this file into supabase/migrations with the next version
-- number and apply it with the Supabase MCP (rename it to the version it records).
--
-- A monthly statement's value now always equals the total of the investments it lists.
-- The value was worked out by adding every fund and rounding once, while the listed funds are each
-- rounded to the cent and then added, so the two could differ by a cent or so on one statement. The
-- opening and closing values are now the sum of the listed funds, the same as the Total line. One
-- month's closing value and the next month's opening value still match (same day, same sum).
--
-- Only public.monthly_statement changes: same name, arguments, permissions and answer fields. No
-- table, row, balance, order or price changes. private.value_at (garden weather) is not touched.
-- Undo: run the create or replace function public.monthly_statement(...) statement from
-- supabase/migrations/20261219081200_050_stage14_money.sql again.

create or replace function public.monthly_statement(p_teen uuid, p_month date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_family uuid := private.require_my_teen(p_teen);
  v_from date := date_trunc('month', p_month)::date;
  v_to date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
  v_close record;
  v_opening numeric; v_closing numeric; v_holdings jsonb;
begin
  if v_from > private.syd_today() then raise exception 'That month hasn''t started yet.'; end if;
  select * into v_close from private.value_at(p_teen, least(v_to, private.syd_today()));
  -- Each value is the sum of the holdings listed for that day, so it always equals their total.
  v_holdings := private.holdings_on(p_teen, least(v_to, private.syd_today()));
  select coalesce(sum((h ->> 'value')::numeric), 0) into v_closing from jsonb_array_elements(v_holdings) h;
  select coalesce(sum((h ->> 'value')::numeric), 0) into v_opening from jsonb_array_elements(private.holdings_on(p_teen, v_from - 1)) h;
  return jsonb_build_object(
    'account_name', private.account_name(p_teen),
    'nickname', (select nickname from public.teens where id = p_teen),
    'reference', 'TI' || private.family_code(v_family) || upper(left(md5(p_teen::text), 3)),
    'from', v_from, 'to', v_to, 'made_on', private.syd_today(),
    'opening_value', v_opening, 'closing_value', v_closing, 'put_in_total', v_close.put_in,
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
    'holdings', v_holdings);
end $$;
