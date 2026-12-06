-- Stage 6 fix: private.delete_family's array variable was called "users", which Postgres confused
-- with the auth.users table ("column reference is ambiguous"). Same function, variable renamed.
-- Applying this file deletes nothing; it only replaces the function.

create or replace function private.delete_family(p_family uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_users uuid[]; n integer; v_id uuid;
begin
  if exists (select 1 from public.families where id = p_family and is_demo) then
    raise exception 'The demo family can''t be deleted; it resets every night.';
  end if;
  if not exists (select 1 from public.families where id = p_family) then
    raise exception 'Family not found';
  end if;
  select count(*) into n from public.teens where family_id = p_family;
  select array_agg(u.id) into v_users from (
    select p.id from public.parents p where p.family_id = p_family
    union select t.id from public.teens t where t.family_id = p_family) u;
  perform set_config('app.deleting_family', 'on', true);
  delete from public.feedback f where f.user_id = any (v_users);
  delete from public.families f where f.id = p_family;          -- every family table cascades from here
  delete from auth.users au where au.id = any (v_users);        -- sessions, factors and identities go too
  insert into public.deletion_log (teens) values (n) returning id into v_id;
  return v_id;
end $$;
revoke all on function private.delete_family(uuid) from public, anon, authenticated;
