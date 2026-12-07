import { useCallback, useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Layout } from '../components/Layout'
import { Spinner } from '../components/ui'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { errorText, fmtDate } from '../lib/api'

interface Fb { id: number; screen: string | null; text: string; created_at: string; done_at: string | null; from: string; family_code: string | null }
interface Err { id: number; message: string; screen: string | null; version: string | null; kind: string; created_at: string }
interface Stats {
  families: number; teens: number; avg_decision_hours: number | null; modules_passed_per_teen: number | null
  families_steady_plan: number; families_invest_now: number; feedback_total: number; feedback_open: number
  errors_7d: number; errors_total: number; deletions: number
  weeks: { week: string; active_families: number; tasks_approved: number; tasks_per_family: number | null }[]
}

/** Owner only (app_metadata.role = 'owner', set by SQL, with the authenticator): feedback, usage, errors. */
export default function Owner() {
  const { loading, session, role, aal, signOut } = useAuth()
  const [tab, setTab] = useState<'feedback' | 'usage' | 'errors'>('feedback')
  const [fb, setFb] = useState<Fb[] | null>(null)
  const [stats, setStats] = useState<Stats | null>(null)
  const [errs, setErrs] = useState<Err[] | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const [a, b, c] = await Promise.all([supabase.rpc('owner_feedback'), supabase.rpc('owner_stats'), supabase.rpc('owner_errors', { p_limit: 100 })])
    const e = a.error ?? b.error ?? c.error
    if (e) return setError(errorText(e))
    setFb(a.data as Fb[]); setStats(b.data as Stats); setErrs(c.data as Err[])
  }, [])
  useEffect(() => { if (role === 'owner' && aal === 'aal2') void load() }, [role, aal, load])

  if (loading) return <Spinner />
  if (!session || role !== 'owner') return <Navigate to="/" replace />
  if (aal !== 'aal2') return <Navigate to="/parent/two-step" replace />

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
        {(['feedback', 'usage', 'errors'] as const).map((t) => <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>)}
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
