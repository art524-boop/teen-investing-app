import { useCallback, useEffect, useState } from 'react'
import { Navigate } from '../lib/router'
import { Layout } from '../components/Layout'
import { Spinner } from '../components/ui'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { errorText, fmtDate } from '../lib/api'

/** Start screen (Stage 13b): four parent cards, then the teen mini-game steps; the 0.8 card stays listed while it has counts. */
const START_CARDS: [string, string][] = [
  ['how', 'Parents: How it works'], ['ways', 'Parents: Three ways to invest'], ['control', 'Parents: You stay in control'], ['watch', 'Parents: Watch it grow'],
  ['game-yours', 'Teen game: Make it yours'], ['game-earn', 'Teen game: Earn'], ['game-learn', 'Teen game: Learn'],
  ['game-plant', 'Teen game: Plant'], ['game-grow', 'Teen game: Grow'], ['game-finish', 'Teen game: Finished'],
  ['invest', 'Invest card (0.8)'],
]

interface Fb { id: number; screen: string | null; text: string; created_at: string; done_at: string | null; from: string; family_code: string | null }
interface Err { id: number; message: string; screen: string | null; version: string | null; kind: string; created_at: string }
interface Stats {
  families: number; teens: number; avg_decision_hours: number | null; modules_passed_per_teen: number | null
  families_steady_plan: number; families_invest_now: number; feedback_total: number; feedback_open: number
  errors_7d: number; errors_total: number; deletions: number
  weeks: { week: string; active_families: number; tasks_approved: number; tasks_per_family: number | null }[]
}

interface Funnel {
  from: string
  counts: { role: string; event: string; step: string; n: number }[]
  first_task_hours: number | null; first_task_n: number; first_done_hours: number | null; first_done_n: number
  tours: Record<'parent' | 'teen', { active: number; finished: number; skipped: number }>
}
const PARENT_STEPS = ['teen', 'task', 'milestone', 'money', 'invest', 'steady', 'visit']
const TEEN_STEPS = ['name', 'jar', 'plant', 'rosella', 'money', 'task', 'lesson', 'done']
const STEP_NAMES: Record<string, string> = { teen: 'Add your teen', task: 'First task', milestone: 'Milestone', money: 'Practice money', invest: 'Investment', visit: 'Teen view', name: 'Name the garden', jar: 'Seed jar', plant: 'A plant', rosella: 'Rosella', lesson: 'First lesson', done: 'Finish' }

/** Stage 12: onboarding funnel, counts only. */
function FunnelView({ f }: { f: Funnel }) {
  const n = (role: string, event: string, step = '') => f.counts.filter((c) => c.role === role && c.event === event && (step === '*' || c.step === step)).reduce((a, c) => a + c.n, 0)
  const Row = ({ label, v, top }: { label: string; v: number; top: number }) => (
    <tr><th scope="row">{label}</th><td>{v}</td><td aria-hidden="true"><span className="fbar"><span style={{ width: `${top ? Math.round((v / top) * 100) : 0}%` }} /></span></td></tr>
  )
  const table = (title: string, rows: [string, number][]) => {
    const top = Math.max(1, ...rows.map((r) => r[1]))
    return (
      <div className="card">
        <b>{title}</b>
        <table className="tbl funnel"><thead><tr><th scope="col">Step</th><th scope="col">Count</th><th scope="col"><span className="sr-only">Bar</span></th></tr></thead>
          <tbody>{rows.map(([l, v]) => <Row key={l} label={l} v={v} top={top} />)}</tbody></table>
      </div>
    )
  }
  const tourRows = (role: 'parent' | 'teen', steps: string[]): [string, number][] => [
    ['Tour started', n(role, 'tour_started')],
    ...steps.map((k) => [`${STEP_NAMES[k] ?? k} done`, n(role, 'tour_step', k)] as [string, number]),
    ['Tour finished', n(role, 'tour_finished')],
  ]
  const skips = (role: 'parent' | 'teen', steps: string[]) => steps.map((k) => `${STEP_NAMES[k] ?? k} ${n(role, 'tour_step_skipped', k)} skipped, ${n(role, 'tour_paused', k)} paused`).join(' · ')
  return (
    <>
      <p className="fine">Since {f.from} (Sydney). Counted in our own database: event counts only, no names, emails or ids. The demo family is left out.</p>
      <div className="kv">
        <div><span>Parent: first task</span><b>{f.first_task_hours != null ? `${f.first_task_hours} h` : '—'}</b></div>
        <div><span>Teen: first task done</span><b>{f.first_done_hours != null ? `${f.first_done_hours} h` : '—'}</b></div>
        <div><span>Parent tours done</span><b>{f.tours.parent.finished} / {f.tours.parent.finished + f.tours.parent.active + f.tours.parent.skipped}</b></div>
        <div><span>Teen tours done</span><b>{f.tours.teen.finished} / {f.tours.teen.finished + f.tours.teen.active + f.tours.teen.skipped}</b></div>
      </div>
      <p className="fine">Times are medians: sign-up to the parent's first own task ({f.first_task_n} families), and a teen joining to their first task marked done ({f.first_done_n} teens).</p>
      {table('Start screen (visitors)', [['Start screen viewed', n('visitor', 'start_viewed')],
        ...START_CARDS.map(([k, l]) => [l, n('visitor', 'start_card', k)] as [string, number]).filter(([l, v]) => v > 0 || !l.endsWith('(0.8)')),
        ['Last card played (either side)', n('visitor', 'start_cards_done')]])}
      {table('Parents', [['Sign-up started', n('parent', 'signup_started') + n('visitor', 'signup_started')], ['Sign-up finished', n('parent', 'signup_finished') + n('visitor', 'signup_finished')], ['Authenticator set up', n('parent', 'twostep_done')], ...tourRows('parent', PARENT_STEPS)])}
      <p className="fine">Where parents left: {skips('parent', PARENT_STEPS)}.</p>
      {table('Teens', [['Join started', n('teen', 'join_started') + n('visitor', 'join_started')], ['Joined', n('teen', 'join_finished') + n('visitor', 'join_finished')], ...tourRows('teen', TEEN_STEPS)])}
      <p className="fine">Where teens left: {skips('teen', TEEN_STEPS)}.</p>
    </>
  )
}

/** Owner only (app_metadata.role = 'owner', set by SQL, with the authenticator): feedback, usage, errors. */
export default function Owner() {
  const { loading, session, role, signOut } = useAuth()
  const [tab, setTab] = useState<'feedback' | 'usage' | 'onboarding' | 'errors'>('feedback')
  const [funnel, setFunnel] = useState<Funnel | null>(null)
  const [funnelErr, setFunnelErr] = useState('')
  const [fb, setFb] = useState<Fb[] | null>(null)
  const [stats, setStats] = useState<Stats | null>(null)
  const [errs, setErrs] = useState<Err[] | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const [a, b, c] = await Promise.all([supabase.rpc('owner_feedback'), supabase.rpc('owner_stats'), supabase.rpc('owner_errors', { p_limit: 100 })])
    const e = a.error ?? b.error ?? c.error
    if (e) return setError(errorText(e))
    setFb(a.data as Fb[]); setStats(b.data as Stats); setErrs(c.data as Err[])
    const d = await supabase.rpc('owner_onboarding', { p_days: 30 })
    if (d.error) setFunnelErr(/owner_onboarding|function|schema cache/i.test(d.error.message) ? 'The onboarding numbers need the Stage 12 database update.' : errorText(d.error)); else setFunnel(d.data as Funnel)
  }, [])
  useEffect(() => { if (role === 'owner') void load() }, [role, load])

  if (loading) return <Spinner />
  if (!session || role !== 'owner') return <Navigate to="/" replace />

  const done = async (id: number, d: boolean) => {
    const { error: e } = await supabase.rpc('owner_feedback_done', { p_id: id, p_done: d })
    if (e) return setError(errorText(e))
    await load()
  }

  return (
    <Layout side="neutral" title="Owner">
      <div className="row"><h1>Owner</h1><button type="button" className="btn sm" onClick={() => signOut('/')}>Log out</button></div>
      <p className="lead" style={{ marginTop: 0 }}>Feedback, usage numbers and app errors. Counted in our own database; no third-party analytics. The demo family is left out of the numbers.</p>
      <div className="seg" role="group" aria-label="Owner sections">
        {(['feedback', 'usage', 'onboarding', 'errors'] as const).map((t) => <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>)}
      </div>
      {error && <p className="err" role="alert">{error}</p>}
      {!fb && !error && <Spinner />}

      {tab === 'feedback' && fb && (
        <>
          {fb.length === 0 && <p className="fine">No feedback yet.</p>}
          {fb.map((f) => (
            <div className={`card ${f.done_at ? 'lock' : ''}`} key={f.id}>
              <div className="row al"><b style={{ fontWeight: 600 }}>{f.screen ?? 'Unknown screen'}</b><span className="lbl">{fmtDate(f.created_at)}</span></div>
              <div className="lbl">From a {f.from}{f.family_code ? <> · family code <span style={{ fontFamily: 'ui-monospace, monospace' }}>{f.family_code}</span></> : ''}</div>
              <div className="quote">“{f.text}”</div>
              <button type="button" className="btn sm" style={{ marginTop: 8 }} onClick={() => done(f.id, !f.done_at)}>{f.done_at ? 'Mark as not done' : 'Mark as done'}</button>
            </div>
          ))}
        </>
      )}

      {tab === 'usage' && stats && (
        <>
          <div className="kv">
            <div><span>Families</span><b>{stats.families}</b></div>
            <div><span>Teens</span><b>{stats.teens}</b></div>
            <div><span>Deletions</span><b>{stats.deletions}</b></div>
            <div><span>Steady plan</span><b>{stats.families_steady_plan}</b></div>
            <div><span>Invest now</span><b>{stats.families_invest_now}</b></div>
            <div><span>Modules / teen</span><b>{stats.modules_passed_per_teen ?? '—'}</b></div>
            <div><span>Decision time</span><b>{stats.avg_decision_hours != null ? `${stats.avg_decision_hours} h` : '—'}</b></div>
            <div><span>Feedback (open)</span><b>{stats.feedback_total} ({stats.feedback_open})</b></div>
            <div><span>Errors 7 days</span><b>{stats.errors_7d}</b></div>
          </div>
          <p className="fine">Decision time: average from a teen's task submission to the parent's decision. Steady plan / Invest now: families using each.</p>
          <div className="card">
            <b>By week (Sydney, newest first)</b>
            <table className="tbl">
              <thead><tr><th scope="col">Week of</th><th scope="col">Active families</th><th scope="col">Tasks approved</th><th scope="col">Per family</th></tr></thead>
              <tbody>{stats.weeks.map((w) => <tr key={w.week}><td>{w.week}</td><td>{w.active_families}</td><td>{w.tasks_approved}</td><td>{w.tasks_per_family ?? '—'}</td></tr>)}</tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'onboarding' && (funnel ? <FunnelView f={funnel} /> : funnelErr ? <p className="fine">{funnelErr}</p> : <Spinner />)}

      {tab === 'errors' && errs && (
        <>
          <p className="fine">{stats?.errors_total ?? errs.length} in total. Messages have emails, ids and long numbers blanked out.</p>
          {errs.length === 0 && <p className="fine">No errors recorded.</p>}
          {errs.map((e) => (
            <div className="act" key={e.id}>
              <div className="row al"><b style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{e.message}</b><span className={`chip ${e.kind === 'server' ? 'wait' : ''}`}>{e.kind}</span></div>
              <div className="lbl">{fmtDate(e.created_at)} · {e.screen || '—'} · v{e.version || '?'}</div>
            </div>
          ))}
        </>
      )}
    </Layout>
  )
}
