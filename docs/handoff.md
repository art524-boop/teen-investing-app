# Handoff: after Stage 13b, before Stage 14

> **Update, 19 December 2026:** Stage 14 is built and tested on the PR 21 preview (0.10.0), not
> merged. Report: `docs/reports/stage-14.md`. At "go live": merge, then apply
> `supabase/golive/stage14_golive.sql` (invite-code sign-up on, deposits only, `add_practice_money`
> locked) and confirm the settings. Until then the live 0.9.1 app keeps working unchanged.

Read this first in any new chat that works on this app. It says where things stand, how we work,
how to test, and what Stage 14 must be careful about. `CLAUDE.md` (project rules) still applies,
and `docs/decisions.md` (Yesh's decisions) wins over it wherever they differ.

## Where things stand

- **App:** practice-money family investing app for Australian teens. React + TypeScript + Vite PWA,
  Supabase (Auth, Postgres with RLS, Realtime, Edge Functions, Sydney), Netlify.
- **Repo:** `art524-boop/teen-investing-app` (public: never commit secrets, the demo code or the
  test password). `main` deploys to https://teeninvest8.netlify.app. Each pull request gets a
  preview at `https://deploy-preview-<n>--teeninvest8.netlify.app`.
- **Supabase project:** `xexbqazrficbnbxnycki`. One database is shared by the live site and every
  preview, so every server change must be additive and harmless to the version that is live.
- **Version:** 0.9.1 after Stage 13b (parent PIN, push notifications, trusted tasks, Approve all,
  weekly summary, the teen "build your garden" start game, and the 13b fixes and audit tidy-ups).
- **Decisions:** `docs/decisions.md` (product, engagement, security; read before any stage).
- **Stage prompts:** `docs/stages/` (one file per stage; next is `docs/stages/stage-14.md`).
- **Reports:** `docs/reports/` (every stage, review and checker report).
- **Older stage notes:** `docs/stage13.md` (Stage 13 and 13b), `docs/stage13-notes/`, `docs/scope.md`
  (field lists; parts are out of date, see "Known differences" below).

## How we work: one chat per stage

Work happens in the Claude project **"Teen Invest"**, with **one thread per stage**
(Stage 14, Stage 15, ...). Only one thread changes code at a time; reviewer and checker threads
are read-only. Each stage branches from `main` and gets one pull request with a deploy preview.
The stage prompt is in `docs/stages/` and the report goes in `docs/reports/`. Why:

- A stage fits in one chat without running out of room, so nothing gets forgotten mid-stage.
- Each thread starts from this file, `docs/decisions.md` and the stage prompt, so it has the same rules and test setup.
- At the end of each stage, that chat updates this file ("Where things stand", test parents left,
  new recommendations) so the next chat can start cleanly.

Small side jobs (one bug, one question) can have their own short chat too. A separate scheduled
checker (below) re-tests the live app; it reports only and never changes code.

### Rules every chat follows

- Plan first; build in stages; finish and verify one stage before the next.
- All database changes are migrations in `supabase/migrations/`. When applied with the Supabase
  MCP, rename the file to the version it records (`<version>_<name>.sql`, see `list_migrations`).
- Every table has RLS on and an RLS test. Money and credit changes happen only on the server.
- Never print, log or commit secrets: `TEEN_PIN_SECRET`, `PARENT_PIN_SECRET`, push (VAPID) keys,
  service keys, the test password, the demo code.
- Don't touch real families or the shared demo family. Tests use made-up families
  (`e2e-parent-...@example.com`, names starting "E2E") and private demo copies.
- Don't delete data or drop tables. Don't spend money or sign up for paid services.
- Never merge until Yesh says "go live", and only when every suite passes; if anything fails,
  stop and report. Don't merge around a failure.
- A read-only reviewer thread checks each stage before "go live".
- Each thread makes its own random test password for the made-up `@example.com` test parents and
  never prints it. Yesh gives the demo code in the thread's first message.
- If something is missing or needs Yesh's click, say exactly what and list it at the top of the
  report.
- No AI model names in commits or pull requests. Commits end with the trailer the session gives.

## Testing

### Database tests (`supabase/tests/*.sql`)

Each runs inside one transaction and rolls back, printing PASS/FAIL lines. Run them through the
Supabase MCP `execute_sql` (strip `--` comment lines first) or the SQL editor. Several need at
least two made-up test families with a teen.

| File | Last result (Stage 13b) |
| --- | --- |
| rls_stage1 | 54/54 |
| rls_stage6 | 35/35 |
| rls_stage11 | 37/37 |
| rls_stage12b | 34/34 |
| rls_stage13 | 44/44 |
| rls_stage13b | 22/22 |
| rls_stage13b_security | 11/11 |
| rls_module_attempts | 10/10 |

### Browser and API suites (`tests/e2e/*.mjs`)

See `tests/e2e/README.md` for what each one covers and how to start it. In short:

1. `npm run build`, then serve `dist` (for example `npx vite preview --port 4190 --strictPort`).
2. Run suites **one at a time** (they share one browser and one database; running them together
   or while other heavy work runs causes false timeouts). Don't rebuild `dist` during a run.
3. Environment: `APP` / `APP_URL` (the served app), `E2E_PASSWORD` (the test password),
   `DEMO_CODE` (the demo code), `VISIT` (a private demo copy token, made by the demo login),
   `E2E_PARENT_A`/`B`/`C` (fresh made-up parents, see below), `PW_CHROMIUM` if Playwright needs the
   browser path.
4. Mask secrets in any saved output (for example pipe through `sed "s/$E2E_PASSWORD/***/g"`).

**Suites that need fresh parents** (never signed in, no authenticator set up): stage13-api (A, B),
stage13-ui (A), stage1-api (A, B), stage1-ui (C), stage10-ui (C), stage12-tour-late (C). A parent is
used up once a suite signs in with it.

**Making more fresh parents:** insert into `auth.users` + `auth.identities` with an `@example.com`
address, copying `encrypted_password` from an existing test parent inside the SQL (so the password
never appears in a query or log). The signup trigger creates the `parents` row.

### Secrets a new chat won't have

The test password and the demo code live only in the old session's scratchpad, never in the repo.
A new chat must either be given them by the owner, or reset the test password for the made-up
parents (a new random value, stored only in that chat's scratchpad, never printed). The demo code
can be read by the owner from the database (`private.demo_family`), never printed in chat.

## Scheduled checker

A daily read-only checker runs against the live site with its own made-up test parents
(`e2e-checker-1` to `e2e-checker-3@example.com`), files GitHub issues labelled "checker", and
puts its reports in `docs/reports/`.

A scheduled task re-tests the live app on its own (see the session that set it up for the exact
schedule). It runs the database tests (rolled back), checks the Supabase advisors, the recent
`app_errors` and slow-open logs, opens the public pages and the start screen and looks for failed
requests and console errors, and reports. It never changes code, never touches real families or
the shared demo family, and never prints secrets. Each run uses some of your Claude plan.

## Stage 14: careful points

Stage 14 ("build the real version", prompt in `docs/stages/stage-14.md`) turns practice money into
a real product. Before any real
family uses it:

- **Bank details:** placeholders only, and non-routable (never a real BSB or account number).
- **Identity check:** a stub that only ever verifies made-up test families.
- **Licensing:** no made-up AFSL or licensee number anywhere. Real investing advice and real money
  need an Australian Financial Services Licence (or an authorised representative arrangement).
- **Legal details:** keep them in separate, locked-down tables (server-only, RLS, audited).
- **A lawyer reviews** the terms, privacy policy, product disclosure and the teen flows before
  any real family is invited.
- Keep the shared-database rule: Stage 14 server changes must not break the live practice app
  until Stage 14 itself goes live.

## Audit after Stage 13b

Four read-only reviews checked accessibility and v6 fidelity, the key rules, docs and test claims,
and security and privacy. Fixed in 13b (operations only, no feature or model changes):

- With reduced motion on, every garden plant disappeared (now they stay and just don't sway).
- Parent PIN wrong-try counter is now atomic: many tries sent at once can't check more than 5.
- GraphQL (unused) is refused, closing a way around the parent PIN gate.
- Server-only database helpers can no longer be run by signed-in users; nothing public is open to
  PUBLIC.
- Owner funnel now counts the teen mini-game steps (it always showed 0 before).
- Invest: a fund at 0% is caught on screen; the steady-plan timing line is accurate.
- Push notification clicks open this site only; manifest `id`; no portrait lock.
- Tests that could pass without checking anything were fixed (stage13-api parent B, the 13b
  server-job check), and new RLS tests were added (quiz attempts; 13b security).
- `config.jsonc` lists all 10 Edge Functions; `.env.example` names `PARENT_PIN_SECRET`; stale
  docs corrected; screen-reader "(opens in a new tab)" on Add teen.

### Recommendations (not done: they change features, settings or the model, or need your call)

Security and privacy
1. Teen login: add a per-IP/device limit as well as the per-account lock (today anyone can lock a
   teen out with 5 wrong PINs, and the "locked" reply shows the username exists).
2. Rate limits trust the first `X-Forwarded-For` entry, which a client can set. Use the gateway's
   own address header.
3. Owner screen signs in without the authenticator (migration 027). Put two-step back.
4. Supabase Auth settings (dashboard): minimum password length 10 to match the app; turn on
   "secure password change"; leaked-password protection if the plan allows.
5. Demo logins (teen PIN, parent password, TOTP secret) are stored readable in private tables.
6. Privacy page: list push subscriptions (and that pushes pass through Apple/Google/Mozilla),
   parent PIN hashes and weekly summaries; the hashed password-reset records can outlive a family
   deletion; contact email is still a placeholder.
7. "Delete our family's data" doesn't clear the phone's own storage (game name, remembered demo
   code).
8. Anonymous error/usage logging shares one app-wide cap; someone could crowd it.
9. Password reset links may land on any deploy preview of this site.
10. Edge Functions allow any web origin (fine with bearer tokens; could be limited to the site).

Rules and wording (v6 / spec)
11. Garden weather changes daily within a month; the rule says monthly.
12. "No upper limit" texts vs hard caps ($100M milestone, $1B add-money, `numeric(12,2)` wallet).
13. Monthly steady deposits drift to the 28th after a short month; the Show-me preview differs.
14. The audit log is removed by demo resets, family purge and test clean-up (an undocumented
    exception to "never deleted").
15. The full-screen teen garden, reward cards and push texts show dollar amounts without
    "Practice money" or the general-information note.
16. Changing the module-credit setting isn't audited.
17. A teen can learn quiz answers by clearing storage and retrying (no credit is lost or gained).
18. Garden notes come close to the "no chat" rule; keep them to fixed reactions if in doubt.
19. Dark mode from v6 was dropped; `--muted` is lighter than v6; some tab and button names differ.

Accessibility
20. The reward pop-up doesn't trap focus; switching tabs doesn't move focus or announce the
    screen.
21. Low contrast: switch track (~1.5:1), hero label 3.65, white on leaf green 3.59, `.st-never`
    3.90, locked disc 2.26, input borders 1.44, chevrons 2.47.
22. The start game has no mute button; the push badge icon is full colour.

Operations
23. `market_tick` runs as one transaction (one error stops every family's orders that minute),
    and more than 8 overdue steady deposits could repeat an order key. Split per family and widen
    the key when there is time for a careful change and test.
24. `docs/scope.md` still says push is out of scope and uses some old names; migration comments
    about weather (010) and "show real values" (007) are out of date.
25. RLS tests are still missing for `tour_progress`, `etf_categories`, `private.idempotency` and
    `private.quiz_runs`; teen direct writes to `plans`/`milestones` and teen `cancel_order` aren't
    tested; the delete-data leftover check only scans public tables with a `family_id`.
26. stage13-screens only checks offline behaviour when run with `OFFLINE=1`.
