// Stage 13 Part B: garden visitors and money facts.
// A new Australian native animal arrives at each milestone level. Visitors are earned with
// levels (credits from tasks, shout-outs and lessons), never bought. Tapping any animal in the
// garden shows a short, friendly money fact: general information, never advice, and never about
// a particular fund. Facts cycle without repeats until every one has been seen (per teen, on this
// phone). Everything kept on the phone uses try/catch: private mode or blocked storage just means
// the facts start again and reactions are not remembered.

export interface VisitorDef {
  id: string
  name: string
  /** The milestone level that brings it. */
  level: number
  /** Where it likes to be: on the fence, on the lawn, or by the pond. */
  where: 'fence' | 'ground' | 'pond'
  /** One short nature line for the visitors list. */
  about: string
}

export const VISITORS: VisitorDef[] = [
  { id: 'wren', name: 'Superb fairy-wren', level: 1, where: 'fence', about: 'Fairy-wrens live in small family groups and help raise each other’s chicks.' },
  { id: 'lorikeet', name: 'Rainbow lorikeet', level: 2, where: 'fence', about: 'Lorikeets have brush-tipped tongues for drinking nectar from flowers.' },
  { id: 'wombat', name: 'Wombat', level: 3, where: 'ground', about: 'Wombats dig burrows and can run surprisingly fast.' },
  { id: 'koala', name: 'Koala', level: 4, where: 'fence', about: 'Koalas sleep up to 20 hours a day.' },
  { id: 'glider', name: 'Sugar glider', level: 5, where: 'fence', about: 'Sugar gliders glide from tree to tree on a thin skin “cape”.' },
  { id: 'platypus', name: 'Platypus', level: 6, where: 'pond', about: 'The platypus is one of the only mammals that lays eggs.' },
  { id: 'frogmouth', name: 'Tawny frogmouth', level: 7, where: 'fence', about: 'Frogmouths sit very still and look just like a broken branch.' },
  { id: 'wallaby', name: 'Wallaby', level: 8, where: 'ground', about: 'Wallabies are smaller cousins of kangaroos.' },
]
export const visitorsAt = (level: number) => VISITORS.filter((v) => v.level <= level)
export const visitorForLevel = (level: number) => VISITORS.find((v) => v.level === level)

/** Short, friendly money facts. General information only: no advice, no products, no "buy" words. */
export const MONEY_FACTS: string[] = [
  'Australia switched from pounds, shillings and pence to dollars and cents on 14 February 1966.',
  'Australia was the first country to make all its banknotes from plastic (polymer).',
  'The clear window on Australian notes is a security feature that is very hard to copy.',
  'The $1 coin shows five kangaroos.',
  'Compound interest means you earn interest on your interest, so growth speeds up over time.',
  'A share is a tiny piece of a company.',
  'An ETF is one fund that holds lots of companies at once.',
  'The ASX in Sydney is Australia’s main stock exchange.',
  'The share market is open 10 am to 4 pm Sydney time, Monday to Friday, but not on public holidays.',
  'Prices move up and down every day. Over many years, time held usually matters more than any one day.',
  'A budget is simply a plan for your money.',
  'Super is money put aside for later life. Employers pay it on top of wages.',
  'Fees come out every year, so a small difference adds up over a long time.',
  'Diversification means not putting all your eggs in one basket.',
  'Inflation means prices slowly rise, so $1 buys a little less each year.',
  'The “rule of 72”: divide 72 by a yearly growth rate to guess how many years something takes to double.',
  'A dividend is a share of a company’s profit paid to the people who own its shares.',
  'A bond is like a loan to a government or company that pays interest.',
  'Interest is the price of borrowing money.',
  'A real bank will never ask for your PIN or password.',
  'Your payslip shows your pay before and after tax.',
  'An index tracks a group of shares, like the 200 biggest companies on the ASX.',
  'In markets, a “bull” means prices rising and a “bear” means prices falling.',
  'A share price is set by buyers and sellers agreeing on a price.',
  '“Portfolio” is the word for all the investments someone holds.',
  'An investment’s value is its price times how many units you hold.',
  'Companies offer shares to raise money to grow.',
  'Small amounts added often can grow into big amounts over many years.',
  'Scammers often try to rush you. Taking your time is a good defence.',
  'Prices go up and down. Your garden never shrinks, but the dollar values always show the real number.',
]

const factsKey = (who: string) => `garden-facts:${who}`
function shuffled(n: number, avoidFirst?: number) {
  const a = Array.from({ length: n }, (_, i) => i)
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  // A new round never starts with the fact that ended the last one.
  if (avoidFirst != null && a[0] === avoidFirst && n > 1) [a[0], a[1]] = [a[1], a[0]]
  return a
}
// Kept in memory too, so facts still cycle when the phone's storage is blocked.
const mem = new Map<string, { order: number[]; i: number }>()
/** The next money fact for this teen (no repeats until all have been seen). */
export function nextFact(who: string): string {
  const n = MONEY_FACTS.length
  let st = mem.get(who) ?? null
  try {
    const v = JSON.parse(localStorage.getItem(factsKey(who)) ?? 'null') as { order: number[]; i: number } | null
    if (v && Array.isArray(v.order) && v.order.length === n && Number.isInteger(v.i)) st = v
  } catch { /* storage blocked */ }
  if (!st || st.order.length !== n) st = { order: shuffled(n), i: 0 }
  if (st.i >= n) st = { order: shuffled(n, st.order[n - 1]), i: 0 }
  const fact = MONEY_FACTS[st.order[st.i]]
  const next = { order: st.order, i: st.i + 1 }
  mem.set(who, next)
  try { localStorage.setItem(factsKey(who), JSON.stringify(next)) } catch { /* storage blocked */ }
  return fact
}
