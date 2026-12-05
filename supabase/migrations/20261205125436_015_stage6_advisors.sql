-- Stage 6 security/performance pass (Supabase advisors).
--   * One SELECT policy per table instead of a parent policy plus a teen policy (same rules, OR-ed):
--     Postgres no longer evaluates two permissive policies for every row.
--   * Indexes for foreign keys the advisor flagged; drop the duplicate audit_log index; give
--     private.join_failures a primary key.

create policy credit_ledger_select on public.credit_ledger for select to authenticated
  using ((( select private.is_parent()) and family_id = ( select private.jwt_family_id()))
         or (( select private.is_teen()) and teen_id = ( select auth.uid())));
drop policy ledger_select_parent on public.credit_ledger;
drop policy ledger_select_teen on public.credit_ledger;

create policy garden_ticks_select on public.garden_ticks for select to authenticated
  using ((( select private.is_parent()) and family_id = ( select private.jwt_family_id()))
         or (( select private.is_teen()) and teen_id = ( select auth.uid())));
drop policy garden_ticks_parent on public.garden_ticks;
drop policy garden_ticks_teen on public.garden_ticks;

create policy milestones_select on public.milestones for select to authenticated
  using ((( select private.is_parent()) and family_id = ( select private.jwt_family_id()))
         or (( select private.is_teen()) and teen_id = ( select auth.uid())));
drop policy milestones_select_parent on public.milestones;
drop policy milestones_select_teen on public.milestones;

create policy module_attempts_select on public.module_attempts for select to authenticated
  using ((( select private.is_parent()) and family_id = ( select private.jwt_family_id()))
         or (( select private.is_teen()) and teen_id = ( select auth.uid())));
drop policy attempts_select_parent on public.module_attempts;
drop policy attempts_select_teen on public.module_attempts;

create policy module_progress_select on public.module_progress for select to authenticated
  using ((( select private.is_parent()) and family_id = ( select private.jwt_family_id()))
         or (( select private.is_teen()) and teen_id = ( select auth.uid())));
drop policy progress_select_parent on public.module_progress;
drop policy progress_select_teen on public.module_progress;

create policy order_lines_select on public.order_lines for select to authenticated
  using ((( select private.is_parent()) and family_id = ( select private.jwt_family_id()))
         or (( select private.is_teen()) and teen_id = ( select auth.uid()) and ( select private.teen_shows_values())));
drop policy order_lines_select_parent on public.order_lines;
drop policy order_lines_select_teen on public.order_lines;

create policy orders_select on public.orders for select to authenticated
  using ((( select private.is_parent()) and family_id = ( select private.jwt_family_id()))
         or (( select private.is_teen()) and teen_id = ( select auth.uid()) and ( select private.teen_shows_values())));
drop policy orders_select_parent on public.orders;
drop policy orders_select_teen on public.orders;

create policy plans_select on public.plans for select to authenticated
  using ((( select private.is_parent()) and family_id = ( select private.jwt_family_id()))
         or (( select private.is_teen()) and teen_id = ( select auth.uid()) and (kind = 'milestone' or ( select private.teen_shows_values()))));
drop policy plans_select_parent on public.plans;
drop policy plans_select_teen on public.plans;

create policy shoutouts_select on public.shoutouts for select to authenticated
  using ((( select private.is_parent()) and family_id = ( select private.jwt_family_id()))
         or (( select private.is_teen()) and teen_id = ( select auth.uid())));
drop policy shoutouts_select_parent on public.shoutouts;
drop policy shoutouts_select_teen on public.shoutouts;

create policy task_ideas_select on public.task_ideas for select to authenticated
  using ((( select private.is_parent()) and family_id = ( select private.jwt_family_id()))
         or (( select private.is_teen()) and teen_id = ( select auth.uid())));
drop policy ideas_select_parent on public.task_ideas;
drop policy ideas_select_teen on public.task_ideas;

create policy task_submissions_select on public.task_submissions for select to authenticated
  using ((( select private.is_parent()) and family_id = ( select private.jwt_family_id()))
         or (( select private.is_teen()) and teen_id = ( select auth.uid())));
drop policy submissions_select_parent on public.task_submissions;
drop policy submissions_select_teen on public.task_submissions;

create policy tasks_select on public.tasks for select to authenticated
  using ((( select private.is_parent()) and family_id = ( select private.jwt_family_id()))
         or (( select private.is_teen()) and teen_id = ( select auth.uid())));
drop policy tasks_select_parent on public.tasks;
drop policy tasks_select_teen on public.tasks;

create policy teens_select on public.teens for select to authenticated
  using ((( select private.is_parent()) and family_id = ( select private.jwt_family_id()))
         or (( select private.is_teen()) and id = ( select auth.uid())));
drop policy teens_select_parent on public.teens;
drop policy teens_select_self on public.teens;

create policy wallets_select on public.wallets for select to authenticated
  using ((( select private.is_parent()) and family_id = ( select private.jwt_family_id()))
         or (( select private.is_teen()) and teen_id = ( select auth.uid()) and ( select private.teen_shows_values())));
drop policy wallets_select_parent on public.wallets;
drop policy wallets_select_teen on public.wallets;

drop index if exists public.audit_log_family_time;  -- same as audit_log_family_created
create index if not exists idempotency_family on private.idempotency (family_id);
create index if not exists etfs_category on public.etfs (category);
create index if not exists feedback_user on public.feedback (user_id);
create index if not exists garden_ticks_family on public.garden_ticks (family_id);
create index if not exists milestones_order on public.milestones (order_id);
create index if not exists module_attempts_module on public.module_attempts (module_id);
create index if not exists module_progress_module on public.module_progress (module_id);
create index if not exists order_lines_etf on public.order_lines (etf_code);
create index if not exists shoutouts_teen on public.shoutouts (teen_id);
create index if not exists task_ideas_task on public.task_ideas (task_id);
create index if not exists task_ideas_teen on public.task_ideas (teen_id);
create index if not exists task_submissions_teen on public.task_submissions (teen_id);
alter table private.join_failures add column if not exists id bigint generated always as identity primary key;
