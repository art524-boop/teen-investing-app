// Stage 15: the owner's money screen: the daily check, things to look at, prices held back, jobs,
// the market calendar, fees and which providers are connected. Families are shown by code only.
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Spinner } from '../components/ui'
import { supabase } from '../lib/supabase'
import { errorText, fmtDate } from '../lib/api'
import { money, sydDate } from '../lib/invest'

interface Look {
  recon: { ran_at: string; teens: number; differences: number } | null
  issues: { id: number; family: string; kind: string; item: string; detail: Record<string, unknown>; first_seen: string }[]
  flags: { id: string; family_id: string; family: string; kind: string; detail: Record<string, unknown>; at: string }[]
  frozen: { family_id: string; family: string; since: string; by_owner: boolean; reason: string | null }[]
  price_checks: { etf_code: string; date: string; price: number; previous: number | null }[]
  jobs: { job: string; problem: string; since: string | null }[]
  job_items: { job: string; attempts: number; error: string | null; since: string }[]
  calendar_missing: unknown
  calendar: { day: string; name: string; closes_at: string | null }[]
  providers: { kind: string; provider: string; live: boolean; keys_ready: boolean }[] | null
  distributions: { id: string | number; etf_code: string; ex_date: string; pay_date: string; per_unit: number }[]
}
interface Kept { kept: number; next_goes: string | null; keep_years: number }
const words = (s: string) => { const t = s.replace(/_/g, ' '); return t[0]?.toUpperCase() + t.slice(1) }
const detail = (d: Record<string, unknown>) => Object.entries(d).map(([k, v]) => `${words(k)}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' · ')

interface Fund { code: string; name: string; short_name: string; category: string; fee: number; risk: string; description: string; status: string; status_note: string | null; documents_version: number; holders: number }
interface FundsLook { funds: Fund[]; categories: { code: string; title: string }[]; history: { id: number; code: string; at: string; was: Record<string, unknown>; now: Record<string, unknown>; note: string }[] }
const RISKS = ['Lowest', 'Lower', 'Medium', 'Higher', 'Highest']
const STATUS: [string, string][] = [['open', 'Open'], ['closed_to_new', 'Closed to new money'], ['suspended', 'Trading paused'], ['closed', 'Closed']]
const changes = (was: Record<string, unknown>, now: Record<string, unknown>) => Object.keys(now).map((k) => <li key={k}>{words(k)}: <s>{String(was[k] ?? 'none')}</s> → <b>{String(now[k] ?? 'none')}</b></li>)

/** Fund details: look at the change first, then save it with a reason. Every old value is kept. */
function Funds() {
  const [d, setD] = useState<FundsLook | null>(null)
  const [f, setF] = useState<Fund | null>(null)
  const [docs, setDocs] = useState(false)
  const [note, setNote] = useState('')
  const [look, setLook] = useState<{ was: Record<string, unknown>; now: Record<string, unknown> } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const load = useCallback(async () => { const { data, error: e } = await supabase.rpc('owner_funds'); if (e) setError(errorText(e)); else setD(data as FundsLook) }, [])
  useEffect(() => { void load() }, [load])
  const set = (x: Partial<Fund>) => { setLook(null); setF((v) => v && { ...v, ...x }) }
  const send = async (p_look: boolean) => {
    if (!f) return
    if (!String(f.fee).trim()) { setError('Type the yearly fee. Use 0 if there is none.'); return }
    setBusy(true); setError('')
    const { name, short_name, category, fee, risk, description, status, status_note } = f
    const { data, error: e } = await supabase.rpc('owner_fund_save', { p_code: f.code, p_change: { name, short_name, category, fee: Number(fee), risk, description, status, status_note: status_note || null, new_documents: docs }, p_note: note, p_look })
    setBusy(false)
    if (e) { setError(errorText(e)); return }
    if (p_look) { setLook(data as { was: Record<string, unknown>; now: Record<string, unknown> }); return }
    setLook(null); setF(null); setNote(''); setDocs(false); await load()
  }
  const text = (k: 'name' | 'short_name' | 'description' | 'status_note', label: string, max: number) => <label className="fld"><span>{label}</span><input value={f?.[k] ?? ''} maxLength={max} onChange={(e) => set({ [k]: e.target.value })} /></label>
  const pick = (k: 'category' | 'risk' | 'status', label: string, items: [string, string][]) => <label className="fld"><span>{label}</span><select value={f?.[k]} onChange={(e) => set({ [k]: e.target.value })}>{items.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
  return (
    <div className="card" id="owner-funds">
      <b>Fund details</b>
      <p className="fine">Families see a change the next time they open the app. A fund closed to new money keeps its holders.</p>
      <label className="fld"><span>Fund</span><select id="fund-pick" value={f?.code ?? ''} onChange={(e) => { setLook(null); setError(''); setDocs(false); setNote(''); setF(d?.funds.find((x) => x.code === e.target.value) ?? null) }}><option value="">Choose a fund</option>{d?.funds.map((x) => <option key={x.code} value={x.code}>{x.code} · {x.short_name}{x.status !== 'open' ? ` (${STATUS.find((s) => s[0] === x.status)?.[1]})` : ''}</option>)}</select></label>
      {f && <>
        <p className="fine">{f.holders} {f.holders === 1 ? 'teen holds' : 'teens hold'} it. Documents version {f.documents_version}.</p>
        {text('name', 'Full name', 80)}{text('short_name', 'Short name', 40)}
        {pick('category', 'Category', (d?.categories ?? []).map((c) => [c.code, c.title]))}
        <label className="fld"><span>Yearly fee (% of value)</span><input inputMode="decimal" id="fund-fee" value={String(f.fee)} onChange={(e) => set({ fee: e.target.value.replace(/[^0-9.]/g, '') as unknown as number })} /></label>
        {pick('risk', 'Risk', RISKS.map((r) => [r, r]))}{text('description', 'What it holds', 400)}
        {pick('status', 'Status', STATUS)}{text('status_note', 'What families are told about the status', 200)}
        <label className="switch"><input type="checkbox" checked={docs} onChange={(e) => { setLook(null); setDocs(e.target.checked) }} /><span>The issuer has new documents: ask parents to look again before the next order</span></label>
        <label className="fld"><span>Why (kept in the history)</span><input id="fund-note" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></label>
        {look && <div className="note info" id="fund-look"><div><b>This would change</b><ul>{changes(look.was, look.now)}</ul></div></div>}
        <button type="button" className="btn sm pri" id="fund-save" disabled={busy} onClick={() => void send(!look)}>{look ? 'Save this change' : 'See what would change'}</button>
      </>}
      {error && <p className="err" role="alert">{error}</p>}
      {!!d?.history.length && <details><summary>History ({d.history.length})</summary>{d.history.map((h) => <div className="act" key={h.id}><b>{h.code} · {fmtDate(h.at)}</b><div className="lbl">{h.note}</div><ul>{changes(h.was, h.now)}</ul></div>)}</details>}
    </div>
  )
}

export default function OwnerMoney() {
  const [d, setD] = useState<Look | null>(null)
  const [kept, setKept] = useState<Kept | null>(null)
  const [fees, setFees] = useState<{ kind: string; flat: number; percent: number; starts_on: string }[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [cal, setCal] = useState({ day: '', name: '', closes: '' })
  const [fee, setFee] = useState({ kind: 'now', flat: '0', percent: '0', from: '', note: '' })
  const [ask, setAsk] = useState<{ text: string; fn: string; args: Record<string, unknown> } | null>(null)
  const load = useCallback(async () => {
    const [a, b, c] = await Promise.all([supabase.rpc('owner_money'), supabase.rpc('owner_records_look'), supabase.from('fee_schedule').select('kind, flat, percent, starts_on').order('starts_on', { ascending: false })])
    const e = a.error ?? b.error ?? c.error
    if (e) return setError(errorText(e))
    setD(a.data as Look); setKept(b.data as Kept); setFees(c.data ?? [])
  }, [])
  useEffect(() => { void load() }, [load])
  const run = async (fn: string, args: Record<string, unknown>) => {
    setBusy(true); setError(''); setAsk(null)
    const { error: e } = await supabase.rpc(fn, args)
    setBusy(false)
    if (e) { setError(errorText(e)); return false }
    await load(); return true
  }
  if (!d) return error ? <p className="err" role="alert">{error}</p> : <Spinner />
  const Part = ({ title, none, children }: { title: string; none?: string | false; children?: ReactNode }) => <div className="card"><b>{title}</b>{none ? <p className="fine">{none}</p> : children}</div>
  const ok = d.recon && d.recon.differences === 0
  const missing = Array.isArray(d.calendar_missing) ? d.calendar_missing.join(', ') : d.calendar_missing ? String(d.calendar_missing) : ''
  return (
    <div id="owner-money">
      <p className="fine">Families are shown by their code only. Every change you make here is recorded.</p>
      {error && <p className="err" role="alert">{error}</p>}
      {ask && <div className="card" role="alertdialog" aria-label="Please confirm"><b>{ask.text}</b><div className="row gap" style={{ marginTop: 8 }}><button type="button" className="btn sm pri" id="owner-yes" disabled={busy} onClick={() => void run(ask.fn, ask.args)}>Yes</button><button type="button" className="btn sm" onClick={() => setAsk(null)}>No</button></div></div>}
      <Part title="Daily money check">
        <p className={ok ? 'okbox' : 'fine'}>{!d.recon ? 'Not run yet.' : `${fmtDate(d.recon.ran_at)}: ${d.recon.teens} accounts checked, ${d.recon.differences ? `${d.recon.differences} different` : 'all agree'}.`}</p>
        {d.issues.map((i) => <div className="act" key={i.id}><b>{words(i.kind)}{i.item ? ` · ${i.item}` : ''}</b><div className="lbl">Family {i.family} · since {fmtDate(i.first_seen)} · {detail(i.detail)}</div></div>)}
      </Part>
      <Part title={`To look at (${d.flags.length})`} none={!d.flags.length && 'Nothing waiting.'}>
        {d.flags.map((f) => <div className="act" key={f.id}><b>{words(f.kind)}</b><div className="lbl">Family {f.family} · {fmtDate(f.at)} · {detail(f.detail)}</div>
          <div className="row gap" style={{ marginTop: 6 }}>
            <button type="button" className="btn sm" disabled={busy} onClick={() => void run('owner_flag_review', { p_id: f.id, p_fine: true, p_note: null })}>It’s fine</button>
            <button type="button" className="btn sm" disabled={busy} onClick={() => setAsk({ text: `Stop this and freeze money out for family ${f.family}?`, fn: 'owner_flag_review', args: { p_id: f.id, p_fine: false, p_note: null } })}>Stop it</button>
          </div></div>)}
      </Part>
      <Part title="Money out frozen" none={!d.frozen.length && 'No family is frozen.'}>
        {d.frozen.map((z) => <div className="act" key={z.family_id}><b>Family {z.family}</b><div className="lbl">Since {fmtDate(z.since)} · {z.by_owner ? 'by you' : 'by the parent'}{z.reason ? ` · ${words(z.reason)}` : ''}</div>
          {z.by_owner && <button type="button" className="btn sm" disabled={busy} onClick={() => setAsk({ text: `Let family ${z.family} withdraw again?`, fn: 'owner_freeze', args: { p_family: z.family_id, p_on: false, p_note: null } })}>Unfreeze</button>}</div>)}
      </Part>
      <Part title="Prices held back" none={!d.price_checks.length && 'No unusual prices.'}>
        {d.price_checks.map((p) => <div className="act" key={p.etf_code + p.date}><b>{p.etf_code} · {sydDate(p.date)}</b><div className="lbl">{money(Number(p.price))}, was {p.previous ? money(Number(p.previous)) : 'unknown'}</div>
          <div className="row gap" style={{ marginTop: 6 }}><button type="button" className="btn sm" disabled={busy} onClick={() => setAsk({ text: `Use ${money(Number(p.price))} for ${p.etf_code}?`, fn: 'owner_price_check', args: { p_etf: p.etf_code, p_date: p.date, p_accept: true } })}>It’s right</button><button type="button" className="btn sm" disabled={busy} onClick={() => void run('owner_price_check', { p_etf: p.etf_code, p_date: p.date, p_accept: false })}>It’s wrong</button></div></div>)}
      </Part>
      <Part title="Jobs" none={!d.jobs.length && !d.job_items.length && 'Every job ran on time.'}>
        {d.jobs.map((j) => <div className="act" key={j.job + j.problem}><b>{words(j.job)}</b><div className="lbl">{words(j.problem)}{j.since ? ` · since ${fmtDate(j.since)}` : ''}</div></div>)}
        {d.job_items.map((j, i) => <div className="act" key={i}><b>{words(j.job)}: one item failed</b><div className="lbl">{j.attempts} tries since {fmtDate(j.since)} · {j.error}</div></div>)}
      </Part>
      <Part title="Market holidays and early closes">
        {missing && <p className="warn">Dates still needed for: {missing}</p>}
        <table className="tbl"><tbody>{d.calendar.slice(0, 16).map((c) => <tr key={c.day}><td>{sydDate(c.day)}</td><td>{c.name}{c.closes_at ? `, closes ${c.closes_at.slice(0, 5)}` : ''}</td><td><button type="button" className="btn sm" disabled={busy} aria-label={`Remove ${c.name}`} onClick={() => setAsk({ text: `Remove ${c.name}, ${sydDate(c.day)}?`, fn: 'owner_calendar_remove', args: { p_day: c.day } })}>Remove</button></td></tr>)}</tbody></table>
        <div className="row gap">
          <label className="fld"><span>Day</span><input type="date" value={cal.day} onChange={(e) => setCal({ ...cal, day: e.target.value })} /></label>
          <label className="fld"><span>Name</span><input value={cal.name} maxLength={60} onChange={(e) => setCal({ ...cal, name: e.target.value })} /></label>
          <label className="fld"><span>Closes early at (optional)</span><input type="time" value={cal.closes} onChange={(e) => setCal({ ...cal, closes: e.target.value })} /></label>
        </div>
        <button type="button" className="btn" disabled={busy || !cal.day || !cal.name.trim()} onClick={() => void run('owner_calendar_save', { p_day: cal.day, p_name: cal.name.trim(), p_closes_at: cal.closes || null }).then((x) => x && setCal({ day: '', name: '', closes: '' }))}>Save this day</button>
      </Part>
      <Funds />
      <Part title="Fees">
        <table className="tbl"><thead><tr><th scope="col">Order</th><th scope="col">Fee</th><th scope="col">From</th></tr></thead><tbody>{fees.map((f) => <tr key={f.kind + f.starts_on}><td>{f.kind === 'now' ? 'Buy' : 'Sell'}</td><td>{money(Number(f.flat))} + {Number(f.percent)}%</td><td>{sydDate(f.starts_on)}</td></tr>)}</tbody></table>
        <p className="fine">A new fee starts at least 30 days from today, and every parent is told. Steady plan and milestone orders have no order fee.</p>
        <div className="row gap">
          <label className="fld"><span>Order</span><select value={fee.kind} onChange={(e) => setFee({ ...fee, kind: e.target.value })}><option value="now">Buy</option><option value="sell">Sell</option></select></label>
          <label className="fld"><span>Dollars an order</span><input inputMode="decimal" value={fee.flat} onChange={(e) => setFee({ ...fee, flat: e.target.value.replace(/[^\d.]/g, '') })} /></label>
          <label className="fld"><span>Percent of the order</span><input inputMode="decimal" value={fee.percent} onChange={(e) => setFee({ ...fee, percent: e.target.value.replace(/[^\d.]/g, '') })} /></label>
          <label className="fld"><span>Starts on</span><input type="date" value={fee.from} onChange={(e) => setFee({ ...fee, from: e.target.value })} /></label>
        </div>
        <button type="button" className="btn" disabled={busy || !fee.from} onClick={() => setAsk({ text: `Charge ${money(Number(fee.flat) || 0)} + ${Number(fee.percent) || 0}% on every ${fee.kind === 'now' ? 'buy' : 'sell'} order from ${sydDate(fee.from)}, and tell every parent?`, fn: 'owner_fee_save', args: { p_kind: fee.kind, p_flat: Number(fee.flat) || 0, p_percent: Number(fee.percent) || 0, p_starts_on: fee.from, p_note: null } })}>Save this fee</button>
      </Part>
      <Part title="Payments from funds" none={!d.distributions.length && 'None recorded.'}>
        <table className="tbl"><thead><tr><th scope="col">Fund</th><th scope="col">Per unit</th><th scope="col">Paid</th></tr></thead><tbody>{d.distributions.map((x) => <tr key={x.id}><td>{x.etf_code}</td><td>${Number(x.per_unit).toFixed(4)}</td><td>{sydDate(x.pay_date)}</td></tr>)}</tbody></table>
      </Part>
      <Part title="Providers">
        <table className="tbl"><thead><tr><th scope="col">Job</th><th scope="col">Provider</th><th scope="col">State</th></tr></thead><tbody>{(d.providers ?? []).map((p) => <tr key={p.kind}><td>{words(p.kind)}</td><td>{p.provider === 'stub' ? 'Stand-in' : p.provider}</td><td>{p.live ? 'Live' : p.keys_ready ? 'Keys ready, off' : 'Not connected'}</td></tr>)}</tbody></table>
        {kept && <p className="fine">Closed accounts with money records kept: {kept.kept}{kept.next_goes ? `, the first goes on ${sydDate(kept.next_goes)}` : ''}. Kept for {kept.keep_years} years.</p>}
      </Part>
    </div>
  )
}
