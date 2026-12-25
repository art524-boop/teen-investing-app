# Load test

25 December 2026, on the local copy (4 processor cores, database and tests on the same machine). Repeat with
`bash scripts/load-test.sh 100 1000 5000`; everything it makes is rolled back.

## The busy jobs
| Families | Job | Done | Time | Each |
|---|---|---|---|---|
| 100 | Steady plans, 9 am | 100 | 0.5 s | 5.2 ms |
| 100 | Waiting orders, market open | 100 | 0.4 s | 4.0 ms |
| 100 | Weekly summaries, Sunday 6 pm | 149 | under 0.1 s | 0.3 ms |
| 1,000 | Steady plans | 1,000 | 6.0 s | 6.0 ms |
| 1,000 | Waiting orders | 1,000 | 3.7 s | 3.7 ms |
| 1,000 | Weekly summaries | 1,049 | 0.2 s | 0.2 ms |
| 5,000 | Steady plans | 5,000 | 25.9 s | 5.2 ms |
| 5,000 | Waiting orders | 5,000 | 18.4 s | 3.7 ms |
| 5,000 | Weekly summaries | 5,049 | 1.8 s | 0.4 ms |

The time per family doesn't rise with the number of families, and no job failed. The minute job does at most 2,000 of each kind
a minute, so 5,000 families due at the same moment take about three minutes. That is by design: one slow family never blocks
the rest.

## Opening the app
Measured separately with `pgbench` on one family with a long history: both big reads of the parent's home screen together.

| At the same time | Average | Opens a second |
|---|---|---|
| 1 | 39 ms | 26 |
| 8 | 85 ms | 95 |
| 32 | 340 ms | 94 |

It levels off at about 95 opens a second here. If a tenth of 5,000 families opened the app in the same minute, that is about 8 a second.

## What this can't prove
- **The live database is much smaller.** On the free plan it shares a processor and has 0.5 GB of memory. Expect several times
  slower, and test again on a copy of the plan chosen for launch before inviting many families.
- Nothing here went over the internet, through Netlify, or through the sign-in service and its limits.
- Live updates between phones (Realtime) and alerts weren't loaded. The free plan limits how many phones can listen at once.
- The broker, bank and price stubs answer at once. Real ones won't.
