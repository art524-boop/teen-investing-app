# Stage 15, part C: accounts, support and the owner console

Status: built and tested on a local copy with made-up data. Not live. Pull request 34 into `stage-15`.
Security items are named by ID only until their fix is live.

## Needs Yesh
- **An email sender and an address** (a domain costs money). Until there is one, emails wait and replacing a lost
  authenticator can't be approved: the parent has to be warned first.
- **An address for help and complaints**, and a yes to the times shown: 2 working days for help, 1 working day to confirm a
  complaint, 30 days to answer.
- **A lawyer** for: those times, the data map, the breach plan, the privacy assessment, how long records are kept, and who
  decides about a teen's information at each age. All are drafts.
- **The licensee** for the real legal documents. The publishing screen is ready, so final text needs no code.
- **An accountant** for what moving an account at 18 means for tax. The app says to ask a tax agent.

## What changed
| Area | IDs |
|---|---|
| Security screen, getting back in, signed-in phones | A1, A2, A4, S8, S9 |
| Email changes and email alerts, with one-tap stop for news | A3, C6 |
| Identity: every answer a checker can give, with what to do next | A5, A8, A9 |
| Turning 18: the young adult takes over, nothing is sold | A6 |
| A page to print in case something happens to the parent | A10 |
| Help, complaints and requests, each with a reference and an answer | C1, C2, X3 |
| Documents: drafts, comparison, versions, what changed first; waiting ones hold new investing, never withdrawals | L6, C4 |
| Teens: what your parent can see, and asking us directly | L4 |
| Owner: Today, Messages, Find a family (with a reason, recorded), Documents, figures, message to everyone | O2, O4, O5 |
| Runbooks, data map, breach plan, privacy assessment | O6, L5 |
| Prices per unit to 4 decimals on confirmations and statements | nightly check |

## The three stories asked for
1. **A parent loses phone, password and authenticator.** They reset the password by email, ask for a new authenticator, the
   owner checks and approves, they wait, and they are back in. No developer.
2. **A complaint.** Sent, confirmed, answered, closed with how it ended. The parent reads it in the app.
3. **A made-up teen turns 18.** Own login, own checks, the parent agrees, the account moves. Same value to the cent, same
   history, same garden. The parent no longer sees inside.

`tests/e2e/stage15c-accounts.mjs` walks all three in the browser every time (42 checks).

## How it was checked
- 19 database suites on a new copy; 98 checks are new in `rls_stage15c.sql`.
- A reviewer who hadn't seen the work: 12 findings (2 high, 7 medium, 3 low). All fixed, each with a test.
- Faults the walk itself found and fixed: a password change logged out the phone in your hand; the unsubscribe link
  only worked when logged in; the young adult was asked to "add a teen".

## Undo
Migrations 070 and 071 only add things, and version 0.10.0 keeps working on them.
