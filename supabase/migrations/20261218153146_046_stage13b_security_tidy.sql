-- Stage 13b security tidy-ups from the audit. Additive only: no table, column or data changes,
-- and nothing the live 0.8.x app calls is affected.

-- 1. (GraphQL: see 047. Its grants belong to the platform, so a revoke here does nothing.)

-- 2. Server-only helpers in the private schema. Every caller is a SECURITY DEFINER function or
--    a server job, so nobody signed in needs to run them directly.
revoke all on function
  private.push_enqueue(uuid, uuid, text, text, text, text, text),
  private.push_parents(uuid, text, text, text, text, text),
  private.weekly_data(uuid, timestamptz, timestamptz),
  private.make_weekly_summaries(boolean),
  private.parent_unlocked()
from public, anon, authenticated;

-- 3. Parent PIN wrong-try counter, made atomic. A try takes a slot first (row lock), so even many
--    tries sent at once can't check more than 5 PINs. A failed try never switches a PIN back on.
create or replace function public.svc_parent_pin_begin(p_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare n integer;
begin
  perform private.require_service();
  update public.parent_pins set failures = failures + 1
   where id = p_id and disabled_at is null and failures < 5
  returning failures into n;
  return n; -- null: the PIN is off, or 5 tries are already counted
end $$;

create or replace function public.svc_parent_pin_end(p_id uuid, p_ok boolean)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare n integer;
begin
  perform private.require_service();
  if p_ok then
    update public.parent_pins set failures = 0, last_used_at = now()
     where id = p_id and disabled_at is null
    returning failures into n;
  else
    update public.parent_pins
       set disabled_at = case when failures >= 5 then coalesce(disabled_at, now()) else disabled_at end
     where id = p_id
    returning failures into n;
  end if;
  return n; -- right PIN: 0, or null if the PIN was switched off meanwhile. Wrong PIN: failures so far.
end $$;

revoke all on function public.svc_parent_pin_begin(uuid), public.svc_parent_pin_end(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.svc_parent_pin_begin(uuid), public.svc_parent_pin_end(uuid, boolean)
  to service_role;
