-- Stage 12: first-run tours and the onboarding funnel.
-- tour_progress: where each person is in their guided tour (one row per signed-in person), so
--   the tour can resume on any phone. Read by the person; written only through save_tour().
--   Removed with the auth user (delete family, demo copy clean-up).
-- private.onboarding_counts: the funnel, counts only (day, role, event, step, n). No ids, names
--   or emails. Visitors on the start screen count too. The demo family is left out.

create table if not exists public.tour_progress (
  user_id uuid primary key references auth.users(id) on delete cascade,
  tour text not null check (tour in ('parent', 'teen')),
  step integer not null default 0 check (step between 0 and 20),
  status text not null default 'active' check (status in ('active', 'paused', 'skipped', 'finished')),
  skipped_step text check (skipped_step ~ '^[a-z_-]{1,24}$'),
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.tour_progress enable row level security;
drop policy if exists tour_progress_read_own on public.tour_progress;
create policy tour_progress_read_own on public.tour_progress for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.tour_progress from anon, authenticated;
grant select on public.tour_progress to authenticated;

create table if not exists private.onboarding_counts (
  day date not null,
  role text not null check (role in ('parent', 'teen', 'visitor')),
  event text not null check (event ~ '^[a-z_]{1,32}$'),
  step text not null default '' check (step ~ '^[a-z_-]{0,24}$'),
  n integer not null default 0,
  primary key (day, role, event, step)
);
alter table private.onboarding_counts enable row level security;
revoke all on private.onboarding_counts from public, anon, authenticated;

-- True when the caller is signed in to a demo family (left out of the numbers).
create or replace function private.caller_is_demo()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select f.is_demo from public.families f
                    where f.id = nullif(auth.jwt() -> 'app_metadata' ->> 'family_id', '')::uuid), false)
$$;
revoke all on function private.caller_is_demo() from public, anon, authenticated;

/** Count one onboarding event. Anyone may call it (the start screen is signed out); only known
 *  events are counted and nothing about the person is stored. */
create or replace function public.track_onboarding(p_event text, p_role text default 'visitor', p_step text default null)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare v_role text := coalesce(p_role, 'visitor'); v_step text := coalesce(p_step, '');
begin
  if p_event is null or p_event not in ('start_viewed', 'start_card', 'start_cards_done',
       'signup_started', 'signup_step', 'signup_finished', 'twostep_setup_shown', 'twostep_done',
       'join_started', 'join_step', 'join_finished',
       'tour_started', 'tour_step', 'tour_step_skipped', 'tour_skipped', 'tour_paused', 'tour_resumed', 'tour_finished') then return; end if;
  if v_role not in ('parent', 'teen', 'visitor') or v_step !~ '^[a-z_-]{0,24}$' then return; end if;
  -- Signed-in people count under their own role, whatever the page said.
  if auth.uid() is not null then
    if private.caller_is_demo() then return; end if;
    v_role := coalesce(nullif(auth.jwt() -> 'app_metadata' ->> 'role', ''), v_role);
    if v_role not in ('parent', 'teen') then return; end if;
  end if;
  insert into private.onboarding_counts as c (day, role, event, step, n)
  values ((now() at time zone 'Australia/Sydney')::date, v_role, p_event, v_step, 1)
  on conflict (day, role, event, step) do update set n = least(c.n + 1, 1000000);
end $$;
revoke all on function public.track_onboarding(text, text, text) from public;
grant execute on function public.track_onboarding(text, text, text) to anon, authenticated;

/** Save where the signed-in parent or teen is in their tour. */
create or replace function public.save_tour(p_step integer, p_status text, p_skipped_step text default null)
returns public.tour_progress language plpgsql volatile security definer set search_path = '' as $$
declare v_role text := auth.jwt() -> 'app_metadata' ->> 'role'; r public.tour_progress;
begin
  if auth.uid() is null or v_role not in ('parent', 'teen') then raise exception 'Only a parent or teen has a tour'; end if;
  if p_status not in ('active', 'paused', 'skipped', 'finished') or p_step is null or p_step not between 0 and 20 then raise exception 'Bad tour step'; end if;
  insert into public.tour_progress as t (user_id, tour, step, status, skipped_step, updated_at)
  values (auth.uid(), v_role, p_step, p_status, nullif(p_skipped_step, ''), now())
  on conflict (user_id) do update set step = excluded.step, status = excluded.status,
    skipped_step = coalesce(excluded.skipped_step, case when excluded.status = 'active' then null else t.skipped_step end),
    started_at = case when excluded.step = 0 and excluded.status = 'active' then now() else t.started_at end,
    updated_at = now()
  returning * into r;
  return r;
end $$;
revoke all on function public.save_tour(integer, text, text) from public, anon;
grant execute on function public.save_tour(integer, text, text) to authenticated;

/** Owner: the onboarding funnel (last p_days days) and time to the first task. Counts only. */
create or replace function public.owner_onboarding(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb; v_from date := (now() at time zone 'Australia/Sydney')::date - greatest(1, least(coalesce(p_days, 30), 3650)) + 1;
begin
  perform private.require_owner();
  with fam as (select f.id, f.created_at from public.families f where not f.is_demo),
       first_task as (   -- the parent's own first task (starter tasks come with the teen)
         select fam.id, min(t.created_at) - fam.created_at d from fam
           join public.tasks t on t.family_id = fam.id
           join public.teens te on te.id = t.teen_id and t.created_at > te.created_at + interval '2 seconds'
          group by fam.id, fam.created_at),
       first_done as (
         select te.id, min(s.submitted_at) - te.created_at d from public.teens te join fam on fam.id = te.family_id
           join public.task_submissions s on s.teen_id = te.id group by te.id, te.created_at)
  select jsonb_build_object(
    'from', v_from,
    'counts', coalesce((select jsonb_agg(jsonb_build_object('role', role, 'event', event, 'step', step, 'n', n) order by role, event, step)
                          from (select role, event, step, sum(n)::int n from private.onboarding_counts where day >= v_from group by role, event, step) x), '[]'::jsonb),
    'first_task_hours', (select round(extract(epoch from percentile_cont(0.5) within group (order by d)) / 3600, 1) from first_task),
    'first_task_n', (select count(*) from first_task),
    'first_done_hours', (select round(extract(epoch from percentile_cont(0.5) within group (order by d)) / 3600, 1) from first_done),
    'first_done_n', (select count(*) from first_done),
    'tours', (select jsonb_build_object(
                'parent', jsonb_build_object('active', count(*) filter (where tp.tour = 'parent' and tp.status in ('active', 'paused')),
                                             'finished', count(*) filter (where tp.tour = 'parent' and tp.status = 'finished'),
                                             'skipped', count(*) filter (where tp.tour = 'parent' and tp.status = 'skipped')),
                'teen', jsonb_build_object('active', count(*) filter (where tp.tour = 'teen' and tp.status in ('active', 'paused')),
                                           'finished', count(*) filter (where tp.tour = 'teen' and tp.status = 'finished'),
                                           'skipped', count(*) filter (where tp.tour = 'teen' and tp.status = 'skipped')))
                from public.tour_progress tp
               where not exists (select 1 from auth.users u join public.families f on f.id = nullif(u.raw_app_meta_data ->> 'family_id', '')::uuid
                                  where u.id = tp.user_id and f.is_demo))) into r;
  return r;
end $$;
revoke all on function public.owner_onboarding(integer) from public, anon;
grant execute on function public.owner_onboarding(integer) to authenticated;
