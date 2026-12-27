// The six courses: what is in them and in which order. The lessons themselves are in course1.js to
// course6.js, each loaded when it is opened; the questions, and which answer is right, stay on the server.
// Kept free of imports so the unit tests can load it directly.
export interface Course {
  n: number
  title: string
  /** What the learner can do after it. */
  can: string
  line: string
  /** The lessons a teen may have finished before these courses existed. */
  old: string[]
}
export const COURSES: Course[] = [
  { n: 1, title: 'Money foundations', can: 'Work out what any saving or debt becomes', line: 'From “where did my money go?” to judging three real-sounding offers', old: ['m1', 'm2'] },
  { n: 2, title: 'Owning things that grow', can: 'Explain what you own and where its return comes from', line: 'From one slice of a pizza shop to reading a fund’s fact sheet', old: ['m5', 'm6'] },
  { n: 3, title: 'Your working life', can: 'Check a payslip, a tax bill and a suspicious message', line: 'First job, first payslip, first scam, first super account', old: ['m3', 'm4'] },
  { n: 4, title: 'Risk, measured', can: 'Put a number on risk and show what spreading does', line: 'How far things fall, how long they take, and what a mix can and can’t do', old: ['m7', 'm8'] },
  { n: 5, title: 'Markets and minds', can: 'Pull apart a headline, a chart and your own reaction', line: 'Prices, bubbles and the tricks your own brain plays', old: ['m9', 'm10'] },
  { n: 6, title: 'The analyst’s desk', can: 'Value a business and defend the number', line: 'Fees, accounts and value, ending with a plan you must defend', old: ['m11', 'm12'] },
]
/** The lesson that covers what an earlier one did (old links, and the server's lesson for a kind of fund). */
export const OLD_LESSON: Record<string, string> = {
  m1: 'c1-where', m2: 'c1-curve', m3: 'c3-payslip', m4: 'c3-scam', m5: 'c2-share', m6: 'c2-index',
  m7: 'c4-wild', m8: 'c4-two', m9: 'c5-priced', m10: 'c5-brain', m11: 'c6-fees', m12: 'c3-supers',
}

const OLD_TITLE: Record<string, string> = {
  m1: 'Needs, wants and budgets', m2: 'Saving and interest', m3: 'Earning money and payslips', m4: 'Banks, cards and staying safe', m5: 'What is investing?', m6: 'Shares and ETFs',
  m7: 'Risk and return', m8: 'Diversification', m9: 'How markets move', m10: 'Thinking clearly about money', m11: 'Fees and costs', m12: 'Super and the long term',
}

export type Kind = 'lesson' | 'scenario' | 'case'
export interface Step { id: string; key: string; course: number; kind: Kind; minutes: number; title: string; blurb: string }
const ROWS: [number, string, Kind, number, string, string][] = [
[1, 'where', 'lesson', 10, 'Where your money goes', 'Small things, multiplied by 52'],
  [1, 'curve', 'lesson', 12, 'The curve nobody guesses', 'Why time beats almost everything else'],
  [1, 'firstpay', 'scenario', 7, 'Twelve weeks to a laptop', 'Your first job, a goal, and life getting in the way'],
  [1, 'inflation', 'lesson', 10, 'The quiet thief: inflation', 'How $100 can shrink without anyone touching it'],
  [1, 'debt', 'lesson', 11, 'Debt, the same curve in reverse', 'Why the smallest payment is the most expensive'],
  [1, 'boots', 'scenario', 7, 'The group chat deal', 'Three messages, and what pressure sounds like'],
  [1, 'price', 'lesson', 10, 'What a price tag hides', 'Discounts, fees and the size of the box'],
  [1, 'offers', 'case', 15, 'Three offers for $1,000', 'Everything in course 1, on one kitchen table'],
  [2, 'share', 'lesson', 11, 'What a share really is', 'One slice of a pizza shop'],
  [2, 'profit', 'lesson', 11, 'How a company makes money', 'Where the $8 smoothie goes'],
  [2, 'canteen', 'scenario', 8, 'The school canteen float', 'You’re in charge of 100 shares and a stall'],
  [2, 'index', 'lesson', 11, 'Funds and indexes', 'Owning 200 companies, but not equally'],
  [2, 'trade', 'lesson', 10, 'What happens after someone presses buy', 'Two prices, one queue and two days'],
  [2, 'owner', 'scenario', 7, 'A year as a part-owner', 'One small company, one bad month'],
  [2, 'returns', 'lesson', 11, 'Where returns come from', 'Price is only one of the two engines'],
  [2, 'factsheet', 'case', 15, 'Read a fund’s fact sheet', 'Four pages, one glossy ad, one question'],
  [3, 'payslip', 'lesson', 11, 'Read a payslip line by line', 'One missing hour, every week'],
  [3, 'tax', 'lesson', 11, 'How tax really works', 'Why a pay rise never leaves you worse off'],
  [3, 'firstweek', 'scenario', 8, 'First week on the job', 'A nice boss, a busy café and four small moments'],
  [3, 'bank', 'lesson', 11, 'Banks, cards and credit', 'Whose money did you just tap?'],
  [3, 'scam', 'lesson', 11, 'Spot the scam', 'How a good fake is built'],
  [3, 'banktext', 'scenario', 7, 'The text from “the bank”', 'It knows your name. It’s very polite'],
  [3, 'supers', 'lesson', 11, 'Super, the 50-year account', 'The money you can’t touch, and why it’s worth a look'],
  [3, 'kai', 'case', 16, 'Kai’s first job', 'One week of paper, six decisions'],
  [4, 'wild', 'lesson', 12, 'How wild is the ride?', 'Two funds, the same average, very different lives'],
  [4, 'fall', 'lesson', 12, 'The maths of a fall', 'Why down and up don’t cancel'],
  [4, 'badyear', 'scenario', 8, 'A bad year, month by month', 'It’s easy to be brave on a chart. Try it live'],
  [4, 'two', 'lesson', 13, 'Two funds, one ride', 'Why a mix can be calmer than either part'],
  [4, 'time', 'lesson', 12, 'What time does to risk', 'Longer is safer. Mostly. It depends what you mean'],
  [4, 'twofam', 'scenario', 7, 'Two families, one market fall', 'Same fund, same fall, two right answers'],
  [4, 'bonds', 'lesson', 12, 'Bonds and interest rates', 'The “safe” half of a mix, and when it isn’t'],
  [4, 'stress', 'case', 17, 'Stress-test a mix', 'Break it on paper before the world does'],
  [5, 'priced', 'lesson', 12, 'What the price already knows', 'Record profit, falling shares'],
  [5, 'cheap', 'lesson', 12, 'Cheap or just cheaper?', 'Why $2 can be expensive'],
  [5, 'hype', 'scenario', 8, 'The share everyone is talking about', 'It’s up. Your friends are in. Your phone won’t stop'],
  [5, 'bubble', 'lesson', 12, 'Bubbles and crashes', 'How sensible people end up in silly prices'],
  [5, 'brain', 'lesson', 12, 'Your brain on money', 'The five tricks it plays, and what they cost'],
  [5, 'newsday', 'scenario', 8, 'News day', 'You write the headlines. Clicks or truth?'],
  [5, 'evidence', 'lesson', 13, 'Judge the evidence', 'Is it skill, luck or a nice chart?'],
  [5, 'file08', 'case', 18, 'The 2008 file', 'The real numbers from the worst year on record'],
  [6, 'fees', 'lesson', 13, 'What fees really take', '1.3% sounds like nothing'],
  [6, 'worth', 'lesson', 16, 'What is a business worth?', 'The question under every share price'],
  [6, 'pitch', 'scenario', 8, 'The fund with the great story', 'Good coffee, great slides, four chances to ask'],
  [6, 'report', 'lesson', 14, 'Read an annual report', 'A $12 million profit and an empty bank account'],
  [6, 'beat', 'lesson', 13, 'Can anyone beat the market?', 'The hardest question in investing, honestly answered'],
  [6, 'agm', 'scenario', 9, 'You run the annual meeting', 'You’re the boss now. The owners have questions'],
  [6, 'long', 'lesson', 13, 'Super, tax and the long game', 'What’s left after everyone takes their slice'],
  [6, 'defend', 'case', 20, 'Defend your plan', 'No single right answer. Some much better reasons'],
]
export const STEPS: Step[] = ROWS.map(([course, key, kind, minutes, title, blurb]) => ({ id: `c${course}-${key}`, key, course, kind, minutes, title, blurb }))
export const KIND_WORD: Record<Kind, string> = { lesson: 'Lesson', scenario: 'Scenario', case: 'Case study' }
export const stepById = (id: string | null | undefined): Step | undefined => { const k = id ? OLD_LESSON[id] ?? id : ''; return STEPS.find((s) => s.id === k) }

/** A lesson's name, for anything passed at any time. */
export const lessonTitle = (id: string | null | undefined): string => (id && (OLD_TITLE[id] ?? stepById(id)?.title)) || 'Lesson'
/** How many questions its check has: a case study has 6, a lesson 10. */
export const outOf = (id: string): number => (stepById(id)?.kind === 'case' ? 6 : 10)
export const isScenario = (id: string): boolean => stepById(id)?.kind === 'scenario'

interface Passed { teen_id: string; module_id: string; passed_at: string | null }
export interface CourseState extends Course { steps: Step[]; done: boolean; open: boolean; /** Lessons and the case: what finishes the course. */ passed: number; total: number }
export interface Learning {
  passed: Set<string>
  courses: CourseState[]
  /** The course being worked on: the first open one that isn't finished. */
  now?: CourseState
  /** The next step in it. */
  next?: Step
  finished: number
}
/** Where a learner is. The same rules as private.course_open() on the server, which has the last word.
 *  A teen's courses open one after the other; `level`: topics opened by milestones before that. */
export function learning(passedIds: Iterable<string>, level: number | 'all' = 0): Learning {
  const passed = new Set(passedIds)
  const courses: CourseState[] = []
  for (const c of COURSES) {
    const steps = STEPS.filter((s) => s.course === c.n), count = steps.filter((s) => s.kind !== 'scenario')
    const n = count.filter((s) => passed.has(s.id)).length
    const done = n === count.length || c.old.every((m) => passed.has(m))
    courses.push({ ...c, steps, passed: n, total: count.length, done, open: level === 'all' || c.n === 1 || c.n - 1 <= level || !!courses[c.n - 2]?.done })
  }
  const now = courses.find((c) => c.open && !c.done)
  return { passed, courses, now, next: now && nextIn(now, passed), finished: courses.filter((c) => c.done).length }
}
/** After the furthest step passed; then anything still needed to finish. A scenario can be skipped. */
export function nextIn(c: CourseState, passed: Set<string>): Step | undefined {
  const last = c.steps.reduce((m, s, i) => (passed.has(s.id) ? i : m), -1)
  return c.steps.slice(last + 1).find((s) => !passed.has(s.id)) ?? c.steps.find((s) => s.kind !== 'scenario' && !passed.has(s.id))
}
export const teenPassed = (teenId: string | undefined, progress: Passed[]) => progress.filter((p) => p.teen_id === teenId && p.passed_at).map((p) => p.module_id)
/** Where a link to a lesson goes: the lesson itself, or its course while that isn't open yet. */
export function lessonPath(l: Learning, id: string, base = '/teen/learn'): string {
  const s = stepById(id)
  return !s ? base : l.courses[s.course - 1].open ? `${base}/l/${s.id}` : `${base}/course/${s.course}`
}

/** Money tips (general information), written to follow "The rosella says:". */
export const TIPS: { course: number; lesson: string; text: string }[] = [
  { course: 1, lesson: 'c1-where', text: 'one small thing a week is 52 of them a year. Multiply before you decide if it’s small.' },
  { course: 1, lesson: 'c1-curve', text: 'interest on savings grows faster over time, because you earn interest on your interest too.' },
  { course: 1, lesson: 'c1-debt', text: 'the smallest payment on a credit card is the slowest and dearest way to pay it off.' },
  { course: 2, lesson: 'c2-share', text: 'a share is a slice of a real business. You own part of whatever it earns.' },
  { course: 2, lesson: 'c2-index', text: 'an ETF holds lots of companies at once, so one fund spreads your money widely.' },
  { course: 2, lesson: 'c2-returns', text: 'a fund can grow in two ways: a higher price, and a share of what its companies earn.' },
  { course: 3, lesson: 'c3-payslip', text: 'a payslip shows what you earned and what was taken out, like tax and super.' },
  { course: 3, lesson: 'c3-tax', text: 'a higher tax rate only applies to the dollars above the line, never to all of your pay.' },
  { course: 3, lesson: 'c3-scam', text: 'never share a PIN or code, even with someone who says they’re from the bank.' },
  { course: 4, lesson: 'c4-wild', text: 'higher possible returns usually come with bigger ups and downs along the way.' },
  { course: 4, lesson: 'c4-fall', text: 'after a fall of 50%, it takes a rise of 100% to get back to where you started.' },
  { course: 4, lesson: 'c4-two', text: 'spreading money across many companies means one bad day matters less.' },
  { course: 5, lesson: 'c5-priced', text: 'a price already holds what most people expect. News moves it when it’s a surprise.' },
  { course: 5, lesson: 'c5-brain', text: 'when prices fall, feeling worried is normal. A plan made on a calm day helps.' },
  { course: 6, lesson: 'c6-fees', text: 'fees come out every year. A small difference adds up over a long time.' },
  { course: 6, lesson: 'c6-long', text: 'super is money invested for when you retire. Starting early gives it the longest time to grow.' },
]
