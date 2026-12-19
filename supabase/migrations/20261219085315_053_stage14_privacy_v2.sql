-- Stage 14: version 2 of the privacy policy and the teen privacy guide.
--
-- Version 1 still said what the app doesn't collect ("We don't collect ...", "What we never
-- collect from you"). Stage 14 drops those claims: the documents now say only what the app asks
-- for and keeps. Published documents are never edited, so this adds version 2 of each, copied
-- from version 1 with only those lines changed. Additive only.

do $$
declare
  v_priv text;
  v_teen text;
begin
  if exists (select 1 from public.legal_documents where kind in ('privacy', 'teen_guide') and version = 2) then
    return;
  end if;

  select replace(body,
      E'- We don''t collect your teen''s email address, phone number, photos or location.\n',
      E'- Your teen''s app asks only for the details above. It doesn''t ask your teen for an email address, phone number, photos or location.\n')
    into v_priv from public.legal_documents where kind = 'privacy' and version = 1;
  select replace(body,
      E'## What we never collect from you\nYour email address, phone number, photos or location.',
      E'## What the app asks you for\nOnly your nickname, age band, avatar, username and PIN. It doesn''t ask for your email address, phone number, photos or location.')
    into v_teen from public.legal_documents where kind = 'teen_guide' and version = 1;

  if v_priv is null or v_priv ~* 'we don''t collect|never collect'
     or v_teen is null or v_teen ~* 'we don''t collect|never collect' then
    raise exception 'privacy v2: the text to change was not found';
  end if;

  insert into public.legal_documents (kind, version, title, summary, needs_acceptance, body)
  select kind, 2, title, summary, needs_acceptance, v_priv from public.legal_documents where kind = 'privacy' and version = 1;
  insert into public.legal_documents (kind, version, title, summary, needs_acceptance, body)
  select kind, 2, title, summary, needs_acceptance, v_teen from public.legal_documents where kind = 'teen_guide' and version = 1;
end $$;
