-- Stage 16 (2). Families are asked only for what is needed now. Legal names, birth dates, an address, a
-- mobile, tax answers, a public role, the account's purpose, where money comes from and a bank account
-- are needed by a licensed partner, and there isn't one yet. So real families aren't asked, and the
-- server refuses to take them. Made-up test families still go through every step, so they stay tested.
-- What an older account already gave is left as it is. Only adds; switching on is one setting.

insert into public.app_settings (key, value, note) values
  ('ask_details', 0, '1 asks every family for legal names, birth dates, address, tax answers and a bank account. Turn on only when a licensed partner needs them, with the privacy notice that says so')
on conflict (key) do nothing;

create or replace function private.needs_details(p_family uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.families f where f.id = p_family and f.is_demo)
     and (coalesce(private.setting('ask_details'), 0) = 1
          -- A made-up family can be told to behave like a real one ("details": "off"), to test that path.
          or exists (select 1 from public.parents p join auth.users u on u.id = p.id
                      where p.family_id = p_family and u.raw_app_meta_data ->> 'test_account' = 'true' and u.raw_app_meta_data ->> 'details' is distinct from 'off'))
$$;
create or replace function private.require_details_on(p_family uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.needs_details(p_family) then
    raise exception 'We don''t need these details yet, so please don''t send them. No real money moves.' using hint = 'not_needed';
  end if;
end $$;
revoke all on function private.needs_details(uuid), private.require_details_on(uuid) from public, anon, authenticated;

-- Without the details, an account is ready once the documents are accepted.
create or replace function private.account_missing(p_family uuid)
returns text[] language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from public.families f where f.id = p_family and f.is_demo) then '{}'::text[] else
    array_remove(array[
      case when n.d and not exists (select 1 from public.parent_legal where family_id = p_family) then 'you' end,
      case when n.d and exists (select 1 from public.teens t where t.family_id = p_family
                         and not exists (select 1 from public.teen_legal l where l.teen_id = t.id)) then 'teen' end,
      case when n.d and exists (select 1 from public.teens t where t.family_id = p_family
                         and not exists (select 1 from public.teen_legal l where l.teen_id = t.id and l.tfn_choice is not null)) then 'tfn' end,
      case when exists (select 1 from private.docs_to_accept() d
                         where not exists (select 1 from public.document_acceptances a join public.legal_documents o on o.id = a.document_id
                                            where o.kind = d.kind and a.family_id = p_family)) then 'documents' end,
      case when n.d and not exists (select 1 from public.identity_checks where family_id = p_family) then 'submit' end
    ], null) end from (select private.needs_details(p_family) d) n
$$;
create or replace function private.family_verified(p_family uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.families f where f.id = p_family and f.is_demo)
      or exists (select 1 from public.identity_checks i where i.family_id = p_family and i.status = 'verified')
      or (not private.needs_details(p_family) and cardinality(private.account_missing(p_family)) = 0)
$$;
create or replace function private.teen_account_open(p_teen uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.teens t join public.families f on f.id = t.family_id where t.id = p_teen and f.is_demo)
      or exists (select 1 from public.teen_legal l where l.teen_id = p_teen and l.tfn_choice is not null)
      or exists (select 1 from public.teens t where t.id = p_teen and not private.needs_details(t.family_id))
$$;
create or replace function private.account_name(p_teen uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select case when tl.relationship = 'self' then tl.legal_first_name || ' ' || tl.legal_last_name
                 else pl.legal_first_name || ' ' || pl.legal_last_name || ' ATF ' || tl.legal_first_name || ' ' || tl.legal_last_name end
       from public.teen_legal tl join public.parent_legal pl on pl.family_id = tl.family_id
      where tl.teen_id = p_teen),
    (select p.display_name || ' ATF ' || t.nickname
       from public.teens t join public.families f on f.id = t.family_id and not private.needs_details(f.id)
       join public.parents p on p.family_id = t.family_id
      where t.id = p_teen))
$$;

-- Accepting the documents by themselves, for a family that isn't asked for details.
-- (accept_documents already saves them; money that was waiting for it goes in on the next run.)

-- The functions below change in one place each. If one has changed since, this migration stops.
do $$
declare
  f record; v text; w text;
begin
  for f in select * from (values
    -- the app is told, so it can leave out what isn't asked
    ('public.account_state()', '''demo'', v_demo,', '''demo'', v_demo, ''details'', private.needs_details(v_family),'),
    ('public.account_state()', 'case when v_demo then ''verified''', 'case when v_demo or not private.needs_details(v_family) then ''verified'''),
    -- nothing is collected from a bank, so there is no bank account or PayTo agreement to ask for
    ('public.request_deposit(uuid, numeric, text, text)', 'v_demo := exists (select 1 from public.families f where f.id = v_family and f.is_demo);', 'v_demo := not private.needs_details(v_family); -- the demo too'),
    ('public.request_withdrawal(uuid, numeric, text, text)', 'if not found then raise exception ''Add your bank account first.'' using hint = ''need_bank''; end if;',
       'if not found and private.needs_details(v_family) then raise exception ''Add your bank account first.'' using hint = ''need_bank''; end if;
  if na.family_id is null then na.account_name := ''Example account''; na.bsb := ''000000''; na.account_last3 := ''000''; end if;'),
    ('public.request_withdrawal(uuid, numeric, text, text)', '''A withdrawal to your bank account was asked for. Wasn''''t you? Freeze money out now.''', '''A withdrawal was asked for. Wasn''''t you? Freeze money out now.'''),
    ('public.request_withdrawal(uuid, numeric, text, text)', ''' to the account ending '' || na.account_last3 || ''. Wasn', 'case when na.bsb <> ''000000'' then '' to the account ending '' || na.account_last3 else '''' end || ''. Wasn'),
    ('public.save_steady_plan(uuid, numeric, text, jsonb, numeric, boolean)', 'and not exists (select 1 from public.families f where f.id = v_family and f.is_demo) then ''needs_bank'' end', 'and private.needs_details(v_family) then ''needs_bank'' end'),
    ('private.steady_plan_run(uuid)', 'or exists (select 1 from public.families f where f.id = p.family_id and f.is_demo);', 'or not private.needs_details(p.family_id);'),
    ('private.warn_plans_without_bank()', 'and not exists (select 1 from public.families f where f.id = pl.family_id and f.is_demo)', 'and private.needs_details(pl.family_id)'),
    -- the server doesn't take them either
    ('public.save_parent_legal(jsonb)', 'perform private.require_recent_auth();', 'perform private.require_details_on(v_family);
  perform private.require_recent_auth();'),
    ('public.save_teen_legal(uuid, jsonb)', 'perform private.require_recent_auth();', 'perform private.require_details_on(v_family);
  perform private.require_recent_auth();'),
    ('public.save_tfn_choice(uuid, text)', 'perform private.require_recent_auth();', 'perform private.require_details_on(v_family);
  perform private.require_recent_auth();'),
    ('public.save_nominated_account(text, text, text)', 'perform private.require_recent_auth();', 'perform private.require_details_on(v_family);
  perform private.require_recent_auth();'),
    ('public.submit_account_opening()', 'perform private.require_recent_auth();', 'perform private.require_details_on(v_family);
  perform private.require_recent_auth();'),
    ('public.save_account_purpose(text, text)', 'begin
  if p_purpose', 'begin
  perform private.require_details_on(v_family);
  if p_purpose'),
    -- Money records are kept for the years the law asks. Example money leaves nothing to keep.
    ('private.keep_records(uuid, uuid)', 'if exists (select 1 from public.families where id = p_family and is_demo) then return null; end if;', 'if not private.needs_details(p_family) and coalesce(private.setting(''licensed''), 0) = 0 then return null; end if;'),
    ('public.closing_state(uuid)', '''keep_years'', private.setting(''keep_records_years'')', '''keep_years'', case when private.needs_details(v_family) or coalesce(private.setting(''licensed''), 0) > 0 then private.setting(''keep_records_years'') else 0 end'),
    -- turning 18: without a birth date the app can't say when, and says so
    ('public.handover_state(uuid)', '''nickname'', v_nick,', '''nickname'', v_nick, ''details'', private.needs_details((select family_id from public.teens where id = v_teen)),')
  ) x(fn, a, b) loop
    v := pg_get_functiondef(f.fn::regprocedure);
    w := replace(v, f.a, f.b);
    if w = v then raise exception '% has changed: update this migration (%)', f.fn, left(f.a, 60); end if;
    execute w;
  end loop;
end $$;

-- A teen's age, when there is no birth date to work it out from. The parent changes it.
create or replace function public.set_teen_age(p_teen uuid, p_age integer)
returns void language plpgsql security definer set search_path = '' as $$
declare v_family uuid := private.require_my_teen(p_teen);
begin
  if p_age is null or p_age not between 13 and 17 then raise exception 'Teen accounts are for ages 13 to 17.'; end if;
  if exists (select 1 from public.teen_legal where teen_id = p_teen) then raise exception 'Their age comes from the birth date on the account.'; end if;
  update public.teens set age_band = p_age where id = p_teen and age_band <> p_age;
end $$;
revoke all on function public.set_teen_age(uuid, integer) from public, anon;
grant execute on function public.set_teen_age(uuid, integer) to authenticated;
