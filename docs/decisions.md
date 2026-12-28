# Teen Invest: decisions (Yesh)

From the handover of 19 Dec 2026. These decisions win over `CLAUDE.md` and older docs wherever they differ (for example, the "practice money" wording in `CLAUDE.md` is replaced by Stage 14).

## What the product is
- Teen Invest is the real product, built exactly as it will run once licensed. No "practice", "demo-only" or "pre-launch" wording anywhere. One exception until a licence is in place (Yesh, 25 Dec 2026): public pages, sign-up and every money screen carry the line "Example prices. No real money moves yet.", and no screen says that real money has moved. One switch turns it off: `licensed` in `app.config.json`.
- The first screen asks "I'm a parent" or "I'm a teen". Choosing opens the parent tour or the teen game straight away, before any sign-up or log-in (Yesh, 26 Dec 2026). Joining and logging in stay one tap away on that screen.
- Money shows in dollars. "Credits" means only what teens earn from tasks.
- Until a licence (own AFSL or as an authorised representative), payments, identity checks and orders run through stub providers behind interfaces.
- Sign-up is invite-only. The demo code stays private.
- No tax file numbers are stored until a licensed partner handles them. Bank accounts: store only account name, BSB and last 3 digits.
- No lawyer is hired for now (Yesh, 27 Dec 2026): Claude checks the wording and the rules against official sources. That is not legal sign-off, and real families' money still needs a licence or a licensed partner.
- There is no company, business number or business bank account yet. Everything that needs one is on hold, and no screen may suggest one exists (Yesh, 27 Dec 2026).
- Real families aren't asked for legal names, birth dates, an address or a bank account while money is only an example (`ask_details` is off).
- Each teen's account is a real trust (Yesh, 25 Dec 2026): money added is a gift to the teen, withdrawals are only for the teen and say what they are for, and from 18 the teen takes the account over without a parent's yes. A lawyer approves the final words before real money.
- Facts only: what things are, how they work, what they cost and what could go wrong. Never what to hold, buy or sell, and no adviser of any kind, human or machine.
- A message that may be about someone's safety is kept apart, shows the helplines before it is sent, and is never deleted by accident.
- Solo founder: Yesh.

## How investing works in the app
- The parent invests: Invest now, steady plan, milestones. The teen earns credits through tasks and learning, and sees every dollar.
- The parent chooses the funds. Teens don't pick funds (switching works against compounding).
- Every task earns credits. No unpaid "family jobs". The parent picks what a first pass of a lesson earns: 3, 5 or 10 credits.
- The app is one sentence: "Parents invest. Teens learn how it works." Learning is what it is best at; the three ways to invest give it something real; credits join the two (27 Dec 2026).
- **Learning is open-ended (Yesh, 27 Dec 2026).** No screen a teen sees says how many courses or lessons there are, how many are done or what is left, and there is no finishing line. Learn shows one good thing to do next, then the open topics by name. A counted set feels like a limit, and a count feels like a chore.
- **No lessons for parents (Yesh, 27 Dec 2026).** Parents have enough to do. They get the stats at a glance: the money, and how their teen is going. Nothing asks them to study, and the short guides wait under Help.
- A new topic opens by passing the one before, never by a milestone or by money. Nothing that was already open closes (27 Dec 2026).
- A parent may write why they chose a fund ("Why I chose this"). The app never suggests a reason.
- No milestone match (parents can already invest any time).
- A milestone decides **when** money already in the teen's account is invested. It isn't extra money and must never sound like it (Yesh, 25 Dec 2026). Say "the milestone amount you choose" to a parent and "the milestone amount your parent chooses" to a teen, never "pledge".
- The three ways to invest stay where they are; they're explained in place and in the tours. No promotional cards, no "buy for birthdays" wording.

## Engagement rules (permanent)
- No streaks, leaderboards, prize draws, or rewards tied to prices or the number of orders.
- Celebrate effort, learning, milestones and holding over time. Never celebrate selling or trading often.
- No copy that pushes parents to buy more.
- Plants grow with deposits and time, never price, and never shrink. Weather changes monthly, not daily.
- Animals are earned, never bought.

## First minutes
- No tour opens by itself. It is offered once, and can be asked for in Help. The three ways to invest come first, before milestones.
- One filled button per screen. One name for one thing: see `docs/words.md`.

## Security and access
- Parent: email, password and authenticator code on first log-in per phone; then a 6-digit parent PIN on that phone. PIN needed after 5 minutes idle and before approvals, money moves, trusted tasks, task credit changes and settings. Enforced on the server; fails closed for parents who have a PIN.
- Teen: username and 6-digit PIN; no email or phone for teens.
- Owner screen must require the authenticator code (server-enforced).
- Secrets (TEEN_PIN_SECRET, PARENT_PIN_SECRET) are set only by Yesh in Supabase. Never generated, printed or logged by Claude.
- Password minimum 10 characters (Yesh to set in Supabase).

## Autopilot
Autopilot: on. The Non-negotiable fixer may merge code-only fixes that pass every gate, including the change auditor's Pass. The change auditor may revert only code-only autopilot merges. Stage work, database changes, settings, secrets, legal documents and spending still need Yesh. When real money starts, money and security fixes go back to needing Yesh's approval.

## Left as is (cost money)
- Netlify "Powered by Netlify" badge stays (removal needs a paid plan).
- No bigger Supabase compute size.

