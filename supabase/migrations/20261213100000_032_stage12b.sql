-- Stage 12b
-- 1. Parent "Forgot password?": the parent-reset Edge Function asks these service-only functions
--    whether a reset email may be sent (rate limits, parents only, never the demo family) and
--    records the finished reset. Each step is written to audit_log. Emails and IPs are stored
--    only as SHA-256 hashes, and only for a day (for the rate limits).
-- 2. Teens can change their own nickname and avatar (Me → Edit).
-- 3. The owner's numbers leave out test families and demo copies (private.is_test_family).

-- ---------------------------------------------------------------- test families
/** True for families that are not real: demo copies (is_demo), test families named "E2E…", and
 *  any family with a parent on a reserved test address (example.com/.org/.net, .test, .invalid,
 *  .example, .localhost; RFC 2606 / 6761 — no real person can use these). */
create or replace function private.is_test_family(p_family uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_family is null
      or exists (select 1 from public.families f where f.id = p_family and (f.is_demo or f.name ilike 'e2e%'))
      or exists (select 1 from public.parents p join auth.users u on u.id = p.id
                  where p.family_id = p_family
                    and (u.email ~* '@example\.(com|org|net)$' or u.email ~* '\.(test|invalid|example|localhost)$' or u.email ~* '^e2e-'))
$$;
revoke all on function private.is_test_family(uuid) from public, anon, authenticated;

-- Signed in to a demo copy or a test family (left out of the numbers).
create or replace function private.caller_is_demo()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_test_family(nullif(auth.jwt() -> 'app_metadata' ->> 'family_id', '')::uuid)
$$;
revoke all on function private.caller_is_demo() from public, anon, authenticated;

-- Counts recorded before this migration came from test runs and previews (Stage 12 isn't live
-- yet). They stay in the table but are marked and left out of the owner's numbers.
alter table private.onboarding_counts add column if not exists clean boolean not null default false;
alter table private.onboarding_counts alter column clean set default true;
alter table private.onboarding_counts drop constraint if exists onboarding_counts_pkey;
alter table private.onboarding_counts add primary key (day, role, event, step, clean);

create or replace function public.track_onboarding(p_event text, p_role text default 'visitor', p_step text default null)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare v_role text := coalesce(p_role, 'visitor'); v_step text := coalesce(p_step, '');
begin
  if p_event is null or p_event not in ('start_viewed', 'start_card', 'start_cards_done',
       'signup_started', 'signup_step', 'signup_finished', 'twostep_setup_shown', 'twostep_done',
       'join_started', 'join_step', 'join_finished',
       'tour_started', 'tour_step', 'tour_step_skipped', 'tour_skipped', 'tour_paused', 'tour_resumed', 'tour_finished') then return; end if;
  if v_role not in ('parent', 'teen', 'visitor') or v_step !~ '^[a-z_-]{0,24}$' then return; end if;
  -- Signed-in people count under their own role, whatever the page said; demo copies and test
  -- families don't count at all.
  if auth.uid() is not null then
    if private.caller_is_demo() then return; end if;
    v_role := coalesce(nullif(auth.jwt() -> 'app_metadata' ->> 'role', ''), v_role);
    if v_role not in ('parent', 'teen') then return; end if;
  end if;
  insert into private.onboarding_counts as c (day, role, event, step, n, clean)
  values ((now() at time zone 'Australia/Sydney')::date, v_role, p_event, v_step, 1, true)
  on conflict (day, role, event, step, clean) do update set n = least(c.n + 1, 1000000);
end $$;
revoke all on function public.track_onboarding(text, text, text) from public;
grant execute on function public.track_onboarding(text, text, text) to anon, authenticated;

create or replace function public.owner_onboarding(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb; v_from date := (now() at time zone 'Australia/Sydney')::date - greatest(1, least(coalesce(p_days, 30), 3650)) + 1;
begin
  perform private.require_owner();
  with fam as (select f.id, f.created_at from public.families f where not private.is_test_family(f.id)),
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
                          from (select role, event, step, sum(n)::int n from private.onboarding_counts
                                 where day >= v_from and clean group by role, event, step) x), '[]'::jsonb),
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
                from public.tour_progress tp join auth.users u on u.id = tp.user_id
               where not private.is_test_family(nullif(u.raw_app_meta_data ->> 'family_id', '')::uuid))) into r;
  return r;
end $$;
revoke all on function public.owner_onboarding(integer) from public, anon;
grant execute on function public.owner_onboarding(integer) to authenticated;

-- The owner's other numbers leave out the same families (feedback from their people too).
create or replace function public.owner_stats()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  perform private.require_owner();
  with fam as (select id from public.families f where not private.is_test_family(f.id)),
       weeks as (select generate_series(date_trunc('week', now() at time zone 'Australia/Sydney') - interval '7 weeks',
                                        date_trunc('week', now() at time zone 'Australia/Sydney'), interval '1 week')::date wk),
       acts as (select date_trunc('week', l.created_at at time zone 'Australia/Sydney')::date wk, l.family_id, l.action
                  from public.audit_log l join fam on fam.id = l.family_id
                 where l.created_at > now() - interval '9 weeks' and l.actor is not null),
       fb as (select fb.* from public.feedback fb join auth.users u on u.id = fb.user_id
               join fam on fam.id = nullif(u.raw_app_meta_data ->> 'family_id', '')::uuid)
  select jsonb_build_object(
    'families', (select count(*) from fam),
    'teens', (select count(*) from public.teens t join fam on fam.id = t.family_id),
    'weeks', (select jsonb_agg(jsonb_build_object(
                'week', w.wk,
                'active_families', (select count(distinct family_id) from acts a where a.wk = w.wk),
                'tasks_approved', (select count(*) from acts a where a.wk = w.wk and a.action = 'task_approved'),
                'tasks_per_family', round((select count(*) from acts a where a.wk = w.wk and a.action = 'task_approved')::numeric
                                          / nullif((select count(distinct family_id) from acts a where a.wk = w.wk), 0), 1))
                order by w.wk desc) from weeks w),
    'avg_decision_hours', (select round(extract(epoch from avg(s.decided_at - s.submitted_at)) / 3600, 1)
                             from public.task_submissions s join fam on fam.id = s.family_id where s.decided_at is not null),
    'modules_passed_per_teen', (select round(avg(n), 1) from (
                                  select t.id, count(mp.passed_at) n from public.teens t join fam on fam.id = t.family_id
                                  left join public.module_progress mp on mp.teen_id = t.id group by t.id) x),
    'families_steady_plan', (select count(distinct p.family_id) from public.plans p join fam on fam.id = p.family_id where p.kind = 'steady' and p.active),
    'families_invest_now', (select count(distinct o.family_id) from public.orders o join fam on fam.id = o.family_id where o.kind = 'now'),
    'feedback_total', (select count(*) from fb),
    'feedback_open', (select count(*) from fb where done_at is null),
    'errors_7d', (select count(*) from public.app_errors where created_at > now() - interval '7 days'),
    'errors_total', (select count(*) from public.app_errors),
    'deletions', (select count(*) from public.deletion_log)) into r;
  return r;
end $$;
revoke all on function public.owner_stats() from public, anon;
grant execute on function public.owner_stats() to authenticated;

-- ---------------------------------------------------------------- password reset
create table if not exists private.password_resets (
  id bigint generated always as identity primary key,
  email_hash text not null,
  ip_hash text not null,
  outcome text not null check (outcome in ('sent', 'no_account', 'demo', 'limited')),
  created_at timestamptz not null default now()
);
create index if not exists password_resets_email on private.password_resets (email_hash, created_at);
create index if not exists password_resets_ip on private.password_resets (ip_hash, created_at);
alter table private.password_resets enable row level security;
revoke all on private.password_resets from public, anon, authenticated;

/** Service only (parent-reset Edge Function). May a reset email go to p_email? At most 3 a hour
 *  and one a minute per address, 10 a hour per device address. Only parents (never the owner or
 *  a teen), never a demo family. The caller always gets the same answer on screen; this decides
 *  only whether an email is sent. A sent link is written to the family's audit_log. */
create or replace function public.svc_password_reset_request(p_email text, p_ip text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_eh text := encode(extensions.digest(v_email, 'sha256'), 'hex');
  v_ih text := encode(extensions.digest(coalesce(p_ip, 'unknown'), 'sha256'), 'hex');
  v_user uuid; v_family uuid; v_demo boolean; v_out text;
begin
  delete from private.password_resets where created_at < now() - interval '1 day';
  if (select count(*) from private.password_resets where email_hash = v_eh and created_at > now() - interval '1 hour' and outcome <> 'limited') >= 3
     or exists (select 1 from private.password_resets where email_hash = v_eh and created_at > now() - interval '60 seconds' and outcome <> 'limited')
     or (select count(*) from private.password_resets where ip_hash = v_ih and created_at > now() - interval '1 hour' and outcome <> 'limited') >= 10 then
    insert into private.password_resets (email_hash, ip_hash, outcome) values (v_eh, v_ih, 'limited');
    return jsonb_build_object('send', false, 'reason', 'limited');
  end if;
  select u.id, p.family_id into v_user, v_family
    from auth.users u join public.parents p on p.id = u.id
   where lower(u.email) = v_email and u.raw_app_meta_data ->> 'role' = 'parent' and u.deleted_at is null
   limit 1;
  if v_user is null then v_out := 'no_account';
  else
    select f.is_demo into v_demo from public.families f where f.id = v_family;
    v_out := case when coalesce(v_demo, true) then 'demo' else 'sent' end;
  end if;
  insert into private.password_resets (email_hash, ip_hash, outcome) values (v_eh, v_ih, v_out);
  if v_out = 'sent' then
    insert into public.audit_log (family_id, actor, action, details)
    values (v_family, null, 'password_reset_email', jsonb_build_object('parent_id', v_user));
  end if;
  return jsonb_build_object('send', v_out = 'sent', 'reason', v_out);
end $$;
revoke all on function public.svc_password_reset_request(text, text) from public, anon, authenticated;
grant execute on function public.svc_password_reset_request(text, text) to service_role;

/** Service only: after the Edge Function has set the new password (the parent came from the
 *  email link and passed two-step verification), log it and sign the parent out everywhere
 *  else. The current session (p_keep) stays. */
create or replace function public.svc_password_reset_done(p_user uuid, p_keep uuid, p_two_step boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare v_family uuid;
begin
  select p.family_id into v_family from public.parents p where p.id = p_user;
  if v_family is null then raise exception 'Not a parent'; end if;
  insert into public.audit_log (family_id, actor, action, details)
  values (v_family, p_user, 'password_reset', jsonb_build_object('two_step', p_two_step));
  delete from auth.sessions where user_id = p_user and id is distinct from p_keep;
end $$;
revoke all on function public.svc_password_reset_done(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.svc_password_reset_done(uuid, uuid, boolean) to service_role;

-- ---------------------------------------------------------------- teen profile
/** A teen changes their own nickname and avatar (same rules as when the parent adds them).
 *  Not in the shared demo family (only in a visitor's private copy). */
create or replace function public.teen_update_profile(p_nickname text, p_avatar text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare v_teen uuid := auth.uid(); v_family uuid; v_nick text := btrim(coalesce(p_nickname, ''));
begin
  if auth.jwt() -> 'app_metadata' ->> 'role' is distinct from 'teen' then raise exception 'Only a teen can do this'; end if;
  select t.family_id into v_family from public.teens t where t.id = v_teen;
  if v_family is null then raise exception 'Teen not found'; end if;
  if char_length(v_nick) not between 1 and 30 then raise exception 'Enter a nickname (up to 30 characters).'; end if;
  if p_avatar not in ('koala', 'kangaroo', 'turtle', 'owl', 'dolphin', 'fox', 'frog', 'sunflower') then raise exception 'Pick one of the avatars.'; end if;
  if exists (select 1 from public.families f where f.id = v_family and f.is_demo)
     and not exists (select 1 from private.demo_visits v where v.family_id = v_family and v.expires_at > now()) then
    raise exception 'The demo family can''t be changed.';
  end if;
  update public.teens set nickname = v_nick, avatar = p_avatar where id = v_teen;
end $$;
revoke all on function public.teen_update_profile(text, text) from public, anon;
grant execute on function public.teen_update_profile(text, text) to authenticated;
