-- Stage 14, go-live review fixes. Additive and harmless to live 0.9.1.
--
-- 1. The demo gets its own server-only way to add money (private.server_add_money), so
--    locking public.add_practice_money at go-live no longer breaks the demo story, the
--    nightly demo reset or a visitor's private demo copy.
-- 2. "Test family" is a flag only the server can set: app_metadata.test_account on a
--    parent's sign-in (app_metadata can't be written from the phone). The family's name
--    and the email address no longer count. Existing test parents on reserved test
--    domains (example.com/org/net, .test, .invalid, .example, .localhost) get the flag once.
-- 3. A sign-up with no invite code is let through only for a demo parent made by the
--    demo-login server function (app_metadata.demo_parent, @demo.invalid), not for any
--    @demo.invalid address.
-- 4. Money clears into a teen's cash account, and leaves it, only once that teen's account
--    is open: their legal details and tax file number choice are saved (private.teen_account_open).

-- 1. Server-only top-up, same rules as add_practice_money but without the phone's claims.
create or replace function private.server_add_money(p_teen uuid, p_amount numeric, p_idempotency_key text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_family uuid;
  v_amt numeric := round(p_amount, 2);
  w public.wallets;
  v_result jsonb;
begin
  select family_id into v_family from public.teens where id = p_teen;
  if v_family is null then raise exception 'No such teen.'; end if;
  if p_idempotency_key is not null then
    select result into v_result from private.idempotency where key = 'add:' || p_idempotency_key and family_id = v_family;
    if found then return v_result; end if;
  end if;
  if v_amt is null or v_amt <= 0 then raise exception 'Enter an amount above $0.'; end if;
  select * into w from public.wallets where teen_id = p_teen for update;
  begin
    update public.wallets set free_cash = free_cash + v_amt, updated_at = now()
     where teen_id = p_teen returning * into w;
  exception when numeric_value_out_of_range then
    raise exception 'That amount is too big to add in one go.';
  end;
  -- Same audit action as before, so the activity list shows it as money added.
  perform private.audit(v_family, 'practice_money_added', v_amt, jsonb_build_object('teen_id', p_teen, 'free_cash', w.free_cash, 'by', 'server'));
  v_result := jsonb_build_object('free_cash', w.free_cash, 'steady_cash', w.steady_cash, 'added', v_amt);
  if p_idempotency_key is not null then
    insert into private.idempotency (key, family_id, result) values ('add:' || p_idempotency_key, v_family, v_result);
  end if;
  return v_result;
end $$;
revoke all on function private.server_add_money(uuid, numeric, text) from public, anon, authenticated;

-- The demo story uses it. Its body is long, so only the one call is swapped.
do $$
declare v_def text; v_new text;
begin
  v_def := pg_get_functiondef('private.demo_story(uuid, uuid, uuid)'::regprocedure);
  v_new := replace(v_def, 'public.add_practice_money(v_teen, 1500)', 'private.server_add_money(v_teen, 1500)');
  if v_new = v_def then raise exception 'demo_story: add_practice_money call not found'; end if;
  if position('add_practice_money' in v_new) > 0 then raise exception 'demo_story: another add_practice_money call is left'; end if;
  execute v_new;
end $$;

-- 2. Test families: a server-only flag.
update auth.users u
   set raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb) || '{"test_account": true}'::jsonb
 where (u.email ~* '@example\.(com|org|net)$' or u.email ~* '\.(test|invalid|example|localhost)$')
   and u.email !~* '@(teens|demo)\.invalid$'
   and coalesce(u.raw_app_meta_data ->> 'role', 'parent') = 'parent'
   and coalesce(u.raw_app_meta_data ->> 'test_account', '') <> 'true';

create or replace function private.is_test_family(p_family uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_family is null
      or exists (select 1 from public.families f where f.id = p_family and f.is_demo)
      or exists (select 1 from public.parents p join auth.users u on u.id = p.id
                  where p.family_id = p_family and u.raw_app_meta_data ->> 'test_account' = 'true')
$$;
revoke all on function private.is_test_family(uuid) from public, anon, authenticated;

-- 3. Sign-up without a code: only the demo-login server function's demo parents.
create or replace function private.on_auth_user_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_ticket text; tk private.signup_tickets; c public.signup_codes; v_code uuid;
begin
  if new.email ilike '%@teens.invalid'
     or coalesce(new.raw_app_meta_data ->> 'role', '') <> '' then
    return new;
  end if;
  v_ticket := nullif(new.raw_user_meta_data ->> 'signup_ticket', '');
  if v_ticket is not null then
    new.raw_user_meta_data := new.raw_user_meta_data - 'signup_ticket';
    select * into tk from private.signup_tickets t
     where t.ticket_hash = encode(extensions.digest(v_ticket, 'sha256'), 'hex') for update;
    if found and tk.used_at is null and tk.expires_at > now() then
      select * into c from public.signup_codes where id = tk.code_id for update;
      if found and c.disabled_at is null and c.expires_at > now() and c.uses < c.max_uses then
        update public.signup_codes set uses = uses + 1 where id = c.id;
        update private.signup_tickets set used_at = now() where ticket_hash = tk.ticket_hash;
        v_code := c.id;
      end if;
    end if;
  end if;
  -- app_metadata can only be set by a server function (admin API), never by a public sign-up.
  if v_code is null and coalesce(private.setting('signup_requires_code'), 0) = 1
     and session_user = 'supabase_auth_admin'
     and not (coalesce(new.raw_app_meta_data ->> 'demo_parent', '') = 'true' and new.email ilike '%@demo.invalid') then
    raise exception 'Sign-up needs a valid invite code.' using errcode = '42501';
  end if;
  new.raw_user_meta_data := coalesce(new.raw_user_meta_data, '{}'::jsonb) - 'signup_code_id'
    || case when v_code is not null then jsonb_build_object('signup_code_id', v_code) else '{}'::jsonb end;
  new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb)
    || jsonb_build_object('role', 'parent', 'family_id', gen_random_uuid());
  return new;
end $$;

-- 4. A teen's account is open once their legal details and tax file number choice are saved.
create or replace function private.teen_account_open(p_teen uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.teens t join public.families f on f.id = t.family_id
                  where t.id = p_teen and f.is_demo)
      or exists (select 1 from public.teen_legal l where l.teen_id = p_teen and l.tfn_choice is not null)
$$;
revoke all on function private.teen_account_open(uuid) from public, anon, authenticated;

do $$
declare v_def text; v_new text;
begin
  -- Deposits wait (pending) until the family is verified and this teen's account is open.
  v_def := pg_get_functiondef('private.advance_deposit(uuid, boolean)'::regprocedure);
  v_new := replace(v_def, 'if not private.family_verified(d.family_id) then return ''pending''; end if;',
    'if not private.family_verified(d.family_id) or not private.teen_account_open(d.teen_id) then return ''pending''; end if;');
  if v_new = v_def then raise exception 'advance_deposit: verified check not found'; end if;
  execute v_new;

  -- The phone is told a deposit is held when either is missing.
  v_def := pg_get_functiondef('public.request_deposit(uuid, numeric, text, text)'::regprocedure);
  v_new := replace(v_def, '''verified'', private.family_verified(v_family))',
    '''verified'', private.family_verified(v_family) and private.teen_account_open(p_teen))');
  if v_new = v_def then raise exception 'request_deposit: verified flag not found'; end if;
  execute v_new;

  -- Withdrawals need the teen's account open too.
  v_def := pg_get_functiondef('public.request_withdrawal(uuid, numeric, text)'::regprocedure);
  v_new := replace(v_def, 'select * into na from public.nominated_accounts where family_id = v_family;',
    'if not private.teen_account_open(p_teen) then' || chr(10) ||
    '    raise exception ''Withdrawals open once this teen''''s account details are complete.'' using hint = ''need_teen'';' || chr(10) ||
    '  end if;' || chr(10) ||
    '  select * into na from public.nominated_accounts where family_id = v_family;');
  if v_new = v_def then raise exception 'request_withdrawal: bank lookup not found'; end if;
  execute v_new;
end $$;
