-- Stage 15: more native animals to choose from. The fox and the sunflower stay valid for teens who have them.
create or replace function public.teen_update_profile(p_nickname text, p_avatar text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare v_teen uuid := auth.uid(); v_family uuid; v_nick text := btrim(coalesce(p_nickname, ''));
begin
  if auth.jwt() -> 'app_metadata' ->> 'role' is distinct from 'teen' then raise exception 'Only a teen can do this'; end if;
  select t.family_id into v_family from public.teens t where t.id = v_teen;
  if v_family is null then raise exception 'Teen not found'; end if;
  if char_length(v_nick) not between 1 and 30 then raise exception 'Enter a nickname (up to 30 characters).'; end if;
  if p_avatar not in ('koala', 'kangaroo', 'turtle', 'owl', 'dolphin', 'fox', 'frog', 'sunflower', 'wombat', 'platypus', 'echidna', 'quoll', 'cockatoo', 'wattle') then raise exception 'Pick one of the avatars.'; end if;
  if exists (select 1 from public.families f where f.id = v_family and f.is_demo)
     and not exists (select 1 from private.demo_visits v where v.family_id = v_family and v.expires_at > now()) then
    raise exception 'The demo family can''t be changed.';
  end if;
  update public.teens set nickname = v_nick, avatar = p_avatar where id = v_teen;
end $$;
revoke all on function public.teen_update_profile(text, text) from public, anon;
grant execute on function public.teen_update_profile(text, text) to authenticated;
