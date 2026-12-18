-- Stage 13b operations tidy-up: functions added in Stage 13 kept Postgres's default "anyone may call"
-- (EXECUTE to PUBLIC). Each one already checks its caller inside (require_parent / require_service /
-- auth.uid()) and has explicit grants for the roles that use it, so this removes nothing a real caller
-- needs; it just stops signed-out callers reaching them at all, like every earlier function.
revoke execute on function public.approve_all(uuid[]) from public;
revoke execute on function public.lock_parent_side() from public;
revoke execute on function public.log_slow_open(integer, text, text, jsonb) from public;
revoke execute on function public.parent_pin_state() from public;
revoke execute on function public.push_public_key() from public;
revoke execute on function public.remove_push_subscription(text) from public;
revoke execute on function public.save_push_subscription(text, text, text, text) from public;
revoke execute on function public.set_task_trusted(uuid, boolean) from public;
revoke execute on function public.svc_push_claim(integer) from public;
revoke execute on function public.svc_push_finish(bigint[], bigint[], uuid[], uuid[], uuid[]) from public;
revoke execute on function public.svc_push_keys() from public;
revoke execute on function public.svc_push_keys_set(jsonb) from public;
revoke execute on function public.weekly_summary() from public;
