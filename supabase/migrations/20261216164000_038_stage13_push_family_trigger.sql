-- Stage 13 Part E fix: push-dispatch (service role) updates push_subscriptions (last_ok_at,
-- failures). The "family comes from the caller's sign-in" trigger refused those updates because
-- the service role has no family. It now leaves service-role changes alone; app users still can't
-- choose the family or user on their own rows.
create or replace function private.set_family_from_jwt()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') = 'service_role' then
    if tg_op = 'UPDATE' then new.family_id := old.family_id; new.user_id := old.user_id; end if;
    return new;
  end if;
  new.family_id := private.jwt_family_id();
  new.user_id := auth.uid();
  if new.family_id is null or new.user_id is null then raise exception 'Please log in again.' using errcode = '42501'; end if;
  return new;
end $$;
