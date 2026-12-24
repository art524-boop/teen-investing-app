// Stage 13 (Part C5): where a teen's money came from — "Earned by you (milestones)",
// "Steady plan" and "Extras from <parent>" (Invest now). Worked out from the teen's
// units still held (units × the latest price for value, what they cost for money put in). The server
// works out which units are left after a sale, so the parts add up to the total.
import type { HeldSource } from './invest'

export type SourceKind = 'milestone' | 'steady' | 'now' | 'reinvest'
export interface SourcePart { kind: SourceKind; label: string; value: number; putIn: number }
export const SOURCE_ORDER: SourceKind[] = ['milestone', 'steady', 'now', 'reinvest']
/** Calm, distinct colours (no red or green: those read as loss or gain). */
export const SOURCE_COLOUR: Record<SourceKind, string> = { milestone: '#c99400', steady: '#2a8fa8', now: '#7b5cc4', reinvest: '#5f7a96' }

export function sourceLabel(kind: SourceKind, parent: string) {
  return kind === 'milestone' ? 'Earned by you (milestones)' : kind === 'steady' ? 'Steady plan' : kind === 'reinvest' ? 'Paid by your funds and reinvested' : `Extras from ${parent || 'your parent'}`
}

const c2 = (n: number) => Math.round(n * 100) / 100

/**
 * The split for one teen. `price(code)` is the latest price per fund; `only(code)` keeps some funds
 * (e.g. one plant's kind of fund). When `total` is given, the largest part takes any rounding cent
 * so the parts add up to exactly the total shown.
 */
export function splitBySource(held: HeldSource[], teenId: string, price: (code: string) => number, parent: string,
  opts: { only?: (code: string) => boolean; total?: number } = {}): SourcePart[] {
  const acc: Record<SourceKind, { value: number; putIn: number }> = { milestone: { value: 0, putIn: 0 }, steady: { value: 0, putIn: 0 }, now: { value: 0, putIn: 0 }, reinvest: { value: 0, putIn: 0 } }
  for (const h of held) {
    if (h.teen_id !== teenId || (opts.only && !opts.only(h.etf_code))) continue
    const k = h.kind as SourceKind
    if (!acc[k]) continue
    acc[k].value += h.units * price(h.etf_code)
    acc[k].putIn += h.cost
  }
  const parts = SOURCE_ORDER.map((kind) => ({ kind, label: sourceLabel(kind, parent), value: c2(acc[kind].value), putIn: c2(acc[kind].putIn) }))
    .filter((p) => p.kind !== 'reinvest' || p.putIn > 0)
  if (opts.total != null) {
    const sum = c2(parts.reduce((a, p) => a + p.value, 0))
    const diff = c2(opts.total - sum)
    const big = parts.reduce((a, p) => (p.value > a.value ? p : a), parts[0])
    if (diff && Math.abs(diff) <= 0.05 && big.value > 0) big.value = c2(big.value + diff)
  }
  return parts
}
