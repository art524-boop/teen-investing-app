import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Layout } from '../../components/Layout'
import { ParentTabs } from '../../components/Tabs'
import { Sheet, Spinner } from '../../components/ui'
import { Disc } from '../../components/invest'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { useFamily } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'
import { money, units } from '../../lib/invest'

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

const DAY = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', day: 'numeric', month: 'short', year: 'numeric' })
const TIME = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', hour: 'numeric', minute: '2-digit' })
const WHEN = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const dayKey = (iso: string) => DAY.format(new Date(iso)).toUpperCase()

// Simple line icons (no third-party icon set).
const ICON: Record<string, string> = {
  buy: 'M4 19h16M7 15l4-4 3 3 5-6M15 8h4v4',
  deposit: 'M12 4v12M7 11l5 5 5-5M5 20h14',
  milestone: 'M6 21V4M6 4h11l-2 4 2 4H6',
  plan: 'M4 6h16M4 12h16M4 18h10',
  task: 'M5 12l4 4 10-10',
  shoutout: 'M4 10v4h3l6 4V6L7 10zM17 9a4 4 0 010 6',
  learning: 'M3 8l9-4 9 4-9 4zM7 10v5c0 1.5 2.5 3 5 3s5-1.5 5-3v-5',
  account: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',
}

/** Parent → Activity: everything from the family's audit log and orders, newest first. Read-only. */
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

  // Debounce the search box.
  useEffect(() => { const t = setTimeout(() => setSearch(q.trim()), 300); return () => clearTimeout(t) }, [q])

  const load = useCallback(async (before: string | null) => {
    const my = ++gen.current
    setBusy(true)
    const { data, error: e } = await supabase.rpc('activity_feed', {
      p_teen: teen || null, p_kind: kind, p_search: search || null, p_before: before, p_limit: 40,
    })
    if (my !== gen.current) return
    setBusy(false)
    if (e) { setError(errorText(e)); return }
    setError('')
    const d = data as { rows: Row[]; next: string | null }
    setRows((old) => (before && old ? [...old, ...d.rows] : d.rows))
    setNext(d.next)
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
    if (rowCount <= 40) void load(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveKey])

  const groups = useMemo(() => {
    const out: { day: string; rows: Row[] }[] = []
    for (const r of rows ?? []) {
      const d = dayKey(r.at)
      if (!out.length || out[out.length - 1].day !== d) out.push({ day: d, rows: [] })
      out[out.length - 1].rows.push(r)
    }
    return out
  }, [rows])

  return (
    <Layout side="parent" title="Activity" tabs={<ParentTabs />}>
      <h1>Activity</h1>
      <p className="lead" style={{ marginTop: 0 }}>Everything your family did, newest first. Nobody can change or delete these entries.</p>
      <label className="sr-only" htmlFor="act-q">Search activity</label>
      <input id="act-q" type="search" placeholder="Search activity…" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="chips" role="group" aria-label="Show" style={{ marginTop: 8 }}>
        {KINDS.map(([k, n]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{n}</button>)}
      </div>
      {teens.length > 1 && (
        <div className="chips" role="group" aria-label="Teen">
          <button type="button" aria-pressed={!teen} onClick={() => setTeen('')}>Everyone</button>
          {teens.map((t) => <button key={t.id} type="button" aria-pressed={teen === t.id} onClick={() => setTeen(t.id)}>{t.nickname}</button>)}
        </div>
      )}
      {error && <p className="err" role="alert">{error}</p>}
      {!rows && !error && <Spinner label="Loading activity…" />}
      {rows && rows.length === 0 && (
        <div className="card lock"><p className="fine" style={{ margin: 0 }}>{search || kind !== 'all' || teen ? 'Nothing matches. Try another word or filter.' : 'Nothing here yet. Approvals, orders and learning show up here as they happen.'}</p></div>
      )}
      <div aria-live="polite" aria-busy={busy}>
        {groups.map((g) => (
          <section key={g.day} aria-label={g.day}>
            <h2 className="dayh">{g.day}</h2>
            <div className="card actlist">
              {g.rows.map((r) => (
                <button key={r.id} type="button" className="arow" onClick={() => setOpen(r)}
                  aria-label={`${r.title}${r.sub ? `, ${r.sub}` : ''}, by ${r.who}${r.teen ? ` for ${r.teen}` : ''}, ${TIME.format(new Date(r.at))}${r.status ? `, ${r.status}` : ''}${r.amount ? `, ${r.amount}` : ''}`}>
                  <span className={`aico k-${r.kind}`} aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={ICON[r.icon] ?? ICON.account} /></svg>
                  </span>
                  <span className="amid">
                    <b>{r.title}</b>
                    <span className="lbl">{r.who}{r.teen && r.who !== r.teen ? ` · for ${r.teen}` : ''} · {TIME.format(new Date(r.at))}</span>
                  </span>
                  <span className="aright">
                    {r.status === 'Filled' && <><b>{r.amount}</b><span className="lbl">Filled</span></>}
                    {r.status && r.status !== 'Filled' && <><span className={`chip ${r.status === 'Waiting' ? 'wait' : 'grey'}`}>{r.status}</span><span className="lbl">{r.amount}</span></>}
                    {!r.status && r.amount && <b className={r.amount.startsWith('+') ? 'up' : ''}>{r.amount}</b>}
                  </span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
      {next && <button type="button" className="btn wide" disabled={busy} onClick={() => load(next)}>{busy ? 'Loading…' : 'Show more'}</button>}

      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.title ?? ''}>
        {open && <Details r={open} />}
        <button type="button" className="btn wide" onClick={() => setOpen(null)}>Close</button>
      </Sheet>
    </Layout>
  )
}

function Details({ r }: { r: Row }) {
  const d = r.details as {
    lines?: { etf_code: string; name: string; amount: number; units: number | null; price: number | null }[]
    placed_at?: string; filled_at?: string | null; cancelled_at?: string | null; reason?: string
  }
  return (
    <div>
      <p className="fine" style={{ marginTop: 0 }}>{WHEN.format(new Date(r.at))} · by {r.who}{r.teen ? ` · for ${r.teen}` : ''}</p>
      {r.sub && <p>{r.sub}</p>}
      {r.status && <p><span className={`chip ${r.status === 'Filled' ? 'ok' : r.status === 'Waiting' ? 'wait' : 'grey'}`}>{r.status}</span> {r.amount}</p>}
      {d.lines && (
        <>
          <ul className="fine">
            {d.lines.map((l) => (
              <li key={l.etf_code}><b>{l.etf_code}</b> {l.name}: {money(Number(l.amount))}
                {l.units != null && l.price != null ? ` · ${units(Number(l.units))} units at ${money(Number(l.price))}` : ' · not bought yet'}</li>
            ))}
          </ul>
          <ol className="steps">
            {d.placed_at && <li className="on"><span>Placed</span><span>{WHEN.format(new Date(d.placed_at))}</span></li>}
            {d.filled_at && <li className="on"><span>Filled</span><span>{WHEN.format(new Date(d.filled_at))}</span></li>}
            {d.cancelled_at && <li className="x"><span>Cancelled</span><span>{WHEN.format(new Date(d.cancelled_at))}</span></li>}
            {!d.filled_at && !d.cancelled_at && <li><span>Waiting for the market</span><span /></li>}
          </ol>
          <p className="fine">Practice money.</p>
          <Disc />
        </>
      )}
      {!d.lines && r.amount && <p>{r.amount}{r.kind === 'money' ? ' · practice money' : ''}</p>}
    </div>
  )
}
