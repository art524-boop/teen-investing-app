-- Stage 14: the versioned legal documents (version 1 of each).
--
-- Shown at /legal/<kind> (and /privacy, /privacy/teen). The parent accepts the newest version of
-- each document marked needs_acceptance during account opening; acceptances are recorded with the
-- date. To change a document, add a new version (never edit a published one).
--
-- No licence numbers or licensee names are made up: the places for them are marked in brackets.
-- A lawyer reviews every document before real families use real money.
--
-- Body format: "## " heading, "- " bullet, blank line between paragraphs, **bold**.

insert into public.legal_documents (kind, version, title, summary, needs_acceptance, body) values
('fsg', 1, 'Financial Services Guide',
 'Who we are, what we do, how we are paid and how to complain.', true,
$doc$## About this guide
This Financial Services Guide (FSG) explains who provides the financial services in Teen Invest, what those services are, how we and others are paid, and what to do if you have a complaint. Please read it before you invest.

## Who provides the services
Teen Invest is a family investing app. A parent or legal guardian opens an account as trustee for their teen and invests in exchange-traded funds (ETFs) for them.

**Licence:** [Licensee name, Australian financial services licence (AFSL) number and contact details to be inserted once licensing is in place.]

## What we do
- Arrange for you to buy units in the ETFs listed in the app, through our broker, for your teen's account.
- Hold your cash and investments with a custodian, in the account name "[your name] ATF [your teen's name]".
- Take deposits by PayTo or bank transfer, and pay withdrawals to your nominated bank account.
- Give general information and education about investing. We never give personal advice.

## General advice only
Anything we tell you is general information. It does not take into account your or your teen's objectives, financial situation or needs. Before you invest in a fund, read its Product Disclosure Statement (PDS) and Target Market Determination (TMD), which are linked on each fund's page.

## Documents you will receive
- A PDS and TMD for each fund.
- A trade confirmation for each order that buys.
- A monthly statement and an annual tax summary for each teen's account.

## How we are paid
- **Brokerage fee:** charged on each order you place. It is shown before you confirm and on the trade confirmation. It is currently $0.
- **Fund fees:** each fund's manager charges a management fee inside the fund, shown on the fund page and in its PDS. We do not receive any part of it.
- We do not pay or receive commissions for recommending a fund.

## Complaints
Tell us first, using the Feedback button in the app or by email at [contact email to be added]. We will acknowledge your complaint within 1 business day and aim to resolve it within 30 days.

If you are not satisfied, you can contact the Australian Financial Complaints Authority (AFCA), a free and independent service: www.afca.org.au, 1800 931 678, info@afca.org.au, GPO Box 3, Melbourne VIC 3001. [AFCA membership number to be inserted.]

## Compensation arrangements
[Details of the licensee's professional indemnity insurance to be inserted.]

## Your privacy
Our privacy policy explains what personal information we collect and how we handle it.$doc$),

('advice_warning', 1, 'General advice warning',
 'Everything in the app is general information, not personal advice.', true,
$doc$## General information only
The information in Teen Invest, including fund descriptions, learning modules, charts and example notes, is general information only. It does not take into account your or your teen's objectives, financial situation or needs, and it is not a recommendation to buy any fund.

## Before you invest
- Consider whether the fund is right for you and your teen.
- Read the fund's Product Disclosure Statement (PDS) and Target Market Determination (TMD), linked on each fund page.
- Think about getting advice from a licensed financial adviser.

## Risk
Investing involves risk. The value of an investment can go down as well as up, and you could get back less than you put in. Past performance is not a reliable indicator of future performance.

## About the garden
Your teen's garden grows with money put in and time held. It never shrinks, so it does not show losses. The dollar values on the Invest and Money screens always show what the investments are worth.$doc$),

('terms', 1, 'Terms and conditions',
 'The agreement between you and Teen Invest for your teen''s account.', true,
$doc$## Who can open an account
You must be 18 or older, live in Australia, and be the parent or legal guardian of the teen. Your teen must be 13 to 17. You open the account as trustee for your teen: the account name is "[your name] ATF [your teen's name]".

## Checking your identity
We must verify your identity before money can move. You give us your legal name, date of birth, residential address, mobile number and tax residency. Until the check is complete, deposits wait as "pending" and withdrawals are not available.

## Your cash account
Each teen's account has a cash account. Money you add arrives there once it clears, and you can invest it or withdraw it.

## Adding money
- **PayTo:** you agree to us taking the amount from your nominated bank account. It usually clears within minutes.
- **Bank transfer:** you send money using the account details and reference shown in the app. It clears once it arrives.
- A deposit can be requested, pending, cleared or failed. A failed deposit moves no money.

## Withdrawals
Withdrawals are paid only to your nominated bank account. We store its name, BSB and the last 3 digits of the account number. If a withdrawal fails, the money returns to the cash account.

## Orders
- Orders buy during market hours: Monday to Friday, 10 am to 4 pm Sydney time. Outside those hours an order waits for the next open.
- You can cancel a waiting order until it buys. Milestone orders can't be cancelled.
- Each fund in an order must be at least the minimum shown in the app.
- Orders buy at the market price at the time they fill, which may differ from the price you saw.

## Fees
The brokerage fee is shown before you confirm an order and on its confirmation. It is currently $0. Fund managers charge fees inside their funds, shown in each PDS. We will tell you at least 30 days before any fee goes up.

## Credits and milestones
Credits are points your teen earns for tasks and learning. They are not money and can't be withdrawn. A credit stands for $1 of your own pledge: when your teen reaches a milestone and you approve it, that amount is invested from the cash account. You decide every amount.

## Your teen's access
Your teen logs in with a username and PIN and can see their investments in dollars. They can't buy, sell, add money, withdraw or see your legal, tax or bank details.

## When your teen turns 18
The account can move into your teen's own name. We will contact you before then.

## Closing your account
You can withdraw your cash and ask us to close the account at any time. "Delete our family's data" removes your family's records from the app.

## Changes to these terms
We will tell you before we change these terms. You will be asked to accept the new version before you next invest.$doc$),

('privacy', 1, 'Privacy policy',
 'What we collect, why, who can see it, and how to delete it.', true,
$doc$## Summary
We collect what we need to open and run your family's investment account, and to keep it secure. We never sell your information, show ads or use third-party trackers.

## About you (the parent)
- Your name, email address, password (stored scrambled by our sign-in provider, never seen by us) and the authenticator app link used for two-step sign-in.
- **For account opening:** your legal name, date of birth, residential address, mobile number and tax residency.
- **Identity check:** the result (pending, verified, needs more information or failed) and when it happened.
- **Bank account for PayTo and withdrawals:** the account name, BSB and the last 3 digits of the account number only. The full number never leaves your phone.
- **Parent PIN:** a scrambled copy (hash) for each phone where you set one.
- The documents you accepted, which version, and when.

## About your teen
- In the app your teen has a nickname, age band (13 to 17), avatar, username and PIN (turned into a scrambled password on our server).
- **For the account (entered by you, never shown to your teen):** your teen's legal name, date of birth and your relationship to them.
- **Tax file number:** we do not store tax file numbers. We only record whether you chose to provide one.
- We don't collect your teen's email address, phone number, photos or location.

## What your family does in the app
Tasks and approvals, notes, shout-outs and task ideas, credits, quiz answers and scores, deposits, withdrawals, orders, holdings, milestones and plans, garden choices, and a log of every approval and money action (who, what, when and how much).

## Notifications
If you or your teen turn on notifications, we keep the phone's push address. Notifications are delivered through Apple, Google or Mozilla's push services, which see the message we send. We also keep a weekly summary for parents.

## Records that keep the app safe
App errors (with emails, ids and long numbers blanked out), and records of wrong invite codes, PINs or demo codes from a device or network, used to block guessing for 15 minutes and deleted after 24 hours.

## Where it's stored
In Sydney, Australia (Supabase). The app is delivered through Netlify's global network, so some requests are handled outside Australia. Our providers keep sign-in and request records, including IP addresses, for security.

## Who can see it
- **You** see everything for your family.
- **Your teen** sees their own tasks, credits, learning, garden and investments in dollars. They can't see legal, tax or bank details.
- **Other families** can't see anything about yours.
- **Teen Invest staff** can access the database to run the app and check identities. We look at family data only when needed for support, safety or the law.
- **Service providers** (Supabase, Netlify, and later our payments, identity-check and broker partners) process data only to run the service.

## Deleting your data
In Account, "Delete our family's data" removes your account, your teens' accounts and every record for your family, including legal, identity and bank details, and signs out every phone. We keep only an anonymous note that a family was deleted.

[Once real money moves, the law may require identity and transaction records to be kept for 7 years after an account closes. The lawyer's review will confirm how this section changes.]

## Questions
Email [contact email to be added], or use the Feedback button on any screen.$doc$),

('teen_guide', 1, 'Teen privacy guide',
 'A short guide for teens about what the app keeps.', false,
$doc$## What the app knows about you
- Your nickname, age band, avatar, username and PIN. Your PIN is scrambled, so nobody can read it.
- What you do in the app: tasks, notes, credits, quizzes and your garden.
- Your parent also gave us some details to open your investment account, like your legal name and date of birth. You won't see these in the app, and nobody else can either.

## What you see
You can see every dollar in your account: what your funds are worth, what was put in, and every order. Only your parent can buy, add money or change plans.

## What we never collect from you
Your email address, phone number, photos or location.

## Notifications
If you turn them on, messages go through your phone's notification service (Apple, Google or Mozilla).

## Who can see your stuff
You and your parent. Other families can't. We only look if we need to fix something or keep someone safe.

## Deleting
Your parent can delete your family's data at any time, and everything goes.

## At 18
Your account can move into your own name. Ask your parent, or look in Me.$doc$)
on conflict (kind, version) do nothing;
