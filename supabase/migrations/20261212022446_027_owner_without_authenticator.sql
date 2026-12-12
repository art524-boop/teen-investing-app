-- Owner login without the authenticator (founders' decision, Dec 2026).
-- The owner screen (feedback, usage numbers, app errors) now needs only the owner's email and
-- password. Parents still need the authenticator for everything. The owner role is still set only
-- by SQL, and an owner still has no family and can't read any family's data.
-- To require the authenticator again, put back: and coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
create or replace function private.is_owner()
returns boolean language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'owner'
$$;
revoke all on function private.is_owner() from public, anon, authenticated;
