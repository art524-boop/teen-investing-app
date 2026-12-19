-- Stage 14 fix (Yesh, 19 Dec 2026): Money in and out showed "Pending" after a deposit cleared until
-- a reload. Deposits and withdrawals now send live changes (row-level security still decides who
-- receives them: only that family's parent). Additive only.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'deposits') then
    alter publication supabase_realtime add table public.deposits;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'withdrawals') then
    alter publication supabase_realtime add table public.withdrawals;
  end if;
end $$;
