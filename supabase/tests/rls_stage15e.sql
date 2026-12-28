-- Stage 15e checks (migration 073): asking for an invitation, and what the account is for.
-- Never run this file by itself: it has no begin and no rollback, and would leave made-up families behind.
-- scripts/test-db.sh adds them on a local database, scripts/golive/wrap-tests.mjs for the live one.
do $$ begin if coalesce(current_setting('teen.wrapped', true), '') <> 'yes' then raise exception 'Run this through scripts/test-db.sh or scripts/golive/wrap-tests.mjs. By itself it would leave made-up families behind.'; end if; end $$;
create or replace function pg_temp.res(ok boolean, what text) returns text language sql as $$
  select case when ok then 'PASS' else 'FAIL' end || ' | ' || what
$$;
create or replace function pg_temp.refused(p_sql text) returns boolean language plpgsql as $$
declare n integer;
begin execute p_sql; get diagnostics n = row_count; return n = 0; exception when others then return true; end $$;
create or replace function pg_temp.says(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'ran'; exception when others then return sqlerrm; end $$;
create or replace function pg_temp.as_user(c jsonb) returns void language plpgsql as $$
begin perform set_config('role', c ->> 'role', true); perform set_config('request.jwt.claims', c::text, true); end $$;
create or replace function pg_temp.as_admin() returns void language plpgsql as $$
begin perform set_config('role', 'postgres', true); perform set_config('request.jwt.claims', '', true); end $$;
create or replace function pg_temp.run_stage15e() returns setof text language plpgsql as $$
declare
  r text[] := '{}'; n int; j jsonb; k jsonb; a jsonb; s text; q text;
  pa uuid := gen_random_uuid(); pb uuid := gen_random_uuid(); ta uuid := gen_random_uuid(); t2 uuid := gen_random_uuid(); tb uuid := gen_random_uuid(); fa uuid; fb uuid; oid uuid := gen_random_uuid();
  cpa jsonb; cpb jsonb; cta jsonb; ct2 jsonb; ctb jsonb; own jsonb;
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
    (pa, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'e2e-parent-s15e-a@example.com', '', now(), '{"provider":"email","test_account":true}', '{"family_name":"S15e Family A","display_name":"Ann","consent":"true"}', now(), now()),
    (pb, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'e2e-parent-s15e-b@example.com', '', now(), '{"provider":"email","test_account":true}', '{"family_name":"S15e Family B","display_name":"Bea","consent":"true"}', now(), now());
  select family_id into fa from public.parents where id = pa; select family_id into fb from public.parents where id = pb;
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    select i, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', i || '@teens.invalid', '', jsonb_build_object('role', 'teen', 'family_id', f), '{}', now(), now() from (values (ta, fa), (t2, fa), (tb, fb)) z(i, f);
  insert into public.teens (id, family_id, nickname, age_band, avatar, username, consent_at) values (ta, fa, 'Mia', 14, 'koala', 's15e_a1', now()), (t2, fa, 'Leo', 16, 'owl', 's15e_a2', now()), (tb, fb, 'Zoe', 15, 'frog', 's15e_b1', now());
  cpa := jsonb_build_object('sub', pa, 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role', 'parent', 'family_id', fa));
  cpb := jsonb_build_object('sub', pb, 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role', 'parent', 'family_id', fb));
  cta := jsonb_build_object('sub', ta, 'role', 'authenticated', 'aal', 'aal1', 'app_metadata', jsonb_build_object('role', 'teen', 'family_id', fa));
  ct2 := cta || jsonb_build_object('sub', t2); ctb := jsonb_build_object('sub', tb, 'role', 'authenticated', 'aal', 'aal1', 'app_metadata', jsonb_build_object('role', 'teen', 'family_id', fb));
  own := jsonb_build_object('sub', oid, 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role', 'owner'));

  -- ------------------------------------------------------------------ asking for an invitation: off
  perform set_config('role', 'anon', true); perform set_config('request.jwt.claims', '{"role":"anon"}', true); perform set_config('request.headers', '{"cf-connecting-ip":"203.0.113.9"}', true);
  r := r || pg_temp.res(not public.invitations_open(), 'requests are off until the owner turns them on');
  r := r || pg_temp.res(pg_temp.says('select public.ask_invitation(''p@example.com'', true, true)') like 'We aren''t taking requests%', 'and refused by the server, not only hidden');
  -- on
  perform pg_temp.as_admin(); update public.app_settings set value = 1 where key = 'invitations_open'; delete from private.invitation_requests;
  update private.providers set live = false, provider = 'stub' where kind = 'email';
  r := r || pg_temp.res(not public.invitations_open(), 'still off while no email can be sent');
  update private.providers set live = true, keys_ready = true, provider = 'mailpit' where kind = 'email';
  perform set_config('role', 'anon', true); perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  r := r || pg_temp.res(pg_temp.says('select public.ask_invitation(''nope'', true, true)') like 'Check the email%' and pg_temp.says('select public.ask_invitation(''p@example.com'', false, true)') like 'This is for parents%' and pg_temp.says('select public.ask_invitation(''p@example.com'', true, null)') like 'Tick the box%', 'an email, an adult and a yes are needed');
  j := public.ask_invitation(' Parent1@Example.com ', true, true); k := public.ask_invitation('parent1@example.com', true, true);
  r := r || pg_temp.res(j = k, 'asking twice answers the same, so nobody learns who is on the list');
  r := r || pg_temp.res(pg_temp.refused('select * from private.invitation_requests') and pg_temp.refused('insert into private.invitation_requests (email, network) values (''x@y.zz'', '''')'), 'the list can''t be read or written from outside');
  for n in 2..8 loop perform public.ask_invitation('parent' || n || '@example.com', true, true); end loop;
  perform pg_temp.as_admin();
  r := r || pg_temp.res((select count(*) from private.invitation_requests) = 5, 'one network can ask five times a day');
  r := r || pg_temp.res((select count(*) from private.email_outbox where kind = 'invitation' and to_email = 'parent1@example.com') = 1, 'one email to confirm, not two');
  update private.invitation_requests set mailed_at = now() - interval '25 hours' where email = 'parent1@example.com';
  perform set_config('request.headers', '{"cf-connecting-ip":"2001:db8:1:2::1"}', true); perform public.ask_invitation('parent1@example.com', true, true); perform public.ask_invitation('parent1@example.com', true, true);
  r := r || pg_temp.res((select count(*) from private.email_outbox where kind = 'invitation' and to_email = 'parent1@example.com') = 2, 'a lost email can be asked for again, once a day');
  for n in 10..18 loop perform set_config('request.headers', format('{"cf-connecting-ip":"2001:db8:1:2::%s"}', n), true); perform public.ask_invitation('parent' || n || '@example.com', true, true); end loop;
  r := r || pg_temp.res((select count(*) from private.invitation_requests where email ~ '^parent1[0-9]@') = 4, 'one home''s version 6 addresses count as one network');
  q := (select key::text from private.invitation_requests where email = 'parent1@example.com');
  perform set_config('role', 'anon', true); perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  r := r || pg_temp.res(public.invitation_link(q::uuid, 'confirm') and public.invitation_link(q::uuid, 'confirm'), 'the link confirms, and twice is fine');
  r := r || pg_temp.res(not public.invitation_link(gen_random_uuid(), 'confirm') and pg_temp.says(format('select public.invitation_link(%L, ''other'')', q)) like 'That link%', 'a made-up link does nothing');
  r := r || pg_temp.res(pg_temp.refused('select public.owner_invitations()'), 'a visitor can''t see the list');
  perform pg_temp.as_user(cpa); r := r || pg_temp.res(pg_temp.refused('select public.owner_invitations()') and pg_temp.refused('select public.owner_invitation_answered(gen_random_uuid())'), 'nor can a parent');
  perform pg_temp.as_user(cta); r := r || pg_temp.res(pg_temp.refused('select public.owner_invitations()'), 'nor a teen');
  perform pg_temp.as_admin(); update private.invitation_requests set asked_at = now() - interval '8 days', mailed_at = now() - interval '8 days';
  perform private.housekeeping();
  r := r || pg_temp.res((select count(*) from private.invitation_requests) = 1, 'not confirmed in a week: deleted by the nightly job');
  r := r || pg_temp.res((select count(*) from private.email_outbox where kind = 'invitation' and to_email <> 'parent1@example.com') = 0, '…and so are the emails waiting for them');
  r := r || pg_temp.res((select network from private.invitation_requests) = '', 'the network is forgotten after a day');
  perform set_config('role', 'anon', true);
  r := r || pg_temp.res(public.invitation_link(q::uuid, 'remove') and not public.invitation_link(q::uuid, 'remove'), 'and the link deletes at once');
  perform pg_temp.as_admin();
  r := r || pg_temp.res(not exists (select 1 from private.email_outbox where to_email = 'parent1@example.com'), 'the address is gone from the email queue too');

  -- ------------------------------------------------------------------ what the account is for
  perform pg_temp.as_user(cpa);
  r := r || pg_temp.res(pg_temp.says('select public.save_account_purpose(''savings'', ''salary'')') like 'Fill in your details%', 'details come first');
  perform pg_temp.as_admin();
  insert into public.parent_legal (parent_id, family_id, legal_first_name, legal_last_name, date_of_birth, address_line1, suburb, state, postcode, mobile, tax_resident_au) select id, family_id, 'Ann', 'Test', '1982-04-05', '1 Test Street', 'Sydney', 'NSW', '2000', '0400000000', true from public.parents where id in (pa, pb);
  perform pg_temp.as_user(cpa); perform public.save_account_purpose('education', 'salary');
  r := r || pg_temp.res(pg_temp.says('select public.save_account_purpose(''crime'', ''salary'')') like 'Choose what%', 'only the listed answers');
  r := r || pg_temp.res(pg_temp.says('select public.save_account_purpose(''savings'', ''lottery'')') like 'Choose where%', 'for the money too');
  perform pg_temp.as_admin();
  r := r || pg_temp.res((select account_purpose from public.parent_legal where parent_id = pa) = 'education' and (select account_purpose from public.parent_legal where parent_id = pb) is null, 'saved for this parent only');
  perform pg_temp.as_user(cta); r := r || pg_temp.res(pg_temp.refused('select public.save_account_purpose(''savings'', ''salary'')'), 'a teen can''t answer it');
  perform pg_temp.as_admin();
  r := r || pg_temp.res(exists (select 1 from private.pin_guarded_calls where path = '/rpc/save_account_purpose'), 'behind the PIN');
  perform pg_temp.as_admin();
  -- Alerts lead to the teen they are about (migration 075).
  perform private.push_parents(fa, 'order', 'Order not placed', 'An order for Mia didn''t go through.', null, '/parent/invest/orders');
  r := r || pg_temp.res((select url from public.notifications where user_id = pa order by id desc limit 1) = '/parent/invest/orders?teen=' || ta, 'an alert about Mia opens on Mia');
  perform private.push_parents(fa, 'sale', 'Sold', 'Part of Leo''s World Shares was sold.', null, '/parent/invest/money?s=safety');
  r := r || pg_temp.res((select url from public.notifications where user_id = pa order by id desc limit 1) = '/parent/invest/money?s=safety&teen=' || t2, 'a name with ’s, and a link that already has a part');
  perform private.push_parents(fa, 'statement', 'Your statement is ready', 'The statement for November is ready.', null, '/parent/statements');
  r := r || pg_temp.res((select url from public.notifications where user_id = pa order by id desc limit 1) = '/parent/statements', 'no name: the link stays general');
  r := r || pg_temp.res((select bool_and(late_after >= interval '26 hours') from private.job_health where job in ('distribution_stub', 'birthdays', 'identity')), 'once-a-night jobs are not called late after ten minutes');
  update private.job_health set last_ok_at = now() - interval '27 hours' where job = 'birthdays';
  r := r || pg_temp.res(exists (select 1 from private.problems_now() where text like 'Birthday notices: running late%'), 'a late job is named in plain words');
  return query select unnest(r);
end $$;
select * from pg_temp.run_stage15e();
