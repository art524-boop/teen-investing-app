-- Stage 13b items 1 and 2.
--
-- 1. The parent PIN check fails closed. For a parent who HAS set a PIN, if the check itself errors
--    the request is refused ("Something went wrong. Try again.", hint pin_check_failed) instead of
--    going ahead. Parents without a PIN are unaffected. If we can't even tell whether the parent has
--    a PIN (that lookup errors), the request goes ahead as before: refusing there would block parents
--    who never set a PIN, and the request itself would almost certainly fail on the same fault.
--    Errors are logged to the Postgres log with the SQLSTATE only (no ids, emails or names).
-- 2. Trusted tasks are behind the PIN. A trusted task approves itself, so trusting a task
--    (set_task_trusted, already on the API guard list) and changing a task's credits both need a
--    recent unlock. A trigger on tasks enforces it for every route (API PATCH, RPC, direct SQL as a
--    parent), not just the API hook.
--
-- Additive and safe for 0.8.x phones: nothing changes for teens, for parents without a PIN, or for
-- server jobs (no parent sign-in).

-- One shared gate. Returns quietly when no PIN is needed; raises otherwise.
create or replace function private.pin_gate()
returns void language plpgsql stable security definer set search_path = '' as $$
declare v_parent boolean; v_pin boolean; v_ok boolean;
begin
  begin
    v_parent := coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'parent';
    if not v_parent then return; end if;
    v_pin := exists (select 1 from public.parent_pins p where p.parent_id = auth.uid() and p.disabled_at is null);
  exception when others then
    raise warning 'pin_gate: PIN lookup failed (sqlstate %); request allowed', sqlstate;
    return;
  end;
  if not v_pin then return; end if;
  begin
    v_ok := private.parent_unlocked();
  exception when others then
    raise warning 'pin_gate: PIN check failed (sqlstate %); request refused', sqlstate;
    v_ok := null;
  end;
  if v_ok is null then
    raise exception 'Something went wrong. Try again.' using errcode = '42501', hint = 'pin_check_failed';
  end if;
  if not v_ok then
    raise exception 'Enter your parent PIN to do this.' using errcode = '42501', hint = 'pin_required';
  end if;
end $$;
revoke all on function private.pin_gate() from public;

-- PostgREST pre-request hook: same guarded paths as migration 039, now through the shared gate.
create or replace function hooks.pre_request()
returns void language plpgsql stable security definer set search_path = '' as $$
declare v_path text; v_guarded boolean;
begin
  begin
    v_path := current_setting('request.path', true);
    v_guarded := v_path is not null and (private.pin_guarded(v_path) or private.pin_guarded_write(v_path, current_setting('request.method', true)));
  exception when others then
    raise warning 'pre_request: path check failed (sqlstate %); request allowed', sqlstate;
    return;
  end;
  if not v_guarded then return; end if;
  perform private.pin_gate();
end $$;
grant execute on function hooks.pre_request() to anon, authenticated, service_role;

-- Changing a task's credits or its "trusted" switch needs the PIN, whatever route is used.
create or replace function private.tasks_pin_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.credits is distinct from old.credits or new.trusted is distinct from old.trusted then
    perform private.pin_gate();
  end if;
  return new;
end $$;
revoke all on function private.tasks_pin_guard() from public;
drop trigger if exists tasks_pin_guard on public.tasks;
create trigger tasks_pin_guard before update of credits, trusted on public.tasks
  for each row execute function private.tasks_pin_guard();

-- parent_pin_state also reports a failed check, so Edge Functions can fail closed. Keys any_pin and
-- unlocked keep their meaning for 0.8.x / 0.9.0 phones.
create or replace function public.parent_pin_state()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_pin boolean; v_ok boolean; v_failed boolean := false;
begin
  v_pin := exists (select 1 from public.parent_pins p where p.parent_id = auth.uid() and p.disabled_at is null);
  begin
    v_ok := private.parent_unlocked();
  exception when others then
    raise warning 'parent_pin_state: PIN check failed (sqlstate %)', sqlstate;
    v_failed := v_pin;
    v_ok := not v_pin;
  end;
  return jsonb_build_object('any_pin', v_pin, 'unlocked', v_ok, 'check_failed', v_failed);
end $$;
grant execute on function public.parent_pin_state() to authenticated;
