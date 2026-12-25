// "Down $39.42 (3.7%) since start" and "Prices as at Thu 24 Dec". One line for every total, so a loss is
// never called growth and every total says how old its prices are.
import { money, sydDate } from '../lib/invest'
import type { usePortfolio } from '../lib/portfolio'

/** The oldest price day among what's held: the honest date for the whole total. */
export const pricedOn = (holdings: { price_date?: string }[]) => holdings.reduce<string | undefined>((m, h) => (h.price_date && (!m || h.price_date < m) ? h.price_date : m), undefined)

export function SinceStart({ pf, date = true }: { pf: ReturnType<typeof usePortfolio>; date?: boolean }) {
  if (!pf.holdings.length) return <div className="since">Nothing invested yet</div>
  const day = pricedOn(pf.holdings), up = pf.growth >= 0
  return (
    <div className="since">
      <span className={up ? 'up' : 'down'}>{pf.growth === 0 ? 'No change' : `${up ? 'Up' : 'Down'} ${money(Math.abs(pf.growth))} (${(Math.abs(pf.pct) * 100).toFixed(1)}%)`}</span> since start
      {date && day && <span className="since-day">Prices as at {sydDate(day)}</span>}
    </div>
  )
}
