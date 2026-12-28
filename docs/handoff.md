# Handoff

Read this first in any new chat that works on this app. It says where things stand, how we work and
how to test. `CLAUDE.md` holds the rules, `docs/decisions.md` wins over it wherever they differ, and
`docs/architecture.md` explains how the parts fit together.

## Where things stand

- **Live:** version 0.11.0 (Stage 15, live since 25 December 2026, with the start screen of PR 38) at
  https://teeninvest8.netlify.app, published from `main`. No real money moves: payments, identity
  checks and orders are stand-ins until there is a licence.
- **Waiting for Yesh's "go live":** Stage 16, version 0.12.0. Prompt `docs/stages/stage-16.md`, report
  `docs/reports/stage-16.md`, steps for the day `docs/golive/stage-16.md`, branch
  `claude/project-thread-0yygpr`. Its migrations 077 to 082 are not on the live database.
- **On hold until there is one:** a company, a licence or licensed partner, and everything that needs
  them. The app must not suggest that any of them exists.
- **Repo:** `art524-boop/teen-investing-app`. **It is public:** never commit secrets, the demo code,
  a test password, private notes about open gaps, or investor material.
- **One database** is shared by the live site and every preview, so every server change must be
  additive and harmless to the version that is live. A preview of a branch whose migrations aren't
  applied yet will show errors on its new screens. That is expected; test on the local copy.
- **Never run `supabase db push` against live.** Nine Stage 13 files have other version numbers there.
- **Reports:** `docs/reports/`. **Older stage notes:** `docs/stage13.md`, `docs/scope.md` (history).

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

### The local copy (use this)

The whole back end runs on one machine with made-up data. Nothing touches the live project.

```
npm ci
bash scripts/local-stack/up.sh .          # about 2 minutes the first time
source /tmp/stage15-local/env.sh          # throwaway test settings: never print them
bash scripts/test-db.sh [name]            # every database suite, a few seconds
node scripts/golive/wrap-tests.mjs --out <empty folder>   # the same suites for the live database: never run them bare
npm run build && node scripts/test-e2e.mjs [name]   # browser suites, a few at a time
```

- Database suites run in a transaction and roll back. Browser suites each get their own made-up
  parents or private demo copy, so several can run at once. `stage1-api` and `stage11-perf` go last,
  alone. Logs are in `/tmp/test-db` and `/tmp/test-e2e`.
- With `LOCAL_ONLY=1` (the runner sets it) a suite refuses to talk to any other address.
- `npx supabase migration up --local` applies a new migration. New tables and functions need their
  own GRANTs, as on live.
- `tests/e2e/README.md` says what each suite covers. The nightly checker still runs some of them
  against live, one at a time, with its own made-up parents.
- GitHub runs lint, build, unit tests, the database suites and the main browser suites on every pull
  request.

### Secrets

The local copy makes its own throwaway settings. The live demo code and any live test password are
given by Yesh in a thread's first message; they are never printed or committed.

## Scheduled checker

A daily read-only checker runs against the live site with its own made-up test parents
(`e2e-checker-1` to `e2e-checker-3@example.com`), files GitHub issues labelled "checker", and
puts its reports in `docs/reports/`.

A scheduled task re-tests the live app on its own (see the session that set it up for the exact
schedule). It runs the database tests (rolled back), checks the Supabase advisors, the recent
`app_errors` and slow-open logs, opens the public pages and the start screen and looks for failed
requests and console errors, and reports. It never changes code, never touches real families or
the shared demo family, and never prints secrets. Each run uses some of your Claude plan.

## Careful points that stay

- **Bank details:** only the account name, BSB and last 3 digits are stored. Test values must be
  non-routable.
- **Identity check:** a stand-in that only ever verifies made-up test families.
- **Licensing:** no made-up licence number, licensee, partner, review or return anywhere.
- **Legal details** stay in separate, locked tables (server-only, audited).
- **Checked against the law by Claude, not by a lawyer** (Yesh, 27 December 2026). That is not legal
  sign-off. Real families' money still needs a licence or a licensed partner.
