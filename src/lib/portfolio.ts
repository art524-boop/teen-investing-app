// Stage 10: the portfolio numbers shared by parent and teen screens.
import { useMemo } from 'react'
import { useInvest } from './investData'
import { rpc, useCached } from './cache'
import { cents, type Order } from './invest'
import { sydDay } from './stats'
import type { Range } from '../components/rd'

export function usePortfolio(teenId: string) {
  const inv = useInvest()
  return useMemo(() => {
    const hs = inv.holdings.filter((h) => h.teen_id === teenId)
    const value = cents(hs.reduce((a, h) => a + h.value, 0))
    const put = cents(hs.reduce((a, h) => a + h.invested, 0))
    return { holdings: hs, value, put, growth: cents(value - put), pct: put ? (value - put) / put : 0 }
  }, [inv.holdings, teenId])
}

const FROM: Record<Range, number | null> = { '5D': 0, '1M': 1, '6M': 6, '1Y': 12, '5Y': 60, All: null }
/** The day the teen's first order was bought: how far back their chart can go. */
export const firstFill = (orders: Order[], teenId: string) => orders.reduce<string | null>((m, o) => (o.teen_id === teenId && o.filled_at && (!m || o.filled_at < m) ? o.filled_at : m), null)?.slice(0, 10) ?? null
const daysAgo = (n: number) => sydDay(Date.now() - n * 864e5)
function monthsAgo(n: number) {
  const d = new Date(`${sydDay()}T12:00:00Z`)
  d.setUTCMonth(d.getUTCMonth() - n)
  return d.toISOString().slice(0, 10)
}
export interface HistPoint { date: string; value: number; put_in: number }
/** Daily value and money put in (portfolio_history), cached by teen, range and fills. */
export function usePortfolioHistory(teenId: string, range: Range) {
  const inv = useInvest()
  const filledKey = inv.orders.filter((o) => o.teen_id === teenId && o.status === 'filled').length
  const n = FROM[range]
  return useCached<HistPoint[]>(teenId ? `ph:${teenId}:${range}:${sydDay()}:${filledKey}` : null, () =>
    rpc<HistPoint[]>('portfolio_history', { p_teen: teenId, p_from: n == null ? null : n ? monthsAgo(n) : daysAgo(7) })
      .then((d) => (d ?? []).map((p) => ({ date: p.date, value: Number(p.value), put_in: Number(p.put_in) }))))
}

export const pctText = (p: number) => `${p >= 0 ? '+' : '−'}${Math.abs(p * 100).toFixed(1)}%`

