# Stage 14 report: build the real version

Status: **plan, waiting for Yesh's "go"**. Nothing is built or applied to the database yet.
Prompt: `docs/stages/stage-14.md`. Rules: `CLAUDE.md`, `docs/decisions.md`, `docs/handoff.md`.

## Needs Yesh (so far)
- **"go" on this plan** (or changes to it).
- At "go live" only: turn on invite-code-only sign-up (one setting flip, part 7 below), so the live
  app keeps working until then.
- Still open from before (dashboard): Supabase Auth minimum password length 10.

## Ground rules for this stage
- One database is shared by the live site and every preview. Every database change is additive
  (new tables, new columns with defaults, new functions). Nothing the live app calls is removed or
  changed in a way it would notice. Old functions such as `add_practice_money` stay until after go-live.
- Edge Functions are shared too: only new functions, or backward-compatible changes.
- No real payment, identity, bank or broker provider. No spending. No made-up licence numbers or
  licensee names. Placeholder bank details are non-routable (BSB `000-000`).
- Tests use made-up `@example.com` parents only, with a fresh random password I never print.

## Plan

### 1. Remove the practice framing (part A)
- Sweep every screen, tour, glossary entry, help page, push text, notice and test (about 35 files
  today) for "practice money", "not real money", "made-up price", "pretend", "beta", "pre-launch".
- "Practice wallet" becomes **"Cash account"**; amounts show plainly in dollars.
- Keep "General information, not advice" wherever funds are shown.
- Every wording change listed, old and new, in this report.

### 2. Account opening: parent as trustee (part B)
New tables (RLS on, readable only by that parent and the server, writes only through server functions):
- `parent_legal`: legal name, date of birth, residential address, mobile, tax residency.
- `teen_legal`: teen's legal first and last name, date of birth, relationship to the parent.
  Account name built as "Alex Smith ATF Jamie Smith".
- `identity_checks`: provider (`stub`), status `pending | verified | needs_more_info | failed`,
  reason, dates. The stub verifies only made-up test families (`@example.com` parents); real
  families stay "pending".
- `tfn_choice` column: "provided / not provided" only. No tax file number is ever stored.
- `legal_documents` (versioned: Financial Services Guide, terms, privacy policy, general advice
  warning) and `document_acceptances` (who, which version, when). No licence numbers or licensee
  names: the pages say plainly where licence details will go.
- Screens: a step-by-step "Open your account" flow (You, Address, Tax, Your teen, TFN, Documents,
  Done), PIN-gated like other money settings, and an account details page under Account.
- Existing families see a "Finish setting up your account" card on Home until they finish.
  Nothing else changes for them meanwhile.

### 3. Money flows, all stubbed (part C)
- **Add money** by bank transfer or PayTo: `deposits` table with `requested, pending, cleared,
  failed`. Shows placeholder transfer details no bank can accept. A stub provider (server job)
  moves requests along; it clears only for verified accounts, and test families can trigger a
  "failed" result with a test amount, as real payment sandboxes do. Cleared money lands in the
  cash account. The Add-money sheet (keypad, no presets) stays, with a method choice.
- **Withdraw**: `nominated_accounts` stores only account name, BSB and last 3 digits;
  `withdrawals` with `requested, pending, paid, failed`. Money leaves the cash account on request
  and comes back if it fails.
- **Orders** go through a stub broker interface on the server (`private.broker_*`), with exactly
  today's rules (market hours, minimum $50, waiting orders, milestone orders can't be cancelled).
- **Fees**: `fee_settings` table, $0 today, shown as a fee line on the order review and on
  confirmations.
- **Documents**: trade confirmations (each filled order), monthly statements and an annual tax
  summary (Australian financial year, July to June). Each is a screen and a "Download PDF" button.
  The PDF is made in the browser by a small built-in writer (no new library, nothing sent anywhere).
- **PDS and TMD** links on each fund, pointing to clearly marked placeholder documents.
- **Prices**: same fund list and daily price job behind `priceSource`; only the "made-up" wording goes.

### 4. Teen side (part D)
- Username and PIN only. Teens can't read any legal, identity, tax or bank table (RLS-tested) and
  no teen screen shows them.
- New "Move this account into your name" page on Me: explains what happens at 18, with a
  placeholder "Start" that says it isn't available yet.

### 5. Privacy and data (part E)
- Rewrite the privacy policy and the teen guide for the real product: what we collect now (legal,
  identity, bank account name/BSB/last 3, push subscriptions and that pushes pass through
  Apple/Google/Mozilla), why, how long, who sees it. Remove "we never collect" claims.
- Delete-family removes every new table's rows too (foreign keys with cascade, plus a check).
- New `supabase/tests/rls_stage14.sql`: family A can't read family B's legal, identity, deposit,
  withdrawal, nominated-account or acceptance rows; teens can't read or write any of them;
  nobody signed in can write them directly.

### 6. Access (part F)
- Sign-up needs an invite code: new `signup_codes` (stored hashed; uses left; expiry), made on the
  Owner screen. The sign-up form gets an "Invite code" field; the server checks and uses up the
  code when the account is created.
- The server check sits behind one setting (`signup_requires_code`), off while the live site still
  runs the old version, turned on at go-live. The preview is tested with it on for test sign-ups.
- Remove "beta" and "pre-launch" wording.

### 7. Tests and report
- Update every e2e suite that checks the old wording; new suites `stage14-api.mjs` (account
  opening, identity states, deposits, withdrawals, fees, documents, RLS-style checks through the
  API) and `stage14-ui.mjs` (flows, accessibility scan with axe, screenshots).
- Run every database, unit and browser suite one at a time; results suite by suite here.
- Screenshots: account opening, add money and withdraw states, trade confirmation, monthly
  statement, tax summary, invite-code screen.
- Version 0.10.0. Update `docs/handoff.md` at the end.
