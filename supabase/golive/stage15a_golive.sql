-- Stage 15 part A, go-live step after migrations 062 to 064 and the app itself, straight after both.
-- 1. The garden's weather is set once a month and "Held for 3 months" is a badge.
-- 2. Tells the push job where the server functions are. Until this runs, no push is sent.
begin;
do $$ begin
  if to_regclass('private.app_config') is null then raise exception 'Apply migrations 062 to 064 first.'; end if;
end $$;
update public.app_settings set value = 1 where key = 'garden_2027';
update private.app_config set value = 'https://xexbqazrficbnbxnycki.supabase.co/functions/v1', updated_at = now() where key = 'functions_url';
commit;
