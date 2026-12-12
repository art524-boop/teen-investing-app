// Stage 10: the practice portfolio numbers shared by parent and teen screens.
import { useMemo } from 'react'
import { useInvest } from './investData'
import { rpc, useCached } from './cache'
import { cents } from './invest'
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

const FROM: Record<Range, number | null> = { '1M': 1, '6M': 6, '1Y': 12, All: null }
function monthsAgo(n: number) {
  const d = new Date(`${sydDay()}T12:00:00Z`)
  d.setUTCMonth(d.getUTCMonth() - n)
  return d.toISOString().slice(0, 10)
}
export interface HistPoint { date: string; value: number; put_in: number }
/** Daily practice value and money put in (portfolio_history), cached by teen, range and fills. */
export function usePortfolioHistory(teenId: string, range: Range) {
  const inv = useInvest()
  const filledKey = inv.orders.filter((o) => o.teen_id === teenId && o.status === 'filled').length
  const n = FROM[range]
  return useCached<HistPoint[]>(teenId ? `ph:${teenId}:${range}:${sydDay()}:${filledKey}` : null, () =>
    rpc<HistPoint[]>('portfolio_history', { p_teen: teenId, p_from: n ? monthsAgo(n) : null })
      .then((d) => (d ?? []).map((p) => ({ date: p.date, value: Number(p.value), put_in: Number(p.put_in) }))))
}

export const pctText = (p: number) => `${p >= 0 ? '+' : '−'}${Math.abs(p * 100).toFixed(1)}%`

