# Stage 14: build the real version

Read `CLAUDE.md` and `docs/decisions.md` first. Build Stage 14 on a new branch with a deploy preview. Put your plan in the PR description and wait for Yesh's "go".

**Goal:** the app looks and works exactly like the real, licensed product. The only difference is that no real money moves yet: payments, identity checks and orders run through stub providers behind clean interfaces, so real providers can be plugged in later without changing screens.

**A. Remove the practice framing.** Remove every "practice money", "not real money", "made-up price" and similar label, banner and sentence everywhere, including tests. Show amounts in dollars. Keep "General information, not advice" where funds are shown. List every wording change.

**B. Real account opening (parent as trustee for the teen).**
1. Parent: legal name, date of birth, residential address, mobile, tax residency.
2. Identity check stub with states verified, needs more info, failed, pending. Only test families are "verified"; real families stay "pending".
3. Teen's account: legal first and last name, date of birth, relationship. Account name "Alex Smith ATF Jamie Smith".
4. Tax file number screen with "provided / not provided"; store only that choice.
5. Financial Services Guide, terms, privacy policy, general advice warning: versioned pages, acceptance recorded. No made-up licence numbers or licensee names.
6. Existing families see "Finish setting up your account" until done; nothing breaks meanwhile.

**C. Money flows (stubbed).**
1. Add money by bank transfer or PayTo: requested, pending, cleared, failed. Placeholder account details no bank can accept.
2. Withdraw to a nominated account: store only name, BSB, last 3 digits.
3. Orders through a stub broker interface; same rules as now.
4. Fee line from a settings table (currently $0).
5. Trade confirmations, monthly statements and an annual tax summary, viewable and downloadable as PDF.
6. PDS and TMD links per fund (placeholder documents).
7. Keep the fund list and price job until a data provider is chosen; remove "made-up" wording; prices behind priceSource.

**D. Teen side.** Username and PIN only. The teen never sees legal, tax or bank details. A placeholder "Move this account into your name" flow for 18.

**E. Privacy and data.** Rewrite the privacy policy and teen guide for the real product, including push notifications. Remove "we never collect" claims. Legal and identity details in separate tables readable only by that parent and the server, with RLS tests. Delete-family removes them too.

**F. Access.** Sign-up by invite code only. No "beta" or "pre-launch" wording.

**Rules:** preview only; no real payment, identity or broker providers; no spending; additive database changes only; never print secrets or personal data; made-up test parents only; list anything needing Yesh's click at the top.

**Report:** preview link, plan, wording changes, test results suite by suite, screenshots (account opening, add money and withdraw states, trade confirmation, monthly statement, tax summary, invite-code screen), anything skipped.
