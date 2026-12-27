// Stage 15 (O2, O4, O5, C1, C2, C6, L6): the owner's console: what needs a look today, messages and
// complaints, one family's state, documents and the weekly figures. Families are shown by code.
// Every search, view and change is recorded, and opening a family needs a reason.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Spinner } from '../components/ui'
import { supabase } from '../lib/supabase'
import { errorText, fmtDate } from '../lib/api'
import { sydDate, whole } from '../lib/invest'
import { ABOUT } from './GetHelp'

const words = (s: string) => { const t = s.replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1) }
const Part = ({ title, children, id }: { title: string; children: ReactNode; id?: string }) => <div className="card" id={id}><b>{title}</b>{children}</div>

/** Loads one owner answer and re-uses it after each change. */
function useOwner<T>(fn: string, args?: Record<string, unknown>) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const key = JSON.stringify(args ?? {})
  const load = useCallback(async () => {
    const { data: d, error: e } = await supabase.rpc(fn, JSON.parse(key) as Record<string, unknown>)
    if (e) setError(errorText(e)); else { setError(''); setData(d as T) }
  }, [fn, key])
  useEffect(() => { void load() }, [load])
  /** Runs a change. True when it worked. */
  const run = async (name: string, a: Record<string, unknown>, take = false) => {
    setBusy(true); setError('')
    const { data: d, error: e } = await supabase.rpc(name, a)
    setBusy(false)
    if (e) { setError(errorText(e)); return false }
    if (take) setData(d as T); else await load()
    return true
  }
  return { data, error, busy, run, setData }
}
const Err = ({ text }: { text: string }) => (text ? <p className="err" role="alert">{text}</p> : null)

/* ------------------------------------------------------------------ today */

interface Today {
  open: { text: string; since: string }[]; email_on: boolean; emails_waiting: number
  notice: { is_on: boolean; level: 'info' | 'problem'; text: string; ends_at: string | null }; log: { action: string; detail: Record<string, unknown>; at: string }[]
}
export function OwnerToday({ go }: { go: (tab: 'messages' | 'money' | 'errors') => void }) {
  const { data, error, busy, run } = useOwner<Today>('owner_alerts')
  const [n, setN] = useState({ text: '', level: 'info', hours: '4' })
  if (!data) return error ? <Err text={error} /> : <Spinner />
  return (
    <div id="owner-today">
      <Err text={error} />
      <Part title="Needs a look" id="owner-alerts">
        {data.open.length ? data.open.map((a) => <div className="act alertrow" key={a.text}><div className="grow"><b>{a.text.replace(/\.? Open Messages.*$/, '')}</b><div className="lbl">Since {fmtDate(a.since)}</div></div>{/message|complaint/i.test(a.text) ? <button type="button" className="btn sm pri" onClick={() => go('messages')}>Open messages</button> : /error/i.test(a.text) ? <button type="button" className="btn sm" onClick={() => go('errors')}>Open errors</button> : /order|payment|money|price|settle/i.test(a.text) ? <button type="button" className="btn sm" onClick={() => go('money')}>Open money</button> : null}</div>) : <p className="fine">Nothing. Everything ran on time.</p>}
        {data.open.length > 0 && <p className="fine">Everything else is running normally.</p>}
      </Part>
      {!data.email_on && <Part title="Emails"><p className="warn">No email service is connected, so {data.emails_waiting} {data.emails_waiting === 1 ? 'email is' : 'emails are'} waiting.</p></Part>}
      <Part title="Message to everyone">
        {data.notice.is_on ? <><p className="okbox">Showing now: “{data.notice.text}”{data.notice.ends_at ? ` until ${fmtDate(data.notice.ends_at)}` : ''}</p>
          <button type="button" className="btn" id="notice-off" disabled={busy} onClick={() => void run('owner_notice', { p_on: false, p_text: data.notice.text })}>Take it down</button></> : <>
          <p className="fine">Shown at the top of every screen, for an outage or planned work.</p>
          <label className="fld"><span>What people should know</span><textarea rows={2} maxLength={240} id="notice-text" value={n.text} onChange={(e) => setN({ ...n, text: e.target.value })} /></label>
          <div className="row gap">
            <label className="fld"><span>Kind</span><select value={n.level} onChange={(e) => setN({ ...n, level: e.target.value })}><option value="info">Planned work</option><option value="problem">A problem now</option></select></label>
            <label className="fld"><span>Hours to show it</span><input inputMode="numeric" value={n.hours} onChange={(e) => setN({ ...n, hours: e.target.value.replace(/\D/g, '').slice(0, 3) })} /></label>
          </div>
          <button type="button" className="btn pri" id="notice-on" disabled={busy || n.text.trim().length < 10} onClick={() => void run('owner_notice', { p_on: true, p_text: n.text, p_level: n.level, p_hours: Number(n.hours) || null })}>Show it to everyone</button>
          {n.text.trim().length < 10 && <p className="fine">Write at least 10 characters first.</p>}
        </>}
      </Part>
      <details className="card"><summary><b>Owner action log</b></summary>{data.log.map((l, i) => <div className="act" key={i}><b>{words(l.action)}</b><div className="lbl">{fmtDate(l.at)} · {Object.entries(l.detail ?? {}).map(([k, v]) => `${words(k)}: ${String(v)}`).join(' · ')}</div></div>)}</details>
    </div>
  )
}

/* ------------------------------------------------------------------ messages and complaints */

interface OCase {
  id: string; ref: string; kind: string; category: string; who: string; family: string | null; family_id: string | null; urgent: boolean; status: string; created_at: string
  ack_due: string | null; acked_at: string | null; due_on: string; closed_at: string | null; outcome: string | null; by_email: boolean; write_to?: string | null; messages: { us: boolean; body: string; at: string }[]
}
interface Cases { counts: { waiting: number; late: number; complaints: number; to_acknowledge: number; safety: number | null }; cases: OCase[] }
interface SafetyCase extends OCase { how: 'chosen' | 'words' | 'staff'; check_due: boolean; age: number | null; state: string | null; notes: { body: string; at: string }[] }
export function OwnerCases({ openFamily }: { openFamily: (id: string) => void }) {
  const [show, setShow] = useState('waiting')
  const { data, error, busy, run } = useOwner<Cases>('owner_cases', useMemo(() => ({ p_status: show === 'safety' ? 'waiting' : show }), [show]))
  const safety = data?.counts.safety
  return (
    <div id="owner-cases">
      <Err text={error} />
      {!data ? !error && <Spinner /> : <>
        <div className="kv"><div><span>Waiting</span><b>{data.counts.waiting}</b></div><div><span>Late</span><b>{data.counts.late}</b></div><div><span>Open complaints</span><b>{data.counts.complaints}</b></div><div><span>To acknowledge</span><b>{data.counts.to_acknowledge}</b></div></div>
        {!!safety && show !== 'safety' && <div className="card warnbox" role="alert" id="safety-first"><b>{safety === 1 ? 'One message' : `${safety} messages`} may be about a teen’s safety</b><p className="fine">Open this before anything else.</p><button type="button" className="btn pri" onClick={() => setShow('safety')}>Open the safety list</button></div>}
        <div className="seg" role="group" aria-label="Which messages">{[...(safety == null ? [] : [['safety', `Safety${safety ? ` (${safety})` : ''}`]]), ['waiting', 'Waiting'], ['complaints', 'Complaints register'], ['closed', 'Closed'], ['all', 'All']].map(([v, l]) => <button key={v} type="button" aria-pressed={show === v} onClick={() => setShow(v)}>{l}</button>)}</div>
        {show === 'safety' ? <SafetyList openFamily={openFamily} changed={() => void run('owner_cases', {})} /> : <>
        {!data.cases.length && <p className="fine">Nothing here.</p>}
        {data.cases.map((c) => <OneCase key={c.id} c={c} busy={busy} openFamily={openFamily} mark={() => run('owner_safety_mark', { p_id: c.id, p_on: true })} send={(body, close, outcome) => run('owner_case_reply', { p_id: c.id, p_body: body, p_close: close, p_outcome: outcome || null })} />)}</>}
      </>}
    </div>
  )
}

/** The answer to send first, from the steps in the safety plan. */
const FIRST_ANSWER = 'Thank you for telling us. I believe you, and it isn’t your fault. I’m not able to keep this just between us, because I want you to be safe. I’m going to tell people whose job is to help. If you’re in danger now, call 000. You can talk to Kids Helpline any time on 1800 55 1800. Is it safe for us to write back to you here?'
/** Child protection by state (AIFS, read 25 December 2026; check every 3 months). */
const CHILD_LINES: [string, string][] = [['NSW', '13 21 11'], ['VIC', '13 12 78 after hours; in hours, North and west metro 1300 664 977, South 1300 655 795, East 1300 360 391, West rural 1800 075 599'], ['QLD', '1800 811 810, after hours 1800 177 135'], ['SA', '13 14 78'], ['WA', '1800 273 889, after hours 1800 199 008'], ['TAS', '1800 000 123'], ['ACT', '1300 556 729'], ['NT', '1800 700 250']]

/** Messages that may be about someone's safety: read only by the safety contact, with a record that can only be added to. Kept ones are looked at once a year. */
function SafetyList({ openFamily, changed }: { openFamily: (id: string) => void; changed: () => void }) {
  const { data, error, busy, run } = useOwner<SafetyCase[]>('owner_safety')
  return (
    <div id="safety-list">
      <details className="card" open><summary><b>What to do</b></summary>
        <ol className="plain-steps">
          <li><b>Danger now: call 000.</b> Someone may be hurt today, or a teen says they may end their life.</li>
          <li><b>Within the hour, answer the teen.</b> Use the ready answer. Don’t ask for details or promise to keep it secret.</li>
          <li><b>The same day, report it.</b> A crime, including any sexual abuse: police on 131 444. Harm at home: child protection in the teen’s state.</li>
          <li><b>Don’t tell the parent first,</b> and don’t close or delete anything, until police or child protection say so.</li>
          <li><b>Write down</b> who you called, when, and the reference number.</li>
        </ol>
        <details><summary>Child protection numbers</summary><ul className="plain-steps">{CHILD_LINES.map(([s, n]) => <li key={s}><b>{s}</b> {n}</li>)}</ul></details>
      </details>
      <Err text={error} />
      {!data ? !error && <Spinner /> : !data.length ? <p className="fine">Nothing here.</p> : data.map((c) => (
        <OneCase key={c.id} c={c} busy={busy} openFamily={openFamily} ready={FIRST_ANSWER}
          extra={<SafetyRecord c={c} busy={busy} note={(t) => run('owner_safety_note', { p_id: c.id, p_body: t }, true)} off={(why) => run('owner_safety_mark', { p_id: c.id, p_on: false, p_why: why }).then((ok) => { if (ok) changed(); return ok })} />}
          send={(body, close, outcome) => run('owner_case_reply', { p_id: c.id, p_body: body, p_close: close, p_outcome: outcome || null }).then((ok) => { if (ok) changed(); return ok })} />))}
    </div>
  )
}
function SafetyRecord({ c, busy, note, off }: { c: SafetyCase; busy: boolean; note: (t: string) => Promise<boolean>; off: (why: string) => Promise<boolean> }) {
  const [text, setText] = useState('')
  const [why, setWhy] = useState('')
  return (
    <div className="card soft safety-record">
      <b>Locked record</b>
      <p className="fine">{c.age ? `Teen, ${c.age}` : 'Teen'}{c.state ? `, ${c.state}` : ''}. {c.how === 'chosen' ? 'They chose “I don’t feel safe”.' : c.how === 'words' ? 'Their words suggested it.' : 'Marked by a person here.'} Lines can be added, never changed.</p>
      <ol className="talk">{c.notes.map((n, i) => <li key={i} className="us"><span className="lbl">{fmtDate(n.at)}</span><p>{n.body}</p></li>)}</ol>
      {c.check_due && <div className="card warnbox" id="safety-year"><b>Nobody has looked at this for a year</b><p className="fine">Might the police or child protection still need it? If it was never about safety, move it back below.</p>
        <button type="button" className="btn sm" disabled={busy} onClick={() => void note('Looked at again: still needed.')}>Still needed</button></div>}
      <label className="fld"><span>What happened, who you called, and the reference number</span><textarea rows={2} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} /></label>
      <button type="button" className="btn" disabled={busy || text.trim().length < 5} onClick={() => void note(text).then((ok) => { if (ok) setText('') })}>Add to the record</button>
      <details><summary>This isn’t about safety</summary>
        <label className="fld"><span>Why not (written in the record)</span><input maxLength={300} value={why} onChange={(e) => setWhy(e.target.value)} /></label>
        <button type="button" className="btn sm" disabled={busy || why.trim().length < 10} onClick={() => void off(why)}>Move back to the normal list</button><p className="fine">It is then deleted like any other message, with this record, a year after the last answer.</p></details>
    </div>
  )
}
function OneCase({ c, busy, send, openFamily, mark, ready, extra }: { c: OCase; busy: boolean; send: (body: string, close: boolean, outcome: string) => Promise<boolean>; openFamily: (id: string) => void; mark?: () => Promise<boolean>; ready?: string; extra?: ReactNode }) {
  const [body, setBody] = useState('')
  const [outcome, setOutcome] = useState('')
  return (
    <details className="card case" id={`case-${c.ref}`}>
      <summary><span className="grow"><b>{ABOUT[c.category] ?? words(c.category)}</b><span className="lbl" style={{ display: 'block' }}>{c.ref} · {words(c.who)}{c.family ? ` · family ${c.family}` : ''} · {fmtDate(c.created_at)}</span></span>
        {c.urgent && c.status !== 'closed' && <span className="chip no">Urgent</span>} <span className={`chip ${c.status === 'open' ? 'wait' : ''}`}>{c.status === 'closed' ? 'Closed' : `Due ${sydDate(c.due_on)}`}</span></summary>
      {c.kind === 'complaint' && <p className="fine">Complaint. {c.acked_at ? `Acknowledged ${fmtDate(c.acked_at)}.` : `Acknowledge by ${sydDate(c.ack_due ?? c.due_on)}.`} Answer by {sydDate(c.due_on)}.</p>}
      <ol className="talk">{(c.messages ?? []).map((m, i) => <li key={i} className={m.us ? 'us' : ''}><span className="lbl">{m.us ? 'Us' : 'Them'} · {fmtDate(m.at)}</span><p>{m.body}</p></li>)}</ol>
      {c.outcome && <p className="fine"><b>How it ended:</b> {c.outcome}</p>}
      {extra}
      <div className="row gap">{c.family_id && <button type="button" className="btn sm" onClick={() => openFamily(c.family_id!)}>Open the family</button>}
        {mark && <button type="button" className="btn sm" disabled={busy} onClick={() => void mark()}>This is about safety</button>}
        {ready && c.status !== 'closed' && <button type="button" className="btn sm" onClick={() => setBody(ready)}>Use the ready answer</button>}</div>
      {c.status !== 'closed' && <>
        <label className="fld"><span>Your answer{c.by_email || c.kind === 'recovery' ? ' (sent by email)' : ''}</span><textarea rows={3} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} /></label>
        {c.write_to && <p className="warn">No email service is connected, so this answer won’t be sent. Write to <b>{c.write_to}</b> from your own mailbox, then save the same answer here.</p>}
        {c.kind === 'complaint' && <label className="fld"><span>How it ended (needed to close)</span><input maxLength={1000} value={outcome} onChange={(e) => setOutcome(e.target.value)} /></label>}
        <div className="two"><button type="button" className="btn pri" disabled={busy || !body.trim()} onClick={() => void send(body, false, outcome).then((x) => { if (x) setBody('') })}>Send</button>
          <button type="button" className="btn" disabled={busy || (c.kind === 'complaint' && outcome.trim().length < 5)} onClick={() => void send(body, true, outcome)}>{body.trim() ? 'Send and close' : 'Close'}</button></div>
      </>}
    </details>
  )
}

/* ------------------------------------------------------------------ one family */

interface Found { family_id: string; family: string; since: string; found_by: string }
interface OneFamily {
  family_id: string; family: string; since: string; own_name: boolean; test: boolean; email: string; email_confirmed: boolean; email_problem: boolean; authenticators: number; phones: number; pin_locked: boolean
  missing: string[]; documents_due: number; identity: { status: string; reason: string | null; needs: string | null; at: string | null; method: string | null; expires_on: string | null } | null; public_role: boolean | null
  legal_changes: { part: string; fields: string[]; at: string }[]; recovery: { id: string; status: string; asked_at: string; ready_at: string | null } | null; hold_until: string | null; frozen: boolean; closing: string | null
  teens: { teen: string; age: number; locked: boolean; orders_open: number; deposits_open: number; withdrawals_open: number; steady: string | null; moving: string | null }[]
  problems: { kind: string; item: string; since: string }[]; cases: { ref: string; kind: string; status: string; due_on: string }[]; last_seen: string | null
}
export function OwnerFamily({ start }: { start: string | null }) {
  const [text, setText] = useState('')
  const [found, setFound] = useState<Found[] | null>(null)
  const [want, setWant] = useState<string | null>(start)
  const [reason, setReason] = useState('')
  const [f, setF] = useState<OneFamily | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [id, setId] = useState({ status: 'verified', reason: '', needs: 'details' })
  const [note, setNote] = useState('')
  const call = async <T,>(fn: string, a: Record<string, unknown>): Promise<T | null> => {
    setBusy(true); setError('')
    const { data, error: e } = await supabase.rpc(fn, a)
    setBusy(false)
    if (e) { setError(errorText(e)); return null }
    return data as T
  }
  const find = async () => { setF(null); setWant(null); setFound(await call<Found[]>('owner_find', { p_text: text })) }
  const open = async () => { const x = await call<OneFamily>('owner_family', { p_family: want, p_reason: reason }); if (x) { setF(x); setWant(null); setReason('') } }
  const row = (k: string, v: ReactNode) => <tr><th scope="row">{k}</th><td>{v}</td></tr>
  return (
    <div id="owner-family">
      <form className="card" onSubmit={(e) => { e.preventDefault(); void find() }}>
        <label className="fld"><span>Family code, full email, username, order or message reference</span><input id="find-text" value={text} autoComplete="off" onChange={(e) => setText(e.target.value)} /></label>
        <button type="submit" className="btn pri" disabled={busy || text.trim().length < 4}>Find</button>
        {found && !found.length && <p className="fine">Nobody matches that exactly.</p>}
        {found?.map((x) => <div className="act" key={x.family_id}><b>Family {x.family}</b><div className="lbl">Found by {x.found_by} · since {fmtDate(x.since)}</div><button type="button" className="btn sm" onClick={() => setWant(x.family_id)}>Open</button></div>)}
      </form>
      <Err text={error} />
      {want && <form className="card" onSubmit={(e) => { e.preventDefault(); void open() }}><label className="fld"><span>Why are you opening this family? It’s recorded, and the family can see that we looked.</span><input id="why" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} /></label><button type="submit" className="btn pri" disabled={busy || reason.trim().length < 5}>Open the family</button></form>}
      {f && <>
        <Part title={`Family ${f.family}${f.test ? ' (test)' : ''}${f.own_name ? ' (in their own name)' : ''}`} id="one-family">
          <table className="tbl"><tbody>
            {row('Joined', fmtDate(f.since))}{row('Last seen', f.last_seen ? fmtDate(f.last_seen) : 'Not logged in')}
            {row('Email', <>{f.email} · {f.email_confirmed ? 'confirmed' : 'not confirmed'}{f.email_problem ? ' · emails come back' : ''}</>)}
            {row('Logging in', `${f.authenticators} authenticator${f.authenticators === 1 ? '' : 's'}, ${f.phones} phone${f.phones === 1 ? '' : 's'}${f.pin_locked ? ', parent PIN locked' : ''}`)}
            {row('Still to do', f.missing.length ? f.missing.map(words).join(', ') : 'Nothing')}
            {row('Documents to accept', f.documents_due)}
            {row('Money out', f.frozen ? 'Frozen' : f.hold_until ? `Paused until ${fmtDate(f.hold_until)}` : 'Open')}
            {f.closing && row('Closing', words(f.closing))}
          </tbody></table>
        </Part>
        <Part title="Identity">
          <p className="fine">{f.identity ? <>{words(f.identity.status)}{f.identity.at ? `, ${fmtDate(f.identity.at)}` : ''}{f.identity.reason ? `. “${f.identity.reason}”` : ''}</> : 'Not sent yet'}{f.public_role ? ' · Says yes to an important public role' : ''}</p>
          {f.identity && <>
            <div className="row gap"><label className="fld"><span>Result</span><select id="id-status" value={id.status} onChange={(e) => setId({ ...id, status: e.target.value })}><option value="verified">Verified</option><option value="review">Keep reviewing</option><option value="needs_more_info">Needs more information</option><option value="failed">Not confirmed</option></select></label>
              {id.status === 'needs_more_info' && <label className="fld"><span>What from them</span><select value={id.needs} onChange={(e) => setId({ ...id, needs: e.target.value })}><option value="details">Fix their details</option><option value="document">Show an ID document</option></select></label>}</div>
            <label className="fld"><span>Reason (the parent reads this)</span><input value={id.reason} maxLength={300} onChange={(e) => setId({ ...id, reason: e.target.value })} /></label>
            <button type="button" className="btn" id="id-save" disabled={busy} onClick={() => void call<OneFamily>('owner_identity', { p_family: f.family_id, p_status: id.status, p_reason: id.reason || null, p_needs: id.needs }).then((x) => x && setF(x))}>Save the result</button></>}
          {f.legal_changes.length > 0 && <details><summary>Changes to legal details ({f.legal_changes.length})</summary>{f.legal_changes.map((l, i) => <div className="lbl" key={i}>{fmtDate(l.at)} · {words(l.part)}: {l.fields.map((x) => words(x).toLowerCase()).join(', ')}</div>)}</details>}
        </Part>
        {f.recovery && <Part title="Lost authenticator" id="owner-recovery">
          {f.recovery.status === 'asked' ? <><p className="fine">Asked {fmtDate(f.recovery.asked_at)}. Check who asked by the email on file and their identity check. Never by a phone number or address they give you now.</p>
            <label className="fld"><span>How you checked</span><input id="rec-note" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} /></label>
            <div className="two"><button type="button" className="btn pri" disabled={busy || note.trim().length < 10} onClick={() => void call<OneFamily>('owner_recovery', { p_id: f.recovery!.id, p_yes: true, p_note: note }).then((x) => x && setF(x))}>Approve and start the wait</button>
              <button type="button" className="btn" disabled={busy || note.trim().length < 10} onClick={() => void call<OneFamily>('owner_recovery', { p_id: f.recovery!.id, p_yes: false, p_note: note }).then((x) => x && setF(x))}>Refuse</button></div></>
            : <p className="fine">Approved. They can finish after {fmtDate(f.recovery.ready_at!)}. They can stop it at any time.</p>}
        </Part>}
        <Part title="Teens"><table className="tbl"><thead><tr><th scope="col">Teen</th><th scope="col">Age</th><th scope="col">Orders</th><th scope="col">Money in</th><th scope="col">Money out</th><th scope="col">Steady</th></tr></thead>
          <tbody>{f.teens.map((t) => <tr key={t.teen}><td>{t.teen}{t.locked ? ' (PIN locked)' : ''}{t.moving ? ' (moving to own name)' : ''}</td><td>{t.age}</td><td>{t.orders_open} open</td><td>{t.deposits_open} open</td><td>{t.withdrawals_open} open</td><td>{words(t.steady ?? 'none')}</td></tr>)}</tbody></table></Part>
        {f.problems.length > 0 && <Part title="Money differences">{f.problems.map((p, i) => <div className="act" key={i}><b>{words(p.kind)} {p.item}</b><div className="lbl">Since {fmtDate(p.since)}</div></div>)}</Part>}
        {f.cases.length > 0 && <Part title="Messages">{f.cases.map((c) => <div className="lbl" key={c.ref}>{c.ref} · {words(c.kind)} · {words(c.status)}</div>)}</Part>}
      </>}
    </div>
  )
}

/* ------------------------------------------------------------------ documents */

interface Live { id: string; kind: string; version: number; title: string; summary: string; body: string; changes: string | null; published_at: string; effective_on: string | null; placeholders: number; accepted: number }
interface Draft { kind: string; title: string; summary: string; body: string; changes: string; saved_at: string }

/** Lines added and taken away between two versions (longest common run of lines). */
export function lineDiff(a: string, b: string): { t: ' ' | '+' | '-'; s: string }[] {
  const x = a.split('\n'), y = b.split('\n')
  const L = Array.from({ length: x.length + 1 }, () => new Uint16Array(y.length + 1))
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1])
  const out: { t: ' ' | '+' | '-'; s: string }[] = []
  let i = 0, j = 0
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) { out.push({ t: ' ', s: x[i] }); i++; j++ }
    else if (i < x.length && (j >= y.length || L[i + 1][j] >= L[i][j + 1])) out.push({ t: '-', s: x[i++] })
    else out.push({ t: '+', s: y[j++] })
  }
  return out
}
export function OwnerDocuments() {
  const { data, error, busy, run } = useOwner<{ live: Live[]; drafts: Draft[] }>('owner_documents')
  const [kind, setKind] = useState('terms')
  const [d, setD] = useState({ title: '', summary: '', body: '', changes: '' })
  const [from, setFrom] = useState('')
  const [fee, setFee] = useState(false)
  const [sure, setSure] = useState(false)
  const mine = useMemo(() => data?.live.filter((x) => x.kind === kind) ?? [], [data, kind])
  const latest = mine[0]
  const draft = data?.drafts.find((x) => x.kind === kind)
  useEffect(() => { const s = draft ?? latest; if (s) setD({ title: s.title, summary: s.summary, body: s.body, changes: draft?.changes ?? '' }); setSure(false) }, [kind, draft?.saved_at, latest?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const diff = useMemo(() => (latest && d.body !== latest.body ? lineDiff(latest.body, d.body).filter((l) => l.t !== ' ' && l.s.trim()) : []), [latest, d.body])
  if (!data) return error ? <Err text={error} /> : <Spinner />
  // Words in brackets that people fill in themselves (a form to copy, a button's name) aren't blanks.
  const holes = ([d.title, d.summary, d.changes, d.body].join('\n').match(/\[[^\]]{3,}\]/g) ?? []).filter((h) => !/^\[(your .*|make a complaint)\]$/i.test(h)).length
  // The server refuses these too (owner_document_publish); here Publish says so before it's tapped.
  const unfilled = draft ? [draft.title, draft.summary, draft.changes, draft.body].join('\n').split(/\[fill in/i).length - 1 : 0
  return (
    <div id="owner-documents">
      <Err text={error} />
      <div className="card"><label className="fld"><span>Document</span><select id="doc-kind" value={kind} onChange={(e) => setKind(e.target.value)}>{[...new Set(data.live.map((x) => x.kind))].map((k) => <option key={k} value={k}>{data.live.find((x) => x.kind === k)!.title.replace('{{app_name}}', '…')}</option>)}</select></label>
        <table className="tbl"><thead><tr><th scope="col">Version</th><th scope="col">Published</th><th scope="col">Starts</th><th scope="col">Accepted by</th><th scope="col">Blanks</th></tr></thead><tbody>{mine.map((v) => <tr key={v.id}><td>{v.version}</td><td>{sydDate(v.published_at.slice(0, 10))}</td><td>{v.effective_on ? sydDate(v.effective_on) : 'At once'}</td><td>{v.accepted}</td><td>{v.placeholders}</td></tr>)}</tbody></table>
      </div>
      <div className="card"><b>{draft ? `Draft, saved ${fmtDate(draft.saved_at)}` : 'New version'}</b>
        <label className="fld"><span>Title</span><input value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} /></label>
        <label className="fld"><span>In one line</span><input value={d.summary} onChange={(e) => setD({ ...d, summary: e.target.value })} /></label>
        <label className="fld"><span>What changed, in plain words (parents see this first)</span><textarea rows={3} id="doc-what" value={d.changes} onChange={(e) => setD({ ...d, changes: e.target.value })} /></label>
        <label className="fld"><span>The whole text (## for a heading, - for a list, **bold**)</span><textarea rows={14} id="doc-body" value={d.body} onChange={(e) => setD({ ...d, body: e.target.value })} /></label>
        {holes > 0 && <p className="warn">{holes} blanks in [square brackets] still need real words.</p>}
        <button type="button" className="btn pri" id="doc-save" disabled={busy} onClick={() => void run('owner_document_draft', { p_kind: kind, p_title: d.title, p_summary: d.summary, p_body: d.body, p_changes: d.changes }, true)}>Save the draft</button>
      </div>
      {diff.length > 0 && <details className="card" id="doc-diff"><summary><b>Compared with version {latest?.version}: {diff.filter((l) => l.t === '+').length} lines added, {diff.filter((l) => l.t === '-').length} removed</b></summary>
        <div className="diff">{diff.map((l, i) => l.t === '+' ? <ins key={i}>{l.s}</ins> : <del key={i}>{l.s}</del>)}</div></details>}
      {draft && <div className="card"><b>Publish</b>
        <p className="fine">Parents are told, and new investing waits until they accept it. A fee change needs 30 days’ notice.</p>
        <div className="row gap"><label className="fld"><span>Starts on (empty for today)</span><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="fld"><span>Changes a fee</span><input type="checkbox" checked={fee} onChange={(e) => setFee(e.target.checked)} /></label></div>
        {unfilled > 0 ? <p className="warn" id="doc-unfilled">This draft can’t be published yet: {unfilled === 1 ? 'one blank is' : `${unfilled} blanks are`} still marked [FILL IN. Type the real details in, then save the draft.</p>
          : sure ? <button type="button" className="btn pri" id="doc-publish-yes" disabled={busy} onClick={() => void run('owner_document_publish', { p_kind: kind, p_effective_on: from || null, p_fee_change: fee }, true)}>Yes, publish to every family</button>
          : <button type="button" className="btn" id="doc-publish" onClick={() => setSure(true)}>Publish this draft</button>}
      </div>}
    </div>
  )
}

/* ------------------------------------------------------------------ weekly figures */

interface Figures { hidden_below: number; families: number | null; steady: number | null; cash_held: number | null; weeks: (Record<'invited' | 'signed_up' | 'opened' | 'first_money' | 'active' | 'lessons' | 'tasks', number | null> & { week: string })[] }
export function OwnerFigures() {
  const { data, error } = useOwner<Figures>('owner_figures')
  if (!data) return error ? <Err text={error} /> : <Spinner />
  const few = `Under ${data.hidden_below}`
  const cols: [keyof Figures['weeks'][number], string][] = [['invited', 'Invited'], ['signed_up', 'Signed up'], ['opened', 'Opened account'], ['first_money', 'First money'], ['active', 'Active'], ['lessons', 'Lessons'], ['tasks', 'Tasks']]
  return (
    <div id="owner-figures">
      <p className="fine">Real families only: test and demo families are left out. Numbers under {data.hidden_below} are hidden, so nobody can be picked out.</p>
      <div className="kv"><div><span>Families</span><b>{data.families ?? few}</b></div><div><span>Steady plans on</span><b>{data.steady ?? few}</b></div><div><span>Cash held</span><b>{data.cash_held == null ? few : whole(data.cash_held)}</b></div></div>
      <div className="card" style={{ overflowX: 'auto' }} tabIndex={0} role="region" aria-label="By week"><table className="tbl"><thead><tr><th scope="col">Week of</th>{cols.map(([k, l]) => <th scope="col" key={String(k)}>{l}</th>)}</tr></thead>
        <tbody>{data.weeks.map((w) => <tr key={w.week}><td>{sydDate(w.week)}</td>{cols.map(([k]) => <td key={String(k)}>{(w[k] as number | null) ?? few}</td>)}</tr>)}</tbody></table></div>
    </div>
  )
}
