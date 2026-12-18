-- Stage 13 (loop 3 fix): the slow-open timeline cut each step to 60 characters *before* hiding ids,
-- so an id cut in half no longer matched and its first part was kept. Now everything is hidden
-- first (emails, whole ids, id fragments, long numbers) and the step is cut to length afterwards.
-- Same signature and behaviour otherwise; safe for the live app.
create or replace function public.log_slow_open(p_ms integer, p_screen text, p_version text, p_timeline jsonb)
returns void language plpgsql security definer set search_path to '' as $function$
declare steps jsonb := '[]'::jsonb; s jsonb; e text; i integer := 0;
begin
  if p_ms is null or p_ms < 10000 then return; end if;
  if (select count(*) from public.app_errors where created_at > now() - interval '1 minute') >= 200 then return; end if;
  if jsonb_typeof(p_timeline) = 'array' then
    for s in select * from jsonb_array_elements(p_timeline) loop
      i := i + 1; exit when i > 60;
      e := left(coalesce(s ->> 'e', ''), 400);
      e := regexp_replace(e, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+(\.[A-Za-z]{2,})?', '[email]', 'g');
      e := regexp_replace(e, '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', '[id]', 'gi');
      e := regexp_replace(e, '[0-9a-f]{8}(-[0-9a-f]{1,12})+', '[id]', 'gi');
      e := regexp_replace(e, '\m[0-9a-f]{12,}\M', '[id]', 'gi');
      e := regexp_replace(e, '\d{4,}', '[n]', 'g');
      e := left(e, 60);
      steps := steps || jsonb_build_array(jsonb_build_object('t', least(greatest(coalesce((s ->> 't')::integer, 0), 0), 600000), 'e', e));
    end loop;
  end if;
  insert into public.app_errors (message, screen, version, kind, details)
  values ('Slow open: ' || (p_ms / 1000) || ' s',
          left(regexp_replace(coalesce(p_screen, ''), '[0-9a-f]{8}-[0-9a-f-]{4,}', ':id', 'gi'), 80),
          left(p_version, 40), 'error', jsonb_build_object('ms', least(p_ms, 600000), 'steps', steps));
end $function$;
