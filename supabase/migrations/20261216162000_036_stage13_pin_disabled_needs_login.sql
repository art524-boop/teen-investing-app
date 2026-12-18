-- Stage 13 Part F fix: a PIN that was switched off after 5 wrong tries must not open the parent
-- side. Before this, parent_unlocked() only looked for active PINs, so 5 wrong guesses turned the
-- check off. Now any PIN row (active or switched off) means "PIN or full log-in needed"; a switched-off
-- PIN cannot be unlocked, so only a full log-in (authenticator code in the last 5 minutes) works
-- until a new PIN is set. Removing the PIN in Settings deletes the row, which turns the check off.
create or replace function private.parent_unlocked()
returns boolean language sql stable security definer set search_path = '' as $$
  select
    not exists (select 1 from public.parent_pins p where p.parent_id = auth.uid())
    or exists (select 1 from public.parent_unlocks u
                join public.parent_pins p on p.parent_id = u.parent_id and p.device_id = u.device_id and p.disabled_at is null
                where u.session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid
                  and u.parent_id = auth.uid()
                  and u.unlocked_at > now() - interval '5 minutes')
    or coalesce((select max((a ->> 'timestamp')::bigint) from jsonb_array_elements(
                   case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end) a
                 where a ->> 'method' in ('totp', 'mfa/totp')), 0) > extract(epoch from now()) - 300
$$;

create or replace function public.parent_pin_state()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'any_pin', exists (select 1 from public.parent_pins p where p.parent_id = auth.uid()),
    'unlocked', private.parent_unlocked())
$$;
