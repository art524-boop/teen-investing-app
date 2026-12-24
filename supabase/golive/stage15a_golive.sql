-- Stage 15 part A, go-live step after migrations 062 to 064 (nothing else in them changes behaviour).
-- Tells the push job where the server functions are. Until this runs, no push is sent.
begin;
do $$ begin
  if to_regclass('private.app_config') is null then raise exception 'Apply migrations 062 to 064 first.'; end if;
end $$;
update private.app_config set value = 'https://xexbqazrficbnbxnycki.supabase.co/functions/v1', updated_at = now() where key = 'functions_url';
commit;
