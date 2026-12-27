-- Stage 16: six courses, for teens and for parents.
--
-- Each course has five lessons, two scenarios and a case study. They live beside the twelve older modules:
-- `course` is empty on an old module, and the app that is live before this one never sees a new row
-- (reference_data leaves them out). A teen's progress, credits and approvals use the tables they always did.
--   · A course opens when the one before it is finished. Nothing that was open closes: topics opened by
--     milestones approved before today stay open, and finishing a topic's old lessons still counts.
--   · A lesson passes at 8 of 10 with at least one stretch question right; a case at 5 of 6. Scenarios have
--     no score and no credits. The first pass of a lesson or case gives the family's lesson credits.
--   · The server draws and marks every question. The first answer to each is the one that counts.
--   · Parents take the same lessons. Their results are their own, and earn nothing.

alter table public.modules add column if not exists course smallint check (course between 1 and 6),
  add column if not exists kind text not null default 'lesson' check (kind in ('lesson', 'scenario', 'case')),
  add column if not exists mix smallint[]; -- how many warm-up, core and stretch questions a check draws
alter table public.questions add column if not exists unit text, -- set when the answer is a number to type: '$' or a word
  add column if not exists label text;
alter table public.question_answers add column if not exists num numeric, add column if not exists tol numeric;

-- From this moment a milestone no longer opens a course.
insert into public.app_settings (key, value, note) values ('courses_since', floor(extract(epoch from now())), 'When courses began to open by finishing the one before, in seconds since 1970. Topics opened by milestones approved before then stay open.') on conflict (key) do nothing;

/* ------------------------------------------------------------------ progress */

-- When a topic was finished: by its old modules, or by the new course's lessons and case (its scenarios
-- are extra). Whichever came first.
create or replace function private.course_done_at(p_teen uuid, p_topic integer)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select min(d) from (
    select case when bool_and(mp.passed_at is not null) then max(mp.passed_at) end d
      from public.modules mo left join public.module_progress mp on mp.module_id = mo.id and mp.teen_id = p_teen
     where mo.topic_id = p_topic and mo.kind <> 'scenario'
     group by mo.course is null) x
$$;

-- The level a teen's milestones had opened when courses took over.
create or replace function private.learn_level(p_teen uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select least(t.unlocked_level, (select count(*) from public.milestones m where m.teen_id = t.id and m.approved_at < to_timestamp(private.setting('courses_since'))))::integer
    from public.teens t where t.id = p_teen
$$;

create or replace function private.course_open(p_teen uuid, p_course integer)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_course = 1
    or exists (select 1 from public.topics t where t.sort_order = p_course and t.unlock_level <= private.learn_level(p_teen))
    or exists (select 1 from public.topics t where t.sort_order = p_course - 1 and private.course_done_at(p_teen, t.id) is not null)
$$;

-- The old quiz calls answer for old modules only.
do $$
declare v text := pg_get_functiondef('private.check_module_open(uuid, text)'::regprocedure); w text;
begin
  w := replace(v, 'where m.id = p_module;', 'where m.id = p_module and m.course is null;');
  if w = v then raise exception 'check_module_open has changed'; end if;
  execute w;
end $$;

-- A parent's own results. The family sees which lessons a parent has passed; the score stays theirs.
create table if not exists public.parent_lessons (
  parent_id uuid not null references public.parents (id) on delete cascade,
  module_id text not null references public.modules (id),
  family_id uuid not null references public.families (id) on delete cascade,
  attempts integer not null default 0,
  best_score smallint not null default 0,
  passed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (parent_id, module_id)
);
create index if not exists parent_lessons_family on public.parent_lessons (family_id);
create index if not exists parent_lessons_module on public.parent_lessons (module_id);
alter table public.parent_lessons enable row level security;
create policy parent_lessons_read on public.parent_lessons for select to authenticated
  using (((select private.is_parent()) or (select private.is_teen())) and family_id = (select private.jwt_family_id()));
revoke all on public.parent_lessons from anon, authenticated;
grant select (parent_id, module_id, family_id, passed_at) on public.parent_lessons to authenticated;

-- Something a teen wants to talk about: a lesson explained back in a sentence, or a money question.
create table if not exists public.talks (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  teen_id uuid not null references public.teens (id) on delete cascade,
  kind text not null check (kind in ('explain', 'question')),
  ref text not null check (char_length(ref) between 1 and 60), -- the lesson, or the question's own name
  title text not null check (char_length(title) between 1 and 160),
  body text check (char_length(body) between 1 and 300),
  created_at timestamptz not null default now(),
  seen_at timestamptz,
  unique (teen_id, kind, ref)
);
create index if not exists talks_family on public.talks (family_id, created_at desc);
alter table public.talks enable row level security;
create policy talks_read on public.talks for select to authenticated
  using (((select private.is_parent()) and family_id = (select private.jwt_family_id())) or ((select private.is_teen()) and teen_id = (select auth.uid())));
revoke all on public.talks from anon, authenticated;
grant select on public.talks to authenticated;
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.talks;
  end if;
exception when duplicate_object then null; end $$;

/* ------------------------------------------------------------------ the check */

-- A lesson the caller may take: any for a parent, an open course for a teen.
create or replace function private.lesson_for(p_lesson text)
returns public.modules language plpgsql stable security definer set search_path = '' as $$
declare m public.modules;
begin
  if not private.is_parent() then perform private.require_teen(); end if;
  select * into m from public.modules where id = p_lesson and course is not null;
  if not found then raise exception 'That lesson was not found.'; end if;
  if private.is_teen() and not private.course_open(auth.uid(), m.course) then
    raise exception 'This course opens when you finish the one before it.' using errcode = '42501', hint = 'course_locked';
  end if;
  return m;
end $$;

-- The questions for one go: warm-ups first, stretch last. Ones the learner hasn't just had come first.
create or replace function private.draw_lesson(p_teen uuid, p_lesson text)
returns text[] language sql volatile security definer set search_path = '' as $$
  with m as (select * from public.modules where id = p_lesson),
  q as (
    select q.id, q.level, q.sort_order,
           row_number() over (partition by q.level order by (q.id = any (coalesce((select s.questions from private.quiz_seen s where s.teen_id = p_teen and s.module_id = p_lesson), '{}'))), random()) n
      from public.questions q where q.module_id = p_lesson)
  select case when (select mix from m) is null then array_agg(q.id order by q.sort_order)
              else array_agg(q.id order by q.level, random()) filter (where q.n <= (select mix[q.level] from m)) end
    from q
$$;

-- Right or not, the right answer in words, and why. Numbers are read as typed: "$1,040" and "1040" are the same.
create or replace function private.mark_answer(p_question text, p_answer text, out is_right boolean, out answer text, out why text)
language plpgsql stable security definer set search_path = '' as $$
declare q record; v text := regexp_replace(coalesce(p_answer, ''), '[^0-9.]', '', 'g');
begin
  select qu.options, qu.unit, a.correct_index, a.why as w, a.num, a.tol into q
    from public.questions qu join public.question_answers a on a.question_id = qu.id where qu.id = p_question;
  if not found then raise exception 'That question was not found.'; end if;
  why := q.w;
  if q.unit is not null then
    if v !~ '^(\d{1,12}(\.\d{0,6})?|\.\d{1,6})$' then raise exception 'Type a number first.' using hint = 'not_a_number'; end if;
    is_right := abs(v::numeric - q.num) <= coalesce(q.tol, 0.5);
    answer := case when q.unit = '$' then '$' || to_char(q.num, case when q.num = trunc(q.num) then 'FM999,999,990' else 'FM999,999,990.00' end)
                   else trim_scale(q.num)::text || ' ' || q.unit end;
  else
    if not (p_answer = any (q.options)) then raise exception 'Pick one of the answers.'; end if;
    answer := q.options[q.correct_index + 1];
    is_right := p_answer = answer;
  end if;
end $$;

-- Questions as the screen gets them: no answers, choices shuffled unless they are numbers in order.
create or replace function private.show_questions(p_ids text[])
returns jsonb language sql volatile security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'prompt', q.prompt, 'level', q.level, 'label', q.label, 'unit', q.unit,
           'options', case when q.unit is null then (
              select jsonb_agg(o.txt order by case when q.options[1] ~ '^(\d|About|\$)' then o.ord::double precision else random() end)
                from unnest(q.options) with ordinality o(txt, ord)) end) order by x.ord), '[]')
    from unnest(p_ids) with ordinality x(id, ord) join public.questions q on q.id = x.id
$$;

create or replace function private.lesson_pass_mark(m public.modules)
returns integer language sql immutable set search_path = '' as $$ select case when m.kind = 'case' then 5 else 8 end $$;

/** Start a check, or carry on with the one that was left. */
create or replace function public.lesson_start(p_lesson text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.modules := private.lesson_for(p_lesson); r private.quiz_runs; v_ids text[]; v_checked jsonb := '{}';
begin
  if m.kind = 'scenario' then raise exception 'A scenario has no check.'; end if;
  if private.is_teen() then
    insert into private.quiz_runs (teen_id, module_id, questions) values (auth.uid(), m.id, private.draw_lesson(auth.uid(), m.id)) on conflict do nothing;
    select * into r from private.quiz_runs where teen_id = auth.uid() and module_id = m.id;
    v_ids := r.questions;
    select coalesce(jsonb_object_agg(c.key, jsonb_build_object('yours', c.value, 'right', k.is_right, 'answer', k.answer, 'why', k.why)), '{}') into v_checked
      from jsonb_each_text(r.checked) c cross join lateral private.mark_answer(c.key, c.value) k;
  else
    v_ids := private.draw_lesson(null, m.id);
  end if;
  return jsonb_build_object('lesson', m.id, 'pass', private.lesson_pass_mark(m), 'questions', private.show_questions(v_ids), 'checked', v_checked);
end $$;

/** Mark one answer. For a teen it is written down: the first answer is the one that counts. */
create or replace function public.lesson_check(p_lesson text, p_question text, p_answer text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.modules := private.lesson_for(p_lesson); r private.quiz_runs; v text := left(p_answer, 300); k record;
begin
  if private.is_teen() then
    select * into r from private.quiz_runs where teen_id = auth.uid() and module_id = m.id for update;
    if not found or not (p_question = any (r.questions)) then
      raise exception 'This check was finished on another phone. Open the lesson again.' using hint = 'quiz_over';
    end if;
    v := coalesce(r.checked ->> p_question, v);
  elsif not exists (select 1 from public.questions where id = p_question and module_id = m.id) then
    raise exception 'That question is not in this lesson.';
  end if;
  select * into k from private.mark_answer(p_question, v);
  if private.is_teen() and not (r.checked ? p_question) then
    update private.quiz_runs set checked = checked || jsonb_build_object(p_question, v) where teen_id = auth.uid() and module_id = m.id;
  end if;
  return jsonb_build_object('question', p_question, 'yours', v, 'right', k.is_right, 'answer', k.answer, 'why', k.why);
end $$;

/** Finish the check. A teen's answers are the ones already marked; a parent sends theirs along. */
create or replace function public.lesson_finish(p_lesson text, p_answers jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  m public.modules := private.lesson_for(p_lesson); r private.quiz_runs; p public.module_progress; f public.families;
  v_me uuid := auth.uid(); v_score integer; v_hard integer; v_total integer; v_pass boolean; v_first boolean := false; v_status text := 'none'; v_out jsonb; v_done boolean; v_was boolean;
begin
  if not private.is_teen() then
    select count(*) filter (where k.is_right), count(*) filter (where k.is_right and q.level = 3), count(*) into v_score, v_hard, v_total
      from jsonb_each_text(coalesce(p_answers, '{}')) a join public.questions q on q.id = a.key and q.module_id = m.id cross join lateral private.mark_answer(a.key, a.value) k;
    if v_total < (case when m.kind = 'case' then 6 else 10 end) then raise exception 'Answer every question first.'; end if;
    v_pass := v_score >= private.lesson_pass_mark(m) and (m.kind = 'case' or v_hard > 0);
    insert into public.parent_lessons as l (parent_id, module_id, family_id, attempts, best_score, passed_at)
      values (v_me, m.id, private.jwt_family_id(), 1, v_score, case when v_pass then now() end)
      on conflict (parent_id, module_id) do update set attempts = l.attempts + 1, best_score = greatest(l.best_score, excluded.best_score), passed_at = coalesce(l.passed_at, excluded.passed_at), updated_at = now();
    return jsonb_build_object('score', v_score, 'out_of', v_total, 'passed', v_pass, 'hard', v_hard, 'first_pass', false, 'credit_status', 'none', 'credits', 0, 'course_done', false);
  end if;

  perform pg_advisory_xact_lock(hashtextextended('quiz:' || v_me || m.id, 0)); -- a second tap waits and gets the same answer
  select * into r from private.quiz_runs where teen_id = v_me and module_id = m.id for update;
  if not found then
    select s.result into v_out from private.quiz_seen s where s.teen_id = v_me and s.module_id = m.id;
    if v_out is not null then return v_out; end if;
    raise exception 'This check was already finished. Open the lesson to start a new one.' using hint = 'quiz_over';
  end if;
  v_total := cardinality(r.questions);
  if (select count(*) from unnest(r.questions) q where r.checked ? q) < v_total then raise exception 'Answer every question first.' using hint = 'unanswered'; end if;
  select count(*) filter (where k.is_right), count(*) filter (where k.is_right and q.level = 3) into v_score, v_hard
    from unnest(r.questions) i join public.questions q on q.id = i cross join lateral private.mark_answer(i, r.checked ->> i) k;
  v_pass := v_score >= private.lesson_pass_mark(m) and (m.kind = 'case' or v_hard > 0);
  v_was := private.course_done_at(v_me, m.topic_id) is not null;

  delete from private.quiz_runs where teen_id = v_me and module_id = m.id;
  insert into public.module_attempts (teen_id, module_id, score, answers) values (v_me, m.id, v_score, r.checked);
  insert into public.module_progress (teen_id, module_id) values (v_me, m.id) on conflict (teen_id, module_id) do nothing;
  select * into p from public.module_progress where teen_id = v_me and module_id = m.id for update;
  select * into f from public.families where id = p.family_id;
  v_status := p.credit_status;
  if v_pass and p.passed_at is null then
    v_first := true;
    v_status := case when f.module_auto_credit then 'given' else 'pending' end;
    if f.module_auto_credit then
      insert into public.credit_ledger (teen_id, change, reason, source_type, source_id) values (v_me, f.lesson_credits, 'Lesson: ' || m.title, 'module', p.id) on conflict do nothing;
    end if;
    insert into public.audit_log (family_id, actor, action, amount, details)
      values (f.id, v_me, case when f.module_auto_credit then 'module_credit_auto' else 'module_passed_pending' end, case when f.module_auto_credit then f.lesson_credits else 0 end,
              jsonb_build_object('teen_id', v_me, 'module_id', m.id, 'title', m.title, 'score', v_score, 'out_of', v_total));
  elsif v_pass and p.credit_status = 'not_yet' then
    v_status := 'pending'; -- passed again after a "Not yet": back to the parent
  end if;
  update public.module_progress
     set attempts = attempts + 1, best_score = greatest(best_score, v_score), last_score = v_score,
         passed_at = case when v_pass then coalesce(passed_at, now()) else passed_at end,
         credits = case when v_first then f.lesson_credits else credits end, credit_status = v_status,
         credit_reason = case when v_status = 'pending' and credit_status = 'not_yet' then null else credit_reason end, updated_at = now()
   where teen_id = v_me and module_id = m.id;
  v_done := v_pass and not v_was and private.course_done_at(v_me, m.topic_id) is not null;
  v_out := jsonb_build_object('score', v_score, 'out_of', v_total, 'passed', v_pass, 'hard', v_hard, 'first_pass', v_first, 'credit_status', v_status,
             'credits', case when v_first and v_status = 'given' then f.lesson_credits else 0 end, 'course_done', v_done);
  insert into private.quiz_seen (teen_id, module_id, questions, result) values (v_me, m.id, r.questions, v_out)
    on conflict (teen_id, module_id) do update set questions = excluded.questions, result = excluded.result;
  return v_out;
end $$;

/** A scenario was played to an ending. No score, no credits. */
create or replace function public.scenario_played(p_lesson text)
returns void language plpgsql security definer set search_path = '' as $$
declare m public.modules := private.lesson_for(p_lesson);
begin
  if m.kind <> 'scenario' then raise exception 'That is not a scenario.'; end if;
  if private.is_teen() then
    insert into public.module_progress as p (teen_id, module_id, attempts, passed_at) values (auth.uid(), m.id, 1, now())
      on conflict (teen_id, module_id) do update set attempts = p.attempts + 1, passed_at = coalesce(p.passed_at, now()), updated_at = now();
  else
    insert into public.parent_lessons as l (parent_id, module_id, family_id, attempts, passed_at) values (auth.uid(), m.id, private.jwt_family_id(), 1, now())
      on conflict (parent_id, module_id) do update set attempts = l.attempts + 1, updated_at = now();
  end if;
end $$;

/* ------------------------------------------------------------------ "Still got it?" */

-- Lessons the caller has passed.
create or replace function private.passed_lessons()
returns setof text language sql stable security definer set search_path = '' as $$
  select m.id from public.modules m where m.course is not null and m.kind = 'lesson'
     and (exists (select 1 from public.module_progress p where p.teen_id = auth.uid() and p.module_id = m.id and p.passed_at is not null)
       or exists (select 1 from public.parent_lessons l where l.parent_id = auth.uid() and l.module_id = m.id and l.passed_at is not null))
$$;
/** Three questions from lessons already passed. Nothing is scored or kept. */
create or replace function public.recall_start()
returns jsonb language sql volatile security definer set search_path = '' as $$
  select private.show_questions((select array_agg(id) from (
    select q.id from public.questions q where q.module_id in (select private.passed_lessons()) and q.level < 3 order by random() limit 3) x))
$$;
create or replace function public.recall_check(p_question text, p_answer text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare k record; v_lesson text;
begin
  select module_id into v_lesson from public.questions where id = p_question and module_id in (select private.passed_lessons());
  if not found then raise exception 'That question is from a lesson you haven''t passed yet.'; end if;
  select * into k from private.mark_answer(p_question, left(p_answer, 300));
  return jsonb_build_object('question', p_question, 'yours', p_answer, 'right', k.is_right, 'answer', k.answer, 'why', k.why, 'lesson', v_lesson);
end $$;

/* ------------------------------------------------------------------ talking about it */

/** A teen sends their parent one thing to talk about: a passed lesson in their own words, or a money question.
 *  Words that may be about the teen's safety are never passed on: the parent may be who it's about. */
create or replace function public.send_talk(p_kind text, p_ref text, p_title text default null, p_body text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_teen uuid := private.require_teen(); v_family uuid; v_title text := left(btrim(coalesce(p_title, '')), 160); v_body text := nullif(btrim(coalesce(p_body, '')), ''); t public.talks; v_nick text;
begin
  if private.sounds_unsafe(concat_ws(' ', p_ref, p_title, p_body)) then
    raise exception 'We didn’t send this, so nobody has seen it. If something’s wrong, open Help and choose “I don’t feel safe”. Kids Helpline is free, day and night: 1800 55 1800.';
  end if;
  select family_id, nickname into v_family, v_nick from public.teens where id = v_teen;
  if p_kind = 'explain' then
    select title into v_title from public.modules where id = p_ref and course is not null
       and exists (select 1 from public.module_progress p where p.teen_id = v_teen and p.module_id = p_ref and p.passed_at is not null);
    if v_title is null then raise exception 'Pass the lesson first, then explain it.'; end if;
    if v_body is null then raise exception 'Write a sentence first.'; end if;
  elsif p_kind <> 'question' or v_title = '' then raise exception 'Choose something to send.';
  end if;
  if char_length(v_body) > 300 then raise exception 'Keep it under 300 letters.'; end if;
  if (select count(*) from public.talks where teen_id = v_teen and created_at > now() - interval '1 day') >= 20 then raise exception 'That’s a lot for one day. Try again tomorrow.'; end if;
  insert into public.talks as x (family_id, teen_id, kind, ref, title, body) values (v_family, v_teen, p_kind, left(p_ref, 60), v_title, v_body)
    on conflict (teen_id, kind, ref) do update set title = excluded.title, body = excluded.body, created_at = now(), seen_at = null
    returning * into t;
  perform private.push_parents(v_family, 'shoutout', case when p_kind = 'explain' then 'Explained in their own words' else 'A question to talk about' end,
    v_nick || case when p_kind = 'explain' then ' explained a lesson to you.' else ' has a money question for you.' end, null, '/parent/learn');
  return to_jsonb(t);
end $$;
/** The parent has read it. */
create or replace function public.talk_seen(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_parent();
  update public.talks set seen_at = coalesce(seen_at, now()) where id = p_id and family_id = private.jwt_family_id();
end $$;

/* ------------------------------------------------------------------ everything that counts lessons */

do $$
declare f record; v text; w text;
begin
  for f in select * from (values
    -- the app that is live now keeps seeing its twelve modules; milestones no longer say they open a topic
    ('public.reference_data()', 'from public.modules m), ''[]''),', 'from public.modules m where m.course is null), ''[]''),'),
    ('public.family_snapshot()', '''goal'', t.goal,', '''goal'', t.goal, ''learn_level'', private.learn_level(t.id),'),
    ('public.family_snapshot()', '''progress'', coalesce(', '''parent_lessons'', coalesce((select jsonb_agg(jsonb_build_object(''module_id'', l.module_id, ''parent_id'', l.parent_id, ''passed_at'', l.passed_at)) from public.parent_lessons l), ''[]''),
    ''talks'', coalesce((select jsonb_agg(to_jsonb(k) order by k.created_at desc) from (select id, teen_id, kind, ref, title, body, created_at, seen_at from public.talks order by created_at desc limit 60) k), ''[]''),
    ''progress'', coalesce('),
    ('private.weekly_data(uuid, timestamptz, timestamptz)', 'from public.module_progress m where m.teen_id = t.id', 'from public.module_progress m join public.modules mo on mo.id = m.module_id and mo.kind <> ''scenario'' where m.teen_id = t.id'),
    ('private.teen_badges(uuid, date)', 'from public.module_progress
              where teen_id = p_teen and passed_at is not null', 'from public.module_progress
              where teen_id = p_teen and passed_at is not null and module_id not in (select id from public.modules where kind = ''scenario'')'),
    ('private.teen_badges(uuid, date)', 'select min(done) into cert from (
    select max((mp.passed_at at time zone ''Australia/Sydney'')::date) done, count(mp.passed_at) n, count(*) total
      from public.modules mo
      left join public.module_progress mp on mp.module_id = mo.id and mp.teen_id = p_teen
     group by mo.topic_id) t
   where n = total;', 'select min((private.course_done_at(p_teen, t.id) at time zone ''Australia/Sydney'')::date) into cert from public.topics t;'),
    ('private.garden_unlocks(uuid)', 'where not exists (select 1 from public.modules mo
                       left join public.module_progress mp on mp.module_id = mo.id and mp.teen_id = p_teen
                      where mo.topic_id = t.id and mp.passed_at is null);', 'where private.course_done_at(p_teen, t.id) is not null;'),
    ('public.garden_state(uuid, date)', 'where not exists (
     select 1 from public.modules mo
      left join public.module_progress mp on mp.module_id = mo.id and mp.teen_id = p_teen
      where mo.topic_id = t.id
        and (mp.passed_at is null or (mp.passed_at at time zone ''Australia/Sydney'')::date > v_at));', 'where (private.course_done_at(p_teen, t.id) at time zone ''Australia/Sydney'')::date <= v_at;'),
    ('public.journey(uuid)', 'case when count(mp.passed_at) = count(*) then max(mp.passed_at) end done_at', 'private.course_done_at(p_teen, t.id) done_at'),
    ('public.journey(uuid)', 'where mo.topic_id = t.id) x', 'where mo.topic_id = t.id and mo.course is null) x')
  ) x(fn, a, b) loop
    v := pg_get_functiondef(f.fn::regprocedure);
    w := replace(v, f.a, f.b);
    if w = v then raise exception '% has changed: update this migration (%)', f.fn, left(f.a, 60); end if;
    execute w;
  end loop;
end $$;

revoke all on function private.course_done_at(uuid, integer), private.course_open(uuid, integer), private.lesson_for(text), private.draw_lesson(uuid, text), private.mark_answer(text, text),
  private.show_questions(text[]), private.lesson_pass_mark(public.modules), private.passed_lessons(), private.learn_level(uuid) from public, anon, authenticated;
grant execute on function private.learn_level(uuid) to authenticated; -- family_snapshot runs as the caller, and only over the teens they can see
revoke all on function public.lesson_start(text), public.lesson_check(text, text, text), public.lesson_finish(text, jsonb), public.scenario_played(text), public.recall_start(), public.recall_check(text, text),
  public.send_talk(text, text, text, text), public.talk_seen(uuid) from public, anon;
grant execute on function public.lesson_start(text), public.lesson_check(text, text, text), public.lesson_finish(text, jsonb), public.scenario_played(text), public.recall_start(), public.recall_check(text, text),
  public.send_talk(text, text, text, text), public.talk_seen(uuid) to authenticated;

/* ------------------------------------------------------------------ the lessons and their questions */
insert into public.modules (id, topic_id, sort_order, title, minutes, key_points, talk, course, kind, mix) values
  ('c1-where', 1, 1, 'Where your money goes', 10, '{}', 'Ask a parent: which bill in our house has quietly gone up the most? Work out together what it costs in a year.', 1, 'lesson', '{4,4,2}'),
  ('c1-curve', 1, 2, 'The curve nobody guesses', 12, '{}', 'Ask a parent: what is one thing you wish you’d started ten years earlier? Then work out what $10 a month would have become.', 1, 'lesson', '{3,5,2}'),
  ('c1-firstpay', 1, 3, 'Twelve weeks to a laptop', 7, '{}', null, 1, 'scenario', null),
  ('c1-inflation', 1, 4, 'The quiet thief: inflation', 10, '{}', 'Ask a parent: what did a hot chip lunch, a bus fare or a movie cost when you were my age? Work out the yearly rise together.', 1, 'lesson', '{4,4,2}'),
  ('c1-debt', 1, 5, 'Debt, the same curve in reverse', 11, '{}', 'Ask a parent: what was the best thing you ever borrowed for, and the worst? What made the difference?', 1, 'lesson', '{4,4,2}'),
  ('c1-boots', 1, 6, 'The group chat deal', 7, '{}', null, 1, 'scenario', null),
  ('c1-price', 1, 7, 'What a price tag hides', 10, '{}', 'On your next shop together, find one big pack that costs more per 100 g than a smaller one. Take a guess at why.', 1, 'lesson', '{4,4,2}'),
  ('c1-offers', 1, 8, 'Three offers for $1,000', 15, '{}', 'Show a parent the three offers without your answer. See which one they pick, and ask them why.', 1, 'case', null),
  ('c2-share', 3, 1, 'What a share really is', 11, '{}', 'Ask a parent: if we bought 1% of any shop on our street, which would it be, and what would worry you about it?', 2, 'lesson', '{4,4,2}'),
  ('c2-profit', 3, 2, 'How a company makes money', 11, '{}', 'Ask a parent: think of a place we buy from. What do you guess its three biggest costs are? What would happen if one doubled?', 2, 'lesson', '{4,4,2}'),
  ('c2-canteen', 3, 3, 'The school canteen float', 8, '{}', null, 2, 'scenario', null),
  ('c2-index', 3, 4, 'Funds and indexes', 11, '{}', 'Look up what one of our funds holds, together with a parent. Were you surprised by the biggest name or by how big it is?', 2, 'lesson', '{4,4,2}'),
  ('c2-trade', 3, 5, 'What happens after someone presses buy', 10, '{}', 'Ask a parent: have you ever tried to sell something and found nobody would pay what you thought it was worth? Who set the price in the end?', 2, 'lesson', '{4,4,2}'),
  ('c2-owner', 3, 6, 'A year as a part-owner', 7, '{}', null, 2, 'scenario', null),
  ('c2-returns', 3, 7, 'Where returns come from', 11, '{}', 'With a parent, find one price chart and look for the words “total return” or “including dividends”. If they aren’t there, what is the chart leaving out?', 2, 'lesson', '{4,4,2}'),
  ('c2-factsheet', 3, 8, 'Read a fund’s fact sheet', 15, '{}', 'Look at the fact sheet of a fund your family uses. Find the fee, the worst year and the suggested time. Which was hardest to find?', 2, 'case', null),
  ('c3-payslip', 2, 1, 'Read a payslip line by line', 11, '{}', 'Ask a parent to show you one of their payslips, or an old one with the numbers covered. Which line surprised them most the first time they saw it?', 3, 'lesson', '{3,4,3}'),
  ('c3-tax', 2, 2, 'How tax really works', 11, '{}', 'Ask a parent: did you ever turn down extra hours or a raise because of tax? Show them the $1,000 sum.', 3, 'lesson', '{3,4,3}'),
  ('c3-firstweek', 2, 3, 'First week on the job', 8, '{}', null, 3, 'scenario', null),
  ('c3-bank', 2, 4, 'Banks, cards and credit', 11, '{}', 'Ask a parent: which card in your wallet costs the most to have? Is what it gives back worth more than that?', 3, 'lesson', '{3,4,3}'),
  ('c3-scam', 2, 5, 'Spot the scam', 11, '{}', 'Agree on a family code word with your parents, something nobody could find online. If a “family member” ever messages for money, ask for the word.', 3, 'lesson', '{3,4,3}'),
  ('c3-banktext', 2, 6, 'The text from “the bank”', 7, '{}', null, 3, 'scenario', null),
  ('c3-supers', 2, 7, 'Super, the 50-year account', 11, '{}', 'Ask a parent: how many super accounts do you have, and what’s the yearly fee? If they don’t know, look it up together. It could be the best-paid ten minutes of the week.', 3, 'lesson', '{3,4,3}'),
  ('c3-kai', 2, 8, 'Kai’s first job', 16, '{}', 'Write that message together with a parent: friendly, short, with the dates and the sums. It’s a harder skill than the maths.', 3, 'case', null),
  ('c4-wild', 4, 1, 'How wild is the ride?', 12, '{}', 'Ask a parent: what’s the biggest drop you’ve ever seen in something you owned? What did you do in the week after?', 4, 'lesson', '{2,4,4}'),
  ('c4-fall', 4, 2, 'The maths of a fall', 12, '{}', 'With a parent, look up when their super fund had its worst year. How long did it take to get back? Did they notice at the time?', 4, 'lesson', '{2,4,4}'),
  ('c4-badyear', 4, 3, 'A bad year, month by month', 8, '{}', null, 4, 'scenario', null),
  ('c4-two', 4, 4, 'Two funds, one ride', 13, '{}', 'Ask a parent: when did several things go wrong in the same month? Was there one cause behind them?', 4, 'lesson', '{2,4,4}'),
  ('c4-time', 4, 5, 'What time does to risk', 12, '{}', 'With a parent, list three things our family is saving for and write the date next to each one. Which should never be in something that can fall 25%?', 4, 'lesson', '{2,4,4}'),
  ('c4-twofam', 4, 6, 'Two families, one market fall', 7, '{}', null, 4, 'scenario', null),
  ('c4-bonds', 4, 7, 'Bonds and interest rates', 12, '{}', 'Ask a parent: when interest rates went up, what changed in our house? Was there anyone it was good news for?', 4, 'lesson', '{2,4,4}'),
  ('c4-stress', 4, 8, 'Stress-test a mix', 17, '{}', 'Ask a parent: if our family’s long-term money fell by a quarter this year, what would we do? Decide while nothing is falling.', 4, 'case', null),
  ('c5-priced', 5, 1, 'What the price already knows', 12, '{}', 'Find a news story about a company with a parent. Before reading why the price moved, each write down what you think people had expected.', 5, 'lesson', '{2,4,4}'),
  ('c5-cheap', 5, 2, 'Cheap or just cheaper?', 12, '{}', 'Ask a parent: have you bought something cheap that turned out expensive? What did the low price not tell you?', 5, 'lesson', '{2,4,4}'),
  ('c5-hype', 5, 3, 'The share everyone is talking about', 8, '{}', null, 5, 'scenario', null),
  ('c5-bubble', 5, 4, 'Bubbles and crashes', 12, '{}', 'Ask a parent or grandparent about a bubble they lived through. What did people say at the time to explain the prices?', 5, 'lesson', '{2,4,4}'),
  ('c5-brain', 5, 5, 'Your brain on money', 12, '{}', 'Swap stories with a parent: one time each of you bought something because everyone else had. Name the trick together.', 5, 'lesson', '{2,4,4}'),
  ('c5-newsday', 5, 6, 'News day', 8, '{}', null, 5, 'scenario', null),
  ('c5-evidence', 5, 7, 'Judge the evidence', 13, '{}', 'Each find one post or advert about money, then swap. Use the six questions. Which one caught the most?', 5, 'lesson', '{2,4,4}'),
  ('c5-file08', 5, 8, 'The 2008 file', 18, '{}', 'Ask a parent what they were doing in late 2008. Did anyone in the family lose a job, or sell something? What do they wish they’d had in place beforehand?', 5, 'case', null),
  ('c6-fees', 6, 1, 'What fees really take', 13, '{}', 'With a parent, find every fee on one investment or super account and turn it into dollars a year. Would you pay that if it came as a bill?', 6, 'lesson', '{1,4,5}'),
  ('c6-worth', 6, 2, 'What is a business worth?', 16, '{}', 'Ask a parent: if our street’s café were for sale, what would you want to know before naming a price? Write down three questions.', 6, 'lesson', '{1,4,5}'),
  ('c6-pitch', 6, 3, 'The fund with the great story', 8, '{}', null, 6, 'scenario', null),
  ('c6-report', 6, 4, 'Read an annual report', 14, '{}', 'Pick a company the whole family knows. With a parent, find its annual report online and look for just one number: cash from operating activities. Was it higher or lower than profit?', 6, 'lesson', '{1,4,5}'),
  ('c6-beat', 6, 5, 'Can anyone beat the market?', 13, '{}', 'Debate it with a parent: one of you argues for picking, the other for following an index. After five minutes, swap sides.', 6, 'lesson', '{1,4,5}'),
  ('c6-agm', 6, 6, 'You run the annual meeting', 9, '{}', null, 6, 'scenario', null),
  ('c6-long', 6, 7, 'Super, tax and the long game', 13, '{}', 'Ask a parent: if you sold your longest-held investment today, what would be left after tax and rising prices? Guess first, then work it out together.', 6, 'lesson', '{1,4,5}'),
  ('c6-defend', 6, 8, 'Defend your plan', 20, '{}', 'Present Sol’s plan to a parent in three minutes, including its biggest weakness. Then ask them to do the same for the family’s own plan.', 6, 'case', null);

insert into public.questions (id, module_id, sort_order, level, prompt, options, unit, label) values
  ('c1-where-1', 'c1-where', 1, 1, 'Which is a fixed cost?', array['A phone plan at $25 a month', 'Snacks after sport on Saturdays', 'Presents for friends’ birthdays', 'Movie tickets in the holidays'], null, null),
  ('c1-where-2', 'c1-where', 2, 1, '$8 a week is how many dollars in a year?', '{}', '$', null),
  ('c1-where-3', 'c1-where', 3, 1, 'Paying yourself first means…', array['Treating yourself on payday', 'Saving before you spend', 'Paying what you owe last of all', 'Asking for more pocket money'], null, null),
  ('c1-where-4', 'c1-where', 4, 1, 'You choose a $30 game over a $30 T-shirt. The T-shirt is the…', array['Fixed cost', 'Income', 'Opportunity cost', 'Discount'], null, null),
  ('c1-where-5', 'c1-where', 5, 2, 'Which costs the most in a year?', array['$9 a week', '$38 a month', '$110 every 3 months', '$450 once a year'], null, null),
  ('c1-where-6', 'c1-where', 6, 2, 'You earn $90 a week and save $25 on payday. Fixed costs are $20 a week. What’s left to spend each week, in dollars?', '{}', '$', null),
  ('c1-where-7', 'c1-where', 7, 2, 'Ruby’s budget works on paper but fails every month. What should Ruby check first?', array['Whether yearly costs were left out', 'Whether the budget app is a good one', 'Whether friends manage to spend less', 'Whether prices might come down soon'], null, null),
  ('c1-where-8', 'c1-where', 8, 2, 'You need $600 in 20 weeks and already have $140. How many dollars a week is that?', '{}', '$', null),
  ('c1-where-9', 'c1-where', 9, 3, 'Leo cuts a $16-a-month plan but starts buying one $5 coffee a week. Over a year Leo is…', array['Better off by $192', 'Better off by about $11', 'Worse off by $68', 'Exactly even'], null, null),
  ('c1-where-10', 'c1-where', 10, 3, 'Two plans both save $1,040 a year. A moves $20 every week. B moves $1,040 in the last week of December. Why is A stronger?', array['A earns a much higher rate of interest', 'A can’t be stopped once it has started', 'B breaks the rules that most banks set', 'A shows a problem while you can fix it'], null, null),
  ('c1-curve-1', 'c1-curve', 1, 1, 'Compounding means…', array['Growth is added, then that growth earns growth too', 'The rate goes up a little every year you stay in', 'You add the same amount to it every single month', 'Your money is locked away until the growth is paid'], null, null),
  ('c1-curve-2', 'c1-curve', 2, 1, '$500 grows 4% in one year. How many dollars is it?', '{}', '$', null),
  ('c1-curve-3', 'c1-curve', 3, 1, 'In year 1 savings grow by $60. The rate stays the same and nothing is added. In year 2 they grow by…', array['Exactly $60', 'More than $60', 'Less than $60', 'Nothing'], null, null),
  ('c1-curve-4', 'c1-curve', 4, 2, 'Which of these compounds against you?', array['A savings account you never touch', 'A card debt you don’t pay off', 'A piggy bank you add to each week', 'A gift from an uncle each year'], null, null),
  ('c1-curve-5', 'c1-curve', 5, 2, '$1,000 grows 50% one year, then falls 50% the next. It ends at…', array['$1,000', '$1,250', '$750', '$500'], null, null),
  ('c1-curve-6', 'c1-curve', 6, 2, '$1,000 grows 10% a year for 2 years. How many dollars is it?', '{}', '$', null),
  ('c1-curve-7', 'c1-curve', 7, 3, 'Ava invests $1,000 at 15. Ben invests $2,000 at 35. Both grow 6% a year. Who has more at 65?', array['Ben, as he put in twice as much', 'Ava, but only by a little', 'Ava, by more than half as much again', 'They end up exactly equal'], null, null),
  ('c1-curve-8', 'c1-curve', 8, 2, 'At 8% a year, about how long does money take to double?', array['About 6 years', 'About 9 years', 'About 12 years', 'About 16 years'], null, null),
  ('c1-curve-9', 'c1-curve', 9, 2, 'An ad says: “$1,000 becomes $18,420!” What is the most important thing it left out?', array['That banks often pay interest monthly, not yearly', 'That it takes 50 steady years, which nobody can promise', 'That most teens don’t have $1,000 to begin with', 'How many other people have already signed up'], null, null),
  ('c1-curve-10', 'c1-curve', 10, 3, 'Which change adds most to $1,000 at 6% over 20 years?', array['Starting with $1,200 instead', 'Two more years', 'Growing 7% instead of 6%', 'They add the same'], null, null),
  ('c1-inflation-1', 'c1-inflation', 1, 1, 'Inflation is…', array['Prices in general rising', 'The interest that banks pay', 'A tax added when you shop', 'One shop raising one price'], null, null),
  ('c1-inflation-2', 'c1-inflation', 2, 1, 'A $4 pie goes up 5%. How many dollars is it now?', '{}', '$', null),
  ('c1-inflation-3', 'c1-inflation', 3, 1, 'Savings pay 4% and prices rise 4%. What your savings can buy…', array['Grows by about 8%', 'Grows by about 4%', 'Stays about the same', 'Shrinks by about 4%'], null, null),
  ('c1-inflation-4', 'c1-inflation', 4, 1, 'CPI tracks the price of…', array['Shares on the stock market', 'A basket of household spending', 'Houses and units, and nothing else', 'Goods that come from overseas'], null, null),
  ('c1-inflation-5', 'c1-inflation', 5, 2, 'Inflation falls from 6% to 3%. Prices are…', array['Falling', 'Still rising, more slowly', 'Back where they started', 'Frozen'], null, null),
  ('c1-inflation-6', 'c1-inflation', 6, 2, 'Your pay rises 2% and prices rise 5%. In real terms you are roughly…', array['7% better off', '2% better off', '3% worse off', '5% worse off'], null, null),
  ('c1-inflation-7', 'c1-inflation', 7, 2, 'Why might your own inflation differ from CPI?', array['The way CPI is worked out is kept secret', 'You buy a different mix of things', 'CPI leaves out food, rent and power', 'Prices are the same for everybody'], null, null),
  ('c1-inflation-8', 'c1-inflation', 8, 2, 'Prices double in about how many years at 4% a year?', '{}', 'years', null),
  ('c1-inflation-9', 'c1-inflation', 9, 3, 'You have $1,000 at 5% while prices rise 3%. After a year, what is it worth in today’s money?', array['$1,050', 'About $1,019', 'About $1,080', '$970'], null, null),
  ('c1-inflation-10', 'c1-inflation', 10, 3, '“A movie ticket was $5 when I was young. Cinemas are ripping you off!” What do you need before agreeing?', array['Which cinema it was, and which movie', 'How many people used to go each week', 'Today’s ticket price, and nothing else', 'How far all prices and wages have risen'], null, null),
  ('c1-debt-1', 'c1-debt', 1, 1, 'Interest on a debt is…', array['A reward the bank pays you for borrowing', 'The price of using someone else’s money', 'A tax the government takes on every loan', 'A joining fee you pay once at the start'], null, null),
  ('c1-debt-2', 'c1-debt', 2, 1, 'You owe $500 at 2% a month. How many dollars is the first month’s interest?', '{}', '$', null),
  ('c1-debt-3', 'c1-debt', 3, 1, 'You pay $30. This month’s interest is $12. How much comes off what you owe, in dollars?', '{}', '$', null),
  ('c1-debt-4', 'c1-debt', 4, 1, 'Paying only the minimum usually means you pay…', array['Less in total', 'The same in total', 'More in total', 'Nothing after a year'], null, null),
  ('c1-debt-5', 'c1-debt', 5, 2, 'A debt’s interest is $20 a month and you pay $20 a month. The debt…', array['Ends in a year', 'Never shrinks', 'Halves each year', 'Turns into savings'], null, null),
  ('c1-debt-6', 'c1-debt', 6, 2, 'Loan A: $60 a month for 12 months. Loan B: $35 a month for 24 months. Both borrow the same. Which costs less in total?', array['A', 'B', 'They’re equal', 'You can’t tell'], null, null),
  ('c1-debt-7', 'c1-debt', 7, 2, 'Which borrowing is easiest to defend?', array['A dream holiday, paid off over the next three years', 'A bike to reach a paid job, cleared in four months', 'Concert tickets on a card at 29%, paid when you can', 'Shares bought with a card, hoping they rise faster'], null, null),
  ('c1-debt-8', 'c1-debt', 8, 2, 'A $900 phone is interest free for 10 months. How many dollars a month clears it in time?', '{}', '$', null),
  ('c1-debt-9', 'c1-debt', 9, 3, 'You owe $1,000 at 1.5% a month and pay $115 a month. How much do you owe after one month, in dollars?', '{}', '$', null),
  ('c1-debt-10', 'c1-debt', 10, 3, 'You have $300 spare, a $300 debt at 20% and savings paying 4%. No other needs. Which use is worth more over a year, roughly?', array['Saving it, which is worth $12', 'Clearing the debt, worth about $60', 'They come out exactly the same', 'Splitting it in half always wins'], null, null),
  ('c1-price-1', 'c1-price', 1, 1, '25% off an $80 jumper. How many dollars do you pay?', '{}', '$', null),
  ('c1-price-2', 'c1-price', 2, 1, 'A unit price tells you…', array['The cost for a standard amount, like 100 g', 'The price of one packet, whatever its size', 'The price before any tax has been added on', 'The price it was selling for last week'], null, null),
  ('c1-price-3', 'c1-price', 3, 1, '500 g costs $4. What’s that per 100 g, in dollars?', '{}', '$', null),
  ('c1-price-4', 'c1-price', 4, 1, 'A crossed-out “was $300” next to $180 is there to…', array['Tell you what it’s worth', 'Make $180 feel cheap', 'Show the tax', 'Show last year’s price'], null, null),
  ('c1-price-5', 'c1-price', 5, 2, '50% off, then another 50% off. In total that’s…', array['100% off, so free', '75% off', '50% off', '25% off'], null, null),
  ('c1-price-6', 'c1-price', 6, 2, '$120 shoes last 300 wears. $50 shoes last 100. Which costs less per wear?', array['The $120 pair, 40 cents', 'The $50 pair, 50 cents', 'The $50 pair, 5 cents', 'They’re the same'], null, null),
  ('c1-price-7', 'c1-price', 7, 2, 'A ticket shows $45. At the last step there’s a $6.50 booking fee and a $3 “order fee”. What do you really pay, in dollars?', '{}', '$', null),
  ('c1-price-8', 'c1-price', 8, 2, '“Offer ends in 09:59!” What’s the calm test?', array['Would I buy it at this price tomorrow?', 'How many of them are left in the shop?', 'Do any of my friends have one already?', 'Is the timer on the page a real one?'], null, null),
  ('c1-price-9', 'c1-price', 9, 3, 'A shop raises a price 25%, then advertises 20% off. Compared with the start, you pay…', array['5% more than before', '5% less than before', 'Exactly the same', '20% less than before'], null, null),
  ('c1-price-10', 'c1-price', 10, 3, '1 kg of yoghurt is $6. 500 g is $4. You’d finish 600 g before it goes off. Per 100 g eaten, buying the 1 kg tub costs…', array['60 cents', '80 cents', '$1.00', '$1.20'], null, null),
  ('c1-offers-1', 'c1-offers', 1, 2, 'Start with the sums. All $1,000 goes into Offer B and stays three years. What is it worth, to the nearest dollar?', '{}', '$', 'Compounding'),
  ('c1-offers-2', 'c1-offers', 2, 2, 'What can that $1,131 buy, in today’s money?', array['About $1,131', 'About $1,035', 'About $1,100', 'About $970'], null, 'Inflation'),
  ('c1-offers-3', 'c1-offers', 3, 2, 'What would Offer A actually pay Noor?', array['4.5%, because that’s the rate they advertise', '0.5%, because Noor can’t add money monthly', '4.5% in half the months, 0.5% in the rest', 'Nothing, until the full three years are up'], null, 'What a price tag hides'),
  ('c1-offers-4', 'c1-offers', 4, 2, 'Which part of Offer C should worry Noor most?', array['It’s a loan to a business, and some businesses fail', '“Guaranteed” 12%, no paperwork, closing Sunday', 'The money would be tied up for a while', 'It comes from a family friend, not a bank'], null, 'The group chat deal'),
  ('c1-offers-5', 'c1-offers', 5, 2, 'Now make the call. What do you tell Noor?', array['All $1,000 in B, it has the best honest rate', '$700 in B, and $300 kept where Noor can reach it', 'All $1,000 in A, so it’s never locked up', '$500 in B and $500 in C, to balance it out'], null, 'Your judgement'),
  ('c1-offers-6', 'c1-offers', 6, 2, 'Noor’s aunt says: “But B’s 4.2% on the whole $1,000 earns more!” What’s your best reply?', array['You’re right, the highest honest rate should always win', 'Rates don’t matter, so any of the three would be fine', 'Only if nothing comes out, and we know $300 will', 'If the rate is what counts, C pays far more than B'], null, 'Defend it'),
  ('c2-share-1', 'c2-share', 1, 1, 'Owning one share of a company means you…', array['Own a small part of it', 'Have lent it some money', 'Can take one of its products', 'Will be paid every month'], null, null),
  ('c2-share-2', 'c2-share', 2, 1, 'You own 30 of a company’s 600 shares. What percentage is that?', '{}', 'percent', null),
  ('c2-share-3', 'c2-share', 3, 1, 'A dividend is…', array['A fee you pay to own shares', 'Profit paid out to owners', 'The price of one share', 'A loan the company takes'], null, null),
  ('c2-share-4', 'c2-share', 4, 1, 'A company you own shares in fails and owes millions. The most you can lose is…', array['Your part of its debts', 'Everything you own', 'What you paid for the shares', 'Nothing at all'], null, null),
  ('c2-share-5', 'c2-share', 5, 2, 'A company makes $200,000, pays out 60% and has 10,000 shares. How many dollars is the dividend on one share?', '{}', '$', null),
  ('c2-share-6', 'c2-share', 6, 2, 'You own 100 of 1,000 shares. The company creates 250 new shares and you buy none. Your slice is now…', array['10%', '8%', '12.5%', '7.5%'], null, null),
  ('c2-share-7', 'c2-share', 7, 2, 'A shop is sold for $90,000 and owes $60,000. It has 300 shares. How many dollars does each share get?', '{}', '$', null),
  ('c2-share-8', 'c2-share', 8, 2, 'Why might an owner be happy with no dividend this year?', array['The profit is building something that should earn more later', 'A company with no dividend can never lose money', 'Dividends are paid by the government and not the company', 'It means the share price is certain to rise'], null, null),
  ('c2-share-9', 'c2-share', 9, 3, 'A company has 1,000 shares worth $20 each. It sells 1,000 new shares at $20 and keeps the cash. Your 100 shares are now…', array['Worth half as much, since your slice has halved', 'Worth about the same, a smaller slice of a bigger company', 'Worth twice as much, since the company has doubled', 'Worth nothing until the new cash is spent'], null, null),
  ('c2-share-10', 'c2-share', 10, 3, 'Two people put $1,000 into the same shop. Lee lends it at 6%. Mo buys shares. The shop has its best year ever. Then it has its worst. Who had the wider range of results?', array['Lee, because lending is always riskier', 'Mo, because owners get what’s left over', 'Neither, as they put in the same amount', 'Lee, because the interest rate can change'], null, null),
  ('c2-profit-1', 'c2-profit', 1, 1, 'Revenue is…', array['What’s left after costs', 'All the money from sales', 'The money in the bank', 'What the owners take home'], null, null),
  ('c2-profit-2', 'c2-profit', 2, 1, 'A shop has $50,000 of sales and $42,000 of costs. How many dollars of profit?', '{}', '$', null),
  ('c2-profit-3', 'c2-profit', 3, 1, 'Which is a variable cost for a bakery?', array['Flour', 'Rent', 'Insurance', 'The oven it bought'], null, null),
  ('c2-profit-4', 'c2-profit', 4, 1, 'At break-even, profit is…', array['As high as it can be', 'Exactly zero', 'Equal to revenue', 'The same as last year'], null, null),
  ('c2-profit-5', 'c2-profit', 5, 2, 'A company makes $6 million profit on $40 million of sales. What is its margin, in percent?', '{}', 'percent', null),
  ('c2-profit-6', 'c2-profit', 6, 2, 'A T-shirt sells for $25 and costs $15 to make. The stall costs $300 a day. How many must sell to break even?', '{}', 'shirts', null),
  ('c2-profit-7', 'c2-profit', 7, 2, 'A shop runs a “half price” sale and sells twice as many. Each item cost it 40% of the full price. Compared with before, its profit on those items is…', array['The same, half the price but double the sales', 'Much lower, about a third of what it was', 'Higher, because more customers came in', 'Double, because it sold twice as many'], null, null),
  ('c2-profit-8', 'c2-profit', 8, 2, 'Why does a quiet month hurt a gym more than a dog walker?', array['Gyms charge their members far more', 'Most of a gym’s costs are fixed', 'Dog walkers always have more customers', 'A gym’s costs are mostly variable'], null, null),
  ('c2-profit-9', 'c2-profit', 9, 3, 'A bar sells 100 drinks a day at $6. Each costs $2 and fixed costs are $350 a day. It lifts the price to $7 and loses 10 customers a day. Daily profit…', array['Falls by $10', 'Stays at $50', 'Doubles, from $50 to $100', 'Rises from $50 to $140'], null, null),
  ('c2-profit-10', 'c2-profit', 10, 3, 'Company X grew sales 40% and lost more money than last year. Which question gets closest to whether that’s a problem?', array['Do more sales leave it closer to break-even, or further away?', 'Did its sales grow faster than its rivals’ sales did last year?', 'How many years has the company been in business, and where?', 'Is the number of people who work there still rising each year?'], null, null),
  ('c2-index-1', 'c2-index', 1, 1, 'An index is…', array['A list with rules that measures a market', 'A company that sells shares to funds', 'A type of bank account for investors', 'A tax on buying and selling shares'], null, null),
  ('c2-index-2', 'c2-index', 2, 1, 'An ETF is a fund that…', array['Only holds one company', 'Trades on the share market', 'Never loses value', 'Is run by the government'], null, null),
  ('c2-index-3', 'c2-index', 3, 1, 'A fund’s largest holding is 12% of it. That holding falls 50%, and nothing else moves. The fund falls by how many percent?', '{}', 'percent', null),
  ('c2-index-4', 'c2-index', 4, 1, 'What does spreading across many companies protect you from?', array['Every kind of loss', 'One company going badly wrong', 'A fall in the whole market', 'Paying any of the fees'], null, null),
  ('c2-index-5', 'c2-index', 5, 2, 'Company P is 70% of an index and falls 4%. The rest rises 6%. The index moves by…', array['+1%', '+2%', '−1%', '−2.8%'], null, null),
  ('c2-index-6', 'c2-index', 6, 2, 'Which pair would spread money the most?', array['Two funds that follow the same index', 'An Australian shares fund and an Australian banks fund', 'An Australian shares fund and a world shares fund', 'A world shares fund and a US technology fund'], null, null),
  ('c2-index-7', 'c2-index', 7, 2, 'Why do index funds often cost less than funds where someone picks the shares?', array['They hold far fewer companies than others', 'They follow a list, with less to decide', 'The government pays part of the cost', 'They’re only for small investors'], null, null),
  ('c2-index-8', 'c2-index', 8, 2, '$600 is in a fund that’s 25% banks. $400 is in one that’s 50% banks. How many dollars are in banks?', '{}', '$', null),
  ('c2-index-9', 'c2-index', 9, 3, 'News: “Market hits record high.” In the same week, more companies fell than rose. How can both be true?', array['One of the two reports has to be wrong', 'A few very large companies rose a lot', 'The index only counts companies that rise', 'Small companies aren’t part of any market'], null, null),
  ('c2-index-10', 'c2-index', 10, 3, 'Index 1 gives every company the same weight. Index 2 weighs by size. Both hold the same 100 companies. Over a year the biggest five double and the other 95 don’t move. Which is ahead?', array['Index 1, because it’s more evenly spread', 'Index 2, because the giants count for more', 'They’re level, as they hold the same companies', 'Neither moves, as most companies stood still'], null, null),
  ('c2-trade-1', 'c2-trade', 1, 1, 'When you buy a share on the market, who usually sells it to you?', array['The company itself', 'Another investor', 'The government', 'The app you use'], null, null),
  ('c2-trade-2', 'c2-trade', 2, 1, 'The spread is…', array['The gap between the best buying and selling prices', 'The number of different companies that a fund holds', 'The tax that’s paid on every trade', 'The change in price since yesterday'], null, null),
  ('c2-trade-3', 'c2-trade', 3, 1, 'An order is placed at 8 pm on Tuesday. When is the earliest it can be matched in normal trading?', array['Straight away', 'Midnight', '10 am Wednesday', '4 pm Friday'], null, null),
  ('c2-trade-4', 'c2-trade', 4, 1, 'A trade happens on Monday, with no holidays that week. It settles on…', array['Monday', 'Tuesday', 'Wednesday', 'Friday'], null, null),
  ('c2-trade-5', 'c2-trade', 5, 2, 'Bid $4.95, ask $5.05. Buying and then selling 200 units straight away costs how many dollars, before fees?', '{}', '$', null),
  ('c2-trade-6', 'c2-trade', 6, 2, 'You set a limit of $8.00 to buy. The cheapest seller wants $8.10. What happens?', array['You buy at $8.10', 'You buy at $8.05, in the middle', 'Your order waits', 'The seller has to accept $8.00'], null, null),
  ('c2-trade-7', 'c2-trade', 7, 2, 'Which would you expect to have the widest spread?', array['A huge fund traded all day', 'A tiny company traded twice a week', 'The biggest bank in the country', 'A popular world shares fund'], null, null),
  ('c2-trade-8', 'c2-trade', 8, 2, 'For sale: 100 shares at $20.00, then 100 at $20.30. You buy 200 with a market order. How many dollars is your average price?', '{}', '$', null),
  ('c2-trade-9', 'c2-trade', 9, 3, 'Bad news comes out on Sunday. The last price was $15, and your sell order has a limit of $14.50. On Monday the best buyer offers $13. What happens?', array['It sells at $13, as that’s the best price there is', 'It sells at $14.50, the lowest price you allowed', 'It doesn’t sell, unless buyers come up to $14.50', 'It sells at $15, as the order was already in place'], null, null),
  ('c2-trade-10', 'c2-trade', 10, 3, 'Two investors both hold for ten years. Ada trades 2 times a year, Bo trades 100 times. Each trade costs 0.1% of the money. Roughly how much of the money goes on trading each year?', array['Ada 0.2%, Bo 10%', 'Ada 2%, Bo 100%', 'Both 0.1%, the cost is the same', 'Ada 0.2%, Bo 1%'], null, null),
  ('c2-returns-1', 'c2-returns', 1, 1, 'Total return is…', array['Price change plus income', 'Income minus price change', 'The price today', 'What the bank pays'], null, null),
  ('c2-returns-2', 'c2-returns', 2, 1, 'You buy at $100. It’s now $103 and paid you $4. How many percent is your total return?', '{}', 'percent', null),
  ('c2-returns-3', 'c2-returns', 3, 1, 'Reinvesting means…', array['Selling and moving to a new fund', 'Using income to buy more', 'Taking the income as cash', 'Asking for a refund'], null, null),
  ('c2-returns-4', 'c2-returns', 4, 1, 'A share is $40 and pays $2 a year. How many percent is the yield?', '{}', 'percent', null),
  ('c2-returns-5', 'c2-returns', 5, 2, 'You buy at $60. A year later it’s $54 and you’ve been paid $3. Your total return is…', array['−10%', '−5%', '+5%', '−15%'], null, null),
  ('c2-returns-6', 'c2-returns', 6, 2, 'A share’s dividend stays at $1 and its price falls from $25 to $20. The yield…', array['Falls from 5% to 4%', 'Rises from 4% to 5%', 'Stays exactly the same', 'Can’t be worked out'], null, null),
  ('c2-returns-7', 'c2-returns', 7, 2, 'Two funds both rose from $10 to $12. Fund A paid 50 cents of income, Fund B paid none. Which did better?', array['A, 25% against 20%', 'B, it kept more inside', 'They’re equal', 'B, 20% against 5%'], null, null),
  ('c2-returns-8', 'c2-returns', 8, 2, '$1,000 grows 6% a year in total, half from price and half from income. Every bit of income is spent. After 10 years, compared with putting it back, you have…', array['Less, as only the price part has built on itself', 'The same amount, since 6% is still 6%', 'More, because spending it lowers the risk', 'Nothing left, since the income was spent'], null, null),
  ('c2-returns-9', 'c2-returns', 9, 3, 'An ad says: “Up 80% in 10 years!” The price rose 80% and income is not mentioned. What can you say?', array['The total return was probably higher than 80%', 'The total return was certainly under 80%', 'It returned exactly 8% in each of the years', 'The fund must have paid out no income'], null, null),
  ('c2-returns-10', 'c2-returns', 10, 3, 'A price starts at $100, falls 20% in year 1 and rises 20% in year 2. Income of $3 is paid each year and spent. What’s the total return over the two years, roughly?', array['+6%', '0%', '+2%', '−4%'], null, null),
  ('c2-factsheet-1', 'c2-factsheet', 1, 2, 'Start with cost. $2,000 is in the fund for a year. How many dollars is the management fee, roughly?', '{}', '$', 'The costs'),
  ('c2-factsheet-2', 'c2-factsheet', 2, 2, 'The fund trails its index by 0.3% a year in every row. The best explanation is…', array['The manager keeps on picking the wrong companies to buy', 'The fee: it copies the index, then costs come off', 'The fund has only been open for a short time', 'The index is a made-up number nobody could match'], null, 'Funds and indexes'),
  ('c2-factsheet-3', 'c2-factsheet', 3, 2, '$1,000 went in five years ago and grew at the 5-year return. What is it now, to the nearest dollar?', '{}', '$', 'Where returns come from'),
  ('c2-factsheet-4', 'c2-factsheet', 4, 2, 'What’s the fairest criticism of the ad?', array['The 14.2% is a lie, as the numbers on the fact sheet show', 'It shows the best number and hides the ordinary ones', 'Ads for funds aren’t allowed to show any returns', 'It should have said how many companies are inside'], null, 'What a price tag hides'),
  ('c2-factsheet-5', 'c2-factsheet', 5, 2, 'Priya says: “150 companies, so it’s spread across everything.” What does the file show?', array['She’s right, as 150 is plenty by any measure you use', 'More than half sits in just two kinds of company', 'It’s too spread out to ever earn a good return', 'You can’t tell from anything on the fact sheet'], null, 'Funds and indexes'),
  ('c2-factsheet-6', 'c2-factsheet', 6, 2, 'The aunt adds: “Actually, I might need it for a roof in two years.” What do you say?', array['Fine, because the last year was up a healthy 14.2%', 'Fine, as long as the fee stays as low as it is now', 'That changes things: this fund suits 7 years or more', 'She should wait until the price is lower, then buy'], null, 'Your judgement'),
  ('c3-payslip-1', 'c3-payslip', 1, 1, 'Net pay is…', array['Your pay before any tax', 'What reaches your account', 'Your rate for each hour', 'Your pay plus your super'], null, null),
  ('c3-payslip-2', 'c3-payslip', 2, 1, '9 hours at $21. How many dollars is the gross pay?', '{}', '$', null),
  ('c3-payslip-3', 'c3-payslip', 3, 1, 'How soon after being paid should you get a payslip?', array['Within one working day', 'Within two weeks', 'At the end of the month', 'Only if you ask for it'], null, null),
  ('c3-payslip-4', 'c3-payslip', 4, 2, 'Jo is 17 and works 32 hours one week in the holidays at $20 an hour. How many dollars of super are due for that week?', '{}', '$', null),
  ('c3-payslip-5', 'c3-payslip', 5, 2, 'A shop calls a 5-hour shift a “trial”. You served customers, then cleaned the kitchen. The shop…', array['Can leave it unpaid, as trials are free', 'Must pay for work beyond showing your skills', 'Only has to pay you if you get the job', 'Can pay you with a free lunch'], null, null),
  ('c3-payslip-6', 'c3-payslip', 6, 2, 'A payslip shows gross $310, tax $0 and net $285, with nothing else. What’s the right question?', array['Why is there no tax on it?', 'What is the missing $25 for?', 'Why is the gross pay so low?', 'Can I be paid in cash?'], null, null),
  ('c3-payslip-7', 'c3-payslip', 7, 2, 'You worked 6 hours at $22 and 3 hours at $27.50 on Sunday. How many dollars gross?', '{}', '$', null),
  ('c3-payslip-8', 'c3-payslip', 8, 3, 'Lin, 16, signed a contract saying “till shortages come out of wages”. The till is $40 short. What’s true?', array['Lin signed it before starting, so the $40 can be taken', 'It can be taken, but only half of it from any one pay', 'It has no effect unless a parent agreed in writing too', 'It’s fine, as long as it’s shown clearly on the payslip'], null, null),
  ('c3-payslip-9', 'c3-payslip', 9, 3, 'Job A pays $23 an hour as a casual. Job B pays $19 an hour, permanent part-time, with 4 weeks of paid leave. Over a year of 10-hour weeks, A pays for 48 weeks worked, B for all 52. The gap in pay is about…', array['$2,080 in A’s favour', '$1,160 in A’s favour', 'Nothing, they’re even', '$760 in B’s favour'], null, null),
  ('c3-payslip-10', 'c3-payslip', 10, 3, 'Your boss fixes a mistake, but says: “Next time just tell me, no need to write it down.” The best habit is to…', array['Agree, since writing it down shows no trust', 'Tell them, and still keep your own record', 'Keep a record, but never mention mistakes', 'Stop checking, now that it’s been sorted out'], null, null),
  ('c3-tax-1', 'c3-tax', 1, 1, 'A resident pays no income tax on the first … of wages in a year.', array['$5,000', '$12,000', '$18,200', '$45,000'], null, null),
  ('c3-tax-2', 'c3-tax', 2, 1, 'Your marginal tax rate is the rate on…', array['Your next dollar', 'All of your income', 'Your savings only', 'Your super only'], null, null),
  ('c3-tax-3', 'c3-tax', 3, 1, 'A tax refund is…', array['A reward for lodging your return early', 'Tax that was held back but not owed', 'A payment for being on a low income', 'Interest paid to you by the tax office'], null, null),
  ('c3-tax-4', 'c3-tax', 4, 2, 'Income is $30,000 in 2026–27. How many dollars of tax, before the Medicare levy and offsets?', '{}', '$', null),
  ('c3-tax-5', 'c3-tax', 5, 2, 'You earn $80,000 and are offered $2,000 more. A friend says to refuse because of tax. You’d keep about…', array['Nothing, as the tax eats all of it', '$600, the rest goes in tax', '$1,400, before the Medicare levy', '$2,000, as raises aren’t taxed'], null, null),
  ('c3-tax-6', 'c3-tax', 6, 2, 'A $200 work boot deduction, for someone with a 30% marginal rate, saves how many dollars of tax?', '{}', '$', null),
  ('c3-tax-7', 'c3-tax', 7, 2, 'Someone’s tax is $9,000 on an income of $60,000. Their average rate is…', array['9%', '15%', '30%', '60%'], null, null),
  ('c3-tax-8', 'c3-tax', 8, 3, 'Income goes from $44,000 to $46,000. How many dollars does the tax go up, before the Medicare levy and offsets?', '{}', '$', null),
  ('c3-tax-9', 'c3-tax', 9, 3, 'Two people both earn $50,000. A had $6,000 held back, B had $5,000. The tax they really owe is $5,520. After their returns…', array['A gets $480, B pays $520', 'A pays $480, B gets $520', 'Both get back the same amount', 'A gets $6,000, B gets $5,000'], null, null),
  ('c3-tax-10', 'c3-tax', 10, 3, '“I bought a $1,000 camera I didn’t need, because it’s tax deductible at 30%.” Suppose the claim is allowed. How did this go?', array['They’re $300 ahead', 'They’re $700 behind', 'They broke even', 'They’re $1,000 ahead'], null, null),
  ('c3-bank-1', 'c3-bank', 1, 1, 'A debit card takes money from…', array['The bank’s money', 'Your own account', 'Your credit limit', 'Next month’s pay'], null, null),
  ('c3-bank-2', 'c3-bank', 2, 1, 'A bank pays savers 3% and charges borrowers 8%. On $1,000, how many dollars is the gap for a year?', '{}', '$', null),
  ('c3-bank-3', 'c3-bank', 3, 1, '“Interest-free days” on a credit card usually need you to…', array['Pay the full balance on time', 'Pay the smallest amount', 'Spend over $1,000', 'Use the card every day'], null, null),
  ('c3-bank-4', 'c3-bank', 4, 2, 'A bank lends $100,000 at 6%. 2% of the loans are never repaid. Roughly how much is lost on those loans alone?', array['$120', '$2,000', '$6,000', '$12,000'], null, null),
  ('c3-bank-5', 'c3-bank', 5, 2, 'Why might a lender charge one person 9% and another 16%?', array['It thinks the second is more likely not to repay', 'The second person asked for a smaller loan', 'The first person has been alive for longer', 'The law sets one rate for each postcode'], null, null),
  ('c3-bank-6', 'c3-bank', 6, 2, 'A card has a $60 yearly fee and gives 0.5% back. How many dollars must you spend in a year to cover the fee?', '{}', '$', null),
  ('c3-bank-7', 'c3-bank', 7, 2, 'Which of these is protected up to $250,000 if your bank fails?', array['Shares you bought through the bank', 'A savings account at the bank', 'A fund the bank recommended', 'Gold kept in the bank’s vault'], null, null),
  ('c3-bank-8', 'c3-bank', 8, 3, 'You owe $900 on a card at 20% and have $900 in savings at 4%. You’ve no other savings. A sensible first step is to…', array['Keep both, as savings should never be touched', 'Pay off most of it, and keep a little for emergencies', 'Pay the minimum and wait for a better rate', 'Move the savings to an account paying 5%'], null, null),
  ('c3-bank-9', 'c3-bank', 9, 3, 'A bank offers savers 1% more than every other bank. What’s the most useful question?', array['Is there a condition, and does the rate end?', 'Is the bank’s logo one that people know?', 'Will the rate be even higher next week?', 'How many savers have joined it so far?'], null, null),
  ('c3-bank-10', 'c3-bank', 10, 3, 'A bank’s borrowers all lose their jobs in the same year. Why might it stop lending to people who could easily repay?', array['Losses have used up the money it can afford to risk', 'Banks aren’t allowed to lend during hard times', 'People with jobs stop wanting loans in bad years', 'It’s punishing everyone for a few late payers'], null, null),
  ('c3-scam-1', 'c3-scam', 1, 1, 'Your “bank” texts a number to call. The safest way to check is to…', array['Call the number in the text', 'Use the number in the bank’s own app', 'Reply and ask if it’s real', 'Wait and see if they text again'], null, null),
  ('c3-scam-2', 'c3-scam', 2, 1, 'Which is a push that scams rely on?', array['Giving you a week to think', 'Asking you to hurry', 'Telling you to ask your parents', 'Sending you their fee list'], null, null),
  ('c3-scam-3', 'c3-scam', 3, 1, 'You’ve just given away your card details. First, you…', array['Delete the message', 'Ring your bank', 'Wait to see if money goes', 'Post a warning online'], null, null),
  ('c3-scam-4', 'c3-scam', 4, 2, 'Someone offers you $100 to let $2,000 pass through your bank account. This is…', array['An easy job, as it’s not your money', 'Being a money mule, which can be a crime', 'Fine, so long as you keep no more than $100', 'Fine, if a friend was the one who asked you'], null, null),
  ('c3-scam-5', 'c3-scam', 5, 2, 'An investment site shows your $50 has become $90. To withdraw it, you must first pay $30 “tax”. What’s going on?', array['Tax has to be paid before every withdrawal', 'The balance is just a number they typed', 'The site is slow but probably real', 'You need to invest more to unlock it'], null, null),
  ('c3-scam-6', 'c3-scam', 6, 2, 'Why do scammers let you win a little at first?', array['It’s the law in most countries', 'They made an error with the numbers', 'It makes you trust them with much more', 'They want you to leave good reviews'], null, null),
  ('c3-scam-7', 'c3-scam', 7, 2, 'A caller knows your name, address and school. That shows…', array['They must be who they say they are', 'They know things that may have leaked or been posted', 'They work for the government or for your school', 'You’ve met them somewhere before'], null, null),
  ('c3-scam-8', 'c3-scam', 8, 3, '100,000 fake texts go out. 0.2% of people reply, and a quarter of them lose $400 each. How many dollars are stolen?', '{}', '$', null),
  ('c3-scam-9', 'c3-scam', 9, 3, 'Your grandfather is on the phone to “the police”, who say his bank staff are criminals and he must move his savings. What’s the best thing to do?', array['Tell him loudly that he’s being silly, and that everyone knows it’s a scam', 'Ask him to hang up, then call the police together on a number you look up', 'Take over the call yourself, and ask them to prove who they really are', 'Let him finish, since it’s his money and he’ll be upset if you interrupt'], null, null),
  ('c3-scam-10', 'c3-scam', 10, 3, 'A celebrity you like appears in a video recommending an investing app. The voice and face are perfect. What does that prove?', array['The celebrity uses the app themselves', 'The celebrity was at least paid to say it', 'Nothing, as videos can be faked very well now', 'The app must have been checked by the platform'], null, null),
  ('c3-supers-1', 'c3-supers', 1, 1, 'Who pays the super guarantee?', array['You, out of your wage', 'Your employer, on top', 'The government', 'Your bank'], null, null),
  ('c3-supers-2', 'c3-supers', 2, 1, 'You’re 18 and earn $250 this week. At 12%, how many dollars of super are due?', '{}', '$', null),
  ('c3-supers-3', 'c3-supers', 3, 1, 'For someone your age, super can generally be used from…', array['18, once you’re an adult', '60, once you retire', '30, for a first car', 'Any time, with a form'], null, null),
  ('c3-supers-4', 'c3-supers', 4, 2, 'Ella is 17 and works 12 hours a week at $22. How many dollars of super must be paid each week?', '{}', '$', null),
  ('c3-supers-5', 'c3-supers', 5, 2, 'A forgotten account holds $400 and is charged $80 a year. With no growth, how many years until it’s empty?', '{}', 'years', null),
  ('c3-supers-6', 'c3-supers', 6, 2, 'Why does a 1% fee matter more in super than in a holiday savings account?', array['Super fees are charged every single day', 'It’s charged on the whole balance, for decades', 'Holiday accounts don’t have any fees at all', 'The government adds extra tax to super fees'], null, null),
  ('c3-supers-7', 'c3-supers', 7, 2, 'A super fund’s “growth” option falls 15% in a year. Sam is 22. The most sensible reading is…', array['Sam has lost 15% for good', 'Something illegal has happened', 'Ordinary for that option, with 38 years to go', 'Sam should take the money out and wait'], null, null),
  ('c3-supers-8', 'c3-supers', 8, 3, '$1,000 grows at 6% for 40 years with no fee, or at 5% after a 1% fee. Without fees it’s about $10,286. With them it’s about…', array['$9,900, about 4% less', '$8,900, about 13% less', '$7,040, about 32% less', '$5,143, exactly half'], null, null),
  ('c3-supers-9', 'c3-supers', 9, 3, 'Your payslips say super was paid, but your fund’s app shows nothing for three months. You should…', array['Trust the payslip, since it’s an official record', 'Ask your boss, and tell the ATO if it isn’t fixed', 'Wait until you’re 60 to see if it turns up', 'Stop working until all of it has been paid'], null, null),
  ('c3-supers-10', 'c3-supers', 10, 3, 'Two friends retire at 60. Ana paid in $2,000 a year from 20 to 30, then stopped. Ben paid in $2,000 a year from 30 to 60. At 7% a year, who has more?', array['Ben, who paid in three times as much', 'Ana, by a little', 'They’re exactly equal', 'Ben, by about double'], null, null),
  ('c3-kai-1', 'c3-kai', 1, 2, 'Start with the notes. How many dollars should Kai have earned last week, before anything was taken off?', '{}', '$', 'Payslips'),
  ('c3-kai-2', 'c3-kai', 2, 2, 'The $25 for the uniform. What’s the best view of it?', array['Fair enough, as most jobs charge for uniforms', 'It shouldn’t be there: the deal said supplied, and nobody agreed to it', 'It’s fine, because it’s clearly shown on the payslip', 'It’s fine, as long as Kai gets to keep the uniform after leaving'], null, 'Payslips'),
  ('c3-kai-3', 'c3-kai', 3, 2, 'How many dollars is Kai short for the week in total?', '{}', '$', 'Payslips'),
  ('c3-kai-4', 'c3-kai', 4, 2, 'If the whole year goes like this, what will Kai’s income tax be?', array['15% of everything Kai earns, about $1,600', 'Nothing, as about $10,750 is under $18,200', '30%, because Kai has no tax-free threshold until 18', 'It can’t be known until Kai turns 18 and lodges a return'], null, 'Tax'),
  ('c3-kai-5', 'c3-kai', 5, 2, 'Now the ATO text. What gives it away most clearly?', array['The refund is an odd amount, not a round number of dollars', 'It’s a link with a deadline, about a refund Kai couldn’t have', 'The ATO only ever writes to people by letter, never by text', 'It doesn’t include Kai’s full name or address anywhere'], null, 'Scams'),
  ('c3-kai-6', 'c3-kai', 6, 2, 'Kai says yes to the 33-hour week. What changes that week, besides the pay?', array['Kai becomes a full-time worker with paid holidays', 'Super is due: 12% of about $634, so roughly $76', 'Kai will be taxed at 30% on all of the hours over 30', 'Nothing changes, because Kai is still under 18'], null, 'Super'),
  ('c4-wild-1', 'c4-wild', 1, 1, 'Volatility describes…', array['How much returns bounce around', 'How much a fund charges you', 'How many companies it holds', 'How long it’s been running'], null, null),
  ('c4-wild-2', 'c4-wild', 2, 1, 'A fund averages 8% with a swing of 10%. About 2 years in 3 land between…', array['0% and 8%', '−2% and 18%', '8% and 18%', '−12% and 28%'], null, null),
  ('c4-wild-3', 'c4-wild', 3, 2, 'A fund averages 7% with a swing of 15%. A year two swings below average is what percent? Type it without the minus sign.', '{}', 'percent', null),
  ('c4-wild-4', 'c4-wild', 4, 2, 'Funds X and Y both average 6%. X’s swing is 4%, Y’s is 18%. Over one year, which is more likely to lose money?', array['X, as its average return is the smaller one', 'Y, as its range reaches well below zero', 'Equal, as the two averages are the same', 'Neither, as both averages are positive'], null, null),
  ('c4-wild-5', 'c4-wild', 5, 2, 'About one year in five was a loss for Australian shares over 124 years. That means…', array['Exactly one loss in every five-year stretch', 'After four good years, a bad one is certain', 'Losses come unevenly, sometimes back to back', 'The next loss will be five years after the last'], null, null),
  ('c4-wild-6', 'c4-wild', 6, 2, '$4,000 is in a fund that falls 35%. How many dollars are left?', '{}', '$', null),
  ('c4-wild-7', 'c4-wild', 7, 3, 'A fund says it has returned exactly 1% every month for six years, never up or down. The most sensible reaction is…', array['Relief: it has no risk at all', 'Suspicion: real investments don’t move like that', 'Interest: it must have a very clever manager', 'Boredom: other funds do much better than that'], null, null),
  ('c4-wild-8', 'c4-wild', 8, 3, 'Fund P: average 9%, swing 20%. Fund Q: average 6%, swing 8%. In an ordinary bad year, one swing below average, P does worse by how many percentage points?', '{}', 'points', null),
  ('c4-wild-9', 'c4-wild', 9, 3, 'By the two-swing rule, a −35% year should come about once in 100 years for a certain fund. It’s happened three times in 60. The best conclusion is…', array['The fund has been extremely unlucky three times', 'The rule underestimates how often extremes happen', 'The fund will now be calm for a long time', 'Someone has recorded the returns incorrectly'], null, null),
  ('c4-wild-10', 'c4-wild', 10, 3, 'Two people hold the same fund. It falls 25%. For Ana it’s a disaster. For Ben it isn’t. What’s the most likely difference?', array['Ben understands standard deviation better', 'Ana needs the money this year and Ben doesn’t', 'Ana paid a slightly higher fee than Ben', 'Ben has a different version of the fund'], null, null),
  ('c4-fall-1', 'c4-fall', 1, 1, '$100 falls 20%, then rises 20%. How many dollars now?', '{}', '$', null),
  ('c4-fall-2', 'c4-fall', 2, 1, 'After a 20% fall, getting back to the start takes a rise of…', array['20%', '25%', '30%', '40%'], null, null),
  ('c4-fall-3', 'c4-fall', 3, 2, 'An investment falls 60%. It needs to rise how many percent to recover?', '{}', 'percent', null),
  ('c4-fall-4', 'c4-fall', 4, 2, 'Returns are +20%, −10%, +10%. $1,000 becomes…', array['$1,200', '$1,188', '$1,066', '$1,320'], null, null),
  ('c4-fall-5', 'c4-fall', 5, 2, 'A market recovered from every past fall. A single company’s share falls 80%. What can you say?', array['It will recover too, given enough time', 'It might never recover, as companies can fail', 'It must recover faster, as it fell further', 'It’s now 80% cheaper, so it’s a bargain'], null, null),
  ('c4-fall-6', 'c4-fall', 6, 2, 'A drawdown is…', array['Taking money out of an account', 'The fall from a peak to a low', 'The tax on a loss you’ve made', 'A yearly fee charged in bad years'], null, null),
  ('c4-fall-7', 'c4-fall', 7, 3, 'A fund falls 40% and then grows 8% a year. About how many years until it’s back? (1.08⁶ is 1.59, 1.08⁷ is 1.71.)', array['About 5 years', 'Between 6 and 7', 'About 8 years', 'About 10 years'], null, null),
  ('c4-fall-8', 'c4-fall', 8, 3, 'Fund A returns 5% every year. Fund B alternates +25% and −15%, which also averages 5%. After two years, $1,000 in B is how many dollars behind A?', '{}', '$', null),
  ('c4-fall-9', 'c4-fall', 9, 3, 'Someone sells after a 30% fall and buys back after a 25% rise from the bottom. Compared with doing nothing, they…', array['Saved themselves the whole 30% fall', 'Missed the 25% rise, for nothing in return', 'Ended up level with those who stayed', 'Gained 5%, the gap between the two'], null, null),
  ('c4-fall-10', 'c4-fall', 10, 3, 'Two plans have the same average return. Plan 1 lost 10% at worst, Plan 2 lost 55%. Why might Plan 1 leave you with more?', array['A big loss leaves a small base for later gains', 'Plan 2 must have been charged higher fees', 'Plan 1 always beats Plan 2 in good years', 'Average return already includes the losses'], null, null),
  ('c4-two-1', 'c4-two', 1, 1, 'Two funds each swing 20% and move exactly together. You hold half of each. The mix swings about…', array['0%', '10%', '14%', '20%'], null, null),
  ('c4-two-2', 'c4-two', 2, 1, 'Fund A falls 10% and fund B rises 4%. You hold $500 in each. By how many dollars are you down?', '{}', '$', null),
  ('c4-two-3', 'c4-two', 3, 2, 'You own a world shares fund. Which would probably spread your risk least?', array['A bond fund', 'A US technology fund', 'A property fund', 'Cash in the bank'], null, null),
  ('c4-two-4', 'c4-two', 4, 2, 'A fund averages 6% with a 20% swing. A year of −14% is…', array['Proof something broke', 'Near the edge of ordinary', 'Impossible', 'A sign next year will be good'], null, null),
  ('c4-two-5', 'c4-two', 5, 3, 'Someone says: “These two funds had a correlation of −0.4 for ten years, so one will always protect me.” What’s wrong?', array['Correlation can’t be a negative number', '−0.4 means they move in opposite ways every single year', 'It’s a tendency from the past, not a promise', 'Ten years is far too long to measure it over'], null, null),
  ('c4-two-6', 'c4-two', 6, 2, '60% of your money is in a fund that rises 10%. 40% is in one that falls 5%. How many percent does the mix move?', '{}', 'percent', null),
  ('c4-two-7', 'c4-two', 7, 2, 'Two funds each average 6%. You mix them half and half. The mix’s average return is…', array['Higher than 6%, as mixing adds return', '6%, though the ride may be calmer', 'Lower than 6%, as mixing costs return', 'Impossible to say without the correlation'], null, null),
  ('c4-two-8', 'c4-two', 8, 3, 'You hold two unrelated funds, half each. One swings 6%, the other 8%. What is the mix’s swing, in percent?', '{}', 'percent', null),
  ('c4-two-9', 'c4-two', 9, 3, 'Your fund swings 10%. You move a tenth of the money to a wilder fund that swings 30%, with a correlation of −0.5. The mix now swings…', array['More than 10%, since you added a wilder fund', 'About 8%, calmer than what you started with', 'Exactly 12%, the weighted average of the two', 'About 20%, halfway between the two of them'], null, null),
  ('c4-two-10', 'c4-two', 10, 3, 'In calm years, two funds have a correlation of 0.2. In the worst months, it’s 0.8. What does that mean for you?', array['The average is 0.5, so plan using that', 'The spreading works least when you need it most', 'The funds must have swapped what they hold', 'One of the two numbers has been measured wrongly'], null, null),
  ('c4-time-1', 'c4-time', 1, 1, 'Your time horizon is…', array['How long until you need the money', 'How old you are at the moment', 'How long the fund has existed', 'How often you check the price'], null, null),
  ('c4-time-2', 'c4-time', 2, 1, 'As the years go by, the chance of ending behind in a broad growth fund usually…', array['Rises', 'Falls', 'Stays the same', 'Becomes zero'], null, null),
  ('c4-time-3', 'c4-time', 3, 2, 'You invest $60 when the price is $6, and $60 when it’s $4. How many dollars is your average cost per unit?', '{}', '$', null),
  ('c4-time-4', 'c4-time', 4, 2, 'Which money suits a bumpy growth fund least?', array['Retirement money for a 25-year-old', 'Rent due in three months', 'A gift for a newborn’s 21st birthday', 'Savings for “one day, no idea what”'], null, null),
  ('c4-time-5', 'c4-time', 5, 2, 'As the years pass, the gap in dollars between a lucky and an unlucky result…', array['Shrinks, since time evens things out', 'Grows, since small differences compound', 'Stays the same, since the fund is the same', 'Disappears after ten years'], null, null),
  ('c4-time-6', 'c4-time', 6, 2, 'Why do many people hold calmer investments as their date gets close?', array['Calm investments always return more', 'There’s less time to recover from a fall', 'Fees on growth funds rise as you get older', 'The law says they have to do it'], null, null),
  ('c4-time-7', 'c4-time', 7, 3, 'Returns of +20%, +10% and −30% arrive in some order. Lee starts with $10,000 and adds nothing. Which order leaves Lee best off?', array['The bad year first', 'The bad year last', 'The bad year in the middle', 'The order makes no difference'], null, null),
  ('c4-time-8', 'c4-time', 8, 3, 'Now Mai adds $1,000 at the start of each year for three years, with the same three returns. Mai ends up best when the bad year comes…', array['First', 'Last', 'In the middle', 'It makes no difference'], null, null),
  ('c4-time-9', 'c4-time', 9, 3, 'A chart shows that shares beat cash in every 20-year period in one country. What’s the best caution?', array['20 years is too short a time to show anything at all', 'One country’s past isn’t every country’s future', 'Cash must have been measured the wrong way', 'The chart should have used one-year periods'], null, null),
  ('c4-time-10', 'c4-time', 10, 3, '$1,000 grows for 20 years. The lucky case is $8,890 and the unlucky one is $1,141. Prices rise 3% a year. In today’s money, the unlucky case is worth about…', array['$1,141', '$830', '$632', '$2,061'], null, null),
  ('c4-bonds-1', 'c4-bonds', 1, 1, 'When interest rates rise, the price of an existing bond usually…', array['Rises', 'Falls', 'Doesn’t move', 'Goes to zero'], null, null),
  ('c4-bonds-2', 'c4-bonds', 2, 1, 'A $1,000 bond pays 4%. How many dollars does it pay each year?', '{}', '$', null),
  ('c4-bonds-3', 'c4-bonds', 3, 2, 'Which bond’s price moves most when rates change?', array['1 year left', '3 years left', '7 years left', '20 years left'], null, null),
  ('c4-bonds-4', 'c4-bonds', 4, 2, 'A bond will pay $1,050 in exactly one year. New one-year bonds pay 5%. What is it worth today, in dollars?', '{}', '$', null),
  ('c4-bonds-5', 'c4-bonds', 5, 2, 'You hold a sound government bond to its last day. Its price fell 15% along the way. At the end you get…', array['Your $1,000 minus 15%', 'The full $1,000', 'Only the yearly payments', 'Whatever the market price is'], null, null),
  ('c4-bonds-6', 'c4-bonds', 6, 2, 'A company bond pays 9% when government bonds pay 4%. The extra 5% is mostly…', array['A gift to loyal customers', 'Payment for the chance it won’t pay back', 'A mistake that will be fixed soon', 'Because the company makes more profit'], null, null),
  ('c4-bonds-7', 'c4-bonds', 7, 3, 'A bond pays $1,040 in one year. Someone sells it to you for $990. How many percent will you earn, to one decimal place?', '{}', 'percent', null),
  ('c4-bonds-8', 'c4-bonds', 8, 3, 'Everyone expects rates to rise next month, and they do, by just what was expected. The bond price that day…', array['Falls sharply, as rates have gone up', 'Rises sharply, as the wait is over', 'Hardly moves, as the price already knew', 'Can’t be traded until the next day'], null, null),
  ('c4-bonds-9', 'c4-bonds', 9, 3, 'In 2022 shares and bonds fell together. Why didn’t bonds cushion the fall this time?', array['Bonds had been replaced by shares inside most funds', 'One cause, fast-rising rates, hit both at once', 'Too many people had bought bonds the year before', 'Bonds only cushion falls in even-numbered years'], null, null),
  ('c4-bonds-10', 'c4-bonds', 10, 3, 'Rates jump and a bond fund falls 10%. You plan to hold it for 15 years and keep adding money. In the long run the rate rise is…', array['Purely bad, as the fall can never be undone', 'Partly good, as new money and payments earn more', 'Irrelevant, as bond funds don’t depend on rates', 'Purely good, as the fall wasn’t real'], null, null),
  ('c4-stress-1', 'c4-stress', 1, 2, 'Run test 1 on Jo’s mix. How many dollars are left?', '{}', '$', 'The maths'),
  ('c4-stress-2', 'c4-stress', 2, 2, 'After test 1, roughly how much must the mix rise to get back to $20,000?', array['27%, the same as it fell', '37%, as it’s climbing from less', '54%, double the fall', '73%, what’s left after the fall'], null, 'The maths of a fall'),
  ('c4-stress-3', 'c4-stress', 3, 2, '“It’s balanced: four different things.” What does the file say?', array['It is: four is enough to call a mix balanced', 'It isn’t: 70% is shares, and two funds share the same giants', 'It isn’t: there should be at least ten funds in any mix', 'It is: bonds and cash make up most of the money'], null, 'Two funds, one ride'),
  ('c4-stress-4', 'c4-stress', 4, 2, 'Now test 2. The mix loses 10.5%, and the bonds don’t help. What’s the lesson?', array['Bonds are useless in a crash, and should be sold', 'A cushion that works in one storm can fail in another', 'Test 2 must be wrong, as bonds are always the safe part', 'Cash is the only thing that anyone should ever own'], null, 'Bonds and rates'),
  ('c4-stress-5', 'c4-stress', 5, 2, 'Run test 1 on the other mix. How many dollars of the $20,000 are left?', '{}', '$', 'The maths'),
  ('c4-stress-6', 'c4-stress', 6, 2, 'Which statement about the two mixes would you defend in front of Jo?', array['The first is better, as it has more shares and will grow more', 'The second fits what Jo said, and gives up some growth to do it', 'The second is better for everyone, as it falls less in both tests', 'They’re the same, since both hold shares, bonds and cash'], null, 'Your judgement'),
  ('c5-priced-1', 'c5-priced', 1, 1, '“Priced in” means…', array['Already allowed for in the price', 'Too expensive for most people', 'Listed on the share market', 'Sold with a fee included'], null, null),
  ('c5-priced-2', 'c5-priced', 2, 1, 'What moves a share price most on the day of a report?', array['Whether profit went up or down since last year', 'How different it was from what people expected', 'How long the report is, and who has signed it', 'How well known the company is around the world'], null, null),
  ('c5-priced-3', 'c5-priced', 3, 2, 'A share at $50 is priced at 25 times profit. How many dollars of profit a share is that?', '{}', '$', null),
  ('c5-priced-4', 'c5-priced', 4, 2, 'Everyone expects a firm to lose a big customer. It’s announced on Tuesday. The price most likely…', array['Falls sharply that day', 'Hardly moves', 'Rises sharply that day', 'Stops trading for good'], null, null),
  ('c5-priced-5', 'c5-priced', 5, 2, 'A share is $40, at 20 times an expected $2 profit. It reports $1.80, and the multiple stays at 20. How many dollars is the new price?', '{}', '$', null),
  ('c5-priced-6', 'c5-priced', 6, 2, '“It’s the best company in the world, so its shares must be a good buy.” What’s missing?', array['Nothing, great companies are always good buys', 'What you’d have to pay for it', 'How many people work there', 'Which country it started in'], null, null),
  ('c5-priced-7', 'c5-priced', 7, 3, 'Profit was expected to rise 10% and rose 10%. The shares fell 12%. Which would best explain it?', array['The report warned that next year looks weak', 'The profit number was exactly as expected', 'The shares had been rising for a month', 'Some people sell on the day of every report'], null, null),
  ('c5-priced-8', 'c5-priced', 8, 3, 'Expected profit is $4 and the price is $60. The report shows $4.40, and people now pay only 13 times profit. The price is…', array['$66', '$57.20', '$52', '$60'], null, null),
  ('c5-priced-9', 'c5-priced', 9, 3, 'You read that a firm has a new product. The article is three days old. Trading on it is most like…', array['Being early, as most people don’t read much', 'Arriving at a sale after everyone else has been', 'A sure thing, if the product is good', 'Breaking the law, as it’s inside information'], null, null),
  ('c5-priced-10', 'c5-priced', 10, 3, 'Two companies both grow profit 15% a year for ten years. A cost 12 times profit at the start, B cost 45 times. Both end at 18 times. Who did better, and why?', array['Equal, as profit grew by just the same amount', 'A’s owners: they paid less for the same growth', 'B’s owners: a high price shows higher quality', 'You can’t say without knowing the dividends'], null, null),
  ('c5-cheap-1', 'c5-cheap', 1, 1, 'P/E tells you…', array['Dollars paid for each $1 of yearly profit', 'How much the price rose this year', 'The number of shares in the company', 'How much of the profit is paid out'], null, null),
  ('c5-cheap-2', 'c5-cheap', 2, 1, 'A share costs $45 and the profit a share is $3. What is the P/E?', '{}', 'times', null),
  ('c5-cheap-3', 'c5-cheap', 3, 2, 'A company has 50 million shares at $6. What is its market value, in millions of dollars?', '{}', 'million', null),
  ('c5-cheap-4', 'c5-cheap', 4, 2, 'A $90 share splits 3 for 1. You owned 10. Now you have…', array['30 shares at about $30, worth $900', '30 shares at $90, worth $2,700', '10 shares at $30, worth $300', '10 shares at $90, worth $900'], null, null),
  ('c5-cheap-5', 'c5-cheap', 5, 2, 'Which best explains a P/E of 60?', array['The company is sixty years old', 'People expect profit to grow a lot', 'The company has sixty million shares', 'The price has risen 60% this year'], null, null),
  ('c5-cheap-6', 'c5-cheap', 6, 2, 'Two supermarkets have P/Es of 22 and 9. The first question to ask is…', array['Which of the two has the nicer shops and staff?', 'Why does the crowd expect less from the second?', 'Which of the two has the lower share price today?', 'Can I buy more shares of the second for my money?'], null, null),
  ('c5-cheap-7', 'c5-cheap', 7, 3, 'A share is at 30 times profit. Profit grows 25% a year for three years, and the price doesn’t move. What’s the P/E now, to the nearest whole number?', '{}', 'times', null),
  ('c5-cheap-8', 'c5-cheap', 8, 3, 'A mining company has a P/E of 4, after a year when its metal hit a record price. This is most likely…', array['A bargain, as 4 is lower than almost anything', 'A sign the crowd expects profit to fall back', 'A mistake in the way the profit was added up', 'Proof that the company is badly managed'], null, null),
  ('c5-cheap-9', 'c5-cheap', 9, 3, 'Company M loses money, so it has no P/E. A friend says: “No P/E means it can’t be overpriced.” The best reply is…', array['True, you can’t overpay when there’s no ratio', 'No ratio just means you need another way to judge it', 'True, as companies that lose money are always cheap', 'False, as a company with no P/E is worth nothing'], null, null),
  ('c5-cheap-10', 'c5-cheap', 10, 3, 'Company R borrows to buy back a tenth of its shares. Total profit stays at $90 million, shares go from 100 million to 90 million. Profit a share rises 11%. What’s the fair comment?', array['The business is 11% better than it was before', 'The slices got bigger, and so did the debt', 'Nothing changed in any way for the owners', 'The company has broken a rule by doing this'], null, null),
  ('c5-bubble-1', 'c5-bubble', 1, 1, 'Leverage means…', array['Investing with borrowed money', 'Owning many different companies', 'Selling at the highest price', 'Having a lot of experience'], null, null),
  ('c5-bubble-2', 'c5-bubble', 2, 1, 'You have $1,000 and borrow $1,000 to buy shares. They fall 30%. How many dollars of your own are left?', '{}', '$', null),
  ('c5-bubble-3', 'c5-bubble', 3, 2, 'Which reason for buying sounds most like a bubble?', array['“It makes $2 a share and costs $24”', '“It’s gone up every month, so it will keep going”', '“I use the product and it’s well made”', '“It pays a dividend and I plan to hold it”'], null, null),
  ('c5-bubble-4', 'c5-bubble', 4, 2, 'Why can a small fall turn into a crash when many people have borrowed?', array['Lenders force sales, and those push prices lower', 'The government stops all trading straight away', 'Borrowers are always the worst investors', 'Companies stop making profits on that day'], null, null),
  ('c5-bubble-5', 'c5-bubble', 5, 2, 'An investor said in 1996 that shares were too high. Prices kept rising until 2000, then crashed. This investor was…', array['Right about price, and useless about timing', 'Wrong, as prices went up for four years', 'Right, and should have borrowed to bet on it', 'Lucky, as nobody could have known anything'], null, null),
  ('c5-bubble-6', 'c5-bubble', 6, 2, 'An index falls 78%. It must then rise by about how many percent to get back?', '{}', 'percent', null),
  ('c5-bubble-7', 'c5-bubble', 7, 3, 'You have $1,000 and borrow $4,000. What fall, in percent, wipes out all your money?', '{}', 'percent', null),
  ('c5-bubble-8', 'c5-bubble', 8, 3, 'A technology changes the world, as promised. Its early investors still lose most of their money. How?', array['They must have sold in the wrong year, as the technology won', 'The price had assumed even more, or rivals took the profit', 'World-changing technologies never make money for anyone', 'The technology must have been copied by other companies'], null, null),
  ('c5-bubble-9', 'c5-bubble', 9, 3, 'A fund manager says: “I know it’s a bubble. I’m staying in while the music plays.” What’s the main weakness?', array['Nothing, as long as they admit it’s a bubble', 'It relies on getting out before others with the same plan', 'Fund managers aren’t allowed to say things like that', 'Music has no connection to how share prices behave'], null, null),
  ('c5-bubble-10', 'c5-bubble', 10, 3, 'Over ten years, a sensible person avoids five things they think are bubbles. Three crash. Two keep growing for the whole ten years. How did they do?', array['Badly, as they missed the two companies that grew the most', 'Perfectly, as avoiding something can never lose you money', 'You can’t tell without what they did instead, and the sizes', 'Badly, as they were wrong about two companies out of five'], null, null),
  ('c5-brain-1', 'c5-brain', 1, 1, 'Judging a price by the first number you saw is called…', array['Anchoring', 'Spreading', 'Compounding', 'Averaging'], null, null),
  ('c5-brain-2', 'c5-brain', 2, 1, 'In the study of 66,465 households, those who traded most…', array['Beat the market', 'Matched the market', 'Earned less than the market', 'Lost all their money'], null, null),
  ('c5-brain-3', 'c5-brain', 3, 2, '“It’s gone up five days in a row, so it’ll go up tomorrow.” This is…', array['Loss aversion', 'Recency bias', 'Anchoring', 'Good research'], null, null),
  ('c5-brain-4', 'c5-brain', 4, 2, 'You trade 20 times a year and each costs 0.25% of the money. How many percent a year does that cost?', '{}', 'percent', null),
  ('c5-brain-5', 'c5-brain', 5, 2, 'Which rule would help most in a crash?', array['Decide on the day, using the latest news and how the market feels', 'Written last year: “If it falls 25%, I wait a week and reread my plan”', 'Sell quickly while you still can, so you can think clearly afterwards', 'Ask three friends who also invest, and go with the majority view'], null, null),
  ('c5-brain-6', 'c5-brain', 6, 2, 'You own shares worth $600 that you bought for $1,000. You believe they’re worth $500. The $1,000 is…', array['The price you should wait for', 'No longer relevant to the choice', 'Proof that you should buy more', 'What the shares are really worth'], null, null),
  ('c5-brain-7', 'c5-brain', 7, 3, 'A fund beat the market five years running. New money floods in, and the next five years are average. The people who joined late mostly fell for…', array['Loss aversion, as they hated to lose', 'Recency bias, taking a streak for a rule', 'Anchoring, fixed on what they’d paid', 'Bad luck, which nobody could have seen'], null, null),
  ('c5-brain-8', 'c5-brain', 8, 3, 'Sam checks a share 30 times a day. Kim checks twice a year. It ends the year up 6%. Who had the worse year, and why?', array['Kim, as she missed every chance to sell at the top', 'Sam, who felt every fall on the way to the same result', 'Neither, as they both ended the year up by the same 6%', 'Kim, as checking so rarely is a careless way to invest'], null, null),
  ('c5-brain-9', 'c5-brain', 9, 3, 'You say you’re “90% sure” about ten different guesses. A well-judged person would get about…', array['All 10 right', '9 right', '5 right', 'You can’t tell'], null, null),
  ('c5-brain-10', 'c5-brain', 10, 3, 'Two funds are the same. One sends a daily alert, the other a yearly letter. Over 20 years, why might the second group end up with more?', array['The letter contains better information', 'Fewer nudges to act, so fewer costly moves', 'Yearly letters are cheaper to send out', 'Daily alerts slow down how a fund grows'], null, null),
  ('c5-evidence-1', 'c5-evidence', 1, 1, 'Only counting the funds that still exist is…', array['Survivorship bias', 'A benchmark', 'A sample size', 'Leverage'], null, null),
  ('c5-evidence-2', 'c5-evidence', 2, 1, '64 people flip a coin 3 times. About how many get three heads?', '{}', 'people', null),
  ('c5-evidence-3', 'c5-evidence', 3, 2, 'A chart shows sales “soaring”. The axis runs from 98 to 101. The real rise is about…', array['3%', '30%', '101%', '98%'], null, null),
  ('c5-evidence-4', 'c5-evidence', 4, 2, '“My picks rose 30% last year.” The best next question is…', array['How did you get so good at this?', 'What did the market do last year?', 'Which one of them rose the most?', 'Will they rise by 30% next year?'], null, null),
  ('c5-evidence-5', 'c5-evidence', 5, 2, 'Towns with more firefighters have more fires. The best explanation is…', array['Firefighters cause fires', 'Bigger towns have more of both', 'Fires attract new firefighters', 'It’s a mistake in the data'], null, null),
  ('c5-evidence-6', 'c5-evidence', 6, 2, 'A company started 25 funds. 10 closed. Of the 15 left, 9 beat the market. At worst, what percentage of all 25 beat it?', '{}', 'percent', null),
  ('c5-evidence-7', 'c5-evidence', 7, 3, '4,096 people predict up or down with no skill. After how many correct calls in a row would you expect just one person to be left?', '{}', 'calls', null),
  ('c5-evidence-8', 'c5-evidence', 8, 3, 'Someone tests 100 trading rules on old data and shows you the best one. It “would have made 25% a year”. Why be careful?', array['Old data is always recorded incorrectly', 'The best of 100 looks good even if all are useless', '25% a year isn’t enough to be worth the risk', 'Trading rules aren’t allowed to be tested'], null, null),
  ('c5-evidence-9', 'c5-evidence', 9, 3, '“People who read our newsletter are richer than average, so our tips work.” The best alternative explanation is…', array['Richer people are more likely to buy a newsletter', 'The newsletter must be sold at a very low price', 'Average people aren’t able to follow the tips', 'The tips must work only for some of the readers'], null, null),
  ('c5-evidence-10', 'c5-evidence', 10, 3, 'Two studies: A followed 50,000 people for 20 years and found a small effect. B followed 30 people for a month and found a huge one. Which deserves more weight?', array['B, because the effect was much larger', 'A, because small samples throw up big flukes', 'Neither, because the two don’t agree', 'Both equally, as each one is a study'], null, null),
  ('c5-file08-1', 'c5-file08', 1, 2, 'Check the post. Will had $10,000 on 1 January 2008. How many dollars at the end of 2009?', '{}', '$', 'The maths of a fall'),
  ('c5-file08-2', 'c5-file08', 2, 2, 'Now carry Will on to the end of 2013. Which is right?', array['He was still behind, at about $9,000', 'He’d just got ahead, at about $10,800', 'He’d nearly doubled, to about $18,000', 'He was exactly level, at $10,000'], null, 'Compounding'),
  ('c5-file08-3', 'c5-file08', 3, 2, 'Xan’s loan is still $10,000 at the end of 2008. Ignoring interest, how many dollars of Xan’s own money are left?', '{}', '$', 'Bubbles and borrowing'),
  ('c5-file08-4', 'c5-file08', 4, 2, 'Vera kept $5,960 in the bank at 4%. By the end of 2013 it was about $7,250, against Will’s $10,830. What can you fairly conclude?', array['Selling in a crash is always a mistake, and this proves it', 'Selling had a cost here, but Vera couldn’t have known in 2008', 'Vera was foolish, as anyone could see 2009 would be good', 'Will was the more skilled investor of the two of them'], null, 'What the price knows'),
  ('c5-file08-5', 'c5-file08', 5, 2, 'Look at the headlines. As a guide to what to do, they were…', array['Useful, since they told people when to get out', 'Gloomiest near the bottom, and cheerful near the top', 'Useless, as none of them contained any true facts', 'Accurate, as shares were finished for a generation'], null, 'Judge the evidence'),
  ('c5-file08-6', 'c5-file08', 6, 2, 'Which lesson from the file would you defend?', array['Shares always come back quickly, so crashes don’t matter', 'Never own shares, since a year like 2008 could come again', 'Plan for a fall like this before it comes, and don’t borrow', 'Wait for the gloomiest headline, then put in everything'], null, 'Your judgement'),
  ('c6-fees-1', 'c6-fees', 1, 1, 'A fund charges 0.8% a year. On $5,000, how many dollars is that for one year?', '{}', '$', null),
  ('c6-fees-2', 'c6-fees', 2, 2, 'An app charges $3 a month. You have $300 in it. As a percentage of your balance, that’s how much a year?', '{}', 'percent', null),
  ('c6-fees-3', 'c6-fees', 3, 2, 'App A costs $48 a year. App B costs 0.4% a year. At what balance, in dollars, do they cost the same?', '{}', '$', null),
  ('c6-fees-4', 'c6-fees', 4, 2, 'A fund falls 8% and charges 1%. The fee that year is…', array['Zero, as fees are only charged on gains', 'Still charged, so you’re about 9% down', 'Refunded, as the fund lost money for you', 'Doubled, to make up for the loss'], null, null),
  ('c6-fees-5', 'c6-fees', 5, 2, 'Which is the best reason to pay a higher fee?', array['The fund’s name is famous all over the world', 'It buys something you need and can’t get cheaper', 'It did best of all the funds you could buy last year', 'Higher fees attract better managers to the fund'], null, null),
  ('c6-fees-6', 'c6-fees', 6, 3, 'A fund earns 12% before fees. It charges 2%, then 20% of what’s left. How many percent do you get?', '{}', 'percent', null),
  ('c6-fees-7', 'c6-fees', 7, 3, 'Over 30 years at 7% before fees, a 1% fee takes about 25% of the final balance. Over 60 years it takes about…', array['25%, as the rate is the same', '30%, slightly more', '43%', '50%, exactly double'], null, null),
  ('c6-fees-8', 'c6-fees', 8, 3, 'Fund H charges 1.4% and beat the market by 0.5% a year after fees, for ten years. The best next question is…', array['Can I put everything I have in it?', 'Out of how many funds, and did it take more risk?', 'Why isn’t the fee higher, if it’s so good?', 'Will it do the same for the next ten years?'], null, null),
  ('c6-fees-9', 'c6-fees', 9, 3, 'You have $4,000 in a fund charging 1.2%. Moving to one at 0.2% costs $60 once. With no growth, after how many months does moving pay for itself?', '{}', 'months', null),
  ('c6-fees-10', 'c6-fees', 10, 3, 'A free app has no fees at all, and a big advertising budget. The analyst’s question is…', array['How long will it stay free for?', 'How does it make money, and could that cost me?', 'Why don’t all of the others copy it?', 'Is the app well designed and simple to use?'], null, null),
  ('c6-worth-1', 'c6-worth', 1, 1, 'You need 10% a year. What is $1,100, arriving in one year, worth to you today? Answer in dollars.', '{}', '$', null),
  ('c6-worth-2', 'c6-worth', 2, 2, 'The return people need rises from 5% to 7%. The cash forecast doesn’t change. The value…', array['Rises, returns are higher', 'Falls', 'Stays the same, the cash is the same', 'Can’t be known'], null, null),
  ('c6-worth-3', 'c6-worth', 3, 2, 'Which would fall most if the return needed went up?', array['$1,000 arriving next year', '$1,000 arriving in 5 years', '$1,000 arriving in 20 years', 'All by the same share'], null, null),
  ('c6-worth-4', 'c6-worth', 4, 2, 'A company reports record profit and its shares drop 8% that day. The best explanation is…', array['The company’s report must have had a mistake in it', 'People had expected even more', 'Profit has no real effect on share prices', 'Traders always sell when the news is good'], null, null),
  ('c6-worth-5', 'c6-worth', 5, 3, 'A video says a company is “worth exactly $41.37 a share”. What should you ask first?', array['How many people have watched it so far?', 'What cash and what return did it assume?', 'Can those shares be bought right now?', 'What was it worth this time last year?'], null, null),
  ('c6-worth-6', 'c6-worth', 6, 2, 'You need 10% a year. What is $1,210, arriving in two years, worth today, in dollars?', '{}', '$', null),
  ('c6-worth-7', 'c6-worth', 7, 3, 'A sign will pay you $400 a year for ever. You need 8%. What is it worth today, in dollars?', '{}', '$', null),
  ('c6-worth-8', 'c6-worth', 8, 3, 'Using the forever rule, the return people need goes from 5% to 4%. A steady $100 a year goes from $2,000 to…', array['$1,600, 20% lower', '$2,020, about 1% higher', '$2,500, 25% higher', '$4,000, double what it was'], null, null),
  ('c6-worth-9', 'c6-worth', 9, 3, 'Your value for a company is $50 a share. It trades at $30. The wisest first thought is…', array['Everyone else has made a mistake, so buy before they notice', 'What does the crowd know that my forecast doesn’t?', 'My method must be broken, so stop using it', 'The price is bound to reach $50 by next year'], null, null),
  ('c6-worth-10', 'c6-worth', 10, 3, 'A business will pay $1,000 in one year and $1,000 in two years, then close. At 10%, what is it worth today, to the nearest dollar?', '{}', '$', null),
  ('c6-report-1', 'c6-report', 1, 1, 'Which page shows what a company owns and owes on one day?', array['Income statement', 'Balance sheet', 'Cash flow statement', 'The chair’s letter'], null, null),
  ('c6-report-2', 'c6-report', 2, 2, 'Profit is $20m. Customers owe $6m more than last year and stock rose $4m. How many millions of cash came from trading?', '{}', 'million', null),
  ('c6-report-3', 'c6-report', 3, 2, 'Sales grew 5%. Money owed by customers grew 45%. The first question is…', array['Why are customers taking so long to pay?', 'Why didn’t sales grow by 45% as well?', 'How many customers does the company have?', 'When will the dividend be going up?'], null, null),
  ('c6-report-4', 'c6-report', 4, 2, 'A company makes a sale on 28 June and is paid on 15 August. Its year ends on 30 June. This year’s accounts show…', array['Neither the profit nor the cash', 'The profit, but not the cash', 'The cash, but not the profit', 'Both the profit and the cash'], null, null),
  ('c6-report-5', 'c6-report', 5, 2, '“Profit before one-off costs” was $30m. One-offs were $11m this year, $9m last year and $12m the year before. A fair view is…', array['Use $30m, since one-offs shouldn’t count', 'Use about $19m, since they happen every year', 'Use $41m, by adding the one-offs back in', 'Ignore the profit completely this year'], null, null),
  ('c6-report-6', 'c6-report', 6, 3, 'Profit $6m. Owed by customers up $2m. Owed to suppliers up $5m. New equipment $7m. By how many millions did cash change?', '{}', 'million', null),
  ('c6-report-7', 'c6-report', 7, 3, 'A fast-growing shop chain is profitable but has negative cash every year. When is that most reasonable?', array['When customers take longer to pay each year', 'When it’s opening shops that go on to earn well', 'When it borrows to pay a rising dividend', 'When unsold stock grows faster than sales'], null, null),
  ('c6-report-8', 'c6-report', 8, 3, 'Company Z changes how long it says its machines last, from 5 years to 10. Profit jumps. What changed in the business?', array['It became more efficient, so each year costs less', 'Nothing: the same cost is spread over more years', 'It bought better machines that will last longer', 'Its sales must have gone up by the same amount'], null, null),
  ('c6-report-9', 'c6-report', 9, 3, 'Two firms have the same sales and profit. X’s customers pay in 20 days, Y’s in 95. Which is likely the stronger business, all else equal?', array['Y, as it’s being kinder to its customers', 'X, as its profit turns into money sooner', 'They’re the same, as the profits match', 'Y, as it’s owed far more money than X'], null, null),
  ('c6-report-10', 'c6-report', 10, 3, 'You find a red flag in a report. The most professional next step is to…', array['Tell people online that the company is a fraud', 'Look for an innocent explanation, and see if it holds', 'Ignore it, because the auditor has already signed', 'Buy quickly, before other people notice the flag'], null, null),
  ('c6-beat-1', 'c6-beat', 1, 1, 'An index fund aims to…', array['Beat the market in most years', 'Match the market, minus a small cost', 'Avoid every fall in the market', 'Pick the best companies each year'], null, null),
  ('c6-beat-2', 'c6-beat', 2, 2, 'The market returns 9%. Active funds together charge 1.3%. How many percent does the average active dollar earn after fees?', '{}', 'percent', null),
  ('c6-beat-3', 'c6-beat', 3, 2, 'Why must the average investor earn the market return before costs?', array['Because all investors together own the whole market', 'Because the law makes funds share their gains', 'Because clever investors cancel each other’s fees', 'Because the index is set by the average investor'], null, null),
  ('c6-beat-4', 'c6-beat', 4, 2, 'A fund beats its index in 3 of 5 years. This is…', array['Strong evidence of skill', 'What you’d often see by luck alone', 'Proof the fund is dishonest', 'A sign it will win the next two'], null, null),
  ('c6-beat-5', 'c6-beat', 5, 2, '89% of funds trailed over 15 years. Which conclusion goes too far?', array['Most funds in this group trailed the index', 'Picking a winner in advance looks difficult', 'No fund manager anywhere has any skill', 'Costs are a likely part of the reason why'], null, null),
  ('c6-beat-6', 'c6-beat', 6, 3, '100 funds each have a 50% chance of beating the market every year, by pure luck. About how many beat it 4 years in a row?', '{}', 'funds', null),
  ('c6-beat-7', 'c6-beat', 7, 3, 'A fund’s holdings are 92% the same as the index, and it charges 1.1%. An index fund charges 0.1%. What are you paying for?', array['Full service, as any fund needs a manager', 'A 1% fee on everything, to manage 8% differently', 'Lower risk, as it holds more companies than the index', 'Nothing extra, since 92% of it is just the same'], null, null),
  ('c6-beat-8', 'c6-beat', 8, 3, 'A fund beat the market by 3% a year for ten years with double the usual swing. What should you compare it with?', array['The best fund of the past year', 'Something with the same amount of risk', 'The interest on a savings account', 'The average return of its own rivals'], null, null),
  ('c6-beat-9', 'c6-beat', 9, 3, 'If everyone moved to index funds and nobody studied companies, then…', array['Prices would be perfect, with no emotion left in the market', 'Prices would stop meaning much, and studying would pay again', 'Markets would stop falling, as nobody would ever need to sell', 'All companies would end up being worth the same amount'], null, null),
  ('c6-beat-10', 'c6-beat', 10, 3, 'What evidence would do most to convince you a manager has real skill?', array['A great year in which nearly everyone else lost money, and a clear story about why', 'A long record, after fees, against a fair match for its risk, with a clear method', 'Awards from several magazines in the same year, all for different funds they run', 'Large sums of money arriving from professional investors who have met the manager'], null, null),
  ('c6-long-1', 'c6-long', 1, 1, 'Tax on a capital gain is usually due when you…', array['Buy the investment', 'Check its price', 'Sell the investment', 'Turn 60'], null, null),
  ('c6-long-2', 'c6-long', 2, 2, 'Bought for $2,000 after July 2027. Prices then rise 10%, and it’s sold for $3,000 two years later. How many dollars of gain are taxed?', '{}', '$', null),
  ('c6-long-3', 'c6-long', 3, 2, 'An investment grew 4% a year while prices rose 4% a year. In real terms the owner is…', array['4% a year richer', 'About the same', '8% a year richer', '4% a year poorer'], null, null),
  ('c6-long-4', 'c6-long', 4, 2, 'Which money fits super worst?', array['Money for age 70', 'A house deposit in five years', 'Money you’d like locked away', 'Your employer’s 12%'], null, null),
  ('c6-long-5', 'c6-long', 5, 2, 'A return is 8% before anything. Fees take 1%, inflation 3%. Before tax, what’s the rough real return in percent?', '{}', 'percent', null),
  ('c6-long-6', 'c6-long', 6, 3, 'Bought for $10,000 after July 2027, sold for $18,000. Prices rose 30%. The tax rate is 30%. How many dollars does the seller keep in total?', '{}', '$', null),
  ('c6-long-7', 'c6-long', 7, 3, 'Kit would swap a poor fund for a better one, but selling means $300 of tax now. The new fund saves about $150 a year in fees. The clearest way to think is…', array['Never sell, as paying tax is always a loss', 'The $300 comes back in about two years, so time matters', 'Tax is only paid once, so it should be ignored', 'Wait until the poor fund falls, so there’s less tax to pay'], null, null),
  ('c6-long-8', 'c6-long', 8, 3, 'Two people both make a 6% real return before tax. One needs the money at 35, one at 65. For the second, extra super could be better because…', array['Super funds always earn more than other funds', 'It’s often taxed less, and 65 is past the locked door', 'Super can’t fall in value once it’s been paid in', 'The government adds 12% to whatever they put in'], null, null),
  ('c6-long-9', 'c6-long', 9, 3, 'High inflation, low growth: an investment gains 5% a year while prices rise 6%. Its owner sells after ten years. They…', array['Made a real gain and pay tax on it', 'Lost buying power, and have no taxed gain', 'Broke even, once the tax has been paid', 'Pay tax on the full gain in dollars'], null, null),
  ('c6-long-10', 'c6-long', 10, 3, 'Someone online says: “The 2027 tax change means you should sell everything before July.” The best response is…', array['Do it now, as new tax rules are always worse than the old ones', 'Ask how it works for gains made before then, and for your dates', 'Ignore all tax news, since the rules will only change again', 'Do the opposite, as advice you find online is always wrong'], null, null),
  ('c6-defend-1', 'c6-defend', 1, 2, '$4,000 goes into World 1500 for 12 years, growing at its average after fees. How many dollars is it then, to the nearest hundred?', '{}', '$', 'Fees and compounding'),
  ('c6-defend-2', 'c6-defend', 2, 2, 'Same sum for Future Stars, at the same average before fees. Its fee costs Sol about how much more over 12 years?', array['About $67, which is 1.4% of the difference', 'About $670, which is 1.4% a year for 12 years', 'About $1,290, as it grows at 5.4% and not 6.8%', 'Nothing, as both funds average the same 7%'], null, 'Fees'),
  ('c6-defend-3', 'c6-defend', 3, 2, 'In a bad year, two swings below average, how many dollars would $4,000 in World 1500 lose? Use the 7% average.', '{}', '$', 'Risk, measured'),
  ('c6-defend-4', 'c6-defend', 4, 2, 'Which plan would you put your name to?', array['All $6,000 in World 1500, since 12 years is a long time', '$2,000 in savings, $4,000 in World 1500, and $50 a month added', 'All $6,000 in savings, since Sol has never seen a loss', '$2,000 in savings, $4,000 in Future Stars, and $50 a month added'], null, 'Your judgement'),
  ('c6-defend-5', 'c6-defend', 5, 2, 'Sol’s uncle says you’re boring. The most honest answer is…', array['“Future Stars will crash before long, you’ll see. Funds like that always do in the end”', '“It might win. I just can’t see a reason to expect it, and I can see the fee”', '“You’re only saying that because you’re already in it, and you want company”', '“Last year’s 41% must have been luck, so it can’t possibly happen again”'], null, 'Can anyone beat the market?'),
  ('c6-defend-6', 'c6-defend', 6, 2, 'A good analyst can attack their own work. What’s the strongest honest objection to the plan in task 4?', array['It’ll probably earn less than 41% next year, and Sol will be disappointed by that', 'Sol may sell in the first big fall, and nothing in the plan deals with that', 'It uses a fund, and every fund charges some kind of fee, whatever it earns', 'It has only three parts, and a good plan needs more than that to be complete'], null, 'Defend it');

insert into public.question_answers (question_id, correct_index, why, num, tol) values
  ('c1-where-1', 0, 'It’s the same every month whether you use it a lot or a little.', null, null),
  ('c1-where-2', 0, '$8 × 52 = $416.', 416, 0.5),
  ('c1-where-3', 1, 'The saving is done before the week can use it up.', null, null),
  ('c1-where-4', 2, 'It’s the next best thing you gave up.', null, null),
  ('c1-where-5', 0, '$9 × 52 = $468. The others are $456, $440 and $450. Put them on one clock and it’s easy.', null, null),
  ('c1-where-6', 0, '$90 − $25 − $20 = $45.', 45, 0.5),
  ('c1-where-7', 0, 'School photos, gifts and sports fees aren’t surprises, they’re just not weekly. Dividing them into the plan stops the monthly shock.', null, null),
  ('c1-where-8', 0, '$600 − $140 = $460, and $460 ÷ 20 = $23.', 23, 0.5),
  ('c1-where-9', 2, 'Saves $16 × 12 = $192. Spends $5 × 52 = $260. $260 − $192 = $68 worse off.', null, null),
  ('c1-where-10', 3, 'Same total, different warning time. If A fails you know in days. If B fails you know when the year is over.', null, null),
  ('c1-curve-1', 0, 'The rate can stay the same. The pile it works on gets bigger.', null, null),
  ('c1-curve-2', 0, '4% of $500 is $20, so $520.', 520, 0.5),
  ('c1-curve-3', 1, 'Year 2 works on the start plus the first $60.', null, null),
  ('c1-curve-4', 1, 'Interest is added to what you owe, and next month you’re charged interest on that too.', null, null),
  ('c1-curve-5', 2, '$1,000 becomes $1,500, then half of that is $750. Ups and downs of the same size don’t cancel.', null, null),
  ('c1-curve-6', 0, 'Year 1 ends at $1,100. Year 2 adds 10% of $1,100, which is $110. Total $1,210. Answering $1,200 misses the growth on growth.', 1210, 0.5),
  ('c1-curve-7', 2, 'Ava’s money has 50 years and reaches about $18,420. Ben’s has 30 and reaches about $11,490. Twenty more years beat twice the money.', null, null),
  ('c1-curve-8', 1, '72 ÷ 8 = 9.', null, null),
  ('c1-curve-9', 1, 'The number depends on the rate, the time and nothing going wrong. A fair ad says so and shows a fall as well as a rise.', null, null),
  ('c1-curve-10', 2, '7% gives about $3,870. $1,200 at the start gives $3,849, and two more years gives $3,604. The first two are close, so work it out before you argue.', null, null),
  ('c1-inflation-1', 0, 'It’s about prices in general, not one product.', null, null),
  ('c1-inflation-2', 0, '5% of $4 is 20 cents, so $4.20.', 4.2, 0.005),
  ('c1-inflation-3', 2, 'The two cancel. You have more dollars that each buy less.', null, null),
  ('c1-inflation-4', 1, 'The Bureau of Statistics prices a wide basket, from food to rent to haircuts.', null, null),
  ('c1-inflation-5', 1, '3% is still a rise. For prices to fall, inflation would have to go below zero.', null, null),
  ('c1-inflation-6', 2, '2 − 5 = −3. More exactly, 1.02 ÷ 1.05 is about 2.9% less.', null, null),
  ('c1-inflation-7', 1, 'If you don’t drive, a petrol jump barely touches you. If you rent, rent rises hit you harder.', null, null),
  ('c1-inflation-8', 0, 'The rule of 72 works here too: 72 ÷ 4 = 18.', 18, 0.6),
  ('c1-inflation-9', 1, '$1,050 ÷ 1.03 = $1,019.42.', null, null),
  ('c1-inflation-10', 3, 'Compare it in real terms. If everything rose fivefold, a $25 ticket costs the same as it used to. If not, the complaint may be fair.', null, null),
  ('c1-debt-1', 1, 'You pay for the time you keep the money.', null, null),
  ('c1-debt-2', 0, '2% of $500 is $10.', 10, 0.5),
  ('c1-debt-3', 0, 'Interest eats first: $30 − $12 = $18.', 18, 0.5),
  ('c1-debt-4', 2, 'More months means more interest.', null, null),
  ('c1-debt-5', 1, 'You’re paying for the borrowing and never touching what you borrowed.', null, null),
  ('c1-debt-6', 0, 'A is $720. B is $840, even though it feels smaller each month.', null, null),
  ('c1-debt-7', 1, 'It helps earn money, lasts longer than the loan, and is gone quickly.', null, null),
  ('c1-debt-8', 0, '$900 ÷ 10 = $90. Do this division before you sign anything.', 90, 0.5),
  ('c1-debt-9', 0, 'Interest is $15. $115 − $15 = $100 comes off, leaving $900.', 900, 0.5),
  ('c1-debt-10', 1, 'Clearing the debt saves about $60 of interest. Saving earns $12. A dollar of interest you don’t pay is as good as one you earn.', null, null),
  ('c1-price-1', 0, '25% of $80 is $20, and $80 − $20 = $60.', 60, 0.5),
  ('c1-price-2', 0, 'It lets you compare packs of different sizes.', null, null),
  ('c1-price-3', 0, '$4 ÷ 5 = $0.80.', 0.8, 0.005),
  ('c1-price-4', 1, 'It’s an anchor. It may be a true past price, but its job is to change how $180 feels.', null, null),
  ('c1-price-5', 1, 'Half of a half is a quarter. You pay 25%.', null, null),
  ('c1-price-6', 0, '$120 ÷ 300 = 40c. $50 ÷ 100 = 50c. That only holds if you’ll really wear them 300 times.', null, null),
  ('c1-price-7', 0, '$45 + $6.50 + $3 = $54.50, about 21% more than the first number.', 54.5, 0.005),
  ('c1-price-8', 0, 'If the answer is no, the timer was doing the choosing.', null, null),
  ('c1-price-9', 2, '1.25 × 0.80 = 1.00. A sale that takes nothing off.', null, null),
  ('c1-price-10', 2, '$6 ÷ 6 = $1.00 for each 100 g eaten. The small tub is 80 cents if all of it is eaten. The shelf label said the big one was cheaper.', null, null),
  ('c1-offers-1', 0, '$1,000 × 1.042 × 1.042 × 1.042 = $1,131.37.', 1131, 1),
  ('c1-offers-2', 1, '$1,131.37 ÷ 1.03³ = $1,035.37. It really grows, by about 1.2% a year.', null, null),
  ('c1-offers-3', 1, 'The headline rate has a condition Noor can’t meet. At 0.5%, $1,000 becomes about $1,015 in three years, well behind prices.', null, null),
  ('c1-offers-4', 1, 'Businesses do borrow, and friends can be honest. But nobody can promise 12% without risk, and with no paperwork Noor has nothing to stand on if it fails.', null, null),
  ('c1-offers-5', 1, 'The laptop money is needed halfway through, and breaking B early loses most of the interest. $700 for three years grows to about $792, and the $300 is there on the day. It’s the only plan that fits what Noor told you.', null, null),
  ('c1-offers-6', 2, 'The best rate on paper isn’t the best rate for this person. Fit comes first, then the rate.', null, null),
  ('c2-share-1', 0, 'A share is part-ownership, however small.', null, null),
  ('c2-share-2', 0, '30 ÷ 600 = 0.05, which is 5%.', 5, 0.01),
  ('c2-share-3', 1, 'It comes out of profit, and only if the company decides to pay it.', null, null),
  ('c2-share-4', 2, 'That’s limited liability. The shares can go to zero, but its debts aren’t yours.', null, null),
  ('c2-share-5', 0, '60% of $200,000 is $120,000. ÷ 10,000 shares = $12.', 12, 0.5),
  ('c2-share-6', 1, '100 ÷ 1,250 = 8%. You hold the same number of shares, and a smaller part of the company.', null, null),
  ('c2-share-7', 0, '$90,000 − $60,000 = $30,000, and $30,000 ÷ 300 = $100.', 100, 0.5),
  ('c2-share-8', 0, 'Kept profit can grow the business. It isn’t certain, so owners should ask what it’s for.', null, null),
  ('c2-share-9', 1, 'You had 10% of $20,000. Now you have 5% of $40,000. Both are $2,000. Dilution hurts when new shares are sold too cheaply, or the cash is wasted.', null, null),
  ('c2-share-10', 1, 'Lee gets $60 as long as the shop can pay. Mo gets whatever is left after everyone else, which can be a lot or nothing.', null, null),
  ('c2-profit-1', 1, 'It’s the top line, before a single cost comes off.', null, null),
  ('c2-profit-2', 0, '$50,000 − $42,000 = $8,000.', 8000, 0.5),
  ('c2-profit-3', 0, 'More loaves need more flour. The others don’t change with today’s sales.', null, null),
  ('c2-profit-4', 1, 'Every cost is covered and nothing is left over.', null, null),
  ('c2-profit-5', 0, '6 ÷ 40 = 0.15, or 15%.', 15, 0.05),
  ('c2-profit-6', 0, 'Each leaves $10, and $300 ÷ $10 = 30.', 30, 0.5),
  ('c2-profit-7', 1, 'At full price $100, it made $60. At $50 it makes $10, and 2 × $10 = $20. That’s a third of $60.', null, null),
  ('c2-profit-8', 1, 'Rent and machines cost the same with ten members or a thousand. A dog walker with no dogs has almost no costs.', null, null),
  ('c2-profit-9', 2, 'Before: 100 × $4 − $350 = $50. After: 90 × $5 − $350 = $100. Losing some customers can still be worth it, up to a point.', null, null),
  ('c2-profit-10', 0, 'If each new sale adds more than it costs, growth leads somewhere. If each sale loses money, growing just digs faster.', null, null),
  ('c2-index-1', 0, 'It’s a scoreboard. A fund that copies it is the thing you can own.', null, null),
  ('c2-index-2', 1, 'The letters stand for exchange-traded fund.', null, null),
  ('c2-index-3', 0, '12% × 50% = 6%.', 6, 0.01),
  ('c2-index-4', 1, 'One failure is small in a big list. A fall in everything isn’t.', null, null),
  ('c2-index-5', 2, '70% × −4 = −2.8, and 30% × 6 = +1.8. Together, −1%.', null, null),
  ('c2-index-6', 2, 'They hold mostly different companies. In the other pairs, one is largely inside the other.', null, null),
  ('c2-index-7', 1, 'No team choosing what to buy, and less buying and selling.', null, null),
  ('c2-index-8', 0, '25% of $600 is $150, and 50% of $400 is $200. Together $350, so 35% of the $1,000.', 350, 0.5),
  ('c2-index-9', 1, 'A size-weighted index follows its giants. The headline is true, and it isn’t the whole story.', null, null),
  ('c2-index-10', 1, 'In Index 1 the five are 5% of it, so it gains 5%. In Index 2 they might be 40%, so it gains about 40%. If the giants had fallen, Index 2 would be the one behind.', null, null),
  ('c2-trade-1', 1, 'The company sold its shares when it first joined the market. After that, investors trade with each other.', null, null),
  ('c2-trade-2', 0, 'Bid on one side, ask on the other, and the gap is what a round trip costs.', null, null),
  ('c2-trade-3', 2, 'Normal trading runs from 10 am to 4 pm Sydney time on business days.', null, null),
  ('c2-trade-4', 2, 'T+2: two business days after the trade.', null, null),
  ('c2-trade-5', 0, '10 cents × 200 = $20.', 20, 0.5),
  ('c2-trade-6', 2, 'A limit means “this price or better”. It waits until someone will sell at $8.00 or less.', null, null),
  ('c2-trade-7', 1, 'With few buyers and sellers around, the gap between them is usually wider.', null, null),
  ('c2-trade-8', 0, '100 × $20.00 + 100 × $20.30 = $4,030, and $4,030 ÷ 200 = $20.15.', 20.15, 0.005),
  ('c2-trade-9', 2, 'A limit protects the price, not the sale. Prices can jump straight past it without trading in between.', null, null),
  ('c2-trade-10', 0, '2 × 0.1% = 0.2%, and 100 × 0.1% = 10%. Bo needs to do 10% better every year just to get back to zero.', null, null),
  ('c2-returns-1', 0, 'Two engines, one result.', null, null),
  ('c2-returns-2', 0, '$3 + $4 = $7 on $100.', 7, 0.01),
  ('c2-returns-3', 1, 'You own a little more each time, so the next payment is a little bigger.', null, null),
  ('c2-returns-4', 0, '$2 ÷ $40 = 5%.', 5, 0.01),
  ('c2-returns-5', 1, '−$6 + $3 = −$3, and −$3 ÷ $60 = −5%.', null, null),
  ('c2-returns-6', 1, '$1 ÷ $25 = 4%, and $1 ÷ $20 = 5%. The company isn’t paying a cent more.', null, null),
  ('c2-returns-7', 0, 'A: ($2 + $0.50) ÷ $10 = 25%. B: $2 ÷ $10 = 20%.', null, null),
  ('c2-returns-8', 0, 'You had the use of the income along the way. But the money left inside compounded at about 3%, not 6%.', null, null),
  ('c2-returns-9', 0, 'Income would add to it, though fees and tax might take some off. And 80% over ten years is about 6% a year, not 8%.', null, null),
  ('c2-returns-10', 2, '$100 → $80 → $96, so −$4. Add $6 of income: +$2, or 2% over the two years. −20% and +20% don’t cancel. Course 4 explains why.', null, null),
  ('c2-factsheet-1', 0, '0.30% of $2,000 is $6. It’s taken out bit by bit, so nobody ever sees a bill.', 6, 0.2),
  ('c2-factsheet-2', 1, 'The gap equals the fee. A fund that copies its index should land just behind it by about its costs. That’s it working properly.', null, null),
  ('c2-factsheet-3', 0, '$1,000 × 1.074⁵ = $1,428.96. Not 5 × 7.4% = $370 of growth, because each year builds on the last.', 1429, 2),
  ('c2-factsheet-4', 1, '14.2% is true. But the 5-year figure is 7.4%, the worst year was −31%, and none of that is in the big letters. A true number can still mislead.', null, null),
  ('c2-factsheet-5', 1, 'Banks and insurers 31% + mining 24% = 55%, and ten companies make up 46%. If both industries have a bad year, so does the fund. It’s also one country.', null, null),
  ('c2-factsheet-6', 2, 'A fund that can fall 31% in a year isn’t the place for roof money. Nothing about the fund changed. The date did, and the date decides what fits.', null, null),
  ('c3-payslip-1', 1, 'Gross comes in, tax and deductions come off, net is what’s left.', null, null),
  ('c3-payslip-2', 0, '9 × $21 = $189.', 189, 0.5),
  ('c3-payslip-3', 0, 'It can be on paper or electronic, but it has to come.', null, null),
  ('c3-payslip-4', 0, 'More than 30 hours, so it counts: 32 × $20 = $640, and 12% × $640 = $76.80.', 76.8, 0.01),
  ('c3-payslip-5', 1, 'A trial can only last as long as it takes to show you can do the job. And pay has to be money, not food.', null, null),
  ('c3-payslip-6', 1, 'Every deduction has to be listed with a reason. $310 − $0 should be $310.', null, null),
  ('c3-payslip-7', 0, '6 × $22 = $132, 3 × $27.50 = $82.50, and $132 + $82.50 = $214.50.', 214.5, 0.01),
  ('c3-payslip-8', 2, 'For someone under 18, a term like that does nothing without a parent or guardian’s written agreement. Even then it can’t unreasonably benefit the boss.', null, null),
  ('c3-payslip-9', 1, 'A: 48 × $230 = $11,040. B: 52 × $190 = $9,880. A is $1,160 ahead, but B also pays you when you’re sick and has steadier hours.', null, null),
  ('c3-payslip-10', 1, 'You can be friendly and organised at once. A record isn’t an accusation. It also helps the boss find the error.', null, null),
  ('c3-tax-1', 2, 'It’s called the tax-free threshold.', null, null),
  ('c3-tax-2', 0, 'It tells you what happens at the edge, which is where decisions like extra shifts sit.', null, null),
  ('c3-tax-3', 1, 'It was your money the whole time.', null, null),
  ('c3-tax-4', 0, '$30,000 − $18,200 = $11,800, and 15% × $11,800 = $1,770.', 1770, 1),
  ('c3-tax-5', 2, '30% of $2,000 is $600, so $1,400 is left. Every other dollar is taxed as before.', null, null),
  ('c3-tax-6', 0, '30% × $200 = $60. The boots still cost them $140.', 60, 0.5),
  ('c3-tax-7', 1, '$9,000 ÷ $60,000 = 15%.', null, null),
  ('c3-tax-8', 0, 'The first $1,000 is taxed at 15%: $150. The next $1,000 at 30%: $300. $150 + $300 = $450. A raise can cross a line without being taxed at one rate.', 450, 1),
  ('c3-tax-9', 0, '$6,000 − $5,520 = $480 back to A. B is $520 short. Both end up paying exactly $5,520.', null, null),
  ('c3-tax-10', 1, 'They spent $1,000 to save $300. A deduction only helps with something you needed for work anyway.', null, null),
  ('c3-bank-1', 1, 'If it isn’t there, the tap should fail.', null, null),
  ('c3-bank-2', 0, '$80 in, $30 out, $50 between.', 50, 0.5),
  ('c3-bank-3', 0, 'Pay part of it and the deal is off.', null, null),
  ('c3-bank-4', 1, '2% × $100,000 = $2,000. That’s a third of the $6,000 of interest it hoped to get.', null, null),
  ('c3-bank-5', 0, 'More chance of loss means a higher price. A record of paying on time brings it down.', null, null),
  ('c3-bank-6', 0, '$60 ÷ 0.005 = $12,000.', 12000, 0.5),
  ('c3-bank-7', 1, 'It covers deposits: savings, everyday accounts and term deposits. Investments can fall, and the scheme doesn’t change that.', null, null),
  ('c3-bank-8', 1, 'The debt costs $180 a year and the savings earn $36. But clearing it all leaves $0, and the next surprise goes straight back on the card.', null, null),
  ('c3-bank-9', 0, 'Most standout rates last a few months or need something from you each month. You met both in course 1. Then check it’s a bank covered by the government’s scheme.', null, null),
  ('c3-bank-10', 0, 'A bank has a cushion of its own money for losses. When that shrinks, it lends less to everyone. That’s how a problem in one place spreads through a whole economy.', null, null),
  ('c3-scam-1', 1, 'If the message is fake, everything in it is fake, including the phone number.', null, null),
  ('c3-scam-2', 1, 'Time is what lets people notice. So they take it away.', null, null),
  ('c3-scam-3', 1, 'The bank can block the card in minutes. The rest can wait.', null, null),
  ('c3-scam-4', 1, 'It’s how stolen money is hidden. Your name is the one on the account, so you’re the one the police find.', null, null),
  ('c3-scam-5', 1, 'Real tax goes to the tax office, never to a website before you can have your money. The $90 never existed.', null, null),
  ('c3-scam-6', 2, 'The first $20 is their advertising budget.', null, null),
  ('c3-scam-7', 1, 'Details get stolen from companies and picked up from social media. Knowing things about you isn’t proof.', null, null),
  ('c3-scam-8', 0, '0.2% × 100,000 = 200 replies. A quarter is 50 people, and 50 × $400 = $20,000. That’s why “only an idiot would fall for it” misses the point.', 20000, 0.5),
  ('c3-scam-9', 1, 'Cut the pressure first, then check on your own line. Shame makes people dig in. “Let’s check together” gives him a way out.', null, null),
  ('c3-scam-10', 2, 'Even a real endorsement wouldn’t tell you if it’s any good. Look for the licence on ASIC’s registers, and ask why it needs a famous face.', null, null),
  ('c3-supers-1', 1, 'It’s extra, not taken out of your pay.', null, null),
  ('c3-supers-2', 0, '12% × $250 = $30.', 30, 0.5),
  ('c3-supers-3', 1, 'There are a few serious exceptions, like severe illness.', null, null),
  ('c3-supers-4', 0, 'Under 18, it’s only due in weeks of more than 30 hours. An employer can choose to pay it anyway.', 0, 0.01),
  ('c3-supers-5', 0, '$400 ÷ $80 = 5. Growth might stretch that out, but not by much.', 5, 0.01),
  ('c3-supers-6', 1, 'Forty years of 1% on everything you’ve saved is very different from one year of it.', null, null),
  ('c3-supers-7', 2, 'A bumpy mix has bad years. Nobody can promise a recovery, but time is what Sam has most of. At 58, the same fall would be a bigger problem.', null, null),
  ('c3-supers-8', 2, '1.05⁴⁰ is about 7.04. The fee sounds like 1%, and it takes about a third.', null, null),
  ('c3-supers-9', 1, 'It now has to reach your fund within 7 business days of payday. The payslip only says what should happen. The fund shows what did.', null, null),
  ('c3-supers-10', 1, 'Ana’s ten payments grow to about $27,600 by 30, then × 1.07³⁰ is about $210,000. Ben’s thirty reach about $189,000. Real returns are never this smooth, but the head start is real.', null, null),
  ('c3-kai-1', 0, '8 weekday hours × $19.20 = $153.60. 5 Saturday hours × $23.04 = $115.20. Together $268.80.', 268.8, 0.02),
  ('c3-kai-2', 1, 'A deduction needs written agreement and, under 18, a parent’s agreement too. Listing something on a payslip doesn’t make it allowed.', null, null),
  ('c3-kai-3', 0, '$268.80 − $224.60 = $44.20. That’s $19.20 from Saturday paid at the wrong rate, and $25 for the uniform.', 44.2, 0.02),
  ('c3-kai-4', 1, '40 × $268.80 = $10,752. The first $18,200 of a resident’s pay is taxed at 0%, whatever their age. That’s why $0 held back is right.', null, null),
  ('c3-kai-5', 1, 'No tax was held back, so there’s nothing to refund. Add a midnight deadline and a link, and it’s a trap for card details. Knowing how tax works is what protects you here.', null, null),
  ('c3-kai-6', 1, '33 × $19.20 = $633.60, and 12% × $633.60 is about $76. Under 18, more than 30 hours in a week switches super on for that week. Kai needs a super account, and should check the $76 arrives.', null, null),
  ('c4-wild-1', 0, 'It’s about the size of the bumps, not the direction.', null, null),
  ('c4-wild-2', 1, '8 − 10 = −2, and 8 + 10 = 18.', null, null),
  ('c4-wild-3', 0, '7 − 30 = −23%.', 23, 0.5),
  ('c4-wild-4', 1, 'X’s ordinary range is 2% to 10%. Y’s is −12% to 24%.', null, null),
  ('c4-wild-5', 2, 'It’s an average, not a timetable. Some decades had several and some had none.', null, null),
  ('c4-wild-6', 0, '65% × $4,000 = $2,600.', 2600, 0.5),
  ('c4-wild-7', 1, 'Smooth results from risky things are a classic sign of made-up numbers. Zero swing measured isn’t zero risk.', null, null),
  ('c4-wild-8', 0, 'P: 9 − 20 = −11%. Q: 6 − 8 = −2%. The gap is 9 points.', 9, 0.5),
  ('c4-wild-9', 1, 'When reality keeps beating the model, doubt the model. Real markets have fatter tails than the simple rule.', null, null),
  ('c4-wild-10', 1, 'The swing belongs to the fund. The risk belongs to the person, and dates are a big part of it.', null, null),
  ('c4-fall-1', 0, '$100 × 0.8 = $80, and $80 × 1.2 = $96.', 96, 0.5),
  ('c4-fall-2', 1, '$80 to $100 is $20 on $80, or 25%.', null, null),
  ('c4-fall-3', 0, '$40 back to $100 is $60 on $40, or 150%.', 150, 0.6),
  ('c4-fall-4', 1, '1.2 × 0.9 × 1.1 = 1.188. Adding would give 20%, which isn’t what happened.', null, null),
  ('c4-fall-5', 1, 'A market keeps going by dropping failures and adding new companies. A failed company is just gone.', null, null),
  ('c4-fall-6', 1, 'It answers “how bad did it get?”, which an average never does.', null, null),
  ('c4-fall-7', 1, 'It needs 1 ÷ 0.6 = 1.667. That sits between six and seven years, if growth is that steady.', null, null),
  ('c4-fall-8', 0, 'A: $1,000 × 1.05 × 1.05 = $1,102.50. B: $1,000 × 1.25 × 0.85 = $1,062.50. The gap is $40.', 40, 1),
  ('c4-fall-9', 1, 'They took the whole fall and skipped part of the climb. It only works if you also know when to come back, and nobody rings a bell.', null, null),
  ('c4-fall-10', 0, 'After a 55% loss you need 122% just to be level. Plan 1 spends those years growing instead.', null, null),
  ('c4-two-1', 3, 'At a correlation of +1 nothing cancels. Two names on the list, one ride.', null, null),
  ('c4-two-2', 0, 'A loses $50 and B gains $20. Down $30 on $1,000, which is 3%.', 30, 0.5),
  ('c4-two-3', 1, 'World funds already hold a lot of big US technology companies, so the two would often move together.', null, null),
  ('c4-two-4', 1, '6 − 20 = −14, the edge of the range where about two years in three land. And last year doesn’t tell you next year.', null, null),
  ('c4-two-5', 2, '−0.4 means often opposite, not always. 2022 showed that a long pattern can break when one cause hits everything.', null, null),
  ('c4-two-6', 0, '60% × 10 = 6, and 40% × −5 = −2. 6 − 2 = 4.', 4, 0.01),
  ('c4-two-7', 1, 'The average of the mix is the average of the parts, whatever the correlation. Correlation only changes the swing.', null, null),
  ('c4-two-8', 0, '½ × 6 = 3 and ½ × 8 = 4. 3² + 4² = 25, and its square root is 5. The mix is calmer than even the calmer fund.', 5, 0.05),
  ('c4-two-9', 1, '90% × 10 = 9 and 10% × 30 = 3. 81 + 9 − 27 = 63, and its square root is about 7.9. A wild fund can calm a mix if it zigs when the rest zags.', null, null),
  ('c4-two-10', 1, 'In a panic people sell everything at once, so things that normally drift apart fall together. Test a mix on bad months, not ordinary ones.', null, null),
  ('c4-time-1', 0, 'It’s about the money’s date, not yours.', null, null),
  ('c4-time-2', 1, 'It falls, but it never quite reaches zero.', null, null),
  ('c4-time-3', 0, '10 units + 15 units = 25 units for $120, and $120 ÷ 25 = $4.80. It’s below the $5 midpoint, because the low price bought more units.', 4.8, 0.005),
  ('c4-time-4', 1, 'Three months gives no time to recover, and the rent won’t wait.', null, null),
  ('c4-time-5', 1, 'Time lowers the chance of a loss and widens the range of dollars. Both at once.', null, null),
  ('c4-time-6', 1, 'They give up some growth to protect the date.', null, null),
  ('c4-time-7', 3, '1.2 × 1.1 × 0.7 is 0.924 in any order. Order matters once you’re adding or taking money out along the way.', null, null),
  ('c4-time-8', 0, 'Early on there’s only $1,000 in to fall. In the last year, nearly everything is there. That’s sequence risk, and for savers an early fall is the kinder one.', null, null),
  ('c4-time-9', 1, 'Overlapping periods share the same years too, so there are fewer real tests than it looks. It’s useful evidence, not a law.', null, null),
  ('c4-time-10', 2, '$1,141 ÷ 1.03²⁰ = $1,141 ÷ 1.806, which is about $632. “Not behind” in dollars can still be behind in what it buys.', null, null),
  ('c4-bonds-1', 1, 'New bonds pay more, so the old one has to be cheaper to compete.', null, null),
  ('c4-bonds-2', 0, '4% of $1,000 is $40, and it stays $40 whatever rates do.', 40, 0.5),
  ('c4-bonds-3', 3, 'You’re locked in for longest, so the gap against new bonds adds up most.', null, null),
  ('c4-bonds-4', 0, '$1,050 ÷ 1.05 = $1,000. It pays just what new ones pay, so there’s no discount.', 1000, 1),
  ('c4-bonds-5', 1, 'The price in between is what others would pay. The promise at the end didn’t change.', null, null),
  ('c4-bonds-6', 1, 'That’s credit risk with a price tag. The higher the extra, the more worried lenders are.', null, null),
  ('c4-bonds-7', 0, '$1,040 ÷ $990 = 1.0505, which is about 5.1%.', 5.1, 0.06),
  ('c4-bonds-8', 2, 'Prices hold expectations. Only the surprise moves them. That idea is the start of course 5.', null, null),
  ('c4-bonds-9', 1, 'Bonds often help when shares fall because people fear a slowdown, since rates tend to drop. When rising rates are the problem, they’re hit too.', null, null),
  ('c4-bonds-10', 1, 'The fall is real. But every payment and every new dollar now buys bonds that pay more, and 15 years is time enough for that to matter.', null, null),
  ('c4-stress-1', 0, 'Shares: $14,000 × 0.6 = $8,400. Bonds: $4,000 × 1.05 = $4,200. Cash: $2,000 × 1.02 = $2,040. Together $14,640, a loss of $5,360.', 14640, 5),
  ('c4-stress-2', 1, '$20,000 ÷ $14,640 = 1.366. A fall of 26.8% needs a climb of 36.6%.', null, null),
  ('c4-stress-3', 1, 'The two share funds would likely fall together, and Jo owns the same technology giants twice. Four labels, about two real bets.', null, null),
  ('c4-stress-4', 1, 'Shares −8.4, bonds −2.4, cash +0.3: −10.5%. In test 1 bonds helped a little. In test 2 they fell too, as they did in 2022. That’s why you run more than one test.', null, null),
  ('c4-stress-5', 0, 'Shares: $8,000 × 0.6 = $4,800. Bonds: $7,000 × 1.05 = $7,350. Cash: $5,000 × 1.02 = $5,100. Together $17,250, a loss of $2,750.', 17250, 5),
  ('c4-stress-6', 1, 'Jo said a loss over $4,000 would mean panic. The first mix loses $5,360 in test 1 and the second $2,750. The price is less growth in good years. For someone with 30 years, the answer could easily be the other way round.', null, null),
  ('c5-priced-1', 0, 'If everyone expects it, the price has already moved.', null, null),
  ('c5-priced-2', 1, 'A big rise that everyone saw coming barely registers.', null, null),
  ('c5-priced-3', 0, '$50 ÷ 25 = $2.', 2, 0.005),
  ('c5-priced-4', 1, 'The fall came earlier, while people were working it out.', null, null),
  ('c5-priced-5', 0, '20 × $1.80 = $36.', 36, 0.5),
  ('c5-priced-6', 1, 'At $10 it might be a bargain, and at $100 a mistake. Same company.', null, null),
  ('c5-priced-7', 0, 'Price looks forward. This year’s result matched, but the guess about later years changed.', null, null),
  ('c5-priced-8', 1, '13 × $4.40 = $57.20. Profit beat by 10%, but the multiple fell from 15 to 13. Better news, lower price.', null, null),
  ('c5-priced-9', 1, 'It’s public, so it’s legal. But the people who set the price read it three days ago.', null, null),
  ('c5-priced-10', 1, 'Profit rose about 4 times for both. A’s price rose about 6 times. B’s rose only about 1.6 times, since the multiple shrank from 45 to 18.', null, null),
  ('c5-cheap-1', 0, 'It’s the price tag per dollar of profit.', null, null),
  ('c5-cheap-2', 0, '$45 ÷ $3 = 15.', 15, 0.01),
  ('c5-cheap-3', 0, '50 million × $6 = $300 million.', 300, 0.5),
  ('c5-cheap-4', 0, 'Three times the pieces, each a third of the size.', null, null),
  ('c5-cheap-5', 1, 'Paying $60 per $1 only makes sense if the $1 is going to become much more. If it doesn’t, the price has a long way to fall.', null, null),
  ('c5-cheap-6', 1, 'The gap is information. It might be a mistake by the crowd. Usually there’s a reason.', null, null),
  ('c5-cheap-7', 0, 'Profit is 1.25³ = 1.953 times as big. 30 ÷ 1.953 is about 15. The company did brilliantly, and the owners earned nothing from the price.', 15, 0.5),
  ('c5-cheap-8', 1, 'The profit is from an unusual year. For companies like that, the P/E often looks lowest just before profit drops.', null, null),
  ('c5-cheap-9', 1, 'It could be worth a lot if it earns later, or nothing. Look at sales, cash left and how soon it could make a profit. A missing number isn’t good news.', null, null),
  ('c5-cheap-10', 1, '$0.90 becomes $1.00 a share with no extra profit. It can be a fine choice, but the growth came from arithmetic and borrowing, not from selling more.', null, null),
  ('c5-bubble-1', 0, 'It makes every move bigger, in both directions.', null, null),
  ('c5-bubble-2', 0, '$2,000 × 0.7 = $1,400. Give back $1,000, and $400 is left. A 30% fall cost you 60%.', 400, 0.5),
  ('c5-bubble-3', 1, 'The rising price has become the reason. The others can still be wrong, but they’re about the business.', null, null),
  ('c5-bubble-4', 0, 'Each forced sale lowers the price, which forces the next. Nothing about the companies needs to change.', null, null),
  ('c5-bubble-5', 0, 'Knowing something is dear doesn’t tell you when it ends. Betting on a crash can ruin you before you’re proved right.', null, null),
  ('c5-bubble-6', 0, '1 ÷ 0.22 = 4.545, so a rise of about 355%. That’s why it took 15 years.', 355, 3),
  ('c5-bubble-7', 0, 'You hold $5,000 and owe $4,000. A 20% fall is $1,000, all of yours.', 20, 0.1),
  ('c5-bubble-8', 1, 'Being right about the future isn’t enough. The price has to be right too, and the winner has to be the one you own.', null, null),
  ('c5-bubble-9', 1, 'They may be right for a while. The exit is the problem: when it’s time, everybody needs a buyer at once.', null, null),
  ('c5-bubble-10', 2, 'Missing a gain is a real cost, and so is a crash avoided a real saving. Judge the whole record, including where the money sat.', null, null),
  ('c5-brain-1', 0, 'It’s the same trick as the “was $200” tag in course 1.', null, null),
  ('c5-brain-2', 2, '11.4% a year against 17.9%. They still made money in good years, but far less than doing very little.', null, null),
  ('c5-brain-3', 1, 'The latest pattern feels like a rule. Five days is almost no evidence.', null, null),
  ('c5-brain-4', 0, '20 × 0.25 = 5. Your picks have to be 5% better just to be level.', 5, 0.01),
  ('c5-brain-5', 1, 'It was made by a calm person and it buys time.', null, null),
  ('c5-brain-6', 1, 'It’s gone either way. Compare $600 with $500. There can be tax reasons to look at the old price, but they’re about tax, not value.', null, null),
  ('c5-brain-7', 1, 'They bought the past five years, which weren’t for sale.', null, null),
  ('c5-brain-8', 1, 'Up and down days are nearly even, and falls hurt more than rises please. Sam lived through a miserable year with a good result, and had 30 chances a day to do something silly.', null, null),
  ('c5-brain-9', 1, 'That’s what 90% means. Most people who say it get far fewer. Keeping score is the only cure for overconfidence.', null, null),
  ('c5-brain-10', 1, 'Same fund, same returns. The difference is what owners do to themselves in between.', null, null),
  ('c5-evidence-1', 0, 'The failures are missing, so the average looks better than it was.', null, null),
  ('c5-evidence-2', 0, '64 → 32 → 16 → 8.', 8, 0.1),
  ('c5-evidence-3', 0, 'From 98 to 101 is about 3%. The axis did the soaring.', null, null),
  ('c5-evidence-4', 1, 'If the market rose 35%, the picks were worse than doing nothing.', null, null),
  ('c5-evidence-5', 1, 'One cause, the size of the town, explains both.', null, null),
  ('c5-evidence-6', 0, 'If none of the closed ones did, it’s 9 ÷ 25 = 36%, not 9 ÷ 15 = 60%.', 36, 0.2),
  ('c5-evidence-7', 0, 'Halve 4,096 twelve times and you get 1. Twelve in a row sounds like genius.', 12, 0.1),
  ('c5-evidence-8', 1, 'With enough tries, one fits the past by luck. Ask how it did on data it had never seen.', null, null),
  ('c5-evidence-9', 0, 'The arrow may point the other way: money leads to the newsletter, not the newsletter to money.', null, null),
  ('c5-evidence-10', 1, 'Tiny samples swing wildly, so the huge results usually come from them. Dull and large beats dramatic and small.', null, null),
  ('c5-file08-1', 0, '$10,000 × 0.596 × 1.396 = $8,320. Not even: 17% behind. −40 and +40 don’t cancel, as you saw in course 4.', 8320, 15),
  ('c5-file08-2', 1, '$8,320 × 1.033 × 0.886 × 1.188 × 1.197 is about $10,830. Six years, with dividends, to gain 8%. After prices rose in the shops, he could still buy less than at the start.', null, null),
  ('c5-file08-3', 0, '$20,000 × 0.596 = $11,920. Take away the $10,000 loan: $1,920. A 40% fall cost Xan 81%. In March the lender may not have let Xan wait.', 1920, 15),
  ('c5-file08-4', 1, 'It turned out badly for Vera this time. In December 2008 nobody knew, and prices fell further before March. Judge the decision by what she knew: did she need the money soon? Did she have a plan to go back?', null, null),
  ('c5-file08-5', 1, 'January 2008 was cheerful before a 40% fall. March 2009 was hopeless just before a 40% year. But October 2008 was gloomy too, and prices kept falling. You can’t just do the opposite and win.', null, null),
  ('c5-file08-6', 2, 'Will was fine because he didn’t need the money for six years and owed nothing. That was decided before 2008, not during it. The others all need you to know the future.', null, null),
  ('c6-fees-1', 0, '0.8% × $5,000 = $40.', 40, 0.5),
  ('c6-fees-2', 0, '$36 ÷ $300 = 12%. The investments would need to grow 12% just to stand still.', 12, 0.05),
  ('c6-fees-3', 0, '$48 ÷ 0.004 = $12,000.', 12000, 1),
  ('c6-fees-4', 1, 'Management fees come out in every kind of year.', null, null),
  ('c6-fees-5', 1, 'Then you can judge it like anything else you buy. The other three are stories.', null, null),
  ('c6-fees-6', 0, '12 − 2 = 10. 20% of 10 is 2. 10 − 2 = 8. A third of the gain went in fees.', 8, 0.05),
  ('c6-fees-7', 2, '(1.06 ÷ 1.07)³⁰ is about 0.755. Do it twice: 0.755 × 0.755 = 0.57. So 43% is gone. Fees multiply, like everything else here.', null, null),
  ('c6-fees-8', 1, 'With hundreds of funds, some win by luck. And a bolder mix can look like skill in good years. The last question matters most, but nobody can answer it.', null, null),
  ('c6-fees-9', 0, 'You save 1.0% × $4,000 = $40 a year. $60 ÷ $40 = 1.5 years, or 18 months. Check for tax on selling as well.', 18, 0.1),
  ('c6-fees-10', 1, 'Someone pays. It may be from wider spreads, interest on your cash, or selling you something later. It can still be a good deal, once you can see it.', null, null),
  ('c6-worth-1', 0, '$1,100 ÷ 1.10 = $1,000. Check it forwards: $1,000 growing 10% is $1,100.', 1000, 0.5),
  ('c6-worth-2', 1, 'Needing more return means paying less for the same cash.', null, null),
  ('c6-worth-3', 2, 'The return is applied once for each year of waiting, so the furthest cash is hit hardest.', null, null),
  ('c6-worth-4', 1, 'A price holds a forecast. Record profit can still be less than the forecast that people had already paid for.', null, null),
  ('c6-worth-5', 1, 'The answer is only as good as those two inputs. If the maker can’t show the range, the cents are there to look clever.', null, null),
  ('c6-worth-6', 0, '$1,210 ÷ 1.10 = $1,100, and $1,100 ÷ 1.10 = $1,000. Once for each year of waiting.', 1000, 1),
  ('c6-worth-7', 0, 'The forever rule: $400 ÷ 0.08 = $5,000. Check: 8% of $5,000 is $400, every year, without touching the $5,000.', 5000, 1),
  ('c6-worth-8', 2, '$100 ÷ 0.04 = $2,500. One percentage point sounds tiny, and it moved the value by a quarter. That’s why markets hang on every word about interest rates.', null, null),
  ('c6-worth-9', 1, 'Sometimes you’re right. More often there’s a forecast in your sheet that’s too cheerful. Find the input that would make it worth $30, and ask if that’s believable.', null, null),
  ('c6-worth-10', 0, '$1,000 ÷ 1.10 = $909.09. $1,000 ÷ 1.10² = $826.45. Together, $1,735.54.', 1736, 1.5),
  ('c6-report-1', 1, 'It’s a photo. The other two statements are films of the whole year.', null, null),
  ('c6-report-2', 0, '$20m − $6m − $4m = $10m.', 10, 0.05),
  ('c6-report-3', 0, 'They may be struggling, or the company may have booked sales early. Either one matters.', null, null),
  ('c6-report-4', 1, 'The sale counts now. The money shows up next year, and until then it sits in receivables.', null, null),
  ('c6-report-5', 1, '$30m − $11m = $19m. Something that happens every year is just a cost with a friendlier name.', null, null),
  ('c6-report-6', 0, '6 − 2 + 5 − 7 = +2. Look closer, though: cash only rose because it’s paying its suppliers more slowly.', 2, 0.05),
  ('c6-report-7', 1, 'It’s buying future cash with today’s. Check the older shops: if they produce cash, the story holds up.', null, null),
  ('c6-report-8', 1, 'A $10m machine costs $2m a year over 5 years, or $1m over 10. The money left the bank long ago. Changes like this are in the notes, which is why analysts read them.', null, null),
  ('c6-report-9', 1, 'Y is lending to its customers for free, and some of them won’t pay. X can use the money straight away.', null, null),
  ('c6-report-10', 1, 'Try hard to prove yourself wrong. If the innocent story fails too, you’ve found something. If it holds, you’ve learned how the business works.', null, null),
  ('c6-beat-1', 1, 'That’s the whole plan. It gives up the chance to beat it.', null, null),
  ('c6-beat-2', 0, 'Before fees they earn the market’s 9% as a group. 9 − 1.3 = 7.7.', 7.7, 0.02),
  ('c6-beat-3', 0, 'Add up every share owned by everyone and you’ve got the market. The average of the parts is the whole.', null, null),
  ('c6-beat-4', 1, 'Toss five coins and you get three heads or more half the time.', null, null),
  ('c6-beat-5', 2, '11% didn’t trail. Some of that’s luck and some may not be. The evidence says “hard to find”, not “doesn’t exist”.', null, null),
  ('c6-beat-6', 0, '100 × 0.5⁴ = 6.25. Six funds with a spotless record, a good story and no skill.', 6, 0.5),
  ('c6-beat-7', 1, 'The active 8% has to earn 12.5% more than the index just to cover the extra 1%. That’s a closet indexer.', null, null),
  ('c6-beat-8', 1, 'Taking more risk in a rising market looks like skill. Against an equally wild alternative, the 3% may disappear.', null, null),
  ('c6-beat-9', 1, 'Index funds rely on someone else setting sensible prices. The fewer people doing it, the more it pays. So a balance tends to hold.', null, null),
  ('c6-beat-10', 1, 'Long, after costs, a fair comparison and a reason. Even then, you’d be judging odds, not getting proof.', null, null),
  ('c6-long-1', 2, 'Until you sell, the gain can keep growing untouched.', null, null),
  ('c6-long-2', 0, '$2,000 × 1.10 = $2,200, and $3,000 − $2,200 = $800.', 800, 0.5),
  ('c6-long-3', 1, 'More dollars, same shopping. Under the new rule the gain isn’t taxed, though any income along the way is.', null, null),
  ('c6-long-4', 1, 'You generally can’t reach it until 60. There are special schemes for first homes with their own limits, so check the ATO first.', null, null),
  ('c6-long-5', 0, '8 − 1 − 3 = 4. The 8% is what the advert shows.', 4, 0.15),
  ('c6-long-6', 0, '$10,000 × 1.30 = $13,000. $18,000 − $13,000 = $5,000. 30% × $5,000 = $1,500. $18,000 − $1,500 = $16,500.', 16500, 1),
  ('c6-long-7', 1, 'Some of that $300 would be owed one day anyway, so the true cost of moving is even smaller. Waiting for a loss to save tax is losing a dollar to keep 30 cents.', null, null),
  ('c6-long-8', 1, 'The tax deal and the lock are a package. It suits one date and not the other. The investments inside still go up and down.', null, null),
  ('c6-long-9', 1, '$1,000 becomes $1,629, but it takes $1,791 to buy what $1,000 did. The lifted cost is above the sale price, so there’s no gain to tax. It’s still a loss that you feel.', null, null),
  ('c6-long-10', 1, 'Gains built up before July 2027 follow the older rule anyway, so the rush makes little sense for many people. The details are personal. That’s when a licensed adviser or accountant earns their fee.', null, null),
  ('c6-defend-1', 0, '7% − 0.2% = 6.8%. $4,000 × 1.068¹² is about $8,809. In today’s money that’s about $6,180, after prices rise 3% a year.', 8800, 60),
  ('c6-defend-2', 2, '$4,000 × 1.054¹² is about $7,519, against $8,809. About $1,290 for the same expected return and a wilder ride. The fund would have to beat 7% just to catch up.', null, null),
  ('c6-defend-3', 0, '7% − 30% = −23%, and 23% × $4,000 = $920. Tell Sol this number before starting, in dollars. It’s worth more than any chart.', 920, 5),
  ('c6-defend-4', 1, 'It matches each part to its date, spreads the risk and keeps costs low. Others can be argued: a nervous person might keep more in savings for the first year, and that’s a decent plan too. The first fails on the laptop, the third quietly loses to inflation over 12 years, and the last pays more for a narrower bet.', null, null),
  ('c6-defend-5', 1, 'You don’t know that it will crash, and you can’t prove it was luck. He may be talking himself into his own $30,000, but that’s about him, not the fund. Say what you know, and what you don’t.', null, null),
  ('c6-defend-6', 1, 'Sol told you so: “I don’t know how I’d feel.” A fix could be a smaller start, or a rule written down now for a 20% fall. If you can find the weak spot in your own plan and patch it, you’ve finished the course.', null, null);
update public.question_answers set checked_on = '2026-12-25' where question_id like 'c%-%';
