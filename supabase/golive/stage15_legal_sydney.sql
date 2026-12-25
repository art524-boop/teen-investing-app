-- Takes the "nearest server" sentence out of the privacy DRAFT. Publishes nothing.
-- Run it straight after stage15_legal_drafts.sql, and only when every server function has said it runs in Sydney
-- (docs/golive/stage-15.md, step 6). If even one didn't, leave the sentence in: it is then still true.
do $$
declare v_sentence text := $s$ Some steps, such as a teen logging in or a parent setting a PIN, run on the Supabase server nearest to the person using the app. For someone overseas, that can be in another country.$s$;
begin
  update private.legal_drafts set body = replace(body, v_sentence, ''), saved_at = now() where kind = 'privacy' and position(v_sentence in body) > 0;
  if not found then raise exception 'The sentence isn''t in the privacy draft, so nothing was changed.'; end if;
end $$;
