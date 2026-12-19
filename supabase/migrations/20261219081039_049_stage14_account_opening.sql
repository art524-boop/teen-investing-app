-- Stage 14: build the real version (part 2: account opening).
--
-- Account opening, the identity-check stub, deposits and withdrawals through a stub payments
-- provider, a stub broker for orders, fees, statements, owner tools and sign-up invite codes.
--
-- Live-safe:
-- - New functions only, except: place_order / invest_now / cancel_order (same rules; they now
--   record a $0 fee and a stub broker reference), steady_tick (also writes a deposit record; it
--   only holds money back once "deposits_only" is turned on at go-live), the two sign-up triggers
--   (the invite-code check only applies once "signup_requires_code" is on) and pin_guarded (new
--   paths added; the existing ones are unchanged).
-- - Nothing the live 0.9.1 app calls changes what it returns.

-- ================================================================ helpers

-- Account opening needs a recent unlock: the parent PIN for a parent who has one, otherwise the
-- authenticator code in the last 5 minutes. The demo family is exempt (it has no real details).
create or replace function private.require_recent_auth()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (select 1 from public.families f where f.id = private.jwt_family_id() and f.is_demo) then return; end if;
  if exists (select 1 from public.parent_pins p where p.parent_id = auth.uid()) then
    if not private.parent_unlocked() then
      raise exception 'Enter your parent PIN to do this.' using errcode = '42501', hint = 'pin_required';
    end if;
    return;
  end if;
  if coalesce((select max((a ->> 'timestamp')::bigint) from jsonb_array_elements(
        case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end) a
       where a ->> 'method' in ('totp', 'mfa/totp')), 0) > extract(epoch from now()) - 300 then
    return;
  end if;
  raise exception 'Enter the 6-digit code from your authenticator app to do this.' using errcode = '42501', hint = 'totp_required';
end $$;

create or replace function private.clean_text(p text, p_max integer)
returns text language sql immutable set search_path = '' as $$
  select nullif(left(regexp_replace(btrim(coalesce(p, '')), '\s+', ' ', 'g'), p_max), '')
$$;

create or replace function private.age_on(p_dob date, p_day date)
returns integer language sql immutable set search_path = '' as $$
  select extract(year from age(p_day, p_dob))::integer
$$;

-- The account name: "Alex Smith ATF Jamie Smith" (as trustee for).
create or replace function private.account_name(p_teen uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select pl.legal_first_name || ' ' || pl.legal_last_name || ' ATF ' || tl.legal_first_name || ' ' || tl.legal_last_name
       from public.teen_legal tl join public.parent_legal pl on pl.family_id = tl.family_id
      where tl.teen_id = p_teen),
    (select p.display_name || ' ATF ' || t.nickname
       from public.teens t join public.families f on f.id = t.family_id and f.is_demo
       join public.parents p on p.family_id = t.family_id
      where t.id = p_teen))
$$;

-- The newest version of each document the parent must accept.
create or replace function private.docs_to_accept()
returns setof public.legal_documents language sql stable set search_path = '' as $$
  select distinct on (kind) * from public.legal_documents where needs_acceptance order by kind, version desc
$$;

-- Verified for money moves: the identity check passed (or the shared demo family / a demo copy).
create or replace function private.family_verified(p_family uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.families f where f.id = p_family and f.is_demo)
      or exists (select 1 from public.identity_checks i where i.family_id = p_family and i.status = 'verified')
$$;

-- What is still missing from account opening: you, teen, tfn, documents, submit.
create or replace function private.account_missing(p_family uuid)
returns text[] language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from public.families f where f.id = p_family and f.is_demo) then '{}'::text[] else
    array_remove(array[
      case when not exists (select 1 from public.parent_legal where family_id = p_family) then 'you' end,
      case when exists (select 1 from public.teens t where t.family_id = p_family
                         and not exists (select 1 from public.teen_legal l where l.teen_id = t.id)) then 'teen' end,
      case when exists (select 1 from public.teens t where t.family_id = p_family
                         and not exists (select 1 from public.teen_legal l where l.teen_id = t.id and l.tfn_choice is not null)) then 'tfn' end,
      case when exists (select 1 from private.docs_to_accept() d
                         where not exists (select 1 from public.document_acceptances a
                                            where a.document_id = d.id and a.family_id = p_family)) then 'documents' end,
      case when not exists (select 1 from public.identity_checks where family_id = p_family) then 'submit' end
    ], null) end
$$;

-- ================================================================ account opening

create or replace function public.account_state()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_family uuid := private.require_parent();
  v_demo boolean;
  v_parent uuid := auth.uid();
  pl public.parent_legal;
  ic public.identity_checks;
  na public.nominated_accounts;
  v_missing text[];
begin
  select coalesce(f.is_demo, false) into v_demo from public.families f where f.id = v_family;
  select * into pl from public.parent_legal where family_id = v_family;
  select * into ic from public.identity_checks where family_id = v_family;
  select * into na from public.nominated_accounts where family_id = v_family;
  v_missing := private.account_missing(v_family);
  return jsonb_build_object(
    'demo', v_demo,
    'complete', cardinality(v_missing) = 0,
    'missing', to_jsonb(v_missing),
    'identity', case when v_demo then 'verified' else coalesce(ic.status, 'not_started') end,
    'identity_reason', ic.reason,
    'identity_method', ic.method,
    'identity_at', coalesce(ic.decided_at, ic.submitted_at),
    'parent', case when pl.parent_id is null then null else jsonb_build_object(
        'legal_first_name', pl.legal_first_name, 'legal_middle_names', pl.legal_middle_names, 'legal_last_name', pl.legal_last_name,
        'date_of_birth', pl.date_of_birth, 'address_line1', pl.address_line1, 'address_line2', pl.address_line2,
        'suburb', pl.suburb, 'state', pl.state, 'postcode', pl.postcode, 'mobile', pl.mobile,
        'tax_resident_au', pl.tax_resident_au, 'other_tax_countries', pl.other_tax_countries) end,
    'teens', (select coalesce(jsonb_agg(jsonb_build_object(
        'teen_id', t.id, 'nickname', t.nickname, 'legal_first_name', l.legal_first_name, 'legal_last_name', l.legal_last_name,
        'date_of_birth', l.date_of_birth, 'relationship', l.relationship, 'tfn_choice', l.tfn_choice,
        'account_name', private.account_name(t.id),
        'reference', 'TI' || private.family_code(v_family) || upper(left(md5(t.id::text), 3))) order by t.created_at), '[]'::jsonb)
       from public.teens t left join public.teen_legal l on l.teen_id = t.id where t.family_id = v_family),
    'documents', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', d.id, 'kind', d.kind, 'version', d.version, 'title', d.title, 'summary', d.summary,
        'accepted_at', (select a.accepted_at from public.document_acceptances a where a.document_id = d.id and a.parent_id = v_parent))
        order by array_position(array['fsg', 'advice_warning', 'terms', 'privacy'], d.kind)), '[]'::jsonb)
       from private.docs_to_accept() d),
    'bank', case when na.family_id is null then null else jsonb_build_object(
        'account_name', na.account_name, 'bsb', na.bsb, 'account_last3', na.account_last3) end
  );
end $$;

-- Runs the stub identity check. Made-up test families are verified (a last name of "Needsinfo"
-- or "Failed" gives those results, for testing); every real family stays pending until the
-- owner checks it by hand.
create or replace function private.run_identity_check(p_family uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare pl public.parent_legal; v_status text; v_reason text;
begin
  select * into pl from public.parent_legal where family_id = p_family;
  if not found then raise exception 'Add your details first.'; end if;
  if exists (select 1 from public.families f where f.id = p_family and f.is_demo) then return 'verified'; end if;
  if p_family is not null and private.is_test_family(p_family) then
    v_status := case lower(pl.legal_last_name) when 'needsinfo' then 'needs_more_info' when 'failed' then 'failed' else 'verified' end;
    v_reason := case v_status
      when 'needs_more_info' then 'We couldn''t match your address. Check it and send it again.'
      when 'failed' then 'We couldn''t verify your identity with these details. Contact us and we''ll help.' end;
  else
    v_status := 'pending';
  end if;
  insert into public.identity_checks as i (parent_id, family_id, status, method, reason, submitted_at, decided_at, decided_by, updated_at)
  values (pl.parent_id, p_family, v_status, 'stub_auto', v_reason, now(), case when v_status <> 'pending' then now() end, null, now())
  on conflict (parent_id) do update
    set status = excluded.status, method = excluded.method, reason = excluded.reason, submitted_at = excluded.submitted_at,
        decided_at = excluded.decided_at, decided_by = null, updated_at = now();
  perform private.audit(p_family, 'identity_check', null, jsonb_build_object('status', v_status, 'provider', 'stub'));
  return v_status;
end $$;

create or replace function public.save_parent_legal(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := private.require_parent();
  v_first text := private.clean_text(p ->> 'legal_first_name', 60);
  v_middle text := private.clean_text(p ->> 'legal_middle_names', 80);
  v_last text := private.clean_text(p ->> 'legal_last_name', 60);
  v_dob date;
  v_line1 text := private.clean_text(p ->> 'address_line1', 100);
  v_line2 text := private.clean_text(p ->> 'address_line2', 100);
  v_suburb text := private.clean_text(p ->> 'suburb', 60);
  v_state text := upper(coalesce(p ->> 'state', ''));
  v_post text := regexp_replace(coalesce(p ->> 'postcode', ''), '\s', '', 'g');
  v_mobile text := regexp_replace(coalesce(p ->> 'mobile', ''), '[\s()-]', '', 'g');
  v_res boolean := (p ->> 'tax_resident_au')::boolean;
  v_other text := private.clean_text(p ->> 'other_tax_countries', 200);
  old public.parent_legal;
begin
  perform private.require_recent_auth();
  begin v_dob := (p ->> 'date_of_birth')::date; exception when others then v_dob := null; end;
  if v_first is null or v_last is null then raise exception 'Enter your first and last name as they appear on your ID.'; end if;
  if v_dob is null then raise exception 'Enter your date of birth.'; end if;
  if private.age_on(v_dob, private.syd_today()) < 18 then raise exception 'The account holder must be 18 or older.'; end if;
  if private.age_on(v_dob, private.syd_today()) > 120 then raise exception 'Check your date of birth.'; end if;
  if v_line1 is null or char_length(v_line1) < 3 then raise exception 'Enter your street address.'; end if;
  if v_line1 ~* '^\s*(p\.?\s*o\.?\s*box|gpo box|locked bag)' then raise exception 'Enter a residential address, not a PO box.'; end if;
  if v_suburb is null or char_length(v_suburb) < 2 then raise exception 'Enter your suburb.'; end if;
  if v_state not in ('NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT') then raise exception 'Choose your state or territory.'; end if;
  if v_post !~ '^[0-9]{4}$' then raise exception 'Enter a 4-digit postcode.'; end if;
  if v_mobile ~ '^\+?614[0-9]{8}$' then v_mobile := '0' || right(v_mobile, 9); end if;
  if v_mobile !~ '^04[0-9]{8}$' then raise exception 'Enter an Australian mobile number, like 0412 345 678.'; end if;
  if v_res is null then raise exception 'Tell us whether you are an Australian tax resident.'; end if;
  if not v_res and v_other is null then raise exception 'Enter the country (or countries) where you are a tax resident.'; end if;

  select * into old from public.parent_legal where family_id = v_family;
  insert into public.parent_legal as pl (parent_id, family_id, legal_first_name, legal_middle_names, legal_last_name, date_of_birth,
      address_line1, address_line2, suburb, state, postcode, mobile, tax_resident_au, other_tax_countries, updated_at)
  values (auth.uid(), v_family, v_first, v_middle, v_last, v_dob, v_line1, v_line2, v_suburb, v_state, v_post, v_mobile, v_res, v_other, now())
  on conflict (parent_id) do update set
    legal_first_name = excluded.legal_first_name, legal_middle_names = excluded.legal_middle_names,
    legal_last_name = excluded.legal_last_name, date_of_birth = excluded.date_of_birth,
    address_line1 = excluded.address_line1, address_line2 = excluded.address_line2, suburb = excluded.suburb,
    state = excluded.state, postcode = excluded.postcode, mobile = excluded.mobile,
    tax_resident_au = excluded.tax_resident_au, other_tax_countries = excluded.other_tax_countries, updated_at = now();
  perform private.audit(v_family, 'account_details_saved', null, jsonb_build_object('part', 'parent'));
  -- Changed identity details need checking again.
  if old.parent_id is not null and exists (select 1 from public.identity_checks where family_id = v_family)
     and (old.legal_first_name, coalesce(old.legal_middle_names, ''), old.legal_last_name, old.date_of_birth, old.address_line1, old.suburb, old.state, old.postcode)
         is distinct from (v_first, coalesce(v_middle, ''), v_last, v_dob, v_line1, v_suburb, v_state, v_post) then
    perform private.run_identity_check(v_family);
  end if;
  return public.account_state();
end $$;

create or replace function public.save_teen_legal(p_teen uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := private.require_my_teen(p_teen);
  v_first text := private.clean_text(p ->> 'legal_first_name', 60);
  v_last text := private.clean_text(p ->> 'legal_last_name', 60);
  v_dob date;
  v_rel text := p ->> 'relationship';
  v_age integer;
begin
  perform private.require_recent_auth();
  begin v_dob := (p ->> 'date_of_birth')::date; exception when others then v_dob := null; end;
  if v_first is null or v_last is null then raise exception 'Enter your teen''s first and last name as they appear on their ID.'; end if;
  if v_dob is null then raise exception 'Enter your teen''s date of birth.'; end if;
  v_age := private.age_on(v_dob, private.syd_today());
  if v_age >= 18 then raise exception 'This account is for a teen under 18. At 18 they can open an account in their own name.'; end if;
  if v_age < 13 then raise exception 'Teen accounts are for ages 13 to 17.'; end if;
  if v_rel is null or v_rel not in ('parent', 'legal_guardian') then raise exception 'Choose how you are related to your teen.'; end if;
  insert into public.teen_legal as tl (teen_id, family_id, legal_first_name, legal_last_name, date_of_birth, relationship, updated_at)
  values (p_teen, v_family, v_first, v_last, v_dob, v_rel, now())
  on conflict (teen_id) do update set legal_first_name = excluded.legal_first_name, legal_last_name = excluded.legal_last_name,
    date_of_birth = excluded.date_of_birth, relationship = excluded.relationship, updated_at = now();
  perform private.audit(v_family, 'account_details_saved', null, jsonb_build_object('part', 'teen', 'teen_id', p_teen));
  return public.account_state();
end $$;

-- Tax file number: only the choice is stored, never the number.
create or replace function public.save_tfn_choice(p_teen uuid, p_choice text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.require_my_teen(p_teen);
begin
  perform private.require_recent_auth();
  if p_choice is null or p_choice not in ('provided', 'not_provided') then raise exception 'Choose one option.'; end if;
  update public.teen_legal set tfn_choice = p_choice, tfn_choice_at = now(), updated_at = now() where teen_id = p_teen;
  if not found then raise exception 'Add your teen''s details first.'; end if;
  perform private.audit(v_family, 'tfn_choice_saved', null, jsonb_build_object('teen_id', p_teen, 'choice', p_choice));
  return public.account_state();
end $$;

create or replace function public.accept_documents(p_ids uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.require_parent(); v_docs jsonb;
begin
  perform private.require_recent_auth();
  if p_ids is null or cardinality(p_ids) = 0 then raise exception 'Tick each document to accept it.'; end if;
  if exists (select 1 from unnest(p_ids) x where x not in (select id from private.docs_to_accept())) then
    raise exception 'A document has been updated. Refresh and read the newest version.';
  end if;
  insert into public.document_acceptances (parent_id, family_id, document_id)
  select auth.uid(), v_family, x from unnest(p_ids) x
  on conflict (parent_id, document_id) do nothing;
  select jsonb_agg(jsonb_build_object('kind', d.kind, 'version', d.version) order by d.kind) into v_docs
    from public.legal_documents d where d.id = any (p_ids);
  perform private.audit(v_family, 'documents_accepted', null, jsonb_build_object('documents', v_docs));
  return public.account_state();
end $$;

create or replace function public.submit_account_opening()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.require_parent(); v_missing text[];
begin
  perform private.require_recent_auth();
  v_missing := array_remove(private.account_missing(v_family), 'submit');
  if cardinality(v_missing) > 0 then
    raise exception 'A step isn''t finished yet: %.', array_to_string(v_missing, ', ');
  end if;
  if not exists (select 1 from public.identity_checks where family_id = v_family and status = 'verified') then
    perform private.run_identity_check(v_family);
  end if;
  perform private.audit(v_family, 'account_opening_submitted', null, '{}'::jsonb);
  return public.account_state();
end $$;

-- Only the account name, BSB and last 3 digits are stored (the phone never sends the full number).
create or replace function public.save_nominated_account(p_name text, p_bsb text, p_last3 text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid := private.require_parent();
  v_name text := private.clean_text(p_name, 60);
  v_bsb text := regexp_replace(coalesce(p_bsb, ''), '[\s-]', '', 'g');
  v_last text := coalesce(p_last3, '');
begin
  perform private.require_recent_auth();
  if v_name is null or char_length(v_name) < 2 then raise exception 'Enter the name on the bank account.'; end if;
  if v_bsb !~ '^[0-9]{6}$' then raise exception 'Enter a 6-digit BSB, like 062-000.'; end if;
  if v_last !~ '^[0-9]{3}$' then raise exception 'Enter the account number.'; end if;
  insert into public.nominated_accounts as na (family_id, account_name, bsb, account_last3, updated_at)
  values (v_family, v_name, v_bsb, v_last, now())
  on conflict (family_id) do update set account_name = excluded.account_name, bsb = excluded.bsb,
    account_last3 = excluded.account_last3, updated_at = now();
  perform private.audit(v_family, 'bank_account_saved', null, jsonb_build_object('bsb', v_bsb, 'last3', v_last));
  return public.account_state();
end $$;

-- ================================================================ grants
do $$
declare f text;
begin
  foreach f in array array[
    'public.account_state()', 'public.save_parent_legal(jsonb)', 'public.save_teen_legal(uuid, jsonb)',
    'public.save_tfn_choice(uuid, text)', 'public.accept_documents(uuid[])', 'public.submit_account_opening()',
    'public.save_nominated_account(text, text, text)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array[
    'private.require_recent_auth()', 'private.clean_text(text, integer)', 'private.age_on(date, date)', 'private.account_name(uuid)',
    'private.docs_to_accept()', 'private.family_verified(uuid)', 'private.account_missing(uuid)', 'private.run_identity_check(uuid)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;
