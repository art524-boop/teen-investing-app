-- Stage 14 (Yesh, 19 Dec 2026): the app's name isn't decided, so it lives in one config value
-- (app.config.json) and the legal documents say {{app_name}} where it goes; the app fills it in.
-- Published versions are never edited, so this adds a new version of each document that names
-- the app, with only that change. Additive only.
do $$
declare d record;
begin
  for d in
    select distinct on (kind) kind, version, title, summary, needs_acceptance, body
    from public.legal_documents order by kind, version desc
  loop
    if d.body like '%Teen Invest%' or d.title like '%Teen Invest%' or d.summary like '%Teen Invest%' then
      insert into public.legal_documents (kind, version, title, summary, needs_acceptance, body)
      values (d.kind, d.version + 1, replace(d.title, 'Teen Invest', '{{app_name}}'), replace(d.summary, 'Teen Invest', '{{app_name}}'),
              d.needs_acceptance, replace(d.body, 'Teen Invest', '{{app_name}}'))
      on conflict (kind, version) do nothing;
    end if;
  end loop;
end $$;
