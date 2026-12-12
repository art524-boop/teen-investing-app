# End-to-end tests

All tests run against the real Supabase project:

| Test | What it covers | How to run |
| --- | --- | --- |
| `supabase/tests/rls_stage1.sql` | 54 row-level-security checks: family A can't see family B, teens can't read each other or write anything, audit log is append-only (but goes with its family on delete-data), PIN lock and join rate-limit helpers | Paste into the Supabase SQL editor. It rolls itself back. Every row should say PASS. |
| `tests/e2e/stage1-api.mjs` | 48 checks through the real Edge Functions: two-step verification, add teen, join, log in, 5-wrong-PIN lock, PIN reset, new invite, audit log, join rate limit | `NODE_USE_ENV_PROXY=1 node --env-file=.env tests/e2e/stage1-api.mjs` (the proxy variable is only needed behind a proxy) |
| `supabase/tests/rls_stage2.sql` | 54 Stage 2 checks: family B can't see family A's tasks, a teen can't approve their own work or write the ledger, approve pays once, "Not yet" costs nothing, weekly reopen, ideas, shout-outs, no cap, every decision audited | Paste into the Supabase SQL editor (rolls itself back). |
| `tests/e2e/stage2-ui.mjs` | Two phones: every change must appear on the other phone within 5 seconds without refreshing (task created, submission, approval, Not yet, ideas, shout-outs, archive); prints sync times | `npm run build && npm run preview`, then `node tests/e2e/stage2-ui.mjs` (needs a fresh `E2E_PARENT_C`) |
| `supabase/tests/rls_stage3.sql` | 43 Stage 3 checks: nobody can read correct answers, start_quiz returns no answers and reshuffles, locked topics refuse to start or grade, 7/10 is Not yet, first pass pays 3 once (auto or after approval), teens can't award credits or unlock topics, unlock_next_topic opens topic 2, every credit audited | Paste into the Supabase SQL editor (rolls itself back). |
| `tests/e2e/stage3-ui.mjs` | Two phones: topics (1 open, 2–6 locked), key points, quiz (dots, 44px answers), 7/10 Not yet, retake reshuffles, 10/10 +3 once, network check that start_quiz sends no answers, automatic credits off → parent approves within 5 s; answers come from the v6 reference file | `npm run build && npm run preview`, then `node tests/e2e/stage3-ui.mjs` (needs a fresh `E2E_PARENT_C`) |
| `supabase/tests/rls_stage4.sql` | 84 Stage 4 checks with a moved clock (`app.now`): v6 price generator bit-for-bit, 3 years of trading-day prices, market hours incl. daylight saving, Invest now fills when open / waits on a weekday evening and a weekend and fills at the next open, $50 minimum, more than free cash, double taps, cancel (not milestone), steady plan deposits at 09:00 and auto-invest, milestones at $100 and $2,500 with v6 credit accounting, holdings add up, RLS (teen reads only their own money; other families see nothing), every money action audited | Paste into the Supabase SQL editor (rolls itself back). |
| `tests/e2e/stage4-ui.mjs` | Two phones: practice wallet, ETF list/search/categories, ETF details + chart, basket + confirm sheet, "filled at $x" (market open) or live countdown + Cancel (market closed), double tap = one order, holdings add up, milestone reached live on both phones, short wallet → Add practice money, approval unlocks topic 2, $2,500 milestone, teen sees the portfolio in dollars, steady plan, 44px targets and labels | `npm run build && npm run preview`, then `node tests/e2e/stage4-ui.mjs` (needs a fresh `E2E_PARENT_C`). Run once during ASX hours and once outside to cover both paths. |
| `tests/e2e/stage4-update.mjs` | Part A: an open app moves to a new release by itself when it comes back to the front, waits (banner) when the person is typing, updates with one tap or on the next screen change; a screen whose old code file is gone after a release still opens (reloads once, no error screen); cache headers | `node tests/e2e/stage4-update.mjs` (builds and serves itself) |
| `supabase/tests/rls_stage5.sql` | 37 Stage 5 checks with a moved clock: empty garden, first fill plants the right plant, July 2026 (prices fell) is cloudy with a calm note and no plant shrinks, a second category adds a plant, a deposit grows it, time slider months, topic feature (bird bath), badges incl. six months and held through a cloudy month, journey credits match the ledger, portfolio history = units × price, access (teen reads their own history; other families and visitors see nothing), speed | Paste into the Supabase SQL editor (rolls itself back). |
| `tests/e2e/stage5-ui.mjs` | Two phones: empty garden, Journey timeline and badges, the gum tree appearing live when the milestone fills, time slider, weather card, parent Home (value chart 1M/6M/1Y/All, holdings add up, snapshot with garden, activity), passing topic 1 adds the bird bath live, dollars on the teen garden, screen-reader text, reduced motion, load times | `npm run build && npm run preview`, then `node tests/e2e/stage5-ui.mjs` (needs a fresh `E2E_PARENT_C`). It prints `READY_FOR_FILL <username>` and waits: fill that teen's waiting order from the SQL editor (`begin; select set_config('app.now','2026-09-15 11:00+10',true); select private.fill_order(o.id) from orders o join teens t on t.id=o.teen_id where t.username='<username>' and o.status='waiting'; commit;`). |
| `tests/e2e/demo-ui.mjs` | Demo family: the parent and teen demo links open straight in (no password or authenticator code), the Start page's "Try the demo family" with a typed code, a wrong code is refused, the two demo phones stay in sync | `npm run build && npm run preview`, then `DEMO_CODE=<code> node tests/e2e/demo-ui.mjs`. The code lives only in the founders' hands; the database keeps just its SHA-256 hash (`private.demo_family`). |
| `supabase/tests/rls_stage6.sql` | 34 Stage 6 checks: earlier access rules after the one-SELECT-policy-per-table merge, Activity feed (parent only, own family, Money/Tasks chips, teen filter, search by ETF or amount, paging, $0.00 amounts), owner numbers/feedback only for the owner role (password only since migration 027; parents and teens refused), `app_errors` blanks emails/ids/long numbers, demo hardening (right code only, refused for a real family, `demo_enabled` switch, demo can't be deleted), and "Delete our family's data": no rows left in any table, logins and sessions gone, feedback gone, anonymous `deletion_log` row, other family untouched | Paste into the Supabase SQL editor (rolls itself back, so nothing is really deleted). |
| `supabase/tests/stage6_premerge.sql` | 5 checks for migration 018: wrong invite/demo code records (IP address or device id) older than 24 hours are purged and newer ones kept, the purge job is scheduled every 15 minutes, app users can't run it, and owner feedback shows a 6-character family code instead of the family name | Paste into the Supabase SQL editor (rolls itself back). |
| `tests/e2e/stage6-ui.mjs` | Two phones: privacy pages linked from Start and marked draft, axe (WCAG 2.1 A/AA, serious + critical) on every main parent and teen screen, wallet chip → "Add practice money", Home order, Activity (Sydney date headings, live update, chips, search, read-only details), account menu groups, teen switcher, version, offline banner, `/owner` refused for parents and teens, then a real "Delete our family's data" (wrong code refused, both phones signed out, the login no longer works) | `npm run build && npm run preview`, then `node tests/e2e/stage6-ui.mjs` (needs a fresh `E2E_PARENT_C`; the family is deleted at the end — `SKIP_DELETE=1` keeps it) |
| `supabase/tests/rls_stage7.sql` | 43 Stage 7 checks: a teen reads their own wallet, plans, orders, order lines, holdings, milestone amounts, history and journey dollars; `teen_investments` totals equal holdings, shares add to 100%, sources (milestone level, steady plan, parent) and identical output for the parent; a sibling, another family or a visitor sees nothing; teen activity is money only and their own; a teen still can't add money, invest, cancel, change plans, approve or write money tables; nothing mentions `show_real_values` any more and the column is gone (migration 020) | Paste into the Supabase SQL editor (rolls itself back). |
| `supabase/tests/rls_stage8.sql` | 9 Stage 8 checks: `family_snapshot` and `invest_snapshot` show only the caller's family, the general-information tick is per parent and a teen can't set it, anonymous visitors can't call `family_snapshot`, `etf_quotes` or `check_answer` | Paste into the Supabase SQL editor (rolls itself back). |
| `tests/e2e/stage7-ui.mjs` | Two phones: five teen tabs, empty My investments, the switch gone from Family settings, steady plan in the teen wallet, a milestone approved while the market is closed shows the waiting card with a ticking countdown, the fill appears live, headline = parent Home to the cent, chart Since you started / 1 month / 6 months / 1 year / All (no 1-day, no ticking), calm "Down … this year — markets move around" wording in a neutral colour, mix, fund card and page, "Learn more" opens the right module, Garden and Journey in dollars, the garden button, How you got here, money-only activity, "What Mia sees" for the parent, axe | `npm run build && npm run preview`, then `node tests/e2e/stage7-ui.mjs` (needs a fresh `E2E_PARENT_C`). It prints `READY_FOR_FILL <username>` and waits: fill that teen's waiting order backdated to `2025-06-16 11:00+10` (same SQL as Stage 5) so the fund has fallen over the past year. |
| `tests/e2e/stage8-ui.mjs` | Demo family at 375 px: one price and date per ETF everywhere, "1 month" wording, the dated demo story and who did what, one task count, "N of M credits to Level N" everywhere, 16 px search inputs, chart dates that don't touch, nothing cut off, the footer feedback link, the merged demo banner, Funds / Plans / Orders, the wallet chip, the sticky order bar and confirm wording (nothing is bought), the once-per-account general-information tick, the teen "Money" tab, plant art and 3-decimal units, Investing basics second and locked topics' key points, quiz focus mode with instant feedback, the living garden (width, sway, Sydney sky, tap a plant), reduced motion, and the weekly recap (`?recap=1`) | `npm run build && npm run preview`, then `DEMO_CODE=<code> node tests/e2e/stage8-ui.mjs` |
| `tests/e2e/calls-per-session.mjs` | Counts Supabase calls for a parent and a teen demo session (7 screens each, in-app navigation) and the gzipped JS a cold first screen loads. Stage 8: 196 → 25 calls; first screen 196.2 KB → 91.2 KB (parent) / 83.9 KB (teen) gzip | `npm run build && npm run preview`, then `DEMO_CODE=<code> node tests/e2e/calls-per-session.mjs` (`DIST` points at another build to compare) |
| `tests/e2e/stage1-ui.mjs` | 22 checks with two emulated phones (iPhone 13 + Pixel 7) walking the whole Stage 1 loop in the browser, plus PWA manifest and service worker | `npm run build && npm run preview`, then `node tests/e2e/stage1-ui.mjs` |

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
    '{"provider":"email","providers":["email"]}',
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

## Cleaning up test data

In the SQL editor (the demo family and real families are never touched):

```sql
select private.delete_test_families();  -- every family named "E2E…" plus the e2e-parent-…@example.com logins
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

Then open the app → "I'm a parent" → log in with that email and password → you land on `/owner`.
Since migration 027 the owner screen needs only the password (no authenticator); parents still
always need the authenticator. To require it for the owner again, see the note in migration 027.
Browser test: `E2E_OWNER=<a fresh test owner> node tests/e2e/owner-ui.mjs`.
