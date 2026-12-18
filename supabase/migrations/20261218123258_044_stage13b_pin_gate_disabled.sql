-- Stage 13b fix to migration 043: "has a PIN" must match private.parent_unlocked() (migration 036),
-- where a PIN switched off after 5 wrong tries still counts: the parent needs a full log-in
-- (authenticator code) before guarded calls work again. 043 only counted active PINs, which let a
-- switched-off PIN through. Same in parent_pin_state's failure branch.
create or replace function private.pin_gate()
returns void language plpgsql stable security definer set search_path = '' as $$
declare v_parent boolean; v_pin boolean; v_ok boolean;
begin
  begin
    v_parent := coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'parent';
    if not v_parent then return; end if;
    v_pin := exists (select 1 from public.parent_pins p where p.parent_id = auth.uid());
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

create or replace function public.parent_pin_state()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_pin boolean; v_ok boolean; v_failed boolean := false;
begin
  v_pin := exists (select 1 from public.parent_pins p where p.parent_id = auth.uid());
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
