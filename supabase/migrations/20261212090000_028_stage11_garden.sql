-- Migration 028 (Stage 11): the living garden in the real app, no practice-wallet limit, and a
-- private demo copy for each visitor. Everything here is additive, so the app version that is
-- live before Stage 11 merges keeps working:
--   * garden_layout: the teen's garden name, fence, decoration spots and sounds switch. Written
--     only through save_garden (teen only, checks every item is unlocked and every spot fits).
--   * garden_notes: a parent leaves a short note in the teen's garden; the teen reacts.
--   * month_weather gains 'scene' (sun, part, cloud, rain, rainbow) and 'scene_line'. The old
--     'weather' field keeps its three values (the live app only knows those).
--   * garden_home: one call for the garden screen (layout, notes, scene, steady-plan waterings).
--   * The practice wallet has no upper limit (add_practice_money, save_steady_plan).
--   * Private demo copies: each visitor with the demo code gets their own copy of the demo story,
--     deleted 24 hours later by an hourly job. The shared demo family stays as it was (the live
--     app still opens it).

-- ---------------------------------------------------------------------------------------------
-- 1. No practice-wallet limit
-- ---------------------------------------------------------------------------------------------
create or replace function public.add_practice_money(p_teen uuid, p_amount numeric, p_idempotency_key text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := private.require_my_teen(p_teen);
  v_amt numeric := round(p_amount, 2);
  w public.wallets;
  v_result jsonb;
begin
  if p_idempotency_key is not null then
    select result into v_result from private.idempotency where key = 'add:' || p_idempotency_key and family_id = v_family;
    if found then return v_result; end if;
  end if;
  if v_amt is null or v_amt <= 0 then raise exception 'Enter an amount above $0.'; end if;
  select * into w from public.wallets where teen_id = p_teen for update;
  begin
    update public.wallets set free_cash = free_cash + v_amt, updated_at = now()
     where teen_id = p_teen returning * into w;
  exception when numeric_value_out_of_range then
    raise exception 'That amount is too big to add in one go.';
  end;
  perform private.audit(v_family, 'practice_money_added', v_amt, jsonb_build_object('teen_id', p_teen, 'free_cash', w.free_cash));
  v_result := jsonb_build_object('free_cash', w.free_cash, 'steady_cash', w.steady_cash, 'added', v_amt);
  if p_idempotency_key is not null then
    insert into private.idempotency (key, family_id, result) values ('add:' || p_idempotency_key, v_family, v_result);
  end if;
  return v_result;
end $$;

create or replace function public.save_steady_plan(p_teen uuid, p_amount numeric, p_frequency text, p_split jsonb, p_auto_amount numeric, p_active boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := private.require_my_teen(p_teen);
  v_amt numeric := round(p_amount, 2);
  v_auto numeric := round(p_auto_amount, 2);
  v_problem text;
  old public.plans;
  v_next date;
  p public.plans;
begin
  if v_amt is null or v_amt <= 0 then raise exception 'Enter an amount above $0.'; end if;
  if v_amt >= 1e10 then raise exception 'That amount is too big.'; end if;
  if p_frequency not in ('weekly', 'fortnightly', 'monthly') then raise exception 'Choose weekly, fortnightly or monthly.'; end if;
  if v_auto is null or v_auto < 100 then raise exception 'The auto-invest amount must be at least $100.'; end if;
  perform private.check_split(p_split);
  v_problem := private.split_problem(p_split, v_auto);
  if v_problem <> '' then raise exception '%', v_problem; end if;

  select * into old from public.plans where teen_id = p_teen and kind = 'steady' for update;
  if old.next_due is not null and old.active and coalesce(p_active, true) and old.frequency = p_frequency then
    v_next := old.next_due;
  else
    v_next := private.syd_today() + case when private.syd_now()::time < time '09:00' then 0 else 1 end;
  end if;
  update public.plans set amount = v_amt, frequency = p_frequency, etf_split = p_split, auto_amount = v_auto,
         active = coalesce(p_active, true), next_due = case when coalesce(p_active, true) then v_next end, updated_at = now()
   where teen_id = p_teen and kind = 'steady' returning * into p;
  perform private.audit(v_family, case when p.active then 'steady_plan_saved' else 'steady_plan_paused' end, v_amt,
    jsonb_build_object('teen_id', p_teen, 'frequency', p_frequency, 'split', p_split, 'auto_amount', v_auto, 'next_due', p.next_due));
  return to_jsonb(p);
end $$;

delete from public.app_settings where key = 'practice_wallet_max';

-- ---------------------------------------------------------------------------------------------
-- 2. Garden layout (teen's own choices) and garden notes
-- ---------------------------------------------------------------------------------------------
create table public.garden_layout (
  teen_id    uuid primary key references public.teens(id) on delete cascade,
  family_id  uuid not null references public.families(id) on delete cascade,
  name       text check (name is null or char_length(btrim(name)) between 1 and 30),
  fence      text not null default 'rustic' check (fence in ('rustic', 'picket', 'hedge')),
  layout     jsonb not null default '{}'::jsonb check (jsonb_typeof(layout) = 'object'),
  sounds     boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.garden_layout enable row level security;
revoke insert, update, delete, truncate on public.garden_layout from anon, authenticated;
create policy garden_layout_select on public.garden_layout for select to authenticated
  using ((select private.is_parent()) and family_id = (select private.jwt_family_id())
         or (select private.is_teen()) and teen_id = (select auth.uid()));

create table public.garden_notes (
  id         uuid primary key default gen_random_uuid(),
  family_id  uuid not null references public.families(id) on delete cascade,
  teen_id    uuid not null references public.teens(id) on delete cascade,
  author     uuid references public.parents(id) on delete set null,
  body       text not null check (char_length(btrim(body)) between 1 and 140),
  reaction   text check (reaction in ('heart', 'smile', 'sprout', 'thumbs', 'party')),
  created_at timestamptz not null default now(),
  reacted_at timestamptz
);
create index garden_notes_teen on public.garden_notes (teen_id, created_at desc);
alter table public.garden_notes enable row level security;
revoke insert, update, delete, truncate on public.garden_notes from anon, authenticated;
create policy garden_notes_select on public.garden_notes for select to authenticated
  using ((select private.is_parent()) and family_id = (select private.jwt_family_id())
         or (select private.is_teen()) and teen_id = (select auth.uid()));
alter publication supabase_realtime add table public.garden_notes, public.garden_layout;

-- What the teen has unlocked: decorations (by id) and fences. The same rules as the garden screen
-- (src/garden/model.ts): topics finished, badges and milestone levels. Never from spending.
create or replace function private.garden_unlocks(p_teen uuid)
returns text[] language plpgsql stable security definer set search_path = '' as $$
declare feats integer[]; b jsonb; lvl integer; out text[] := array['rustic'];
begin
  select coalesce(array_agg(t.sort_order), '{}') into feats from public.topics t
   where not exists (select 1 from public.modules mo
                       left join public.module_progress mp on mp.module_id = mo.id and mp.teen_id = p_teen
                      where mo.topic_id = t.id and mp.passed_at is null);
  b := private.teen_badges(p_teen, private.syd_today());
  select count(*) into lvl from public.milestones where teen_id = p_teen and approved_at is not null;
  if 1 = any (feats) then out := out || 'birdbath'; end if;
  if 2 = any (feats) then out := out || 'bench'; end if;
  if 4 = any (feats) then out := out || 'pond'; end if;
  if 5 = any (feats) then out := out || 'birdhouse'; end if;
  if 6 = any (feats) then out := out || 'flowers'; end if;
  if b ? 'task' then out := out || 'letterbox'; end if;
  if b ? 'dip' then out := out || 'hammock'; end if;
  if lvl >= 4 then out := out || 'veggies'; end if;
  if b ? 'six' then out := out || 'picket'; end if;
  if lvl >= 5 then out := out || 'hedge'; end if;
  return out;
end $$;

-- Teen only: save their garden's name, fence, decoration spots and sounds switch. A null argument
-- keeps what is saved; an empty name goes back to the default name.
create or replace function public.save_garden(p_name text default null, p_fence text default null,
                                              p_layout jsonb default null, p_sounds boolean default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_teen uuid := auth.uid();
  v_family uuid;
  ok text[];
  k text; v text; used text[] := '{}';
  sizes constant jsonb := '{"birdbath":"s","bench":"l","pond":"l","birdhouse":"s","flowers":"l","letterbox":"s","hammock":"l","veggies":"l"}';
  g public.garden_layout;
begin
  if not private.is_teen() then raise exception 'Only the teen can arrange their garden.' using errcode = '42501'; end if;
  select family_id into v_family from public.teens where id = v_teen;
  if v_family is null or v_family <> private.jwt_family_id() then raise exception 'Not allowed' using errcode = '42501'; end if;
  ok := private.garden_unlocks(v_teen);
  if p_fence is not null and not (p_fence = any (ok)) then raise exception 'That fence isn''t unlocked yet.'; end if;
  if p_layout is not null then
    if jsonb_typeof(p_layout) <> 'object' then raise exception 'Layout must be an object.'; end if;
    for k, v in select key, value #>> '{}' from jsonb_each(p_layout) loop
      if not sizes ? k then raise exception 'Unknown garden item: %', k; end if;
      if not (k = any (ok)) then raise exception 'That item isn''t unlocked yet.'; end if;
      if v is null or v !~ '^[LS][1-6]$' or (left(v, 1) = 'L' and right(v, 1)::int > 4) then raise exception 'Unknown spot: %', v; end if;
      if lower(left(v, 1)) <> sizes ->> k then raise exception 'That item doesn''t fit in that spot.'; end if;
      if v = any (used) then raise exception 'Two items can''t share a spot.'; end if;
      used := used || v;
    end loop;
  end if;
  insert into public.garden_layout as gl (teen_id, family_id, name, fence, layout, sounds)
  values (v_teen, v_family, nullif(btrim(coalesce(p_name, '')), ''), coalesce(p_fence, 'rustic'), coalesce(p_layout, '{}'), coalesce(p_sounds, false))
  on conflict (teen_id) do update set
    name = case when p_name is null then gl.name else nullif(btrim(p_name), '') end,
    fence = coalesce(p_fence, gl.fence),
    layout = coalesce(p_layout, gl.layout),
    sounds = coalesce(p_sounds, gl.sounds),
    updated_at = now()
  returning * into g;
  return to_jsonb(g) - 'family_id';
end $$;

-- Parent only: leave a short note in the teen's garden (up to 10 a day per teen).
create or replace function public.post_garden_note(p_teen uuid, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.require_my_teen(p_teen); n public.garden_notes; c integer;
begin
  if p_body is null or char_length(btrim(p_body)) not between 1 and 140 then raise exception 'Write a note of up to 140 characters.'; end if;
  select count(*) into c from public.garden_notes where teen_id = p_teen and created_at > now() - interval '1 day';
  if c >= 10 then raise exception 'That''s 10 notes today. Try again tomorrow.'; end if;
  insert into public.garden_notes (family_id, teen_id, author, body) values (v_family, p_teen, auth.uid(), btrim(p_body)) returning * into n;
  return to_jsonb(n);
end $$;

-- Parent only: take back a note they left.
create or replace function public.delete_garden_note(p_note uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.require_parent();
begin
  delete from public.garden_notes where id = p_note and family_id = v_family;
  if not found then raise exception 'Note not found.'; end if;
end $$;

-- Teen only: react to a note in their garden (null clears the reaction).
create or replace function public.react_garden_note(p_note uuid, p_reaction text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n public.garden_notes;
begin
  if not private.is_teen() then raise exception 'Only the teen can react.' using errcode = '42501'; end if;
  if p_reaction is not null and p_reaction not in ('heart', 'smile', 'sprout', 'thumbs', 'party') then raise exception 'Unknown reaction.'; end if;
  update public.garden_notes set reaction = p_reaction, reacted_at = case when p_reaction is null then null else now() end
   where id = p_note and teen_id = auth.uid() returning * into n;
  if not found then raise exception 'Note not found.'; end if;
  return to_jsonb(n);
end $$;

-- ---------------------------------------------------------------------------------------------
-- 3. Weather scene: rain on a month that fell more than 2%, a rainbow the month after a dip.
-- ---------------------------------------------------------------------------------------------
create or replace function private.wx_scene(p_teen uuid, p_month date)
returns text language plpgsql stable security definer set search_path = '' as $$
declare r numeric := private.month_return(p_teen, p_month); prev numeric;
begin
  if r is null then return 'sun'; end if;
  if r < -0.02 then return 'rain'; end if;
  if r < 0 then return 'cloud'; end if;
  prev := private.month_return(p_teen, (date_trunc('month', p_month) - interval '1 month')::date);
  if prev is not null and prev < 0 then return 'rainbow'; end if;
  return private.wx(r);
end $$;

create or replace function private.wx_scene_line(p_scene text)
returns text language sql immutable set search_path = '' as $$
  select case p_scene
    when 'rain' then 'A rainy month: prices fell a little. Rain waters the garden — your plants keep growing with time.'
    when 'rainbow' then 'A rainbow: after last month''s dip, prices picked up again.'
    else private.wx_line(p_scene) end
$$;

do $do$
declare src text;
  old_part constant text := $q$'line', private.wx_line(w),$q$;
  new_part constant text := $q$'line', private.wx_line(w), 'scene', private.wx_scene(p_teen, v_month),
                            'scene_line', private.wx_scene_line(private.wx_scene(p_teen, v_month)),$q$;
begin
  select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'month_weather';
  if position(old_part in src) = 0 then raise exception 'month_weather: line clause not found'; end if;
  execute replace(src, old_part, new_part);
end $do$;

-- One call for the garden screen: saved layout, the last 20 notes (with who wrote them), this
-- month's scene, and how often the steady plan has watered the garden.
create or replace function public.garden_home(p_teen uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_month date := date_trunc('month', private.syd_today())::date; s text;
begin
  if not private.can_read_teen(p_teen, false) then raise exception 'Not allowed' using errcode = '42501'; end if;
  s := private.wx_scene(p_teen, v_month);
  return jsonb_build_object(
    'layout', (select to_jsonb(g) - 'family_id' from public.garden_layout g where g.teen_id = p_teen),
    'notes', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'body', n.body, 'reaction', n.reaction,
                               'created_at', n.created_at, 'from', coalesce(pa.display_name, 'Your parent'), 'author', n.author)
                             order by n.created_at desc)
                         from (select * from public.garden_notes where teen_id = p_teen order by created_at desc limit 20) n
                         left join public.parents pa on pa.id = n.author), '[]'::jsonb),
    'scene', s,
    'scene_line', private.wx_scene_line(s),
    'unlocks', to_jsonb(private.garden_unlocks(p_teen)),
    'waterings', (select count(*) from public.audit_log a where a.action = 'steady_deposit' and a.details ->> 'teen_id' = p_teen::text),
    'last_watered', (select max(a.created_at) from public.audit_log a where a.action = 'steady_deposit' and a.details ->> 'teen_id' = p_teen::text));
end $$;

revoke all on function private.garden_unlocks(uuid), private.wx_scene(uuid, date), private.wx_scene_line(text) from public, anon, authenticated;
revoke all on function public.save_garden(text, text, jsonb, boolean), public.post_garden_note(uuid, text),
  public.delete_garden_note(uuid), public.react_garden_note(uuid, text), public.garden_home(uuid) from public, anon;
grant execute on function public.save_garden(text, text, jsonb, boolean), public.post_garden_note(uuid, text),
  public.delete_garden_note(uuid), public.react_garden_note(uuid, text), public.garden_home(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. The demo story for any demo family (shared demo and private copies)
-- ---------------------------------------------------------------------------------------------
create or replace function private.demo_story(v_family uuid, v_parent uuid, v_teen uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare extra uuid[]; claims text; v_at timestamptz;
begin
  if not exists (select 1 from public.families where id = v_family and is_demo) then raise exception 'Not a demo family'; end if;
  if not exists (select 1 from public.teens where id = v_teen and family_id = v_family)
     or not exists (select 1 from public.parents where id = v_parent and family_id = v_family) then
    raise exception 'Demo accounts are not in that family';
  end if;
  perform set_config('app.deleting_family', 'on', true);
  -- extra teens the demo parent added, and everything the family did
  select array_agg(id) into extra from public.teens where family_id = v_family and id <> v_teen;
  delete from public.feedback where user_id = any (array_append(coalesce(extra, '{}'), v_parent) || v_teen);
  if extra is not null then delete from auth.users where id = any (extra); end if;
  delete from public.orders where family_id = v_family;
  delete from public.milestones where family_id = v_family;
  delete from public.plans where family_id = v_family;
  delete from public.wallets where family_id = v_family;
  delete from public.credit_ledger where family_id = v_family;
  delete from public.module_attempts where family_id = v_family;
  delete from public.module_progress where family_id = v_family;
  delete from public.task_ideas where family_id = v_family;
  delete from public.shoutouts where family_id = v_family;
  delete from public.task_submissions where family_id = v_family;
  delete from public.tasks where family_id = v_family;
  delete from public.invites where teen_id = v_teen;
  delete from public.garden_ticks where family_id = v_family;
  delete from public.garden_notes where family_id = v_family;
  delete from public.garden_layout where family_id = v_family;
  delete from private.idempotency where family_id = v_family;
  delete from public.audit_log where family_id = v_family;
  update public.families set name = 'Demo family', module_auto_credit = true where id = v_family;
  update public.parents set display_name = 'Alex', general_info_ack_at = null where id = v_parent;
  update public.teens set nickname = 'Jamie', avatar = 'fox', age_band = 14, unlocked_level = 0, failed_pin_count = 0, locked_until = null where id = v_teen;
  perform private.seed_tasks_for_teen(v_teen);
  perform private.setup_invest_for_teen(v_teen);
  update public.tasks set created_at = private.demo_at(100, time '17:30') where teen_id = v_teen;

  claims := jsonb_build_object('sub', v_parent, 'role', 'authenticated', 'aal', 'aal2',
                               'app_metadata', jsonb_build_object('role', 'parent', 'family_id', v_family))::text;
  perform set_config('request.jwt.claims', claims, true);
  perform set_config('app.in_decision', 'on', true); -- task status changes below are the story's decisions

  -- Week 0: practice money and the milestone plan
  perform private.demo_at(100, time '18:00');
  perform public.add_practice_money(v_teen, 1500);
  perform private.demo_at(100, time '18:05');
  perform public.save_milestone_plan(v_teen, 100, '{"EX07":50,"EX21":50}', 'Movie night');

  -- Three weeks of tasks and the first module: 102 credits, Level 1 reached
  perform private.demo_task(v_teen, v_parent, 98, 'Wash the car');
  perform private.demo_task(v_teen, v_parent, 97, 'Cook a family dinner');
  perform private.demo_task(v_teen, v_parent, 96, 'Read for 30 minutes, four times', p_note => 'Read two chapters each night.');
  perform private.demo_task(v_teen, v_parent, 95, 'Mow the lawn');
  perform private.demo_task(v_teen, v_parent, 91, 'Wash the car');
  perform private.demo_task(v_teen, v_parent, 90, 'Cook a family dinner', 'not_yet', 'Nearly there: the kitchen still needs a tidy. Send it again when it''s done.');
  perform private.demo_task(v_teen, v_parent, 89, 'Cook a family dinner');
  perform private.demo_task(v_teen, v_parent, 88, 'Mow the lawn');
  perform private.demo_task(v_teen, v_parent, 87, 'Read for 30 minutes, four times', p_note => 'Finished my library book.');
  perform private.demo_module(v_teen, 86, 'm1', 9, 1);
  perform private.demo_task(v_teen, v_parent, 84, 'Wash the car');
  perform private.demo_task(v_teen, v_parent, 83, 'Cook a family dinner');
  perform private.demo_task(v_teen, v_parent, 82, 'Mow the lawn');
  perform private.demo_task(v_teen, v_parent, 81, 'Read for 30 minutes, four times', p_note => 'Read a magazine about space.');

  -- Alex approves Level 1 an hour after the next market open: $100 into EX07 and EX21
  v_at := public.next_market_open(private.demo_at(81, time '19:30')) + interval '1 hour';
  perform set_config('app.now', v_at::text, true);
  perform set_config('app.story_now', v_at::text, true);
  perform public.approve_milestone(v_teen, 1);

  -- After Level 1: more tasks, two more modules, two Invest now orders
  perform private.demo_task(v_teen, v_parent, 70, 'Wash the car');
  perform private.demo_task(v_teen, v_parent, 63, 'Mow the lawn');
  v_at := public.next_market_open(private.demo_at(60, time '08:00')) + interval '1 hour';
  perform set_config('app.now', v_at::text, true);
  perform set_config('app.story_now', v_at::text, true);
  perform public.invest_now(v_teen, '[{"etf_code":"EX15","amount":150},{"etf_code":"EX19","amount":100}]', 'demo-seed-a-' || v_family || to_char(now(), 'YYYYMMDD'));
  perform private.demo_module(v_teen, 54, 'm2', 10, 2);
  perform private.demo_task(v_teen, v_parent, 49, 'Cook a family dinner');
  perform private.demo_task(v_teen, v_parent, 40, 'Track a week of spending', p_note => 'Most of it went on snacks and the bus.');
  perform private.demo_task(v_teen, v_parent, 28, 'Wash the car');
  v_at := public.next_market_open(private.demo_at(25, time '08:00')) + interval '1 hour';
  perform set_config('app.now', v_at::text, true);
  perform set_config('app.story_now', v_at::text, true);
  perform public.invest_now(v_teen, '[{"etf_code":"EX07","amount":200}]', 'demo-seed-b-' || v_family || to_char(now(), 'YYYYMMDD'));
  perform private.demo_task(v_teen, v_parent, 21, 'Compare prices for new headphones', p_note => 'Found the same pair $30 cheaper online.');
  perform private.demo_module(v_teen, 17, 'm5', 8, 1);

  -- Steady plan: $50 a fortnight, saved 8 days ago; the first deposit came the next morning
  perform private.demo_at(8, time '18:20');
  perform public.save_steady_plan(v_teen, 50, 'fortnightly', '{"EX07":50,"EX21":50}', 100, true);
  perform private.demo_at(7, time '09:00');
  update public.wallets set steady_cash = steady_cash + 50, updated_at = public.app_now() where teen_id = v_teen;
  insert into public.audit_log (family_id, actor, action, amount, details)
  values (v_family, null, 'steady_deposit', 50,
          jsonb_build_object('teen_id', v_teen, 'due', (public.app_now() at time zone 'Australia/Sydney')::date,
                             'steady_cash', (select steady_cash from public.wallets where teen_id = v_teen)));
  update public.plans set next_due = (now() at time zone 'Australia/Sydney')::date + 7 where teen_id = v_teen and kind = 'steady';

  -- This week
  perform private.demo_task(v_teen, v_parent, 5, 'Cook a family dinner');
  perform private.demo_task(v_teen, v_parent, 2, 'Mow the lawn');
  perform private.demo_task(v_teen, v_parent, 1, 'Read for 30 minutes, four times', 'pending', p_note => 'Read every night this week.');

  -- Alex leaves a note in Jamie's garden
  insert into public.garden_notes (family_id, teen_id, author, body, created_at)
  values (v_family, v_teen, v_parent, 'Proud of you for sticking with the steady plan. Your garden is looking great!', private.demo_at(3, time '20:10'));

  -- Weekly tasks whose week has already rolled over are open again (as the weekly job does)
  update public.tasks set status = 'open', reopen_at = null
   where teen_id = v_teen and status = 'done' and repeats = 'weekly' and reopen_at <= now();

  perform set_config('app.now', '', true);
  perform set_config('app.story_now', '', true);
  perform set_config('app.in_decision', '', true);
  perform set_config('request.jwt.claims', '', true);
end $$;
revoke all on function private.demo_story(uuid, uuid, uuid) from public, anon, authenticated;

create or replace function private.reset_demo()
returns void language plpgsql security definer set search_path = '' as $$
declare d private.demo_family; v_family uuid;
begin
  select * into d from private.demo_family where id = 1;
  if d.parent_id is null or d.teen_id is null then return; end if;
  select family_id into v_family from public.teens where id = d.teen_id;
  if v_family is null or not exists (select 1 from public.families where id = v_family and is_demo) then return; end if;
  perform private.demo_story(v_family, d.parent_id, d.teen_id);
end $$;

-- ---------------------------------------------------------------------------------------------
-- 5. Private demo copies: one per visitor, deleted after 24 hours
-- ---------------------------------------------------------------------------------------------
create table private.demo_visits (
  token_hash      text primary key,
  family_id       uuid,
  parent_id       uuid,
  teen_id         uuid,
  parent_email    text,
  parent_password text,
  factor_id       uuid,
  totp_secret     text,
  teen_pin        text,
  ip_key          text,
  created_at      timestamptz not null default now(),
  expires_at      timestamptz not null default now() + interval '24 hours'
);
create index demo_visits_expires on private.demo_visits (expires_at);
create index demo_visits_ip on private.demo_visits (ip_key, created_at);
alter table private.demo_visits enable row level security;
revoke all on private.demo_visits from public, anon, authenticated;

-- Is this the demo code (and is the demo switched on)? 'ok', 'disabled' or null.
create or replace function public.svc_demo_code(p_code_hash text)
returns text language sql stable security definer set search_path = '' as $$
  select case when coalesce(private.setting('demo_enabled'), 0) <> 1 then 'disabled'
              when exists (select 1 from private.demo_family where code_hash = p_code_hash) then 'ok' end
$$;

-- A visitor's copy, while it lasts and only while its family is flagged is_demo.
create or replace function public.svc_demo_visit_get(p_token_hash text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(v) - 'token_hash' - 'ip_key'
    from private.demo_visits v join public.families f on f.id = v.family_id and f.is_demo
   where v.token_hash = p_token_hash and v.expires_at > now()
$$;

-- Room for a new copy? null = yes; 'busy' = too many copies right now; 'limit' = 10 a day per IP.
create or replace function public.svc_demo_visit_room(p_ip_key text)
returns text language sql stable security definer set search_path = '' as $$
  select case when (select count(*) from private.demo_visits where expires_at > now()) >= 200 then 'busy'
              when (select count(*) from private.demo_visits where ip_key = p_ip_key and created_at > now() - interval '1 day') >= 10 then 'limit' end
$$;

create or replace function public.svc_demo_visit_save(p jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into private.demo_visits as v (token_hash, family_id, parent_id, teen_id, parent_email, parent_password, factor_id, totp_secret, teen_pin, ip_key)
  values (p ->> 'token_hash', (p ->> 'family_id')::uuid, (p ->> 'parent_id')::uuid, (p ->> 'teen_id')::uuid, p ->> 'parent_email',
          p ->> 'parent_password', (p ->> 'factor_id')::uuid, p ->> 'totp_secret', p ->> 'teen_pin', p ->> 'ip_key')
  on conflict (token_hash) do update set
    family_id = coalesce(excluded.family_id, v.family_id), parent_id = coalesce(excluded.parent_id, v.parent_id),
    teen_id = coalesce(excluded.teen_id, v.teen_id), parent_email = coalesce(excluded.parent_email, v.parent_email),
    parent_password = coalesce(excluded.parent_password, v.parent_password), factor_id = coalesce(excluded.factor_id, v.factor_id),
    totp_secret = coalesce(excluded.totp_secret, v.totp_secret), teen_pin = coalesce(excluded.teen_pin, v.teen_pin)
$$;

-- Tell the demo story in a visitor's new copy.
create or replace function public.svc_demo_visit_story(p_token_hash text)
returns void language plpgsql security definer set search_path = '' as $$
declare v private.demo_visits;
begin
  select * into v from private.demo_visits where token_hash = p_token_hash;
  if not found then raise exception 'Visit not found'; end if;
  perform private.demo_story(v.family_id, v.parent_id, v.teen_id);
end $$;

-- Delete copies older than 24 hours: the family, everything in it, and its sign-in accounts.
-- Also deletes a copy whose sign-up never finished (no family after an hour).
create or replace function private.purge_demo_visits()
returns integer language plpgsql security definer set search_path = '' as $$
declare v private.demo_visits; v_users uuid[]; n integer := 0;
begin
  perform set_config('app.deleting_family', 'on', true);
  for v in select * from private.demo_visits where expires_at <= now()
                                         or (teen_id is null and created_at < now() - interval '1 hour') loop
    if v.family_id is not null and exists (select 1 from public.families where id = v.family_id and is_demo)
       and not exists (select 1 from private.demo_family d join public.parents p on p.id = d.parent_id where p.family_id = v.family_id) then
      select array_agg(u.id) into v_users from (
        select id from public.parents where family_id = v.family_id
        union select id from public.teens where family_id = v.family_id) u;
      delete from public.feedback where user_id = any (v_users);
      delete from public.families where id = v.family_id;
      delete from auth.users where id = any (v_users);
    end if;
    -- accounts made before the family existed
    delete from auth.users where id in (v.parent_id, v.teen_id)
      and not exists (select 1 from private.demo_family d where auth.users.id in (d.parent_id, d.teen_id));
    delete from private.demo_visits where token_hash = v.token_hash;
    n := n + 1;
  end loop;
  return n;
end $$;

revoke all on function private.purge_demo_visits() from public, anon, authenticated;
revoke all on function public.svc_demo_code(text), public.svc_demo_visit_get(text), public.svc_demo_visit_room(text),
  public.svc_demo_visit_save(jsonb), public.svc_demo_visit_story(text) from public, anon, authenticated;
grant execute on function public.svc_demo_code(text), public.svc_demo_visit_get(text), public.svc_demo_visit_room(text),
  public.svc_demo_visit_save(jsonb), public.svc_demo_visit_story(text) to service_role;

select cron.schedule('purge-demo-visits', '41 * * * *', 'select private.purge_demo_visits()');

-- "Delete our family's data" in a demo copy: say when it goes.
do $do$
declare src text;
  old_part constant text := $q$raise exception 'The demo family can''t be deleted; it resets every night.';$q$;
  new_part constant text := $q$if exists (select 1 from private.demo_visits where family_id = p_family) then
      raise exception 'This private demo copy deletes itself 24 hours after it was made.';
    end if;
    raise exception 'The demo family can''t be deleted; it resets every night.';$q$;
begin
  select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and p.proname = 'delete_family';
  if position(old_part in src) = 0 then raise exception 'delete_family: anchor not found'; end if;
  execute replace(src, old_part, new_part);
end $do$;
