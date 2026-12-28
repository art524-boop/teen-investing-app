// Stage 15: every alert in one list, newest first (parent and teen).
import { useCallback, useEffect, useState } from 'react'
import { Link } from '../lib/router'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { markRead, type Alert } from '../lib/alerts'
import { errorText } from '../lib/api'
import { Flow, Icon, LoadProblem, RowsLoading, useBack } from '../components/rd'

const PAGE = 30
const GROUPS = [['', 'All'], ['money', 'Money'], ['security', 'Security'], ['family', 'Family']] as const
const ICON: Record<Alert['grp'], string> = { security: 'lock', money: 'invest', family: 'bell' }
const when = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Australia/Sydney' })

export default function Alerts() {
  const teen = useAuth().role === 'teen'
  const back = useBack(teen ? '/teen/me' : '/parent')
  const [grp, setGrp] = useState('')
  const [list, setList] = useState<Alert[] | null>(null)
  const [more, setMore] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const load = useCallback(async (before?: number) => {
    setBusy(true); setError('')
    let q = supabase.from('notifications').select('id, kind, grp, title, body, url, created_at, read_at').order('id', { ascending: false }).limit(PAGE + 1)
    if (grp) q = q.eq('grp', grp)
    if (before) q = q.lt('id', before)
    const { data, error: e } = await q
    setBusy(false)
    if (e) return setError(errorText(e))
    const rows = (data as Alert[]).slice(0, PAGE)
    setMore((data as Alert[]).length > PAGE)
    setList((l) => (before && l ? [...l, ...rows] : rows))
  }, [grp])
  useEffect(() => { setList(null); void load() }, [load])
  const read = async (ids: number[] | null) => {
    const at = new Date().toISOString()
    setList((l) => l?.map((a) => (!ids || ids.includes(a.id) ? { ...a, read_at: a.read_at ?? at } : a)) ?? null)
    try { await markRead(ids) } catch (e) { setError(errorText(e)) }
  }
  const unread = list?.some((a) => !a.read_at)
  const settings = teen ? '/teen/me/notifications' : '/parent/account/notifications'
  return (
    <Flow side={teen ? 'teen' : 'parent'} title="Alerts" onBack={back}>
      {!teen && <div className="chipsx" role="group" aria-label="Kind of alert">{GROUPS.map(([v, l]) => <button key={v} type="button" aria-pressed={grp === v} onClick={() => setGrp(v)}>{l}</button>)}</div>}
      {!teen && <Link className="row-link card" to="/parent/activity" id="open-activity"><span className="ri"><Icon n="activity" size={20} /></span><span className="grow"><b>Activity</b><span className="muted one">Everything your family has done, with the details</span></span><Icon n="chev" size={18} /></Link>}
      <div className="row alertbar"><Link to={settings}>Choose your alerts</Link>{unread && <button type="button" className="linkish" id="alerts-read" onClick={() => void read(null)}>Mark all as read</button>}</div>
      {error && !list ? <LoadProblem retry={() => load()} /> : !list ? <RowsLoading label="Loading alerts…" /> : !list.length ? (
        <div className="card soft" id="alerts-none"><b>Nothing here yet</b><p className="muted" style={{ margin: '4px 0 0' }}>{teen ? 'When a task is approved or money is planted, you’ll see it here.' : 'Approvals, money in and out, and security alerts appear here.'}</p></div>
      ) : (
        <ul className="rows card" id="alerts">
          {list.map((a) => (
            <li key={a.id}><Link className={`row-link alert ${a.read_at ? '' : 'unread'}`} to={a.url || '/'} onClick={() => { if (!a.read_at) void read([a.id]) }}>
              <span className="ri"><Icon n={ICON[a.grp]} size={20} /></span>
              <span className="grow"><b>{a.title}{!a.read_at && <span className="sr-only"> (new)</span>}</b><span className="muted" style={{ display: 'block' }}>{a.body}</span><span className="muted small">{when.format(new Date(a.created_at))}</span></span>
              <Icon n="chev" size={18} /></Link></li>
          ))}
        </ul>
      )}
      {error && list && <p className="err" role="alert">{error}</p>}
      {more && list && <button type="button" className="more-btn" disabled={busy} onClick={() => void load(list[list.length - 1].id)}>{busy ? 'Loading…' : 'Show more'}</button>}
    </Flow>
  )
}
