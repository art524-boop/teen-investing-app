-- Undo for stage15a_golive.sql: the garden's 2027 rules go off. The address of the server functions stays:
-- version 0.10.0 on these migrations still reads it, and without it no push would be sent.
-- The three old jobs can be scheduled again from migration 062's first lines if the single job must go.
update public.app_settings set value = 0 where key = 'garden_2027';
