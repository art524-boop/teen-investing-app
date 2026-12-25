-- Stage 15b (M4, F2, F5, F6 base, M14, M15, S7). Closing an account safely, and the owner's money tools.

insert into public.app_settings (key, value, note) values
  ('close_cooling_days', 7, 'Days between "Close account" being confirmed and the account closing. It can be undone until then'),
  ('keep_records_years', 7, 'Years that money records are locked away after an account closes. NEEDS LEGAL REVIEW')
on conflict (key) do nothing;

create table public.closures (
  id           uuid primary key default gen_random_uuid(),
  family_id    uuid not null references public.families(id) on delete cascade,
  teen_id      uuid references public.teens(id) on delete cascade, -- null = the whole family
  status       text not null default 'open' check (status in ('open', 'cooling', 'stopped')),
  started_by   uuid,
  started_at   timestamptz not null default now(),
  confirmed_at timestamptz,
  closes_at    timestamptz,
  stopped_at   timestamptz
);
create unique index closures_family_open on public.closures (family_id) where teen_id is null and status in ('open', 'cooling');
create unique index closures_teen_open on public.closures (teen_id) where status in ('open', 'cooling');
create index closures_family on public.closures (family_id);
alter table public.closures enable row level security;
create policy closures_parent on public.closures for select to authenticated using (
  (select private.is_parent()) and family_id = (select private.jwt_family_id()));
grant select on public.closures to authenticated;
grant select, insert, update, delete on public.closures to service_role;

-- What must be kept after closing, locked away from the app. It names no one in its columns and points at nothing.
create table private.kept_records (
  id         uuid primary key default gen_random_uuid(),
  closed_on  date not null,
  keep_until date not null,
  data       jsonb not null
);
create index kept_records_until on private.kept_records (keep_until);
alter table private.kept_records enable row level security;

create or replace function private.teen_money_left(p_teen uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'orders', nullif((select count(*) from public.orders o where o.teen_id = p_teen and o.status in ('waiting', 'submitted', 'part_filled')), 0),
    'holdings', nullif((select coalesce(sum((h ->> 'value')::numeric), 0) from jsonb_array_elements(private.holdings_on(p_teen, private.syd_today())) h), 0),
    'units', nullif((select count(*) from jsonb_array_elements(private.holdings_on(p_teen, private.syd_today())) h), 0),
    'settling', nullif((select coalesce(sum(amount), 0) from public.settlements s where s.teen_id = p_teen and s.settled_at is null), 0),
    'settles_on', (select max(due_on) from public.settlements s where s.teen_id = p_teen and s.settled_at is null),
    'cash', nullif((select free_cash + steady_cash from public.wallets where teen_id = p_teen), 0),
    'coming', nullif((select count(*) from public.deposits d where d.teen_id = p_teen and d.status in ('requested', 'pending')), 0),
    'going', nullif((select count(*) from public.withdrawals x where x.teen_id = p_teen and x.status in ('requested', 'pending')), 0)))
$$;
revoke all on function private.teen_money_left(uuid) from public, anon, authenticated;

create or replace function public.closing_state(p_teen uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_family uuid := private.require_parent(); c public.closures; v_teens jsonb; v_all jsonb;
begin
  if p_teen is not null then perform private.require_my_teen(p_teen); end if;
  select * into c from public.closures where family_id = v_family and teen_id is not distinct from p_teen and status in ('open', 'cooling');
  select jsonb_agg(jsonb_build_object('teen_id', t.id, 'nickname', t.nickname, 'left', private.teen_money_left(t.id),
           'has_records', exists (select 1 from private.cash_lines(t.id))) order by t.created_at) into v_teens
    from public.teens t where t.family_id = v_family and (p_teen is null or t.id = p_teen);
  return jsonb_build_object('status', coalesce(c.status, 'none'), 'started_at', c.started_at, 'closes_at', c.closes_at,
    'teens', coalesce(v_teens, '[]'::jsonb),
    'clear', not exists (select 1 from jsonb_array_elements(coalesce(v_teens, '[]'::jsonb)) x where x -> 'left' <> '{}'::jsonb),
    'only_teen', (select count(*) from public.teens where family_id = v_family) <= 1,
    'cooling_days', private.setting('close_cooling_days'), 'keep_years', private.setting('keep_records_years'));
end $$;

-- Before closing: plan savings go back to the cash account, and payments that never arrived are stopped.
create or replace function private.settle_for_closing(p_family uuid, p_teen uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare d record;
begin
  for d in select x.id, x.teen_id, x.amount from public.deposits x where x.family_id = p_family and (p_teen is null or x.teen_id = p_teen) and x.provider = 'stub' and x.bank_cleared_at is null
              and (x.status = 'requested' or (x.status = 'pending' and not (private.family_verified(x.family_id) and private.teen_account_open(x.teen_id)))) loop
    update public.deposits set status = 'failed', failed_at = now(), fail_reason = 'Stopped because the account is closing. No money moved.' where id = d.id;
    insert into public.audit_log (family_id, actor, action, amount, details) values (p_family, auth.uid(), 'deposit_failed', d.amount, jsonb_build_object('teen_id', d.teen_id, 'deposit_id', d.id, 'reason', 'closing'));
  end loop;
  update public.wallets w set free_cash = w.free_cash + w.steady_cash, steady_cash = 0, updated_at = now()
    from public.teens t where t.id = w.teen_id and t.family_id = p_family and (p_teen is null or t.id = p_teen) and w.steady_cash > 0;
end $$;
revoke all on function private.settle_for_closing(uuid, uuid) from public, anon, authenticated;

create or replace function public.start_closing(p_teen uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.require_parent();
begin
  if p_teen is not null then perform private.require_my_teen(p_teen); end if;
  perform private.require_recent_auth();
  if exists (select 1 from public.families where id = v_family and is_demo) then raise exception 'The demo family can''t be closed. It resets every night.'; end if;
  insert into public.closures (family_id, teen_id, started_by) values (v_family, p_teen, auth.uid()) on conflict do nothing;
  if found then
    -- Nothing new starts while an account is closing.
    update public.plans set active = false, next_due = null, retry_on = null, retry_deposit = null, paused_reason = 'closing', updated_at = now()
     where family_id = v_family and kind = 'steady' and active and (p_teen is null or teen_id = p_teen);
    update public.payto_agreements set status = 'cancelled', status_reason = 'The account is closing.', ended_at = now()
     where family_id = v_family and status in ('awaiting', 'active', 'paused') and (p_teen is null or teen_id = p_teen);
    perform private.settle_for_closing(v_family, p_teen);
    perform private.audit(v_family, 'closing_started', null, jsonb_strip_nulls(jsonb_build_object('teen_id', p_teen)));
  end if;
  return public.closing_state(p_teen);
end $$;

create or replace function public.stop_closing(p_teen uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.require_parent();
begin
  update public.closures set status = 'stopped', stopped_at = now(), closes_at = null
   where family_id = v_family and teen_id is not distinct from p_teen and status in ('open', 'cooling');
  if found then
    update public.plans set paused_reason = null where family_id = v_family and kind = 'steady' and paused_reason = 'closing' and (p_teen is null or teen_id = p_teen);
    perform private.audit(v_family, 'closing_stopped', null, jsonb_strip_nulls(jsonb_build_object('teen_id', p_teen)));
    perform private.push_parents(v_family, 'close', 'Account closing stopped', 'Your account stays open.', null, '/parent/account');
  end if;
  return public.closing_state(p_teen);
end $$;

create or replace function public.confirm_closing(p_teen uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.require_parent(); s jsonb; v_at timestamptz := now() + make_interval(days => greatest(coalesce(private.setting('close_cooling_days'), 7), 1)::integer);
begin
  perform private.require_authenticator();
  s := public.closing_state(p_teen);
  if s ->> 'status' = 'cooling' then return s; end if;
  if s ->> 'status' <> 'open' then raise exception 'Start closing the account first.'; end if;
  if not (s ->> 'clear')::boolean then raise exception 'There is still money or an order in this account. Finish the steps above first.' using hint = 'money_left'; end if;
  update public.closures set status = 'cooling', confirmed_at = now(), closes_at = v_at where family_id = v_family and teen_id is not distinct from p_teen and status = 'open';
  perform private.audit(v_family, 'closing_confirmed', null, jsonb_strip_nulls(jsonb_build_object('teen_id', p_teen, 'closes_at', v_at)));
  perform private.push_parents(v_family, 'close', 'Account closing on ' || to_char(v_at at time zone 'Australia/Sydney', 'FMDD Mon'), 'You can stop this any time before then. Save your statements first.', null, '/parent/account/close');
  return public.closing_state(p_teen);
end $$;
revoke all on function public.closing_state(uuid), public.start_closing(uuid), public.stop_closing(uuid), public.confirm_closing(uuid) from public, anon;
grant execute on function public.closing_state(uuid), public.start_closing(uuid), public.stop_closing(uuid), public.confirm_closing(uuid) to authenticated;
insert into private.pin_guarded_calls (path) values ('/rpc/start_closing');

-- Money records, and who they belong to: legal names, birth dates and home address. No tasks, notes,
-- garden, nicknames, usernames, mobile or email. The closing and delete screens say the same list.
create or replace function private.keep_records(p_family uuid, p_teen uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v jsonb; v_id uuid; v_ids uuid[]; v_years integer := greatest(coalesce(private.setting('keep_records_years'), 7), 0)::integer;
begin
  if exists (select 1 from public.families where id = p_family and is_demo) then return null; end if;
  select array_agg(id) into v_ids from public.teens where family_id = p_family and (p_teen is null or id = p_teen);
  if not exists (select 1 from unnest(v_ids) i cross join lateral private.cash_lines(i) c) then return null; end if;
  select jsonb_build_object(
    'reason', 'Money records kept after an account closed. Needs legal review: what is kept and for how long.',
    'parent', (select jsonb_agg(to_jsonb(x) - 'parent_id' - 'family_id' - 'mobile' - 'public_role' - 'tax_resident_au' - 'other_tax_countries' - 'other_names' - 'account_purpose' - 'money_from') from public.parent_legal x where x.family_id = p_family),
    'teens', (select jsonb_agg(to_jsonb(x) - 'family_id' - 'tfn_choice' - 'tfn_choice_at' - 'relationship') from public.teen_legal x where x.teen_id = any (v_ids)),
    'orders', (select jsonb_agg(to_jsonb(x) - 'family_id' - 'note' order by x.placed_at) from public.orders x where x.teen_id = any (v_ids)),
    'order_lines', (select jsonb_agg(to_jsonb(x) - 'family_id') from public.order_lines x where x.teen_id = any (v_ids)),
    'fills', (select jsonb_agg(to_jsonb(x) - 'family_id') from public.order_fills x where x.teen_id = any (v_ids)),
    'sales', (select jsonb_agg(to_jsonb(x)) from private.parcel_uses x where x.teen_id = any (v_ids)),
    'deposits', (select jsonb_agg(to_jsonb(x) - 'family_id') from public.deposits x where x.teen_id = any (v_ids)),
    'withdrawals', (select jsonb_agg(to_jsonb(x) - 'family_id') from public.withdrawals x where x.teen_id = any (v_ids)),
    'distributions', (select jsonb_agg(to_jsonb(x) - 'family_id') from public.distribution_payments x where x.teen_id = any (v_ids)),
    'statements', (select jsonb_agg(jsonb_build_object('number', x.number, 'month', x.month, 'made_at', x.made_at, 'data', x.data - 'nickname')) from public.statements x where x.teen_id = any (v_ids)),
    'documents_accepted', (select jsonb_agg(jsonb_build_object('document', d.kind, 'version', d.version, 'at', a.accepted_at)) from public.document_acceptances a join public.legal_documents d on d.id = a.document_id where a.family_id = p_family),
    'money_log', (select jsonb_agg(jsonb_build_object('action', l.action, 'amount', l.amount, 'at', l.created_at) order by l.created_at) from public.audit_log l
                   where l.family_id = p_family and l.amount is not null and l.action not like 'task%' and l.action not like 'module%' and l.action not like 'shoutout%' and l.action not like 'idea%'
                     and (p_teen is null or l.details ->> 'teen_id' = p_teen::text))) into v;
  insert into private.kept_records (closed_on, keep_until, data) values (private.syd_today(), (private.syd_today() + make_interval(years => v_years))::date, v) returning id into v_id;
  return v_id;
end $$;
revoke all on function private.keep_records(uuid, uuid) from public, anon, authenticated;

-- Removing one teen without touching the rest of the family.
create or replace function private.close_teen(p_teen uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_family uuid := (select family_id from public.teens where id = p_teen);
begin
  if private.teen_money_left(p_teen) <> '{}'::jsonb then raise exception 'There is still money in this account.'; end if;
  perform private.keep_records(v_family, p_teen);
  perform set_config('app.deleting_family', 'on', true);
  delete from public.feedback where user_id = p_teen;
  delete from public.audit_log where family_id = v_family and details ->> 'teen_id' = p_teen::text;
  delete from public.teens where id = p_teen;
  delete from auth.users where id = p_teen;
  perform set_config('app.deleting_family', '', true);
  insert into public.audit_log (family_id, actor, action, amount, details) values (v_family, null, 'account_closed', null, '{}'::jsonb);
  perform private.push_parents(v_family, 'close', 'Account closed', 'The account you asked us to close is now closed.', null, '/parent/family');
end $$;

create or replace function private.closing_tick()
returns integer language plpgsql security definer set search_path = '' as $$
declare c record; n integer := 0; v_err text; v_left boolean;
begin
  for c in select * from public.closures where status = 'cooling' and closes_at <= now() and not private.job_item_resting('closing', id::text) order by closes_at limit 50 loop
    begin
      -- Looked at again with a lock, in case the parent has just stopped it.
      perform 1 from public.closures where id = c.id and status = 'cooling' for update;
      if not found then continue; end if;
      select exists (select 1 from public.teens t where t.family_id = c.family_id and (c.teen_id is null or t.id = c.teen_id) and private.teen_money_left(t.id) <> '{}'::jsonb) into v_left;
      if v_left then -- money came in while it was cooling: back to the steps
        update public.closures set status = 'open', confirmed_at = null, closes_at = null where id = c.id;
        perform private.push_parents(c.family_id, 'close', 'Account not closed yet', 'Money arrived while the account was closing. Tap to finish the steps.', null, '/parent/account/close');
      elsif c.teen_id is not null then perform private.close_teen(c.teen_id);
      else perform private.keep_records(c.family_id); perform private.delete_family(c.family_id);
      end if;
      n := n + 1;
    exception when others then
      get stacked diagnostics v_err = message_text;
      perform private.job_item_failed('closing', c.id::text, sqlstate || ' ' || v_err);
    end;
  end loop;
  delete from private.kept_records where keep_until < private.syd_today();
  return n;
end $$;
revoke all on function private.close_teen(uuid), private.closing_tick() from public, anon, authenticated;

-- "Delete now" (older app versions, and families with nothing in the account): refused while money remains.
create or replace function public.svc_delete_family(p_family uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_service();
  perform private.settle_for_closing(p_family, null);
  if not exists (select 1 from public.families where id = p_family and is_demo)
     and exists (select 1 from public.teens t where t.family_id = p_family and private.teen_money_left(t.id) <> '{}'::jsonb) then
    raise exception 'There is still money or an order in this account. Sell, withdraw, then close it.' using hint = 'money_left';
  end if;
  perform private.keep_records(p_family);
  return private.delete_family(p_family);
end $$;
revoke all on function public.svc_delete_family(uuid) from public, anon, authenticated;
grant execute on function public.svc_delete_family(uuid) to service_role;

create or replace procedure private.minute_tick()
language plpgsql as $$
begin
  call private.run_step('fees', 'select private.follow_fees()'); commit;
  call private.run_step('prices', 'select private.ensure_prices()'); commit;
  call private.run_step('settlements', 'select private.settle_tick()', true); commit;
  call private.run_step('steady', 'select private.steady_tick()', true); commit;
  call private.run_step('distributions', 'select private.distribution_tick()'); commit;
  call private.run_step('orders', 'select private.fill_waiting_orders()', true); commit;
  call private.run_step('payments', 'select private.payments_tick()'); commit;
  call private.run_step('closing', 'select private.closing_tick()'); commit;
  call private.run_step('push', 'select 1 from (select private.push_kick()) x'); commit;
end $$;

-- ------------------------------------------------------------------ the owner's money tools
create table private.owner_log (
  id bigint generated always as identity primary key, at timestamptz not null default now(), by_user uuid, action text not null, detail jsonb not null default '{}'::jsonb
);
alter table private.owner_log enable row level security;
create or replace function private.owner_did(p_action text, p_detail jsonb)
returns void language sql security definer set search_path = '' as $$ insert into private.owner_log (by_user, action, detail) values (auth.uid(), p_action, p_detail) $$;
revoke all on function private.owner_did(text, jsonb) from public, anon, authenticated;

create or replace function public.owner_money()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_owner();
  return jsonb_build_object(
    'recon', (select to_jsonb(r) from private.recon_runs r order by r.id desc limit 1),
    'issues', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'family', private.family_code(i.family_id), 'kind', i.kind, 'item', i.item, 'detail', i.detail, 'first_seen', i.first_seen) order by i.first_seen)
                 from (select * from private.recon_issues where fixed_at is null order by first_seen limit 100) i), '[]'::jsonb),
    'flags', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'family_id', f.family_id, 'family', private.family_code(f.family_id), 'kind', f.kind, 'detail', f.detail, 'at', f.created_at) order by f.created_at)
                 from private.flags f where f.reviewed_at is null), '[]'::jsonb),
    'frozen', coalesce((select jsonb_agg(jsonb_build_object('family_id', z.family_id, 'family', private.family_code(z.family_id), 'since', z.created_at, 'by_owner', z.by_owner, 'reason', z.reason)) from public.money_freezes z where z.lifted_at is null), '[]'::jsonb),
    'price_checks', coalesce((select jsonb_agg(jsonb_build_object('etf_code', c.etf_code, 'date', c.date, 'price', c.price, 'previous', c.previous) order by c.date) from private.price_checks c where c.status = 'held'), '[]'::jsonb),
    'jobs', coalesce((select jsonb_agg(to_jsonb(j)) from private.job_problems() j), '[]'::jsonb),
    'job_items', coalesce((select jsonb_agg(jsonb_build_object('job', x.job, 'attempts', x.attempts, 'error', x.error, 'since', x.first_at)) from (select * from private.job_failures order by last_at desc limit 20) x), '[]'::jsonb),
    'calendar_missing', private.calendar_missing(),
    'calendar', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'name', name, 'closes_at', closes_at) order by day) from public.market_calendar where day >= private.syd_today()), '[]'::jsonb),
    'providers', (select jsonb_agg(jsonb_build_object('kind', kind, 'provider', provider, 'live', live, 'keys_ready', keys_ready) order by kind) from private.providers),
    'distributions', coalesce((select jsonb_agg(to_jsonb(d) order by d.pay_date desc) from (select * from public.distributions order by pay_date desc limit 20) d), '[]'::jsonb));
end $$;

create or replace function public.owner_calendar_save(p_day date, p_name text, p_closes_at time default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_owner();
  if p_day is null or p_day < private.syd_today() then raise exception 'Choose today or a later day.'; end if;
  if extract(isodow from p_day) > 5 then raise exception 'The market is already closed at weekends.'; end if;
  if p_closes_at is not null and (p_closes_at <= time '10:00' or p_closes_at >= time '16:00') then raise exception 'An early close is between 10 am and 4 pm.'; end if;
  insert into public.market_calendar (day, name, closes_at) values (p_day, private.clean_text(p_name, 60), p_closes_at)
  on conflict (day) do update set name = excluded.name, closes_at = excluded.closes_at, updated_at = now();
  perform private.owner_did('calendar_saved', jsonb_build_object('day', p_day, 'name', p_name, 'closes_at', p_closes_at));
  return public.owner_money();
end $$;
create or replace function public.owner_calendar_remove(p_day date)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_owner();
  if p_day < private.syd_today() then raise exception 'Days that have passed can''t be changed.'; end if;
  delete from public.market_calendar where day = p_day;
  perform private.owner_did('calendar_removed', jsonb_build_object('day', p_day));
  return public.owner_money();
end $$;

create or replace function public.owner_price_check(p_etf text, p_date date, p_accept boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c private.price_checks;
begin
  perform private.require_owner();
  select * into c from private.price_checks where etf_code = p_etf and date = p_date and status = 'held' for update;
  if not found then raise exception 'That price has already been checked.'; end if;
  update private.price_checks set status = case when p_accept then 'accepted' else 'refused' end, decided_at = now(), decided_by = auth.uid() where etf_code = p_etf and date = p_date;
  if p_accept then perform private.accept_price(p_etf, p_date, c.price, true); perform private.refresh_quotes(); end if;
  perform private.owner_did('price_checked', jsonb_build_object('etf_code', p_etf, 'date', p_date, 'price', c.price, 'accepted', p_accept));
  return public.owner_money();
end $$;

create or replace function public.owner_flag_review(p_id uuid, p_fine boolean, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare f private.flags;
begin
  perform private.require_owner();
  update private.flags set reviewed_at = now(), reviewed_by = auth.uid(), outcome = case when p_fine then 'fine' else 'stopped' end, note = private.clean_text(p_note, 300)
   where id = p_id and reviewed_at is null returning * into f;
  if not found then raise exception 'That has already been looked at.'; end if;
  if f.subject_id is not null then
    if p_fine then
      update public.withdrawals set hold = null where id = f.subject_id and status = 'requested';
      perform private.provider_call('payments', 'payment.pay_out', 'withdrawal:' || f.subject_id, f.subject_id, (select jsonb_build_object('amount', w.amount) from public.withdrawals w where w.id = f.subject_id));
    else perform private.finish_withdrawal(f.subject_id, false, 'We stopped this withdrawal to keep your money safe. It is back in the cash account. Contact us from Help.');
    end if;
  end if;
  if not p_fine and f.family_id is not null then
    insert into public.money_freezes (family_id, by_owner, reason, note, created_by) values (f.family_id, true, 'owner', private.clean_text(p_note, 300), auth.uid())
    on conflict (family_id) where lifted_at is null do update set by_owner = true, reason = 'owner';
    insert into public.audit_log (family_id, actor, action, details) values (f.family_id, null, 'money_frozen', '{"by": "owner"}');
  end if;
  perform private.owner_did('flag_reviewed', jsonb_build_object('flag', p_id, 'fine', p_fine));
  return public.owner_money();
end $$;

create or replace function public.owner_freeze(p_family uuid, p_on boolean, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_owner();
  if p_on then
    insert into public.money_freezes (family_id, by_owner, reason, note, created_by) values (p_family, true, 'owner', private.clean_text(p_note, 300), auth.uid())
    on conflict (family_id) where lifted_at is null do update set by_owner = true, reason = 'owner', note = excluded.note;
    perform private.push_parents(p_family, 'freeze', 'Money out is paused', 'We paused withdrawals to keep your family safe. Contact us from Help.', null, '/help');
  else
    update public.money_freezes set lifted_at = now(), lifted_by = auth.uid() where family_id = p_family and lifted_at is null;
    perform private.push_parents(p_family, 'freeze', 'Money out is on again', 'Withdrawals can be made again.', null, '/parent/invest/money?s=safety');
  end if;
  insert into public.audit_log (family_id, actor, action, details) values (p_family, null, case when p_on then 'money_frozen' else 'money_unfrozen' end, '{"by": "owner"}');
  perform private.owner_did(case when p_on then 'family_frozen' else 'family_unfrozen' end, jsonb_build_object('family', private.family_code(p_family)));
  return public.owner_money();
end $$;

create or replace function public.owner_fee_save(p_kind text, p_flat numeric, p_percent numeric, p_starts_on date, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_owner();
  if p_kind not in ('now', 'sell') then raise exception 'Only Invest now and sale orders can have a fee.'; end if;
  if p_starts_on is null or p_starts_on < private.syd_today() + 30 then raise exception 'A new fee needs at least 30 days'' notice.'; end if;
  insert into public.fee_schedule (kind, flat, percent, starts_on, note, created_by) values (p_kind, round(p_flat, 2), p_percent, p_starts_on, private.clean_text(p_note, 200), auth.uid())
  on conflict (kind, starts_on) do update set flat = excluded.flat, percent = excluded.percent, note = excluded.note;
  perform private.owner_did('fee_saved', jsonb_build_object('kind', p_kind, 'flat', p_flat, 'percent', p_percent, 'starts_on', p_starts_on));
  perform private.push_parents(f.id, 'terms', 'Fees are changing', 'From ' || to_char(p_starts_on, 'FMDD FMMonth YYYY') || '. Tap to see the new fees. Orders you have already made keep their old fee.', null, '/parent/invest/fees')
     from public.families f where not f.is_demo;
  return public.fees_now();
end $$;

-- Older app versions read the fee from the first table, so it follows the schedule.
create or replace function private.follow_fees()
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  update public.fee_settings f set flat = s.flat, percent = s.percent
    from (select flat, percent from public.fee_schedule where kind = 'now' and starts_on <= private.syd_today() order by starts_on desc limit 1) s
   where f.key = 'order' and (f.flat, f.percent) is distinct from (s.flat, s.percent);
  get diagnostics n = row_count; return n;
end $$;
revoke all on function private.follow_fees() from public, anon, authenticated;

create or replace function public.owner_records_look()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_owner();
  return jsonb_build_object('kept', (select count(*) from private.kept_records), 'next_goes', (select min(keep_until) from private.kept_records), 'keep_years', private.setting('keep_records_years'));
end $$;
revoke all on function public.owner_money(), public.owner_calendar_save(date, text, time), public.owner_calendar_remove(date), public.owner_price_check(text, date, boolean),
  public.owner_flag_review(uuid, boolean, text), public.owner_freeze(uuid, boolean, text), public.owner_fee_save(text, numeric, numeric, date, text), public.owner_records_look() from public, anon;
grant execute on function public.owner_money(), public.owner_calendar_save(date, text, time), public.owner_calendar_remove(date), public.owner_price_check(text, date, boolean),
  public.owner_flag_review(uuid, boolean, text), public.owner_freeze(uuid, boolean, text), public.owner_fee_save(text, numeric, numeric, date, text), public.owner_records_look() to authenticated;

-- ------------------------------------------------------------------ F3: which fund documents a parent has read
create table public.fund_acknowledgements (
  id         bigint generated always as identity primary key,
  parent_id  uuid not null references public.parents(id) on delete cascade,
  family_id  uuid not null references public.families(id) on delete cascade,
  etf_code   text not null references public.etfs(code),
  version    integer not null,
  at         timestamptz not null default now(),
  unique (parent_id, etf_code, version)
);
create index fund_acknowledgements_family on public.fund_acknowledgements (family_id);
create index fund_acknowledgements_fund on public.fund_acknowledgements (etf_code);
alter table public.fund_acknowledgements enable row level security;
create policy fund_acknowledgements_own on public.fund_acknowledgements for select to authenticated using (parent_id = (select auth.uid()));
grant select on public.fund_acknowledgements to authenticated;
grant select, insert, update, delete on public.fund_acknowledgements to service_role;
alter table public.etfs add column documents_version integer not null default 1;

create or replace function public.ack_funds(p_codes text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.require_parent();
begin
  insert into public.fund_acknowledgements (parent_id, family_id, etf_code, version)
  select auth.uid(), v_family, e.code, e.documents_version from public.etfs e where e.code = any (p_codes)
  on conflict do nothing;
  return (select coalesce(jsonb_object_agg(etf_code, v), '{}'::jsonb) from (select etf_code, max(version) v from public.fund_acknowledgements where parent_id = auth.uid() group by etf_code) x);
end $$;
revoke all on function public.ack_funds(text[]) from public, anon;
grant execute on function public.ack_funds(text[]) to authenticated;
