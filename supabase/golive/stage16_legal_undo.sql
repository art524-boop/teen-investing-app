-- Puts the wording from before Stage 16 back in front of families, as a new version. Only if version 0.11.0 has to
-- come back. Nothing is deleted: the Stage 16 pages and who accepted them stay on record.
begin;
insert into public.legal_documents (kind, version, title, summary, body, needs_acceptance, changes, effective_on)
select l.kind, (select max(x.version) + 1 from public.legal_documents x where x.kind = l.kind), l.title, l.summary, l.body, l.needs_acceptance,
       'We went back to the earlier version of the app, so this page is the earlier wording again.', private.syd_today()
  from public.legal_documents l
 where l.kind in ('privacy', 'terms', 'teen_guide')
   and l.version = (select max(x.version) from public.legal_documents x where x.kind = l.kind and x.body not like '%is an early project%')
   and exists (select 1 from public.legal_documents x where x.kind = l.kind and x.version > l.version);
select kind, max(version) from public.legal_documents group by 1 order by 1;
commit;
