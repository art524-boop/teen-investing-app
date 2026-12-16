-- Stage 13 Part F fix: this project gives new tables no default rights, so the parent-pin Edge
-- Function (service role) needs explicit rights on its two tables. The app (anon/authenticated)
-- still gets nothing: RLS is on with no policies, and there are no grants for them.
grant select, insert, update, delete on public.parent_pins to service_role;
grant select, insert, update on public.parent_unlocks to service_role;
