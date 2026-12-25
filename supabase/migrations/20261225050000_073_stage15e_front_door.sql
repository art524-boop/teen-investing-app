-- Stage 15, part E. Asking for an invitation (built, switched off) and what the account is for.
-- Adds only. Version 0.10.0 keeps working with it.

-- ------------------------------------------------------------------ asking for an invitation (W1)
-- Off until the owner turns it on (app_settings.invitations_open = 1) and an email sender is connected.
insert into public.app_settings (key, value, note) values ('invitations_open', 0, '1 lets parents ask for an invitation on the public page') on conflict do nothing;

create table private.invitation_requests (
  id           uuid primary key default gen_random_uuid(),
  email        text not null unique check (char_length(email) between 5 and 254 and email = lower(email)),
  key          uuid not null unique default gen_random_uuid(), -- in the emailed links: confirm, or remove
  network      text not null, -- a hash, only for the daily limit; cleared after a day
  asked_at     timestamptz not null default now(),
  mailed_at    timestamptz not null default now(), -- the last email to confirm; one a day at most
  confirmed_at timestamptz,
  answered_at  timestamptz
);
alter table private.invitation_requests enable row level security;
revoke all on private.invitation_requests from public, anon, authenticated;
comment on table private.invitation_requests is 'A parent''s email and nothing else. Not confirmed in 7 days: deleted. Otherwise deleted after a year, or at once with the link.';

create or replace function public.invitations_open()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(private.setting('invitations_open'), 0) = 1 and private.provider('email') <> 'stub' $$;
revoke all on function public.invitations_open() from public;
grant execute on function public.invitations_open() to anon, authenticated;

-- The answer is always the same, so nobody can find out whether an email is on the list.
create or replace function public.ask_invitation(p_email text, p_adult boolean, p_consent boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  h jsonb := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}');
  v_ip text := coalesce(h ->> 'cf-connecting-ip', h ->> 'x-real-ip', h ->> 'user-agent', '');
  v_net text; v_key uuid;
begin
  if not public.invitations_open() then raise exception 'We aren''t taking requests yet.' using hint = 'closed'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' or char_length(v_email) > 254 then raise exception 'Check the email address.'; end if;
  if p_adult is not true then raise exception 'This is for parents and guardians, 18 or over.'; end if;
  if p_consent is not true then raise exception 'Tick the box so we can email you.'; end if;
  -- One home connection can hold a huge number of version 6 addresses, so they count as one.
  begin if family(v_ip::inet) = 6 then v_ip := network(set_masklen(v_ip::inet, 64))::text; end if; exception when others then null; end;
  v_net := private.sha('ask:' || v_ip);
  perform pg_advisory_xact_lock(hashtext('ask_invitation'));
  if (select count(*) from private.invitation_requests where network = v_net and mailed_at > now() - interval '1 day') < 5
     and (select count(*) from private.invitation_requests where mailed_at > now() - interval '1 day') < 500 then
    insert into private.invitation_requests as q (email, network) values (v_email, v_net)
      on conflict (email) do update set mailed_at = now(), network = excluded.network
        where q.confirmed_at is null and q.mailed_at < now() - interval '1 day'
      returning key into v_key;
    if v_key is not null then
      insert into private.email_outbox (kind, subject, body, url, to_email)
      values ('invitation', 'Please confirm your email', 'You asked for an invitation. Tap the button to confirm it was you. If it wasn''t, do nothing and we delete your email in 7 days.', '/invitation?do=confirm&k=' || v_key, v_email);
    end if;
  end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.ask_invitation(text, boolean, boolean) from public;
grant execute on function public.ask_invitation(text, boolean, boolean) to anon, authenticated;

create or replace function public.invitation_link(p_key uuid, p_do text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_do = 'remove' then
    delete from private.email_outbox where kind = 'invitation' and to_email = (select email from private.invitation_requests where key = p_key);
    delete from private.invitation_requests where key = p_key;
  elsif p_do = 'confirm' then
    update private.invitation_requests set confirmed_at = coalesce(confirmed_at, now()) where key = p_key;
  else raise exception 'That link is not complete.'; end if;
  return found;
end $$;
revoke all on function public.invitation_link(uuid, text) from public;
grant execute on function public.invitation_link(uuid, text) to anon, authenticated;

create or replace function public.owner_invitations()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_owner();
  return jsonb_build_object('open', public.invitations_open(),
    'waiting', (select count(*) from private.invitation_requests where confirmed_at is not null and answered_at is null),
    'full_today', (select count(*) from private.invitation_requests where mailed_at > now() - interval '1 day') >= 500,
    'unconfirmed', (select count(*) from private.invitation_requests where confirmed_at is null),
    'list', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'email', email, 'confirmed_at', confirmed_at, 'answered_at', answered_at) order by confirmed_at), '[]'::jsonb)
               from (select * from private.invitation_requests where confirmed_at is not null order by answered_at nulls first, confirmed_at limit 200) x));
end $$;

create or replace function public.owner_invitation_answered(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_owner();
  update private.invitation_requests set answered_at = now() where id = p_id and confirmed_at is not null and answered_at is null;
  if found then perform private.owner_did('invitation_answered', jsonb_build_object('request', p_id)); return true; end if;
  return false;
end $$;
revoke all on function public.owner_invitations(), public.owner_invitation_answered(uuid) from public, anon;
grant execute on function public.owner_invitations(), public.owner_invitation_answered(uuid) to authenticated;

create or replace function private.invitations_tidy()
returns void language sql security definer set search_path = '' as $$
  delete from private.invitation_requests where (confirmed_at is null and mailed_at < now() - interval '7 days') or asked_at < now() - interval '1 year';
  delete from private.email_outbox o where kind = 'invitation' and (created_at < now() - interval '7 days'
    or not exists (select 1 from private.invitation_requests q where q.email = o.to_email));
  update private.invitation_requests set network = '' where network <> '' and mailed_at < now() - interval '1 day';
$$;
revoke all on function private.invitations_tidy() from public, anon, authenticated;
do $do$
declare src text := pg_get_functiondef('private.housekeeping()'::regprocedure); a text := '  delete from private.money_holds';
begin
  if position(a in src) = 0 then raise exception 'housekeeping anchor not found'; end if;
  execute replace(src, a, '  perform private.invitations_tidy();' || chr(10) || a);
end $do$;

-- ------------------------------------------------------------------ what the account is for (L8)
-- Asked when an account opens. The licensee's own programme decides what else is needed.
alter table public.parent_legal
  add column account_purpose text check (account_purpose in ('savings', 'education', 'first_home', 'learning', 'other')),
  add column money_from text check (money_from in ('salary', 'savings', 'business', 'gift', 'other'));
comment on column public.parent_legal.account_purpose is 'What the parent said the account is for. Not kept after the account closes.';

create or replace function public.save_account_purpose(p_purpose text, p_from text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.require_parent();
begin
  if p_purpose is null or p_purpose not in ('savings', 'education', 'first_home', 'learning', 'other') then raise exception 'Choose what the account is for.'; end if;
  if p_from is null or p_from not in ('salary', 'savings', 'business', 'gift', 'other') then raise exception 'Choose where the money comes from.'; end if;
  update public.parent_legal set account_purpose = p_purpose, money_from = p_from where parent_id = auth.uid() and family_id = v_family;
  if not found then raise exception 'Fill in your details first.'; end if;
end $$;
revoke all on function public.save_account_purpose(text, text) from public, anon;
grant execute on function public.save_account_purpose(text, text) to authenticated;
insert into private.pin_guarded_calls (path) values ('/rpc/save_account_purpose');
do $do$
declare src text := pg_get_functiondef('public.account_state()'::regprocedure); a text := '''public_role'', pl.public_role)';
begin
  if position(a in src) = 0 then raise exception 'account_state anchor not found'; end if;
  execute replace(src, a, '''public_role'', pl.public_role, ''account_purpose'', pl.account_purpose, ''money_from'', pl.money_from)');
end $do$;
insert into private.action_words (action, words) values ('invitation_answered', 'Answered a request for an invitation') on conflict do nothing;
