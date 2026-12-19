-- Stage 14: build the real version (part 1 of 3: tables).
--
-- Account opening (parent as trustee for the teen), identity checks, versioned legal documents,
-- deposits and withdrawals through stub providers, fees, and sign-up invite codes.
--
-- Live-safe: everything here is new (tables, columns with defaults, settings that start "off").
-- The live 0.9.1 app never reads these tables and nothing it calls changes behaviour.
--
-- Privacy: legal and identity details live in their own tables, readable only by that family's
-- parent (one parent per family) and the server. Teens can't read any of them. No tax file number
-- is stored (only "provided / not provided"); bank accounts keep only name, BSB and last 3 digits.

-- ---------------------------------------------------------------- settings (start "off")
insert into public.app_settings (key, value, note) values
  ('signup_requires_code', 0, 'Stage 14: 1 = a parent can only sign up with an invite code (turned on at go-live).'),
  ('deposits_only', 0, 'Stage 14: 1 = money only arrives through deposits (steady-plan deposits wait for a verified account). Turned on at go-live.')
on conflict (key) do nothing;

-- ---------------------------------------------------------------- parent legal details
create table if not exists public.parent_legal (
  parent_id        uuid primary key references public.parents (id) on delete cascade,
  family_id        uuid not null unique references public.families (id) on delete cascade,
  legal_first_name text not null check (char_length(legal_first_name) between 1 and 60),
  legal_middle_names text check (char_length(legal_middle_names) <= 80),
  legal_last_name  text not null check (char_length(legal_last_name) between 1 and 60),
  date_of_birth    date not null,
  address_line1    text not null check (char_length(address_line1) between 3 and 100),
  address_line2    text check (char_length(address_line2) <= 100),
  suburb           text not null check (char_length(suburb) between 2 and 60),
  state            text not null check (state in ('NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT')),
  postcode         text not null check (postcode ~ '^[0-9]{4}$'),
  mobile           text not null check (mobile ~ '^04[0-9]{8}$'),
  tax_resident_au  boolean not null,
  other_tax_countries text check (char_length(other_tax_countries) <= 200),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
alter table public.parent_legal enable row level security;
revoke all on public.parent_legal from anon, authenticated, service_role;
grant select on public.parent_legal to authenticated;
create policy parent_legal_own on public.parent_legal for select to authenticated
  using (private.is_parent() and parent_id = (select auth.uid()));

-- ---------------------------------------------------------------- teen legal details (one per teen account)
create table if not exists public.teen_legal (
  teen_id          uuid primary key references public.teens (id) on delete cascade,
  family_id        uuid not null references public.families (id) on delete cascade,
  legal_first_name text not null check (char_length(legal_first_name) between 1 and 60),
  legal_last_name  text not null check (char_length(legal_last_name) between 1 and 60),
  date_of_birth    date not null,
  relationship     text not null check (relationship in ('parent', 'legal_guardian')),
  tfn_choice       text check (tfn_choice in ('provided', 'not_provided')),
  tfn_choice_at    timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists teen_legal_family on public.teen_legal (family_id);
alter table public.teen_legal enable row level security;
revoke all on public.teen_legal from anon, authenticated, service_role;
grant select on public.teen_legal to authenticated;
create policy teen_legal_family_parent on public.teen_legal for select to authenticated
  using (private.is_parent() and family_id = private.jwt_family_id());

-- ---------------------------------------------------------------- identity checks (stub provider)
create table if not exists public.identity_checks (
  parent_id    uuid primary key references public.parents (id) on delete cascade,
  family_id    uuid not null unique references public.families (id) on delete cascade,
  provider     text not null default 'stub',
  status       text not null check (status in ('pending', 'verified', 'needs_more_info', 'failed')),
  method       text not null check (method in ('stub_auto', 'owner_manual')),
  reason       text,
  submitted_at timestamptz not null default now(),
  decided_at   timestamptz,
  decided_by   uuid references auth.users (id) on delete set null,
  updated_at   timestamptz not null default now()
);
alter table public.identity_checks enable row level security;
revoke all on public.identity_checks from anon, authenticated, service_role;
grant select on public.identity_checks to authenticated;
create policy identity_checks_own on public.identity_checks for select to authenticated
  using (private.is_parent() and parent_id = (select auth.uid()));
create index if not exists identity_checks_decided_by on public.identity_checks (decided_by);

-- ---------------------------------------------------------------- legal documents (versioned) and acceptances
create table if not exists public.legal_documents (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('fsg', 'terms', 'privacy', 'advice_warning', 'teen_guide')),
  version      integer not null check (version >= 1),
  title        text not null,
  summary      text not null,
  body         text not null,
  needs_acceptance boolean not null default true,
  published_at timestamptz not null default now(),
  unique (kind, version)
);
alter table public.legal_documents enable row level security;
revoke all on public.legal_documents from anon, authenticated, service_role;
grant select on public.legal_documents to anon, authenticated;
create policy legal_documents_read on public.legal_documents for select to anon, authenticated using (true);

create table if not exists public.document_acceptances (
  id           bigint generated always as identity primary key,
  parent_id    uuid not null references public.parents (id) on delete cascade,
  family_id    uuid not null references public.families (id) on delete cascade,
  document_id  uuid not null references public.legal_documents (id),
  accepted_at  timestamptz not null default now(),
  unique (parent_id, document_id)
);
create index if not exists document_acceptances_family on public.document_acceptances (family_id);
create index if not exists document_acceptances_document on public.document_acceptances (document_id);
alter table public.document_acceptances enable row level security;
revoke all on public.document_acceptances from anon, authenticated, service_role;
grant select on public.document_acceptances to authenticated;
create policy document_acceptances_own on public.document_acceptances for select to authenticated
  using (private.is_parent() and parent_id = (select auth.uid()));

-- ---------------------------------------------------------------- nominated bank account (name, BSB, last 3 only)
create table if not exists public.nominated_accounts (
  family_id     uuid primary key references public.families (id) on delete cascade,
  account_name  text not null check (char_length(account_name) between 2 and 60),
  bsb           text not null check (bsb ~ '^[0-9]{6}$'),
  account_last3 text not null check (account_last3 ~ '^[0-9]{3}$'),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
alter table public.nominated_accounts enable row level security;
revoke all on public.nominated_accounts from anon, authenticated, service_role;
grant select on public.nominated_accounts to authenticated;
create policy nominated_accounts_parent on public.nominated_accounts for select to authenticated
  using (private.is_parent() and family_id = private.jwt_family_id());

-- ---------------------------------------------------------------- deposits (stub payments provider)
create table if not exists public.deposits (
  id              uuid primary key default gen_random_uuid(),
  family_id       uuid not null references public.families (id) on delete cascade,
  teen_id         uuid not null references public.teens (id) on delete cascade,
  method          text not null check (method in ('payto', 'bank_transfer')),
  source          text not null default 'parent' check (source in ('parent', 'steady_plan')),
  amount          numeric(12,2) not null check (amount > 0),
  status          text not null default 'requested' check (status in ('requested', 'pending', 'cleared', 'failed')),
  reference       text not null,
  provider        text not null default 'stub',
  provider_ref    text,
  requested_at    timestamptz not null default now(),
  pending_at      timestamptz,
  cleared_at      timestamptz,
  failed_at       timestamptz,
  fail_reason     text,
  requested_by    uuid references auth.users (id) on delete set null,
  idempotency_key text,
  unique (family_id, idempotency_key)
);
create index if not exists deposits_teen on public.deposits (teen_id, requested_at desc);
create index if not exists deposits_open on public.deposits (status) where status in ('requested', 'pending');
create index if not exists deposits_requested_by on public.deposits (requested_by);
alter table public.deposits enable row level security;
revoke all on public.deposits from anon, authenticated, service_role;
grant select on public.deposits to authenticated;
create policy deposits_parent on public.deposits for select to authenticated
  using (private.is_parent() and family_id = private.jwt_family_id());

-- ---------------------------------------------------------------- withdrawals (stub payments provider)
create table if not exists public.withdrawals (
  id              uuid primary key default gen_random_uuid(),
  family_id       uuid not null references public.families (id) on delete cascade,
  teen_id         uuid not null references public.teens (id) on delete cascade,
  amount          numeric(12,2) not null check (amount > 0),
  status          text not null default 'requested' check (status in ('requested', 'pending', 'paid', 'failed')),
  account_name    text not null,
  bsb             text not null check (bsb ~ '^[0-9]{6}$'),
  account_last3   text not null check (account_last3 ~ '^[0-9]{3}$'),
  provider        text not null default 'stub',
  provider_ref    text,
  requested_at    timestamptz not null default now(),
  pending_at      timestamptz,
  paid_at         timestamptz,
  failed_at       timestamptz,
  fail_reason     text,
  requested_by    uuid references auth.users (id) on delete set null,
  idempotency_key text,
  unique (family_id, idempotency_key)
);
create index if not exists withdrawals_teen on public.withdrawals (teen_id, requested_at desc);
create index if not exists withdrawals_open on public.withdrawals (status) where status in ('requested', 'pending');
create index if not exists withdrawals_requested_by on public.withdrawals (requested_by);
alter table public.withdrawals enable row level security;
revoke all on public.withdrawals from anon, authenticated, service_role;
grant select on public.withdrawals to authenticated;
create policy withdrawals_parent on public.withdrawals for select to authenticated
  using (private.is_parent() and family_id = private.jwt_family_id());

-- ---------------------------------------------------------------- fees (from settings, $0 today)
create table if not exists public.fee_settings (
  key      text primary key check (key in ('order')),
  flat     numeric(12,2) not null default 0 check (flat >= 0),
  percent  numeric(6,4) not null default 0 check (percent >= 0 and percent < 5),
  label    text not null,
  note     text
);
alter table public.fee_settings enable row level security;
revoke all on public.fee_settings from anon, authenticated, service_role;
grant select on public.fee_settings to authenticated;
create policy fee_settings_read on public.fee_settings for select to authenticated using (true);
insert into public.fee_settings (key, flat, percent, label, note)
values ('order', 0, 0, 'Brokerage fee', 'Charged on each order. $0 today.')
on conflict (key) do nothing;

alter table public.orders add column if not exists fee numeric(12,2) not null default 0;
alter table public.orders add column if not exists broker text;
alter table public.orders add column if not exists broker_ref text;

-- ---------------------------------------------------------------- sign-up invite codes
create table if not exists public.signup_codes (
  id          uuid primary key default gen_random_uuid(),
  code_hash   text not null unique,
  hint        text not null,                 -- last 2 characters, so the owner can tell codes apart
  max_uses    integer not null default 1 check (max_uses between 1 and 100),
  uses        integer not null default 0 check (uses >= 0),
  expires_at  timestamptz not null default now() + interval '30 days',
  note        text check (char_length(note) <= 80),
  created_at  timestamptz not null default now(),
  created_by  uuid references auth.users (id) on delete set null,
  disabled_at timestamptz
);
create index if not exists signup_codes_created_by on public.signup_codes (created_by);
alter table public.signup_codes enable row level security;   -- no policies: owner functions and the server only
revoke all on public.signup_codes from anon, authenticated, service_role;

-- A checked code becomes a short-lived ticket; the account is created with it (and the code used up then).
create table if not exists private.signup_tickets (
  ticket_hash text primary key,
  code_id     uuid not null references public.signup_codes (id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '2 hours',
  used_at     timestamptz
);
create index if not exists signup_tickets_code on private.signup_tickets (code_id);

create table if not exists private.signup_code_uses (
  code_id  uuid not null references public.signup_codes (id) on delete cascade,
  user_id  uuid not null references auth.users (id) on delete cascade,
  used_at  timestamptz not null default now(),
  primary key (code_id, user_id)
);
create index if not exists signup_code_uses_user on private.signup_code_uses (user_id);
