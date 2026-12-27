-- Stage 16: one name for each thing in the server's own words, and a parent's line about why they chose a fund.
--   · "Milestone 2", not "Level 2". "Lesson", not "Module". "Cash account", not "wallet".
--   · fund_notes: one short line per teen and fund, written by a parent, read by that teen beside the plant.
--   · A withdrawal says what it is for (not once the teen has taken the account over: it is their own money).
--   · journey() also gives a parent the totals: tasks approved, lessons passed, shout-outs rewarded.
--   · The demo family's story uses the new lessons.
-- Old rows keep the words they were written with; the app shows them in the new ones.

-- ------------------------------------------------------------------ why I chose this
create table if not exists public.fund_notes (
  teen_id uuid not null references public.teens(id) on delete cascade,
  etf_code text not null references public.etfs(code),
  family_id uuid not null references public.families(id) on delete cascade,
  parent_id uuid references public.parents(id) on delete set null,
  body text not null check (char_length(body) between 2 and 140),
  updated_at timestamptz not null default now(),
  primary key (teen_id, etf_code)
);
create index if not exists fund_notes_family on public.fund_notes (family_id);
create index if not exists fund_notes_parent on public.fund_notes (parent_id);
create index if not exists fund_notes_fund on public.fund_notes (etf_code);
alter table public.fund_notes enable row level security;
create policy fund_notes_read on public.fund_notes for select to authenticated
  using (((select private.is_parent()) and family_id = (select private.jwt_family_id())) or ((select private.is_teen()) and teen_id = (select auth.uid())));
revoke all on public.fund_notes from anon, authenticated;
grant select on public.fund_notes to authenticated;

-- An empty line takes the note away.
create or replace function public.save_fund_note(p_teen uuid, p_code text, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.require_my_teen(p_teen); v_body text := private.clean_text(p_body, 400); n public.fund_notes;
begin
  if not exists (select 1 from public.etfs where code = p_code) then raise exception 'That fund was not found.'; end if;
  if v_body is null then
    delete from public.fund_notes where teen_id = p_teen and etf_code = p_code;
    return null;
  end if;
  if char_length(v_body) not between 2 and 140 then raise exception 'Keep it between 2 and 140 letters.'; end if;
  insert into public.fund_notes as f (teen_id, etf_code, family_id, parent_id, body) values (p_teen, p_code, v_family, auth.uid(), v_body)
    on conflict (teen_id, etf_code) do update set body = excluded.body, parent_id = excluded.parent_id, updated_at = now()
    returning * into n;
  return to_jsonb(n);
end $$;
revoke all on function public.save_fund_note(uuid, text, text) from public, anon;
grant execute on function public.save_fund_note(uuid, text, text) to authenticated;

-- ------------------------------------------------------------------ the server's words
create or replace function private.kind_words(p_kind text, p_level integer default null)
returns text language sql immutable set search_path = '' as $$
  select case p_kind when 'now' then 'Invest now' when 'steady' then 'Steady plan' when 'milestone' then rtrim('Milestone ' || coalesce(p_level::text, ''))
                     when 'sell' then 'Sale' when 'reinvest' then 'Reinvested distribution' else p_kind end
$$;

do $$
declare f record; v text; w text;
begin
  for f in select * from (values
    ('private.push_on_milestone()', '''Level '' || new.level || '' reached''', '''Milestone '' || new.level || '' reached'''),
    ('private.push_on_milestone()', 'nick || '' reached Level '' || new.level || ''. Approve it to plant the milestone.''', 'nick || '' reached Milestone '' || new.level || ''. Approve it and that amount is invested.'''),
    ('private.push_on_milestone()', 'nick || '' reached Level '' || new.level || ''. Approve it to plant '' || private.money_text(new.amount) || ''.''', 'nick || '' reached Milestone '' || new.level || ''. Approve it to invest '' || private.money_text(new.amount) || '' from the cash account.'''),
    ('private.push_on_milestone()', '''Level '' || new.level || '' approved''', '''Milestone '' || new.level || '' approved'''),
    ('private.push_on_milestone()', '''Your milestone is being planted in your garden.''', '''Your milestone is being invested for you.'''),
    ('private.push_on_milestone()', '|| '' is being planted in your garden.''', '|| '' is being invested for you.'''),
    ('public.approve_milestone(uuid, integer)', '''Level '' || m.level || '' milestone approved''', '''Milestone '' || m.level || '' approved'''),
    ('public.decide_module_credit(uuid, text, text, text)', '''Module: '' ||', '''Lesson: '' ||'),
    ('public.submit_quiz(text, jsonb)', '''Module: '' ||', '''Lesson: '' ||'),
    ('private.weekly_data(uuid, timestamptz, timestamptz)', 'they''''d like to work towards next level.', 'they''''d like to work towards next.'),
    ('private.weekly_data(uuid, timestamptz, timestamptz)', 'Ask how it feels to watch the garden grow over time.', 'Ask them to explain one word from a lesson as if you were ten.'),
    ('private.weekly_data(uuid, timestamptz, timestamptz)', 'Ask what they''''d tell a friend about how the jar fills up.', 'Ask what they''''d do with $100: spend it, save it or invest it, and why.'),
    ('private.weekly_data(uuid, timestamptz, timestamptz)', 'Ask what a good goal for the next month could be.', 'Tell them about something you saved for at their age.'),
    ('public.activity_feed(uuid, text, text, timestamptz, integer)', '''Deposit · To wallet''', '''Deposit · Cash account'''),
    ('public.activity_feed(uuid, text, text, timestamptz, integer)', '''Milestone approved · Level '' || (a.details ->> ''level'')', '''Milestone '' || (a.details ->> ''level'') || '' approved'''),
    ('public.activity_feed(uuid, text, text, timestamptz, integer)', '''Milestone reached · Level '' || (a.details ->> ''level'')', '''Milestone '' || (a.details ->> ''level'') || '' reached'''),
    ('public.activity_feed(uuid, text, text, timestamptz, integer)', 'when ''module_credit_auto'' then ''Module passed · ''', 'when ''module_credit_auto'' then ''Lesson passed · '''),
    ('public.activity_feed(uuid, text, text, timestamptz, integer)', 'when ''module_passed_pending'' then ''Module passed · ''', 'when ''module_passed_pending'' then ''Lesson passed · '''),
    ('public.activity_feed(uuid, text, text, timestamptz, integer)', '''Module credits approved · ''', '''Lesson credits approved · '''),
    ('public.activity_feed(uuid, text, text, timestamptz, integer)', '''Module credits · not yet · ''', '''Lesson credits · not yet · '''),
    ('public.activity_feed(uuid, text, text, timestamptz, integer)', '''Score '' || (a.details ->> ''score'') || ''/10 · credits waiting for your approval''', '''Score '' || (a.details ->> ''score'') || '' of '' || coalesce(a.details ->> ''out_of'', ''10'') || '' · credits waiting for your approval'''),
    ('public.activity_feed(uuid, text, text, timestamptz, integer)', '''Score '' || (a.details ->> ''score'') || ''/10''', '''Score '' || (a.details ->> ''score'') || '' of '' || coalesce(a.details ->> ''out_of'', ''10'')'),
    ('public.activity_feed(uuid, text, text, timestamptz, integer)', '''Milestone, Level '' || coalesce(o.milestone_level::text, '''')', 'private.kind_words(o.kind, o.milestone_level)'),
    -- Courses open as lessons are passed, so a milestone opening one is no longer news.
    ('public.activity_feed(uuid, text, text, timestamptz, integer)', '''sell_requested'', ''order_sold'')', '''sell_requested'', ''order_sold'', ''topic_unlocked'')'),
    ('public.family_snapshot()', '''talks'', coalesce(', '''fund_notes'', coalesce((select jsonb_agg(jsonb_build_object(''teen_id'', n.teen_id, ''etf_code'', n.etf_code, ''parent_id'', n.parent_id, ''body'', n.body, ''updated_at'', n.updated_at)) from public.fund_notes n), ''[]''),
    ''talks'', coalesce('),
    ('public.journey(uuid)', '''badges'', private.teen_badges(', '''totals'', jsonb_build_object(
      ''tasks'', (select count(*) from public.task_submissions s where s.teen_id = p_teen and s.decision = ''approved''),
      ''lessons'', (select count(*) from public.module_progress mp join public.modules mo on mo.id = mp.module_id and mo.kind <> ''scenario'' where mp.teen_id = p_teen and mp.passed_at is not null),
      ''shoutouts'', (select count(*) from public.shoutouts h where h.teen_id = p_teen and h.status = ''approved'')),
    ''badges'', private.teen_badges('),
    ('public.request_withdrawal(uuid, numeric, text, text)', 'if char_length(v_for) not between 2 and 120 then', 'if char_length(v_for) not between 2 and 120 or (v_for is null and not (select f.own_name from public.families f where f.id = v_family)) then'),
    -- The demo family's story.
    ('private.demo_module(uuid, integer, text, integer, integer)', '''Module passed: '' ||', '''Lesson: '' ||'),
    ('private.demo_story(uuid, uuid, uuid)', '  delete from public.module_progress where family_id = v_family;
', '  delete from public.module_progress where family_id = v_family;
  delete from public.talks where family_id = v_family;
  delete from public.fund_notes where family_id = v_family;
'),
    ('private.demo_story(uuid, uuid, uuid)', 'private.demo_module(v_teen, 86, ''m1'', 9, 1)', 'private.demo_module(v_teen, 86, ''c1-where'', 9, 1)'),
    ('private.demo_story(uuid, uuid, uuid)', 'private.demo_module(v_teen, 54, ''m2'', 10, 2)', 'private.demo_module(v_teen, 54, ''c1-curve'', 10, 2)'),
    ('private.demo_story(uuid, uuid, uuid)', 'perform private.demo_module(v_teen, 17, ''m5'', 8, 1);
', 'insert into public.module_progress (teen_id, module_id, attempts, passed_at, updated_at)
  values (v_teen, ''c1-firstpay'', 1, private.demo_at(18, time ''17:10''), private.demo_at(18, time ''17:10''));
  perform private.demo_module(v_teen, 17, ''c1-inflation'', 8, 1);
  insert into public.talks (family_id, teen_id, kind, ref, title, body, created_at)
  select v_family, v_teen, ''explain'', m.id, m.title, ''If prices go up faster than your money does, you can buy less with it, even though the number is bigger.'', private.demo_at(17, time ''16:35'') from public.modules m where m.id = ''c1-inflation'';
  insert into public.fund_notes (teen_id, etf_code, family_id, parent_id, body, updated_at)
  values (v_teen, ''EX07'', v_family, v_parent, ''It holds companies from lots of countries, so it doesn’t lean on just one.'', private.demo_at(25, time ''18:00''));
'),
    ('private.demo_story(uuid, uuid, uuid)', '  -- Alex leaves a note in Jamie''s garden
', '  -- What the two bells show
  insert into public.notifications (user_id, family_id, kind, grp, title, body, url, created_at, read_at) values
    (v_teen, v_family, ''planted'', ''family'', ''Money planted 🌱'', ''Alex planted $200 in your garden.'', ''/teen'', private.demo_at(25, time ''11:01''), private.demo_at(25, time ''16:20'')),
    (v_parent, v_family, ''deposit'', ''money'', ''Money has arrived'', ''Your payment for Jamie is in the cash account.'', ''/parent/invest/money'', private.demo_at(7, time ''09:00''), private.demo_at(7, time ''12:10'')),
    (v_teen, v_family, ''approved'', ''family'', ''Task approved'', ''“Mow the lawn” approved: +10 credits.'', ''/teen/tasks?s=done'', private.demo_at(2, time ''19:15''), private.demo_at(2, time ''19:40'')),
    (v_parent, v_family, ''task_done'', ''family'', ''Task done'', ''Jamie marked “Read for 30 minutes, four times” as done.'', ''/parent/tasks?s=approve'', private.demo_at(1, time ''18:30''), null);

  -- Alex leaves a note in Jamie''s garden
')
  ) x(fn, a, b) loop
    v := pg_get_functiondef(f.fn::regprocedure);
    w := replace(v, f.a, f.b);
    if w = v then raise exception '% has changed: update this migration (%)', f.fn, left(f.a, 60); end if;
    execute w;
  end loop;
end $$;

-- Changing a teen's age changes their messages and quiet hours, so it needs the parent PIN like the rest.
insert into private.pin_guarded_calls (path) values ('/rpc/set_teen_age') on conflict do nothing;
