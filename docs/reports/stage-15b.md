# Stage 15, part B: money that adds up

Status: built and tested on a local copy with made-up data. Not live. Pull request into `stage-15`.
Security items are named by ID only until their fix is live.

## Needs Yesh
- **An accountant** to check the tax summary's method (first bought is first sold, cost includes the buy fee) and its words.
- **A lawyer** to confirm how many years money records are kept after a family leaves (set to 7) and the closing words.
- **A choice:** should the example funds pay example distributions on the live app? It is off until you say so.
- Families who joined before this version will be asked for a bank account before their steady plan can collect again,
  and need opening-balance records. That touches real families' data, so it waits for you.
- A real bank, broker and price source are still stand-ins behind the same doors as before.

## What changed
| Area | IDs |
|---|---|
| Orders: every state from placed to settled, market holidays and early closes, limits, fees with notice before a change | M2, F2, M13, M14 |
| Selling, for a parent only and behind the PIN, with the cost and tax effect shown first in neutral words; the garden afterwards | M1, G5 |
| Cost of each parcel, gains and losses, distributions | M3 |
| Deposits, withdrawals and PayTo agreements, including payments that fail | M5, M6, S6, S7 |
| Records that agree to the cent and don't disappear: fixed statements with versions, one file with everything, a daily check, older money explained (new demo copies) | M7, M9, M15, M16, M17 |
| Closing an account in steps, with a seven-day pause, for one teen or the family | M4 |
| Fund documents on every way to invest; missing, late or odd prices held | F3, F5 |
| Alerts kept in the app as well as sent, quiet hours | C3 |
| The doors for a real bank, broker and price source, with signed and repeat-safe answers | M18 |

The owner has a money page: things to look at, freezes, held prices, fees and the daily check.

## How it was checked
- 18 database suites on a brand-new copy. One made-up family adds money, invests three ways, gets a distribution, sells,
  withdraws and closes. After every step cash, holdings, chart, statement and tax parcels must agree to the cent.
- Every failure has a test: refused, part filled, expired, bounced, repeated and out-of-order provider answers.
- The browser suites at phone and desktop size, with the same value and cash on every screen.
- A reviewer who hadn't seen the work: 13 findings (2 high, 5 medium, 6 low). No way into another family's money and no
  double payment. All 13 fixed and tested.
- One improvement round on 58 screens. Fixed: buttons as wide as the window on desktop, garden chips over the side
  panel, the statement's cash now split into free and saved for the steady plan.

## Try the story
`npm run build && node scripts/story.mjs <folder>` on the local copy makes a new family and films it, parent and teen.

## Undo
The migrations (065 to 069) only add things, and version 0.10.0 keeps working on them. To go back, publish the last
Netlify deploy. Nothing needs to be removed from the database.
