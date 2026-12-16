-- Stage 13 Part F.3: settings ask for the parent PIN too. Besides the money and approval functions,
-- changes to family, parent and teen details (PATCH/POST/DELETE on those tables) now need a recent
-- unlock, for a parent who has set a PIN. Reading is never affected. The Edge Functions that change
-- settings (reset a teen's PIN, add a teen, new invite code) ask parent_pin_state() themselves.
create or replace function private.pin_guarded_write(p_path text, p_method text)
returns boolean language sql immutable set search_path = '' as $$
  select upper(coalesce(p_method, 'GET')) in ('POST', 'PATCH', 'PUT', 'DELETE')
     and p_path = any (array['/families', '/parents', '/teens'])
$$;

create or replace function hooks.pre_request()
returns void language plpgsql stable security definer set search_path = '' as $$
declare v_path text; v_ok boolean := true;
begin
  begin
    v_path := current_setting('request.path', true);
    if v_path is null or not (private.pin_guarded(v_path) or private.pin_guarded_write(v_path, current_setting('request.method', true))) then return; end if;
    if coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'parent' then return; end if;
    v_ok := private.parent_unlocked();
  exception when others then
    return;
  end;
  if not v_ok then
    raise exception 'Enter your parent PIN to do this.' using errcode = '42501', hint = 'pin_required';
  end if;
end $$;
