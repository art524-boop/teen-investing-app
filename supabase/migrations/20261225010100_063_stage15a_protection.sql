-- Stage 15a: S1, S11, O3, O7. Only adds or replaces; 0.10.0 keeps working on it.

create or replace function private.sha(p text)
returns text language sql immutable set search_path = '' as $$
  select encode(extensions.digest(coalesce(p, ''), 'sha256'), 'hex')
$$;
revoke execute on function private.sha(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- S1
-- ---------------------------------------------------------------------------
-- A phone the teen has logged in on before keeps its own count, so somebody else's wrong tries
-- can't lock the teen out of their own phone. Only a hash of the phone's random id is kept.
create table private.teen_devices (
  teen_id      uuid not null references public.teens (id) on delete cascade,
  device_hash  text not null,
  failures     integer not null default 0,
  locked_until timestamptz,
  last_ok_at   timestamptz not null default now(),
  primary key (teen_id, device_hash)
);
alter table private.teen_devices enable row level security;
-- What the parent sees: until when a login rests, on any phone.
alter table public.teens add column if not exists login_rests_until timestamptz;

create table private.login_tries (
  id  bigint generated always as identity primary key,
  key text not null,
  at  timestamptz not null default now()
);
create index login_tries_key on private.login_tries (key, at);
alter table private.login_tries enable row level security;

-- Counts one try before the PIN is checked. ok = false for every reason; the caller never says why.
create or replace function public.svc_teen_login_begin(p_username text, p_device text, p_ip text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_dev text := case when p_device ~ '^[A-Za-z0-9_-]{16,64}$' then private.sha('dev:' || p_device) end;
  v_ip text := private.sha('ip:' || coalesce(p_ip, 'unknown'));
  v_teen uuid; d private.teen_devices; j jsonb; v_known boolean := false; v_fam uuid; v_name text;
begin
  perform private.require_service();
  delete from private.login_tries where at < now() - interval '1 day';
  select id, family_id, nickname into v_teen, v_fam, v_name from public.teens where username = lower(btrim(coalesce(p_username, '')));
  if v_teen is not null and v_dev is not null then
    select * into d from private.teen_devices where teen_id = v_teen and device_hash = v_dev for update;
    v_known := found and d.last_ok_at > now() - interval '180 days';
  end if;
  -- The network and phone limits never stop a teen on a phone they already use: that phone has its
  -- own count of five below. Otherwise anybody on the same Wi-Fi could keep them out.
  if not v_known and (
     (select count(*) from private.login_tries where key = v_ip and at > now() - interval '15 minutes') >= coalesce(private.setting('teen_login_tries_network'), 40)
     or (v_dev is not null and (select count(*) from private.login_tries where key = v_dev and at > now() - interval '15 minutes') >= coalesce(private.setting('teen_login_tries_phone'), 10))) then
    return jsonb_build_object('ok', false, 'reason', 'limited');
  end if;
  if v_teen is null then
    insert into private.login_tries (key) select k from unnest(array[v_ip, v_dev]) k where k is not null;
    return jsonb_build_object('ok', false, 'reason', 'unknown');
  end if;
  if v_known then
    if d.locked_until > now() then return jsonb_build_object('ok', false, 'reason', 'locked'); end if;
    update private.teen_devices
       set failures = case when d.locked_until is not null then 1 else failures + 1 end,
           locked_until = case when (case when d.locked_until is not null then 1 else failures + 1 end) >= 5 then now() + interval '15 minutes' end
     where teen_id = v_teen and device_hash = v_dev returning * into d;
    return jsonb_build_object('ok', true, 'teen', v_teen, 'known', true, 'attempt', d.failures);
  end if;
  j := public.svc_pin_attempt_begin(v_teen);
  if not (j ->> 'ok')::boolean then return jsonb_build_object('ok', false, 'reason', j ->> 'reason'); end if;
  return jsonb_build_object('ok', true, 'teen', v_teen, 'known', false, 'attempt', (j ->> 'attempt')::integer);
end $$;

create or replace function public.svc_teen_login_end(p_teen uuid, p_device text, p_ip text, p_ok boolean, p_known boolean, p_attempt integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_dev text := case when p_device ~ '^[A-Za-z0-9_-]{16,64}$' then private.sha('dev:' || p_device) end;
  v_fam uuid; v_name text;
begin
  perform private.require_service();
  if p_ok then
    if not p_known then perform public.svc_pin_attempt_success(p_teen); end if;
    update public.teens set login_rests_until = null where id = p_teen and login_rests_until is not null;
    if v_dev is not null then
      insert into private.teen_devices (teen_id, device_hash) values (p_teen, v_dev)
      on conflict (teen_id, device_hash) do update set failures = 0, locked_until = null, last_ok_at = now();
    end if;
    return;
  end if;
  insert into private.login_tries (key) select k from unnest(array[private.sha('ip:' || coalesce(p_ip, 'unknown')), v_dev]) k where k is not null;
  if p_attempt = 5 then
    update public.teens set login_rests_until = now() + interval '15 minutes' where id = p_teen;
    select family_id, nickname into v_fam, v_name from public.teens where id = p_teen;
    insert into public.audit_log (family_id, actor, action, details)
    values (v_fam, null, 'teen_login_locked', jsonb_build_object('teen_id', p_teen, 'nickname', v_name));
    perform private.push_parents(v_fam, 'security', v_name || '''s login is resting',
      'There were 5 wrong PINs. You can unlock it, or it opens again in 15 minutes.', null, '/parent/teens');
  end if;
end $$;

-- A refused or busy sign-in service isn't a wrong PIN: give the try back.
create or replace function public.svc_teen_login_undo(p_teen uuid, p_device text, p_ip text, p_known boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_service();
  if p_known then
    update private.teen_devices set failures = greatest(failures - 1, 0), locked_until = null
     where teen_id = p_teen and device_hash = private.sha('dev:' || p_device);
  else
    update public.teens set failed_pin_count = greatest(failed_pin_count - 1, 0), locked_until = null where id = p_teen;
    -- It still counts towards the phone's and the network's limits, as an unknown username does.
    insert into private.login_tries (key) select k from unnest(array[private.sha('ip:' || coalesce(p_ip, 'unknown')),
      case when p_device ~ '^[A-Za-z0-9_-]{16,64}$' then private.sha('dev:' || p_device) end]) k where k is not null;
  end if;
end $$;

create or replace function private.teen_unlock(p_teen uuid)
returns void language sql security definer set search_path = '' as $$
  update public.teens set failed_pin_count = 0, locked_until = null, login_rests_until = null where id = p_teen;
  update private.teen_devices set failures = 0, locked_until = null where teen_id = p_teen;
$$;
revoke execute on function private.teen_unlock(uuid) from public, anon, authenticated;

create or replace function public.svc_teen_unlock(p_teen uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin perform private.require_service(); perform private.teen_unlock(p_teen); end $$;

create or replace function public.unlock_teen(p_teen uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.require_my_teen(p_teen);
begin
  perform private.teen_unlock(p_teen);
  perform private.audit(v_family, 'teen_unlocked', null, jsonb_build_object('teen_id', p_teen));
end $$;

revoke execute on function public.svc_teen_login_begin(text, text, text), public.svc_teen_login_end(uuid, text, text, boolean, boolean, integer),
  public.svc_teen_login_undo(uuid, text, text, boolean), public.svc_teen_unlock(uuid), public.unlock_teen(uuid) from public, anon, authenticated;
grant execute on function public.svc_teen_login_begin(text, text, text), public.svc_teen_login_end(uuid, text, text, boolean, boolean, integer),
  public.svc_teen_login_undo(uuid, text, text, boolean), public.svc_teen_unlock(uuid) to service_role;
grant execute on function public.unlock_teen(uuid) to authenticated;

-- The list of calls that need the parent PIN is now a table, so later migrations add a row
-- instead of rewriting the function.
create table private.pin_guarded_calls (path text primary key);
alter table private.pin_guarded_calls enable row level security;
insert into private.pin_guarded_calls (path)
select unnest(array[
    '/rpc/decide_submission', '/rpc/decide_shoutout', '/rpc/decide_module_credit', '/rpc/decide_idea',
    '/rpc/approve_milestone', '/rpc/approve_all', '/rpc/set_task_trusted',
    '/rpc/add_practice_money', '/rpc/invest_now', '/rpc/cancel_order',
    '/rpc/save_steady_plan', '/rpc/save_milestone_plan',
    '/rpc/request_deposit', '/rpc/request_withdrawal', '/rpc/save_nominated_account',
    '/rpc/save_parent_legal', '/rpc/save_teen_legal', '/rpc/save_tfn_choice',
    '/rpc/accept_documents', '/rpc/submit_account_opening', '/rpc/unlock_teen']);
create or replace function private.pin_guarded(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.pin_guarded_calls where path = p_path)
$$;

-- ---------------------------------------------------------------------------
-- S11: settings changes and PIN lock-outs are recorded
-- ---------------------------------------------------------------------------
create or replace function private.audit_settings()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'families' then
    if new.module_auto_credit is distinct from old.module_auto_credit then
      perform private.audit(new.id, 'lesson_credits_setting', null, jsonb_build_object('automatic', new.module_auto_credit));
    end if;
    if new.name is distinct from old.name then perform private.audit(new.id, 'family_name_changed', null, '{}'); end if;
  elsif tg_table_name = 'parents' then
    if new.display_name is distinct from old.display_name then perform private.audit(new.family_id, 'parent_name_changed', null, '{}'); end if;
  elsif tg_table_name = 'teens' then
    if new.nickname is distinct from old.nickname or new.avatar is distinct from old.avatar then
      perform private.audit(new.family_id, 'teen_profile_changed', null, jsonb_build_object('teen_id', new.id));
    end if;
  end if;
  return null;
end $$;
revoke execute on function private.audit_settings() from public, anon, authenticated;
create trigger families_audit after update of module_auto_credit, name on public.families for each row execute function private.audit_settings();
create trigger parents_audit after update of display_name on public.parents for each row execute function private.audit_settings();
create trigger teens_audit after update of nickname, avatar on public.teens for each row execute function private.audit_settings();

create or replace function private.audit_parent_pin()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.disabled_at is not null and old.disabled_at is null then
    insert into public.audit_log (family_id, actor, action, details) values (new.family_id, new.parent_id, 'parent_pin_locked', '{}');
  end if;
  return null;
end $$;
revoke execute on function private.audit_parent_pin() from public, anon, authenticated;
create trigger parent_pins_audit after update on public.parent_pins for each row execute function private.audit_parent_pin();

-- ---------------------------------------------------------------------------
-- O3: errors are grouped, limited per phone, cleaned and removed after a while
-- ---------------------------------------------------------------------------
alter table public.app_errors add column if not exists fingerprint text,
  add column if not exists times integer not null default 1, add column if not exists last_at timestamptz;
create index if not exists app_errors_group on public.app_errors (fingerprint, created_at desc);
create table private.error_senders (key text not null, minute timestamptz not null, n integer not null default 1, primary key (key, minute));
alter table private.error_senders enable row level security;
insert into public.app_settings (key, value, note) values
  ('error_days', 90, 'Days an app error is kept'),
  ('teen_login_tries_phone', 10, 'Wrong teen logins from one phone in 15 minutes before it must wait'),
  ('teen_login_tries_network', 40, 'Wrong teen logins from one network in 15 minutes before it must wait')
on conflict (key) do nothing;

-- Takes out anything that could point to a person before it is saved.
create or replace function private.scrub(p text)
returns text language plpgsql immutable set search_path = '' as $$
declare m text := left(coalesce(p, ''), 400);
begin
  m := regexp_replace(m, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[email]', 'g');
  m := regexp_replace(m, '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', '[id]', 'gi');
  m := regexp_replace(m, 'eyJ[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*', '[token]', 'g');
  m := regexp_replace(m, '\$\s?[\d,]+(\.\d+)?', '[amount]', 'g');
  m := regexp_replace(m, '(\d[ -]?){6,}', '[number]', 'g');
  return btrim(m);
end $$;
revoke execute on function private.scrub(text) from public, anon, authenticated;

create or replace function public.log_app_error(p_message text, p_screen text default null, p_version text default null, p_kind text default 'error')
returns void language plpgsql security definer set search_path = '' as $$
declare
  m text := private.scrub(p_message);
  v_screen text := left(regexp_replace(coalesce(p_screen, ''), '[0-9a-f]{8}-[0-9a-f-]{27}', ':id', 'gi'), 80);
  v_kind text := case when p_kind = 'server' then 'server' else 'error' end;
  h jsonb := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}');
  v_key text; v_n integer; v_fp text;
begin
  if m = '' then return; end if;
  -- One phone (or network, signed out) can send 20 a minute; the whole app 1,000.
  v_key := private.sha('err:' || coalesce(auth.uid()::text, h ->> 'cf-connecting-ip', h ->> 'x-real-ip', h ->> 'user-agent', ''));
  insert into private.error_senders as s (key, minute) values (v_key, date_trunc('minute', now()))
  on conflict (key, minute) do update set n = s.n + 1 returning n into v_n;
  if v_n > 20 then return; end if;
  if (select coalesce(sum(least(n, 20)), 0) from private.error_senders where minute = date_trunc('minute', now())) > 1000 then return; end if;
  v_fp := private.sha(v_kind || '|' || coalesce(p_version, '') || '|' || v_screen || '|' || m);
  update public.app_errors set times = times + 1, last_at = now()
   where id = (select id from public.app_errors where fingerprint = v_fp and created_at > now() - interval '1 day' order by created_at desc limit 1);
  if found then return; end if;
  insert into public.app_errors (message, screen, version, kind, fingerprint, last_at)
  values (m, v_screen, left(p_version, 40), v_kind, v_fp, now());
end $$;

create or replace function private.housekeeping()
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.app_errors where created_at < now() - make_interval(days => greatest(coalesce(private.setting('error_days'), 90), 30)::integer);
  delete from private.error_senders where minute < now() - interval '1 hour';
  delete from private.login_tries where at < now() - interval '1 day';
  delete from private.job_failures where last_at < now() - interval '30 days';
end $$;
revoke execute on function private.housekeeping() from public, anon, authenticated;
select cron.schedule('housekeeping', '47 15 * * *', 'select private.housekeeping()');

-- ---------------------------------------------------------------------------
-- O7: clearing test families looks at the server's test flag and nothing else
-- ---------------------------------------------------------------------------
-- A family counts only if every parent carries the flag, so a real family can never be picked.
create or replace function private.test_families()
returns table (family_id uuid) language sql stable security definer set search_path = '' as $$
  select f.id from public.families f
   where not f.is_demo
     and exists (select 1 from public.parents p where p.family_id = f.id)
     and not exists (select 1 from public.parents p join auth.users u on u.id = p.id
                      where p.family_id = f.id and (u.raw_app_meta_data ->> 'test_account') is distinct from 'true')
$$;
-- Step 1: see how many there are. Step 2: pass that number in; any other number does nothing.
create or replace function private.test_families_count()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('families', (select count(*) from private.test_families()),
    'logins_without_a_family', (select count(*) from auth.users u where u.raw_app_meta_data ->> 'test_account' = 'true'
                                  and not exists (select 1 from public.parents p where p.id = u.id)))
$$;
create or replace function private.delete_test_families(p_expected integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare f record; n integer := (select count(*) from private.test_families());
begin
  if p_expected is distinct from n then
    raise exception 'Nothing was deleted: there are % test families, not %. Run private.test_families_count() first.', n, coalesce(p_expected::text, 'none given');
  end if;
  for f in select family_id from private.test_families() loop perform private.delete_family(f.family_id); end loop;
  perform set_config('app.deleting_family', 'on', true);
  delete from auth.users u where u.raw_app_meta_data ->> 'test_account' = 'true' and not exists (select 1 from public.parents p where p.id = u.id);
  return n;
end $$;
create or replace function private.delete_test_families()
returns integer language plpgsql security definer set search_path = '' as $$
begin
  raise exception 'Run private.test_families_count() first, then private.delete_test_families(<that number>).';
end $$;
revoke execute on function private.test_families(), private.test_families_count(), private.delete_test_families(integer), private.delete_test_families() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Activity: plain words for every recorded action
-- ---------------------------------------------------------------------------
create table private.action_words (action text primary key, words text not null);
alter table private.action_words enable row level security;
insert into private.action_words (action, words) values
  ('teen_login_locked', 'Teen login rested after 5 wrong PINs'),
  ('teen_unlocked', 'Teen login unlocked'),
  ('parent_pin_locked', 'Parent PIN turned off after wrong tries'),
  ('parent_pin_set', 'Parent PIN set'),
  ('lesson_credits_setting', 'Lesson credits setting changed'),
  ('family_name_changed', 'Family name changed'),
  ('parent_name_changed', 'Parent name changed'),
  ('teen_profile_changed', 'Teen profile changed'),
  ('account_details_saved', 'Account details saved'),
  ('account_opening_submitted', 'Account opening sent'),
  ('bank_account_saved', 'Bank account saved'),
  ('documents_accepted', 'Documents accepted'),
  ('identity_check', 'Identity check'),
  ('tfn_choice_saved', 'Tax file number choice saved'),
  ('deposit_requested', 'Deposit started'),
  ('deposit_cleared', 'Deposit cleared'),
  ('withdrawal_requested', 'Withdrawal started'),
  ('task_trusted', 'Task set to approve by itself'),
  ('task_untrusted', 'Task needs approval again');
CREATE OR REPLACE FUNCTION public.activity_feed(p_teen uuid DEFAULT NULL::uuid, p_kind text DEFAULT 'all'::text, p_search text DEFAULT NULL::text, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limit integer DEFAULT 40)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_is_teen boolean := private.is_teen();
  v_family uuid := case when private.is_teen() then private.jwt_family_id() else private.require_parent() end;
  v_limit integer := least(greatest(coalesce(p_limit, 40), 1), 100);
  v_q text := nullif(trim(coalesce(p_search, '')), '');
  rows jsonb;
begin
  -- Stage 7: a teen gets a read-only copy of their own money items only.
  if v_is_teen then p_teen := auth.uid(); p_kind := 'money'; end if;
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
                  when 'general_info_acknowledged' then 'General-information note acknowledged'
                  else coalesce((select w.words from private.action_words w where w.action = a.action), initcap(replace(a.action, '_', ' '))) end as title,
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
                case when a.action = 'topic_unlocked' or a.actor is null then 'Automatic'
                     when a.action = 'milestone_reached' then coalesce((select n from names where names.id = a.teen_id), 'Automatic')
                     else coalesce((select n from names where names.id = a.actor), 'Someone') end as who,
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
end $function$;
