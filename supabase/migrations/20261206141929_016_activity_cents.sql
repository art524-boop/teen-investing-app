-- Stage 6: the Activity feed shows money with cents ($500.00), like the rest of the app.
create or replace function private.money_cents(p numeric)
returns text language sql immutable set search_path = '' as $$
  select '$' || to_char(p, 'FM999,999,999,990.00')
$$;

create or replace function public.activity_feed(
  p_teen uuid default null, p_kind text default 'all', p_search text default null,
  p_before timestamptz default null, p_limit integer default 40)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_family uuid := private.require_parent();
  v_limit integer := least(greatest(coalesce(p_limit, 40), 1), 100);
  v_q text := nullif(trim(coalesce(p_search, '')), '');
  rows jsonb;
begin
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
