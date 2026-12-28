import { useCallback, useEffect, useState } from 'react'
import { Navigate } from '../lib/router'
import OwnerMoney from './OwnerMoney'
import { OwnerCases, OwnerDocuments, OwnerFamily, OwnerFigures, OwnerToday } from './OwnerCare'
import { Layout } from '../components/Layout'
import { Spinner } from '../components/ui'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { errorText, fmtDate } from '../lib/api'

/** Start screen (Stage 13b): four parent cards, then the teen mini-game steps; the 0.8 card stays listed while it has counts. */
const START_CARDS: [string, string][] = [
  ['ways', 'Parents: Three ways to invest'], ['learn', 'Parents: Your teen learns'], ['how', 'Parents: Tasks and lessons earn credits'], ['control', 'Parents: You stay in control'],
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
const STEP_NAMES: Record<string, string> = { teen: 'Add your teen', task: 'First task', milestone: 'Milestone', money: 'Add money', invest: 'Investment', visit: 'Teen view', name: 'Name the garden', jar: 'Seed jar', plant: 'A plant', rosella: 'Rosella', lesson: 'First lesson', done: 'Finish' }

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

type OwnerTab = 'today' | 'messages' | 'find a family' | 'money' | 'families' | 'documents' | 'figures' | 'invite codes' | 'feedback' | 'usage' | 'onboarding' | 'errors'
const GROUPS: [string, OwnerTab[]][] = [['Every day', ['today', 'messages', 'money']], ['Families', ['find a family', 'families', 'invite codes', 'documents']], ['How it’s going', ['figures', 'feedback', 'usage', 'onboarding', 'errors']]]

/** Owner only (app_metadata.role = 'owner', set by SQL, with the authenticator): feedback, usage, errors. */
export default function Owner() {
  const { loading, session, role, aal, signOut } = useAuth()
  const [tab, setTab] = useState<OwnerTab>('today')
  const [family, setFamily] = useState<string | null>(null)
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
  useEffect(() => { if (role === 'owner' && aal === 'aal2') void load() }, [role, aal, load])

  if (loading) return <Spinner />
  if (!session || role !== 'owner') return <Navigate to="/" replace />
  // Stage 14: the owner needs the authenticator too (the server refuses every owner call without it).
  if (aal !== 'aal2') return <Navigate to="/parent/two-step" replace />

  const done = async (id: number, d: boolean) => {
    const { error: e } = await supabase.rpc('owner_feedback_done', { p_id: id, p_done: d })
    if (e) return setError(errorText(e))
    await load()
  }

  return (
    <Layout side="neutral" title="Owner">
      <div className="row"><h1>Owner</h1><button type="button" className="btn sm" onClick={() => signOut('/')}>Log out</button></div>
      <div className="ownergrid">
      <label className="field ownerpick"><span>Section</span><select aria-label="Section" value={tab} onChange={(e) => setTab(e.target.value as OwnerTab)}>{GROUPS.map(([g, list]) => <optgroup key={g} label={g}>{list.map((t) => <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>)}</optgroup>)}</select></label>
      <div className="ownernav" role="group" aria-label="Owner sections">
        {GROUPS.map(([g, list]) => <div key={g}><span className="lbl">{g}</span>
          {list.map((t) => <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>)}</div>)}
      </div>
      <div className="ownerpane">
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
            <div><span>Lessons / teen</span><b>{stats.modules_passed_per_teen ?? '—'}</b></div>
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

      {tab === 'families' && <OwnerFamilies />}
      {tab === 'invite codes' && <OwnerCodes />}
      {tab === 'money' && <OwnerMoney />}
      {tab === 'today' && <OwnerToday go={setTab} />}
      {tab === 'messages' && <OwnerCases openFamily={(id) => { setFamily(id); setTab('find a family') }} />}
      {tab === 'find a family' && <OwnerFamily start={family} key={family ?? ''} />}
      {tab === 'documents' && <OwnerDocuments />}
      {tab === 'figures' && <OwnerFigures />}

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
      {['usage', 'figures', 'onboarding'].includes(tab) && <p className="fine">Numbers are counted in our own database, with the demo family left out.</p>}
      </div>
      </div>
    </Layout>
  )
}

/* ------------------------------------------------------------------ Stage 14: families and invite codes */

interface Fam { id: string; code: string; name: string; created_at: string; teens: number; details: boolean; missing: string[]; identity: string; identity_method: string | null; identity_at: string | null }
const ID_TEXT: Record<string, string> = { not_started: 'Not started', pending: 'Pending', review: 'Being reviewed', expired: 'Needs checking again', verified: 'Verified', needs_more_info: 'Needs more info', failed: 'Failed' }

/** Real families (test and demo families left out) and their account-opening state. "Mark as
 *  verified (manual)" is recorded in the audit log with who and when. */
function OwnerFamilies() {
  const [list, setList] = useState<Fam[] | null>(null)
  const [error, setError] = useState('')
  const [asking, setAsking] = useState<Fam | null>(null)
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const { data, error: e } = await supabase.rpc('owner_families')
    if (e) setError(errorText(e)); else setList(data as Fam[])
  }, [])
  useEffect(() => { void load() }, [load])
  const mark = async (f: Fam) => {
    setBusy(true); setError('')
    const { error: e } = await supabase.rpc('owner_mark_verified', { p_family: f.id })
    setBusy(false); setAsking(null)
    if (e) setError(errorText(e)); else await load()
  }
  return (
    <>
      <p className="fine">Families other than test and demo families. Test families are verified automatically; every other family stays pending until you check it.</p>
      {error && <p className="err" role="alert">{error}</p>}
      {!list && !error && <Spinner />}
      {list?.length === 0 && <p className="fine">No families yet.</p>}
      {list?.map((f) => (
        <div className="card" key={f.id} id={`fam-${f.code}`}>
          <div className="row al"><b style={{ fontWeight: 600 }}>{f.name}</b><span className={`chip ${f.identity === 'verified' ? '' : 'wait'}`}>{ID_TEXT[f.identity] ?? f.identity}</span></div>
          <div className="lbl">Family code <span style={{ fontFamily: 'ui-monospace, monospace' }}>{f.code}</span> · {f.teens} {f.teens === 1 ? 'teen' : 'teens'} · joined {fmtDate(f.created_at)}</div>
          <div className="lbl">{f.missing.length ? `Still to do: ${f.missing.join(', ')}` : 'Account opening complete'}{f.identity_method === 'owner_manual' && f.identity_at ? ` · verified by you ${fmtDate(f.identity_at)}` : ''}</div>
          {f.identity !== 'verified' && (asking?.id === f.id
            ? <div className="row gap" style={{ marginTop: 8 }}><span className="fine">Mark {f.name} as verified?</span><button type="button" className="btn sm pri" disabled={busy} onClick={() => void mark(f)}>Yes, verify</button><button type="button" className="btn sm" onClick={() => setAsking(null)}>No</button></div>
            : <button type="button" className="btn sm" style={{ marginTop: 8 }} onClick={() => setAsking(f)}>Mark as verified (manual)</button>)}
        </div>
      ))}
    </>
  )
}

interface Code { id: string; hint: string; max_uses: number; uses: number; expires_at: string; note: string | null; created_at: string; disabled_at: string | null; status: string }

interface Asked { open: boolean; full_today: boolean; waiting: number; unconfirmed: number; list: { id: string; email: string; confirmed_at: string; answered_at: string | null }[] }

/** Parents who asked for an invitation on the public page and confirmed their email. */
function Invitations() {
  const [d, setD] = useState<Asked | null>(null)
  const [err, setErr] = useState('')
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('owner_invitations')
    if (error) setErr(errorText(error)); else setD(data as Asked)
  }, [])
  useEffect(() => { void load() }, [load])
  const answered = async (id: string) => {
    const { error } = await supabase.rpc('owner_invitation_answered', { p_id: id })
    if (error) setErr(errorText(error)); else await load()
  }
  if (err) return <p className="err" role="alert">{err}</p>
  if (!d) return null
  const waiting = d.list.filter((x) => !x.answered_at)
  return (
    <div className="card" id="invitations">
      <b>Requests for an invitation</b>
      <p className="fine">{d.open ? `${d.waiting} waiting. ${d.unconfirmed} not confirmed by email yet.` : 'The public page isn’t taking requests. It needs your yes and an email sender.'}</p>
      {d.full_today && <p className="err" role="status">500 emails to confirm went out in the last day, which is the limit. Someone may be misusing the page.</p>}
      {waiting.map((x) => (
        <div className="act" key={x.id}>
          <b style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{x.email}</b>
          <div className="lbl">Asked {fmtDate(x.confirmed_at)}</div>
          <button type="button" className="btn sm" onClick={() => void answered(x.id)}>I’ve sent a code</button>
        </div>
      ))}
    </div>
  )
}

/** Sign-up invite codes: 8 characters, one family each by default, 30 days. A new code is shown
 *  once; only its last 2 characters are kept to tell codes apart. */
function OwnerCodes() {
  const [list, setList] = useState<Code[] | null>(null)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [uses, setUses] = useState('1')
  const [days, setDays] = useState('30')
  const [made, setMade] = useState<{ code: string; expires_at: string; max_uses: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const { data, error: e } = await supabase.rpc('owner_signup_codes')
    if (e) setError(errorText(e)); else setList(data as Code[])
  }, [])
  useEffect(() => { void load() }, [load])
  const create = async () => {
    setBusy(true); setError(''); setMade(null)
    const { data, error: e } = await supabase.rpc('owner_create_signup_code', { p_max_uses: Number(uses) || 1, p_days: Number(days) || 30, p_note: note.trim() || null })
    setBusy(false)
    if (e) return setError(errorText(e))
    setMade(data as { code: string; expires_at: string; max_uses: number }); setNote('')
    await load()
  }
  const off = async (id: string) => {
    const { error: e } = await supabase.rpc('owner_disable_signup_code', { p_id: id })
    if (e) setError(errorText(e)); else await load()
  }
  return (
    <>
      <div className="card">
        <b>New invite code</b>
        <label className="fld"><span>Note (who it's for; optional)</span><input value={note} maxLength={80} onChange={(e) => setNote(e.target.value)} /></label>
        <div className="row gap">
          <label className="fld"><span>Families</span><input inputMode="numeric" value={uses} onChange={(e) => setUses(e.target.value.replace(/\D/g, '').slice(0, 3))} /></label>
          <label className="fld"><span>Days</span><input inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, '').slice(0, 2))} /></label>
        </div>
        <button type="button" className="btn pri" disabled={busy} onClick={() => void create()}>{busy ? 'Making…' : 'Make a code'}</button>
        {made && <p className="okbox" role="status" id="new-code">Code: <b style={{ fontFamily: 'ui-monospace, monospace', fontSize: 20, letterSpacing: 2 }}>{made.code}</b><br />For {made.max_uses} {made.max_uses === 1 ? 'family' : 'families'}, until {fmtDate(made.expires_at)}. Copy it now: it isn't shown again.</p>}
      </div>
      <Invitations />
      {error && <p className="err" role="alert">{error}</p>}
      {!list && !error && <Spinner />}
      {list?.length === 0 && <p className="fine">No codes yet.</p>}
      {list?.map((c) => (
        <div className="act" key={c.id}>
          <div className="row al"><b style={{ fontWeight: 600 }}>…{c.hint}{c.note ? ` · ${c.note}` : ''}</b><span className={`chip ${c.status === 'open' ? '' : 'wait'}`}>{c.status}</span></div>
          <div className="lbl">{c.uses} of {c.max_uses} used · expires {fmtDate(c.expires_at)}</div>
          {c.status === 'open' && <button type="button" className="btn sm" onClick={() => void off(c.id)}>Turn off</button>}
        </div>
      ))}
    </>
  )
}
