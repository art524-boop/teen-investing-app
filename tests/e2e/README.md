# End-to-end tests

Run them on the local copy (`scripts/local-stack/up.sh`, then `npm run build && node scripts/test-e2e.mjs [name]`), never on the live database:

| Test | What it covers | How to run |
| --- | --- | --- |
| `supabase/tests/rls_stage1.sql` | 54 row-level-security checks: family A can't see family B, teens can't read each other or write anything, audit log is append-only (but goes with its family on delete-data), PIN lock and join rate-limit helpers | Paste into the Supabase SQL editor. It rolls itself back. Every row should say PASS. |
| `tests/e2e/stage1-api.mjs` | 48 checks through the real Edge Functions: two-step verification, add teen, join, log in, 5-wrong-PIN lock, PIN reset, new invite, audit log, join rate limit | `NODE_USE_ENV_PROXY=1 node --env-file=.env tests/e2e/stage1-api.mjs` (the proxy variable is only needed behind a proxy) |
| `supabase/tests/rls_stage2.sql` | 54 Stage 2 checks: family B can't see family A's tasks, a teen can't approve their own work or write the ledger, approve pays once, "Not yet" costs nothing, weekly reopen, ideas, shout-outs, no cap, every decision audited | Paste into the Supabase SQL editor (rolls itself back). |
| `supabase/tests/rls_stage3.sql` | 43 Stage 3 checks: nobody can read correct answers, start_quiz returns no answers and reshuffles, locked topics refuse to start or grade, 7/10 is Not yet, first pass pays 3 once (auto or after approval), teens can't award credits or unlock topics, unlock_next_topic opens topic 2, every credit audited | Paste into the Supabase SQL editor (rolls itself back). |
| `supabase/tests/rls_stage4.sql` | 84 Stage 4 checks with a moved clock (`app.now`): v6 price generator bit-for-bit, 3 years of trading-day prices, market hours incl. daylight saving, Invest now fills when open / waits on a weekday evening and a weekend and fills at the next open, $50 minimum, more than free cash, double taps, cancel (not milestone), steady plan deposits at 09:00 and auto-invest, milestones at $100 and $2,500 with v6 credit accounting, holdings add up, RLS (teen reads only their own money; other families see nothing), every money action audited | Paste into the Supabase SQL editor (rolls itself back). |
| `tests/e2e/stage4-update.mjs` | Part A: an open app moves to a new release by itself when it comes back to the front, waits (banner) when the person is typing, updates with one tap or on the next screen change; a screen whose old code file is gone after a release still opens (reloads once, no error screen); cache headers | `node tests/e2e/stage4-update.mjs` (builds and serves itself) |
| `supabase/tests/rls_stage5.sql` | 37 Stage 5 checks with a moved clock: empty garden, first fill plants the right plant, July 2026 (prices fell) is cloudy with a calm note and no plant shrinks, a second category adds a plant, a deposit grows it, time slider months, topic feature (bird bath), badges incl. six months and held through a cloudy month, journey credits match the ledger, portfolio history = units × price, access (teen reads their own history; other families and visitors see nothing), speed | Paste into the Supabase SQL editor (rolls itself back). |
| `tests/e2e/demo-ui.mjs` | Demo family: the parent and teen demo links open straight in (no password or authenticator code), the Start page's "I have a demo code" with a typed code, a wrong code is refused, the two demo phones stay in sync (a task added and archived through the new Tasks screens) | `npm run build && npm run preview`, then `DEMO_CODE=<code> node tests/e2e/demo-ui.mjs`. The code lives only in the founders' hands; the database keeps just its SHA-256 hash (`private.demo_family`). |
| `supabase/tests/rls_stage6.sql` | 34 Stage 6 checks: earlier access rules after the one-SELECT-policy-per-table merge, Activity feed (parent only, own family, Money/Tasks chips, teen filter, search by ETF or amount, paging, $0.00 amounts), owner numbers/feedback only for the owner with the authenticator (required again from migration 054; parents and teens refused), `app_errors` blanks emails/ids/long numbers, demo hardening (right code only, refused for a real family, `demo_enabled` switch, demo can't be deleted), and "Delete our family's data": no rows left in any table, logins and sessions gone, feedback gone, anonymous `deletion_log` row, other family untouched | Paste into the Supabase SQL editor (rolls itself back, so nothing is really deleted). |
| `supabase/tests/stage6_premerge.sql` | 5 checks for migration 018: wrong invite/demo code records (IP address or device id) older than 24 hours are purged and newer ones kept, the purge job is scheduled every 15 minutes, app users can't run it, and owner feedback shows a 6-character family code instead of the family name | Paste into the Supabase SQL editor (rolls itself back). |
| `supabase/tests/rls_stage7.sql` | 43 Stage 7 checks: a teen reads their own wallet, plans, orders, order lines, holdings, milestone amounts, history and journey dollars; `teen_investments` totals equal holdings, shares add to 100%, sources (milestone level, steady plan, parent) and identical output for the parent; a sibling, another family or a visitor sees nothing; teen activity is money only and their own; a teen still can't add money, invest, cancel, change plans, approve or write money tables; nothing mentions `show_real_values` any more and the column is gone (migration 020) | Paste into the Supabase SQL editor (rolls itself back). |
| `supabase/tests/rls_stage8.sql` | 9 Stage 8 checks: `family_snapshot` and `invest_snapshot` show only the caller's family, the general-information tick is per parent and a teen can't set it, anonymous visitors can't call `family_snapshot`, `etf_quotes` or `check_answer` | Paste into the Supabase SQL editor (rolls itself back). |
| `tests/e2e/calls-per-session.mjs` | Counts Supabase calls for a parent and a teen demo session (7 screens each, in-app navigation) and the gzipped JS a cold first screen loads. Stage 8: 196 → 25 calls; first screen 196.2 KB → 91.2 KB (parent) / 83.9 KB (teen) gzip | `npm run build && npm run preview`, then `DEMO_CODE=<code> node tests/e2e/calls-per-session.mjs` (`DIST` points at another build to compare) |
| `tests/e2e/stage1-ui.mjs` | 26 checks with two emulated phones (iPhone 13 + Pixel 7) walking the Stage 1 loop: start screen, authenticator set-up and sign-in, the 3-card intro once, the set-up checklist, add a teen, join, easy PIN refused, 5 wrong PINs lock, PIN reset, feedback from Me, PWA manifest and service worker | `npm run build && npm run preview`, then `node tests/e2e/stage1-ui.mjs` (needs a fresh `E2E_PARENT_C`) |
| `tests/e2e/stage10-ui.mjs` | 90 checks, two phones (the teen phone with reduced motion): checklist, teen intro, 4 teen tabs + Me, the full-screen Add task flow with due-date quick picks (live on the teen phone), Mark done → Approve badge → "Not yet" with a reason (live) → try again → approve (toast), the teen reward overlay (real task name, ring on the live balance, read out by screen readers, a fade not a pop under reduced motion, no confetti), idea and shout-out, a 10/10 quiz with v6 answers (+3 credits, ring, confetti behind the words; start_quiz sends no answers), practice money and two orders (the general-information tick once, no back arrow on success, "2 orders on their way · $150.00" with arrival and countdown on the teen garden), parent "This week" = teen "Your week" (waiting shown separately), a milestone set up, reached and approved on both phones, Activity (20 rows, no account rows under All), axe on every main screen, no page errors | `npm run build && npm run preview`, then `node tests/e2e/stage10-ui.mjs` (needs a fresh `E2E_PARENT_C`). Outside market hours the orders wait (the usual case); during market hours they fill and the waiting checks are skipped. |
| `tests/e2e/stage10-demo.mjs` | Demo family at 375 px (replaces the Stage 8 demo checks): every main parent and teen screen opens with no sideways scrolling, says "Practice money" on money screens, uses the one level line, singular words ("1 fund"), 40 px+ tap targets, short segment labels, chart ranges 1M · 6M · 1Y · All with "Value" / "Put in", EX07's "1 month" equal on the fund list and fund page, general-information notes, Activity paging and no account rows under All, old routes redirect. Nothing is bought or changed | `npm run build && npm run preview`, then `DEMO_CODE=<code> node tests/e2e/stage10-demo.mjs` |
| `supabase/tests/rls_stage11.sql` | Stage 11 checks: garden layout and notes stay in their family, a teen saves only their own garden, the rain/rainbow scene is added without changing the old weather field, the practice wallet has no limit, demo private copies | Paste into the Supabase SQL editor (rolls itself back). |
| `tests/e2e/stage11-home.mjs` | The teen's full-screen garden home at 390×844 (weather pill, avatar → Me, seed jar above the tabs, ✎ menu, chips, see-through tabs, Tasks badge = chip, swipe-up sheet by button, drag and Escape, pan by arrows, mouse drag and wheel), every garden item's sheet, note reactions, Arrange (fence saved, decoration spots), Postcard, Rename (gate sign and screen-reader description follow), spotlight line when a plant is planted, sounds in Me → Settings, reduced motion still scene; all 11 screen sizes and orientations (signs never cut off or under controls, ≥ 12 px, jar clear of plants, landscape rail, side panel ≥ 1000 px) with a screenshot each; Part G: keypad Add-money sheet from Home and Invest, no wallet limit ($750,000), "Invest it now", cancel-order confirm, parent read-only view; one wallet icon | `npm run build && npm run preview`, then `DEMO_CODE=<the demo code> [VISIT=<private copy token>] node tests/e2e/stage11-home.mjs` |
| `tests/e2e/stage11-taps.mjs` | Section 5: four teen phones (320×568, 390×844, 430×932, 844×390; two at night, two in rain) watch one private copy for 5 minutes while every garden event happens for real (credits, a level approved and planted, a lesson passed, notes, an order waiting and leaving the tray) plus the garden's own galahs, bees and butterflies; then `elementFromPoint` at every item's and control's centre, at both ends of the garden, and a real tap on every item | `npm run build && npm run preview`, then `DEMO_CODE=<the demo code> [VISIT=<private copy token>] node tests/e2e/stage11-taps.mjs` (`MINUTES=` to change the length) |
| `tests/e2e/stage11-perf.mjs` | Section 4: frames per second with the CPU slowed 4× for idle, rain, fireflies and planting; animations move only transform and opacity; one canvas; pauses when hidden; reduced motion is still; garden code size (≤ 60 KB gzip) | `npm run build && npm run preview`, then `DEMO_CODE=<the demo code> [VISIT=<private copy token>] node tests/e2e/stage11-perf.mjs` |
| `tests/e2e/stage12-start.mjs` | Start screen: "I'm a parent" opens the parent tour and "I'm a teen" opens the teen game straight away (the choice is in the address, so the phone's Back button returns to it; nothing is saved; works with storage blocked); parent cards (How it works: approve → credits fly → jar full → approve the milestone → planted; Three ways to invest: steady plan, milestones and invest now each play in a mini garden, only while on screen; You stay in control: what the app keeps and what the parent adds to open the account; Watch it grow: example, not a promise, general-information note); (the teen side is now the Stage 13b mini-game, covered by stage13b-game); Next/Back/dots, a real finger swipe, keyboard, screen-reader announcements, start-card funnel counts (answered by the test); 8 sizes incl. 320×568 and landscape with the buttons on screen without scrolling; reduced motion (still pictures), offline, slow server, axe | `npm run build && npm run preview`, then `node tests/e2e/stage12-start.mjs` |
| `tests/e2e/stage12-signup.mjs` | Stage 12 Part B: the 3-step parent sign-up (progress bar, a why-we-ask line on every field, errors read out, Back keeps answers), the teen join progress, 320 px and landscape, axe. Server calls are answered by the test (no accounts made) | `APP=http://localhost:4173 node tests/e2e/stage12-signup.mjs` |
| `tests/e2e/stage12-tours.mjs` | Stage 12 Parts C–D, on a private demo copy: the parent tour end to end from Help → "Take the tour again" (add a teen → invite code → first task → milestone → keypad in the Add-money sheet → fund → Buy → confirm → seedling → the teen's garden → "You're set up", checklist gone), Skip step, Escape and × pause, Resume from Help; the teen tour end to end (name the garden → seed jar → a plant → rosella → Mark done → first lesson with Start → "Your garden is ready" with confetti) and no credits given by the tour; spotlight dims the rest, "Step n of N", screen-reader status, focus on the control; every sentence 15 words or fewer; the bubble fits at 320×568 and 844×390; no pulse under reduced motion; axe | `DEMO_CODE=<code> node tests/e2e/stage12-tours.mjs` (`VIDEO=<folder>` records each phone) |
| `tests/e2e/stage12-help.mjs` | Stage 12 Part E: first-visit tips on parent Invest and Orders and teen Learn and Money (show once per person, "Got it" and Escape hide them for good, saved as `tip:<userId>:<id>`, hidden while a guided tour runs, a polite status that never takes focus, 44 px button, no bounce with reduced motion, inside a 320×568 screen); every ⓘ sheet's "Words to know" and "See all words" (full glossary with the 5 core words; the ETF entry followed by the general-information note); axe with a tip and with the glossary open; empty states for Activity, teen money activity and Orders link to the action | `npm run build && npm run preview`, then `DEMO_CODE=<the demo code> [VISIT=<private copy token>] node tests/e2e/stage12-help.mjs` |
| `tests/e2e/stage12-buy-wait.mjs` | Stage 12: the fund a parent picks is never dropped. The family load is held back on purpose: a fund picked and Buy tapped before the teen is known is kept; a reload on the buy screen keeps the fund and the amount typed; a live refresh never empties the buy screen; it never flashes "Choose a fund first" or "Add your teen first" while waiting; Review still works (nothing is placed) | `DEMO_CODE=… APP=http://localhost:4173 node tests/e2e/stage12-buy-wait.mjs` (private demo copy) |
| `tests/e2e/stage12-live-gap.mjs` | Stage 12: the teen's Done list stays right when live updates arrive at awkward times. (A) a full family load that read the database before an approval is held back until after it: the approved task stays on the Done list; (B) the live update for an approval is dropped on purpose (only the credits arrive): the app catches up with one family load and the task shows on the Done list; (C) the first load answers while joining the live channel is held back, and the approval lands in between: once joined, the app catches up and the task shows | `DEMO_CODE=… APP=http://localhost:4173 node tests/e2e/stage12-live-gap.mjs` (private demo copy) |
| `tests/e2e/stage12-tour-late.mjs` | Stage 12: a late tour never takes the parent off a screen. The tour-progress check is held back 20 s on purpose while a new parent goes to Add teen and types a nickname: they stay on Add teen with their typing kept and no tour; the tour starts once they are back on Home (step 1); with unsaved input, "Skip step" does not change screens — "Back to the tour" is offered instead and opens step 2; × still pauses; no page errors | `APP_URL=http://localhost:4173 E2E_PASSWORD=… node tests/e2e/stage12-tour-late.mjs` (needs a fresh `E2E_PARENT_C`) |
| `tests/e2e/stage12b.mjs` | Stage 12b: parent log in ("Use the email you signed up with", "Forgot password?" link 44 px); Forgot password (bad email, the same "If that email has an account, we've sent a link." and about the same wait for unknown and known emails, server answers `{"ok":true}` either way, no password change without the link); reset page with no link and with an expired link; Help "I forgot my password." and "My teen forgot their username."; teen log-in line; on a private demo copy: the username with Copy on Your teens, the parent Home wallet chip (beside the teen's name, opens the wallet, goes up after Add money and down after investing), the teen Me menu (fits 390×844, tiles, four groups, every row opens its page with a back arrow, Edit avatar and nickname, garden name, Decorations opens arrange mode, sounds switch, tour, feedback, log out, 320/430/landscape), axe. Optional full reset: see "Password reset test" | `DEMO_CODE=<the demo code> APP=http://localhost:4173 [OUT=<folder>] node tests/e2e/stage12b.mjs` |
| `tests/e2e/stage13-api.mjs` | Stage 13/13b server test, no browser: approve all, trusted tasks, push subscriptions and settings, push-dispatch, weekly summary, slow-open log, the parent PIN (set, unlock, 5 wrong tries, lock), the database refusing money and approval calls without a recent unlock, 13b: trusting a task and changing its credits need the PIN, a parent without a PIN is never asked | `E2E_PASSWORD=… E2E_PARENT_A=… E2E_PARENT_B=… node tests/e2e/stage13-api.mjs` (two fresh made-up parents) |
| `tests/e2e/stage13-ui.mjs` | Stage 13/13b in the browser: PIN set-up, lock and unlock, the "enter your PIN" sheet when the server asks, 13b fail-closed ("Something went wrong. Try again." and a logged error), Approve all, trusted tasks behind the PIN, notification settings, weekly summary card, forgot-PIN note, slow-start Retry | `APP=http://localhost:4190 E2E_PASSWORD=… E2E_PARENT_A=… node tests/e2e/stage13-ui.mjs` (one fresh made-up parent) |
| `tests/e2e/stage13-garden.mjs` | Stage 13 Part B on a private demo copy: garden animals react once to real progress (task, lesson, level), nothing replays on first open, reduced motion keeps the plants on screen | `VISIT=<copy token> APP=… node tests/e2e/stage13-garden.mjs` |
| `tests/e2e/stage13-order.mjs` | Stage 13 Parts A, C, G1: ordering feels like planting, the three ways explained in place, the teen's money split by source, no jumps on Invest and Money (places and cancels one small order on a private copy) | `VISIT=<copy token> APP=… node tests/e2e/stage13-order.mjs` |
| `tests/e2e/stage13-three-ways.mjs` | Stage 13 Part C1: steady plan, milestone and invest now end to end on a private copy, with the market clock moved (open, closed, evening, weekend) | `VISIT=<copy token> APP=… node tests/e2e/stage13-three-ways.mjs` |
| `tests/e2e/stage13-screens.mjs` | Stage 13 Part G: every main parent and teen screen at 8 sizes: no page errors, no sideways scrolling, layout shift under 0.1, a heading. Optional RM=1, SLOW=1, OFFLINE=1 (offline is only checked when set), SHOTS=dir | `VISIT=<copy token> APP=… node tests/e2e/stage13-screens.mjs` |
| `tests/e2e/stage13b-game.mjs` | Stage 13b teen start screen: the one-minute "build your garden" game, taps only, drag and swipe, keyboard, Back and Skip, dots, screen-reader names, first name kept on the phone, sound only after a tap, reduced motion, 320×568 to tablets | `APP=http://localhost:4190 node tests/e2e/stage13b-game.mjs` |
| `tests/e2e/calls-per-session.mjs` | Report only: counts server calls in a typical parent and teen session | `VISIT=<copy token> APP=… node tests/e2e/calls-per-session.mjs` |
| `tests/e2e/stage14-api.mjs` | Stage 14 server test, no browser: invite codes (same message for every wrong code, device block, ticket), account opening with the authenticator code, identity stub, teen and signed-out users read nothing legal, bank account (last 3 digits only), PayTo, bank transfer, a declined payment, withdrawal, the payments job, statements, tax summary, $0 fee | `E2E_PASSWORD=… E2E_PARENT_A=… S14_CODE=… node tests/e2e/stage14-api.mjs` (one fresh made-up parent, one open invite code; QUICK=1 skips the payments-job wait) |
| `tests/e2e/stage14-ui.mjs` | Stage 14 in the browser with screenshots: invite-code step, finish card, all account-opening steps, add money (PayTo, bank transfer, declined), withdraw, money list settling, cash chip, fund PDS/TMD, order fee line, statements and PDFs, investment account, legal pages and privacy v2, teen "When I turn 18", no practice wording anywhere. FILL_WAIT=<file> waits for the test order to be filled by hand (outside market hours) and checks the trade confirmation | `APP=… PW_CHROMIUM=/opt/pw-browsers/chromium E2E_PASSWORD=… E2E_PARENT_A=… S14_CODE_UI=… [SHOTS=dir] [FILL_WAIT=/tmp/fill] node tests/e2e/stage14-ui.mjs` (one fresh made-up parent) |
| `supabase/tests/rls_stage14.sql` | Stage 14 database checks: legal, identity, bank, deposit, withdrawal and acceptance rows readable only by that parent; no direct writes; identity stub; deposits and withdrawals; owner manual verify (audited); invite codes; delete-family removes it all | run in the SQL editor or via the Supabase MCP (rolls back) |
| `supabase/tests/rls_stage13b.sql` | 13b: the PIN check fails closed for a parent with a PIN, never for others; the tasks trigger guards credits and trust; server jobs never asked | run in the SQL editor or via the Supabase MCP (rolls back) |
| `supabase/tests/rls_stage13b_security.sql` | 13b security tidy-ups: server-only helpers locked, GraphQL refused, the parent PIN try counter (atomic, max 5, never switches back on) | same (rolls back) |
| `supabase/tests/rls_module_attempts.sql` | Quiz attempts: each family sees only its own, teens and parents can't write scores, signed out sees nothing | same (rolls back) |
| `supabase/tests/rls_stage16.sql` | Stage 16: safety messages (who can see them, the locked record, deleting a family), the staff log's end date, only the details something needs, the lessons (opening, drawing, marking, retakes, credits, none for parents), explain-it-back, "Why I chose this", names everywhere | `bash scripts/test-db.sh stage16` |
| `tests/e2e/stage16-learn.mjs` | Learning as a teen: a failed check, a pass, credits, carrying on after closing, a scenario with two endings, the case study, a new topic opening, "Still got it?", money questions, helplines, and no counting anywhere, not even at the end. As a parent: three tabs, and "How Mia is going". 320 px and 390 px | `node scripts/test-e2e.mjs stage16-learn` |
| `tests/e2e/stage16-family.mjs` | The three ways page, "Why I chose this" from parent to teen, the Ask your family tasks, a safety message, old links, and old names nowhere | `node scripts/test-e2e.mjs stage16-family` |

All demo tests use a **private copy** of the demo family (Stage 11; 24 hours, made by `demo-login` with `copy: true`), never the shared demo family. Pass `VISIT=` to reuse one copy across runs (there's a limit of 10 new copies per visitor per day). `tests/e2e/lib/session.mjs` opens a copy and signs a browser in; `tests/e2e/lib/events.mjs` makes real garden events in it.

## Test accounts

Parent sign-up needs a real email confirmation, so the tests use throwaway parents created
directly in the database (SQL editor). Use an `@example.com` address and a password you keep
out of the repo:

```sql
-- One confirmed parent. Run once per test parent; change the email, names and password.
with u as (
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token)
  values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'e2e-parent-a@example.com', extensions.crypt('<password>', extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"],"test_account":true}',
    '{"display_name":"E2E Parent A","family_name":"E2E Family A","consent":"true"}', now(), now(),
    '', '', '', '', '', '', '', '')
  returning id, email)
insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), id, id::text, jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true),
       'email', now(), now(), now() from u;
```

Environment for the scripts:

- `E2E_PASSWORD` – the test parents' password
- `E2E_PARENT_A`, `E2E_PARENT_B` – two fresh parents (API test; they must not have an authenticator yet)
- `E2E_PARENT_C` – a fresh parent for the UI test (no authenticator yet)
- `APP_URL` – defaults to `http://localhost:4173`
- `PW_CHROMIUM` – path to an installed Chromium if Playwright's own download is missing
- `SHOTS` – optional folder for screenshots

The API test ends with the join rate-limit check, which blocks your IP from joining for 15
minutes. Clear it afterwards with `select private.clear_join_blocks();` (SQL editor).

## Password reset test (stage12b, optional part)

Reset emails are never sent to test addresses (`@example.com` and the other reserved domains),
so the full reset is tested with a one-time link planted in the database for one fictional,
unused test parent (no authenticator yet):

```bash
RESET_EMAIL=e2e-parent-<x>@example.com E2E_PASSWORD=<test password> RESET_DIR=<scratch folder> \
  DEMO_CODE=<the demo code> node tests/e2e/stage12b.mjs
```

The test sets up an authenticator for that parent, writes `RESET_DIR/plant.sql` and waits.
Run that file in the SQL editor, then create the empty file `RESET_DIR/planted`. The test opens
the link, sets a new password, enters the code, and checks that the password is only saved after
the code, that the old password stops working, that another phone signed in earlier is logged
out and that the audit log has the reset. At the end it puts the parent back (test password, no
authenticator), so it can be used again. Nothing that could sign in is printed.

## Test families (left out of owner counts)

The owner's numbers and funnel leave out test families and demo copies
(`private.is_test_family`): demo families and private demo copies, and families with a parent
whose sign-in carries the server-only flag `app_metadata.test_account = true` (migration 057).
Only SQL or the service key can set it, so a family's name or email address never makes it a
test family. **Every made-up test parent you create must get the flag** (the recipe above sets
it); without it the family counts as real, stays "pending" after account opening, and its
money never clears. Test families are verified by the identity stub straight away.
Browsers run by a test tool (`navigator.webdriver`) don't send funnel counts unless the test
sets `localStorage['track-in-tests'] = '1'`. Database checks: `supabase/tests/rls_stage12b.sql`.

## Cleaning up test data

In the SQL editor (the demo family and real families are never touched):

```sql
select private.delete_test_families();  -- flagged test families named "E2E…", plus flagged e2e-parent-…@example.com logins with no family
select private.clear_join_blocks();     -- the join rate-limit the API test sets off
```

## Owner account (the `/owner` screen)

An owner is a separate login (not your parent login) with `app_metadata.role = 'owner'`. It has no
family. Create it in the SQL editor — put your own email and a strong password in the two places marked:

```sql
with u as (
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token)
  values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    '<owner email>', extensions.crypt('<owner password>', extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"],"role":"owner"}', '{}', now(), now(), '', '', '', '', '', '', '', '')
  returning id, email)
insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), id, id::text, jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true),
       'email', now(), now(), now() from u;
```

Then open the app → "I'm a parent" → "Log in" → log in with that email and password → set up the authenticator →
you land on `/owner`. The owner screen needs the authenticator every time (aal2): migration 027 had
dropped it, and Stage 14 (migration 054) puts it back, checked on the server for every owner call.
Browser test: `E2E_OWNER=<a fresh test owner> node tests/e2e/owner-ui.mjs`.

## Stage 10 note

The Stage 2–8 browser tests drove screens that the Stage 10 redesign replaced, so they were
retired. What they checked in the browser is now in `stage10-ui.mjs` and `stage10-demo.mjs`;
the server rules they relied on are still checked by the unchanged `supabase/tests/rls_stage*.sql`.
Each run of `stage1-ui.mjs` or `stage10-ui.mjs` sets up an authenticator for its parent, so use a
new `E2E_PARENT_C` every run.

Since Stage 12 a new parent (no teens yet) and a new teen get the guided tour on first sign-in,
instead of the old 3-card intro. `stage1-ui.mjs` and `stage10-ui.mjs` check that it starts, pause it
with × (`tests/e2e/lib/tour.mjs`), check it stays paused on the next sign-in, and carry on. They
also expect the six-step checklist with "Show me" buttons.

## Stage 14 notes
- Money only clears for a family whose investment account is open. `tests/e2e/lib/account.mjs`
  (`openAccount`) opens it for a made-up family through the API; `stage10-ui.mjs` uses it.
- Made-up `@example.com` families are verified by the identity stub straight away. Payments of an
  amount ending in 13 cents fail for them (the stub's "declined" case).
- Parents in `stage1-ui.mjs` and `stage10-ui.mjs` must be called Sam (the tests look for "Welcome, Sam").
- The login service refuses `@example.com` sign-ups, so using up an invite code is checked in
  `rls_stage14.sql`; the browser tests answer the last sign-up call themselves.
