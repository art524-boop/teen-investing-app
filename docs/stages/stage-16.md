# Stage 16: the final build

For the Claude thread that builds Stage 16 of Teen Invest. Asked for by Yesh on 27 December 2026.

**Goal.** An app that is ready to be shown to investors and, when Yesh says so, to be opened: clear in the first minute, best at one thing (learning), honest in every line, and tidy behind the scenes. Going live is a separate step, and only Yesh can say it.

## 1. Read first
`CLAUDE.md`, `docs/decisions.md`, `docs/handoff.md`. Then `docs/words.md` before writing a single word on a screen.

## 2. Limits
- A branch, a pull request and a preview. No merge, no change to the live database, no spending, no deleting, no contact with anyone, no real families, not the shared demo family.
- There is no company, business number, bank account or licence. No screen may suggest there is. Everything that needs one waits.
- Every migration only adds, and the version that is live must keep working on the new database.
- This repository is public. No secrets, no notes about open gaps, no investor material.
- The engagement rules in `docs/decisions.md` are permanent.

## 3. The work, in this order
**Changed by Yesh on 27 December 2026, before go live:** learning is open-ended, so no screen a teen sees counts courses or lessons, and parents have no lessons and no Learn tab. They see the stats instead. Where a line below says otherwise, this wins.

1. **Safety first.** A message that may be about someone's safety: helplines before it is sent, kept apart, answered by named people only.
2. **Loading faults.** Nothing shows $0.00, "0 of 100" or an empty list before the real answer has arrived.
3. **Ask for less.** Real families aren't asked for names, birth dates, an address or a bank account while money is only an example.
4. **Six courses.** 30 lessons, 12 scenarios and 6 case studies. Guess first, take it apart, use it, then a check. Each course opens by passing the one before.
5. **The first visit.** The three ways to invest first, then learning, then milestones. Two steps after sign-up. No tour opens by itself. ~~A Learn tab for parents.~~
6. **What makes it a family app.** "Why I chose this", "Explain it back", "Ask at dinner", tasks to do together, money questions.
7. **The law, in the wording.** Every finding of the compliance check, with its own words.
8. **Prove it.** Every suite on a freshly built database, the live version on the new database, and run-throughs from sign-up as a parent, as a teen and as a visitor with the demo code, on a small phone, a normal phone and a computer.

## 4. Done means
- A new parent can say what the app does after one screen, and what to do next after two.
- A teen can finish the first lesson without help and knows what comes next.
- Every number on a screen matches the server to the cent.
- No line promises a return, a licence, a company or an answer time that can't be kept.
- Browser, database, unit, size and accessibility checks all pass.
- The report is in `docs/reports/stage-16.md`, the steps for the day in `docs/golive/stage-16.md`.
