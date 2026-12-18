// Stage 10 parent Activity: everything the family did, 20 at a time, with filters and a details sheet.
// Read-only: entries come from the audit log and orders and can't be changed or deleted.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from '../../lib/router'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { useFamily } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'
import { money, unitsFull } from '../../lib/invest'
import { auDate, sydDay } from '../../lib/stats'
import { Disclaimer, Empty, Icon, Sheet } from '../../components/rd'
import { PShell } from './common'

interface Row {
  id: string
  at: string
  kind: 'money' | 'tasks' | 'learning' | 'account'
  icon: string
  title: string
  sub: string | null
  who: string
  teen: string | null
  amount: string | null
  status: 'Filled' | 'Waiting' | 'Cancelled' | 'Failed' | null
  details: Record<string, unknown>
}
type Kind = 'all' | Row['kind']
const KINDS: [Kind, string][] = [['all', 'All'], ['money', 'Money'], ['tasks', 'Tasks'], ['learning', 'Learning'], ['account', 'Account']]
const PAGE = 20

const TIME = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', hour: 'numeric', minute: '2-digit' })
const WHEN = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const when = (iso: string) => WHEN.format(new Date(iso))

/** "Task approved · Mow the lawn" → name "Mow the lawn", type "Task approved". */
const actName = (r: Row) => { const i = r.title.indexOf(' · '); return i < 0 ? r.title : r.title.slice(i + 3) }
const actType = (r: Row) => { const i = r.title.indexOf(' · '); return i < 0 ? (r.kind === 'account' ? 'Account' : r.kind === 'money' ? 'Money' : 'Update') : r.title.slice(0, i) }
const shortWhen = (iso: string) => {
  const d = sydDay(iso)
  const today = sydDay()
  const yest = sydDay(Date.now() - 864e5)
  return `${d === today ? 'Today' : d === yest ? 'Yesterday' : auDate(d)} ${TIME.format(new Date(iso))}`
}
const iconFor = (r: Row) => (r.kind === 'money' ? 'wallet' : r.kind === 'tasks' ? 'approve' : r.kind === 'learning' ? 'learn' : 'info')

export default function Activity() {
  const fam = useFamily()
  const inv = useInvest()
  const { teens } = fam
  const [kind, setKind] = useState<Kind>('all')
  const [teen, setTeen] = useState('')
  const [q, setQ] = useState('')
  const [search, setSearch] = useState('')
  const [rows, setRows] = useState<Row[] | null>(null)
  const [next, setNext] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [open, setOpen] = useState<Row | null>(null)
  const gen = useRef(0)

  useEffect(() => { const t = setTimeout(() => setSearch(q.trim()), 300); return () => clearTimeout(t) }, [q])

  // "All" leaves out account housekeeping (sign-up, invites, PIN resets); it lives under "Account".
  // Keep fetching until a page has 20 rows to show (or there's nothing older).
  const load = useCallback(async (before: string | null) => {
    const my = ++gen.current
    setBusy(true)
    const got: Row[] = []
    let cursor = before
    let more: string | null = null
    for (let i = 0; i < 4; i++) {
      const { data, error: e } = await supabase.rpc('activity_feed', {
        p_teen: teen || null, p_kind: kind, p_search: search || null, p_before: cursor, p_limit: PAGE,
      })
      if (my !== gen.current) return
      if (e) { setBusy(false); setError(errorText(e)); return }
      const d = data as { rows: Row[]; next: string | null }
      got.push(...d.rows.filter((r) => kind !== 'all' || r.kind !== 'account'))
      more = d.next
      if (got.length >= PAGE || !more) break
      cursor = more
    }
    // Show exactly 20; the next page starts after the last one shown.
    if (got.length > PAGE) { got.length = PAGE; more = got[PAGE - 1].at }
    setBusy(false)
    setError('')
    setRows((old) => (before && old ? [...old, ...got] : got))
    setNext(more)
  }, [teen, kind, search])

  useEffect(() => { setRows(null); void load(null) }, [load])

  // Live: when the family's data changes on another phone, refresh the first page (unless paged further).
  const liveKey = [
    fam.submissions.map((x) => `${x.id}${x.decided_at ?? ''}`).join(),
    fam.shoutouts.map((x) => `${x.id}${x.decided_at ?? ''}`).join(),
    fam.ideas.map((x) => `${x.id}${x.decided_at ?? ''}`).join(),
    fam.progress.map((x) => `${x.module_id}${x.passed_at ?? ''}`).join(),
    Object.values(fam.balances).join(),
    inv.orders.map((o) => `${o.id}${o.status}`).join(),
    Object.values(inv.wallets).map((w) => `${w?.free_cash}/${w?.steady_cash}`).join(),
    inv.milestones.map((m) => `${m.level}${m.approved_at ?? ''}`).join(),
    teens.map((t) => `${t.id}${t.username ?? ''}`).join(),
  ].join('|')
  const first = useRef(true)
  const rowCount = rows?.length ?? 0
  useEffect(() => {
    if (first.current) { first.current = false; return }
    if (rowCount <= PAGE) void load(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveKey])

  const filtered = !!(search || kind !== 'all' || teen)
  return (
    <PShell title="Activity">
      <label className="search"><Icon n="search" size={18} /><span className="sr-only">Search activity</span><input type="search" placeholder="Search activity" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <div className="chipsx" role="group" aria-label="Show">
        {KINDS.map(([k, n]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{n}</button>)}
      </div>
      {teens.length > 1 && (
        <div className="chipsx" role="group" aria-label="Teen" style={{ paddingTop: 0 }}>
          <button type="button" aria-pressed={!teen} onClick={() => setTeen('')}>Everyone</button>
          {teens.map((t) => <button key={t.id} type="button" aria-pressed={teen === t.id} onClick={() => setTeen(t.id)}>{t.nickname}</button>)}
        </div>
      )}
      {error && <p className="err" role="alert">{error}</p>}
      {!rows && !error && <p className="loading" role="status">Loading activity…</p>}
      {rows && rows.length === 0 && (
        <Empty icon={filtered ? '🔎' : '🕒'} title={filtered ? 'Nothing matches' : 'No activity yet'} text={filtered ? 'Try another word or filter.' : 'Every approval, order and lesson is kept here as it happens. Nothing has happened yet — a first task is a good start.'}
          action={filtered ? undefined : <Link className="b pri wide" to="/parent/tasks/new">Add a first task</Link>} />
      )}
      {rows && rows.length > 0 && (
        <ul className="rows card act" aria-busy={busy} id="activity-list">
          {rows.map((r) => (
            <li key={r.id}><button type="button" className="row-link" onClick={() => setOpen(r)}>
              <span className={`ai k-${r.kind}`} aria-hidden="true"><Icon n={iconFor(r)} size={18} /></span>
              <span className="grow"><b className="clamp2">{actName(r)}</b><span className="muted clamp2">{actType(r)} · {r.who}{r.teen && r.who !== r.teen ? ` for ${r.teen}` : ''} · {shortWhen(r.at)}</span></span>
              {r.status && r.status !== 'Filled'
                ? <span className={`st ${r.status.toLowerCase()}`}>{r.status}</span>
                : r.amount && <span className={`amt ${r.amount.startsWith('+') ? 'up' : ''}`}>{r.amount}</span>}
            </button></li>
          ))}
        </ul>
      )}
      {next && <button type="button" className="more-btn" disabled={busy} onClick={() => load(next)}>{busy ? 'Loading…' : 'Show more'}</button>}
      {/* Shown once the list is in, so it doesn't jump down when the rows arrive. */}
      {(rows || error) && <>
        <p className="hint">Every approval and money action is kept here. Nothing can be edited or deleted.</p>
        <Disclaimer />
      </>}

      <Sheet open={!!open} onClose={() => setOpen(null)} title={open ? actName(open) : ''}>
        {open && <Details r={open} />}
      </Sheet>
    </PShell>
  )
}

function Details({ r }: { r: Row }) {
  const d = r.details as {
    lines?: { etf_code: string; name: string; amount: number; units: number | null; price: number | null }[]
    placed_at?: string; filled_at?: string | null; cancelled_at?: string | null
  }
  return (
    <>
      <div className="facts">
        <div><span>What</span><b>{actType(r)}</b></div>
        <div><span>When</span><b>{when(r.at)}</b></div>
        <div><span>Who</span><b>{r.who}</b></div>
        {r.teen && <div><span>Teen</span><b>{r.teen}</b></div>}
        {r.amount && <div><span>Amount</span><b>{r.amount}{r.kind === 'money' && r.amount.startsWith('$') ? ' practice money' : ''}</b></div>}
        {r.status && <div><span>Status</span><b>{r.status}</b></div>}
        {r.sub && !d.lines && <div className="wide"><span>Details</span><b className="norm">{r.sub}</b></div>}
      </div>
      {d.lines && (
        <>
          <h3 className="h3">Funds</h3>
          <ul className="rows card">
            {d.lines.map((l) => (
              <li key={l.etf_code} className="row-static"><span className="grow"><b>{l.etf_code}</b><span className="muted clamp2">{l.name}{l.units != null && l.price != null ? ` · ${unitsFull(Number(l.units))} units at ${money(Number(l.price))}` : ' · not bought yet'}</span></span><b>{money(Number(l.amount))}</b></li>
            ))}
          </ul>
          <div className="facts" style={{ marginTop: 12 }}>
            {d.placed_at && <div><span>Placed</span><b>{when(d.placed_at)}</b></div>}
            {d.filled_at && <div><span>Bought</span><b>{when(d.filled_at)}</b></div>}
            {d.cancelled_at && <div><span>Cancelled</span><b>{when(d.cancelled_at)}</b></div>}
            {!d.filled_at && !d.cancelled_at && <div><span>Next</span><b>Waiting for the market to open</b></div>}
          </div>
          <p className="hint">These funds and prices are made up for practice. General information, not advice.</p>
        </>
      )}
    </>
  )
}
