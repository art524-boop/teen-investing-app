// Stage 12: short, plain meanings of the words the app uses. Every ⓘ sheet shows the ones that
// matter there ("Words to know") and links to the full list (GlossarySheet). The wording follows
// the app's rules (CLAUDE.md "Key rules"); change it there first if a rule changes.

/** The general-information note. It follows every mention of an ETF (and ends every money screen). */
export const GENERAL_INFO = 'General information, not advice. Prices are made up for practice.'

export type TermId =
  | 'etf' | 'milestone' | 'steady' | 'market' | 'credits'
  | 'practice' | 'autoinvest' | 'waiting' | 'diversification' | 'weather'

export interface Term {
  id: TermId
  word: string
  text: string
  /** Show the general-information note under this entry (any entry that names an ETF). */
  note?: boolean
}

export const GLOSSARY: Term[] = [
  { id: 'etf', word: 'ETF (exchange-traded fund)', text: 'A fund that holds many shares or bonds at once and trades on the stock exchange. Buying one spreads the money across everything inside it.', note: true },
  { id: 'milestone', word: 'Milestone', text: 'A parent sets an amount (at least $100, no upper limit) and the teen needs that many credits to reach the next level. When the parent approves, that much practice money is invested.' },
  { id: 'steady', word: 'Steady plan', text: 'The parent sets an amount, how often (weekly, fortnightly or monthly), the split between funds and an auto-invest amount (at least $100). Practice money is added on the due day at 9 am Sydney time and invested once the auto-invest amount is reached.' },
  { id: 'market', word: 'Market hours', text: 'Monday to Friday, 10 am to 4 pm Sydney time. Orders placed outside those hours wait for the next open.' },
  { id: 'credits', word: 'Credits and dollars', text: 'Credits are points, not money. Each credit stands for $1 of the family’s pledge; they come from tasks, shout-outs and lessons, and there’s no cap.' },
  { id: 'practice', word: 'Practice money', text: 'Pretend money for learning. Nothing here is real money, and the prices are made up.' },
  { id: 'autoinvest', word: 'Auto-invest amount', text: 'Part of the steady plan (at least $100). Practice money builds up until it reaches this amount, then it’s invested in the plan’s funds.' },
  { id: 'waiting', word: 'Waiting order', text: 'An order placed outside market hours. It buys at the next open, and it can be cancelled until then, except milestone orders.' },
  { id: 'diversification', word: 'Diversification', text: 'Spreading money across different kinds of funds, so a quiet patch for one kind matters less.' },
  { id: 'weather', word: 'Garden weather', text: 'Shows how markets moved this month and changes once a month. The garden never shrinks, whatever the weather.' },
]

/** The five words everyone meets first. */
export const CORE_TERMS: TermId[] = ['etf', 'milestone', 'steady', 'market', 'credits']

export const termsFor = (ids: TermId[]) => ids.map((id) => GLOSSARY.find((t) => t.id === id)).filter((t): t is Term => !!t)
