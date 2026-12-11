-- Migration 022b: a reopened demo task also clears its old reopen date, then the demo is reset
-- once so the live demo family tells the new story straight away.

create or replace function private.demo_task(p_teen uuid, p_parent uuid, p_days integer, p_title text,
                                             p_decision text default 'approved', p_reason text default null, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare t public.tasks; v_sub uuid; v_sent timestamptz; v_done timestamptz;
begin
  select * into t from public.tasks where teen_id = p_teen and title = p_title;
  if not found then raise exception 'demo task % not found', p_title; end if;
  update public.tasks set status = 'open', reopen_at = null where id = t.id;
  v_sent := private.demo_at(p_days, time '17:40');
  insert into public.task_submissions (task_id, note) values (t.id, coalesce(p_note, case when t.proof_type = 'note' then 'Done!' end))
  returning id into v_sub;
  update public.task_submissions set submitted_at = v_sent where id = v_sub;
  if p_decision = 'pending' then return; end if;
  v_done := private.demo_at(p_days, time '19:15');
  if p_decision = 'approved' then
    update public.task_submissions set decision = 'approved', credits_given = t.credits, decided_at = v_done, decided_by = p_parent where id = v_sub;
    insert into public.credit_ledger (teen_id, change, reason, source_type, source_id)
    values (p_teen, t.credits, 'Task: ' || t.title, 'task', v_sub);
    insert into public.audit_log (family_id, actor, action, amount, details)
    values (t.family_id, p_parent, 'task_approved', t.credits,
            jsonb_build_object('task_id', t.id, 'submission_id', v_sub, 'teen_id', p_teen, 'title', t.title));
    update public.tasks set status = 'done',
           reopen_at = case when repeats = 'weekly' then (date_trunc('week', v_done at time zone 'Australia/Sydney') + interval '7 days') at time zone 'Australia/Sydney' end
     where id = t.id;
  else
    update public.task_submissions set decision = 'not_yet', reason = p_reason, credits_given = 0, decided_at = v_done, decided_by = p_parent where id = v_sub;
    insert into public.audit_log (family_id, actor, action, amount, details)
    values (t.family_id, p_parent, 'task_not_yet', 0,
            jsonb_build_object('task_id', t.id, 'submission_id', v_sub, 'teen_id', p_teen, 'title', t.title, 'reason', p_reason));
    update public.tasks set status = 'open' where id = t.id;
  end if;
end $$;
revoke all on function private.demo_task(uuid, uuid, integer, text, text, text, text) from public, anon, authenticated;
select private.reset_demo();
