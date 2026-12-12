// Stage 10: numbers that appear on more than one screen are worked out once, here, so the parent
// and the teen always see the same thing (the level line, "This week" / "Your week", tips).
import type { LedgerRow, Module, Progress, Shoutout, Submission, TeenLite, Topic } from './familyData'
import type { Milestone, Order, Plan } from './invest'
import { milestoneState } from './invest'

/* ------------------------------------------------------------------ Sydney dates */

const SYD = 'Australia/Sydney'
const DAY = new Intl.DateTimeFormat('en-CA', { timeZone: SYD, year: 'numeric', month: '2-digit', day: '2-digit' })
/** yyyy-mm-dd in Sydney. */
export const sydDay = (t: string | number | Date = Date.now()) => DAY.format(new Date(t))
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10)
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const dm = (d: string) => `${Number(d.slice(8, 10))} ${MON[Number(d.slice(5, 7)) - 1]}`

/** This week in Sydney: Monday to Sunday. */
export function sydWeek(now = Date.now()) {
  const today = sydDay(now)
  const dow = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7 // Monday = 0
  const from = addDays(today, -dow), to = addDays(from, 6)
  const sameMonth = from.slice(5, 7) === to.slice(5, 7)
  return { from, to, label: `Mon ${sameMonth ? Number(from.slice(8, 10)) : dm(from)} – Sun ${dm(to)}` }
}

/** Australian date: "13 Dec 2026" (year only when it isn't this year). */
export function auDate(d: string, withYear?: boolean) {
  const y = d.slice(0, 4)
  return `${dm(d)}${withYear || y !== sydDay().slice(0, 4) ? ` ${y}` : ''}`
}

/** Due date in Australian form: "Sat 19 Dec". */
export const dueWords = (d: string) => `${new Intl.DateTimeFormat('en-AU', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`))} ${auDate(d)}`

/* ------------------------------------------------------------------ levels (change #1: one format everywhere) */

export type LevelState = ReturnType<typeof milestoneState>
export function teenLevel(teenId: string, credits: number, plans: Plan[], milestones: Milestone[]): LevelState {
  return milestoneState(credits, plans.find((p) => p.teen_id === teenId && p.kind === 'milestone'), milestones.filter((m) => m.teen_id === teenId))
}
/** Levels reached so far (approved milestones). */
export const levelReached = (st: LevelState) => st.done.length
/** "Level 1 reached · 91 of 100 to Level 2" — the one level line, on every screen. */
export function levelLine(st: LevelState) {
  if (st.pending) return `Level ${st.pending.level} reached · waiting for approval`
  const n = st.done.length
  const to = `${Math.min(st.credits, st.z)} of ${st.z} to Level ${n + 1}`
  return n ? `Level ${n} reached · ${to}` : `Starting out · ${to}`
}
/** Short form for small tiles: "Level 1 reached" and "91 of 100 to Level 2" on two lines. */
export function levelParts(st: LevelState): [string, string] {
  if (st.pending) return [`Level ${st.pending.level} reached`, 'Waiting for approval']
  const n = st.done.length
  return [n ? `Level ${n} reached` : 'Starting out', `${Math.min(st.credits, st.z)} of ${st.z} to Level ${n + 1}`]
}

/* ------------------------------------------------------------------ this week (change #2: parent and teen see the same numbers) */

export interface WeekStats {
  label: string
  credits: number
  tasks: number
  /** Filled orders this week (money actually invested). */
  invested: number
  filled: number
  /** Orders still waiting for the market (shown separately). */
  waiting: number
  waitingCount: number
  modules: number
}
export function weekStats(teenId: string, d: { ledger: LedgerRow[]; submissions: Submission[]; orders: Order[]; progress: Progress[] }, now = Date.now()): WeekStats {
  const w = sydWeek(now)
  const inWeek = (iso: string | null) => !!iso && sydDay(iso) >= w.from && sydDay(iso) <= w.to
  const credits = d.ledger.filter((l) => l.teen_id === teenId && Number(l.change) > 0 && inWeek(l.created_at)).reduce((a, l) => a + Number(l.change), 0)
  const tasks = d.submissions.filter((s) => s.teen_id === teenId && s.decision === 'approved' && inWeek(s.decided_at)).length
  const filledOrders = d.orders.filter((o) => o.teen_id === teenId && o.status === 'filled' && inWeek(o.filled_at))
  const waitingOrders = d.orders.filter((o) => o.teen_id === teenId && o.status === 'waiting')
  const modules = d.progress.filter((p) => p.teen_id === teenId && inWeek(p.passed_at)).length
  return {
    label: w.label, credits, tasks,
    invested: filledOrders.reduce((a, o) => a + Number(o.amount), 0), filled: filledOrders.length,
    waiting: waitingOrders.reduce((a, o) => a + Number(o.amount), 0), waitingCount: waitingOrders.length,
    modules,
  }
}

/* ------------------------------------------------------------------ learning */

/** The next lesson to do: the first unpassed module in an open topic, in learning order. */
export function nextModule(teen: TeenLite | undefined, topics: Topic[], modules: Module[], progress: Progress[]): Module | undefined {
  if (!teen) return undefined
  const order = (m: Module) => topics.find((t) => t.id === m.topic_id)?.sort_order ?? 99
  const open = (m: Module) => (topics.find((t) => t.id === m.topic_id)?.unlock_level ?? 99) <= teen.unlocked_level
  const passed = new Set(progress.filter((p) => p.teen_id === teen.id && p.passed_at).map((p) => p.module_id))
  return modules.filter(open).sort((a, b) => order(a) - order(b) || a.sort_order - b.sort_order).find((m) => !passed.has(m.id))
}

/** Money tips (general information). Each belongs to a topic so it can link to that lesson. */
export const TIPS: { topic: number; module: string; text: string }[] = [
  { topic: 1, module: 'm1', text: 'A budget is a plan for your money: needs first, then saving, then wants.' },
  { topic: 1, module: 'm2', text: 'Interest on savings grows a little faster each year, because you earn interest on your interest too.' },
  { topic: 3, module: 'm5', text: 'Investing means buying something you hope grows in value over many years. It can also go down.' },
  { topic: 3, module: 'm6', text: 'An ETF holds lots of companies at once, so one fund can spread your money widely.' },
  { topic: 2, module: 'm3', text: 'A payslip shows what you earned and what was taken out, like tax and super.' },
  { topic: 2, module: 'm4', text: 'Never share a PIN or code, even with someone who says they’re from the bank.' },
  { topic: 4, module: 'm7', text: 'Higher possible returns usually come with bigger ups and downs along the way.' },
  { topic: 4, module: 'm8', text: 'Spreading money across many companies means one bad day for one company matters less.' },
  { topic: 5, module: 'm9', text: 'Prices go up and down every day. Time in the market usually matters more than timing it.' },
  { topic: 5, module: 'm10', text: 'When prices fall, feeling worried is normal. A plan made on a calm day helps.' },
  { topic: 6, module: 'm11', text: 'Fees come out every year. A small difference adds up over a long time.' },
  { topic: 6, module: 'm12', text: 'Super is money invested for when you retire. Starting early gives it the longest time to grow.' },
]
/** This week's tip: from the teen's current topic where possible, changing each week. */
export function weekTip(topicId: number | undefined, now = Date.now()) {
  const week = Math.floor(Date.parse(`${sydWeek(now).from}T00:00:00Z`) / (7 * 86400000))
  const pool = TIPS.filter((t) => t.topic === topicId)
  const list = pool.length ? pool : TIPS
  return list[week % list.length]
}

/* ------------------------------------------------------------------ badges (garden_state decides when each is earned) */

export const BADGES: { key: 'task' | 'mod' | 'mile' | 'dip' | 'cert' | 'six'; name: string; emoji: string; how: string }[] = [
  { key: 'task', name: 'First task', emoji: '✅', how: 'Get a task approved' },
  { key: 'mod', name: 'First lesson passed', emoji: '📘', how: 'Pass any lesson' },
  { key: 'mile', name: 'First milestone', emoji: '⭐', how: 'Reach Level 1' },
  { key: 'dip', name: 'Held through a dip', emoji: '🌦️', how: 'Stay invested through a cloudy month' },
  { key: 'cert', name: 'First topic done', emoji: '🎓', how: 'Finish every lesson in a topic' },
  { key: 'six', name: 'Six months planted', emoji: '🌳', how: 'Six months since your first plant' },
]

/* ------------------------------------------------------------------ small words */

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
/** "almost 3 months" / "11 weeks" (Stage 9: rounds to the nearest). */
export function heldFor(fromDay: string, now = Date.now()) {
  const days = (Date.parse(`${sydDay(now)}T12:00:00Z`) - Date.parse(`${fromDay.slice(0, 10)}T12:00:00Z`)) / 86400000
  if (days < 7) return 'less than a week'
  if (days < 77) { const w = Math.round(days / 7); return plural(w, 'week') }
  const m = days / 30.44, n = Math.round(m)
  return `${m < n - 0.1 ? 'almost ' : ''}${plural(n, 'month')}`
}

/** Teen credits: sum of shout-outs given (for recaps). */
export const shoutCredits = (s: Shoutout[]) => s.reduce((a, x) => a + (x.credits_given ?? 0), 0)
