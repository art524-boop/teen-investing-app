-- Only if version 0.10.0 has to come back AFTER the new privacy policy or terms were published.
-- 0.10.0 has no link to accept a new version, so every purchase would be refused. This moves the start day of those
-- versions far ahead: nobody has to accept them, and buying and steady plans carry on. No wording is changed or deleted, and
-- every acceptance stays. The new wording also stays readable, because it describes what the app does.
-- When the new app is back, start them again:
--   update public.legal_documents set effective_on = (now() at time zone 'Australia/Sydney')::date where effective_on = '2099-01-01';
begin;
update public.legal_documents set effective_on = '2099-01-01' where needs_acceptance and version > 1 and changes is not null;
do $$ begin
  if exists (select 1 from public.families f cross join lateral private.docs_due(f.id) d) then raise exception 'Some families would still have to accept a document. Nothing was changed.'; end if;
end $$;
commit;
