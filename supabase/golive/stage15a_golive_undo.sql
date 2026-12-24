-- Undo for stage15a_golive.sql: the push job sends nothing until the address is set again.
-- The three old jobs can be scheduled again from migration 062's first lines if the single job must go.
update private.app_config set value = '', updated_at = now() where key = 'functions_url';
update public.app_settings set value = 0 where key = 'garden_2027';
