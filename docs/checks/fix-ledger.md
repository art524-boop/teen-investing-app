# Fix ledger

One line per fix from the [Non-negotiable fixer](non-negotiable-fixer.md), added in the fix's own
pull request. The [daily check](daily-check.md) re-checks every fix merged in the last 7 days on the
live site and reports anything that came back or broke as a "Regression".

| Date | Issue | Area | Pull request | Files | Tests |
|------|-------|------|--------------|-------|-------|
| 2026-12-23 | A monthly statement opened before the month is over called its values "the end of the month" | Money and records | #27 | src/pages/p/Money.tsx | tests/e2e/fix-month-statement.mjs |
