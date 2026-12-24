# Stage 15, part A: safe foundations and a new look

Status: built and tested on a local copy with made-up data. Not live. Pull request 32 into `stage-15`.
Security items are named by ID only until their fix is live.

## Needs Yesh
Nothing for this part tonight. At go-live, `supabase/golive/stage15a_golive.sql` runs once, straight
after the migrations and the app (its undo sits beside it).

After go-live, the nightly checks that open the app from a local address must use the local copy, or that
address must be added to the function setting `APP_ORIGINS`.

## What changed
| Area | IDs |
|---|---|
| Documents match the app | Q10, X4 |
| The whole back end runs on a computer with made-up data; every pull request runs the database suites and the main browser suites | Q1, Q2 |
| Speed and jobs: lighter requests, one job a minute that records its own health, retries and late warnings | Q3, O8, M10, M11, M12 |
| Protection | S1, S2, S3, S4 (repository side), S5, S11 |
| Error records are grouped, limited and removed after 90 days | O3 |
| Test data tool: counts first, can't select a real family. Nothing was deleted | O7 |
| Backup and restore, rehearsed: every row, permission and rule came back the same | O1 |
| Documentation-only changes don't use a Netlify build | Deploys |
| Teen fixes: task wording, due times, the level panel, the weather set once a month | T4, T5, T6, G1, G2 |
| Money wording and fund facts | F1, M8, X1, X2 |
| Design system: colours, type, every part with every state at `/gallery` in previews | Section 7, steps 1 and 2 |

## How it was checked
- Lint, types, build and 28 unit tests.
- 18 database suites on a brand-new copy, with row-level security tests for each new table.
- The browser suites, at phone and desktop size.
- A review by a helper who hadn't seen the work: 7 findings (1 high, 4 medium, 2 low), none in a money
  calculation. All 7 were fixed and have tests.

## Undo
The migrations (062 to 064) only add things, and version 0.10.0 keeps working on them. To go back, publish the last
Netlify deploy and run `supabase/golive/stage15a_golive_undo.sql`. The undo leaves the server functions' address set:
the push job reads it on both versions, so clearing it would stop every push.
