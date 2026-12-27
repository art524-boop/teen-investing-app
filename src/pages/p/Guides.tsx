// Short guides for parents, under Help: there when someone wants one, never put in front of them.
import '../learn/course.css'
import { Link, Navigate, useParams } from '../../lib/router'
import { GUIDES, guideById, minutes } from '../../courses/guides'
import { Flow, Icon, useBack } from '../../components/rd'

export function GuideList() {
  return (
    <>
      <h2 className="sec">Short guides for parents</h2>
      <ul className="rows card" id="guides">{GUIDES.map((g) => <li key={g.id}><Link className="row-link" to={`/parent/help/guide/${g.id}`}><span className="grow"><b className="norm">{g.title}</b><span className="muted one">{minutes(g)} {minutes(g) === 1 ? 'minute' : 'minutes'}</span></span><Icon n="chev" size={18} /></Link></li>)}</ul>
    </>
  )
}
export default function GuidePage() {
  const { id } = useParams()
  const back = useBack('/help')
  const g = guideById(id)
  if (!g) return <Navigate to="/help" replace />
  return (
    <Flow side="parent" title={g.title} onBack={back}>
      <p className="lead-in">{g.lead}</p>
      <article className="guide">{g.parts.map((x) => <section key={x.h}><h2>{x.h}</h2>{x.p?.map((p) => <p key={p}>{p}</p>)}{x.li && <ul>{x.li.map((l) => <li key={l}>{l}</li>)}</ul>}</section>)}</article>
      <p className="hint">General information only, not financial advice.</p>
    </Flow>
  )
}
