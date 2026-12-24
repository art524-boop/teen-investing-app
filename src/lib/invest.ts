// Stage 4 helpers: types, money formatting, the market countdown and v6's milestone accounting.

export interface Etf {
  code: string
  name: string
  short_name: string
  category: string
  fee: number
  risk: 'Lowest' | 'Lower' | 'Medium' | 'Higher' | 'Highest'
  description: string
}
export interface EtfCategory { code: string; title: string; purpose: string; moves: string; sort_order: number }
export interface PricePoint { date: string; price: number }
/** One ETF's latest price (etf_quotes): the same price and date everywhere in the app. */
export interface Quote { etf_code: string; date: string; price: number; m1Pct: number | null; y1Pct: number | null; spark: number[]; sparkY1?: number[]; firstDate?: string | null }
export interface Wallet { teen_id: string; free_cash: number; steady_cash: number }
export type Split = Record<string, number>
export interface Plan {
  teen_id: string
  kind: 'milestone' | 'steady'
  etf_split: Split
  amount: number
  frequency: 'weekly' | 'fortnightly' | 'monthly' | null
  auto_amount: number | null
  next_due: string | null
  perk: string | null
  active: boolean
}
export interface OrderLine { order_id: string; etf_code: string; amount: number; units: number | null; price: number | null }
export interface Order {
  id: string
  teen_id: string
  kind: 'now' | 'steady' | 'milestone'
  amount: number
  status: 'waiting' | 'filled' | 'cancelled'
  placed_at: string
  filled_at: string | null
  cancelled_at: string | null
  milestone_level: number | null
  lines: OrderLine[]
}
export interface Milestone {
  id: string
  teen_id: string
  level: number
  amount: number
  credits_total: number
  perk: string | null
  reached_at: string
  approved_at: string | null
  order_id: string | null
}
export interface Holding {
  teen_id: string
  etf_code: string
  units: number
  invested: number
  price: number
  value: number
}
export interface Market { open: boolean; nextOpen: number; closesAt: number | null; offset: number }

export const RISKS = ['Lowest', 'Lower', 'Medium', 'Higher', 'Highest'] as const
export const KIND: Record<Order['kind'], string> = { now: 'Invest now', steady: 'Steady plan', milestone: 'Milestone' }
export const FREQ: Record<'weekly' | 'fortnightly' | 'monthly', string> = { weekly: 'Weekly', fortnightly: 'Fortnightly', monthly: 'Monthly' }
export const PER_MONTH: Record<'weekly' | 'fortnightly' | 'monthly', number> = { weekly: 4, fortnightly: 2, monthly: 1 }

// v6 category colours (holdings mix bar).
// Category colours for bars, legends and swatches: no red or green (those read as loss or gain).
export const CAT_COLOUR: Record<string, string> = {
  au: '#c99400', sm: '#7b5cc4', gl: '#2f6fb3', em: '#d0782a', se: '#2a8fa8',
  pr: '#b24a9b', bo: '#5f7a96', ca: '#8a6a3e', di: '#4b55a3', et: '#6fb0de',
}

const AUD2 = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', minimumFractionDigits: 2, maximumFractionDigits: 2 })
const AUD0 = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', minimumFractionDigits: 0, maximumFractionDigits: 0 })
/** $1,234.50 */
export const money = (n: number) => AUD2.format(n).replace('A$', '$')
/** $1,235 (v6 `whole`) */
export const whole = (n: number) => AUD0.format(n).replace('A$', '$')
/** +$12.30 / −$4.10 */
export const signed = (n: number) => `${n >= 0 ? '+' : '−'}${money(Math.abs(n))}`
export const pct = (n: number) => `${n >= 0 ? '▲ +' : '▼ −'}${Math.abs(n * 100).toFixed(1)}%`
/** Units in lists: 3 decimals. */
export const units = (n: number) => n.toLocaleString('en-AU', { minimumFractionDigits: 3, maximumFractionDigits: 3 })
/** Units on an order's own detail: full precision (up to 6 decimals). */
export const unitsFull = (n: number) => n.toLocaleString('en-AU', { minimumFractionDigits: 3, maximumFractionDigits: 6 })
export const cents = (n: number) => Math.round(n * 100) / 100

/** Parse a typed dollar amount ("1,250.5" → 1250.5). NaN when it isn't a number. */
export function parseAmount(s: string): number {
  const t = s.replace(/[$,\s]/g, '')
  if (!/^\d*(\.\d{0,2})?$/.test(t) || t === '' || t === '.') return NaN
  return Number(t)
}

const SYD_DAY_TIME = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', weekday: 'short', hour: 'numeric', minute: '2-digit' })
const SYD_DATE = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', weekday: 'short', day: 'numeric', month: 'short' })
const SYD_DATE_TIME = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
/** "Mon 10:00 am" in Sydney time */
export const sydDayTime = (ms: number) => SYD_DAY_TIME.format(new Date(ms)).replace(',', '')
/** "Tue 2 Dec" for a plain date (yyyy-mm-dd) */
export const sydDate = (d: string) => SYD_DATE.format(new Date(`${d}T12:00:00+10:00`)).replace(',', '')
export const sydWhen = (iso: string) => SYD_DATE_TIME.format(new Date(iso)).replace(',', '')
const LONG_DATE = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', day: 'numeric', month: 'long', year: 'numeric' })
/** "19 December 2026" for a plain date (yyyy-mm-dd) or a timestamp */
export const longDate = (d: string) => LONG_DATE.format(new Date(d.length === 10 ? `${d}T12:00:00+10:00` : d))

/** v6 countdown: "2d 0h 45m 03s" */
export function countdown(ms: number): string {
  let sec = Math.max(0, Math.ceil(ms / 1000))
  const d = Math.floor(sec / 86400); sec %= 86400
  const h = Math.floor(sec / 3600); sec %= 3600
  const m = Math.floor(sec / 60); const x = sec % 60
  return `${d ? `${d}d ` : ''}${d || h ? `${h}h ` : ''}${m}m ${String(x).padStart(2, '0')}s`
}

/** v6 splitParts: each ETF gets amount × share (cents); the last line takes the leftover cent. */
export function splitParts(split: Split, amount: number, min: number) {
  const ids = Object.keys(split).filter((k) => split[k] > 0).sort()
  let used = 0
  const parts = ids.map((id, i) => {
    const a = i === ids.length - 1 ? cents(amount - used) : cents((amount * split[id]) / 100)
    used = cents(used + a)
    return { etf_code: id, pct: split[id], amount: a }
  })
  return { parts, bad: parts.filter((p) => p.amount < min).map((p) => p.etf_code) }
}

export const splitTotal = (s: Split) => Object.values(s).reduce((a, b) => a + b, 0)

/**
 * v6 milestone accounting.
 *   Z = milestone amount (credits needed for the next level, dollars invested on approval)
 *   mileBase = sum of invested milestone amounts; mileTotal = mileBase + credits; mileNext = mileBase + Z
 */
export function milestoneState(credits: number, plan: Plan | undefined, ms: Milestone[]) {
  const z = plan?.amount ?? 100
  const done = ms.filter((m) => m.approved_at).sort((a, b) => a.level - b.level)
  const pending = ms.find((m) => !m.approved_at) ?? null
  const base = done.reduce((a, m) => a + Number(m.amount), 0)
  return {
    z,
    level: done.length + 1,
    credits,
    base,
    total: base + credits,
    next: base + z,
    reached: !!pending || credits >= z,
    pending,
    done,
    perk: plan?.perk ?? null,
  }
}

/** An approved level's money is only "invested" once its order has bought. Outside market hours the
 *  order waits for the next open, so until then say so. */
export const milestoneMoneyWord = (m: Milestone, orders: Order[]) =>
  orders.some((o) => o.id === m.order_id && o.status === 'waiting') ? 'approved, waiting to buy' : 'invested'

/** A fresh key for one order attempt; the server turns a repeat of the same key into the same order. */
export const newKey = () => crypto.randomUUID()
