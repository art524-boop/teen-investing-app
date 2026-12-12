-- Migration 030 (Stage 11): signed-in users may read (RLS decides which rows) the garden tables.
grant select on public.garden_layout, public.garden_notes to authenticated;
