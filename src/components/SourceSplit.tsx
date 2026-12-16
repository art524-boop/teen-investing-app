// Stage 13 (Part C5): the teen's money split by where it came from. Used on the Money tab and in
// each plant's "How it was fed" (kept apart from plant13 so the garden loads only this).
import { money } from '../lib/invest'
import { SOURCE_COLOUR, type SourcePart } from '../lib/sources'
import './plant13.css'

/* ------------------------------------------------------------------ where the money came from (teen) */

/** The total split by source: a bar and one row per source (value now, and money put in). */
export function SourceSplit({ parts, title = 'Where your money came from', id = 'money-sources', compact = false, loading = false }: {
  parts: SourcePart[]; title?: string; id?: string; compact?: boolean
  /** Grey lines in the same places and heights as the three rows, while the numbers load. */
  loading?: boolean
}) {
  if (loading) return (
    <section className="card sources" id={id} aria-hidden="true">
      <h2 className="h3" style={{ margin: 0 }}>{title}</h2>
      <div className="srcbar skel" />
      <ul>{['Earned by you (milestones)', 'Steady plan', 'Extras from'].map((label) => (
        <li key={label}><span className="srcsw skel" /><span className="grow">{label}{label === 'Extras from' && <> <span className="skel in" style={{ width: 48 }} /></>}</span>
          <span className="num"><b><span className="skel in" style={{ width: 64 }} /></b><span className="muted"><span className="skel in" style={{ width: 84 }} /></span></span></li>
      ))}</ul>
    </section>
  )
  const total = parts.reduce((a, p) => a + p.value, 0)
  const hid = `${id}-h`
  const rows = (
    <>
      {total > 0 && <div className="srcbar" role="img" aria-label={`${title}: ${parts.filter((p) => p.value > 0).map((p) => `${p.label} ${Math.round((p.value / total) * 100)}%`).join(', ')}`}>
        {parts.filter((p) => p.value > 0).map((p) => <span key={p.kind} style={{ width: `${(p.value / total) * 100}%`, background: SOURCE_COLOUR[p.kind] }} />)}
      </div>}
      <ul>
        {parts.map((p) => (
          <li key={p.kind} data-source={p.kind}>
            <span className="srcsw" style={{ background: SOURCE_COLOUR[p.kind] }} aria-hidden="true" />
            <span className="grow">{p.label}</span>
            <span className="num"><b>{money(p.value)}</b><span className="muted">put in {money(p.putIn)}</span></span>
          </li>
        ))}
      </ul>
    </>
  )
  if (compact) return <div className="sources ps-split" id={id} aria-label={title} role="group">{rows}</div>
  return (
    <section className="card sources" id={id} data-tour="money-sources" aria-labelledby={hid}>
      <h2 className="h3" id={hid} style={{ margin: 0 }}>{title}</h2>
      {rows}
      {total <= 0 && <p className="hint" style={{ marginBottom: 0 }}>Nothing yet. Your first milestone plants the first fund.</p>}
    </section>
  )
}
