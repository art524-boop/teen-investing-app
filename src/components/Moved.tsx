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

/** "Why it moved": a link that opens the list, with the reminder that ups and downs are normal. */
export function WhyMoved({ teenId }: { teenId: string }) {
  const [open, setOpen] = useState(false)
  const list = useGarden(teenId, null).snap?.weather.categories
  if (!list?.length) return null
  return (
    <>
      <button type="button" className="linkish" id="why-moved" onClick={() => setOpen(true)}>Why it moved</button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Why it moved">
        <p>Prices change every trading day as people buy and sell. Falls are normal, and nothing is lost for good unless it’s sold for less. Here is how each kind of fund you hold did last month.</p>
        <MovedList list={list} />
      </Sheet>
    </>
  )
}
