import { SinceStart } from '../../components/SinceStart'
import { useMemo, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Link, useSearchParams } from '../../lib/router'
import { useAuth } from '../../lib/auth'
import { useFamily, type TeenLite } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'
import { isOpenOrder, money, sydDate, sydDayTime, whole } from '../../lib/invest'
import { useGarden } from '../../lib/gardenData'
import { plural, teenLevel, weekStats } from '../../lib/stats'
import { Cols, GardenPic, Icon, LoadProblem, Spark } from '../../components/rd'
import { Spinner } from '../../components/ui'
import { loadServerTour, readTour, useTour } from '../../tour/store'
import { useStartTour } from '../../tour/Tour'
import { TOURS } from '../../tour/tours'
import { useAccount } from '../../lib/account'
import { rpc, useCached } from '../../lib/cache'
import { DocsNote } from './Documents'
import { NewOwner, type Handover } from './OwnName'
import { AddMoneySheet, PShell, TeenBar, usePortfolio, usePortfolioHistory, useTeen } from './common'

/* ------------------------------------------------------------------ getting started (until done) */

const doneKey = (fam: string) => `checklist-done:${fam}`
function useChecklist() {
  const fam = useFamily()
  const inv = useInvest()
  const { familyId } = useAuth()
  const remembered = (() => { try { return localStorage.getItem(doneKey(familyId ?? '')) === '1' } catch { return false } })()
  // New teens come with starter tasks made at the same moment; tasks added later are the parent's own.
  const own = fam.tasks.filter((t) => {
    const teen = fam.teens.find((x) => x.id === t.teen_id)
    return !!teen && new Date(t.created_at).getTime() - new Date(teen.created_at).getTime() > 2000
  }).length
  const approved = fam.submissions.filter((s) => s.decision === 'approved').length
  const { session } = useAuth()
  const uid = session?.user.id
  const tour = useTour(uid)
  // A new phone doesn't know the tour was finished on another one, so ask before showing the six steps.
  const [asked, setAsked] = useState(() => !!readTour(uid))
  useEffect(() => { if (!asked && uid) void loadServerTour(uid).finally(() => setAsked(true)) }, [asked, uid])
  const teenName = fam.teens[0]?.nickname ?? 'your teen'
  // Stage 12: six steps, the same as the guided tour; each has "Show me".
  const steps = [
    { k: 'teen', t: 'Add your teen', d: 'Nickname, avatar and an invite code — no email needed', to: '/parent/add-teen', done: fam.teens.length > 0 },
    { k: 'task', t: 'Add a first task', d: 'Templates make it quick', to: '/parent/tasks/new', done: own >= 1 || approved >= 1 },
    { k: 'milestone', t: 'Set the milestone', d: 'How much each level invests (from $100)', to: '/parent/invest/milestones', done: inv.plans.some((p) => p.kind === 'milestone' && Object.keys(p.etf_split ?? {}).length > 0) },
    { k: 'money', t: 'Add money', d: 'By PayTo or bank transfer', to: '/parent/invest?add=1', done: Object.values(inv.wallets).some((w) => w.free_cash + w.steady_cash > 0) || inv.orders.length > 0 },
    { k: 'invest', t: 'Try an investment', d: 'Pick a fund and plant the first seed', to: '/parent/invest/funds', done: inv.orders.some((o) => o.status !== 'cancelled') },
    { k: 'visit', t: 'See what your teen sees', d: `Visit ${teenName}'s garden`, to: fam.teens[0] ? `/parent/teen-view/${fam.teens[0].id}` : '/parent/add-teen', done: !!tour?.seen.includes('visit') || tour?.status === 'finished' },
  ]
  const n = steps.filter((s) => s.done).length
  const show = !fam.isDemo && !remembered && asked && n < steps.length && tour?.status !== 'finished'
  if (!fam.loading && !inv.loading && n === steps.length && !remembered) { try { localStorage.setItem(doneKey(familyId ?? ''), '1') } catch { /* private mode */ } }
  return { steps, n, show, hide: () => { try { localStorage.setItem(doneKey(familyId ?? ''), '1') } catch { /* private mode */ } } }
}

function ChecklistHome({ c, onHide }: { c: ReturnType<typeof useChecklist>; onHide: () => void }) {
  const fam = useFamily()
  const next = c.steps.find((s) => !s.done)
  const showMe = useStartTour('parent')
  const N = c.steps.length
  return (
    <PShell title={`Welcome, ${fam.parentName || 'there'}`} sub="Six steps to get your family started">
      <section className="card" id="setup-checklist" aria-labelledby="setup-h">
        <div className="row"><h2 id="setup-h" className="h3" style={{ margin: 0 }}>{c.n} of {N} done</h2><span className="muted">About 5 minutes</span></div>
        <div className="bar" role="progressbar" aria-label="Getting started" aria-valuemin={0} aria-valuemax={N} aria-valuenow={c.n}><span style={{ width: `${(c.n / N) * 100}%` }} /></div>
      </section>
      <FinishCard />
      <ol className="checklist">
        {c.steps.map((s, i) => (
          <li key={s.k} className={s.done ? 'done' : next?.k === s.k ? 'next' : ''}>
            <span className="num" aria-hidden="true">{s.done ? <Icon n="check" size={16} /> : i + 1}</span>
            <span className="grow"><b>{s.t}</b>{s.done && <span className="sr-only"> (done)</span>}<span className="muted one">{s.done ? 'Done' : s.d}</span></span>
            {!s.done && <button type="button" className={`b sm ${next?.k === s.k ? 'pri' : ''}`} onClick={() => showMe(Math.max(0, TOURS.parent.findIndex((x) => x.key === s.k)), false)} aria-label={`Show me: ${s.t}`} data-tour={`show-${s.k}`}>Show me</button>}
          </li>
        ))}
      </ol>
      <p className="hint">“Show me” walks you through each step on the real screens. Home shows your teen's investments once these are done; you can take the tour again any time from Help.</p>
      {fam.teens.length > 0 && <button type="button" className="more-btn" onClick={onHide}>Skip the list and show Home</button>}
    </PShell>
  )
}

/* ------------------------------------------------------------------ Stage 14: finish setting up */

/** Shown until account opening is complete (families from before Stage 14 included). It changes
 *  nothing else: tasks, learning and investing keep working while it's showing. */
function FinishCard() {
  const fam = useFamily()
  const { acct } = useAccount()
  if (!acct || acct.demo || acct.complete || !fam.teens.length) return null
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
  const c = useChecklist()
  const [hidden, setHidden] = useState(false)
  if (fam.loading || inv.loading) return <PShell title={`Hi ${fam.parentName || 'there'}`}><Spinner /></PShell>
  if (inv.error && !inv.loaded) return <PShell title={`Hi ${fam.parentName || 'there'}`}><LoadProblem retry={inv.reload} /></PShell>
  if (!teen) return <NoTeen c={c} />
  if (c.show && !hidden) return <ChecklistHome c={c} onHide={() => { c.hide(); setHidden(true) }} />
  return <HomeBody teen={teen} />
}

/** No teen yet: a new family, or a young adult whose account is on its way into their own name. */
function NoTeen({ c }: { c: ReturnType<typeof useChecklist> }) {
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
  return <ChecklistHome c={c} onHide={c.hide} />
}

function HomeBody({ teen }: { teen: TeenLite }) {
  const fam = useFamily()
  const inv = useInvest()
  const [addMoney, setAddMoney] = useState(false)
  const pf = usePortfolio(teen.id)
  const { data: hist } = usePortfolioHistory(teen.id, 'All')
  const st = teenLevel(teen.id, fam.balances[teen.id] ?? 0, inv.plans, inv.milestones)
  const wk = weekStats(teen.id, { ledger: fam.ledger, submissions: fam.submissions, orders: inv.orders, progress: fam.progress })
  const name = (id: string) => fam.teens.find((t) => t.id === id)?.nickname ?? 'Your teen'

  const subs = fam.submissions.filter((s) => s.decision === 'pending')
  const mods = fam.progress.filter((p) => p.credit_status === 'pending')
  const ideas = fam.ideas.filter((x) => x.status === 'pending').length + fam.shoutouts.filter((x) => x.status === 'pending').length
  const waiting = inv.orders.filter((o) => o.teen_id === teen.id && isOpenOrder(o))
  const taskTitle = (id: string) => fam.tasks.find((t) => t.id === id)?.title ?? 'Task'
  const needs: { to: string; icon: string; title: string; sub: string; tone?: string }[] = []
  for (const t of fam.teens) {
    const s = teenLevel(t.id, fam.balances[t.id] ?? 0, inv.plans, inv.milestones)
    if (s.pending || s.reached) needs.push({ to: `/parent/invest/milestone?teen=${t.id}`, icon: 'star', title: `${t.nickname} reached Level ${s.pending?.level ?? s.level}`, sub: `Review and invest ${whole(s.pending?.amount ?? s.z)}`, tone: 'gold' })
  }
  if (subs.length + mods.length) needs.push({ to: '/parent/tasks?s=approve', icon: 'approve', title: `${plural(subs.length + mods.length, 'thing')} to approve`, sub: [...subs.map((s) => `${fam.teens.length > 1 ? `${name(s.teen_id)}: ` : ''}${taskTitle(s.task_id)}`), ...mods.map((m) => `Lesson: ${fam.modules.find((x) => x.id === m.module_id)?.title ?? 'Lesson'}`)].join(' · ') })
  if (ideas) needs.push({ to: '/parent/tasks?s=ideas', icon: 'bell', title: `${plural(ideas, 'idea or shout-out', 'ideas and shout-outs')}`, sub: fam.teens.length > 1 ? 'From your teens' : `From ${teen.nickname}` })
  if (waiting.length) needs.push({ to: '/parent/invest/orders', icon: 'clock', title: `${plural(waiting.length, 'order')} waiting`, sub: `${money(waiting.reduce((a, o) => a + o.amount, 0))} · goes to market ${sydDayTime(inv.market.nextOpen)}` })
  for (const t of fam.teens) {
    const who = fam.teens.length > 1 ? `${t.nickname}: ` : ''
    // An order that didn't go through stays here for a week, or until it's tried again.
    const lost = inv.orders.find((o) => o.teen_id === t.id && o.status === 'rejected' && !inv.orders.some((x) => x.retry_of === o.id) && Date.now() - new Date(o.placed_at).getTime() < 7 * 864e5)
    if (lost) needs.push({ to: `/parent/invest/orders?teen=${t.id}`, icon: 'clock', title: `${who}an order didn’t go through`, sub: 'The money is back in the cash account' })
    const plan = inv.plans.find((p) => p.teen_id === t.id && p.kind === 'steady')
    if (plan?.active && plan.retry_on) needs.push({ to: '/parent/invest/steady', icon: 'repeat', title: `${who}a steady plan payment didn’t go through`, sub: `We’ll try once more on ${sydDate(plan.retry_on)}` })
    else if (plan?.paused_reason === 'needs_bank') needs.push({ to: '/parent/invest/steady', icon: 'repeat', title: `${who}the steady plan needs a bank account`, sub: 'Add one and the plan carries on' })
    else if (plan && !plan.active && plan.paused_reason && !['closing', 'needs_documents', 'own_name'].includes(plan.paused_reason)) needs.push({ to: '/parent/invest/steady', icon: 'repeat', title: `${who}the steady plan is paused`, sub: 'Tap to see why and start it again' })
  }
  for (const t of fam.teens) if (!t.username) needs.push({ to: '/parent/teens', icon: 'bell', title: `${t.nickname} hasn't joined yet`, sub: 'Share their invite code' })

  const steady = inv.plans.find((p) => p.teen_id === teen.id && p.kind === 'steady')
  const openTasks = fam.tasks.filter((t) => t.teen_id === teen.id && t.status === 'open').length
  const spark = (hist ?? []).map((h) => h.value - h.put_in)
  return (
    <PShell title={`Hi ${fam.parentName || 'there'}`}>
      <Cols side={<>
        <section className="card" aria-labelledby="wk" id="this-week">
          <div className="row"><h2 id="wk" className="h3">This week</h2><span className="muted">{wk.label}</span></div>
          {!wk.credits && !wk.tasks && !wk.invested ? <p className="wk-none">Nothing yet this week. {openTasks ? <>{teen.nickname} has {plural(openTasks, 'open task')}.</> : <><Link to="/parent/tasks/new">Add a task</Link> to get started.</>}</p> : <div className="stats3">
            <div><b>+{wk.credits}</b><span>credits earned</span></div>
            <div><b>{wk.tasks}</b><span>{wk.tasks === 1 ? 'task' : 'tasks'} approved</span></div>
            <div><b>{money(wk.invested)}</b><span>invested</span></div>
          </div>}
          {wk.waitingCount > 0 && <p className="hint" style={{ marginBottom: 0 }}>Plus {money(wk.waiting)} waiting for the market ({plural(wk.waitingCount, 'order')}).</p>}
        </section>
        <GardenCard teen={teen} progress={Math.min(1, st.credits / st.z)} />
      </>}>
      <TeenBar teen={teen} wallet />
      <DocsNote />
      <FinishCard />
      <Link className="hero" to="/parent/invest">
        <div className="lbl">{teen.nickname}'s investments</div>
        <div className="hero-row">
          <div>
            <div className="big">{money(pf.value)}</div>
            <SinceStart pf={pf} />
          </div>
          {/* While the history loads, keep the sparkline's space so the growth line doesn't re-wrap. */}
          {hist === undefined ? <span className="spark" aria-hidden="true" /> : spark.length > 1 && <Spark values={spark} />}
        </div>
        <Icon n="chev" size={18} />
      </Link>

      <WeeklyCard teen={teen} />
      <TalkCard />

      {needs.length > 0 && (
        <section aria-labelledby="needs">
          <h2 id="needs" className="sec">Needs you</h2>
          <ul className="rows card">
            {needs.slice(0, 5).map((n) => (
              <li key={n.title}><Link to={n.to} className={`row-link ${n.tone ?? ''}`}><span className="ri"><Icon n={n.icon} size={20} /></span><span className="grow"><b>{n.title}</b><span className="muted one">{n.sub}</span></span><Icon n="chev" size={18} /></Link></li>
            ))}
          </ul>
        </section>
      )}

      <h2 className="sec">Quick actions</h2>
      <div className="quick">
        <Link to="/parent/tasks/new"><span className="qi"><Icon n="plus" /></span>Add task</Link>
        <Link to="/parent/tasks?s=approve"><span className="qi"><Icon n="approve" />{fam.pendingCount > 0 && <span className="dot" aria-hidden="true">{fam.pendingCount}</span>}</span>Approve{fam.pendingCount > 0 && <span className="sr-only">, {fam.pendingCount} waiting</span>}</Link>
        <Link to="/parent/invest/funds"><span className="qi"><Icon n="invest" /></span>Invest</Link>
        <button type="button" onClick={() => setAddMoney(true)}><span className="qi"><Icon n="wallet" /></span>Add money</button>
      </div>
      <h2 className="sec">Coming up</h2>
      <ul className="rows card" id="coming-up">
        <li><Link className="row-link" to="/parent/invest/milestones"><span className="ri"><Icon n="star" size={20} /></span><span className="grow"><b>Level {st.pending?.level ?? st.level}</b><span className="muted one">{st.pending ? 'Being invested' : st.reached ? 'Reached. It’s ready for you to review' : `${st.credits} of ${st.z} credits. Then ${whole(st.z)} is invested, once you say yes`}</span></span><Icon n="chev" size={18} /></Link></li>
        <li><Link className="row-link" to="/parent/invest/steady"><span className="ri"><Icon n="repeat" size={20} /></span><span className="grow"><b>Steady plan</b><span className="muted one">{steady?.active ? `${money(steady.amount)} is added ${steady.next_due ? `on ${sydDate(steady.next_due)}` : 'at the next 9 am run'}` : steady?.paused_reason ? 'Paused' : 'Off'}</span></span><Icon n="chev" size={18} /></Link></li>
      </ul>
      <AddMoneySheet open={addMoney} onClose={() => setAddMoney(false)} teen={teen} />

      </Cols>
    </PShell>
  )
}

function GardenCard({ teen, progress }: { teen: TeenLite; progress: number }) {
  const g = useGarden(teen.id, null)
  const plants = g.snap?.state.plants.length ?? 0
  return (
    <Link className="card garden-card" to={`/parent/teen-view/${teen.id}`}>
      {g.snap ? <GardenPic g={g.snap.state} weather={g.snap.weather.weather} progress={progress} small label={`${teen.nickname}'s garden: ${plants ? plural(plants, 'plant') : 'nothing planted yet'}`} /> : <div className="garden small" style={{ aspectRatio: '400 / 190', background: '#e2f5fb' }} />}
      <div className="row"><span><b>Visit {teen.nickname}'s garden</b><span className="muted one">See their garden, tasks, lessons and money</span></span><Icon n="chev" size={18} /></div>
    </Link>
  )
}

/* ------------------------------------------------------------------ Stage 13: Sunday weekly summary */

/** After each lesson: one question for the family. The newest from the last week, until "Done". */
function TalkCard() {
  const { progress, modules, teens } = useFamily()
  const [gone, setGone] = useState(0)
  const p = useMemo(() => {
    let last = ''
    try { last = localStorage.getItem('talk-done') ?? '' } catch { /* private mode */ }
    return progress.filter((x) => x.passed_at && x.passed_at > last && Date.now() - new Date(x.passed_at).getTime() < 7 * 864e5).sort((a, b) => b.passed_at!.localeCompare(a.passed_at!))[0]
  }, [progress, gone]) // eslint-disable-line react-hooks/exhaustive-deps
  const m = modules.find((x) => x.id === p?.module_id)
  if (!p || !m?.talk) return null
  const kid = teens.find((t) => t.id === p.teen_id)?.nickname ?? 'your teen'
  const done = () => { try { localStorage.setItem('talk-done', p.passed_at!) } catch { /* private mode */ } setGone(gone + 1) }
  return (
    <section className="card" id="talk-card" aria-labelledby="talk-h">
      <h2 id="talk-h" className="h3" style={{ marginTop: 0 }}>Talk about it</h2>
      <p style={{ margin: '4px 0 8px' }}>A question {kid} can ask you, or the other way round: “{m.talk}”</p>
      <div className="row"><span className="muted small">{kid} passed “{m.title}”</span><button type="button" className="b sm" onClick={done}>Done</button></div>
    </section>
  )
}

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
          <li key={t.teen_id}><b>{t.nickname}</b>: +{t.credits} credits · {plural(t.tasks, 'task')} · {plural(t.lessons, 'lesson')}{t.levels > 0 ? ` · ${plural(t.levels, 'level')} reached` : ''}{t.planted > 0 ? ` · ${money(t.planted)} planted` : ''}</li>
        ))}
      </ul>
      {w.starter && <p className="starter"><Icon n="bell" size={16} /> <span><b>Talk about it:</b> {w.starter}</span></p>}
      <button type="button" className="b sm" onClick={hide}>Got it</button>
    </section>
  )
}
