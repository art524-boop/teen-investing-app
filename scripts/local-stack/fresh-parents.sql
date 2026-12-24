-- Local database only. Adds made-up, confirmed parents that have never signed in.
--   psql "$DB" -v pw="$E2E_PASSWORD" -v pre=e2e-parent-s15a -v n=6 -f fresh-parents.sql
insert into private.demo_signup_allow (email) select :'pre' || '-' || g || '@example.com' from generate_series(1, :n) g on conflict do nothing;
with u as (
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, recovery_token, email_change, email_change_token_new)
  select '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', :'pre' || '-' || g || '@example.com',
         extensions.crypt(:'pw', extensions.gen_salt('bf', 6)), now(), '{"provider":"email","providers":["email"],"test_account":true}',
         '{"display_name":"Sam","family_name":"E2E Sam","consent":"true"}', now(), now(), '', '', '', ''
  from generate_series(1, :n) g returning id, email)
insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), id, id::text, jsonb_build_object('sub', id::text, 'email', email), 'email', now(), now(), now() from u;
select email from auth.users where email like :'pre' || '-%' order by created_at, email;
