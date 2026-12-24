-- Two made-up test families with a teen each, for the suites that look for existing ones.
-- scripts/test-db.sh runs this inside each suite's transaction, so it is rolled back too.
do $$
declare p uuid; t uuid; f uuid; m text;
begin
  foreach m in array array['e2e-parent-s12h@example.com', 'e2e-parent-s12a@example.com'] loop
    if exists (select 1 from auth.users where email = m) then continue; end if;
    p := gen_random_uuid(); t := gen_random_uuid();
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
      values (p, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', m, '', now(),
              '{"provider":"email","providers":["email"],"test_account":true}', '{"display_name":"Sam","family_name":"E2E Fixture","consent":"true"}', now(), now());
    select family_id into f from public.parents where id = p;
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
      values (t, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', t || '@teens.invalid', '', now(),
              jsonb_build_object('provider', 'email', 'role', 'teen', 'family_id', f), '{}', now(), now());
    insert into public.teens (id, family_id, nickname, age_band, avatar, username, consent_at)
      values (t, f, 'Alex', 14, 'fox', 'fx_' || substr(md5(m), 1, 8), now());
  end loop;
end $$;
