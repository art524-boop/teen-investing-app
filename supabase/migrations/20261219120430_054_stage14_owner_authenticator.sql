-- Stage 14 (Yesh, 19 Dec 2026): the owner needs the authenticator again. Every owner screen and
-- action goes through private.require_owner() -> private.is_owner(), which now also needs a
-- session verified with the authenticator (aal2). Reverses migration 027.
create or replace function private.is_owner()
returns boolean language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'owner'
     and coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;
revoke all on function private.is_owner() from public, anon, authenticated;
