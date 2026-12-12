-- Migration 024 (Stage 8 C3): the "general information, not advice" tick is asked once per parent
-- account. The date it was ticked is kept on the parent's row and in the audit log.

alter table public.parents add column if not exists general_info_ack_at timestamptz;

-- Ticked once: keeps the first date (asking again never moves it).
create or replace function public.ack_general_info()
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.require_parent(); v_at timestamptz;
begin
  update public.parents set general_info_ack_at = coalesce(general_info_ack_at, now())
   where id = auth.uid() returning general_info_ack_at into v_at;
  if v_at is null then raise exception 'Parent not found.'; end if;
  if v_at >= now() - interval '1 second' then
    perform private.audit(v_family, 'general_info_acknowledged', null, jsonb_build_object('at', v_at));
  end if;
  return v_at;
end $$;
revoke all on function public.ack_general_info() from public, anon;
grant execute on function public.ack_general_info() to authenticated;

-- The family snapshot tells a parent whether (and when) they ticked it.
do $do$
declare src text;
begin
  select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'family_snapshot' and p.prokind = 'f';
  if position($q$'module_auto_credit', $q$ in src) = 0 then raise exception 'family_snapshot: anchor not found'; end if;
  execute replace(src, $q$'module_auto_credit', $q$,
    $q$'general_info_ack_at', (select p.general_info_ack_at from public.parents p where p.id = auth.uid()),
    'module_auto_credit', $q$);
end $do$;

-- The nightly demo reset clears it, so each demo visitor sees the tick once.
do $do$
declare src text;
begin
  select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and p.proname = 'reset_demo' and p.prokind = 'f';
  if position($q$update public.parents set display_name = 'Alex' where id = v_parent;$q$ in src) = 0 then raise exception 'reset_demo: anchor not found'; end if;
  execute replace(src, $q$update public.parents set display_name = 'Alex' where id = v_parent;$q$,
    $q$update public.parents set display_name = 'Alex', general_info_ack_at = null where id = v_parent;$q$);
end $do$;

-- Its activity title.
do $do$
declare src text;
begin
  select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'activity_feed' and p.prokind = 'f';
  if position($q$when 'demo_family_created' then 'Demo family created'$q$ in src) = 0 then raise exception 'activity_feed: anchor not found'; end if;
  execute replace(src, $q$when 'demo_family_created' then 'Demo family created'$q$,
    $q$when 'demo_family_created' then 'Demo family created'
                  when 'general_info_acknowledged' then 'General-information note acknowledged'$q$);
end $do$;
