// The parent's Home, at a glance and in the order a parent needs it: what is waiting for them, the money,
// how their teen is going, how the money is invested, and the garden.
import { SinceStart } from '../../components/SinceStart'
import { Suspense, lazy, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Link, useSearchParams } from '../../lib/router'
import { useFamily, type TeenLite } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'
import { money, sydDate, whole } from '../../lib/invest'
import { useGarden } from '../../lib/gardenData'
import { lastWeek, plural, sydDay, sydWeek, teenLevel, weekStats } from '../../lib/stats'
import { Cols, Disclaimer, Icon, LoadProblem } from '../../components/rd'
import { Spinner } from '../../components/ui'
import { asksDetails, useAccount } from '../../lib/account'
import { rpc, useCached } from '../../lib/cache'
import { isScenario, lessonTitle, stepById } from '../../courses/index'
import { Talks } from './Progress'
import { DocsNote } from './Documents'
import { NewOwner, type Handover } from './OwnName'
import { LessonCard, TaskCard } from './approve'
import { StepsCard, Welcome } from './Welcome'
import { WayRows } from './Ways'
import { PShell, TeenBar, usePortfolio, useTeen } from './common'

/* ------------------------------------------------------------------ Stage 14: finish setting up */

/** Shown until account opening is complete (families from before Stage 14 included). It changes
 *  nothing else: tasks, learning and investing keep working while it's showing. */
function FinishCard() {
  const fam = useFamily()
  const { acct } = useAccount()
  if (!acct || !asksDetails(acct) || acct.demo || acct.complete || !fam.teens.length) return null
  const started = !acct.missing.includes('you')
  return (
    <section className="card gold" id="finish-card" aria-labelledby="finish-h">
      <h2 id="finish-h" className="h3" style={{ marginTop: 0 }}>Finish setting up your account</h2>
      <p className="muted" style={{ margin: '4px 0 10px' }}>{started ? 'A few steps are left' : 'Add your details and your teen’s'} so money can move in and out of {fam.teens.length === 1 ? `${fam.teens[0].nickname}'s account` : 'your teens’ accounts'}. It takes about 5 minutes.</p>
      <Link className="b pri wide" to="/parent/open" id="finish-go">{started ? 'Continue' : 'Start'}</Link>
    </section>
  )
}

/* ------------------------------------------------------------------ Home */

export default function ParentHome() {
  const fam = useFamily()
  const inv = useInvest()
  const teen = useTeen()
  if (fam.loading || inv.loading) return <PShell title={`Hi ${fam.parentName || 'there'}`}><Spinner /></PShell>
  if (inv.error && !inv.loaded) return <PShell title={`Hi ${fam.parentName || 'there'}`}><LoadProblem retry={inv.reload} /></PShell>
  if (!teen) return <NoTeen />
  return <HomeBody teen={teen} />
}

/** No teen yet: a new family, or a young adult whose account is on its way into their own name. */
function NoTeen() {
  const fam = useFamily()
  const [tick, setTick] = useState(0)
  useEffect(() => { const t = window.setInterval(() => { if (!document.hidden) setTick((x) => x + 1) }, 20_000); return () => window.clearInterval(t) }, [])
  const { data: own, error } = useCached(`own-name:${tick}`, async () => {
    const { data, error: e } = await supabase.from('families').select('own_name').maybeSingle()
    if (e) throw e
    return data?.own_name ? rpc<Handover>('handover_state') : null
  })
  const moved = own?.status === 'done'
  const reload = fam.reload
  useEffect(() => { if (moved) void reload() }, [moved, reload])
  if (own) return <PShell title={`Hi ${fam.parentName || 'there'}`}><NewOwner h={own} reload={() => setTick((x) => x + 1)} /></PShell>
  if (own === undefined && !error) return <PShell title={`Hi ${fam.parentName || 'there'}`}><Spinner /></PShell>
  return <Welcome />
}

interface Need { to: string; icon: string; title: string; sub: string; cta?: string }

/** The one thing at the top: the first item in full, with its buttons; the rest behind "See all". */
function Waiting({ teen }: { teen: TeenLite }) {
  const fam = useFamily()
  const inv = useInvest()
  const [all, setAll] = useState(false)
  const many = fam.teens.length > 1
  const name = (id: string) => fam.teens.find((t) => t.id === id)?.nickname ?? 'Your teen'
  const subs = fam.submissions.filter((s) => s.decision === 'pending').sort((a, b) => a.submitted_at.localeCompare(b.submitted_at))
  const passes = fam.progress.filter((p) => p.credit_status === 'pending')
  const ideas = fam.ideas.filter((x) => x.status === 'pending').length + fam.shoutouts.filter((x) => x.status === 'pending').length
  const needs: Need[] = []
  for (const t of fam.teens) {
    const s = teenLevel(t.id, fam.balances[t.id] ?? 0, inv.plans, inv.milestones)
    if (s.pending || s.reached) needs.push({ to: `/parent/invest/milestone?teen=${t.id}`, icon: 'star', title: `${t.nickname} reached Milestone ${s.pending?.level ?? s.level}`, sub: `Say yes, and ${whole(s.pending?.amount ?? s.z)} is invested from the cash account.`, cta: 'Review' })
  }
  if (ideas) needs.push({ to: '/parent/tasks?s=ideas', icon: 'bell', title: plural(ideas, 'idea or shout-out', 'ideas and shout-outs'), sub: many ? 'From your teens' : `From ${teen.nickname}`, cta: 'Have a look' })
  for (const t of fam.teens) {
    const who = many ? `${t.nickname}: ` : ''
    // An order that didn't go through stays here for a week, or until it's tried again.
    const lost = inv.orders.find((o) => o.teen_id === t.id && o.status === 'rejected' && !inv.orders.some((x) => x.retry_of === o.id) && Date.now() - new Date(o.placed_at).getTime() < 7 * 864e5)
    if (lost) needs.push({ to: `/parent/invest/orders?teen=${t.id}`, icon: 'clock', title: `${who}an order didn’t go through`, sub: 'The money is back in the cash account.' })
    const plan = inv.plans.find((p) => p.teen_id === t.id && p.kind === 'steady')
    if (plan?.active && plan.retry_on) needs.push({ to: '/parent/invest/steady', icon: 'repeat', title: `${who}a steady plan payment didn’t go through`, sub: `We’ll try once more on ${sydDate(plan.retry_on)}.` })
    else if (plan?.paused_reason === 'needs_bank') needs.push({ to: '/parent/invest/steady', icon: 'repeat', title: `${who}the steady plan needs a bank account`, sub: 'Add one and the plan carries on.' })
    else if (plan && !plan.active && plan.paused_reason && !['closing', 'needs_documents', 'own_name'].includes(plan.paused_reason)) needs.push({ to: '/parent/invest/steady', icon: 'repeat', title: `${who}the steady plan is paused`, sub: 'See why, and start it again.' })
  }
  for (const t of fam.teens) if (!t.username) needs.push({ to: '/parent/teens', icon: 'bell', title: `${t.nickname} hasn’t joined yet`, sub: 'Share the invite code, and they can join on their own phone.', cta: 'See the code' })
  const total = subs.length + passes.length + needs.length
  if (!total) return null
  const [first, ...rest] = subs.length || passes.length ? [null, ...needs] : needs
  const more = total - 1
  const queued = Math.max(0, subs.length + passes.length - 1)
  return (
    <section aria-label="Waiting for you" id="waiting-for-you">
      {subs.length ? <TaskCard sub={subs[0]} home key={subs[0].id} /> : passes.length ? <LessonCard prog={passes[0]} home key={`${passes[0].teen_id}${passes[0].module_id}`} /> : first && (
        <article className="card task-card first-up"><div className="wait-l">Waiting for you</div><h2>{first.title}</h2><p>{first.sub}</p><Link className="b pri wide" to={first.to} style={{ marginTop: 12 }}>{first.cta ?? 'Have a look'}</Link></article>
      )}
      {more > 0 && !all && <button type="button" className="more-btn" id="see-all" onClick={() => setAll(true)}>See all {total}</button>}
      {more > 0 && all && (
        <ul className="rows card" id="waiting-rest">
          {queued > 0 && <li><Link to="/parent/tasks?s=approve" className="row-link"><span className="ri"><Icon n="approve" size={20} /></span><span className="grow"><b>{queued} more to approve</b><span className="muted one">{[...subs.slice(1).map((s) => `${many ? `${name(s.teen_id)}: ` : ''}${fam.tasks.find((t) => t.id === s.task_id)?.title ?? 'Task'}`), ...(subs.length ? passes : passes.slice(1)).map((p) => stepById(p.module_id)?.title ?? 'Lesson')].join(', ')}</span></span><Icon n="chev" size={18} /></Link></li>}
          {rest.map((n) => n && <li key={n.title}><Link to={n.to} className="row-link"><span className="ri"><Icon n={n.icon} size={20} /></span><span className="grow"><b>{n.title}</b><span className="muted one">{n.sub}</span></span><Icon n="chev" size={18} /></Link></li>)}
        </ul>
      )}
    </section>
  )
}

function HomeBody({ teen }: { teen: TeenLite }) {
  const fam = useFamily()
  const inv = useInvest()
  const pf = usePortfolio(teen.id)
  const w = inv.wallets[teen.id]
  const nm = teen.nickname
  return (
    <PShell title={`Hi ${fam.parentName || 'there'}`}>
      <Cols side={<>
        <h2 className="sec">How {nm}’s money is invested</h2>
        <WayRows teen={teen} />
        <GardenCard teen={teen} />
      </>}>
      <TeenBar teen={teen} plain />
      <DocsNote />
      <FinishCard />
      <Waiting teen={teen} />
      <StepsCard />
      <Link className="hero" to="/parent/invest" id="home-total">
        <div className="lbl">{nm}’s investments</div>
        <div className="big">{money(pf.value)}</div>
        <SinceStart pf={pf} />
        {pf.holdings.length > 0 && pf.growth < 0 && <span className="since">Falls are normal.</span>}
        <div className="hero-figs"><span><b>{money(pf.put)}</b> put in</span><span><b>{money(w?.free_cash ?? 0)}</b> in the cash account</span></div>
        <Icon n="chev" size={18} />
      </Link>
      <Going teen={teen} />
      <WeeklyCard teen={teen} />
      </Cols>
      <Disclaimer />
    </PShell>
  )
}

/** How the teen is going, at a glance: this week, the way to the next milestone, and what they learned last. */
function Going({ teen }: { teen: TeenLite }) {
  const fam = useFamily()
  const inv = useInvest()
  const nm = teen.nickname
  const all = { ledger: fam.ledger, submissions: fam.submissions, orders: inv.orders, progress: fam.progress }
  const wk = weekStats(teen.id, all), none = (w: typeof wk) => !w.credits && !w.tasks && !w.lessons
  // A week starts empty: until something is finished in it, last week's numbers stay up.
  const early = none(wk), did = early ? weekStats(teen.id, all, lastWeek()) : wk
  const st = teenLevel(teen.id, fam.balances[teen.id] ?? 0, inv.plans, inv.milestones), have = Math.min(st.credits, st.z)
  const last = fam.progress.filter((p) => p.teen_id === teen.id && p.passed_at && !isScenario(p.module_id)).sort((a, b) => b.passed_at!.localeCompare(a.passed_at!))[0]
  const said = fam.talks.filter((t) => t.teen_id === teen.id).slice(0, 1)
  return (
    <section className="card" aria-labelledby="wk" id="going">
      <h2 id="wk" className="h3" style={{ marginTop: 0 }}>How {nm} is going</h2>
      {none(did) ? <p className="wk-none">No tasks or lessons finished {sydDay(teen.created_at) >= sydWeek(lastWeek()).from ? 'yet' : 'this week or last'}.</p> : <><p className="muted small wk-l">{early ? 'Last week. Nothing finished yet this week.' : 'This week'}</p><div className="stats3">
        <div><b>+{did.credits}</b><span>credits earned</span></div>
        <div><b>{did.tasks}</b><span>{did.tasks === 1 ? 'task' : 'tasks'} approved</span></div>
        <div><b>{did.lessons}</b><span>{did.lessons === 1 ? 'lesson' : 'lessons'} passed</span></div>
      </div></>}
      {(wk.invested > 0 || wk.waitingCount > 0) && <p className="small wk-l">{[wk.invested > 0 && `${money(wk.invested)} invested this week`, wk.waitingCount > 0 && `${money(wk.waiting)} waiting for the market`].filter(Boolean).join(', ')}</p>}
      {!st.pending && <div className="to-next"><span>{have} of {st.z} credits to Milestone {st.done.length + 1}</span><div className="bar" aria-hidden="true"><span style={{ width: `${st.z ? (have / st.z) * 100 : 0}%` }} /></div></div>}
      {last && <p className="learned">Learned last: <b>{lessonTitle(last.module_id)}</b></p>}
      {said.length > 0 && <Talks talks={said} name={nm} />}
      <Link className="b wide" id="see-going" to="/parent/progress">See more</Link>
    </section>
  )
}

const GardenStill = lazy(() => import('../../garden/GardenStill'))
function GardenCard({ teen }: { teen: TeenLite }) {
  const g = useGarden(teen.id, null)
  const plants = g.snap?.state.plants.length ?? 0
  return (
    <Link className="card garden-card" to={`/parent/teen-view/${teen.id}`}>
      <Suspense fallback={<div className="garden small still-wait" />}><GardenStill teen={teen} label={`${teen.nickname}'s garden${g.snap ? `: ${plants ? plural(plants, 'plant') : 'nothing planted yet'}` : ''}`} /></Suspense>
      <div className="row"><span><b>Visit {teen.nickname}’s garden</b></span><Icon n="chev" size={18} /></div>
    </Link>
  )
}

/* ------------------------------------------------------------------ Sunday weekly summary */

interface Weekly { week_start?: string; live?: boolean; starter?: string; teens: { teen_id: string; nickname: string; credits: number; tasks: number; lessons: number; planted: number; levels: number }[] }
const weeklyKey = (wk: string) => `weekly-seen:${wk}`

/** The summary made on Sunday at 6 pm (Sydney): what each teen did, plus one thing to talk about.
 *  Shows until the parent taps "Got it" (or always when opened from the notification). */
function WeeklyCard({ teen }: { teen: TeenLite }) {
  const { sideBySide } = useFamily()
  const [who, setWho] = useState('')
  const [params] = useSearchParams()
  const forced = params.get('weekly') === '1'
  const [w, setW] = useState<Weekly | null>(null)
  const [gone, setGone] = useState(false)
  useEffect(() => setWho(''), [teen.id])
  useEffect(() => {
    let live = true
    void supabase.rpc('weekly_summary').then(({ data }) => { if (live && data && !(data as Weekly).live) setW(data as Weekly) })
    return () => { live = false }
  }, [])
  if (!w?.week_start || gone) return null
  const k = weeklyKey(w.week_start)
  let seen = false
  try { seen = localStorage.getItem(k) === '1' } catch { /* private mode */ }
  if (seen && !forced) return null
  const hide = () => { try { localStorage.setItem(k, '1') } catch { /* private mode */ } setGone(true) }
  // One teen at a time unless the parent chose side by side.
  const one = !sideBySide && w.teens.length > 1 ? (w.teens.find((t) => t.teen_id === (who || teen.id)) ?? w.teens[0]) : null
  return (
    <section className="card weekly" aria-labelledby="weekly-h" id="weekly-card">
      <div className="row"><h2 id="weekly-h" className="h3">Your week</h2><span className="muted">Sunday summary</span></div>
      {one && <div className="chipsx" role="group" aria-label="Teen">{w.teens.map((t) => <button key={t.teen_id} type="button" aria-pressed={t.teen_id === one.teen_id} onClick={() => setWho(t.teen_id)}>{t.nickname}</button>)}</div>}
      <ul className="weekly-teens">
        {(one ? [one] : w.teens).map((t) => (
          <li key={t.teen_id}><b>{t.nickname}</b>: +{t.credits} credits · {plural(t.tasks, 'task')} · {plural(t.lessons, 'lesson')}{t.levels > 0 ? ` · ${plural(t.levels, 'milestone')} reached` : ''}{t.planted > 0 ? ` · ${money(t.planted)} invested` : ''}</li>
        ))}
      </ul>
      {w.starter && <p className="starter"><Icon n="bell" size={16} /> <span><b>Talk about it:</b> {w.starter}</span></p>}
      <button type="button" className="b sm" onClick={hide}>Got it</button>
    </section>
  )
}
