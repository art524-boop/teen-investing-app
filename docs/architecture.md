# Architecture

How Teen Invest is put together, for anyone who works on it next. Rules are in `CLAUDE.md`, decisions
in `docs/decisions.md`, day-to-day working in `docs/handoff.md`.

## The parts

| Part | What it is | Where |
|---|---|---|
| App | React, TypeScript and Vite, installable from a link. Built with Preact. Plain CSS | `src/` |
| Server | Supabase in Sydney: sign-in, Postgres with row-level security, live updates, server functions | `supabase/` |
| Hosting | Netlify, published from `main`. Each pull request gets a preview | `netlify.toml` |
| Local copy | The whole back end on one machine, with made-up data | `scripts/local-stack/up.sh` |

**One database serves the live site and every preview.** So every migration only adds, and the
version that is live must keep working after it.

## Who can do what

- **Parent:** a Supabase user with `role = parent` and a `family_id` in the server-controlled part of
  the token. Email, password and authenticator on a new phone, then a 6-digit PIN on that phone.
- **Teen:** a Supabase user made by a server function, with a made-up address nobody can write to.
  Username and PIN go to `teen-login`; the real password is derived from the PIN and a server secret.
- **Owner:** a parent listed in the owners table, with the authenticator checked on every request.

Reading goes straight to Postgres and row-level security decides what comes back. **Changing money,
credits or settings goes through a database function** that checks the family, the parent PIN and the
request's own key, does everything or nothing, and writes the audit log. Calls that need the PIN are
listed in `private.pin_guarded_calls`; a new money function must be added there.

## How data reaches the screen

| Call | What | When |
|---|---|---|
| `reference_data` | Topics, lessons, funds, settings | Once per app start |
| `family_snapshot` | The family's tasks, credits and progress | At the start; then live changes are applied one by one |
| `market_snapshot` | Market hours, prices, changes and small charts, prepared ahead | At the start, on a new day, when the market opens or closes |
| `family_investments` | Wallets, plans, orders, milestones, holdings | At the start and after each change |

`invest_snapshot` (both of the last two together) stays for older versions of the app.

## Jobs

| Job | When | What |
|---|---|---|
| `minute-tick` | Every minute | Orders, steady plans, payments, then push messages. Each step saves on its own |
| `ensure-prices` | Daily | One example price per fund and trading day |
| Housekeeping | Hourly or daily | Weekly tasks, old join records, old error rows, demo copies |

One family's failure never stops another's. A failure is saved in `private.job_failures` with the item
it was about, tried again later, and counted in `private.job_problems()`. When each job last finished
is in `private.job_health`.

## Data map

| Data | Tables | Kept |
|---|---|---|
| Family and logins | `families`, `parents`, `teens`, `invites`, `parent_pins`, `private.teen_devices` | Until the family is deleted |
| Learning and tasks | `tasks`, `task_submissions`, `task_ideas`, `shoutouts`, `credit_ledger`, `module_*` | Until the family is deleted |
| Lessons | `modules` (grouped by `course`, which a screen shows only as a topic's name), `questions`, `question_answers` (never sent to a phone), `private.quiz_runs`, `private.quiz_seen`, `talks`, `fund_notes` | Until the family is deleted |
| Safety messages | `private.safety_cases`, `private.safety_notes` | Kept, also after the family's data is deleted, and looked at once a year. With the mark taken off: like any other message, and the record goes with it |
| Money | `wallets`, `plans`, `orders`, `order_lines`, `milestones`, `deposits`, `withdrawals` | Until the family is deleted |
| Account opening | `parent_legal`, `teen_legal`, `identity_checks`, `nominated_accounts`, `document_acceptances` | Server-only tables; never a tax file number or a full bank account number |
| Record of actions | `audit_log` | See below |
| App errors | `app_errors` | 90 days, with names, amounts, addresses and ids taken out |
| Sign-in limits | Hashes of a phone id or network address | A day |

Teen data is a nickname, age band, avatar, username and PIN. No email, phone, photo or location.

### The audit log, and when it is removed

Nobody can change or delete a row, not even the owner: a database trigger refuses it. Rows go only
when the whole family goes:

1. the parent uses **Delete our family's data**;
2. a private demo copy expires, or the demo family is reset;
3. made-up test families are cleared, by hand, with the expected number typed in.

What the law makes a licensed business keep after a family leaves is decided with the lawyer before
real money.

## Provider contracts

Payments, identity checks and orders go through stubs until there is a licence. A real provider
replaces the stub's body; the app and the tables stay as they are.

| Contract | Stand-in today | A real one must |
|---|---|---|
| Orders (`broker`) | `private.broker_submit` | Accept an order once per key, report filled, part-filled, rejected or expired, give units, price and a reference |
| Money (`payments`) | PayTo agreements, deposits and withdrawals in `private` | Say pending, cleared or failed with a reason; accept the same key twice without paying twice |
| Identity (`identity`) | `identity_checks` steps | Say passed, needs a person, or failed; never return the document itself |
| Prices (`prices`) | `private.write_prices` | Give one closing price per fund and trading day |
| Email (`email`) | none: `private.email_outbox` keeps each message | Send once per id, report the address refused |
| Fund documents (`documents`) | example PDS and TMD pages | Give the current file and version for each fund |

**Going out.** Every request is written to `private.provider_calls` first, with a key that makes a repeat
harmless. An adapter reads its waiting rows and sends that key with the request.

**Coming back.** The provider (or a thin adapter in front of it) posts to the Edge Function
`provider-webhook?kind=<kind>&forceFunctionRegion=ap-southeast-2` with the header `x-webhook-signature: t=<seconds>,v1=<hex>`, where the hex
is HMAC-SHA256 of `<seconds>.<body>` made with that provider's secret. Older than five minutes: refused.
The body is always the same shape, and an `id` seen before is answered but not applied again:

```json
{ "id": "evt_123", "type": "payment.cleared", "subject": "<our id>", "data": { "reason": null } }
```

| Kind | Types | `subject` | `data` |
|---|---|---|---|
| `payments` | `agreement.approved`, `agreement.declined`, `agreement.cancelled` | the agreement | `ref` |
| `payments` | `payment.pending`, `payment.cleared`, `payment.failed` | the deposit | `reason` in plain words |
| `payments` | `payout.paid`, `payout.failed` | the withdrawal | `reason` |
| `broker` | `order.accepted`, `order.part_filled`, `order.filled`, `order.rejected`, `order.expired` | the order | `ref`, `reason`, `lines: [{ etf_code, units, price, amount }]` |
| `prices` | `price` | none | `code`, `date`, `price` |

A provider may only send its own types. Answers: 200 applied (or seen before), 401 signature, 400 shape,
409 this kind isn't switched on, 500 try again.

**Switching one on** is a row in `private.providers`. The database refuses `live` without `keys_ready` and a
name other than `stub`. The tests in `supabase/tests/rls_stage15b.sql` and `tests/unit/webhook.test.mjs` hold every adapter to
these rules.

## Settings

| Where | Name | What it does |
|---|---|---|
| Netlify and `.env` | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Which back end the app talks to. Both are public by design |
| Supabase function secrets | `TEEN_PIN_SECRET`, `PARENT_PIN_SECRET` | Set only by Yesh |
| Supabase function secrets | `PROVIDER_<KIND>_WEBHOOK_SECRET` (and `_OLD` while one is being changed) | One per provider, 32 characters or more. None set: every provider message is refused |
| Supabase function settings | `APP_SITE`, `APP_ORIGINS` | The live address and any other address allowed to call the functions |
| `public.app_settings` | `ask_details` (0: real families aren't asked for names, birth dates, an address or a bank account), `keep_records_years`, `keep_staff_log_years` | What is asked for and how long it is kept |
| `public.app_settings` | `min_per_etf`, `demo_enabled`, `signup_requires_code`, `deposits_only`, `error_days`, sign-in limits | Numbers the app or server reads |
| `private.app_config` | `functions_url` | Where the database sends its push request. Empty: it does nothing |
| `app.config.json` | App name | One place for the name |

## Screen names

The names on screen today, for anyone comparing with the first design.

| Original name | Now |
|---|---|
| Portfolio | Home |
| Approvals | Tasks, Approve |
| Approval log | Activity |
| Practice wallet | Cash account |
| My investments | Money |
| Journey | Me (milestones, badges, credits history) |
| Level 2 | Milestone 2 |
| Module, course | Lesson, topic |
| Quiz | The check |
| Buy ETFs, extras | Invest now |
| Family settings | Account menu, Family settings |
