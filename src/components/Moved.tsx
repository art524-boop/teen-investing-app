// Why the value moved: how each kind of fund did last month, in a sentence each. The garden's weather
// sheet and the teen's Money tab show the same list.
import { useState } from 'react'
import { useGarden } from '../lib/gardenData'
import { wxIconSVG, type MonthWeather } from '../lib/garden'
import { Sheet } from './rd'

export function MovedList({ list }: { list: MonthWeather['categories'] }) {
  return (
    <ul className="rows">
      {list.map((c) => (
        <li key={c.category} className="row-static">
          <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: `<svg width="26" height="26" viewBox="0 0 32 32">${wxIconSVG(c.weather)}</svg>` }} />
          <span className="grow"><b>{c.title}</b><span className="muted clamp2">{c.note}</span></span>
          {c.pct != null && <span className={c.pct >= 0 ? 'up' : 'down'}>{`${c.pct >= 0 ? '+' : '−'}${Math.abs(c.pct).toFixed(1)}%`}</span>}
        </li>
      ))}
    </ul>
  )
}

/** The link's own height, before it can be tapped. */
export const WhyMovedPlace = () => <span className="linkish" style={{ visibility: 'hidden', display: 'inline-block' }} aria-hidden="true">Why it moved</span>

/** "Why it moved": a link that opens the list, with the reminder that ups and downs are normal. */
export function WhyMoved({ teenId }: { teenId: string }) {
  const [open, setOpen] = useState(false)
  const g = useGarden(teenId, null)
  const wx = g.snap?.weather
  const list = wx?.categories
  // The month the figures are for, by name: "last month" would be wrong while a month is still running.
  const month = wx?.month ? new Intl.DateTimeFormat('en-AU', { month: 'long', timeZone: 'UTC' }).format(new Date(`${wx.month.slice(0, 7)}-15T00:00:00Z`)) : 'the last month'
  if (!g.snap && !g.error) return <WhyMovedPlace />
  if (!list?.length) return null
  return (
    <>
      <button type="button" className="linkish" id="why-moved" onClick={() => setOpen(true)}>Why it moved</button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Why it moved">
        <p>Prices change every trading day as people buy and sell. Falls are normal, but a fund may not recover. Here is how each kind of fund held did in {month}. The change “since start” counts what is held now, without past sales or fund payments.</p>
        <MovedList list={list} />
      </Sheet>
    </>
  )
}
