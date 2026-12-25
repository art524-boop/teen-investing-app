#!/usr/bin/env bash
# How the database copes with many families at once, on the LOCAL copy only. Makes N made-up families
# inside one transaction, times the busy jobs, then rolls everything back.
#   bash scripts/load-test.sh 100 1000 5000
set -euo pipefail
: "${DB:?Set DB to the local database (source the env file up.sh writes)}"
case "$DB" in postgres*://*@127.0.0.1:*/*|postgres*://*@localhost:*/*) ;; *) echo 'Local copy only.' >&2; exit 1 ;; esac

for N in "${@:-100}"; do
psql "$DB" -qAt -v ON_ERROR_STOP=1 -v n="$N" <<'SQL'
\set QUIET 1
begin;
set local statement_timeout = 0;
set local synchronous_commit = off;
select set_config('test.n', :'n', true) \g /dev/null
create temp table lf on commit drop as select i, gen_random_uuid() f, gen_random_uuid() p, gen_random_uuid() t from generate_series(1, :n) i;
set local session_replication_role = replica; -- skips sign-up checks for these made-up rows only
insert into public.families (id, name) select f, 'Load ' || i from lf;
insert into public.parents (id, family_id, display_name) select p, f, 'Load' from lf;
insert into public.teens (id, family_id, nickname, age_band, avatar, consent_at) select t, f, 'Load' || i, 15, 'fox', now() from lf;
insert into public.wallets (teen_id, family_id, free_cash) select t, f, 1000 from lf;
insert into public.nominated_accounts (family_id, account_name, bsb, account_last3) select f, 'Load Test', '062000', '123' from lf;
insert into public.identity_checks (parent_id, family_id, status, method, decided_at) select p, f, 'verified', 'stub_auto', now() from lf;
insert into public.teen_legal (teen_id, family_id, legal_first_name, legal_last_name, date_of_birth, relationship, tfn_choice) select t, f, 'Load', 'Test', current_date - 5200, 'parent', 'not_provided' from lf;
insert into public.credit_ledger (teen_id, family_id, change, reason, source_type, created_at) select t, f, 5, 'load', 'task', now() - make_interval(hours => k) from lf, generate_series(1, 5) k;
set local session_replication_role = origin;
update public.plans set active = false where kind = 'steady';
delete from public.order_lines where order_id in (select id from public.orders where status in ('waiting', 'submitted', 'part_filled'));
delete from public.orders where status in ('waiting', 'submitted', 'part_filled');
insert into public.plans (family_id, teen_id, kind, etf_split, amount, frequency, auto_amount, next_due, active)
  select f, t, 'steady', '{"EX07":60,"EX01":40}', 50, 'weekly', 5000, private.syd_today(), true from lf;
insert into public.orders (id, family_id, teen_id, kind, amount, status, placed_at, placed_by, idempotency_key)
  select gen_random_uuid(), f, t, 'now', 200, 'waiting', now(), p, 'load-' || f from lf;
insert into public.order_lines (order_id, family_id, teen_id, etf_code, amount)
  select o.id, o.family_id, o.teen_id, c.code, 100 from public.orders o, (values ('EX07'), ('EX01')) c(code) where o.idempotency_key like 'load-%';
analyze public.plans; analyze public.orders; analyze public.order_lines; analyze public.wallets; analyze public.teens; analyze public.credit_ledger;

create function pg_temp.drain(p_sql text) returns integer language plpgsql as $f$
declare n integer; s integer := 0;
begin loop execute p_sql into n; s := s + n; exit when n < 200; end loop; return s; end $f$;
create function pg_temp.timed(p_what text, p_sql text) returns text language plpgsql as $f$
declare a timestamptz := clock_timestamp(); n integer; ms numeric;
begin
  execute p_sql into n; ms := extract(epoch from clock_timestamp() - a) * 1000;
  return format('| %s | %s | %s | %s s | %s ms |', current_setting('test.n'), p_what, n, round(ms / 1000, 1), round(ms / greatest(n, 1), 2));
end $f$;
-- The next trading morning, so the market is open.
select set_config('app.now', to_char(d + time '10:01', 'YYYY-MM-DD HH24:MI:SS') || ' Australia/Sydney', true)
  from (select x::date d from generate_series(private.syd_today() + 1, private.syd_today() + 14, interval '1 day') x where private.trading_day(x::date) order by 1 limit 1) z \g /dev/null
select private.ensure_prices() \g /dev/null
select pg_temp.timed('Steady plans, 9 am', $$select pg_temp.drain('select private.steady_tick()')$$);
select pg_temp.timed('Waiting orders, market open', $$select pg_temp.drain('select private.fill_waiting_orders()')$$);
select pg_temp.timed('Weekly summaries, Sunday 6 pm', $$select private.make_weekly_summaries(true)$$);
select '  problems: ' || count(*) || ' ' || coalesce(min(error), '') from private.job_failures where last_at > now() - interval '1 second';
rollback;
SQL
done
