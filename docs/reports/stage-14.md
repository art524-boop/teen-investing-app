# Stage 14 report: build the real version

Status: **built and tested on the preview. Not merged.** Waiting for Yesh's "go live".
Preview: https://deploy-preview-21--teeninvest8.netlify.app (PR 21, app version 0.10.0).
Prompt: `docs/stages/stage-14.md`, plus Yesh's six additions with "go" (19 December 2026).

## Needs Yesh

1. **Your own family, verified by hand:** after go-live, Owner screen → Families → "Mark as
   verified (manual)" on your family. Every real family stays "pending" until then; test families
   (made-up `@example.com` parents and the demo) are verified by the stub straight away.
2. **Go-live steps (I do these when you say "go live"; listed so you can see them):**
   1. Merge PR 21 so the live site runs 0.10.0.
   2. Apply `supabase/golive/stage14_golive.sql`. It turns on `signup_requires_code` (invite-code
      sign-up only) and `deposits_only` (money arrives only through deposits; the steady plan's
      top-ups wait for a verified account), and locks `add_practice_money` (it refuses every call
      with "Please update the app", and nobody signed in can call it). Kept, not dropped.
   3. Check and confirm in the go-live note: both settings read 1, and
      `has_function_privilege('authenticated', 'public.add_practice_money(...)', 'execute')` is false.
3. **Placeholders that need real details (lawyer or licensee):** licensee name, AFSL number, AFCA
   membership and complaints contact, PI insurance line, contact email, and the bracketed lines in
   the FSG, terms, privacy policy and general advice warning. Fund PDS and TMD links point to
   marked placeholder pages. Bank transfer details are non-routable (BSB 000-000).
4. **Still open from before (Supabase dashboard):** minimum password length 10; "leaked password
   protection" is off (the security advisor flags it).
5. **Owner sign-in:** your owner account has no authenticator set up, so the owner tools check the
   owner role but can't also ask for an authenticator code. Setting one up in the app would let
   the owner screen require it.

## What was built

**A. Real wording.** Every "practice money", "not real money", "made-up price", "pretend",
"beta" and "pre-launch" line is gone from the app, its tours, glossary, help, push text, page
titles and tests. The practice wallet is now the **cash account**. "General information, not
advice" stays everywhere a fund is shown. Full list, old and new:
[stage-14-wording.md](stage-14-wording.md) (152 lines).

**B. Account opening (parent as trustee).** Home shows "Finish setting up your account" until it's
done; nothing else changes for existing families. Seven steps: About you (legal name, date of
birth, mobile), Address (no PO boxes), Tax residency, Your teen (legal name, date of birth,
relationship; shows "Alex Smith ATF Jamie Smith" as you type), Tax file number (only "provided" or
"not provided" is stored, never a number), Documents (FSG, terms, privacy policy, general advice
warning: versioned, acceptance recorded with version and date), Check and submit. If the parent
has no PIN yet, the app asks for the authenticator code instead (server-enforced). Identity stub
states: verified, needs more information, failed, pending.

**C. Money in and out (stub providers).**
- Add money by **PayTo** (needs the bank account once; clears straight away for a verified
  account) or **bank transfer** (shows where to send it with a reference; requested → pending →
  cleared by the payments job every minute). Unverified accounts stay pending. A failed payment
  adds nothing.
- **Withdraw** to the nominated account. Only account name, BSB and the last 3 digits are stored
  (the full number never leaves the phone). Requested → paid; a failure refunds.
- **Orders** through a stub broker, same rules as before. **Fee line** from `fee_settings` ($0 now)
  on the order review and on confirmations.
- **Trade confirmations, monthly statements, annual tax summaries**: screens plus "Download PDF"
  (made in the browser, nothing sent anywhere).
- **PDS and TMD** links on each fund. The price job is unchanged apart from wording.

**D. Teen side.** Username and PIN only. Teens can't read any legal, identity, tax or bank row
(tested). "When I turn 18" on the teen's Money screen opens "Move this account into your name"
(placeholder; the button opens at 18).

**E. Privacy.** New privacy policy and teen guide (version 2 of each removes the "we don't / never
collect" lines; version 1 is kept, since published versions are never edited). They cover legal
details, TFN choice, bank details, push notifications (through Apple, Google or Mozilla), where
data is stored and who can see it. Legal tables are readable only by that family's parent and the
server. "Delete our family's data" removes them.

**F. Invite-only sign-up.** Step 1 of sign-up is the invite code: 8 characters, one family each by
default, 30-day expiry, made on Owner → Invite codes (shown once, stored hashed). Every wrong code
gets the same message; 5 wrong codes block a device and 10 block a network for 15 minutes. The
server check turns on at go-live (setting above).

**Owner tools.** Owner → Families: real families with their identity state and "Mark as verified
(manual)" (asks to confirm, recorded in the audit log with who, when and the state before). Test
families can't be hand-verified. Owner → Invite codes: create, list, turn off.

## Database changes (all applied, all additive)

| Migration | What |
|---|---|
| 048 accounts | `parent_legal`, `teen_legal`, `identity_checks`, `legal_documents`, `document_acceptances`, `nominated_accounts`, `deposits`, `withdrawals`, `fee_settings`, `signup_codes`, settings (off) |
| 049 account opening | account state, save steps, TFN choice, accept documents, submit, identity stub |
| 050 money | deposits, withdrawals, payments job (every minute), stub broker, fee line, statements, tax summary, confirmations |
| 051 owner and invites | owner families and manual verify, invite codes, sign-up trigger, wrong-code limits |
| 052 legal documents | version 1 of the FSG, terms, privacy policy, advice warning, teen guide |
| 053 privacy v2 | version 2 of the privacy policy and teen guide without "never collect" claims |

Edge Function `signup-code` (new). Nothing the live 0.9.1 app uses was removed or changed.

## Test results

| Suite | Result |
|---|---|
| `supabase/tests/rls_stage14.sql` (database, rolls back) | all pass: 62 + 12 + 8 checks and delete-family, run in four parts while fixing the test |
| `stage14-api.mjs` | 28 / 28 |
| `stage14-ui.mjs` (with screenshots) | 73 / 73 |
| `stage13-api.mjs` | 62 / 62 |
| `stage13-ui.mjs` | 48 / 48 (one earlier run had 47 / 48: a credits check read the database a moment too early; passed on rerun with no change) |
| `stage13-order.mjs` | 91 / 91 |
| `stage13-three-ways.mjs` | 53 / 53 |
| `stage13-garden.mjs` | all pass |
| `stage12-signup.mjs` (updated for the invite step) | all pass |
| `stage12-start.mjs` (updated: no "never collect" list) | all pass |
| `stage12-tours.mjs` | all pass |
| `stage11-home.mjs` | all pass |
| `stage10-ui.mjs` (now opens the account before adding money) | 100 / 100 |
| `stage1-ui.mjs` | 33 / 33 |
| Unit tests | pass |
| Type check, build, lint | pass (lint warnings are older ones in test files) |

Fixed along the way: radio buttons in the opening flow were stretched full width; bold statement
lines picked up button styling; the cash chip's screen-reader name didn't start with its visible
text; "When I turn 18" moved from Me to the teen's Money screen so Me still fits one screen.

Security advisor: no new kinds of finding. Server functions are SECURITY DEFINER with their own
role and family checks (as before); `signup_codes` has no policies on purpose (owner functions only).

## Screenshots

All in [stage-14-screens/](stage-14-screens/), taken at 390×844 with made-up families.

- Invite code: `signup-1-invite-code.png`, `signup-1-invite-code-wrong.png`
- Account opening: `home-finish-card.png`, `open-1-you.png` … `open-7-check.png`, `open-6-fsg.png`, `open-8-result.png`, `investment-account.png`
- Add money and withdraw: `money-1-add-payto.png`, `money-2-bank-account.png`, `money-3-payto-cleared.png`, `money-4-bank-transfer-requested.png`, `money-5-payto-failed.png`, `money-6-withdraw.png`, `money-7-withdraw-requested.png`, `money-8-list.png`, `money-9-list-settled.png`
- Orders: `order-review-fee.png`, `trade-confirmation.png` (+ `.pdf`), `fund-pds.png`
- Statements: `statements-list.png`, `statement-monthly.png` (+ `.pdf`), `statement-tax-summary.png`, `tax-summary.pdf`
- Teen: `teen-own-name.png`

## Skipped or limited

- The login service refuses `@example.com` addresses at sign-up, so creating an account with a
  real invite code is tested in the database test (the code is used up, the ticket is removed);
  the browser test answers the final sign-up call itself.
- `stage10-demo.mjs` (reads the shared demo family) and `stage12b.mjs` (password-reset emails)
  weren't run: the first would touch the shared demo family, the second needs a mailbox.
- Market-hours fills were done by hand in the database for the made-up test families (outside
  market hours), to get the trade confirmation.
- Test invite codes were turned off after testing. Test parents are made-up `@example.com` ones.
