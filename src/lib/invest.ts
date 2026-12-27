// Stage 4 helpers: types, money formatting, the market countdown and v6's milestone accounting.

import { farOff } from './dates.ts'

export interface Etf {
  code: string
  name: string
  short_name: string
  category: string
  fee: number
  risk: 'Lowest' | 'Lower' | 'Medium' | 'Higher' | 'Highest'
  description: string
  status?: 'open' | 'closed_to_new' | 'suspended' | 'closed'
  status_note?: string | null
  former_code?: string | null
  documents_version?: number
}
export interface EtfCategory { code: string; title: string; purpose: string; moves: string; risks?: string[]; sort_order: number }
export interface PricePoint { date: string; price: number }
/** One ETF's latest price (etf_quotes): the same price and date everywhere in the app. */
export interface Quote { etf_code: string; date: string; price: number; m1Pct: number | null; y1Pct: number | null; spark: number[]; sparkY1?: number[]; firstDate?: string | null }
export interface Wallet { teen_id: string; free_cash: number; steady_cash: number
  /** In orders that haven't finished. */
  held_cash: number
  /** From sales, on its way to the cash account. */
  settling_cash: number; settles_on: string | null; distribution_choice: 'cash' | 'reinvest' }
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
  due_day?: number | null
  /** The parent has set this plan up at least once (a new teen comes with an unused one). */
  started?: boolean
  /** After a failed payment: the day it's tried again. */
  retry_on?: string | null
  paused_reason?: 'payment_failed' | 'agreement' | 'needs_bank' | 'closing' | 'needs_documents' | 'own_name' | null
}
export interface OrderLine { order_id: string; etf_code: string; amount: number; units: number | null; price: number | null; filled_amount?: number; sell_units?: number | null }
export type OrderStatus = 'waiting' | 'submitted' | 'part_filled' | 'filled' | 'cancelled' | 'rejected' | 'expired'
export type OrderKind = 'now' | 'steady' | 'milestone' | 'sell' | 'reinvest'
export interface Order {
  id: string
  teen_id: string
  kind: OrderKind
  amount: number
  status: OrderStatus
  placed_at: string
  filled_at: string | null
  cancelled_at: string | null
  milestone_level: number | null
  lines: OrderLine[]
  ended_at?: string | null
  fee?: number
  /** What was asked for, when only part of it went through. */
  asked_amount?: number | null
  /** What went back to the cash account. */
  refunded?: number | null
  reason?: string | null
  /** Why an open order is still waiting. */
  hold_reason?: string | null
  settles_on?: string | null
  note?: string | null
  retry_of?: string | null
}
/** Still open: waiting for the market, sent, or part filled. */
export const isOpenOrder = (o: Pick<Order, 'status'>) => o.status === 'waiting' || o.status === 'submitted' || o.status === 'part_filled'
/** Units held, by where the money came from (sales take the oldest units first). */
export interface HeldSource { teen_id: string; etf_code: string; kind: OrderKind; units: number; cost: number }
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
  price_date?: string
}
export interface Market { open: boolean; nextOpen: number; closesAt: number | null; offset: number; holiday?: string | null; earlyClose?: string | null }

/** Why a fund can't be bought right now, or null. */
export const cantBuy = (e: Etf | undefined): string | null => !e || !e.status || e.status === 'open' ? null
  : e.status_note || (e.status === 'suspended' ? 'Trading in this fund is paused.' : e.status === 'closed' ? 'This fund has closed.' : 'This fund isn\'t taking new money.')

export const RISKS = ['Lowest', 'Lower', 'Medium', 'Higher', 'Highest'] as const
export const KIND: Record<Order['kind'], string> = { now: 'Invest now', steady: 'Steady plan', milestone: 'Milestone', sell: 'Sale', reinvest: 'Reinvested distribution' }
export const ORDER_STATUS: Record<OrderStatus, string> = {
  waiting: 'Waiting', submitted: 'Sent', part_filled: 'Part filled', filled: 'Filled', cancelled: 'Cancelled', rejected: 'Not accepted', expired: 'Ran out of time',
}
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
/** A unit price with up to 4 decimals, as orders fill, so units × price gives the amount beside it. */
export const unitPrice = (n: number) => `$${n.toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`
export const unitsFull = (n: number) => n.toLocaleString('en-AU', { minimumFractionDigits: 3, maximumFractionDigits: 6 })
export const cents = (n: number) => Math.round(n * 100) / 100

/** Parse a typed dollar amount ("1,250.5" → 1250.5). NaN when it isn't a number. */
export function parseAmount(s: string): number {
  const t = s.replace(/[$,\s]/g, '')
  if (!/^\d*(\.\d{0,2})?$/.test(t) || t === '' || t === '.') return NaN
  return Number(t)
}

const SYD_DAY_TIME = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', weekday: 'short', hour: 'numeric', minute: '2-digit' })
/** The same format with and without the year: the year shows on an old date in another year (farOff). */
const withYear = (o: Intl.DateTimeFormatOptions) => {
  const [near, far] = [{}, { year: 'numeric' as const }].map((y) => new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', ...o, ...y }))
  return (d: Date) => (farOff(d) ? far : near).format(d).replace(',', '')
}
const SYD_DATE = withYear({ weekday: 'short', day: 'numeric', month: 'short' })
const SYD_DATE_TIME = withYear({ day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
/** "Mon 10:00 am" in Sydney time */
export const sydDayTime = (ms: number) => SYD_DAY_TIME.format(new Date(ms)).replace(',', '')
/** "Tue 2 Dec" for a plain date (yyyy-mm-dd), "Tue 2 Dec 2025" when that is long ago */
export const sydDate = (d: string) => SYD_DATE(new Date(`${d}T12:00:00+10:00`))
export const sydWhen = (iso: string) => SYD_DATE_TIME(new Date(iso))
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
export const milestoneMoneyWord = (m: Milestone, orders: Order[]) => {
  const o = orders.find((x) => x.id === m.order_id)
  return !o || o.status === 'filled' ? 'invested' : isOpenOrder(o) ? 'approved, waiting to buy' : 'approved, not invested yet'
}
/** Buys that have finished, oldest or newest order kept as given. */
export const bought = (o: Order) => o.kind !== 'sell' && o.status === 'filled' && !!o.filled_at
/** Buys still on their way. */
export const buying = (o: Order) => o.kind !== 'sell' && isOpenOrder(o)

/** A fresh key for one order attempt; the server turns a repeat of the same key into the same order. */
export const newKey = () => crypto.randomUUID()
