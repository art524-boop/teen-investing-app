-- Migration 005 — Stage 3: Learn modules and credits
--
-- Content: topics, modules (key points), questions (prompt + options) and
-- question_answers (correct_index). Teens can read questions and options but
-- NEVER question_answers: grading happens on the server (submit_quiz).
-- Options are stored in a scrambled order, so the stored order gives nothing away.
--
-- Progress: module_attempts (every quiz), module_progress (best score, first pass,
-- credit status), teens.unlocked_level (topics open up as milestones are reached).
-- Credits: 3 on the FIRST pass only — automatically, or after the parent approves.

-- ---------------------------------------------------------------------------
-- Content
-- ---------------------------------------------------------------------------
create table public.topics (
  id           smallint primary key,
  sort_order   smallint not null,
  title        text not null,
  unlock_level smallint not null check (unlock_level >= 0)   -- topic n opens at milestone level n-1
);

create table public.modules (
  id          text primary key,                               -- v6 ids: m1 … m12
  topic_id    smallint not null references public.topics (id),
  sort_order  smallint not null,
  title       text not null,
  minutes     smallint not null,
  key_points  text[] not null,
  credits     smallint not null default 3
);
create index modules_topic on public.modules (topic_id, sort_order);

create table public.questions (
  id         text primary key,                                -- m1-q01 …
  module_id  text not null references public.modules (id),
  sort_order smallint not null,
  prompt     text not null,
  options    text[] not null check (array_length(options, 1) between 2 and 6)
);
create index questions_module on public.questions (module_id, sort_order);

-- Correct answers live apart from the questions. No grants to anon/authenticated.
create table public.question_answers (
  question_id   text primary key references public.questions (id) on delete cascade,
  correct_index smallint not null check (correct_index >= 0)
);

-- ---------------------------------------------------------------------------
-- Progress
-- ---------------------------------------------------------------------------
alter table public.teens add column unlocked_level smallint not null default 0 check (unlocked_level >= 0);

create table public.module_attempts (
  id         uuid primary key default gen_random_uuid(),
  teen_id    uuid not null references public.teens (id) on delete cascade,
  family_id  uuid not null references public.families (id) on delete cascade,
  module_id  text not null references public.modules (id),
  score      smallint not null check (score between 0 and 10),
  answers    jsonb not null,
  created_at timestamptz not null default now()
);
create index module_attempts_teen on public.module_attempts (teen_id, module_id, created_at desc);
create index module_attempts_family on public.module_attempts (family_id);

create table public.module_progress (
  id                uuid not null default gen_random_uuid() unique,   -- ledger source_id
  teen_id           uuid not null references public.teens (id) on delete cascade,
  module_id         text not null references public.modules (id),
  family_id         uuid not null references public.families (id) on delete cascade,
  attempts          integer not null default 0,
  best_score        smallint not null default 0,
  last_score        smallint,
  passed_at         timestamptz,
  credit_status     text not null default 'none' check (credit_status in ('none', 'pending', 'given', 'not_yet')),
  credit_reason     text check (char_length(credit_reason) <= 200),
  credit_decided_at timestamptz,
  updated_at        timestamptz not null default now(),
  primary key (teen_id, module_id)
);
create index module_progress_family on public.module_progress (family_id);

create trigger module_attempts_family before insert on public.module_attempts
  for each row execute function private.set_family_from_teen();
create trigger module_progress_family before insert on public.module_progress
  for each row execute function private.set_family_from_teen();

-- ---------------------------------------------------------------------------
-- RLS and privileges
-- ---------------------------------------------------------------------------
alter table public.topics enable row level security;
alter table public.modules enable row level security;
alter table public.questions enable row level security;
alter table public.question_answers enable row level security;
alter table public.module_attempts enable row level security;
alter table public.module_progress enable row level security;

revoke all on public.topics, public.modules, public.questions, public.question_answers,
              public.module_attempts, public.module_progress from anon, authenticated;
grant select on public.topics, public.modules, public.questions to authenticated;
grant select on public.module_attempts, public.module_progress to authenticated;
-- question_answers: nothing for authenticated. Server functions read it as the owner.
grant select, insert, update on public.module_attempts, public.module_progress to service_role;
grant select on public.topics, public.modules, public.questions, public.question_answers to service_role;

-- Content is the same for every signed-in family member.
create policy topics_read on public.topics for select to authenticated
  using ((select private.is_parent()) or (select private.is_teen()));
create policy modules_read on public.modules for select to authenticated
  using ((select private.is_parent()) or (select private.is_teen()));
create policy questions_read on public.questions for select to authenticated
  using ((select private.is_parent()) or (select private.is_teen()));

create policy attempts_select_parent on public.module_attempts for select to authenticated
  using ((select private.is_parent()) and family_id = (select private.jwt_family_id()));
create policy attempts_select_teen on public.module_attempts for select to authenticated
  using ((select private.is_teen()) and teen_id = (select auth.uid()));
create policy progress_select_parent on public.module_progress for select to authenticated
  using ((select private.is_parent()) and family_id = (select private.jwt_family_id()));
create policy progress_select_teen on public.module_progress for select to authenticated
  using ((select private.is_teen()) and teen_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Quiz functions (teen)
-- ---------------------------------------------------------------------------
create or replace function private.require_teen()
returns uuid language plpgsql stable set search_path = '' as $$
begin
  if not private.is_teen() then
    raise exception 'Only a teen can take a quiz.' using errcode = '42501';
  end if;
  return auth.uid();
end $$;

-- The module must be in a topic this teen has unlocked.
create or replace function private.check_module_open(
  p_teen uuid, p_module text,
  out id text, out title text, out credits smallint, out family_id uuid)
language plpgsql stable set search_path = '' as $$
declare
  v_unlock smallint;
  v_level smallint;
begin
  select m.id, m.title, m.credits, t.unlock_level, te.unlocked_level, te.family_id
    into id, title, credits, v_unlock, v_level, family_id
    from public.modules m
    join public.topics t on t.id = m.topic_id
    join public.teens te on te.id = p_teen
   where m.id = p_module;
  if not found then raise exception 'That module was not found.'; end if;
  if v_unlock > v_level then
    raise exception 'This topic is locked. It unlocks at milestone %.', v_unlock using errcode = '42501';
  end if;
end $$;

-- 10 questions in a new random order, each with its options in a new random order.
-- No answers. Each option carries its stored index ("i"), which submit_quiz grades.
create or replace function public.start_quiz(p_module text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_teen uuid := private.require_teen();
  m record;
begin
  select * into m from private.check_module_open(v_teen, p_module);
  return jsonb_build_object(
    'module_id', p_module,
    'questions', (
      select jsonb_agg(jsonb_build_object(
               'id', q.id,
               'prompt', q.prompt,
               'options', (select jsonb_agg(jsonb_build_object('i', o.ord - 1, 'text', o.txt) order by random())
                             from unnest(q.options) with ordinality as o(txt, ord)))
             order by random())
        from public.questions q
       where q.module_id = p_module));
end $$;

-- Grades on the server. answers = {"<question id>": <option index i>, …} for all 10.
create or replace function public.submit_quiz(p_module text, p_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_teen uuid := private.require_teen();
  m record;
  p record;
  v_auto boolean;
  v_score integer := 0;
  v_total integer;
  v_answered integer;
  v_passed boolean;
  v_first boolean := false;
  v_status text;
  v_results jsonb;
begin
  select * into m from private.check_module_open(v_teen, p_module);
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then
    raise exception 'Answers are missing.';
  end if;

  select count(*), count(*) filter (where p_answers ? q.id and jsonb_typeof(p_answers -> q.id) = 'number')
    into v_total, v_answered
    from public.questions q where q.module_id = p_module;
  if v_answered < v_total then
    raise exception 'Answer all % questions before submitting.', v_total;
  end if;

  select count(*) filter (where (p_answers ->> q.id)::int = a.correct_index)
    into v_score
    from public.questions q join public.question_answers a on a.question_id = q.id
   where q.module_id = p_module;
  v_passed := v_score >= 8;

  insert into public.module_attempts (teen_id, module_id, score, answers)
  values (v_teen, p_module, v_score, p_answers);

  -- One progress row per teen and module, locked so a double-submit can't pay twice.
  insert into public.module_progress (teen_id, module_id) values (v_teen, p_module)
  on conflict (teen_id, module_id) do nothing;
  select * into p from public.module_progress where teen_id = v_teen and module_id = p_module for update;
  select module_auto_credit into v_auto from public.families where id = m.family_id;

  v_status := p.credit_status;
  if v_passed and p.passed_at is null then
    v_first := true;
    if v_auto then
      insert into public.credit_ledger (teen_id, change, reason, source_type, source_id)
      values (v_teen, m.credits, 'Module: ' || m.title, 'module', p.id)
      on conflict do nothing;
      v_status := 'given';
      insert into public.audit_log (family_id, actor, action, amount, details)
      values (m.family_id, v_teen, 'module_credit_auto', m.credits,
              jsonb_build_object('teen_id', v_teen, 'module_id', p_module, 'title', m.title, 'score', v_score));
    else
      v_status := 'pending';
      insert into public.audit_log (family_id, actor, action, amount, details)
      values (m.family_id, v_teen, 'module_passed_pending', 0,
              jsonb_build_object('teen_id', v_teen, 'module_id', p_module, 'title', m.title, 'score', v_score));
    end if;
  elsif v_passed and p.credit_status = 'not_yet' then
    v_status := 'pending'; -- passed again after a "Not yet": back to the parent
  end if;

  update public.module_progress
     set attempts = attempts + 1,
         best_score = greatest(best_score, v_score),
         last_score = v_score,
         passed_at = case when v_passed and passed_at is null then now() else passed_at end,
         credit_status = v_status,
         credit_reason = case when v_status = 'pending' and credit_status = 'not_yet' then null else credit_reason end,
         updated_at = now()
   where teen_id = v_teen and module_id = p_module;

  -- Per question: right or not. The correct answer is only revealed on a pass (as v6).
  select jsonb_agg(jsonb_build_object(
           'id', q.id,
           'prompt', q.prompt,
           'your_answer', q.options[(p_answers ->> q.id)::int + 1],
           'right', (p_answers ->> q.id)::int = a.correct_index,
           'correct_answer', case when v_passed then q.options[a.correct_index + 1] end)
         order by q.sort_order)
    into v_results
    from public.questions q join public.question_answers a on a.question_id = q.id
   where q.module_id = p_module;

  return jsonb_build_object(
    'score', v_score, 'out_of', v_total, 'passed', v_passed, 'first_pass', v_first,
    'credit_status', v_status, 'credits', case when v_first and v_auto then m.credits else 0 end,
    'results', v_results);
end $$;

-- ---------------------------------------------------------------------------
-- Parent decision on a pending module credit
-- ---------------------------------------------------------------------------
create or replace function public.decide_module_credit(p_teen uuid, p_module text, p_decision text, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid := private.require_parent();
  p record;
  v_title text;
  v_credits integer;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if p_decision not in ('approve', 'not_yet') then raise exception 'Unknown decision.'; end if;
  select * into p from public.module_progress
   where teen_id = p_teen and module_id = p_module and family_id = v_family for update;
  if not found then raise exception 'That item was not found.'; end if;
  if p.credit_status <> 'pending' then
    return jsonb_build_object('ok', true, 'already_decided', true, 'credit_status', p.credit_status);
  end if;
  select title, credits into v_title, v_credits from public.modules where id = p_module;

  if p_decision = 'approve' then
    insert into public.credit_ledger (teen_id, change, reason, source_type, source_id)
    values (p_teen, v_credits, 'Module: ' || v_title, 'module', p.id)
    on conflict do nothing;
    update public.module_progress
       set credit_status = 'given', credit_reason = null, credit_decided_at = now(), updated_at = now()
     where teen_id = p_teen and module_id = p_module;
    insert into public.audit_log (family_id, actor, action, amount, details)
    values (v_family, auth.uid(), 'module_credit_approved', v_credits,
            jsonb_build_object('teen_id', p_teen, 'module_id', p_module, 'title', v_title));
  else
    v_reason := coalesce(v_reason, 'Let''s go over it together first.');
    update public.module_progress
       set credit_status = 'not_yet', credit_reason = left(v_reason, 200), credit_decided_at = now(), updated_at = now()
     where teen_id = p_teen and module_id = p_module;
    insert into public.audit_log (family_id, actor, action, amount, details)
    values (v_family, auth.uid(), 'module_credit_not_yet', 0,
            jsonb_build_object('teen_id', p_teen, 'module_id', p_module, 'title', v_title, 'reason', v_reason));
  end if;
  return jsonb_build_object('ok', true, 'already_decided', false);
end $$;

-- ---------------------------------------------------------------------------
-- Server only: open the next topic (Stage 4's milestone approval will call this).
-- ---------------------------------------------------------------------------
create or replace function public.unlock_next_topic(p_teen uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_level integer;
  v_family uuid;
  v_max integer;
begin
  select max(unlock_level) into v_max from public.topics;
  update public.teens set unlocked_level = least(unlocked_level + 1, v_max)
   where id = p_teen
   returning unlocked_level, family_id into v_level, v_family;
  if not found then raise exception 'Teen not found'; end if;
  insert into public.audit_log (family_id, actor, action, amount, details)
  values (v_family, coalesce(auth.uid(), p_teen), 'topic_unlocked', null,
          jsonb_build_object('teen_id', p_teen, 'unlocked_level', v_level));
  return v_level;
end $$;

revoke all on function public.start_quiz(text), public.submit_quiz(text, jsonb),
  public.decide_module_credit(uuid, text, text, text), public.unlock_next_topic(uuid) from public, anon;
grant execute on function public.start_quiz(text), public.submit_quiz(text, jsonb),
  public.decide_module_credit(uuid, text, text, text) to authenticated;
revoke execute on function public.unlock_next_topic(uuid) from authenticated;
grant execute on function public.unlock_next_topic(uuid) to service_role;
revoke all on function private.require_teen(), private.check_module_open(uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Realtime: progress (passes, pending credits, decisions) and topic unlocks.
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table public.module_progress, public.teens;
