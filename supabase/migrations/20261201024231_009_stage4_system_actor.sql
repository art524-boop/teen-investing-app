-- Stage 4 fix: the scheduled market job (fills at the open, steady deposits and auto-invest) acts
-- with nobody signed in. Those audit rows have no actor (shown as "Automatic"); everything a person
-- does still records who did it.
alter table public.audit_log alter column actor drop not null;
comment on column public.audit_log.actor is 'Who did it. Empty for the automatic market job.';

-- Fills placed by a parent while the market is open are recorded against that parent.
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
  values (o.family_id, auth.uid(), 'order_filled', o.amount,
          jsonb_build_object('order_id', o.id, 'teen_id', o.teen_id, 'kind', o.kind,
            'lines', (select jsonb_agg(jsonb_build_object('etf_code', etf_code, 'amount', amount, 'units', units, 'price', price) order by etf_code)
                        from public.order_lines where order_id = p_order)));
end $$;
revoke all on function private.fill_order(uuid) from public, anon, authenticated;
