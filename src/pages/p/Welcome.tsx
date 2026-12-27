// The first log-in: three steps, one of them now and the rest whenever it suits. Nothing opens by
// itself and nothing brings a parent back here once they have looked around.
import { useState } from 'react'
import { Link } from '../../lib/router'
import { useAuth } from '../../lib/auth'
import { useFamily } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'
import { Disclaimer, Icon } from '../../components/rd'
import { useStartTour } from '../../tour/Tour'
import { CourseList } from '../learn/Learn'
import { useLearner } from '../learn/common'
import { PShell } from './common'
import { WAY_WORDS } from './Ways'
import { WayPic } from '../../art/WayPic'
import './home.css'

const get = (k: string) => { try { return localStorage.getItem(k) === '1' } catch { return false } }
const put = (k: string) => { try { localStorage.setItem(k, '1') } catch { /* private mode */ } }

interface StepRow { k: string; t: string; d: string; time: string; to: string; go: string; done: boolean }
function useSteps(): StepRow[] {
  const fam = useFamily()
  const inv = useInvest()
  const together = fam.parentLessons.length > 0 || fam.progress.some((p) => p.passed_at)
  return [
    { k: 'teen', t: 'Add your teen', d: 'Pick a nickname and an animal. You get a code for their phone.', time: 'About 2 minutes', to: '/parent/add-teen', go: 'Add your teen', done: fam.teens.length > 0 },
    { k: 'lesson', t: 'Do the first lesson together', d: 'Sit side by side and guess what $1,000 could become.', time: 'About 12 minutes', to: '/parent/learn/l/c1-curve', go: 'Start the lesson', done: together },
    { k: 'ways', t: 'Choose how you’ll invest', d: 'A steady plan, milestones, invest now, or a mix. Nothing is bought until you say so.', time: 'Whenever you’re ready', to: '/parent/invest/ways', go: 'See the three ways', done: inv.plans.some((p) => p.active && Object.keys(p.etf_split ?? {}).length > 0) || inv.orders.some((o) => o.status !== 'cancelled') },
  ]
}
const List = ({ steps }: { steps: StepRow[] }) => {
  const next = steps.find((s) => !s.done)
  return (
    <ol className="steps3">
      {steps.map((s, i) => (
        <li key={s.k} className={s.done ? 'done' : next === s ? 'next' : ''}>
          <span className="n" aria-hidden="true">{s.done ? <Icon n="check" size={16} /> : i + 1}</span>
          <span className="grow"><b>{s.t}{s.done && <span className="sr-only"> (done)</span>}</b>{!s.done && <><span>{s.d}</span><small>{s.time}</small></>}</span>
        </li>
      ))}
    </ol>
  )
}

/** Before there is a teen: the welcome, then (after "Look around first") a Home that explains itself. */
export function Welcome() {
  const fam = useFamily()
  const { session } = useAuth()
  const key = `looked-around:${session?.user.id ?? ''}`
  const [around, setAround] = useState(() => get(key))
  const steps = useSteps()
  const me = useLearner()
  const showMe = useStartTour('parent')
  if (!around) return (
    <PShell title={`Welcome, ${fam.parentName || 'there'}`}>
      <div className="welcome">
        <p className="lead-in">Three steps and your family is ready. Do the first one now and the rest when it suits you.</p>
        <section className="card" aria-label="Three steps"><List steps={steps} /></section>
        <Link className="b pri wide" id="welcome-add" to="/parent/add-teen">Add your teen</Link>
        <button type="button" className="b ghost wide" id="look-around" onClick={() => { put(key); setAround(true); window.scrollTo(0, 0) }}>Look around first</button>
      </div>
    </PShell>
  )
  return (
    <PShell title={`Hi ${fam.parentName || 'there'}`}>
      <section className="card first-up"><div className="wait-l">When you’re ready</div><h2>Add your teen</h2><p>A nickname and an animal is all it takes. You get a code for their phone.</p><Link className="b pri wide" id="welcome-add" to="/parent/add-teen" style={{ marginTop: 12 }}>Add your teen</Link></section>
      <h2 className="sec">Three ways to invest</h2>
      <ul className="rows card ways" id="home-ways">
        {([['steady', 'Steady plan', '/parent/invest/ways'], ['milestones', 'Milestones', '/parent/invest/ways'], ['now', 'Invest now', '/parent/invest/funds']] as const).map(([k, t, to]) => <li key={k}><Link className="row-link" to={to}><WayPic way={k} /><span className="grow"><b>{t}</b><span className="muted">{WAY_WORDS[k].line}</span></span><Icon n="chev" size={18} /></Link></li>)}
      </ul>
      <CourseList me={me} heading="What your teen will learn. Try any of it." />
      <button type="button" className="b wide" id="show-me" onClick={() => showMe(0, false)}>Show me around the app</button>
      <Disclaimer />
    </PShell>
  )
}

/** On Home once there is a teen: what is left of the three steps, until done or hidden. New families only. */
export function StepsCard() {
  const fam = useFamily()
  const inv = useInvest()
  const steps = useSteps()
  const key = `steps-hidden:${fam.teens[0]?.id ?? ''}`
  const [gone, setGone] = useState(() => get(key))
  const first = [...fam.teens].sort((a, b) => a.created_at.localeCompare(b.created_at))[0]
  const next = steps.find((s) => !s.done)
  if (fam.isDemo || gone || !next || !first || inv.loading || Date.now() - Date.parse(first.created_at) > 30 * 864e5) return null
  return (
    <section className="card" id="steps-card" aria-labelledby="steps-h">
      <h2 id="steps-h" className="h3" style={{ marginTop: 0 }}>{steps.filter((s) => s.done).length} of 3 steps done</h2>
      <List steps={steps} />
      <Link className="b wide" id="steps-next" to={next.to}>{next.go}</Link>
      <button type="button" className="more-btn" onClick={() => { put(key); setGone(true) }}>Hide this</button>
    </section>
  )
}
