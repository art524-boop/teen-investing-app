-- Stage 16 (1 of the build). A message that may be about someone's safety: kept apart, never deleted by
-- accident, read only by the safety contact, with its own locked record of what was done.
-- Also the end dates for the staff log and for the email a visitor leaves with a complaint. Only adds.

-- Which messages are about safety. Apart from support_cases, so nobody can tell from their own row.
create table private.safety_cases (
  case_id   uuid primary key references public.support_cases(id) on delete restrict,
  how       text not null check (how in ('chosen', 'words', 'staff')),
  marked_by uuid,
  marked_at timestamptz not null default now()
);
alter table private.safety_cases enable row level security;
-- The locked record: lines are added, never changed. They go only with their message, and a marked message can't go.
create table private.safety_notes (
  id      bigint generated always as identity primary key,
  ref     text not null,
  body    text not null check (char_length(btrim(body)) between 1 and 4000),
  by_user uuid,
  at      timestamptz not null default now()
);
create index safety_notes_ref on private.safety_notes (ref, id);
alter table private.safety_notes enable row level security;
create or replace function private.safety_note_stays()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.support_cases where ref = old.ref) then return old; end if;
  raise exception 'This record can only be added to.' using errcode = '42501';
end $$;
create trigger safety_notes_frozen before update or delete on private.safety_notes for each row execute function private.safety_note_stays();
-- A message that turned out not to be about safety is deleted like any other, and what was written about it goes too.
create or replace function private.safety_notes_go()
returns trigger language plpgsql security definer set search_path = '' as $$ begin delete from private.safety_notes where ref = old.ref; return null; end $$;
create trigger safety_notes_go after delete on public.support_cases for each row execute function private.safety_notes_go();
revoke all on function private.safety_note_stays(), private.safety_notes_go() from public, anon, authenticated;
revoke all on private.safety_cases, private.safety_notes from public, anon, authenticated;

create or replace function private.is_safety(p_case uuid)
returns boolean language sql stable security definer set search_path = '' as $$ select exists (select 1 from private.safety_cases where case_id = p_case) $$;

-- One that is kept is looked at once a year: is it still needed? Anything a person does with it counts as a look.
create or replace function private.safety_check_due(p_case uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.safety_cases s join public.support_cases c on c.id = s.case_id where s.case_id = p_case and c.status <> 'open'
    and greatest(s.marked_at, (select max(m.at) from public.support_messages m where m.case_id = c.id), (select max(n.at) from private.safety_notes n where n.ref = c.ref and n.by_user is not null)) < now() - interval '1 year')
$$;

-- Words that suggest someone may be hurt, or may hurt themselves. Wide on purpose: reading a message
-- that turns out fine costs a minute, missing one could cost far more. The app shows helplines for the
-- same words (src/lib/care.ts); tests keep the two lists the same.
create or replace function private.sounds_unsafe(p_text text)
returns boolean language sql immutable set search_path = '' as $$
  select regexp_replace(lower(coalesce(p_text, '')), '[''’]', '', 'g') ~
    '\m(suicid|self[ -]?harm|abus(e|ed|es|ing|ive)\M|molest|groom(ed|ing)\M|raped?\M|rapist|nudes?\M|naked|unsafe\M|not safe\M|in danger\M|kill(ing)? (my ?self|me)\M|(hurt|cut|harm)(ting|ing)? my ?self\M|end (my life|it all)\M|(want|wanna|going) (to )?die\M|dont want to (live|be here|be alive|wake up)\M|(dont|doesnt|didnt) feel safe\M|(hit|hits|hitting|hurt|hurts|hurting|beat|beats|beating|punch|punches|punched|slap|slaps|slapped|chok|chokes|choked|kick|kicks|kicked|threaten|threatens|threatened|touch|touches|touched|touching) me\M|scared (of my|to go home|at home)|run(ning)? away\M)'
$$;

create or replace function private.mark_safety(p_case uuid, p_how text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into private.safety_cases (case_id, how, marked_by) values (p_case, p_how, case when p_how = 'staff' then auth.uid() end) on conflict do nothing;
  if found then update public.support_cases set urgent = true where id = p_case; end if;
end $$;
revoke all on function private.is_safety(uuid), private.safety_check_due(uuid), private.sounds_unsafe(text), private.mark_safety(uuid, text) from public, anon, authenticated;

-- The safety contact is the owner until someone else holds the 'safety' staff role.
create or replace function private.may_see_safety()
returns boolean language sql stable set search_path = '' as $$
  select private.is_owner() or (coalesce(auth.jwt() ->> 'aal', '') = 'aal2' and coalesce(auth.jwt() -> 'app_metadata' ->> 'staff', '') = 'safety')
$$;
create or replace function private.require_staff(p_for text)
returns void language plpgsql stable set search_path = '' as $$
declare v_staff text := coalesce(auth.jwt() -> 'app_metadata' ->> 'staff', '');
begin
  if private.is_owner() then return; end if;
  if coalesce(auth.jwt() ->> 'aal', '') = 'aal2' and (
       (p_for = 'look' and v_staff in ('support', 'compliance', 'viewer', 'safety')) or (p_for = 'cases' and v_staff in ('support', 'compliance', 'safety')) or (p_for = 'identity' and v_staff = 'compliance')
       or (p_for = 'safety' and v_staff = 'safety')) then return; end if;
  raise exception 'Owner only' using errcode = '42501';
end $$;

-- ------------------------------------------------------------------ writing to us
create or replace function public.ask_for_help(p_kind text, p_category text, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_who text := case when private.is_parent() then 'parent' when private.is_teen() then 'teen' end; v_ref text; v_care boolean;
begin
  if v_who is null then raise exception 'Please log in again.' using errcode = '42501'; end if;
  if exists (select 1 from public.families where id = private.jwt_family_id() and is_demo) then raise exception 'The demo can''t send messages. In your own account, this reaches us.'; end if;
  if p_kind is null or p_kind not in ('help', 'complaint', 'privacy') or (p_category = 'unsafe' and v_who <> 'teen')
     or p_category not in ('money', 'orders', 'tasks', 'login', 'account', 'not_me', 'lost_phone', 'other', 'complaint', 'see', 'correct', 'delete', 'question', 'unsafe') then raise exception 'Choose what this is about.'; end if;
  v_care := v_who = 'teen' and (p_category = 'unsafe' or private.sounds_unsafe(p_body));
  -- Never turned away for writing a lot when it may be about their safety.
  if not v_care and (select count(*) from public.support_cases where user_id = auth.uid() and created_at > now() - interval '1 day') >= 10 then raise exception 'You''ve sent a lot today. Reply inside an open message, or try again tomorrow.'; end if;
  v_ref := private.open_case(p_kind, p_category, p_body, auth.uid(), private.jwt_family_id(), v_who, null);
  if v_care then perform private.mark_safety((select id from public.support_cases where ref = v_ref), case when p_category = 'unsafe' then 'chosen' else 'words' end); end if;
  -- A parent can read the family's history, and a teen's message to us is their own.
  if v_who = 'parent' then perform private.audit(private.jwt_family_id(), 'help_asked', null, jsonb_build_object('ref', v_ref, 'kind', p_kind)); end if;
  return public.my_cases();
end $$;

create or replace function public.case_reply(p_ref text, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.support_cases; v_care boolean;
begin
  if not (private.is_parent() or private.is_teen()) then raise exception 'Please log in again.' using errcode = '42501'; end if;
  select * into c from public.support_cases where ref = p_ref and user_id = auth.uid() for update;
  if not found then raise exception 'We can''t find that message.'; end if;
  v_care := c.who = 'teen' and (private.is_safety(c.id) or private.sounds_unsafe(p_body));
  if not v_care and (select count(*) from public.support_messages where case_id = c.id and not from_us and at > now() - interval '1 day') >= 20 then raise exception 'That is a lot of messages today. Please try again tomorrow.'; end if;
  if char_length(btrim(coalesce(p_body, ''))) = 0 then raise exception 'Write your reply first.'; end if;
  insert into public.support_messages (case_id, body) values (c.id, left(btrim(p_body), 4000));
  update public.support_cases set status = 'open', closed_at = null where id = c.id;
  if v_care then perform private.mark_safety(c.id, 'words'); end if;
  return public.my_cases();
end $$;

-- ------------------------------------------------------------------ the owner's console
create or replace function public.owner_cases(p_status text default 'waiting')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff('cases');
  return jsonb_build_object(
    'counts', (select jsonb_build_object('waiting', count(*) filter (where status = 'open' and not safe), 'late', count(*) filter (where status <> 'closed' and due_on < private.syd_today() and not safe),
                 'complaints', count(*) filter (where kind = 'complaint' and status <> 'closed'), 'to_acknowledge', count(*) filter (where kind = 'complaint' and acked_at is null and status <> 'closed'),
                 'safety', case when private.may_see_safety() then count(*) filter (where safe and status <> 'closed') end)
                 from (select c.*, private.is_safety(c.id) safe from public.support_cases c) z),
    'cases', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'ref', c.ref, 'kind', c.kind, 'category', c.category, 'who', c.who, 'family', private.family_code(c.family_id), 'family_id', c.family_id, 'urgent', c.urgent,
         'status', c.status, 'created_at', c.created_at, 'ack_due', c.ack_due, 'acked_at', c.acked_at, 'due_on', c.due_on, 'closed_at', c.closed_at, 'outcome', c.outcome, 'by_email', c.email is not null,
         -- With no email service, the owner answers from their own mailbox, so they need the address.
         'write_to', case when private.provider('email') = 'stub' then c.email end,
         'messages', (select jsonb_agg(jsonb_build_object('us', m.from_us, 'body', m.body, 'at', m.at) order by m.id) from public.support_messages m where m.case_id = c.id)) order by c.status = 'closed', c.urgent desc, c.due_on)
       from (select * from public.support_cases c where not private.is_safety(c.id) and case p_status when 'waiting' then c.status = 'open' when 'complaints' then c.kind = 'complaint' when 'closed' then c.status = 'closed' else true end
             order by c.created_at desc limit 200) c), '[]'::jsonb));
end $$;

-- The safety list and its locked record. Every look is written down.
create or replace function public.owner_safety()
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_staff('safety');
  perform private.owner_did('safety_list_opened', '{}');
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'ref', c.ref, 'kind', c.kind, 'category', c.category, 'who', c.who, 'family', private.family_code(c.family_id), 'family_id', c.family_id, 'urgent', true,
      'status', c.status, 'created_at', c.created_at, 'ack_due', c.ack_due, 'acked_at', c.acked_at, 'due_on', c.due_on, 'closed_at', c.closed_at, 'outcome', c.outcome, 'by_email', c.email is not null,
      'how', s.how, 'check_due', private.safety_check_due(c.id), 'age', (select t.age_band from public.teens t where t.id = c.user_id),
      'state', (select l.state from public.parent_legal l where l.family_id = c.family_id limit 1),
      'messages', (select jsonb_agg(jsonb_build_object('us', m.from_us, 'body', m.body, 'at', m.at) order by m.id) from public.support_messages m where m.case_id = c.id),
      'notes', coalesce((select jsonb_agg(jsonb_build_object('body', n.body, 'at', n.at) order by n.id) from private.safety_notes n where n.ref = c.ref), '[]'::jsonb)) order by c.status = 'closed', s.marked_at desc)
    from private.safety_cases s join public.support_cases c on c.id = s.case_id), '[]'::jsonb);
end $$;
create or replace function public.owner_safety_note(p_id uuid, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_ref text;
begin
  perform private.require_staff('safety');
  select c.ref into v_ref from public.support_cases c where c.id = p_id and private.is_safety(c.id);
  if v_ref is null then raise exception 'Not found.'; end if;
  if char_length(btrim(coalesce(p_body, ''))) < 5 then raise exception 'Write what happened or what you did.'; end if;
  insert into private.safety_notes (ref, body, by_user) values (v_ref, left(btrim(p_body), 4000), auth.uid());
  perform private.owner_did('safety_note_added', jsonb_build_object('ref', v_ref));
  return public.owner_safety();
end $$;
-- Anyone who answers messages can mark one. Only the safety contact can take the mark off, and says why.
create or replace function public.owner_safety_mark(p_id uuid, p_on boolean, p_why text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_ref text := (select ref from public.support_cases where id = p_id);
begin
  perform private.require_staff(case when p_on then 'cases' else 'safety' end);
  if v_ref is null then raise exception 'Not found.'; end if;
  if p_on then perform private.mark_safety(p_id, 'staff');
  else
    if char_length(btrim(coalesce(p_why, ''))) < 10 then raise exception 'Write why this isn''t about someone''s safety.'; end if;
    insert into private.safety_notes (ref, body, by_user) values (v_ref, left('Moved back to the normal list: ' || btrim(p_why), 4000), auth.uid());
    delete from private.safety_cases where case_id = p_id;
  end if;
  perform private.owner_did(case when p_on then 'safety_marked' else 'safety_unmarked' end, jsonb_build_object('ref', v_ref));
end $$;

create or replace function public.owner_case_reply(p_id uuid, p_body text, p_close boolean default false, p_outcome text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.support_cases; v_body text := btrim(coalesce(p_body, ''));
begin
  perform private.require_staff('cases');
  select * into c from public.support_cases where id = p_id for update;
  if not found then raise exception 'Not found.'; end if;
  if private.is_safety(c.id) then perform private.require_staff('safety'); end if;
  if v_body = '' and not p_close then raise exception 'Write a reply first.'; end if;
  if p_close and c.kind = 'complaint' and char_length(btrim(coalesce(p_outcome, ''))) < 5 then raise exception 'Write how the complaint ended. It goes in the register.'; end if;
  if p_close and private.is_safety(c.id) and not exists (select 1 from private.safety_notes where ref = c.ref) then raise exception 'Write in the locked record what you did before you close this.'; end if;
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

-- One family's page lists its messages by reference. A safety one shows only to the safety contact.
do $$
declare v text := pg_get_functiondef('public.owner_family(uuid, text)'::regprocedure); w text;
begin
  w := replace(v, 'from public.support_cases where family_id = p_family)', 'from public.support_cases z where z.family_id = p_family and (private.may_see_safety() or not private.is_safety(z.id)))');
  if w = v then raise exception 'owner_family has changed: update this migration'; end if;
  execute w;
end $$;

do $$
declare f text;
begin
  foreach f in array array['owner_safety()', 'owner_safety_note(uuid, text)', 'owner_safety_mark(uuid, boolean, text)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;
revoke all on function private.may_see_safety() from public, anon;

-- The owner is told at the next check, ahead of everything else.
do $$
declare v text := pg_get_functiondef('private.problems_now()'::regprocedure); w text;
begin
  w := replace(v, 'select count(*) into n from private.recon_issues where fixed_at is null;',
    'select count(*) into n from private.safety_cases s join public.support_cases c on c.id = s.case_id where c.status = ''open'';
  if n > 0 then return query select ''safety'', n || case when n = 1 then '' message'' else '' messages'' end || '' may be about a teen''''s safety. Open Messages now''; end if;
  select count(*) into n from private.safety_cases s where private.safety_check_due(s.case_id);
  if n > 0 then return query select ''safety_year'', n || case when n = 1 then '' safety message hasn''''t'' else '' safety messages haven''''t'' end || '' been looked at for a year. Open Messages, then Safety, and check if we still need to keep '' || case when n = 1 then ''it'' else ''them'' end; end if;
  select count(*) into n from private.recon_issues where fixed_at is null;');
  if w = v then raise exception 'problems_now has changed: update this migration'; end if;
  execute w;
end $$;

-- ------------------------------------------------------------------ deleting data
-- A safety message outlives the family's own deletion, with what the police or child protection would ask for.
create or replace function private.forget_records()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_users uuid[]; v_items uuid[]; v_demo boolean;
begin
  if tg_table_name = 'families' then
    v_demo := old.is_demo;
    select array_agg(id) into v_users from (select id from public.parents where family_id = old.id union select id from public.teens where family_id = old.id) u;
    select array_agg(id) into v_items from (select id from public.deposits where family_id = old.id union all select id from public.withdrawals where family_id = old.id
      union all select id from public.orders where family_id = old.id union all select id from public.payto_agreements where family_id = old.id) x;
  else
    v_users := array[old.id];
    select is_demo into v_demo from public.families where id = old.family_id;
    select array_agg(id) into v_items from (select id from public.deposits where teen_id = old.id union all select id from public.withdrawals where teen_id = old.id
      union all select id from public.orders where teen_id = old.id union all select id from public.payto_agreements where teen_id = old.id) x;
  end if;
  insert into private.safety_notes (ref, body)
    select c.ref, left('Kept when this data was deleted. Teen: ' || coalesce(t.nickname, 'unknown') || ', age ' || coalesce(t.age_band::text, '?') || coalesce(', legal name ' || tl.legal_first_name || ' ' || tl.legal_last_name, '')
             || '. Parent: ' || coalesce(u.email, 'no email') || coalesce(', ' || pl.legal_first_name || ' ' || pl.legal_last_name, '') || coalesce(', ' || pl.address_line1 || ', ' || pl.suburb || ' ' || pl.state || ' ' || pl.postcode, '') || '.', 4000)
      from public.support_cases c left join public.teens t on t.id = c.user_id left join public.teen_legal tl on tl.teen_id = c.user_id
      left join public.parents p on p.family_id = c.family_id left join auth.users u on u.id = p.id left join public.parent_legal pl on pl.parent_id = p.id
     where private.is_safety(c.id) and (c.user_id = any (v_users) or (tg_table_name = 'families' and c.family_id = old.id))
       and not exists (select 1 from private.safety_notes n where n.ref = c.ref and n.body like 'Kept when this data was deleted%');
  if tg_table_name = 'families' then delete from public.support_cases c where c.family_id = old.id and c.kind <> 'complaint' and not private.is_safety(c.id); end if;
  delete from public.support_cases c where c.user_id = any (v_users) and c.kind <> 'complaint' and not private.is_safety(c.id);
  delete from private.provider_calls where subject_id = any (v_items || v_users);
  delete from private.provider_events where subject_id = any (v_items || v_users);
  -- The sign-in service's own log. A demo copy is skipped: it holds nobody, and there are many of them.
  if v_users is not null and not coalesce(v_demo, false) and has_table_privilege('auth.audit_log_entries', 'delete') then
    delete from auth.audit_log_entries l where l.payload ->> 'actor_id' = any (v_users::text[]) or l.payload -> 'traits' ->> 'user_id' = any (v_users::text[]);
  end if;
  return old;
end $$;

insert into public.app_settings (key, value, note) values
  ('keep_staff_log_years', 7, 'Years the log of what the owner and staff did is kept. NEEDS LEGAL REVIEW')
on conflict (key) do nothing;

do $$
declare v text := pg_get_functiondef('private.housekeeping()'::regprocedure); w text;
begin
  w := replace(v, 'delete from public.support_cases c where c.status <> ''open''',
    'delete from private.owner_log where at < now() - make_interval(years => greatest(coalesce(private.setting(''keep_staff_log_years''), 7), 2)::integer);
  -- A visitor''s email isn''t needed once their complaint has been quiet for a year. The complaint itself stays.
  update public.support_cases c set email = null where c.email is not null and c.kind = ''complaint'' and c.status <> ''open''
     and coalesce((select max(m.at) from public.support_messages m where m.case_id = c.id), c.created_at) < now() - interval ''1 year'';
  delete from public.support_cases c where not private.is_safety(c.id) and c.status <> ''open''');
  if w = v then raise exception 'housekeeping has changed: update this migration'; end if;
  execute w;
end $$;
