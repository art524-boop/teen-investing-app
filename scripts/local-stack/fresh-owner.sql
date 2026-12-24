-- Local database only. Adds a made-up owner login:  psql "$DB" -v pw=... -v email=... -f fresh-owner.sql
with u as (
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, recovery_token, email_change, email_change_token_new)
  values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', :'email',
          extensions.crypt(:'pw', extensions.gen_salt('bf', 6)), now(), '{"provider":"email","providers":["email"],"role":"owner"}', '{}', now(), now(), '', '', '', '')
  returning id, email)
insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), id, id::text, jsonb_build_object('sub', id::text, 'email', email), 'email', now(), now(), now() from u;
