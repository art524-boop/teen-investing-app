// Stage 15 (C1, C2, L4): asking for help, complaining, and asking about personal information.
// Works signed in (answers arrive in the app) and signed out (answers go to the email given).
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useSearchParams } from '../lib/router'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { callFn, errorText, fmtDate } from '../lib/api'
import { sydDate } from '../lib/invest'
import { Flow, LoadProblem, RowsLoading, useBack } from '../components/rd'
import { Pic } from '../art/Art'
import { Field, Spinner } from '../components/ui'
import { HelplineLine, Helplines } from '../components/Care'
import { soundsUnsafe } from '../lib/care'
import { ANSWERS, LICENSED } from '../lib/app'

type Kind = 'help' | 'complaint' | 'privacy'
export interface Case {
  ref: string; kind: Kind | 'recovery'; category: string; status: 'open' | 'answered' | 'closed'; created_at: string; due_on: string
  closed_at: string | null; outcome: string | null; messages: { us: boolean; body: string; at: string }[]
}
export const ABOUT: Record<string, string> = {
  money: 'Money in or out', orders: 'Orders and investments', tasks: 'Tasks, lessons or credits', login: 'Logging in', account: 'My account details', not_me: 'I don’t recognise something',
  lost_phone: 'I lost a phone', cant_login: 'I can’t log in', other: 'Something else', complaint: 'A complaint', see: 'See my information', correct: 'Fix something that’s wrong', delete: 'Delete my information',
  question: 'A privacy question', unsafe: 'I don’t feel safe', lost_authenticator: 'Replacing your authenticator',
}
const CHOICES: Record<'parent' | 'teen' | 'visitor', string[]> = {
  parent: ['not_me', 'lost_phone', 'money', 'orders', 'tasks', 'account', 'login', 'other'], teen: ['unsafe', 'not_me', 'tasks', 'orders', 'login', 'other'], visitor: ['cant_login', 'not_me', 'lost_phone', 'other'],
}
const PRIVACY = ['see', 'correct', 'delete', 'question']

export default function GetHelp() {
  const { loading, role, aal } = useAuth()
  const [params] = useSearchParams()
  const who = role === 'teen' ? 'teen' : role === 'parent' && aal === 'aal2' ? 'parent' : 'visitor'
  const asked = params.get('kind')
  const kind: Kind = asked === 'complaint' ? 'complaint' : asked === 'privacy' && who !== 'visitor' ? 'privacy' : 'help'
  const back = useBack('/help')
  const list = kind === 'privacy' ? PRIVACY : kind === 'complaint' ? [] : CHOICES[who]
  const [about, setAbout] = useState(params.get('about') ?? '')
  // A link that already says what it's about shows only that choice, so the next step is in view.
  const [short, setShort] = useState(!!params.get('about'))
  const [email, setEmail] = useState('')
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [ref, setRef] = useState('')
  const teen = who === 'teen'
  const care = teen && (about === 'unsafe' || soundsUnsafe(body))
  const mine = teen ? '/teen/help/messages' : '/parent/help/messages'

  const send = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    const category = kind === 'complaint' ? 'complaint' : about
    if (kind !== 'complaint' && !list.includes(about)) return setError('Choose what this is about.')
    if (who === 'visitor' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return setError('Enter an email we can answer.')
    if (body.trim().length < 5) return setError('Tell us a little more, so we can help.')
    setBusy(true)
    try {
      if (who === 'visitor') setRef((await callFn<{ ref: string }>('visitor-help', { category, email, body })).ref)
      else {
        const { data, error: x } = await supabase.rpc('ask_for_help', { p_kind: kind, p_category: category, p_body: body.trim() })
        if (x) throw x
        setRef((data as Case[])[0].ref)
      }
    } catch (x) { setError(errorText(x)) } finally { setBusy(false) }
  }

  if (loading) return <Spinner />
  const title = kind === 'complaint' ? 'Make a complaint' : kind === 'privacy' ? 'Your information' : 'Get help'
  const side = teen ? 'teen' : 'parent'
  if (ref) return (
    <Flow side={side} title="We have your message" onBack={back}>
      {care ? <div id="help-sent"><p style={{ marginTop: 0 }}><b>Thank you for telling us.</b> We read messages like yours first, and only the person here who looks after safety can open them. We’ll write back in your messages.</p>
        <p>We can’t always keep it secret. If you or someone else might get hurt, we have to tell people who can help. We’ll try to tell you first.</p>
        <Helplines now />
        <Link className="b pri wide" to={mine}>See my messages</Link>
        <p className="hint">Your reference is <b id="help-ref">{ref}</b>.</p>
      </div> : <div id="help-sent"><p className="okbox" role="status">Your reference is <b id="help-ref">{ref}</b>.</p>
        <p>{kind === 'complaint' ? ANSWERS.complaint : kind === 'privacy' ? 'We’ll answer within 30 days, usually sooner.' : ANSWERS.help} {who === 'visitor' ? 'The answer goes to the email you gave.' : 'The answer appears in your messages, and we’ll tell you when it’s there.'}</p>
        {who === 'visitor' ? <Link className="b pri wide" to="/">Done</Link> : <Link className="b pri wide" to={mine}>See my messages</Link>}
      </div>}
    </Flow>
  )
  return (
    <Flow side={side} title={title} onBack={back}>
      {kind === 'help' && <div className="helphead"><Pic n="help" size={56} /><p className="muted">You’re not on your own. {ANSWERS.help}</p></div>}
      {kind === 'complaint' && <Complaints teen={teen} />}
      {kind === 'privacy' && <p className="muted" style={{ marginTop: -6 }}>{teen ? 'You can ask to see what we know about you, fix it, or have it deleted. We answer within 30 days.' : 'You can ask to see, fix or delete personal information. We answer within 30 days.' + (LICENSED ? ' We keep money records for 7 years, the time financial businesses are generally asked to keep records.' : '')}</p>}
      <form onSubmit={(e) => void send(e)} noValidate id="help-form">
        {list.length > 0 && <fieldset className="field" style={{ border: 0, padding: 0 }}>
          <legend className="lbl">{kind === 'privacy' ? 'What would you like?' : 'What is it about?'}</legend>
          <div className="options twoup" id="help-about">{list.filter((k) => !short || !(list as string[]).includes(about) || k === about).map((k) => (
            <label key={k} className={`opt ${about === k ? 'on' : ''}`}><input type="radio" name="about" value={k} checked={about === k} onChange={() => setAbout(k)} /><span className="grow"><b>{ABOUT[k]}</b></span></label>
          ))}</div>
          {short && (list as string[]).includes(about) && <button type="button" className="more-btn" id="help-other" onClick={() => setShort(false)}>Change</button>}
          {kind === 'help' && about && <div className="under"><Urgent about={about} who={who} /></div>}
        </fieldset>}
        {who === 'visitor' && <Field label="Your email" hint="We’ll answer here.">{({ id, describedBy }) => <input id={id} type="email" inputMode="email" autoComplete="email" aria-describedby={describedBy} value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>}
        {(teen || who === 'visitor') && <Helplines now={care} />}
        <Field label={kind === 'complaint' ? 'What went wrong, and what would put it right?' : 'Tell us more'} hint={teen ? 'Your parent can’t see what you write here. Never send your PIN.' : 'Never send a password, PIN or code.'}>
          {({ id, describedBy }) => <textarea id={id} rows={5} maxLength={4000} aria-describedby={describedBy} value={body} onChange={(e) => setBody(e.target.value)} />}
        </Field>
        {error && <p className="err" role="alert">{error}</p>}
        <button type="submit" className="b pri wide" id="help-send" disabled={busy}>{busy ? 'Sending…' : 'Send'}</button>
      </form>
      <ul className="rows card" style={{ marginTop: 16 }}>
        {who !== 'visitor' && <li><Link className="row-link" to={mine}><span className="grow"><b>My messages</b></span></Link></li>}
        {kind !== 'complaint' && <li><Link className="row-link" to="/help/ask?kind=complaint"><span className="grow"><b>Make a complaint</b></span></Link></li>}
        {kind !== 'help' && <li><Link className="row-link" to="/help/ask"><span className="grow"><b>Ask for help instead</b></span></Link></li>}
      </ul>
    </Flow>
  )
}

/** What to do right now, before anyone answers. */
function Urgent({ about, who }: { about: string; who: string }) {
  const box = (children: ReactNode) => <div className="note warn" id="urgent" role="status"><span>{children}</span></div>
  if (who === 'teen') return about === 'unsafe' ? box(<><b>You’re not in trouble, and it isn’t your fault.</b> If you can, tell an adult you trust, like a teacher or a relative. Only the person here who looks after safety can open this message.</>) : about === 'not_me' ? box(<><b>Tell your parent now.</b> They can change your PIN and log out other phones.</>) : about === 'login' ? box(<>Your parent can see your username and set a new PIN for you.</>) : null
  if (who === 'visitor') {
    if (about === 'cant_login') return box(<><b>Try these first.</b> <Link to="/parent/forgot">Reset your password</Link>. If your authenticator is gone, log in with your password and tap “Lost your authenticator?”</>)
    if (about === 'lost_phone') return box(<><b>Log in on another phone or computer.</b> In Account, Security you can log out the lost phone. No authenticator? Log in with your password and tap “Lost your authenticator?”</>)
    return null
  }
  if (about === 'not_me') return box(<><b>Do these two things now.</b> <Link to="/parent/invest/money">Freeze money out</Link>, then <Link to="/parent/account/security">log out other phones and change your password</Link>. Then tell us what you saw.</>)
  if (about === 'lost_phone') return box(<><b>First, <Link to="/parent/account/security">log that phone out</Link>.</b> It stops working straight away.</>)
  return null
}

function Complaints({ teen }: { teen: boolean }) {
  return teen ? <p>Something not fair or not working? Tell us here. You can ask a parent or another adult to help. You won’t get in trouble, and it’s free.</p> : (
    <div className="card soft" id="complaints-how"><b>How we handle complaints</b>
      <ol className="plain-steps"><li>You get a reference straight away{LICENSED ? ', and we confirm within 1 working day' : ''}.</li><li>Someone looks into it and answers in writing within 30 days.</li><li>{LICENSED ? <>If you disagree with our answer, our <Link to="/legal/fsg">Financial Services Guide</Link> says who you can go to next.</> : 'If you disagree, write back and say why, and we’ll look at it again. About privacy, you can also contact the Office of the Australian Information Commissioner at oaic.gov.au. No real money moves, so we aren’t in an outside money complaints scheme.'}</li></ol>
      <p className="muted" style={{ margin: 0 }}>It’s free, and it never affects your account.</p>
    </div>
  )
}

const STATE: Record<Case['status'], [string, string]> = { open: ['With us', 'st-wait'], answered: ['Answered', 'st-good'], closed: ['Closed', ''] }

/** Every message sent, with the answers. */
export function Messages() {
  const teen = useAuth().role === 'teen'
  const back = useBack('/help')
  const [params] = useSearchParams()
  const [list, setList] = useState<Case[] | null>(null)
  const [error, setError] = useState('')
  const [tries, setTries] = useState(0)
  useEffect(() => {
    let live = true
    void supabase.rpc('my_cases').then(({ data, error: e }) => { if (!live) return; if (e) setError(errorText(e)); else { setError(''); setList(data as Case[]) } })
    return () => { live = false }
  }, [tries])
  const first = useMemo(() => params.get('ref') ?? list?.find((c) => c.status === 'answered')?.ref, [list, params])
  return (
    <Flow side={teen ? 'teen' : 'parent'} title="My messages" onBack={back}>
      {error && !list ? <LoadProblem retry={() => setTries((x) => x + 1)} /> : !list ? <RowsLoading label="Loading your messages…" /> : !list.length
        ? <div className="card soft" id="no-messages"><b>No messages yet</b><p className="muted" style={{ margin: '4px 0 0' }}>When you ask for help, the answer appears here.</p></div>
        : list.map((c) => <CaseCard key={c.ref} c={c} open={c.ref === first} onSent={setList} />)}
      <Link className="b pri wide" to="/help/ask">Ask for help</Link>
    </Flow>
  )
}

function CaseCard({ c, open, onSent }: { c: Case; open: boolean; onSent: (l: Case[]) => void }) {
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const send = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('')
    const { data, error: x } = await supabase.rpc('case_reply', { p_ref: c.ref, p_body: body.trim() })
    setBusy(false)
    if (x) return setError(errorText(x))
    setBody(''); onSent(data as Case[])
  }
  return (
    <details className="card case" id={c.ref} open={open || undefined}>
      <summary><span className="grow"><b>{ABOUT[c.category] ?? 'Message'}</b><span className="muted" style={{ display: 'block' }}>{c.ref} · {fmtDate(c.created_at)}</span></span><span className={`pill ${STATE[c.status][1]}`}>{STATE[c.status][0]}</span></summary>
      {c.status === 'open' && <p className="hint">We answer by {sydDate(c.due_on)}.</p>}
      <ol className="talk">{c.messages.map((m, i) => <li key={i} className={m.us ? 'us' : ''}><span className="muted small">{m.us ? 'Us' : 'You'} · {fmtDate(m.at)}</span><p>{m.body}</p></li>)}</ol>
      {c.outcome && <p className="hint"><b>How it ended:</b> {c.outcome}</p>}
      <form onSubmit={(e) => void send(e)}>
        <label className="fld"><span>{c.status === 'closed' ? 'Not sorted? Write back to open it again' : 'Add something'}</span><textarea rows={3} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} /></label>
        <HelplineLine />
        {error && <p className="err" role="alert">{error}</p>}
        <button type="submit" className="b wide" disabled={busy || !body.trim()}>{busy ? 'Sending…' : 'Send'}</button>
      </form>
    </details>
  )
}
