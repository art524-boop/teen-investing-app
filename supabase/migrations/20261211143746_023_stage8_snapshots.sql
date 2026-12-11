-- Migration 023 (Stage 8 B1): one call instead of thirteen (family), eight (investing) and five
-- (reference data). The functions are SECURITY INVOKER: every select below runs under the
-- caller's own row-level security, exactly like the separate calls they replace.

-- Everything the family screens need, for the signed-in parent or teen.
create or replace function public.family_snapshot()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'family', (select jsonb_build_object('family_name', f.family_name, 'parent_name', f.parent_name) from public.my_family() f limit 1),
    'flags', public.my_family_flags(),
    'module_auto_credit', (select module_auto_credit from public.families limit 1),
    'teens', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'nickname', t.nickname, 'age_band', t.age_band, 'avatar', t.avatar,
                         'username', t.username, 'locked_until', t.locked_until, 'unlocked_level', t.unlocked_level, 'created_at', t.created_at)
                         order by t.created_at) from public.teens t), '[]'),
    'tasks', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'teen_id', t.teen_id, 'title', t.title, 'category', t.category,
                         'credits', t.credits, 'repeats', t.repeats, 'proof_type', t.proof_type, 'due_date', t.due_date, 'status', t.status,
                         'reopen_at', t.reopen_at, 'created_at', t.created_at) order by t.created_at) from public.tasks t), '[]'),
    'submissions', coalesce((select jsonb_agg(to_jsonb(s) order by s.submitted_at desc) from (
                         select id, task_id, teen_id, note, submitted_at, decision, reason, credits_given, decided_at
                           from public.task_submissions order by submitted_at desc limit 300) s), '[]'),
    'ideas', coalesce((select jsonb_agg(to_jsonb(i) order by i.created_at desc) from (
                         select id, teen_id, title, credits_asked, status, final_title, final_credits, created_at, decided_at
                           from public.task_ideas order by created_at desc limit 100) i), '[]'),
    'shoutouts', coalesce((select jsonb_agg(to_jsonb(s) order by s.created_at desc) from (
                         select id, teen_id, text, status, reason, credits_given, created_at, decided_at
                           from public.shoutouts order by created_at desc limit 100) s), '[]'),
    'ledger', coalesce((select jsonb_agg(to_jsonb(l) order by l.created_at desc, l.id desc) from (
                         select id, teen_id, change, reason, source_type, created_at
                           from public.credit_ledger order by created_at desc, id desc limit 200) l), '[]'),
    'balances', coalesce((select jsonb_object_agg(b.teen_id, b.balance) from public.teen_balances b), '{}'),
    'progress', coalesce((select jsonb_agg(jsonb_build_object('teen_id', p.teen_id, 'module_id', p.module_id, 'attempts', p.attempts,
                         'best_score', p.best_score, 'last_score', p.last_score, 'passed_at', p.passed_at, 'credit_status', p.credit_status,
                         'credit_reason', p.credit_reason, 'credit_decided_at', p.credit_decided_at, 'updated_at', p.updated_at))
                         from public.module_progress p), '[]'))
$$;

-- Everything the investing screens need. Orders carry their lines (the 200 most recent orders).
create or replace function public.invest_snapshot()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'market', public.market_status(),
    'quotes', coalesce((select jsonb_agg(to_jsonb(q)) from public.etf_quotes() q), '[]'),
    'wallets', coalesce((select jsonb_agg(jsonb_build_object('teen_id', w.teen_id, 'free_cash', w.free_cash, 'steady_cash', w.steady_cash))
                         from public.wallets w), '[]'),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('teen_id', p.teen_id, 'kind', p.kind, 'etf_split', p.etf_split, 'amount', p.amount,
                         'frequency', p.frequency, 'auto_amount', p.auto_amount, 'next_due', p.next_due, 'perk', p.perk, 'active', p.active))
                         from public.plans p), '[]'),
    'orders', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'teen_id', o.teen_id, 'kind', o.kind, 'amount', o.amount,
                         'status', o.status, 'placed_at', o.placed_at, 'filled_at', o.filled_at, 'cancelled_at', o.cancelled_at,
                         'milestone_level', o.milestone_level,
                         'lines', coalesce((select jsonb_agg(jsonb_build_object('order_id', l.order_id, 'etf_code', l.etf_code, 'amount', l.amount,
                                   'units', l.units, 'price', l.price) order by l.etf_code)
                                   from public.order_lines l where l.order_id = o.id), '[]'))
                         order by o.placed_at desc)
                         from (select * from public.orders order by placed_at desc limit 200) o), '[]'),
    'milestones', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'teen_id', m.teen_id, 'level', m.level, 'amount', m.amount,
                         'credits_total', m.credits_total, 'perk', m.perk, 'reached_at', m.reached_at, 'approved_at', m.approved_at,
                         'order_id', m.order_id) order by m.level) from public.milestones m), '[]'),
    'holdings', coalesce((select jsonb_agg(jsonb_build_object('teen_id', h.teen_id, 'etf_code', h.etf_code, 'units', h.units,
                         'invested', h.invested, 'price', h.price, 'value', h.value)) from public.holdings h), '[]'))
$$;

-- Reference data that only changes with a release: learning topics and modules, the ETF list,
-- categories and app settings. Loaded once per app start.
create or replace function public.reference_data()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'topics', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'sort_order', t.sort_order, 'title', t.title, 'unlock_level', t.unlock_level)
                         order by t.sort_order) from public.topics t), '[]'),
    'modules', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'topic_id', m.topic_id, 'sort_order', m.sort_order, 'title', m.title,
                         'minutes', m.minutes, 'key_points', m.key_points, 'credits', m.credits) order by m.topic_id, m.sort_order)
                         from public.modules m), '[]'),
    'etfs', coalesce((select jsonb_agg(jsonb_build_object('code', e.code, 'name', e.name, 'short_name', e.short_name, 'category', e.category,
                         'fee', e.fee, 'risk', e.risk, 'description', e.description) order by e.code) from public.etfs e), '[]'),
    'cats', coalesce((select jsonb_agg(jsonb_build_object('code', c.code, 'title', c.title, 'purpose', c.purpose, 'moves', c.moves,
                         'sort_order', c.sort_order) order by c.sort_order) from public.etf_categories c), '[]'),
    'settings', coalesce((select jsonb_object_agg(s.key, s.value) from public.app_settings s), '{}'))
$$;

revoke all on function public.family_snapshot() from public, anon;
revoke all on function public.invest_snapshot() from public, anon;
revoke all on function public.reference_data() from public, anon;
grant execute on function public.family_snapshot() to authenticated;
grant execute on function public.invest_snapshot() to authenticated;
grant execute on function public.reference_data() to authenticated;
