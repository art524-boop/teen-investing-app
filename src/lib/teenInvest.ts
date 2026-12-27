// Stage 7: what a teen sees about their own investments (teen_investments, value history, calm wording).
import { rpc, useCached } from './cache'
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
export interface TeenInvestments { funds: Fund[]; value: number; put_in: number; growth: number; growth_pct: number; first_bought: string | null; distributions: number; sales: { id: string; on: string; amount: number; note: string | null; fund: string | null }[] }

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
  const { data, error } = useCached(teenId ? `ti:${teenId}:${key}` : null, () =>
    rpc<Record<string, unknown> & { funds: Record<string, unknown>[] }>('teen_investments', { p_teen: teenId }).then((r): TeenInvestments => ({
        value: n(r.value), put_in: n(r.put_in), growth: n(r.growth), growth_pct: n(r.growth_pct), first_bought: (r.first_bought as string) ?? null, distributions: n(r.distributions), sales: ((r.sales as TeenInvestments['sales']) ?? []).map((s) => ({ ...s, amount: n(s.amount) })),
        funds: (r.funds ?? []).map((f) => ({
          ...(f as unknown as Fund),
          fee: n(f.fee), units: n(f.units), price: n(f.price), value: n(f.value), put_in: n(f.put_in), growth: n(f.growth),
          growth_pct: n(f.growth_pct), share_pct: n(f.share_pct),
          sources: ((f.sources as FundSource[] | null) ?? []).map((s) => ({ ...s, amount: n(s.amount) })),
        })),
      })))
  return { data: data ?? null, error }
}

/** "Invested at your Level 2 milestone" / "From your steady plan" / "Your parent invested". */
export function sourceText(sources: FundSource[]) {
  const out: string[] = []
  const lv = sources.filter((s) => s.kind === 'milestone' && s.level != null).map((s) => s.level as number).sort((a, b) => a - b)
  if (lv.length) out.push(`Invested at your Level ${lv.length > 1 ? `${lv.slice(0, -1).join(', ')} and ${lv[lv.length - 1]}` : lv[0]} milestone${lv.length > 1 ? 's' : ''}`)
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
  Highest: 'Highest risk: can swing a lot, sometimes quickly. A fall can take years to recover, or may not.',
}
