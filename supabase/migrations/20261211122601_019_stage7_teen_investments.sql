-- Stage 7: teens see everything about their own investments.
--
-- * "Show real values" is retired. Teens always read their own wallet, plans, orders, order lines,
--   holdings, portfolio_history and the dollar figures in month_weather / journey. Still read-only:
--   every money-changing function keeps its parent check, and RLS still limits a teen to their own
--   rows (never a sibling's or another family's).
-- * teens.show_real_values is now ignored. The column stays until the Stage 7 app is live (the
--   Stage 6 app still selects it); migration 020 drops it after the merge.
-- * teen_investments(teen): per fund, everything the "My investments" screen needs.
-- * activity_feed: a teen may call it and gets only their own money items.

-- Who may read a teen's garden and values: their parent (own family), or the teen themselves.
create or replace function private.can_read_teen(p_teen uuid, p_values boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select
    (auth.uid() is null and session_user = 'postgres')
    or (private.is_parent() and exists (select 1 from public.teens t where t.id = p_teen and t.family_id = private.jwt_family_id()))
    or (private.is_teen() and auth.uid() = p_teen)
$$;

-- One SELECT policy per table (as in migration 015), without the "show real values" condition.
drop policy if exists wallets_select on public.wallets;
create policy wallets_select on public.wallets for select to authenticated
  using (((select private.is_parent()) and family_id = (select private.jwt_family_id()))
         or ((select private.is_teen()) and teen_id = (select auth.uid())));
drop policy if exists plans_select on public.plans;
create policy plans_select on public.plans for select to authenticated
  using (((select private.is_parent()) and family_id = (select private.jwt_family_id()))
         or ((select private.is_teen()) and teen_id = (select auth.uid())));
drop policy if exists orders_select on public.orders;
create policy orders_select on public.orders for select to authenticated
  using (((select private.is_parent()) and family_id = (select private.jwt_family_id()))
         or ((select private.is_teen()) and teen_id = (select auth.uid())));
drop policy if exists order_lines_select on public.order_lines;
create policy order_lines_select on public.order_lines for select to authenticated
  using (((select private.is_parent()) and family_id = (select private.jwt_family_id()))
         or ((select private.is_teen()) and teen_id = (select auth.uid())));

drop function if exists private.teen_shows_values();
comment on column public.teens.show_real_values is 'Unused since Stage 7 (teens always see their investments). Dropped by migration 020.';

-- Plant name for an ETF category (v6 FCAT, as drawn in src/lib/garden.ts).
create or replace function private.plant_name(p_category text)
returns text language sql immutable set search_path = '' as $$
  select case p_category when 'au' then 'Wattle' when 'sm' then 'Kangaroo paw' when 'gl' then 'Gum tree'
    when 'em' then 'Banksia' when 'se' then 'Tree fern' when 'pr' then 'Bottlebrush' when 'bo' then 'Saltbush'
    when 'ca' then 'Tussock grass' when 'di' then 'Paperbark' when 'et' then 'Lilly pilly' else 'Plant' end
$$;

-- The Learn module that explains a category best.
create or replace function private.learn_module_for(p_category text)
returns text language sql immutable set search_path = '' as $$
  select case when p_category in ('au', 'sm', 'gl', 'em', 'et') then 'm6'
              when p_category in ('se', 'di') then 'm8'
              else 'm7' end
$$;

-- Everything about a teen's investments, per fund. Parent (own family) or the teen.
create or replace function public.teen_investments(p_teen uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare funds jsonb; tot_v numeric; tot_p numeric; first_d date;
begin
  if not private.can_read_teen(p_teen, true) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  with fl as (select * from private.filled_lines(p_teen)),
       h as (select etf_code, sum(units) u, sum(amount) put_in, min(d) first_d from fl group by etf_code),
       src as (
         select s.etf_code, jsonb_agg(jsonb_build_object('kind', s.kind, 'level', s.level, 'amount', s.amt) order by s.first_at, s.level) sources
           from (select fl.etf_code, fl.kind, o.milestone_level as level, sum(fl.amount) amt, min(o.filled_at) first_at
                   from fl join public.orders o on o.id = fl.order_id
                  group by fl.etf_code, fl.kind, o.milestone_level) s
          group by s.etf_code),
       v0 as (
         select h.*, lp.price, lp.date price_date, round(h.u * lp.price, 2) as value
           from h join public.latest_prices lp on lp.etf_code = h.etf_code),
       v as (select v0.*, sum(v0.value) over () as tot from v0)
  select jsonb_agg(jsonb_build_object(
           'code', e.code, 'name', e.name, 'short_name', e.short_name, 'category', e.category,
           'category_title', c.title, 'plant', private.plant_name(e.category),
           'what', c.purpose, 'moves', c.moves, 'description', e.description, 'fee', e.fee, 'risk', e.risk,
           'units', v.u, 'price', v.price, 'price_date', v.price_date,
           'value', v.value, 'put_in', v.put_in,
           'growth', v.value - v.put_in,
           'growth_pct', case when v.put_in > 0 then round((v.value - v.put_in) / v.put_in * 100, 1) else 0 end,
           'share_pct', case when v.tot > 0 then round(v.value / v.tot * 100, 1) else 0 end,
           'first_bought', v.first_d, 'sources', s.sources,
           'learn_module', private.learn_module_for(e.category)) order by v.value desc, e.code),
         sum(v.value), sum(v.put_in), min(v.first_d)
    into funds, tot_v, tot_p, first_d
    from v join public.etfs e on e.code = v.etf_code
           join public.etf_categories c on c.code = e.category
           left join src s on s.etf_code = v.etf_code;
  return jsonb_build_object(
    'funds', coalesce(funds, '[]'::jsonb),
    'value', coalesce(tot_v, 0), 'put_in', coalesce(tot_p, 0), 'growth', coalesce(tot_v, 0) - coalesce(tot_p, 0),
    'growth_pct', case when coalesce(tot_p, 0) > 0 then round((tot_v - tot_p) / tot_p * 100, 1) else 0 end,
    'first_bought', first_d);
end $$;
revoke all on function public.teen_investments(uuid) from public, anon;
grant execute on function public.teen_investments(uuid) to authenticated;
revoke all on function private.plant_name(text), private.learn_module_for(text) from public, anon, authenticated;

-- Activity: parents as before; a teen sees only their own money items.
create or replace function public.activity_feed(
  p_teen uuid default null, p_kind text default 'all', p_search text default null,
  p_before timestamptz default null, p_limit integer default 40)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_is_teen boolean := private.is_teen();
  v_family uuid := case when private.is_teen() then private.jwt_family_id() else private.require_parent() end;
  v_limit integer := least(greatest(coalesce(p_limit, 40), 1), 100);
  v_q text := nullif(trim(coalesce(p_search, '')), '');
  rows jsonb;
begin
  -- Stage 7: a teen gets a read-only copy of their own money items only.
  if v_is_teen then p_teen := auth.uid(); p_kind := 'money'; end if;
  with names as (
         select id, display_name as n from public.parents where family_id = v_family
         union all select id, nickname from public.teens where family_id = v_family),
       teen_names as (select id, nickname from public.teens where family_id = v_family),
       a as (
         select 'a' || l.id::text as id, l.created_at as at, l.action, l.details,
                coalesce((l.details ->> 'teen_id')::uuid, null) as teen_id,
                l.amount, l.actor
           from public.audit_log l
          where l.family_id = v_family
            and l.action not in ('invest_now', 'order_filled', 'order_cancelled', 'steady_auto_invest')),
       ar as (
         select a.id, a.at, a.teen_id,
                case when a.action in ('practice_money_added', 'steady_deposit', 'steady_plan_saved', 'steady_plan_paused',
                                       'milestone_plan_saved', 'milestone_approved') then 'money'
                     when a.action like 'task%' or a.action like 'shoutout%' or a.action like 'idea%' or a.action = 'milestone_reached' then 'tasks'
                     when a.action like 'module%' or a.action = 'topic_unlocked' then 'learning'
                     else 'account' end as kind,
                case when a.action in ('practice_money_added', 'steady_deposit') then 'deposit'
                     when a.action like 'milestone%' then 'milestone'
                     when a.action like '%plan%' then 'plan'
                     when a.action like 'task%' or a.action like 'idea%' then 'task'
                     when a.action like 'shoutout%' then 'shoutout'
                     when a.action like 'module%' or a.action = 'topic_unlocked' then 'learning'
                     else 'account' end as icon,
                case a.action
                  when 'practice_money_added' then 'Deposit · To wallet'
                  when 'steady_deposit' then 'Deposit · Steady plan'
                  when 'steady_plan_saved' then 'Steady plan saved'
                  when 'steady_plan_paused' then 'Steady plan paused'
                  when 'milestone_plan_saved' then 'Milestone plan saved'
                  when 'milestone_approved' then 'Milestone approved · Level ' || (a.details ->> 'level')
                  when 'milestone_reached' then 'Milestone reached · Level ' || (a.details ->> 'level')
                  when 'task_added' then 'Task added · ' || (a.details ->> 'title')
                  when 'task_edited' then 'Task changed · ' || (a.details ->> 'title')
                  when 'task_archived' then 'Task archived · ' || (a.details ->> 'title')
                  when 'task_restored' then 'Task restored · ' || (a.details ->> 'title')
                  when 'task_approved' then 'Task approved · ' || (a.details ->> 'title')
                  when 'task_not_yet' then 'Not yet · ' || (a.details ->> 'title')
                  when 'shoutout_approved' then 'Shout-out approved'
                  when 'shoutout_not_yet' then 'Shout-out · not this time'
                  when 'idea_approved' then 'Task idea accepted · ' || coalesce(a.details ->> 'title', '')
                  when 'idea_declined' then 'Task idea · not this time'
                  when 'module_credit_auto' then 'Module passed · ' || (a.details ->> 'title')
                  when 'module_credit_approved' then 'Module credits approved · ' || (a.details ->> 'title')
                  when 'module_credit_not_yet' then 'Module credits · not yet · ' || coalesce(a.details ->> 'title', '')
                  when 'module_passed_pending' then 'Module passed · ' || (a.details ->> 'title')
                  when 'topic_unlocked' then 'Topic unlocked · ' || coalesce((select t.title from public.topics t where t.unlock_level = (a.details ->> 'unlocked_level')::int), '')
                  when 'parent_signed_up' then 'Family account created'
                  when 'teen_added' then 'Teen added · ' || coalesce(a.details ->> 'nickname', '')
                  when 'consent_given' then 'Consent given · ' || coalesce(a.details ->> 'nickname', '')
                  when 'invite_created' then 'Invite code made'
                  when 'teen_joined' then 'Teen joined · @' || coalesce(a.details ->> 'username', '')
                  when 'pin_reset' then 'PIN reset'
                  when 'demo_family_created' then 'Demo family created'
                  else initcap(replace(a.action, '_', ' ')) end as title,
                case a.action
                  when 'task_not_yet' then a.details ->> 'reason'
                  when 'shoutout_not_yet' then a.details ->> 'reason'
                  when 'module_passed_pending' then 'Score ' || (a.details ->> 'score') || '/10 · credits waiting for your approval'
                  when 'module_credit_auto' then 'Score ' || (a.details ->> 'score') || '/10'
                  when 'steady_plan_saved' then initcap(coalesce(a.details ->> 'frequency', '')) || ' · auto-invest at ' || private.money_cents((a.details ->> 'auto_amount')::numeric)
                  when 'milestone_plan_saved' then coalesce((select string_agg(k || ' ' || v || '%', ', ') from jsonb_each_text(a.details -> 'split') s(k, v)), '')
                                                     || coalesce(' · perk: ' || (a.details ->> 'perk'), '')
                  when 'milestone_approved' then coalesce((select string_agg(k || ' ' || v || '%', ', ') from jsonb_each_text(a.details -> 'split') s(k, v)), '')
                  else null end as sub,
                case when a.actor is null then 'Automatic' else coalesce((select n from names where names.id = a.actor), 'Someone') end as who,
                case when a.action in ('practice_money_added', 'steady_deposit', 'milestone_approved') and a.amount is not null then private.money_cents(a.amount)
                     when a.action in ('task_approved', 'shoutout_approved', 'module_credit_auto', 'module_credit_approved', 'idea_approved') and a.amount is not null then '+' || a.amount::integer || ' credits'
                     when a.action = 'milestone_reached' then a.details ->> 'credits_total' || ' credits'
                     else null end as amount,
                null::text as status,
                a.details - 'teen_id' as details
           from a),
       o as (
         select 'o' || o.id::text as id, o.placed_at as at, o.teen_id, 'money'::text as kind,
                case o.kind when 'milestone' then 'milestone' else 'buy' end as icon,
                'Buy · ' || case o.kind when 'now' then 'Invest now' when 'steady' then 'Steady plan'
                                        else 'Milestone, Level ' || coalesce(o.milestone_level::text, '') end as title,
                (select string_agg(l.etf_code || ' ' || e.short_name, ', ' order by l.etf_code)
                   from public.order_lines l join public.etfs e on e.code = l.etf_code where l.order_id = o.id) as sub,
                case when o.placed_by is null then 'Automatic' else coalesce((select n from names where names.id = o.placed_by), 'Someone') end as who,
                private.money_cents(o.amount) as amount,
                case o.status when 'filled' then 'Filled' when 'waiting' then 'Waiting' when 'cancelled' then 'Cancelled' else 'Failed' end as status,
                jsonb_build_object('order_id', o.id, 'kind', o.kind, 'placed_at', o.placed_at, 'filled_at', o.filled_at,
                  'cancelled_at', o.cancelled_at, 'amount', o.amount,
                  'lines', (select jsonb_agg(jsonb_build_object('etf_code', l.etf_code, 'name', e.name, 'amount', l.amount,
                                                                'units', l.units, 'price', l.price) order by l.etf_code)
                              from public.order_lines l join public.etfs e on e.code = l.etf_code where l.order_id = o.id)) as details
           from public.orders o
          where o.family_id = v_family),
       allrows as (select * from ar union all select * from o),
       picked as (
         select r.*, (select nickname from teen_names tn where tn.id = r.teen_id) as teen
           from allrows r
          where (p_kind is null or p_kind = 'all' or r.kind = p_kind)
            and (p_teen is null or r.teen_id = p_teen)
            and (p_before is null or r.at < p_before)
            and (v_q is null or (r.title || ' ' || coalesce(r.sub, '') || ' ' || coalesce(r.who, '') || ' ' || coalesce((select nickname from teen_names tn where tn.id = r.teen_id), '') || ' ' || coalesce(r.amount, '')) ilike '%' || v_q || '%')
          order by r.at desc
          limit v_limit + 1)
  select jsonb_agg(jsonb_build_object('id', id, 'at', at, 'kind', kind, 'icon', icon, 'title', title, 'sub', sub,
                                      'who', who, 'teen', teen, 'amount', amount, 'status', status, 'details', details)
                   order by at desc)
    into rows from picked;
  rows := coalesce(rows, '[]'::jsonb);
  return jsonb_build_object(
    'rows', case when jsonb_array_length(rows) > v_limit then rows - v_limit else rows end,
    'next', case when jsonb_array_length(rows) > v_limit then rows -> (v_limit - 1) ->> 'at' end);
end $$;
