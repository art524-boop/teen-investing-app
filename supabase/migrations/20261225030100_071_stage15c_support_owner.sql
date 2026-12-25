-- Stage 15c (A1, C1, C2, C4, C6, L4, L5, L6, O2, O4, O5, S9). Help, complaints, requests about data,
-- emails, status messages, publishing documents and the owner's console. Only adds.

insert into public.app_settings (key, value, note) values
  ('help_reply_days', 2, 'Working days in which we say we answer a help message'),
  ('complaint_ack_days', 1, 'Working days to acknowledge a complaint. NEEDS LEGAL REVIEW'),
  ('complaint_days', 30, 'Days to answer a complaint. NEEDS LEGAL REVIEW'),
  ('privacy_days', 30, 'Days to answer a request about personal data. NEEDS LEGAL REVIEW'),
  ('keep_cases_years', 7, 'Years a complaint is kept after it is closed or last answered. Help messages go after one year. NEEDS LEGAL REVIEW'),
  ('small_group', 5, 'Business figures below this number are hidden')
on conflict (key) do nothing;

-- ------------------------------------------------------------------ help, complaints and data requests
create table public.support_cases (
  id         uuid primary key default gen_random_uuid(),
  ref        text not null unique,
  kind       text not null check (kind in ('help', 'complaint', 'privacy', 'recovery')),
  category   text not null check (char_length(category) between 2 and 40),
  user_id    uuid references auth.users(id) on delete set null,
  family_id  uuid references public.families(id) on delete set null,
  who        text not null check (who in ('parent', 'teen', 'visitor')),
  email      text check (char_length(email) <= 254), -- only when the person isn't logged in
  urgent     boolean not null default false,
  status     text not null default 'open' check (status in ('open', 'answered', 'closed')),
  created_at timestamptz not null default now(),
  ack_due    date,
  due_on     date not null,
  acked_at   timestamptz,
  closed_at  timestamptz,
  outcome    text check (char_length(outcome) <= 1000)
);
create index support_cases_user on public.support_cases (user_id);
create index support_cases_family on public.support_cases (family_id);
create index support_cases_open on public.support_cases (due_on) where status <> 'closed';
alter table public.support_cases enable row level security;
create policy support_cases_own on public.support_cases for select to authenticated using (user_id = (select auth.uid()) and ((select private.is_parent()) or (select private.is_teen())));
grant select on public.support_cases to authenticated;
grant select, insert, update, delete on public.support_cases to service_role;

create table public.support_messages (
  id       bigint generated always as identity primary key,
  case_id  uuid not null references public.support_cases(id) on delete cascade,
  from_us  boolean not null default false,
  body     text not null check (char_length(btrim(body)) between 1 and 4000),
  at       timestamptz not null default now()
);
create index support_messages_case on public.support_messages (case_id, id);
alter table public.support_messages enable row level security;
create policy support_messages_own on public.support_messages for select to authenticated using (
  exists (select 1 from public.support_cases c where c.id = case_id and c.user_id = (select auth.uid())));
grant select on public.support_messages to authenticated;
grant select, insert, update, delete on public.support_messages to service_role;
-- Deleting a family or a teen also takes what doesn't hang off the family by itself: their help messages, what was
-- sent to and heard from payment, identity and broker providers, and the sign-in service's log of them. Complaints stay,
-- without the person's id, for the years a complaint has to be kept (keep_cases_years).
create or replace function private.forget_records()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_users uuid[]; v_items uuid[]; v_demo boolean;
begin
  if tg_table_name = 'families' then
    v_demo := old.is_demo;
    select array_agg(id) into v_users from (select id from public.parents where family_id = old.id union select id from public.teens where family_id = old.id) u;
    select array_agg(id) into v_items from (select id from public.deposits where family_id = old.id union all select id from public.withdrawals where family_id = old.id
      union all select id from public.orders where family_id = old.id union all select id from public.payto_agreements where family_id = old.id) x;
    delete from public.support_cases where family_id = old.id and kind <> 'complaint';
  else
    v_users := array[old.id];
    select is_demo into v_demo from public.families where id = old.family_id;
    select array_agg(id) into v_items from (select id from public.deposits where teen_id = old.id union all select id from public.withdrawals where teen_id = old.id
      union all select id from public.orders where teen_id = old.id union all select id from public.payto_agreements where teen_id = old.id) x;
  end if;
  delete from public.support_cases where user_id = any (v_users) and kind <> 'complaint';
  delete from private.provider_calls where subject_id = any (v_items || v_users);
  delete from private.provider_events where subject_id = any (v_items || v_users);
  -- The sign-in service's own log. A demo copy is skipped: it holds nobody, and there are many of them.
  if v_users is not null and not coalesce(v_demo, false) and has_table_privilege('auth.audit_log_entries', 'delete') then
    delete from auth.audit_log_entries l where l.payload ->> 'actor_id' = any (v_users::text[]) or l.payload -> 'traits' ->> 'user_id' = any (v_users::text[]);
  end if;
  return old;
end $$;
revoke all on function private.forget_records() from public, anon, authenticated;
create trigger families_forget_records before delete on public.families for each row execute function private.forget_records();
create trigger teens_forget_records before delete on public.teens for each row execute function private.forget_records();

create or replace function private.working_days(p_from date, p_days integer)
returns date language plpgsql stable security definer set search_path = '' as $$
declare d date := p_from; n integer := 0;
begin
  while n < p_days loop d := private.business_day(d + 1); n := n + 1; end loop;
  return d;
end $$;
create or replace function private.open_case(p_kind text, p_category text, p_body text, p_user uuid, p_family uuid, p_who text, p_email text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_ref text; v_id uuid; v_today date := private.syd_today(); v_abc text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; v_body text := btrim(coalesce(p_body, ''));
begin
  if char_length(v_body) < 5 then raise exception 'Tell us a little more, so we can help.'; end if;
  if char_length(v_body) > 4000 then raise exception 'That is too long. Please keep it under 4,000 letters.'; end if;
  loop
    select string_agg(substr(v_abc, 1 + (get_byte(extensions.gen_random_bytes(1), 0) % 31), 1), '') into v_ref from generate_series(1, 6);
    v_ref := 'TI-' || v_ref;
    exit when not exists (select 1 from public.support_cases where ref = v_ref);
  end loop;
  insert into public.support_cases (ref, kind, category, user_id, family_id, who, email, urgent, ack_due, due_on)
  values (v_ref, p_kind, p_category, p_user, p_family, p_who, p_email, p_category in ('not_me', 'lost_phone', 'cant_login', 'lost_authenticator'),
          case when p_kind = 'complaint' then private.working_days(v_today, private.setting('complaint_ack_days')::integer) end,
          case p_kind when 'complaint' then v_today + private.setting('complaint_days')::integer when 'privacy' then v_today + private.setting('privacy_days')::integer
               else private.working_days(v_today, private.setting('help_reply_days')::integer) end)
  returning id into v_id;
  insert into public.support_messages (case_id, body) values (v_id, v_body);
  return v_ref;
end $$;
revoke all on function private.working_days(date, integer), private.open_case(text, text, text, uuid, uuid, text, text) from public, anon, authenticated;

-- Asking to replace an authenticator also lands in the list of messages, so a person sees it.
create or replace function public.svc_recovery_ask(p_parent uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v_family uuid := (select family_id from public.parents where id = p_parent);
begin
  perform private.require_service();
  if v_family is null then raise exception 'Not a parent'; end if;
  if not private.recovery_open() then return 'closed'; end if;
  if (select count(*) from private.recoveries where parent_id = p_parent and asked_at > now() - interval '7 days') >= 3 then return 'limited'; end if;
  update private.recoveries set status = 'stopped', done_at = now() where parent_id = p_parent and status = 'approved' and ready_at <= now() - interval '7 days';
  insert into private.recoveries (parent_id, family_id) values (p_parent, v_family) on conflict do nothing;
  if found then
    perform private.open_case('recovery', 'lost_authenticator', 'Asked to replace the authenticator. Check who asked before approving.', p_parent, v_family, 'parent', null);
    insert into public.audit_log (family_id, actor, action, details) values (v_family, p_parent, 'recovery_asked', '{}');
    perform private.push_enqueue(p_parent, v_family, 'signin', 'Someone asked to replace your authenticator', 'If this wasn''t you, tap to stop it. Nothing changes until we have checked who asked.', null, '/parent/account/security');
  end if;
  return 'asked';
end $$;

create or replace function public.ask_for_help(p_kind text, p_category text, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_who text := case when private.is_parent() then 'parent' when private.is_teen() then 'teen' end; v_ref text;
begin
  if v_who is null then raise exception 'Please log in again.' using errcode = '42501'; end if;
  if exists (select 1 from public.families where id = private.jwt_family_id() and is_demo) then raise exception 'The demo can''t send messages. In your own account, this reaches us.'; end if;
  if p_kind is null or p_kind not in ('help', 'complaint', 'privacy')
     or p_category not in ('money', 'orders', 'tasks', 'login', 'account', 'not_me', 'lost_phone', 'other', 'complaint', 'see', 'correct', 'delete', 'question') then raise exception 'Choose what this is about.'; end if;
  if (select count(*) from public.support_cases where user_id = auth.uid() and created_at > now() - interval '1 day') >= 10 then raise exception 'You''ve sent a lot today. Reply inside an open message, or try again tomorrow.'; end if;
  v_ref := private.open_case(p_kind, p_category, p_body, auth.uid(), private.jwt_family_id(), v_who, null);
  -- A parent can read the family's history, and a teen's message to us is their own.
  if v_who = 'parent' then perform private.audit(private.jwt_family_id(), 'help_asked', null, jsonb_build_object('ref', v_ref, 'kind', p_kind)); end if;
  return public.my_cases();
end $$;

create or replace function public.my_cases()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.is_parent() or private.is_teen()) then raise exception 'Please log in again.' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('ref', c.ref, 'kind', c.kind, 'category', c.category, 'status', c.status, 'created_at', c.created_at, 'due_on', c.due_on,
            'closed_at', c.closed_at, 'outcome', c.outcome,
            'messages', (select jsonb_agg(jsonb_build_object('us', m.from_us, 'body', m.body, 'at', m.at) order by m.id) from public.support_messages m where m.case_id = c.id)) order by c.created_at desc), '[]'::jsonb)
            from public.support_cases c where c.user_id = auth.uid());
end $$;
create or replace function public.case_reply(p_ref text, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.support_cases;
begin
  if not (private.is_parent() or private.is_teen()) then raise exception 'Please log in again.' using errcode = '42501'; end if;
  select * into c from public.support_cases where ref = p_ref and user_id = auth.uid() for update;
  if not found then raise exception 'We can''t find that message.'; end if;
  if (select count(*) from public.support_messages where case_id = c.id and not from_us and at > now() - interval '1 day') >= 20 then raise exception 'That is a lot of messages today. Please try again tomorrow.'; end if;
  if char_length(btrim(coalesce(p_body, ''))) = 0 then raise exception 'Write your reply first.'; end if;
  insert into public.support_messages (case_id, body) values (c.id, left(btrim(p_body), 4000));
  update public.support_cases set status = 'open', closed_at = null where id = c.id;
  return public.my_cases();
end $$;
-- Someone who can't log in. The answer goes to the email they give; the reply never says whether it has an account.
create or replace function public.svc_visitor_help(p_category text, p_email text, p_body text, p_ip text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_key text := 'help:' || private.sha(coalesce(p_ip, 'unknown'));
begin
  perform private.require_service();
  if p_category not in ('cant_login', 'lost_phone', 'not_me', 'other', 'complaint') then raise exception 'Choose what this is about.'; end if;
  if (select count(*) from private.login_tries where key = v_key and at > now() - interval '1 hour') >= 5 then return 'limited'; end if;
  insert into private.login_tries (key) values (v_key);
  return private.open_case(case when p_category = 'complaint' then 'complaint' else 'help' end, p_category, p_body, null, null, 'visitor', lower(p_email));
end $$;
revoke all on function public.ask_for_help(text, text, text), public.my_cases(), public.case_reply(text, text), public.svc_visitor_help(text, text, text, text) from public, anon, authenticated;
grant execute on function public.ask_for_help(text, text, text), public.my_cases(), public.case_reply(text, text) to authenticated;
grant execute on function public.svc_visitor_help(text, text, text, text) to service_role;

-- ------------------------------------------------------------------ emails
alter table private.notice_kinds add column marketing boolean not null default false;
insert into private.notice_kinds (kind, grp, email, keep, marketing) values ('news', 'family', true, false, true) on conflict (kind) do nothing;
alter table public.notification_prefs add column news boolean not null default false; -- consent, off until a parent turns it on
create table private.unsubscribe_keys (user_id uuid primary key references auth.users(id) on delete cascade, key uuid not null unique default gen_random_uuid());
alter table private.unsubscribe_keys enable row level security;
create table private.email_problems (email_hash text primary key, kind text not null check (kind in ('bounced', 'complained')), at timestamptz not null default now());
alter table private.email_problems enable row level security;

create or replace function public.unsubscribe(p_key uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_user uuid := (select user_id from private.unsubscribe_keys where key = p_key);
begin
  if v_user is null then return false; end if;
  update public.notification_prefs set news = false where user_id = v_user;
  return true;
end $$;
revoke all on function public.unsubscribe(uuid) from public;
grant execute on function public.unsubscribe(uuid) to anon, authenticated;
-- The link works without logging in, and from someone else's phone, so the family is only stamped on a person's own row
-- (row-level security already refuses any other).
drop trigger notification_prefs_family on public.notification_prefs;
create trigger notification_prefs_family before insert or update on public.notification_prefs
  for each row when (new.user_id = auth.uid()) execute function private.set_family_from_jwt();

-- A teen, or a parent who hasn't asked for news, never gets a marketing email. The address is read at the last moment.
create or replace function public.svc_email_claim(p_limit integer default 50)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  perform private.require_service();
  update private.email_outbox o set sent_at = now(), result = 'too_old' where sent_at is null and created_at < now() - interval '2 days';
  update private.email_outbox o set sent_at = now(), result = 'not_wanted'
   where sent_at is null and exists (select 1 from private.notice_kinds k where k.kind = o.kind and k.marketing)
     and not exists (select 1 from public.notification_prefs p join public.parents x on x.id = p.user_id where p.user_id = o.user_id and p.news);
  insert into private.unsubscribe_keys (user_id) select distinct user_id from private.email_outbox where sent_at is null and user_id is not null on conflict do nothing;
  with c as (select id from private.email_outbox where sent_at is null and attempts < 5 and next_try_at <= now() order by id limit greatest(1, least(p_limit, 200)) for update skip locked),
  u as (update private.email_outbox o set attempts = attempts + 1, next_try_at = now() + make_interval(mins => (5 * power(3, o.attempts))::integer) from c where o.id = c.id
        returning o.id, o.kind, o.subject, o.body, o.url, o.user_id, o.to_email)
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'kind', u.kind, 'subject', u.subject, 'body', u.body, 'url', u.url, 'to', coalesce(u.to_email, a.email),
           'blocked', exists (select 1 from private.email_problems e where e.email_hash = private.sha(lower(coalesce(u.to_email, a.email)))),
           'news', coalesce(k.marketing, false), 'unsubscribe', case when k.marketing then (select key from private.unsubscribe_keys where user_id = u.user_id) end)), '[]'::jsonb)
    into v from u left join auth.users a on a.id = u.user_id left join private.notice_kinds k on k.kind = u.kind;
  return v;
end $$;
create or replace function public.svc_email_done(p_id bigint, p_ok boolean, p_result text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_service();
  update private.email_outbox set sent_at = case when p_ok or p_result = 'blocked' then now() end, result = left(p_result, 60) where id = p_id;
end $$;
revoke all on function public.svc_email_claim(integer), public.svc_email_done(bigint, boolean, text) from public, anon, authenticated;
grant execute on function public.svc_email_claim(integer), public.svc_email_done(bigint, boolean, text) to service_role;

create or replace function private.push_kick()
returns void language plpgsql security definer set search_path = '' as $$
declare v_url text := private.config('functions_url');
begin
  if v_url is null then return; end if;
  if exists (select 1 from public.push_outbox where sent_at is null and attempts < 5) then
    perform net.http_post(url := v_url || '/push-dispatch', body := '{}'::jsonb, headers := '{"Content-Type": "application/json"}'::jsonb, timeout_milliseconds := 20000);
  end if;
  -- Emails wait in the queue until a sender is connected.
  if private.provider('email') <> 'stub' and exists (select 1 from private.email_outbox where sent_at is null and attempts < 5 and next_try_at <= now()) then
    perform net.http_post(url := v_url || '/email-dispatch', body := '{}'::jsonb, headers := '{"Content-Type": "application/json"}'::jsonb, timeout_milliseconds := 20000);
  end if;
end $$;

-- Results from the identity and email providers.
create or replace function private.other_event(p_kind text, p_type text, p_subject uuid, p_payload jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare v_family uuid; v_to text := lower(p_payload ->> 'email');
begin
  if p_kind = 'identity' then
    select family_id into v_family from public.parents where id = p_subject;
    if v_family is null then return 'unknown parent'; end if;
    if p_type not in ('identity.verified', 'identity.needs_more_info', 'identity.failed', 'identity.review') then return 'unknown type'; end if;
    perform private.set_identity(v_family, split_part(p_type, '.', 2), left(p_payload ->> 'reason', 300), case when p_payload ->> 'needs' in ('details', 'document') then p_payload ->> 'needs' end, 'stub_auto');
    insert into public.audit_log (family_id, actor, action, details) values (v_family, null, 'identity_check', jsonb_build_object('status', split_part(p_type, '.', 2)));
    return 'applied';
  end if;
  if p_type not in ('email.bounced', 'email.complained') or v_to is null then return 'unknown type'; end if;
  insert into private.email_problems (email_hash, kind) values (private.sha(v_to), split_part(p_type, '.', 2)) on conflict (email_hash) do update set kind = excluded.kind, at = now();
  insert into public.notifications (user_id, family_id, kind, grp, title, body, url)
  select u.id, p.family_id, 'signin', 'security', 'Your emails aren''t arriving', 'An email to you came back. Check your address in Account, Security.', '/parent/account/security'
    from auth.users u join public.parents p on p.id = u.id where lower(u.email) = v_to;
  return 'applied';
end $$;
revoke all on function private.other_event(text, text, uuid, jsonb) from public, anon, authenticated;

-- ------------------------------------------------------------------ status message
create table public.app_notice (
  id         integer primary key default 1 check (id = 1),
  is_on      boolean not null default false,
  level      text not null default 'info' check (level in ('info', 'problem')),
  text       text not null default '' check (char_length(text) <= 240),
  ends_at    timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.app_notice enable row level security;
create policy app_notice_read on public.app_notice for select to anon, authenticated using (true);
grant select on public.app_notice to anon, authenticated;
grant select, insert, update, delete on public.app_notice to service_role;
insert into public.app_notice (id) values (1);

-- For an outside uptime check: works or not, and nothing else.
create or replace function public.health()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('ok', not exists (select 1 from private.job_problems()), 'at', date_trunc('minute', now()))
$$;
revoke all on function public.health() from public;
grant execute on function public.health() to anon, authenticated;

-- ------------------------------------------------------------------ people who may help run this one day
-- Today only the owner can open the console. A staff login would carry app_metadata.staff = support, compliance or viewer.
create or replace function private.require_staff(p_for text)
returns void language plpgsql stable set search_path = '' as $$
declare v_staff text := coalesce(auth.jwt() -> 'app_metadata' ->> 'staff', '');
begin
  if private.is_owner() then return; end if;
  if coalesce(auth.jwt() ->> 'aal', '') = 'aal2' and (
       (p_for = 'look' and v_staff in ('support', 'compliance', 'viewer')) or (p_for = 'cases' and v_staff in ('support', 'compliance')) or (p_for = 'identity' and v_staff = 'compliance')) then return; end if;
  raise exception 'Owner only' using errcode = '42501';
end $$;

create or replace function public.owner_cases(p_status text default 'waiting')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff('cases');
  return jsonb_build_object(
    'counts', (select jsonb_build_object('waiting', count(*) filter (where status = 'open'), 'late', count(*) filter (where status <> 'closed' and due_on < private.syd_today()),
                 'complaints', count(*) filter (where kind = 'complaint' and status <> 'closed'), 'to_acknowledge', count(*) filter (where kind = 'complaint' and acked_at is null and status <> 'closed')) from public.support_cases),
    'cases', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'ref', c.ref, 'kind', c.kind, 'category', c.category, 'who', c.who, 'family', private.family_code(c.family_id), 'family_id', c.family_id, 'urgent', c.urgent,
         'status', c.status, 'created_at', c.created_at, 'ack_due', c.ack_due, 'acked_at', c.acked_at, 'due_on', c.due_on, 'closed_at', c.closed_at, 'outcome', c.outcome, 'by_email', c.email is not null,
         -- With no email service, the owner answers from their own mailbox, so they need the address.
         'write_to', case when private.provider('email') = 'stub' then c.email end,
         'messages', (select jsonb_agg(jsonb_build_object('us', m.from_us, 'body', m.body, 'at', m.at) order by m.id) from public.support_messages m where m.case_id = c.id)) order by c.status = 'closed', c.urgent desc, c.due_on)
       from (select * from public.support_cases c where case p_status when 'waiting' then c.status = 'open' when 'complaints' then c.kind = 'complaint' when 'closed' then c.status = 'closed' else true end
             order by c.created_at desc limit 200) c), '[]'::jsonb));
end $$;
create or replace function public.owner_case_reply(p_id uuid, p_body text, p_close boolean default false, p_outcome text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.support_cases; v_body text := btrim(coalesce(p_body, ''));
begin
  perform private.require_staff('cases');
  select * into c from public.support_cases where id = p_id for update;
  if not found then raise exception 'Not found.'; end if;
  if v_body = '' and not p_close then raise exception 'Write a reply first.'; end if;
  if p_close and c.kind = 'complaint' and char_length(btrim(coalesce(p_outcome, ''))) < 5 then raise exception 'Write how the complaint ended. It goes in the register.'; end if;
  if v_body <> '' then
    insert into public.support_messages (case_id, from_us, body) values (c.id, true, left(v_body, 4000));
    if c.kind = 'recovery' then -- they can't log in, so the words themselves go to the account's own email
      insert into private.email_outbox (user_id, family_id, kind, subject, body) values (c.user_id, c.family_id, 'support', 'Your message ' || c.ref, left(v_body, 4000));
    elsif c.user_id is not null then
      perform private.push_enqueue(c.user_id, c.family_id, 'support', 'We answered your message', 'Reference ' || c.ref || '. Tap to read it.', null, case when c.who = 'teen' then '/teen/help/messages' else '/parent/help/messages' end);
    elsif c.email is not null then
      insert into private.email_outbox (kind, subject, body, to_email) values ('support', 'Your message ' || c.ref, left(v_body, 4000), c.email);
    end if;
  end if;
  update public.support_cases set status = case when p_close then 'closed' else 'answered' end, acked_at = coalesce(acked_at, now()), closed_at = case when p_close then now() end, outcome = coalesce(private.clean_text(p_outcome, 1000), outcome) where id = c.id;
  perform private.owner_did(case when p_close then 'case_closed' else 'case_answered' end, jsonb_build_object('ref', c.ref));
  return public.owner_cases();
end $$;

-- ------------------------------------------------------------------ finding and looking at a family
create or replace function public.owner_find(p_text text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v text := lower(btrim(coalesce(p_text, ''))); r jsonb;
begin
  perform private.require_staff('look');
  if char_length(v) < 4 then raise exception 'Type a family code, a full email, a username or a reference.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('family_id', f.id, 'family', private.family_code(f.id), 'since', f.created_at, 'found_by', x.how)), '[]'::jsonb) into r from (
      select family_id, 'email' how from public.parents p join auth.users u on u.id = p.id where lower(u.email) = v
      union select family_id, 'username' from public.teens where username = v
      union select family_id, 'reference' from public.support_cases where lower(ref) = v and family_id is not null
      union select id, 'family code' from public.families where lower(private.family_code(id)) = v
      union select o.family_id, 'order' from public.orders o where lower(o.id::text) = v) x join public.families f on f.id = x.family_id where not f.is_demo;
  perform private.owner_did('searched', jsonb_build_object('found', jsonb_array_length(r)));
  return r;
end $$;
-- States and dates only. No PINs, codes, notes, tasks, nicknames, birth dates or full names.
create or replace function public.owner_family(p_family uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_parent uuid; v_email text;
begin
  perform private.require_staff('look');
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'Write why you are opening this family.'; end if;
  if not exists (select 1 from public.families where id = p_family and not is_demo) then raise exception 'Not found.'; end if;
  select p.id, u.email into v_parent, v_email from public.parents p join auth.users u on u.id = p.id where p.family_id = p_family;
  perform private.owner_did('family_opened', jsonb_build_object('family', private.family_code(p_family), 'reason', left(btrim(p_reason), 200)));
  insert into public.audit_log (family_id, actor, action, details) values (p_family, null, 'support_looked', '{}');
  return jsonb_build_object('family_id', p_family, 'family', private.family_code(p_family),
    'since', (select created_at from public.families where id = p_family), 'own_name', (select own_name from public.families where id = p_family), 'test', private.is_test_family(p_family),
    'email', left(v_email, 1) || '•••@' || split_part(v_email, '@', 2), 'email_confirmed', (select email_confirmed_at is not null from auth.users where id = v_parent),
    'email_problem', exists (select 1 from private.email_problems where email_hash = private.sha(lower(v_email))),
    'authenticators', (select count(*) from auth.mfa_factors where user_id = v_parent and status = 'verified'), 'phones', (select count(*) from auth.sessions where user_id = v_parent),
    'pin_locked', exists (select 1 from public.parent_pins where parent_id = v_parent and disabled_at is not null),
    'missing', to_jsonb(private.account_missing(p_family)), 'documents_due', (select count(*) from private.docs_due(p_family)),
    'identity', (select jsonb_build_object('status', status, 'reason', reason, 'needs', needs, 'at', coalesce(decided_at, submitted_at), 'method', method, 'expires_on', expires_on) from public.identity_checks where family_id = p_family),
    'public_role', (select public_role from public.parent_legal where family_id = p_family),
    'legal_changes', coalesce((select jsonb_agg(jsonb_build_object('part', part, 'fields', to_jsonb(fields), 'at', at) order by id desc) from (select * from private.legal_changes where family_id = p_family order by id desc limit 20) l), '[]'::jsonb),
    'recovery', (select jsonb_build_object('id', id, 'status', status, 'asked_at', asked_at, 'ready_at', ready_at) from private.recoveries where family_id = p_family and status in ('asked', 'approved')),
    'hold_until', (select until from private.money_holds where family_id = p_family and until > now()), 'frozen', private.frozen(p_family),
    'closing', (select status from public.closures where family_id = p_family and status in ('open', 'cooling') limit 1),
    'teens', coalesce((select jsonb_agg(jsonb_build_object('teen', upper(left(md5(t.id::text), 4)), 'age', t.age_band, 'locked', coalesce(t.locked_until > now(), false),
        'orders_open', (select count(*) from public.orders o where o.teen_id = t.id and o.status in ('waiting', 'submitted', 'part_filled')),
        'deposits_open', (select count(*) from public.deposits d where d.teen_id = t.id and d.status in ('requested', 'pending')),
        'withdrawals_open', (select count(*) from public.withdrawals w where w.teen_id = t.id and w.status in ('requested', 'pending')),
        'steady', (select case when p.active then 'on' else coalesce(p.paused_reason, 'off') end from public.plans p where p.teen_id = t.id and p.kind = 'steady'),
        'moving', (select h.status from public.handovers h where h.teen_id = t.id and h.status = 'started')) order by t.created_at) from public.teens t where t.family_id = p_family), '[]'::jsonb),
    'problems', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'item', item, 'since', first_seen)) from private.recon_issues where family_id = p_family and fixed_at is null), '[]'::jsonb),
    'cases', coalesce((select jsonb_agg(jsonb_build_object('ref', ref, 'kind', kind, 'status', status, 'due_on', due_on) order by created_at desc) from public.support_cases where family_id = p_family), '[]'::jsonb),
    'last_seen', (select max(updated_at) from auth.sessions where user_id = v_parent));
end $$;

create or replace function public.owner_identity(p_family uuid, p_status text, p_reason text, p_needs text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_staff('identity');
  if p_status not in ('verified', 'review', 'needs_more_info', 'failed') then raise exception 'Choose a result.'; end if;
  if p_status in ('needs_more_info', 'failed') and char_length(btrim(coalesce(p_reason, ''))) < 10 then raise exception 'Write a reason the parent will understand.'; end if;
  if private.is_test_family(p_family) and p_status = 'verified' then raise exception 'Test families are verified automatically.'; end if;
  perform private.set_identity(p_family, p_status, private.clean_text(p_reason, 300), case when p_status = 'needs_more_info' then coalesce(p_needs, 'details') end, 'owner_manual');
  perform private.audit(p_family, 'identity_reviewed', null, jsonb_build_object('status', p_status, 'by', auth.uid()));
  perform private.owner_did('identity_reviewed', jsonb_build_object('family', private.family_code(p_family), 'status', p_status));
  return public.owner_family(p_family, 'Identity result saved');
end $$;
create or replace function public.owner_recovery(p_id uuid, p_yes boolean, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r private.recoveries;
begin
  perform private.require_owner();
  if char_length(btrim(coalesce(p_note, ''))) < 10 then raise exception 'Write how you checked who asked.'; end if;
  -- The real owner must have had the chance to stop it, so the warning email has to have gone out.
  if p_yes and not exists (select 1 from private.recoveries q join private.email_outbox o on o.user_id = q.parent_id and o.created_at >= q.asked_at and o.subject like 'Someone asked%' and o.result = 'sent' where q.id = p_id) then
    raise exception 'The warning email to this parent hasn''t been sent yet, so they couldn''t have stopped it. Check that emails are going out first.';
  end if;
  update private.recoveries set status = case when p_yes then 'approved' else 'refused' end, decided_at = now(), decided_by = auth.uid(), note = left(btrim(p_note), 500),
         ready_at = case when p_yes then now() + make_interval(hours => greatest(coalesce(private.setting('recovery_wait_hours'), 72), 1)::integer) end where id = p_id and status = 'asked' returning * into r;
  if not found then raise exception 'That was already decided or stopped.'; end if;
  insert into public.audit_log (family_id, actor, action, details) values (r.family_id, null, case when p_yes then 'recovery_approved' else 'recovery_refused' end, '{}');
  perform private.push_enqueue(r.parent_id, r.family_id, 'signin', case when p_yes then 'Your authenticator reset was approved' else 'Your authenticator reset was refused' end,
    case when p_yes then 'You can finish it after ' || to_char(r.ready_at at time zone 'Australia/Sydney', 'FMHH12:MI am on FMDD FMMonth') || '. If you didn''t ask for this, tap to stop it.' else 'We couldn''t check who asked. Contact us from Help.' end, null, '/parent/account/security');
  perform private.owner_did('recovery_decided', jsonb_build_object('family', private.family_code(r.family_id), 'approved', p_yes));
  return public.owner_family(r.family_id, 'Recovery decided');
end $$;

create or replace function public.owner_notice(p_on boolean, p_text text, p_level text default 'info', p_hours integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_owner();
  if p_on and char_length(btrim(coalesce(p_text, ''))) < 10 then raise exception 'Write what people should know.'; end if;
  update public.app_notice set is_on = p_on, text = left(btrim(coalesce(p_text, '')), 240), level = coalesce(p_level, 'info'), ends_at = case when p_on and p_hours > 0 then now() + make_interval(hours => p_hours) end, updated_at = now() where id = 1;
  perform private.owner_did(case when p_on then 'notice_on' else 'notice_off' end, jsonb_build_object('text', left(p_text, 240)));
  return (select to_jsonb(n) from public.app_notice n where id = 1);
end $$;

-- ------------------------------------------------------------------ publishing documents
create table private.legal_drafts (
  kind text primary key check (kind in ('fsg', 'terms', 'privacy', 'advice_warning', 'teen_guide')),
  title text not null, summary text not null, body text not null, changes text not null default '', saved_at timestamptz not null default now(), saved_by uuid
);
alter table private.legal_drafts enable row level security;
create or replace function public.owner_documents()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff('look');
  return jsonb_build_object(
    'live', (select jsonb_agg(jsonb_build_object('id', d.id, 'kind', d.kind, 'version', d.version, 'title', d.title, 'summary', d.summary, 'body', d.body, 'changes', d.changes, 'published_at', d.published_at, 'effective_on', d.effective_on,
        'placeholders', (select count(*) from regexp_matches(d.body, '\[[^\]]{3,}\]', 'g')), 'accepted', (select count(*) from public.document_acceptances a where a.document_id = d.id)) order by d.kind, d.version desc) from public.legal_documents d),
    'drafts', (select coalesce(jsonb_agg(to_jsonb(x) - 'saved_by'), '[]'::jsonb) from private.legal_drafts x));
end $$;
create or replace function public.owner_document_draft(p_kind text, p_title text, p_summary text, p_body text, p_changes text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_owner();
  if char_length(btrim(coalesce(p_body, ''))) < 50 or char_length(btrim(coalesce(p_title, ''))) < 3 then raise exception 'A document needs a title and its text.'; end if;
  insert into private.legal_drafts (kind, title, summary, body, changes, saved_by) values (p_kind, btrim(p_title), btrim(coalesce(p_summary, '')), p_body, btrim(coalesce(p_changes, '')), auth.uid())
  on conflict (kind) do update set title = excluded.title, summary = excluded.summary, body = excluded.body, changes = excluded.changes, saved_at = now(), saved_by = excluded.saved_by;
  perform private.owner_did('document_draft', jsonb_build_object('kind', p_kind));
  return public.owner_documents();
end $$;
create or replace function public.owner_document_publish(p_kind text, p_effective_on date default null, p_fee_change boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare d private.legal_drafts; v_version integer; v_need boolean; v_from date := coalesce(p_effective_on, private.syd_today());
begin
  perform private.require_owner();
  select * into d from private.legal_drafts where kind = p_kind for update;
  if not found then raise exception 'Save a draft first.'; end if;
  if char_length(d.changes) < 10 then raise exception 'Say what changed, in plain words. Parents see this first.'; end if;
  if p_fee_change and v_from < private.syd_today() + 30 then raise exception 'A fee change needs at least 30 days'' notice.'; end if;
  if v_from < private.syd_today() then raise exception 'Choose today or a later day.'; end if;
  select max(version) + 1, bool_or(needs_acceptance) into v_version, v_need from public.legal_documents where kind = p_kind;
  -- The guide is a licensee's document: without a licence, parents can read it and aren't asked to accept it.
  if p_kind = 'fsg' and coalesce(private.setting('licensed'), 0) = 0 then v_need := false; end if;
  insert into public.legal_documents (kind, version, title, summary, body, needs_acceptance, changes, effective_on) values (p_kind, coalesce(v_version, 1), d.title, d.summary, d.body, coalesce(v_need, true), d.changes, v_from);
  delete from private.legal_drafts where kind = p_kind;
  if coalesce(v_need, true) then
    perform private.push_parents(f.id, 'terms', 'We''ve updated our ' || d.title, 'From ' || to_char(v_from, 'FMDD FMMonth YYYY') || '. Tap to see what changed.', null, '/parent/documents')
       from public.families f where not f.is_demo and exists (select 1 from public.document_acceptances a where a.family_id = f.id);
  end if;
  perform private.owner_did('document_published', jsonb_build_object('kind', p_kind, 'version', coalesce(v_version, 1), 'from', v_from));
  return public.owner_documents();
end $$;

-- ------------------------------------------------------------------ business figures: numbers only
create or replace function public.owner_figures()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_min integer := coalesce(private.setting('small_group'), 5)::integer;
begin
  perform private.require_staff('look');
  return (with real as (select f.id, f.created_at from public.families f where not f.is_demo and not private.is_test_family(f.id)),
   weeks as (select (date_trunc('week', private.syd_today()) - make_interval(weeks => n))::date w from generate_series(0, 11) n),
   figures as (select w,
     (select count(*) from public.signup_codes c where (c.created_at at time zone 'Australia/Sydney')::date between w and w + 6) invited,
     (select count(*) from real where (created_at at time zone 'Australia/Sydney')::date between w and w + 6) signed_up,
     (select count(*) from public.identity_checks i join real r on r.id = i.family_id where (i.submitted_at at time zone 'Australia/Sydney')::date between w and w + 6) opened,
     (select count(*) from (select d.family_id, min(d.cleared_at) c from public.deposits d join real r on r.id = d.family_id where d.status = 'cleared' group by 1) x where (x.c at time zone 'Australia/Sydney')::date between w and w + 6) first_money,
     (select count(distinct l.family_id) from public.audit_log l join real r on r.id = l.family_id where l.actor is not null and (l.created_at at time zone 'Australia/Sydney')::date between w and w + 6) active,
     (select count(*) from public.module_progress m join real r on r.id = m.family_id where (m.passed_at at time zone 'Australia/Sydney')::date between w and w + 6) lessons,
     (select count(*) from public.audit_log l join real r on r.id = l.family_id where l.action = 'task_approved' and (l.created_at at time zone 'Australia/Sydney')::date between w and w + 6) tasks from weeks)
   select jsonb_build_object('hidden_below', v_min,
     'weeks', (select jsonb_agg(jsonb_build_object('week', w, 'invited', invited, 'signed_up', case when signed_up = 0 or signed_up >= v_min then signed_up end, 'opened', case when opened = 0 or opened >= v_min then opened end,
        'first_money', case when first_money = 0 or first_money >= v_min then first_money end, 'active', case when active = 0 or active >= v_min then active end, 'lessons', case when active >= v_min or lessons = 0 then lessons end,
        'tasks', case when active >= v_min or tasks = 0 then tasks end) order by w desc) from figures),
     'families', (select case when count(*) = 0 or count(*) >= v_min then count(*) end from real),
     'steady', (select case when count(*) = 0 or count(*) >= v_min then count(*) end from public.plans p join real r on r.id = p.family_id where p.kind = 'steady' and p.active),
     'cash_held', (select case when count(distinct t.family_id) >= v_min then round(sum(w.free_cash + w.steady_cash), -2) end from public.wallets w join public.teens t on t.id = w.teen_id join real r on r.id = t.family_id)));
end $$;

-- ------------------------------------------------------------------ alerts for the owner
create table private.owner_alerts (
  key        text primary key,
  text       text not null,
  first_at   timestamptz not null default now(),
  last_at    timestamptz not null default now(),
  told_at    timestamptz,
  cleared_at timestamptz
);
alter table private.owner_alerts enable row level security;
alter table private.providers add column if not exists keys_expire_on date;

-- Counts and names of jobs only, never a person.
create or replace function private.problems_now()
returns table (key text, text text) language plpgsql stable security definer set search_path = '' as $$
declare v_today date := private.syd_today(); n integer;
begin
  return query select 'job:' || j.job, 'Job "' || j.job || '": ' || j.problem from private.job_problems() j;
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
  if n > 0 then return query select 'help', n || ' message(s) late or urgent'; end if;
  return query select 'keys:' || p.kind, 'Keys for ' || p.kind || ' run out on ' || p.keys_expire_on from private.providers p where p.keys_expire_on <= v_today + 30;
  begin
    return query execute $q$ select 'slow', count(*) || ' slow kind(s) of request' from extensions.pg_stat_statements where mean_exec_time > 1500 and calls > 50 and query like '%pgrst%' having count(*) > 0 $q$;
  exception when others then null; end;
end $$;
create or replace function private.alert_tick()
returns integer language plpgsql security definer set search_path = '' as $$
declare a record; n integer := 0;
begin
  insert into private.owner_alerts (key, text) select p.key, p.text from private.problems_now() p
  on conflict (key) do update set text = excluded.text, last_at = now(), told_at = case when private.owner_alerts.cleared_at is null then private.owner_alerts.told_at end,
     first_at = case when private.owner_alerts.cleared_at is null then private.owner_alerts.first_at else now() end, cleared_at = null;
  update private.owner_alerts set cleared_at = now() where cleared_at is null and key not in (select p.key from private.problems_now() p);
  for a in select * from private.owner_alerts where cleared_at is null and (told_at is null or told_at < now() - interval '1 day') loop
    insert into private.email_outbox (user_id, kind, subject, body, url) select u.id, 'support', 'Something needs a look', a.text, '/owner' from auth.users u where u.raw_app_meta_data ->> 'role' = 'owner';
    update private.owner_alerts set told_at = now() where key = a.key;
    n := n + 1;
  end loop;
  delete from private.owner_alerts where cleared_at < now() - interval '90 days';
  return n;
end $$;
create or replace function public.owner_alerts()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff('look');
  return jsonb_build_object('open', (select coalesce(jsonb_agg(jsonb_build_object('text', text, 'since', first_at) order by first_at), '[]'::jsonb) from private.owner_alerts where cleared_at is null),
    'email_on', private.provider('email') <> 'stub', 'emails_waiting', (select count(*) from private.email_outbox where sent_at is null and created_at > now() - interval '2 days'),
    'notice', (select to_jsonb(n) from public.app_notice n where id = 1),
    'log', (select coalesce(jsonb_agg(jsonb_build_object('action', action, 'detail', detail, 'at', at) order by id desc), '[]'::jsonb) from (select * from private.owner_log order by id desc limit 50) l));
end $$;
revoke all on function private.problems_now(), private.alert_tick(), private.require_staff(text) from public, anon, authenticated;

do $$
declare f text;
begin
  foreach f in array array['owner_cases(text)', 'owner_case_reply(uuid, text, boolean, text)', 'owner_find(text)', 'owner_family(uuid, text)', 'owner_identity(uuid, text, text, text)', 'owner_recovery(uuid, boolean, text)',
    'owner_notice(boolean, text, text, integer)', 'owner_documents()', 'owner_document_draft(text, text, text, text, text)', 'owner_document_publish(text, date, boolean)', 'owner_figures()', 'owner_alerts()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;

-- ------------------------------------------------------------------ keeping data only as long as needed
create or replace function private.housekeeping()
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.app_errors where created_at < now() - make_interval(days => greatest(coalesce(private.setting('error_days'), 90), 30)::integer);
  delete from private.error_senders where minute < now() - interval '1 hour';
  delete from private.login_tries where at < now() - interval '1 day';
  delete from private.job_failures where last_at < now() - interval '30 days';
  delete from private.email_outbox where created_at < now() - interval '90 days';
  delete from public.push_outbox where created_at < now() - interval '90 days';
  delete from public.notifications where created_at < now() - interval '1 year';
  delete from private.known_devices where last_at < now() - interval '1 year';
  delete from private.email_problems where at < now() - interval '1 year';
  delete from private.money_holds where until < now() - interval '30 days';
  -- Counted from the day it was closed, or from our last answer if nobody closed it. One still waiting for us stays.
  delete from public.support_cases c where c.status <> 'open'
     and coalesce(c.closed_at, (select max(m.at) from public.support_messages m where m.case_id = c.id and m.from_us), c.created_at)
         < now() - case when c.kind = 'complaint' then make_interval(years => greatest(coalesce(private.setting('keep_cases_years'), 7), 1)::integer) else interval '1 year' end;
  -- A provider's late answer about something that has since been deleted.
  delete from private.provider_events e where e.subject_id is not null and e.received_at < now() - interval '90 days'
     and not exists (select 1 from public.orders where id = e.subject_id) and not exists (select 1 from public.deposits where id = e.subject_id) and not exists (select 1 from public.withdrawals where id = e.subject_id)
     and not exists (select 1 from public.payto_agreements where id = e.subject_id) and not exists (select 1 from public.parents where id = e.subject_id);
end $$;

-- Identity checks that need doing again (off while identity_months is 0).
create or replace function private.identity_tick()
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  update public.identity_checks set status = 'expired', needs = 'details', reason = 'It''s time to check your details again.', updated_at = now() where status = 'verified' and expires_on < private.syd_today();
  get diagnostics n = row_count; return n;
end $$;
revoke all on function private.identity_tick() from public, anon, authenticated;

create or replace procedure private.nightly_money()
language plpgsql as $$
begin
  call private.run_step('statements', 'select private.statement_tick()'); commit;
  call private.run_step('reconcile', 'select private.reconcile()'); commit;
  call private.run_step('distribution_stub', 'select private.stub_distributions()'); commit;
  call private.run_step('birthdays', 'select private.birthday_tick()'); commit;
  call private.run_step('identity', 'select private.identity_tick()'); commit;
end $$;
create or replace procedure private.minute_tick()
language plpgsql as $$
begin
  call private.run_step('fees', 'select private.follow_fees()'); commit;
  call private.run_step('prices', 'select private.ensure_prices()'); commit;
  call private.run_step('settlements', 'select private.settle_tick()', true); commit;
  call private.run_step('steady', 'select private.steady_tick()', true); commit;
  call private.run_step('distributions', 'select private.distribution_tick()'); commit;
  call private.run_step('orders', 'select private.fill_waiting_orders()', true); commit;
  call private.run_step('payments', 'select private.payments_tick()'); commit;
  call private.run_step('closing', 'select private.closing_tick()'); commit;
  call private.run_step('own_name', 'select private.handover_tick()'); commit;
  call private.run_step('signins', 'select private.signin_tick()'); commit;
  call private.run_step('alerts', 'select private.alert_tick()'); commit;
  call private.run_step('push', 'select 1 from (select private.push_kick()) x'); commit;
end $$;

insert into private.action_words (action, words) values
  ('phones_logged_out', 'Phones logged out'), ('new_device', 'New phone or browser logged in'), ('backup_codes_made', 'New backup codes made'), ('recovery_asked', 'Asked to replace the authenticator'),
  ('recovery_stopped', 'Authenticator reset stopped'), ('recovery_approved', 'Authenticator reset approved'), ('recovery_refused', 'Authenticator reset refused'), ('authenticator_replaced', 'Authenticator replaced'),
  ('authenticator_added', 'Second authenticator added'), ('authenticator_removed', 'Authenticator removed'), ('password_changed', 'Password changed'), ('email_changed', 'Email changed'),
  ('identity_reviewed', 'Identity check reviewed'), ('own_name_started', 'Moving the account into their own name'),
  ('own_name_done', 'Account moved into their own name'), ('sharing_on', 'Sharing with parent turned on'), ('sharing_off', 'Sharing with parent turned off'), ('help_asked', 'Message sent to us'), ('support_looked', 'Our support team looked at your account')
on conflict (action) do nothing;

-- The demo can never reach a real provider, even once one is connected.
create or replace function private.provider_call(p_kind text, p_action text, p_key text, p_subject uuid, p_request jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid; v_family uuid; v_provider text := private.provider(p_kind);
begin
  if v_provider <> 'stub' then
    select coalesce((select family_id from public.deposits where id = p_subject), (select family_id from public.withdrawals where id = p_subject), (select family_id from public.orders where id = p_subject),
                    (select family_id from public.payto_agreements where id = p_subject), (select family_id from public.parents where id = p_subject)) into v_family;
    if v_family is not null and exists (select 1 from public.families where id = v_family and is_demo) then v_provider := 'stub'; end if;
  end if;
  insert into private.provider_calls (kind, provider, action, key, subject_id, request)
  values (p_kind, v_provider, p_action, p_key, p_subject, coalesce(p_request, '{}'::jsonb))
  on conflict (kind, key) do nothing returning id into v;
  if v is null then select id into v from private.provider_calls where kind = p_kind and key = p_key; end if;
  return v;
end $$;

create or replace function private.provider_event(p_kind text, p_event_id text, p_type text, p_subject uuid, p_payload jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare v_id bigint; v_result text := 'applied'; v_reason text := nullif(p_payload ->> 'reason', '');
begin
  insert into private.provider_events (kind, event_id, type, subject_id, payload) values (p_kind, p_event_id, p_type, p_subject, coalesce(p_payload, '{}'::jsonb))
  on conflict (kind, event_id) do nothing returning id into v_id;
  if v_id is null then return 'repeat'; end if;
  if p_kind in ('identity', 'email') then
    v_result := private.other_event(p_kind, p_type, p_subject, p_payload);
    update private.provider_events set applied_at = now(), result = v_result where id = v_id;
    update private.provider_calls set status = 'done', updated_at = now() where subject_id = p_subject and kind = p_kind and status not in ('done', 'failed');
    return v_result;
  end if;
  -- Each provider may only speak about its own work: a price feed can't clear a payment.
  if not (case p_kind when 'broker' then p_type like 'order.%' when 'payments' then p_type ~ '^(agreement|payment|payout)\.' when 'prices' then p_type = 'price' else false end) then v_result := 'unknown type';
  elsif p_kind = 'broker' and not exists (select 1 from public.orders where id = p_subject) then v_result := 'unknown order';
  elsif p_type = 'order.accepted' then
    update public.orders set status = 'submitted', submitted_at = public.app_now(), broker_ref = coalesce(p_payload ->> 'ref', broker_ref) where id = p_subject and status = 'waiting';
  elsif p_type in ('order.part_filled', 'order.filled') then
    if (select status from public.orders where id = p_subject) not in ('waiting', 'submitted', 'part_filled') then v_result := 'too late';
    else perform private.apply_fill(p_subject, p_payload -> 'lines', p_type = 'order.filled', p_payload ->> 'ref'); end if;
  elsif p_type = 'order.rejected' then perform private.end_order(p_subject, 'rejected', coalesce(v_reason, 'The broker couldn''t place this order.'));
  elsif p_type = 'order.expired' then perform private.end_order(p_subject, 'expired', coalesce(v_reason, 'The order ran out of time.'));
  elsif p_type = 'order.cancelled' then perform private.end_order(p_subject, 'cancelled', null);
  elsif p_type like 'agreement.%' then v_result := private.agreement_answer(p_subject, p_type, p_payload ->> 'ref');
  elsif p_type = 'payment.pending' then update public.deposits set status = 'pending', pending_at = now() where id = p_subject and status = 'requested';
  elsif p_type = 'payment.cleared' then
    if exists (select 1 from public.deposits d where d.id = p_subject and private.family_verified(d.family_id) and private.teen_account_open(d.teen_id))
      then v_result := private.clear_deposit(p_subject); else
      update public.deposits set status = 'pending', pending_at = coalesce(pending_at, now()), bank_cleared_at = coalesce(bank_cleared_at, now()) where id = p_subject and status in ('requested', 'pending');
      v_result := 'held'; end if;
  elsif p_type = 'payment.failed' then perform private.fail_deposit(p_subject, coalesce(v_reason, 'The bank declined this payment. No money moved.'));
  elsif p_type = 'payout.paid' then perform private.finish_withdrawal(p_subject, true, null);
  elsif p_type = 'payout.failed' then perform private.finish_withdrawal(p_subject, false, coalesce(v_reason, 'The bank returned this payment. The money is back in the cash account.'));
  elsif p_type = 'price' then
    v_result := private.accept_price(p_payload ->> 'code', (p_payload ->> 'date')::date, (p_payload ->> 'price')::numeric);
    if v_result = 'saved' then perform private.refresh_quotes(); end if;
  else v_result := 'unknown type'; end if;
  -- An answer that came too late to use means our records and theirs may differ, so a person looks.
  if v_result = 'too late' or (p_type = 'payment.cleared' and v_result = 'failed') then
    insert into private.flags (family_id, kind, detail)
    select x.family_id, 'late_answer', jsonb_build_object('event', p_type, 'item', p_subject)
      from (select family_id from public.orders where id = p_subject union all select family_id from public.deposits where id = p_subject) x;
  end if;
  update private.provider_events set applied_at = now(), result = v_result where id = v_id;
  update private.provider_calls set status = case when p_type like '%.failed' or p_type in ('order.rejected', 'agreement.declined') then 'failed'
           when p_type in ('order.filled', 'payment.cleared', 'payout.paid', 'agreement.approved') then 'done' else 'accepted' end, updated_at = now()
   where subject_id = p_subject and status not in ('done', 'failed');
  return v_result;
end $$;
