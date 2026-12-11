// Stage 7: what a teen sees about their own investments (teen_investments, value history, calm wording).
import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { errorText } from './api'
import { useInvest } from './investData'
import { money } from './invest'

export interface FundSource { kind: 'milestone' | 'steady' | 'now'; level: number | null; amount: number }
export interface Fund {
  code: string
  name: string
  short_name: string
  category: string
  category_title: string
  plant: string
  what: string
  moves: string
  description: string
  fee: number
  risk: 'Lowest' | 'Lower' | 'Medium' | 'Higher' | 'Highest'
  units: number
  price: number
  price_date: string
  value: number
  put_in: number
  growth: number
  growth_pct: number
  share_pct: number
  first_bought: string
  sources: FundSource[]
  learn_module: string
}
export interface TeenInvestments { funds: Fund[]; value: number; put_in: number; growth: number; growth_pct: number; first_bought: string | null }

const n = (v: unknown) => (v == null ? 0 : Number(v))

/** A key that changes whenever one of the teen's orders is placed, fills or is cancelled. */
export function useOrdersKey(teenId: string) {
  const { orders, holdings } = useInvest()
  return orders.filter((o) => o.teen_id === teenId).map((o) => `${o.id}:${o.status}`).join(',')
    + `|${holdings.filter((h) => h.teen_id === teenId).map((h) => `${h.etf_code}:${h.value}`).join(',')}`
}

/** teen_investments(teen), refreshed live when an order changes. */
export function useTeenInvestments(teenId: string) {
  const key = useOrdersKey(teenId)
  const [data, setData] = useState<TeenInvestments | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!teenId) return
    let live = true
    supabase.rpc('teen_investments', { p_teen: teenId }).then(({ data: d, error: e }) => {
      if (!live) return
      if (e) { setError(errorText(e)); return }
      const r = d as Record<string, unknown> & { funds: Record<string, unknown>[] }
      setError('')
      setData({
        value: n(r.value), put_in: n(r.put_in), growth: n(r.growth), growth_pct: n(r.growth_pct), first_bought: (r.first_bought as string) ?? null,
        funds: (r.funds ?? []).map((f) => ({
          ...(f as unknown as Fund),
          fee: n(f.fee), units: n(f.units), price: n(f.price), value: n(f.value), put_in: n(f.put_in), growth: n(f.growth),
          growth_pct: n(f.growth_pct), share_pct: n(f.share_pct),
          sources: ((f.sources as FundSource[] | null) ?? []).map((s) => ({ ...s, amount: n(s.amount) })),
        })),
      })
    })
    return () => { live = false }
  }, [teenId, key])
  return { data, error }
}

/** Whole months from a yyyy-mm-dd date to today. */
export function monthsSince(d: string | null, today = new Date().toISOString().slice(0, 10)) {
  if (!d) return 0
  const [y1, m1, d1] = d.split('-').map(Number)
  const [y2, m2, d2] = today.split('-').map(Number)
  return Math.max(0, (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0))
}
export const heldFor = (months: number) => (months < 1 ? 'less than a month' : `${months} month${months === 1 ? '' : 's'}`)

/**
 * Calm wording for a change (no red, no alarm): "Up $12.40 (3.1%) this year." or
 * "Down $14.00 (2.1%) this year — markets move around; you've held for 14 months."
 */
export function calmChange(change: number, base: number, phrase: string, months?: number) {
  const p = base > 0 ? Math.abs((change / base) * 100).toFixed(1) : '0.0'
  if (Math.abs(change) < 0.005) return `No change ${phrase}.`
  if (change > 0) return `Up ${money(change)} (${p}%) ${phrase}.`
  return `Down ${money(-change)} (${p}%) ${phrase} — markets move around${months != null ? `; you've held for ${heldFor(months)}` : ''}.`
}

/** "Added at your Level 2 milestone" / "From your steady plan" / "Your parent invested". */
export function sourceText(sources: FundSource[]) {
  const out: string[] = []
  const lv = sources.filter((s) => s.kind === 'milestone' && s.level != null).map((s) => s.level as number).sort((a, b) => a - b)
  if (lv.length) out.push(`Added at your Level ${lv.length > 1 ? `${lv.slice(0, -1).join(', ')} and ${lv[lv.length - 1]}` : lv[0]} milestone${lv.length > 1 ? 's' : ''}`)
  if (sources.some((s) => s.kind === 'steady')) out.push('From your steady plan')
  if (sources.some((s) => s.kind === 'now')) out.push('Your parent invested')
  return out.join(' · ')
}

/** Fee and risk in plain words. */
export function feeWords(fee: number) {
  return `${fee.toFixed(2)}% a year: about ${money(fee)} for every $100 invested, taken out of the fund each year.`
}
export const RISK_WORDS: Record<Fund['risk'], string> = {
  Lowest: 'Lowest risk: its value barely moves.',
  Lower: 'Lower risk: usually moves only a little.',
  Medium: 'Medium risk: goes up and down a fair bit over a year.',
  Higher: 'Higher risk: can rise or fall a lot in a year.',
  Highest: 'Highest risk: can swing a lot, sometimes quickly. Best held for many years.',
}
