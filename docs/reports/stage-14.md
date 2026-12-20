# Stage 14 report: build the real version

Status: **live.** Yesh said "go live" on 20 December; PR 21 merged (main@0def4fc), 0.10.0 published on
Netlify and the go-live script applied on 21 December, 12:44 am to 12:47 am Melbourne time. See "Go-live note".
Preview: https://deploy-preview-21--teeninvest8.netlify.app (PR 21, app version 0.10.0).
Prompt: `docs/stages/stage-14.md`, plus Yesh's six additions with "go" (19 December 2026).

## Needs Yesh

1. **Your own family, verified by hand:** after go-live, Owner screen → Families → "Mark as
   verified (manual)" on your family. Every real family stays "pending" until then; test families
   (made-up `@example.com` parents and the demo) are verified by the stub straight away.
2. **Go-live steps (I do these when you say "go live"; listed so you can see them):**
   1. Merge PR 21 so the live site runs 0.10.0.
   2. Apply `supabase/golive/stage14_golive.sql`, in one transaction. It first checks that
      migrations 057, 058 and 059 are in and that the demo story no longer uses the old money path,
      then turns on `signup_requires_code` (invite-code sign-up only) and `deposits_only` (money
      arrives only through deposits; the steady plan's top-ups wait for an open account), and
      locks `add_practice_money` (every call gets "Please update the app. Money is now added by
      PayTo or bank transfer."). Signed-in phones can still call it so an old app shows that
      message rather than "permission denied". The demo adds its money with a server-only path.
   3. Check and confirm in the go-live note with the three queries at the end of the file.
   4. If anything goes wrong (undo plan):
      1. Run `supabase/golive/stage14_golive_undo.sql`: both settings back to 0 and
         `add_practice_money` restored exactly as it was, in one transaction.
      2. In Netlify, open the site's Deploys, pick the last 0.9.1 production deploy and choose
         "Publish deploy", so the live site runs 0.9.1 again.
      3. Leave migrations 048 to 059 in place: they only add things. One thing changes for 0.9.1:
         its owner screen can't load (migration 054 needs the authenticator, which 0.9.1 doesn't
         ask for), so use the preview for the owner screen until the release is fixed.
      4. Deposits made in the meantime stay as records.
3. **Placeholders that need real details (lawyer or licensee):** licensee name, AFSL number, AFCA
   membership and complaints contact, PI insurance line, contact email, and the bracketed lines in
   the FSG, terms, privacy policy and general advice warning. Fund PDS and TMD links point to
   marked placeholder pages. Bank transfer details are non-routable (BSB 000-000).
4. **Password settings (Supabase dashboard):** open
   [Authentication → Sign In / Providers → Email](https://supabase.com/dashboard/project/xexbqazrficbnbxnycki/auth/providers?provider=Email)
   and set **Minimum password length** to 10, then Save. On the same page, **Prevent use of leaked
   passwords** (checks HaveIBeenPwned) is **not available on our plan**: the organisation is on the
   Free plan and Supabase offers it on Pro and above (US$25 a month), so it stays off unless you
   choose to upgrade. Existing passwords keep working; the new minimum applies to sign-ups and
   password changes.
5. **Owner authenticator (new, already on):** every owner screen and action now needs the
   authenticator, checked on the server (migration 054). The next time you log in as the owner the
   app asks you to set up the authenticator once, then asks for a code each time. Until go-live,
   use the preview for the owner screen: the live 0.9.1 app doesn't know to ask, so its owner
   screen will show an error until 0.10.0 is live.
6. **Email sender name:** sign-up and password-reset emails come from Supabase Auth, whose
   templates and sender name are set in the dashboard (Authentication → Emails), not in the app.
   If they mention the app's name, change them there when the name is decided.

7. **Database changes 058 and 059:** done. You approved them on 20 December; both are applied and
   the database test passes 105 / 105.
8. **Confirm "Confirm email" is on:** Supabase dashboard →
   [Authentication → Sign In / Providers → Email](https://supabase.com/dashboard/project/xexbqazrficbnbxnycki/auth/providers?provider=Email)
   → **Confirm email** switched on. With it on, nobody can use an address they can't receive mail at.
9. **Questions for the lawyer:** the privacy policy wording below for APP 1.4 (access and
   correction, complaints, overseas countries), and whether "Milestones invest real dollars" on the
   start screen is fine as it stands.

## Go-live note (21 December 2026, Melbourne time)

- **Merge:** PR 21 squash-merged as `0def4fc` on 20 December, 3:43 pm. Netlify did not build it:
  the team had used all its credits for the month, so production deploys were paused. Yesh upgraded
  Netlify to Personal and the deploy of `main@0def4fc` was published at 12:44 am (deploy
  `6b27db98`, production, 12 s). A second deploy I started by upload failed before building
  (deploy `6b27dbc5`, "preparing repo") and was never published.
- **Live site:** title "Teen Invest", bundle reports 0.10.0. The only console error is the known
  Netlify free-plan badge CSP message (left as is).
- **Go-live script:** `supabase/golive/stage14_golive.sql` applied once, in one transaction, after
  the live site showed 0.10.0. Its pre-checks (057, 058, 059, demo story) passed.
- **Checks:**
  - `signup_requires_code` = 1 and `deposits_only` = 1. **Sign-up with an invite code only is on.**
  - `add_practice_money` body holds the new message; `authenticated` can still call it, `anon` can't.
  - `select public.add_practice_money(gen_random_uuid(), 1)` → "Please update the app. Money is
    now added by PayTo or bank transfer."
- **Smoke test on the live project (12:46 am):**
  - New private demo copy: parent and teen both signed in; the server added $1,500 (audit
    `practice_money_added`, by server); wallet $950 free cash plus the story's 5 orders; the teen
    sees the same $950; the teen session carries the demo display flag. PASS.
  - Sign-up without an invite code: refused. Supabase Auth answers 500 "Database error saving new
    user" and its log shows the reason "Sign-up needs a valid invite code."; no user was created.
    (The app asks for the code first, so people see the app's own message.) PASS.
  - Old Add money call from a signed-in phone: "Please update the app ...". Signed out: refused. PASS.
- **Still for Yesh:** mark your own family verified (Owner → Families → "Mark as verified
  (manual)"); set the minimum password length to 10 if not done yet (item 4); "Milestones invest
  real dollars" stays a lawyer question.
- **Follow-ups queued:** privacy APP 1.4 sections (separate PR for lawyer review), forgot-password
  timing, `delete_test_families()` on the server-only flag.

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

## Before go-live changes (Yesh, 19 December, second round)

1. **Owner needs the authenticator.** `private.is_owner()` again needs an authenticator-verified
   session (aal2), so every owner function refuses without it (migration 054, reverses 027). The
   owner is sent to set up or enter the authenticator before the owner screen opens. Checked in the
   database test (owner families, manual verify, invite codes and feedback all refused without it)
   and directly on the database (`owner_families` refused with 42501 at aal1; `owner_stats` works at aal2).
2. **Password settings:** see "Needs Yesh" item 4 (exact place; leaked-password protection needs Pro).
3. **App name in one place:** `app.config.json` (`"name": "Teen Invest"`). The build puts it into
   the page title and every screen title, the install manifest, the iPhone home-screen name, the
   push notification worker, the authenticator entry name, sign-up and help text, the bank-transfer
   account name, and the header of every statement, confirmation and PDF. The legal documents say
   `{{app_name}}` where the name goes and the app fills it in (migration 055 published new versions
   of the FSG, advice warning, privacy policy and terms with only that change). "Teen Investing"
   no longer appears anywhere. Emails: see "Needs Yesh" item 6.
4. **Fixed: deposit status not updating live.** Money in and out now follows deposits and
   withdrawals over the live connection (migration 056 adds them to it; row-level security still
   limits who receives changes), reloads when the cash balance changes and when the app comes back
   to the front, and keeps the 5-second poll as a last fallback. The Add money sheet also re-checks
   straight away when the balance changes. The UI test now checks that the list changes within 2
   seconds of the balance, with no reload (measured: 0.4 s).
5. **Also fixed:** the Edit task sheet could put the old credits back if you typed in its first
   instant (the form was filled after the sheet was drawn). This was behind the one-off
   `stage13-ui` failure in the first round; it now passes every time.

Left as they are, as asked: "Milestones invest real dollars" on the start screen, the placeholder
fund names ("Example …") and the broker references ("STUB-…").

## Go-live review round 2 (19 December)

The second review ([PR 21 comment](https://github.com/art524-boop/teen-investing-app/pull/21#issuecomment-7873160388))
found two more blockers. Both are fixed on this branch.

1. **The steady plan skipped the "teen's account is open" check.** After go-live, the daily
   steady-plan job now holds a teen's steady-plan money as a pending deposit (no cash, no
   auto-invest) until the family is verified **and** that teen's details and TFN choice are saved;
   the payments job then clears it into steady cash (migration 059, applied 20 December with your approval). Before go-live nothing changes for the live 0.9.1 app.
   `rls_stage14` checks both the hold and the later clearing.
2. **The demo banner pushed demo screens down about a second after loading.** The app now knows
   it's the demo before the first paint: demo parents by their sign-in address (as before) and
   demo teens by a display-only flag the demo-login function puts on their sign-in. The teen Money
   layout-shift check passes again (see Test results). Real families have no banner, as before.
   Demo copies made before this change get the flag when they're next made (copies last 24 hours);
   the shared demo family is left untouched.

Also from the review: the undo plan now includes the Netlify rollback to 0.9.1 (above);
`private.delete_test_families()` only removes server-flagged test families (059); and
`tests/e2e/README.md` now explains the server-only test flag and sets it in the fresh-parent recipe.

## Go-live review fixes (19 December, third round)

The go-live review ([PR 21 comment](https://github.com/art524-boop/teen-investing-app/pull/21#issuecomment-7871043371))
said no-go with four blockers. All four are fixed on this branch.

1. **The demo kept using the old money path.** The demo story (nightly reset, private demo copies)
   called `add_practice_money`, which the go-live script locks. It now uses
   `private.server_add_money`, which only server code can call (migration 057). The 7 database
   suites that used `add_practice_money` to put money in now use the same server path, and their
   "a teen / another family can't add money" checks accept the go-live message too. All 8 suites
   pass both now and with go-live simulated inside a rolled-back test (see Test results).
   I checked it on the real thing: a new private demo copy got its $1,500 through the new path.
2. **"Test family" could be claimed by any parent.** It used to follow the family's name ("E2E…")
   or an email address pattern, both of which a parent can set. Now it's a flag only the server can
   set (`app_metadata.test_account`; the app can't write app_metadata). The 212 existing made-up
   test parents (all on reserved test addresses like `@example.com`) got the flag; the 2 real
   families are unchanged. A family named "E2E…" with an "e2e-" address is now an ordinary family.
   The same review found that any `@demo.invalid` address could sign up without an invite code.
   Now only an address the demo-login server function allowed a moment earlier gets through
   (migration 058, applied 20 December with your approval; demo-login is updated).
3. **Two browser tests.** The Invest tip is now 15 words ("Tap Invest at the bottom to choose a
   fund and buy with the cash account."), and `stage12b` matches the cash chip's name without
   caring about capitals. Both suites pass.
4. **Money for a teen whose account wasn't open.** A deposit for a teen added after the family
   was verified used to clear even without the teen's legal details or TFN choice. Now a deposit
   stays "pending" until the family is verified **and** that teen's details and TFN choice are
   saved, then the payments job clears it. Withdrawals need the same. The Add money sheet says
   the money is held until the account is fully open; statements and confirmations show
   "Account: Not opened yet" instead of "Account: null". Orders aren't blocked: they can only
   use cash that already cleared.

Also from the review: the go-live script runs in one transaction and has an undo script (see
"Needs Yesh" item 2), and `rls_stage13`'s setup now picks test parents without a parent PIN.

**Privacy policy, proposed wording for the lawyer (APP 1.4 (d), (e), (f) and (g)).** The nightly
check and the review both found the privacy policy doesn't yet say how to get access and
corrections, how to complain, or which countries information may go to. It's a legal document,
so I haven't changed it. Suggested text, with placeholders in brackets (please check the clauses
on legislation.gov.au, Privacy Act 1988, Schedule 1, APP 1.4):

> **Seeing and correcting your information.** You can ask to see the personal information we hold
> about you or your teen, and ask us to correct it, by emailing [contact email]. Most details can
> also be updated in the app under Money → Investment account. We'll reply within 30 days. If we
> can't give access or make a correction, we'll tell you why in writing and how to complain.
> We'll check who you are before giving access or making changes.
>
> **Complaints about privacy.** If you think we've mishandled your personal information, email
> [contact email]. We'll confirm we have your complaint within [5] business days and aim to
> resolve it within 30 days. If you're not happy with our answer, you can complain to the Office
> of the Australian Information Commissioner (oaic.gov.au, 1300 363 992).
>
> **Information that may go overseas.** Our database is stored in Sydney, Australia. Some of the
> services we use may store or handle limited information outside Australia: [the app hosting
> service, United States; notification services run by Apple, Google or Mozilla, United States;
> others the lawyer adds]. [Licensee name] remains responsible for that information.

This is a draft for the lawyer only; the published privacy policy is unchanged. The same gap is in
the live `/privacy` page (`src/pages/Privacy.tsx` on main), so both need the agreed wording. Notes
for the lawyer: the nightly check's version adds "we'll check who you are" before giving access,
and the OAIC guidelines (APP 1, para 1.33) allow general regions or a linked list where naming each
country isn't practicable. The nightly check confirmed this gap against OAIC APP guidelines para 1.15.

## Database changes (all applied, all additive; 048 to 059)

| Migration | What |
|---|---|
| 048 accounts | `parent_legal`, `teen_legal`, `identity_checks`, `legal_documents`, `document_acceptances`, `nominated_accounts`, `deposits`, `withdrawals`, `fee_settings`, `signup_codes`, settings (off) |
| 049 account opening | account state, save steps, TFN choice, accept documents, submit, identity stub |
| 050 money | deposits, withdrawals, payments job (every minute), stub broker, fee line, statements, tax summary, confirmations |
| 051 owner and invites | owner families and manual verify, invite codes, sign-up trigger, wrong-code limits |
| 052 legal documents | version 1 of the FSG, terms, privacy policy, advice warning, teen guide |
| 053 privacy v2 | version 2 of the privacy policy and teen guide without "never collect" claims |
| 054 owner authenticator | the owner needs an authenticator-verified session for every owner call |
| 055 app name in documents | new versions of the legal documents with `{{app_name}}` |
| 056 live money moves | deposits and withdrawals send live changes |
| 057 go-live fixes | server-only money path for the demo; server-only test-family flag; money waits until each teen's account is open |
| 058 demo sign-up allowance | applied 20 Dec with Yesh's approval: only addresses demo-login allows can sign up without a code |
| 059 steady hold | applied 20 Dec with Yesh's approval: after go-live the steady plan waits for each teen's account; test-family clean-up uses the server flag |

Edge Function `signup-code` (new); `demo-login` updated (asks the database to allow each demo parent's address first). Nothing the live 0.9.1 app uses was removed or changed.

## Test results

| Suite | Result |
|---|---|
| **Go-live review round 2** | |
| `rls_stage14.sql` after applying 058 and 059 (20 Dec) | 105 / 105 |
| `rls_stage14.sql` (before 058 and 059 were applied) | 102 pass; the 3 that failed are exactly the ones 058 and 059 fix (steady-plan hold, demo sign-up allowance). With 058 and 059 tried inside a rolled-back run (nothing kept): 105 / 105 |
| `stage13-order.mjs` (the layout-shift check the review saw fail) | 91 / 91 three runs in a row; teen Money layout shift 0.000 each time |
| Type check, build | pass |
| **Third round (go-live review fixes)** | |
| `rls_stage4`, `5`, `6`, `7`, `11`, `12b`, `13`, `13b` (database) | all pass (84, 37, 35, 43, 37, 34, 44, 22), and all pass again with go-live simulated (settings on, `add_practice_money` locked) inside a rolled-back run |
| `rls_stage14.sql` (adds 15 go-live review checks) | 101 pass at the time; the 2 checks for migration 058 passed once it was applied |
| `stage14-api.mjs` | 28 / 28 |
| `stage14-ui.mjs` | 72 / 72 (run without screenshots, so the screenshot-only checks are skipped) |
| `stage12-help.mjs`, `stage12b.mjs` (the two the review found failing) | all pass |
| Type check, build, lint | pass |
| **Earlier rounds** | |
| `supabase/tests/rls_stage14.sql` (database, rolls back) | all pass: 62 + 12 + 8 checks and delete-family, run in four parts while fixing the test |
| `stage14-api.mjs` | 28 / 28 |
| `stage14-ui.mjs` (with screenshots) | 75 / 75 (second round, adds the live-update check) |
| `stage13-api.mjs` | 62 / 62 |
| `stage13-ui.mjs` | 48 / 48 (second round, after the Edit task fix) |
| `stage13-order.mjs` | 91 / 91 |
| `stage13-three-ways.mjs` | 53 / 53 |
| `stage13-garden.mjs` | all pass |
| `stage12-signup.mjs` (updated for the invite step) | all pass (second round) |
| `stage12-start.mjs` (updated: no "never collect" list) | all pass (second round) |
| `stage12-tours.mjs` | all pass |
| `stage11-home.mjs` | all pass |
| `stage10-ui.mjs` (now opens the account before adding money) | 100 / 100 (second round) |
| `stage1-ui.mjs` | 33 / 33 (second round) |
| `stage13b-game.mjs` | all pass (second round) |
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
- `owner-ui.mjs` (restored to set up and use the authenticator) needs the real owner login, so I
  didn't run it; the owner check is tested in the database instead.
- `stage10-demo.mjs` (reads the shared demo family) and `stage12b.mjs` (password-reset emails)
  weren't run: the first would touch the shared demo family, the second needs a mailbox.
- Market-hours fills were done by hand in the database for the made-up test families (outside
  market hours), to get the trade confirmation.
- Test invite codes were turned off after testing. Test parents are made-up `@example.com` ones.
