-- Undo for migration 076: both functions as they were in 071. Publish no longer checks for "[FILL IN", and the
-- push and email jobs run on whichever server is nearest the database. Changes no data.
begin;
create or replace function public.owner_document_publish(p_kind text, p_effective_on date default null, p_fee_change boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare d private.legal_drafts; v_version integer; v_need boolean; v_from date := coalesce(p_effective_on, private.syd_today());
begin
  perform private.require_owner();
  if p_kind = 'fsg' and coalesce(private.setting('licensed'), 0) = 0 then raise exception 'The Financial Services Guide can be published once a licence is in place.'; end if;
  select * into d from private.legal_drafts where kind = p_kind for update;
  if not found then raise exception 'Save a draft first.'; end if;
  if char_length(d.changes) < 10 then raise exception 'Say what changed, in plain words. Parents see this first.'; end if;
  if p_fee_change and v_from < private.syd_today() + 30 then raise exception 'A fee change needs at least 30 days'' notice.'; end if;
  if v_from < private.syd_today() then raise exception 'Choose today or a later day.'; end if;
  select max(version) + 1, bool_or(needs_acceptance) into v_version, v_need from public.legal_documents where kind = p_kind;
  insert into public.legal_documents (kind, version, title, summary, body, needs_acceptance, changes, effective_on) values (p_kind, coalesce(v_version, 1), d.title, d.summary, d.body, coalesce(v_need, true), d.changes, v_from);
  delete from private.legal_drafts where kind = p_kind;
  if coalesce(v_need, true) then
    perform private.push_parents(f.id, 'terms', 'We''ve updated our ' || d.title, 'From ' || to_char(v_from, 'FMDD FMMonth YYYY') || '. Tap to see what changed.', null, '/parent/documents')
       from public.families f where not f.is_demo and exists (select 1 from public.document_acceptances a where a.family_id = f.id);
  end if;
  perform private.owner_did('document_published', jsonb_build_object('kind', p_kind, 'version', coalesce(v_version, 1), 'from', v_from));
  return public.owner_documents();
end $$;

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
commit;
