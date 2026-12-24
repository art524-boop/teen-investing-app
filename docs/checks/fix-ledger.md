# Fix ledger

One line per fix from the [Non-negotiable fixer](non-negotiable-fixer.md), added in the fix's own
pull request. The [daily check](daily-check.md) re-checks every fix merged in the last 7 days on the
live site and reports anything that came back or broke as a "Regression".

| Date | Issue | Area | Pull request | Files | Tests |
|------|-------|------|--------------|-------|-------|
| 2026-12-23 | A monthly statement opened before the month is over called its values "the end of the month" | Money and records | #27 | src/pages/p/Money.tsx | tests/e2e/fix-month-statement.mjs |
| 2026-12-23 | An approved milestone said "invested" while its order was still waiting for the market | Money and records | #28 | src/lib/invest.ts, src/pages/p/Invest.tsx, src/pages/t/Me.tsx, src/components/Celebrations.tsx | tests/e2e/fix-milestone-waiting.mjs |
| 2026-12-24 | The parent's Milestones list showed the day before for an approval made before about 11 am in Sydney (UTC date) | Money and records | #29 | src/pages/p/Invest.tsx | tests/e2e/fix-milestone-date.mjs |
| 2026-12-24 | A monthly statement's value could differ by a cent from the total of the investments it lists (database change, applied 2026-12-25 with Yesh's go-ahead) | Money and records | #30 | supabase/migrations/20261224154023_061_statement_value_matches_holdings.sql | tests/e2e/fix-statement-total.mjs |
