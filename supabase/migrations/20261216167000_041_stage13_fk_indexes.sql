-- Stage 13: indexes for the new foreign keys (performance advisor), so deleting a family or a user
-- doesn't scan these tables in full. Additive only.
create index if not exists notification_prefs_family on public.notification_prefs (family_id);
create index if not exists parent_pins_family on public.parent_pins (family_id);
create index if not exists push_outbox_family on public.push_outbox (family_id);
create index if not exists push_outbox_user on public.push_outbox (user_id);
create index if not exists push_subscriptions_family on public.push_subscriptions (family_id);
create index if not exists tasks_trusted_by on public.tasks (trusted_by) where trusted_by is not null;
