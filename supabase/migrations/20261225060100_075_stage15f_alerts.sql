-- Stage 15, improvement round 3: alerts that lead to the right place.
--   1. Money, order and statement alerts open on the teen they are about (before, a family with two
--      teens could land on the other one). A level waiting for approval opens on that approval.
--   2. The three once-a-night jobs were checked like the every-minute ones, so the owner would have been
--      told they were late every night. Their check now allows 26 hours.
--   3. Late and failing jobs are named in plain words.
-- Undo: private.push_parents and push_on_milestone as in 070 and earlier, private.problems_now as in 071.

create or replace function private.push_parents(p_family uuid, p_kind text, p_title text, p_body text, p_body_amount text, p_url text)
returns void language plpgsql security definer set search_path = '' as $$
declare p record; v_url text := p_url; v_ids uuid[]; v_words text := concat_ws(' ', p_title, p_body, p_body_amount);
begin
  -- The teen named in the words. Only when exactly one fits; otherwise the link stays general.
  if p_url ~ '^/parent/(invest/(orders|money|steady)|statements)' and p_url !~ 'teen=' then
    select array_agg(t.id) into v_ids from public.teens t
     where t.family_id = p_family and position(' ' || lower(t.nickname) || ' ' in ' ' || regexp_replace(lower(v_words), '(''s)?[^[:alnum:]]+', ' ', 'g') || ' ') > 0;
    if cardinality(v_ids) = 1 then v_url := p_url || case when p_url ~ '\?' then '&' else '?' end || 'teen=' || v_ids[1]; end if;
  end if;
  for p in select id from public.parents where family_id = p_family loop
    perform private.push_enqueue(p.id, p_family, p_kind, p_title, p_body, p_body_amount, v_url);
  end loop;
exception when others then null;
end $$;
revoke execute on function private.push_parents(uuid, text, text, text, text, text) from public, anon, authenticated;

create or replace function private.push_on_milestone()
returns trigger language plpgsql security definer set search_path = '' as $$
declare nick text;
begin
  select nickname into nick from public.teens where id = new.teen_id;
  if tg_op = 'INSERT' and new.approved_at is null then
    perform private.push_parents(new.family_id, 'milestone', 'Level ' || new.level || ' reached',
                                 nick || ' reached Level ' || new.level || '. Approve it to plant the milestone.',
                                 nick || ' reached Level ' || new.level || '. Approve it to plant ' || private.money_text(new.amount) || '.',
                                 '/parent/invest/milestone?teen=' || new.teen_id);
  elsif tg_op = 'UPDATE' and new.approved_at is not null and old.approved_at is null then
    perform private.push_enqueue(new.teen_id, new.family_id, 'milestone_approved', 'Level ' || new.level || ' approved',
                                 'Your milestone is being planted in your garden.',
                                 private.money_text(new.amount) || ' is being planted in your garden.', '/teen');
  end if;
  return null;
exception when others then return null;
end $$;

insert into private.job_health (job, late_after) values ('distribution_stub', interval '26 hours'), ('birthdays', interval '26 hours'), ('identity', interval '26 hours')
on conflict (job) do update set late_after = excluded.late_after;

create or replace function private.job_words(p_job text)
returns text language sql immutable set search_path = '' as $$
  select coalesce((jsonb_build_object(
    'fees', 'Fee changes', 'prices', 'Fund prices', 'settlements', 'Sale money reaching cash accounts', 'steady', 'Steady plan deposits', 'distributions', 'Payments from funds',
    'distribution_stub', 'Example payments from funds', 'orders', 'Orders', 'payments', 'Deposits and withdrawals', 'closing', 'Closing accounts', 'own_name', 'Accounts moving at 18',
    'signins', 'New log-in checks', 'alerts', 'These checks', 'push', 'Phone notifications', 'statements', 'Monthly statements', 'reconcile', 'The nightly money check',
    'birthdays', 'Birthday notices', 'identity', 'Repeat identity checks')) ->> p_job, initcap(replace(p_job, '_', ' ')))
$$;
revoke execute on function private.job_words(text) from public, anon, authenticated;

create or replace function private.problems_now()
returns table (key text, text text) language plpgsql stable security definer set search_path = '' as $$
declare v_today date := private.syd_today(); n integer;
begin
  return query select 'job:' || j.job || case when j.problem like 'stuck%' then ':stuck' else '' end, private.job_words(j.job) || case
      when j.problem = 'late' then ': running late. Last finished ' || to_char(j.since at time zone 'Australia/Sydney', 'FMDy FMHH12:MI am') || '. It tries again by itself.'
      when j.problem like 'failing%' then ': keeps failing (' || split_part(j.problem, ': ', 2) || '). It needs a fix.'
      else ': some won''t go through (' || split_part(j.problem, ': ', 2) || '). They need a fix.' end from private.job_problems() j;
  select count(*) into n from private.recon_issues where fixed_at is null;
  if n > 0 then return query select 'money', n || ' difference(s) in the daily money check'; end if;
  select count(*) into n from public.app_errors where created_at > now() - interval '1 hour';
  if n >= 20 then return query select 'errors', n || ' app errors in the last hour'; end if;
  select count(*) into n from public.deposits d where d.status = 'failed' and d.failed_at > now() - interval '1 day' and not private.is_test_family(d.family_id);
  if n >= 5 then return query select 'deposits', n || ' payments failed in the last day'; end if;
  select count(*) into n from private.flags where reviewed_at is null and created_at < now() - interval '4 hours';
  if n > 0 then return query select 'flags', n || ' withdrawal(s) waiting for you to look at'; end if;
  select count(*) into n from public.support_cases where kind = 'complaint' and acked_at is null and status <> 'closed' and ack_due <= v_today;
  if n > 0 then return query select 'ack', n || ' complaint(s) to acknowledge today'; end if;
  select count(*) into n from public.support_cases where status <> 'closed' and kind in ('complaint', 'privacy') and due_on <= v_today + 5;
  if n > 0 then return query select 'due', n || ' complaint(s) or data request(s) due within 5 days'; end if;
  select count(*) into n from public.support_cases where status = 'open' and (due_on < v_today or (urgent and created_at < now() - interval '2 hours'));
  if n > 0 then return query select 'help', n || case when n = 1 then ' message' else ' messages' end || ' late or urgent. Open Messages to answer'; end if;
  return query select 'keys:' || p.kind, 'Keys for ' || p.kind || ' run out on ' || p.keys_expire_on from private.providers p where p.keys_expire_on <= v_today + 30;
  begin
    return query execute $q$ select 'slow', count(*) || ' slow kind(s) of request' from extensions.pg_stat_statements where mean_exec_time > 1500 and calls > 50 and query like '%pgrst%' having count(*) > 0 $q$;
  exception when others then null; end;
end $$;
revoke all on function private.problems_now() from public, anon, authenticated;
