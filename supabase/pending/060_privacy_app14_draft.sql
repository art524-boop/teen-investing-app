-- DRAFT, NEEDS LEGAL REVIEW. NOT APPLIED. Do not move into supabase/migrations or apply until Yesh
-- approves the wording.
--
-- Privacy policy version 4 and teen privacy guide version 3: the sections APP 1.4 requires that
-- version 3 / version 2 lack (Privacy Act 1988 Sch 1, APP 1.4; OAIC APP Guidelines ch 1, para 1.15):
--   (d) how to see and correct your information        -> "Seeing and correcting your information"
--   (e) how to complain and how complaints are handled  -> "Complaints"
--   (f)+(g) overseas recipients and their countries     -> "Where it's stored" rewritten, naming countries
-- Wording started from the 20 Dec 2026 fixer report. Placeholders in [brackets] must be filled
-- (contact email, countries confirmed against each provider's current list) before publishing.
--
-- Published versions are never edited, so this adds new versions copied from the live ones with
-- only these sections changed. Additive only. needs_acceptance stays true for the privacy policy,
-- so parents are asked to accept version 4 the next time the app asks for accepted documents.

do $$
declare
  v_priv text;
  v_teen text;
  v_old_where constant text := E'## Where it''s stored\nIn Sydney, Australia (Supabase). The app is delivered through Netlify''s global network, so some requests are handled outside Australia. Our providers keep sign-in and request records, including IP addresses, for security.\n';
  v_new_where constant text := E'## Where it''s stored, and who handles it overseas\n'
    || E'Your family''s records are stored in Sydney, Australia, by Supabase. Some of your information is handled outside Australia by these providers, only to run the service:\n'
    || E'- **Netlify** (delivers the app to your phone): requests to the app, including your IP address, can pass through Netlify''s servers outside Australia, and Netlify and its providers keep request and security records in the **United States**.\n'
    || E'- **Supabase** (database and sign-in): your records stay in Sydney, but Supabase is based in the **United States**, and its staff and providers can reach them from there for support and security. Sign-in emails, like password resets, are sent through Supabase''s email service in the **United States**.\n'
    || E'- **Apple, Google or Mozilla** (only if you or your teen turn on notifications): your phone''s push service receives the notifications we send, including their text. These services are run from the **United States**.\n'
    || E'\n[Countries to confirm against each provider''s current list: netlify.com/legal/subprocessors and supabase.com/legal/subprocessors.]\n\n'
    || E'We''ll update this list before we add a provider or a country.\n';
  v_old_delete constant text := E'## Deleting your data\n';
  v_access constant text := E'## Seeing and correcting your information\n'
    || E'- You can see most of your family''s information in the app: your details in Account, and each teen''s tasks, credits, learning and investments.\n'
    || E'- To get a copy of the information we hold about you or your teen, or to ask us to correct anything that''s wrong, out of date or incomplete, email [contact email to be added] or use the Feedback button.\n'
    || E'- We''ll check who you are before we share or change anything, and reply within 30 days. There''s no charge to ask.\n'
    || E'- If we can''t give you access or make a correction, we''ll tell you why in writing and how to complain. If we don''t make a correction, you can ask us to keep a note with your information saying you think it''s wrong.\n'
    || E'- Your teen can ask too, through you or by email.\n\n';
  v_old_questions constant text := E'## Questions\n';
  v_complaints constant text := E'## Complaints\n'
    || E'If you think we''ve mishandled your or your teen''s personal information, or haven''t followed the Australian Privacy Principles, tell us by email at [contact email to be added] or with the Feedback button.\n'
    || E'- We''ll confirm we''ve received it within 1 business day.\n'
    || E'- We''ll look into it, and may ask you for more details.\n'
    || E'- We''ll give you our answer in writing within 30 days, saying what we found and what we''ll do.\n\n'
    || E'If you''re not happy with our answer, or we haven''t answered within 30 days, you can complain to the Office of the Australian Information Commissioner (OAIC) at oaic.gov.au or on 1300 363 992.\n\n';
  v_draft_note constant text := E'[Draft, needs legal review: the sections on seeing and correcting your information, complaints, and where your information is stored and handled overseas.]\n\n';
begin
  if exists (select 1 from public.legal_documents where (kind = 'privacy' and version = 4) or (kind = 'teen_guide' and version = 3)) then
    return;
  end if;

  select body into v_priv from public.legal_documents where kind = 'privacy' and version = 3;
  select body into v_teen from public.legal_documents where kind = 'teen_guide' and version = 2;
  if v_priv is null or v_teen is null
     or position(v_old_where in v_priv) = 0
     or position(v_old_delete in v_priv) = 0
     or position(v_old_questions in v_priv) = 0
     or position(E'## Summary\n' in v_priv) <> 1
     or position(E'## Deleting\n' in v_teen) = 0 then
    raise exception 'privacy v4: the text to change was not found';
  end if;

  v_priv := replace(v_priv, v_old_where, v_new_where);
  v_priv := replace(v_priv, v_old_delete, v_access || v_old_delete);
  v_priv := replace(v_priv, v_old_questions, v_complaints || v_old_questions);
  -- The draft note goes after the summary paragraph (remove it once reviewed).
  v_priv := regexp_replace(v_priv, E'^(## Summary\n[^\n]+\n\n)', E'\\1' || v_draft_note);

  v_teen := replace(v_teen, E'## Deleting\n',
    E'## Seeing, fixing or complaining\n'
    || E'You can see most of what the app knows about you in the app. To get a copy, fix something that''s wrong, or complain about how we''ve handled your information, ask your parent, use the Feedback button, or email [contact email to be added]. We''ll answer within 30 days. If you''re still not happy, you can contact the Office of the Australian Information Commissioner at oaic.gov.au.\n\n'
    || E'## Where it''s kept\n'
    || E'In Sydney, Australia. Some of the companies that help run the app, like Netlify and Supabase, and your phone''s notification service if you turn it on, are based in the United States, so some information goes there too.\n\n'
    || E'[Draft, needs legal review.]\n\n'
    || E'## Deleting\n');

  insert into public.legal_documents (kind, version, title, summary, needs_acceptance, body)
  select kind, 4, title,
         'What we collect, why, who can see it, how to see, correct or delete it, and how to complain.',
         needs_acceptance, v_priv
  from public.legal_documents where kind = 'privacy' and version = 3;
  insert into public.legal_documents (kind, version, title, summary, needs_acceptance, body)
  select kind, 3, title, summary, needs_acceptance, v_teen
  from public.legal_documents where kind = 'teen_guide' and version = 2;
end $$;
