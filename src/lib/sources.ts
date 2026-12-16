// Stage 13 (Part C5): where a teen's practice money came from — "Earned by you (milestones)",
// "Steady plan" and "Extras from <parent>" (Invest now). Worked out from the teen's own filled
// orders (units × the latest price for value, amounts for money put in), the same lines the
// holdings are calculated from, so the three parts add up to the total.
import type { Order } from './invest'

export type SourceKind = 'milestone' | 'steady' | 'now'
export interface SourcePart { kind: SourceKind; label: string; value: number; putIn: number }
export const SOURCE_ORDER: SourceKind[] = ['milestone', 'steady', 'now']
/** Calm, distinct colours (no red or green: those read as loss or gain). */
export const SOURCE_COLOUR: Record<SourceKind, string> = { milestone: '#c99400', steady: '#2a8fa8', now: '#7b5cc4' }

export function sourceLabel(kind: SourceKind, parent: string) {
  return kind === 'milestone' ? 'Earned by you (milestones)' : kind === 'steady' ? 'Steady plan' : `Extras from ${parent || 'your parent'}`
}

const c2 = (n: number) => Math.round(n * 100) / 100

/**
 * The split for one teen. `price(code)` is the latest price per fund; `only(code)` keeps some funds
 * (e.g. one plant's kind of fund). When `total` is given, the largest part takes any rounding cent
 * so the parts add up to exactly the total shown.
 */
export function splitBySource(orders: Order[], teenId: string, price: (code: string) => number, parent: string,
  opts: { only?: (code: string) => boolean; total?: number } = {}): SourcePart[] {
  const acc: Record<SourceKind, { value: number; putIn: number }> = { milestone: { value: 0, putIn: 0 }, steady: { value: 0, putIn: 0 }, now: { value: 0, putIn: 0 } }
  for (const o of orders) {
    if (o.teen_id !== teenId || o.status !== 'filled') continue
    for (const l of o.lines) {
      if (opts.only && !opts.only(l.etf_code)) continue
      acc[o.kind].value += Number(l.units ?? 0) * price(l.etf_code)
      acc[o.kind].putIn += Number(l.amount)
    }
  }
  const parts = SOURCE_ORDER.map((kind) => ({ kind, label: sourceLabel(kind, parent), value: c2(acc[kind].value), putIn: c2(acc[kind].putIn) }))
  if (opts.total != null) {
    const sum = c2(parts.reduce((a, p) => a + p.value, 0))
    const diff = c2(opts.total - sum)
    const big = parts.reduce((a, p) => (p.value > a.value ? p : a), parts[0])
    if (diff && Math.abs(diff) <= 0.05 && big.value > 0) big.value = c2(big.value + diff)
  }
  return parts
}
