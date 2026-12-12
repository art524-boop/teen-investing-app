-- Migration 029 (Stage 11): garden_unlocks appends text values (not array literals).
create or replace function private.garden_unlocks(p_teen uuid)
returns text[] language plpgsql stable security definer set search_path = '' as $$
declare feats integer[]; b jsonb; lvl integer; out text[] := array['rustic'];
begin
  select coalesce(array_agg(t.sort_order), '{}') into feats from public.topics t
   where not exists (select 1 from public.modules mo
                       left join public.module_progress mp on mp.module_id = mo.id and mp.teen_id = p_teen
                      where mo.topic_id = t.id and mp.passed_at is null);
  b := private.teen_badges(p_teen, private.syd_today());
  select count(*) into lvl from public.milestones where teen_id = p_teen and approved_at is not null;
  if 1 = any (feats) then out := array_append(out, 'birdbath'); end if;
  if 2 = any (feats) then out := array_append(out, 'bench'); end if;
  if 4 = any (feats) then out := array_append(out, 'pond'); end if;
  if 5 = any (feats) then out := array_append(out, 'birdhouse'); end if;
  if 6 = any (feats) then out := array_append(out, 'flowers'); end if;
  if b ? 'task' then out := array_append(out, 'letterbox'); end if;
  if b ? 'dip' then out := array_append(out, 'hammock'); end if;
  if lvl >= 4 then out := array_append(out, 'veggies'); end if;
  if b ? 'six' then out := array_append(out, 'picket'); end if;
  if lvl >= 5 then out := array_append(out, 'hedge'); end if;
  return out;
end $$;
revoke all on function private.garden_unlocks(uuid) from public, anon, authenticated;
