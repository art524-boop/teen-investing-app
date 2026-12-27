-- Stage 14 checks (migrations 048–054): account opening, the identity stub, legal documents,
-- deposits and withdrawals through the stub payments provider, the $0 fee line, statements,
-- owner tools and sign-up invite codes. Legal and bank tables are readable only by that family's
-- parent (and the server); teens never see them; delete-family removes them.
--
-- Builds its own families inside the test (two made-up test families, one "real-looking" family
-- that exists only inside this run) and rolls everything back. Paste into the SQL editor, or run
-- with the Supabase MCP execute_sql. Every row should start with PASS.

create or replace function pg_temp.as_user(p_claims jsonb)
returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', coalesce(p_claims, '{}'::jsonb)::text, true);
  if p_claims is null then execute 'set local role anon';
  elsif p_claims ->> 'role' = 'service_role' then execute 'set local role service_role';
  else execute 'set local role authenticated'; end if;
end $$;
create or replace function pg_temp.as_admin()
returns void language plpgsql as $$ begin execute 'reset role'; perform set_config('request.jwt.claims', '', true); end $$;
create or replace function pg_temp.res(ok boolean, name text)
returns text language sql as $$ select (case when ok then 'PASS' else 'FAIL' end) || ' | ' || name $$;

create or replace function pg_temp.run_stage14_tests()
returns table (result text) language plpgsql as $$
declare
  r text[] := '{}';
  pa uuid := gen_random_uuid(); pb uuid := gen_random_uuid(); pr uuid := gen_random_uuid();
  ta uuid := gen_random_uuid(); tb uuid := gen_random_uuid(); tr uuid := gen_random_uuid(); ta2 uuid := gen_random_uuid();
  fa uuid; fb uuid; fr uuid;
  c_pa jsonb; c_pa_old jsonb; c_pb jsonb; c_pr jsonb; c_ta jsonb; c_owner jsonb; c_svc jsonb;
  j jsonb; n bigint; x numeric; y numeric; s text; e text; h text; d uuid; oid uuid; docs uuid[];
  now_s bigint := extract(epoch from now())::bigint;
begin
    -- These checks walk every step of opening an account, so every family is asked (Stage 16's setting).
    update public.app_settings set value = 1 where key = 'ask_details';
  begin
    perform pg_temp.as_admin();
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values (pa, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 's14-a-' || pa || '@example.com', '', '{"provider":"email","test_account":true}', '{"family_name":"S14 A","display_name":"Alex","consent":"true"}', now(), now()),
           (pb, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 's14-b-' || pb || '@example.com', '', '{"provider":"email","test_account":true}', '{"family_name":"S14 B","display_name":"Bea","consent":"true"}', now(), now()),
           (pr, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rollback-only-' || pr || '@rollback-only.net', '', '{"provider":"email"}', '{"family_name":"Rollback Only","display_name":"Riley","consent":"true"}', now(), now());
    select (raw_app_meta_data ->> 'family_id')::uuid into fa from auth.users where id = pa;
    select (raw_app_meta_data ->> 'family_id')::uuid into fb from auth.users where id = pb;
    select (raw_app_meta_data ->> 'family_id')::uuid into fr from auth.users where id = pr;
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values (ta, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ta || '@teens.invalid', '', jsonb_build_object('role','teen','family_id',fa), '{}', now(), now()),
           (tb, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', tb || '@teens.invalid', '', jsonb_build_object('role','teen','family_id',fb), '{}', now(), now()),
           (tr, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', tr || '@teens.invalid', '', jsonb_build_object('role','teen','family_id',fr), '{}', now(), now());
    insert into public.teens (id, family_id, nickname, age_band, avatar, username, consent_at) values
      (ta, fa, 'Jamie', 14, 'koala', 's14_a_' || left(ta::text, 6), now()),
      (tb, fb, 'Bo', 15, 'fox', 's14_b_' || left(tb::text, 6), now()),
      (tr, fr, 'Rae', 16, 'owl', 's14_r_' || left(tr::text, 6), now());
    -- A fresh authenticator sign-in (amr totp now) stands in for "just entered the code".
    c_pa := jsonb_build_object('sub', pa, 'role', 'authenticated', 'aal', 'aal2', 'session_id', gen_random_uuid(),
      'app_metadata', jsonb_build_object('role','parent','family_id',fa), 'amr', jsonb_build_array(jsonb_build_object('method','totp','timestamp', now_s)));
    c_pa_old := c_pa || jsonb_build_object('amr', jsonb_build_array(jsonb_build_object('method','totp','timestamp', now_s - 900)));
    c_pb := jsonb_build_object('sub', pb, 'role', 'authenticated', 'aal', 'aal2', 'session_id', gen_random_uuid(),
      'app_metadata', jsonb_build_object('role','parent','family_id',fb), 'amr', jsonb_build_array(jsonb_build_object('method','totp','timestamp', now_s)));
    c_pr := jsonb_build_object('sub', pr, 'role', 'authenticated', 'aal', 'aal2', 'session_id', gen_random_uuid(),
      'app_metadata', jsonb_build_object('role','parent','family_id',fr), 'amr', jsonb_build_array(jsonb_build_object('method','totp','timestamp', now_s)));
    c_ta := jsonb_build_object('sub', ta, 'role', 'authenticated', 'aal', 'aal1', 'app_metadata', jsonb_build_object('role','teen','family_id',fa));
    c_owner := jsonb_build_object('sub', pb, 'role', 'authenticated', 'aal', 'aal2', 'app_metadata', jsonb_build_object('role','owner'));
    -- (the owner here signs in as a user that exists, so 'decided_by' and 'created_by' point at a real row)
    c_svc := jsonb_build_object('role', 'service_role');

    -- ================================================= the go-live switches are on, as on the live project
    r := r || pg_temp.res(coalesce(private.setting('signup_requires_code'), 0) = 1, 'switch: signup_requires_code is on');
    r := r || pg_temp.res(coalesce(private.setting('deposits_only'), 0) = 1, 'switch: deposits_only is on');

    -- ================================================= account opening
    perform pg_temp.as_user(c_pa);
    j := public.account_state();
    r := r || pg_temp.res(j ->> 'identity' = 'not_started' and (j -> 'missing') ? 'you' and (j -> 'missing') ? 'teen' and not (j ->> 'complete')::boolean,
      'a new family: identity not started, "you" and "teen" missing, not complete');
    -- recent-auth gate: an authenticator sign-in older than 5 minutes (no PIN) is asked for the code again
    perform pg_temp.as_user(c_pa_old);
    begin perform public.save_parent_legal('{}'); r := r || pg_temp.res(false, 'no PIN + old sign-in: account changes ask for the authenticator code');
    exception when others then get stacked diagnostics h = pg_exception_hint; r := r || pg_temp.res(h = 'totp_required', 'no PIN + old sign-in: account changes ask for the authenticator code (hint totp_required)'); end;
    perform pg_temp.as_user(c_pa);
    begin perform public.save_parent_legal('{"legal_first_name":"Alex","legal_last_name":"Smith","date_of_birth":"2012-01-01","address_line1":"1 Test St","suburb":"Sydney","state":"NSW","postcode":"2000","mobile":"0412345678","tax_resident_au":true}');
      r := r || pg_temp.res(false, 'under 18 refused');
    exception when others then r := r || pg_temp.res(sqlerrm ilike '%18%', 'under 18 refused: ' || sqlerrm); end;
    begin perform public.save_parent_legal('{"legal_first_name":"Alex","legal_last_name":"Smith","date_of_birth":"1985-03-04","address_line1":"PO Box 12","suburb":"Sydney","state":"NSW","postcode":"2000","mobile":"0412345678","tax_resident_au":true}');
      r := r || pg_temp.res(false, 'PO box refused');
    exception when others then r := r || pg_temp.res(sqlerrm ilike '%PO box%', 'PO box refused: ' || sqlerrm); end;
    begin perform public.save_parent_legal('{"legal_first_name":"Alex","legal_last_name":"Smith","date_of_birth":"1985-03-04","address_line1":"1 Test St","suburb":"Sydney","state":"NSW","postcode":"2000","mobile":"0212345678","tax_resident_au":true}');
      r := r || pg_temp.res(false, 'a landline instead of a mobile refused');
    exception when others then r := r || pg_temp.res(sqlerrm ilike '%mobile%', 'a landline instead of a mobile refused'); end;
    j := public.save_parent_legal('{"legal_first_name":"Alex","legal_last_name":"Smith","date_of_birth":"1985-03-04","address_line1":"1 Test St","suburb":"Sydney","state":"nsw","postcode":"2000","mobile":"+61 412 345 678","tax_resident_au":true}');
    r := r || pg_temp.res(j -> 'parent' ->> 'mobile' = '0412345678' and j -> 'parent' ->> 'state' = 'NSW' and not ((j -> 'missing') ? 'you'), 'parent details saved (mobile and state tidied), "you" done');
    begin perform public.save_teen_legal(ta, '{"legal_first_name":"Jamie","legal_last_name":"Smith","date_of_birth":"2000-01-01","relationship":"parent"}');
      r := r || pg_temp.res(false, 'teen aged 18+ refused');
    exception when others then r := r || pg_temp.res(true, 'teen outside 13–17 refused: ' || sqlerrm); end;
    j := public.save_teen_legal(ta, jsonb_build_object('legal_first_name','Jamie','legal_last_name','Smith','date_of_birth', (current_date - interval '14 years 2 months')::date,'relationship','parent'));
    r := r || pg_temp.res(j -> 'teens' -> 0 ->> 'account_name' = 'Alex Smith ATF Jamie Smith', 'account name "Alex Smith ATF Jamie Smith"');
    begin perform public.save_teen_legal(tb, '{"legal_first_name":"X","legal_last_name":"Y","date_of_birth":"2011-01-01","relationship":"parent"}');
      r := r || pg_temp.res(false, 'a parent can''t save another family''s teen');
    exception when others then r := r || pg_temp.res(true, 'a parent can''t save another family''s teen'); end;
    j := public.save_tfn_choice(ta, 'not_provided');
    r := r || pg_temp.res(j -> 'teens' -> 0 ->> 'tfn_choice' = 'not_provided' and not ((j -> 'missing') ? 'tfn'), 'TFN: only the choice is stored');
    select count(*) into n from information_schema.columns
     where table_schema in ('public', 'private') and (column_name ilike '%tfn%' or column_name ilike '%tax_file%') and column_name not in ('tfn_choice', 'tfn_choice_at');
    r := r || pg_temp.res(n = 0, 'no column anywhere can hold a tax file number');
    perform pg_temp.as_admin();
    select array_agg(id) into docs from private.docs_to_accept();
    perform pg_temp.as_user(c_pa);
    r := r || pg_temp.res(cardinality(docs) = 3, 'three documents to accept (general advice warning, terms, privacy); the FSG waits for a licence');
    j := public.accept_documents(docs);
    r := r || pg_temp.res(not ((j -> 'missing') ? 'documents') and (j -> 'missing') = '["submit"]'::jsonb, 'documents accepted; only "submit" left');
    select count(*) into n from public.legal_documents where body ~* 'AFSL [0-9]|licence number [0-9]|ABN [0-9]';
    r := r || pg_temp.res(n = 0, 'documents carry no made-up licence numbers (placeholders only)');
    j := public.submit_account_opening();
    r := r || pg_temp.res(j ->> 'identity' = 'verified' and (j ->> 'complete')::boolean and j ->> 'identity_method' = 'stub_auto', 'test family: submitted, verified by the stub, complete');
    perform pg_temp.as_admin();
    select count(*) into n from public.audit_log where family_id = fa and action in ('account_details_saved', 'tfn_choice_saved', 'documents_accepted', 'account_opening_submitted', 'identity_check');
    r := r || pg_temp.res(n >= 5, 'account opening steps are in the audit log (' || n || ')');

    -- Family B: last name "Needsinfo" gives "needs more info" (test families only)
    perform pg_temp.as_user(c_pb);
    perform public.save_parent_legal('{"legal_first_name":"Bea","legal_last_name":"Needsinfo","date_of_birth":"1980-05-06","address_line1":"2 Test St","suburb":"Perth","state":"WA","postcode":"6000","mobile":"0498765432","tax_resident_au":false,"other_tax_countries":"New Zealand"}');
    perform public.save_teen_legal(tb, '{"legal_first_name":"Bo","legal_last_name":"Needsinfo","date_of_birth":"2011-02-03","relationship":"legal_guardian"}');
    perform public.save_tfn_choice(tb, 'provided');
    perform public.accept_documents(docs);
    j := public.submit_account_opening();
    r := r || pg_temp.res(j ->> 'identity' = 'needs_more_info', 'stub: a "Needsinfo" test family needs more info');

    -- The real-looking family (exists only inside this rolled-back run): stays pending
    perform pg_temp.as_user(c_pr);
    perform public.save_parent_legal('{"legal_first_name":"Riley","legal_last_name":"Jones","date_of_birth":"1979-07-08","address_line1":"3 Test St","suburb":"Hobart","state":"TAS","postcode":"7000","mobile":"0400111222","tax_resident_au":true}');
    perform public.save_teen_legal(tr, '{"legal_first_name":"Rae","legal_last_name":"Jones","date_of_birth":"2010-09-10","relationship":"parent"}');
    perform public.save_tfn_choice(tr, 'provided');
    perform public.accept_documents(docs);
    j := public.submit_account_opening();
    r := r || pg_temp.res(j ->> 'identity' = 'pending', 'a real family stays pending after submitting');
    perform public.save_nominated_account('Riley Jones', '062000', '222');
    j := public.request_deposit(tr, 100, 'payto', 's14-p2-real-001');
    r := r || pg_temp.res(j ->> 'status' = 'pending' and not (j ->> 'verified')::boolean, 'a real, unverified family: PayTo held as pending');

    -- ================================================= who can read what
    perform pg_temp.as_user(c_pb);
    select (select count(*) from public.parent_legal where family_id = fa) + (select count(*) from public.teen_legal where family_id = fa)
         + (select count(*) from public.identity_checks where family_id = fa) + (select count(*) from public.document_acceptances where family_id = fa) into n;
    r := r || pg_temp.res(n = 0, 'family B reads none of A''s legal rows');
    perform pg_temp.as_user(c_pa);
    select count(*) into n from public.parent_legal;
    r := r || pg_temp.res(n = 1, 'a parent reads only their own legal details');
    perform pg_temp.as_user(c_ta);
    select (select count(*) from public.parent_legal) + (select count(*) from public.teen_legal) + (select count(*) from public.identity_checks)
         + (select count(*) from public.document_acceptances) + (select count(*) from public.nominated_accounts)
         + (select count(*) from public.deposits) + (select count(*) from public.withdrawals) into n;
    r := r || pg_temp.res(n = 0, 'a teen reads no legal, tax, bank, deposit or withdrawal rows');
    begin perform public.account_state(); r := r || pg_temp.res(false, 'a teen can''t open account_state');
    exception when others then r := r || pg_temp.res(true, 'a teen can''t open account_state'); end;
    begin perform public.request_deposit(ta, 10, 'payto', 'teen-try-0001'); r := r || pg_temp.res(false, 'a teen can''t add money');
    exception when others then r := r || pg_temp.res(true, 'a teen can''t add money'); end;
    begin perform public.monthly_statement(ta, current_date); r := r || pg_temp.res(false, 'a teen can''t open statements (account name is legal detail)');
    exception when others then r := r || pg_temp.res(true, 'a teen can''t open statements (account name is legal detail)'); end;
    perform pg_temp.as_user(null);
    select count(*) into n from public.legal_documents;
    r := r || pg_temp.res(n >= 5, 'signed out: legal documents are readable (' || n || ')');
    begin select count(*) into n from public.parent_legal; r := r || pg_temp.res(n = 0, 'signed out: no legal details');
    exception when others then r := r || pg_temp.res(true, 'signed out: no legal details'); end;
    -- no direct writes
    perform pg_temp.as_user(c_pa);
    foreach s in array array[
      format('update public.parent_legal set legal_last_name = %L', 'Hacked'),
      format('insert into public.identity_checks (parent_id, family_id, status, method) values (%L, %L, %L, %L)', pa, fa, 'verified', 'owner_manual'),
      format('update public.identity_checks set status = %L', 'verified'),
      format('insert into public.deposits (family_id, teen_id, method, amount, status, reference) values (%L, %L, %L, 100, %L, %L)', fa, ta, 'payto', 'cleared', 'X'),
      format('update public.wallets set free_cash = 1000000 where teen_id = %L', ta),
      format('insert into public.nominated_accounts (family_id, account_name, bsb, account_last3) values (%L, %L, %L, %L)', fb, 'X', '062000', '123'),
      format('update public.fee_settings set flat = 0'),
      format('insert into public.document_acceptances (parent_id, family_id, document_id) values (%L, %L, %L)', pa, fa, docs[1]),
      format('insert into public.legal_documents (kind, version, title, summary, body) values (%L, 99, %L, %L, %L)', 'terms', 'X', 'X', 'X')] loop
      begin
        execute s;
        get diagnostics n = row_count;
        r := r || pg_temp.res(n = 0, 'no direct write: ' || left(s, 60));
      exception when others then r := r || pg_temp.res(true, 'no direct write: ' || left(s, 60)); end;
    end loop;

    -- ================================================= deposits (stub payments provider)
    perform pg_temp.as_user(c_pa);
    begin perform public.request_deposit(ta, 100, 'payto', 's14-dep-nobank-01'); r := r || pg_temp.res(false, 'PayTo needs a bank account first');
    exception when others then get stacked diagnostics h = pg_exception_hint; r := r || pg_temp.res(h = 'need_bank', 'PayTo needs a bank account first (hint need_bank)'); end;
    begin perform public.save_nominated_account('Alex Smith', '06200', '123'); r := r || pg_temp.res(false, '5-digit BSB refused');
    exception when others then r := r || pg_temp.res(true, '5-digit BSB refused'); end;
    begin perform public.save_nominated_account('Alex Smith', '062-000', '12345678'); r := r || pg_temp.res(false, 'a full account number is refused (only the last 3 are kept)');
    exception when others then r := r || pg_temp.res(true, 'a full account number is refused (only the last 3 are kept)'); end;
    j := public.save_nominated_account('Alex Smith', '062-000', '678');
    r := r || pg_temp.res(j -> 'bank' ->> 'bsb' = '062000' and j -> 'bank' ->> 'account_last3' = '678', 'bank account saved: name, BSB, last 3 digits');
    select free_cash into x from public.wallets where teen_id = ta;
    j := public.request_deposit(ta, 250, 'payto', 's14-dep-payto-01');
    select free_cash into y from public.wallets where teen_id = ta;
    r := r || pg_temp.res(j ->> 'status' = 'cleared' and y = x + 250 and j ->> 'reference' ~ '^TI', 'PayTo, verified family: cleared at once, $250 in the cash account, reference TI…');
    j := public.request_deposit(ta, 250, 'payto', 's14-dep-payto-01');
    select free_cash into x from public.wallets where teen_id = ta;
    r := r || pg_temp.res((j ->> 'repeat')::boolean and x = y, 'the same request twice adds the money once');
    j := public.request_deposit(ta, 40.13, 'payto', 's14-dep-fail-01');
    select free_cash into y from public.wallets where teen_id = ta;
    r := r || pg_temp.res(j ->> 'status' = 'failed' and y = x and j ->> 'fail_reason' is not null, 'stub: an amount ending in 13 cents fails, nothing added');
    j := public.request_deposit(ta, 75, 'bank_transfer', 's14-dep-bt-0001');
    d := (j ->> 'id')::uuid;
    r := r || pg_temp.res(j ->> 'status' = 'requested', 'bank transfer: requested (waits for the money to arrive)');
    perform pg_temp.as_admin();
    update public.deposits set requested_at = now() - interval '1 minute' where id = d;
    perform private.payments_tick();
    select status into s from public.deposits where id = d;
    r := r || pg_temp.res(s = 'pending', 'bank transfer: pending on the next run');
    perform private.payments_tick();
    select status into s from public.deposits where id = d;
    select free_cash into x from public.wallets where teen_id = ta;
    r := r || pg_temp.res(s = 'cleared' and x = y + 75, 'bank transfer: cleared on the run after, $75 added');
    -- unverified (needs more info) family: PayTo is held pending, no money added
    perform pg_temp.as_user(c_pb);
    perform public.save_nominated_account('Bea Needsinfo', '062000', '111');
    select free_cash into x from public.wallets where teen_id = tb;
    j := public.request_deposit(tb, 100, 'payto', 's14-dep-b-00001');
    select free_cash into y from public.wallets where teen_id = tb;
    r := r || pg_temp.res(j ->> 'status' = 'pending' and y = x and not (j ->> 'verified')::boolean, 'not verified yet: PayTo held as pending, nothing added');
    begin perform public.request_withdrawal(tb, 10, 's14-wd-b-000001', 'school'); r := r || pg_temp.res(false, 'not verified: withdrawals refused');
    exception when others then get stacked diagnostics h = pg_exception_hint; r := r || pg_temp.res(h = 'not_verified', 'not verified: withdrawals refused (hint not_verified)'); end;

    -- ================================================= withdrawals
    perform pg_temp.as_user(c_pa);
    select free_cash into x from public.wallets where teen_id = ta;
    begin perform public.request_withdrawal(ta, x + 1, 's14-wd-over-001', 'school'); r := r || pg_temp.res(false, 'withdrawing more than the free cash is refused');
    exception when others then r := r || pg_temp.res(sqlerrm ilike '%cash account has%', 'withdrawing more than the free cash is refused: ' || sqlerrm); end;
    j := public.request_withdrawal(ta, 50, 's14-wd-ok-0001', 'school');
    select free_cash into y from public.wallets where teen_id = ta;
    r := r || pg_temp.res(j ->> 'status' = 'requested' and y = x - 50 and j ->> 'account_last3' = '678', 'withdrawal: requested, $50 taken from the cash account, to the account ending 678');
    j := public.request_withdrawal(ta, 50, 's14-wd-ok-0001', 'school');
    select free_cash into x from public.wallets where teen_id = ta;
    r := r || pg_temp.res((j ->> 'repeat')::boolean and x = y, 'the same withdrawal twice takes the money once');
    j := public.request_withdrawal(ta, 20.13, 's14-wd-fail-001', 'school');
    d := (j ->> 'id')::uuid;
    perform pg_temp.as_admin();
    update public.withdrawals set requested_at = now() - interval '1 minute' where family_id = fa;
    perform private.payments_tick();
    perform private.payments_tick();
    select status into s from public.withdrawals where id = d;
    select free_cash into y from public.wallets where teen_id = ta;
    r := r || pg_temp.res(s = 'failed' and y = x, 'stub: a failed withdrawal puts the money back');
    select count(*) into n from public.withdrawals where family_id = fa and status = 'paid';
    r := r || pg_temp.res(n = 1, 'the good withdrawal is paid');

    -- ================================================= fee line and the stub broker
    perform pg_temp.as_admin();
    update public.fee_settings set flat = 1.50 where key = 'order';
    perform set_config('app.now', '2026-06-15 11:00+10', true);  -- a Monday, market open
    perform pg_temp.as_user(c_pa);
    select free_cash into x from public.wallets where teen_id = ta;
    j := public.invest_now(ta, '[{"etf_code":"EX07","amount":100}]', 's14-now-fee-001');
    oid := (j ->> 'order_id')::uuid;
    select free_cash into y from public.wallets where teen_id = ta;
    perform pg_temp.as_admin();
    select fee, broker into x, s from public.orders where id = oid;
    r := r || pg_temp.res(x = 1.50 and s = 'stub', 'fee from the settings table is charged once ($1.50 here), order sent to the stub broker');
    select free_cash into x from public.wallets where teen_id = ta;
    update public.fee_settings set flat = 0 where key = 'order';
    perform pg_temp.as_user(c_pa);
    j := public.trade_confirmation(oid);
    r := r || pg_temp.res(j ->> 'account_name' = 'Alex Smith ATF Jamie Smith' and (j ->> 'fee')::numeric = 1.50 and (j ->> 'total')::numeric = 101.50 and j ->> 'broker_ref' is null and j ->> 'settles_on' = '2026-06-17',
      'trade confirmation: account name, fee, total, no stand-in reference, settles T+2 (Wed 17 Jun)');
    perform pg_temp.as_user(c_pb);
    begin perform public.trade_confirmation(oid); r := r || pg_temp.res(false, 'family B can''t open A''s confirmation');
    exception when others then r := r || pg_temp.res(true, 'family B can''t open A''s confirmation'); end;
    perform pg_temp.as_user(c_pa);
    j := public.monthly_statement(ta, '2026-06-01');
    r := r || pg_temp.res(j ->> 'account_name' = 'Alex Smith ATF Jamie Smith' and (j ->> 'fees')::numeric = 1.50 and jsonb_array_length(j -> 'orders') = 1, 'monthly statement: account name, the order and its fee');
    j := public.tax_summary(ta, 2026);
    r := r || pg_temp.res(j ->> 'from' = '2025-07-01' and j ->> 'to' = '2026-06-30' and jsonb_array_length(j -> 'purchases') = 1, 'tax summary: 1 July to 30 June, the purchase listed');
    perform set_config('app.now', '', true);
    perform pg_temp.as_user(c_pb);
    begin perform public.monthly_statement(ta, current_date); r := r || pg_temp.res(false, 'family B can''t open A''s statement');
    exception when others then r := r || pg_temp.res(true, 'family B can''t open A''s statement'); end;

    -- ================================================= owner tools
    perform pg_temp.as_user(c_pa);
    begin perform public.owner_mark_verified(fr); r := r || pg_temp.res(false, 'a parent can''t mark a family verified');
    exception when others then r := r || pg_temp.res(true, 'a parent can''t mark a family verified'); end;
    begin perform public.owner_create_signup_code(1, 30, null); r := r || pg_temp.res(false, 'a parent can''t make invite codes');
    exception when others then r := r || pg_temp.res(true, 'a parent can''t make invite codes'); end;
    -- Migration 054: the owner needs the authenticator for every owner call.
    perform pg_temp.as_user(c_owner || jsonb_build_object('aal', 'aal1'));
    begin perform public.owner_families(); r := r || pg_temp.res(false, 'owner without the authenticator: families refused');
    exception when others then r := r || pg_temp.res(sqlstate = '42501', 'owner without the authenticator: families refused'); end;
    begin perform public.owner_mark_verified(fr); r := r || pg_temp.res(false, 'owner without the authenticator: manual verify refused');
    exception when others then r := r || pg_temp.res(sqlstate = '42501', 'owner without the authenticator: manual verify refused'); end;
    begin perform public.owner_create_signup_code(1, 30, null); r := r || pg_temp.res(false, 'owner without the authenticator: invite codes refused');
    exception when others then r := r || pg_temp.res(sqlstate = '42501', 'owner without the authenticator: invite codes refused'); end;
    begin perform public.owner_feedback(); r := r || pg_temp.res(false, 'owner without the authenticator: feedback refused');
    exception when others then r := r || pg_temp.res(sqlstate = '42501', 'owner without the authenticator: feedback refused'); end;
    perform pg_temp.as_user(c_owner);
    j := public.owner_families();
    r := r || pg_temp.res(exists (select 1 from jsonb_array_elements(j) el where (el ->> 'id')::uuid = fr)
      and not exists (select 1 from jsonb_array_elements(j) el where (el ->> 'id')::uuid in (fa, fb)), 'owner sees real families only (test families left out)');
    begin perform public.owner_mark_verified(fa); r := r || pg_temp.res(false, 'owner can''t hand-verify a test family');
    exception when others then r := r || pg_temp.res(true, 'owner can''t hand-verify a test family (they verify automatically)'); end;
    j := public.owner_mark_verified(fr);
    perform pg_temp.as_admin();
    select count(*) into n from public.audit_log where family_id = fr and action = 'identity_verified_manually'
       and details ->> 'by' = (c_owner ->> 'sub') and details ->> 'before' = 'pending' and created_at is not null;
    r := r || pg_temp.res(n = 1, 'Mark as verified (manual): audited with who and when');
    select method into s from public.identity_checks where family_id = fr;
    r := r || pg_temp.res(s = 'owner_manual', 'the check now says verified by the owner');
    perform private.payments_tick();
    select status into s from public.deposits where teen_id = tr;
    r := r || pg_temp.res(s = 'cleared', 'once verified, the held PayTo payment clears on the next run');

    -- ================================================= invite codes
    perform pg_temp.as_user(c_owner);
    j := public.owner_create_signup_code(1, 30, 'S14 rollback');
    s := j ->> 'code';
    r := r || pg_temp.res(s ~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$' and (j ->> 'expires_at')::timestamptz between now() + interval '29 days' and now() + interval '31 days',
      'invite code: 8 characters, no look-alikes, 30 days');
    perform pg_temp.as_admin();
    select count(*) into n from public.signup_codes where code_hash = private.signup_code_hash(s) and hint = right(s, 2);
    r := r || pg_temp.res(n = 1 and not exists (select 1 from public.signup_codes where code_hash = s), 'only the code''s hash is stored');
    perform pg_temp.as_user(c_pa);
    begin perform public.svc_signup_ticket(s, repeat('a', 64)); r := r || pg_temp.res(false, 'only the server can turn a code into a ticket');
    exception when others then r := r || pg_temp.res(true, 'only the server can turn a code into a ticket'); end;
    begin select count(*) into n from public.signup_codes; r := r || pg_temp.res(n = 0, 'parents can''t list invite codes');
    exception when others then r := r || pg_temp.res(true, 'parents can''t list invite codes'); end;
    perform pg_temp.as_user(c_svc);
    r := r || pg_temp.res(public.svc_signup_ticket(lower(s), encode(extensions.digest('s14-ticket-1', 'sha256'), 'hex')), 'server: a valid code (any case) gives a ticket');
    r := r || pg_temp.res(not public.svc_signup_ticket('ZZZZZZZZ', encode(extensions.digest('s14-ticket-x', 'sha256'), 'hex')), 'server: a wrong code gives no ticket');
    perform pg_temp.as_admin();
    d := gen_random_uuid();
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values (d, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 's14-c-' || d || '@example.com', '', '{"provider":"email","test_account":true}',
            '{"family_name":"S14 C","display_name":"Cy","consent":"true","signup_ticket":"s14-ticket-1"}', now(), now());
    select uses into n from public.signup_codes where code_hash = private.signup_code_hash(s);
    r := r || pg_temp.res(n = 1 and not ((select raw_user_meta_data from auth.users where id = d) ? 'signup_ticket')
      and exists (select 1 from private.signup_code_uses u where u.user_id = d), 'sign-up with the ticket uses the code once; the ticket isn''t kept on the user');
    perform pg_temp.as_user(c_svc);
    r := r || pg_temp.res(not public.svc_signup_ticket(s, encode(extensions.digest('s14-ticket-2', 'sha256'), 'hex')), 'a used-up code gives no ticket (one family each)');
    perform pg_temp.as_admin();
    update public.signup_codes set uses = 0, expires_at = now() - interval '1 minute' where code_hash = private.signup_code_hash(s);
    perform pg_temp.as_user(c_svc);
    r := r || pg_temp.res(not public.svc_signup_ticket(s, encode(extensions.digest('s14-ticket-3', 'sha256'), 'hex')), 'an expired code gives no ticket');
    perform public.svc_signup_failure(array['dev:s14dev', 'ip:203.0.113.99']);
    perform public.svc_signup_failure(array['dev:s14dev', 'ip:203.0.113.99']);
    perform public.svc_signup_failure(array['dev:s14dev', 'ip:203.0.113.99']);
    perform public.svc_signup_failure(array['dev:s14dev', 'ip:203.0.113.99']);
    r := r || pg_temp.res(public.svc_signup_blocked(array['dev:s14dev']) is null, '4 wrong codes from a device: not blocked yet');
    perform public.svc_signup_failure(array['dev:s14dev', 'ip:203.0.113.99']);
    r := r || pg_temp.res(public.svc_signup_blocked(array['dev:s14dev']) > now() and public.svc_signup_blocked(array['ip:203.0.113.99']) is null,
      '5th wrong code: the device is blocked; the network (limit 10) is not yet');

    -- ================================================= go-live switch: steady plan deposits
    perform pg_temp.as_admin();
    select count(*) into n from cron.job where jobname = 'minute-tick' and active;
    r := r || pg_temp.res(n = 1, 'the payments job runs every minute');

    -- ================================================= go-live review fixes
    -- A teen added after the family was verified: money waits until their account is open.
    perform pg_temp.as_admin();
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values (ta2, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ta2 || '@teens.invalid', '', jsonb_build_object('role','teen','family_id',fa), '{}', now(), now());
    insert into public.teens (id, family_id, nickname, age_band, avatar, username, consent_at) values (ta2, fa, 'Kit', 13, 'owl', 's14_a2_' || left(ta2::text, 6), now());
    r := r || pg_temp.res(private.family_verified(fa) and not private.teen_account_open(ta2), 'a teen added after verification: family verified, teen''s account not open');
    -- Steady plan after go-live: the daily job holds this teen's money too (migration 059).
    update public.app_settings set value = 1 where key = 'deposits_only';
    perform set_config('app.now', to_char(now() at time zone 'Australia/Sydney', 'YYYY-MM-DD') || ' 10:00+11', true);
    update public.plans set active = true, amount = 40, frequency = 'weekly', etf_split = '{"EX07":100}', auto_amount = 100,
                            next_due = private.syd_today() where teen_id = ta2 and kind = 'steady';
    perform private.steady_tick();
    select steady_cash into x from public.wallets where teen_id = ta2;
    select status into s from public.deposits where teen_id = ta2 and source = 'steady_plan';
    r := r || pg_temp.res(s = 'pending' and x = 0, 'steady plan: held (pending, $0 in steady cash) while the teen''s account isn''t open');
    perform set_config('app.now', '', true);
    perform pg_temp.as_user(c_pa);
    j := public.request_deposit(ta2, 60, 'payto', 's14-dep-ta2-0001');
    r := r || pg_temp.res(j ->> 'status' = 'pending' and not (j ->> 'verified')::boolean, 'their deposit is held (pending), and the phone is told so');
    perform pg_temp.as_admin();
    perform private.payments_tick();
    select free_cash into x from public.wallets where teen_id = ta2;
    select status into s from public.deposits where teen_id = ta2 and source = 'parent';
    r := r || pg_temp.res(s = 'pending' and x = 0, 'the payments job doesn''t clear it while the teen''s details are missing');
    perform private.server_add_money(ta2, 30);
    perform pg_temp.as_user(c_pa);
    begin perform public.request_withdrawal(ta2, 10, 's14-wd-ta2-0001', 'school'); r := r || pg_temp.res(false, 'no withdrawal for a teen whose account isn''t open');
    exception when others then get stacked diagnostics h = pg_exception_hint; r := r || pg_temp.res(h = 'need_teen', 'no withdrawal for a teen whose account isn''t open: ' || sqlerrm); end;
    j := public.account_state();
    r := r || pg_temp.res(exists (select 1 from jsonb_array_elements(j -> 'teens') el where el ->> 'teen_id' = ta2::text and el ->> 'account_name' is null),
      'the account has no name yet (statements show "Not opened yet")');
    perform public.save_teen_legal(ta2, jsonb_build_object('legal_first_name','Kit','legal_last_name','Smith','date_of_birth', (current_date - interval '13 years 3 months')::date, 'relationship','parent'));
    perform pg_temp.as_admin();
    r := r || pg_temp.res(not private.teen_account_open(ta2), 'legal details alone don''t open it (the TFN choice is still missing)');
    perform pg_temp.as_user(c_pa);
    perform public.save_tfn_choice(ta2, 'not_provided');
    perform pg_temp.as_admin();
    perform private.payments_tick();
    select free_cash into x from public.wallets where teen_id = ta2;
    select status into s from public.deposits where teen_id = ta2 and source = 'parent';
    r := r || pg_temp.res(s = 'cleared' and x = 90, 'once the details and TFN choice are saved, the held deposit clears ($' || x || ')');
    select status into s from public.deposits where teen_id = ta2 and source = 'steady_plan';
    select steady_cash into y from public.wallets where teen_id = ta2;
    r := r || pg_temp.res(s = 'cleared' and y = 40, 'and the held steady-plan deposit clears into steady cash ($' || y || ')');

    -- "Test family" is a flag only the server sets, not the name or the email address.
    update public.families set name = 'E2E Lookalike' where id = fr;
    update auth.users set email = 'e2e-lookalike-' || pr || '@rollback-only.net' where id = pr;
    r := r || pg_temp.res(not private.is_test_family(fr), 'an "E2E…" family name and an "e2e-" address don''t make a test family');
    update auth.users set raw_user_meta_data = raw_user_meta_data || '{"test_account": true}' where id = pr;
    r := r || pg_temp.res(not private.is_test_family(fr), 'a flag in user_metadata (which a parent can edit) doesn''t either');
    update auth.users set raw_app_meta_data = raw_app_meta_data || '{"test_account": true}' where id = pr;
    r := r || pg_temp.res(private.is_test_family(fr), 'the server-only flag (app_metadata) does');
    update auth.users set raw_app_meta_data = raw_app_meta_data - 'test_account' where id = pr;
    select count(*) into n from public.families f where not f.is_demo and private.is_test_family(f.id)
      and not exists (select 1 from public.parents p join auth.users u on u.id = p.id where p.family_id = f.id
                       and (u.email ~* '@example\.(com|org|net)$' or u.email ~* '\.(test|invalid|example|localhost)$'));
    r := r || pg_temp.res(n = 0, 'every flagged family uses a reserved test address (' || n || ' don''t)');

    -- Sign-up without a code: a demo address alone isn't enough once codes are required.
    update public.app_settings set value = 1 where key = 'signup_requires_code';
    r := r || pg_temp.res(to_regclass('private.demo_signup_allow') is not null, 'demo sign-ups need an allowance from the demo-login server function');
    begin perform public.svc_demo_allow_signup('someone@example.com'); r := r || pg_temp.res(false, 'only @demo.invalid addresses can be allowed');
    exception when others then r := r || pg_temp.res(true, 'only @demo.invalid addresses can be allowed'); end;
    perform pg_temp.as_user(c_pa);
    begin perform public.svc_demo_allow_signup('demo-x@demo.invalid'); r := r || pg_temp.res(false, 'a parent can''t allow a demo sign-up');
    exception when others then r := r || pg_temp.res(sqlstate = '42501', 'a parent can''t allow a demo sign-up'); end;

    -- After go-live: add_practice_money is locked, the demo story still works.
    perform pg_temp.as_admin();
    r := r || pg_temp.res(position('add_practice_money' in pg_get_functiondef('private.demo_story(uuid, uuid, uuid)'::regprocedure)) = 0,
      'the demo story no longer calls add_practice_money');
    execute $sql$create or replace function public.add_practice_money(p_teen uuid, p_amount numeric, p_idempotency_key text default null)
      returns jsonb language plpgsql security definer set search_path = '' as $f$
      begin raise exception 'Please update the app. Money is now added by PayTo or bank transfer.' using errcode = 'P0001'; end $f$ $sql$;
    update public.app_settings set value = 1 where key = 'deposits_only';
    perform pg_temp.as_user(c_pa);
    begin perform public.add_practice_money(ta, 10); r := r || pg_temp.res(false, 'go-live: an old phone adding money is refused');
    exception when others then r := r || pg_temp.res(sqlerrm like 'Please update the app%', 'go-live: an old phone gets "' || sqlerrm || '", not "permission denied"'); end;
    perform pg_temp.as_admin();
    update public.families set is_demo = true where id = fr;
    perform private.demo_story(fr, pr, tr);
    select free_cash + steady_cash + coalesce((select sum(o.amount) from public.orders o where o.teen_id = tr and o.status in ('filled', 'waiting')), 0) into x
      from public.wallets where teen_id = tr;
    r := r || pg_temp.res(x >= 1500, 'go-live: the demo story still puts its $1,500 in (server path), $' || x || ' in cash and orders');
    update public.families set is_demo = false where id = fr;

    -- ================================================= delete-family removes it all
    perform private.delete_family(fa);
    select (select count(*) from public.parent_legal where family_id = fa) + (select count(*) from public.teen_legal where family_id = fa)
         + (select count(*) from public.identity_checks where family_id = fa) + (select count(*) from public.document_acceptances where family_id = fa)
         + (select count(*) from public.nominated_accounts where family_id = fa) + (select count(*) from public.deposits where family_id = fa)
         + (select count(*) from public.withdrawals where family_id = fa) into n;
    r := r || pg_temp.res(n = 0, 'delete-family removes legal details, identity check, acceptances, bank account, deposits and withdrawals');
    select count(*) into n from public.parent_legal where family_id = fb;
    r := r || pg_temp.res(n = 1, 'another family is untouched');

    raise exception 'stage14_rollback';
  exception when others then
    if sqlerrm <> 'stage14_rollback' then r := r || ('ERROR | ' || sqlerrm); end if;
  end;
  execute 'reset role';
  return query select unnest(r);
end $$;

select * from pg_temp.run_stage14_tests();
