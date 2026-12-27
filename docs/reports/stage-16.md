# Stage 16: the final build

Report, 27 December 2026. Version 0.12.0. **Finished on a branch. Nothing is live.** The live site and its database were not changed.

## 1. Needs Yesh
1. **Say "go live"** when you want it published. The steps, the checks and the way back are in [golive/stage-16.md](../golive/stage-16.md). They take about an hour and start with a fresh backup copy on your Mac.
2. Nothing else. No decision is waiting. The ones Claude made are in part 4, and each can be changed.

**The preview can't show the new screens yet.** Every preview talks to the live database, and the new tables aren't there until go live. The pictures and tests come from a full local copy.

## 2. What's new
**Changed on 27 December, after the first go-live check (Yesh)**
- **Learning is open-ended.** No screen a teen sees counts courses or lessons, says how many are done or what is left, or has a finishing line. Learn shows one good thing to do next, then the open topics by name, and offers a lesson worth another look when everything is passed. The word "course" is gone from every screen.
- **Parents have no lessons.** The Learn tab and every request to study are gone. Parents get the stats instead: the money first, then "How Mia is going" on Home. "See more" opens one page with what the teen has earned, week by week, what they wrote, what they can do now, and each lesson with its score.
- Setting up is two steps, not three. The guides and money questions wait under Help.
- How lessons open, how they're marked and what they earn did not change.

**The first minutes**
- The start page says what the app is in one line: "Parents invest. Teens learn how it works." The parent tour begins with all three ways to invest, then a question to try, then credits, then who is in control.
- After sign-up there are two steps: add your teen, choose how you'll invest. "Look around first" skips them. No tour opens by itself.
- One name for each thing everywhere: Invest now, Choose a fund, Milestone 2, Credits, Cash account, Lesson.
- Home answers four questions in order: is anything waiting for me, what is it worth, how is my teen going, how is it invested.

**The lessons**
- 30 lessons, 12 scenarios and 6 case studies replace the old quizzes, from a first budget to working out what a business is worth. Each lesson asks for a guess, takes the idea apart with something to move, uses it on a real choice, and ends with a check.
- 486 questions. A lesson draws 10 of its 15, so taking it again asks new ones. Every sum was worked out by a script. The right answer is no longer the longest one.
- "Still got it?" asks three old questions. "Explain it back" sends one sentence to the parent. Money questions has short answers to what teens ask, with the lesson behind each.
- Old lessons still count, and nothing that was open closes.

**More for parents**
- "How Mia is going": the week at a glance on Home, and everything on one page behind it. Short guides ("When the value falls: what to say") are under Help.
- "Why I chose this": a line beside a fund that the teen can read.
- Ten tasks to do together, such as reading a power bill or comparing two quotes.

**Safety, privacy and honest wording**
- Helplines show before a worrying message is sent, on every box where a teen writes to us. Those messages are kept apart, for named people only. What a teen writes after a lesson or as a money question is not passed to the parent when it may be about safety, because the parent may be who it's about. The app offers our Help instead, and the server refuses to send it.
- Real families are no longer asked for legal names, birth dates, an address or a bank account while money is only an example.
- Every finding of the compliance check is built: weather lines, falls, risks on every fund, example documents, answer times that can be kept, open-source notices, quiet nights for teens.
- A safety message is kept as long as the police or child protection may need it, and the Delete screen, Help and the privacy policy say so. If it wasn't about safety it is deleted like any other.
- What someone types into Money questions stays out of the phone's history.
- An old date in another year shows its year.
- If a refresh fails after a screen has loaded, the investing screens keep what they show. Before, Invest was replaced by "Couldn't load this screen" and an open Add money sheet closed.
- The short privacy policy, terms and teen guide that Yesh approved are ready to publish on the day.

**Loading and layout**
- Screens no longer show $0.00, "0 of 100" or an empty list before the real answer arrives.
- The menu comes first for keyboards and screen readers. Small phones (320 px) were read screen by screen.

## 3. Proof
Everything ran on a local copy, on a database built from nothing by the migrations.

| Group | Result |
|---|---|
| Browser, 40 suites | 1,979 checks pass, none fail. One test still asked for the old wording and was corrected. After the last small change (the start date on "How Mia is going") the suites that open that page ran again and passed. GitHub runs its three groups on every push |
| Database, 22 suites | 1,109 checks pass, none fail |
| Unit | 51 pass |
| Lint, types, notices | Pass |
| Size | First open 105 KB zipped (limit 120), everything 426 KB (limit 440) |
| Accessibility | No violation on the screens the suites check with axe, at 320 and 390 px |
| The live version on the new database | 15 suites, 913 checks, no fails. After the 27 December change, seven of its suites (learning, demo, Home, tours) ran again on the database as it is now: 501 checks, no fails |
| Every lesson step | All 48 played from start to end as a teen at 320 px, again after the 27 December change, with no error, no sideways scroll and no course number |

Run-throughs: a new parent and a new teen from sign-up to the first passed lesson, and a visitor with the demo code through 23 screens on a small phone, a normal phone and a computer. They found, and this stage fixed: Help showed a teen the questions written for parents, the demo's alerts were empty, "1 minutes", four lines cut off on small phones, and a button that lost its edges.

## 4. Decisions Claude made
Yesh asked for no decisions to be left waiting. Each of these is easy to change.

| Decision | Why |
|---|---|
| A new topic opens by passing the one before, not at a milestone | Learning shouldn't depend on money |
| Tours are offered once and never open by themselves | People want to look first |
| Parents have three tabs: Home, Tasks, Invest. Activity is under the bell | They want the stats, not more to do |
| Credits stay the same for each lesson. Scenarios earn none | A story has no right answer |
| Real families aren't asked for account details | Nothing uses them while money is an example |
| No records are kept from example money when a family is deleted | There is no reason to |
| Our log of who opened a family ends after 7 years. Alerts for teens are quiet from 9 pm to 7 am | Kinder, and less kept |
| We promise an answer within 5 working days, and 30 days for complaints and privacy | One person can keep that |
| A withdrawal always says what it's for | The money belongs to the teen |
| Two separate consent boxes when a teen is added | One is about who you are, one is about information |
| The first intro cards and the cash chip on Home are gone | Two fewer things to work out |
| Eight lines of the approved legal pages changed or added to match this version | Listed in the go-live steps |
| A safety message marked by mistake is deleted like any other. One that is kept comes up for the owner once a year | Nothing should be kept forever by accident |

## 5. Left for later
- A person outside the project, and a few teens, should try the lessons before anyone says how good they are.
- A teen's task notes and task ideas go to the parent on purpose. They should show the helplines, and take the same care as "Explain it back" when the words may be about safety.
- "From Nan" (a grandparent adds a note or a gift) comes after the lessons have been used.
- When a teen takes the account over at 18, their old Help messages stay with the family. They should move.
- A company, a licence or licensed partner, and everything that needs them, are on hold.

This is not legal sign-off. Real families' money still needs a licence or a licensed partner.
