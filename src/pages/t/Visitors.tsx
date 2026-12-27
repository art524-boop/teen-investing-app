// Stage 13: Me → My garden → Garden visitors. Each milestone level brings a native animal to the
// garden. Arrived visitors show how they were earned; the rest wait as silhouettes with the level
// that brings them. Earned, never bought.
import { useFamily } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'
import { auDate, sydDay } from '../../lib/stats'
import { Flow, useBack } from '../../components/rd'
import { VISITOR_SVG } from '../../garden/art'
import { VISITORS } from '../../garden/visitors'
import { TeenLoading, useLevel, useMe } from './common'
import './visitors.css'

const Pic = ({ id, dim }: { id: string; dim?: boolean }) => {
  const a = VISITOR_SVG[id]
  return <span className={`vis-pic ${dim ? 'dim' : ''}`} aria-hidden="true"><svg viewBox={`${-a.w / 2} ${-a.h + 4} ${a.w} ${a.h}`} width="100%" height="100%" dangerouslySetInnerHTML={{ __html: a.svg }} /></span>
}

export default function MeVisitors() {
  const me = useMe()
  const fam = useFamily()
  const inv = useInvest()
  const back = useBack('/teen/me')
  const st = useLevel(me?.id ?? '')
  if (!me) return <TeenLoading />
  const loading = fam.loading || inv.loading
  const done = new Map(st.done.map((m) => [m.level, m]))
  const arrived = VISITORS.filter((v) => done.has(v.level))
  const next = VISITORS.find((v) => !done.has(v.level))
  return (
    <Flow side="teen" title="Garden visitors" onBack={back}>
      <p className="muted" style={{ marginTop: -6 }}>A new Australian animal comes to stay at each milestone. They're earned with credits from tasks, shout-outs and lessons — never bought.</p>
      {loading ? <div className="card vis-wait" aria-busy="true"><span className="sr-only">Loading visitors…</span></div> : <>
        <h2 className="sec" id="vis-here">{arrived.length ? `In your garden (${arrived.length} of ${VISITORS.length})` : 'No visitors yet'}</h2>
        {arrived.length ? (
          <ul className="rows card vis-list" aria-labelledby="vis-here">
            {arrived.map((v) => { const ms = done.get(v.level)!; return (
              <li key={v.id} className="row-static vis-row">
                <Pic id={v.id} />
                <span className="grow"><b>{v.name}</b>
                  <span className="muted small">Arrived at Milestone {v.level} — earned with {ms.credits_total} credits</span>
                  <span className="muted small">{ms.approved_at ? auDate(sydDay(ms.approved_at)) : ''}{ms.approved_at ? ' · ' : ''}{v.about}</span>
                </span>
              </li>
            ) })}
          </ul>
        ) : <p className="hint">Your first visitor, a {VISITORS[0].name.toLowerCase()}, arrives at Milestone 1.</p>}
        {next && <>
          <h2 className="sec" id="vis-next">Still to come</h2>
          <ul className="rows card vis-list" aria-labelledby="vis-next">
            {VISITORS.filter((v) => !done.has(v.level)).map((v) => (
              <li key={v.id} className="row-static vis-row">
                <Pic id={v.id} dim />
                <span className="grow"><b>Arrives at Milestone {v.level}</b>
                  <span className="muted small">{v === next ? (st.pending ? `Milestone ${st.pending.level} reached · waiting for ${fam.parentName} to approve` : `${Math.min(st.credits, st.z)} of ${st.z} credits to Milestone ${st.done.length + 1}`) : 'A surprise visitor'}</span>
                </span>
              </li>
            ))}
          </ul>
        </>}
        {!next && <p className="hint">Every visitor has arrived. Your plants keep growing with every milestone.</p>}
      </>}
      <p className="hint">Tap any animal in your garden for a money fact.</p>
    </Flow>
  )
}
