// Stage 15: two pages under Me. "What your parent can see" (L4), and moving the account into your
// own name from your 18th birthday (A6).
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from '../../lib/router'
import { callFn, errorText } from '../../lib/api'
import { longDate } from '../../lib/invest'
import { LICENSED } from '../../lib/app'
import { Flow, LoadProblem, RowsLoading, useBack } from '../../components/rd'
import { Field } from '../../components/ui'
import { handover, Steps, type Handover } from '../p/OwnName'
import { useMe } from './common'

export function MePrivacy() {
  const back = useBack('/teen/me')
  const me = useMe()
  const row = (to: string, t: string) => <li><Link className="row-link" to={to}><span className="grow"><b>{t}</b></span></Link></li>
  return (
    <Flow side="teen" title="What your parent can see" onBack={back}>
      <h2 style={{ marginTop: 0 }}>They can see</h2>
      <ul className="plain-steps" id="parent-sees">
        <li>Your tasks, notes, ideas and shout-outs</li>
        <li>Your credits, lessons and quiz scores</li>
        <li>Your garden and what you write on its sign, and the money in your account. They can leave you a short note there, and you can answer with an emoji</li>
        <li>Your username, and which phones you’re logged in on</li>
      </ul>
      <h2>They can’t see</h2>
      <ul className="plain-steps" id="parent-cant">
        <li>Your PIN. They can set a new one, but not read yours</li>
        <li>What you type anywhere else on your phone</li>
        <li>Where you are</li>
        <li>Messages you send us from Get help</li>
      </ul>
      <h2>What we know about you</h2>
      <p>Your nickname{me ? ` (${me.nickname})` : ''}, age, animal, username and what you do in this app. {LICENSED ? 'Your parent also gave us your legal name and birth date to open the account.' : 'We don’t ask for your real name, birth date, photo, phone or email.'}</p>
      <h2>It’s your information</h2>
      <ul className="rows card">
        {row('/help/ask?kind=privacy&about=see', 'See what you have about me')}
        {row('/help/ask?kind=privacy&about=correct', 'Fix something that’s wrong')}
        {row('/help/ask?kind=privacy&about=delete', 'Delete my information')}
        {row('/help/ask?kind=privacy&about=question', 'Ask a question')}
        {row('/help/ask?kind=complaint', 'Tell us something isn’t right')}
      </ul>
      <p className="hint">{LICENSED ? 'We keep money records for 7 years, the time financial businesses are generally asked to keep records. ' : ''}More in the <Link to="/legal/teen_guide">teen guide</Link>.</p>
    </Flow>
  )
}

const MINE: [string, string][] = [['login', 'Your own login'], ['email', 'Email confirmed'], ['authenticator', 'Authenticator set up'], ['identity', 'Identity checked'], ['documents', 'Documents accepted'], ['bank', 'Bank account added']]

export function MeOwnName() {
  const back = useBack('/teen/me')
  const me = useMe()
  const [h, setH] = useState<Handover | null>(null)
  const [error, setError] = useState('')
  const [form, setForm] = useState(false)
  const load = useCallback(() => handover().then((x) => { setH(x); setError('') }).catch((e) => setError(errorText(e))), [])
  useEffect(() => { void load() }, [load])
  const started = h?.steps?.login
  return (
    <Flow side="teen" title={h?.status === 'done' ? 'This account is yours' : 'Move this account into your name'} onBack={back}>
      {!h && (error ? <LoadProblem retry={() => { void load() }} /> : <RowsLoading rows={3} label="Loading…" />)}
      {h && h.status === 'done' && <p id="own-done">Your investments are in your own name. Use your email login to add money, invest or withdraw. Your garden stays right here.</p>}
      {h && h.status !== 'done' && !started && !form && <>
        <p>Your investments belong to you. Your parent looks after them until you’re 18. From your birthday you can move them into your own name.</p>
        <ol className="plain-steps"><li>You make your own login, with your email.</li><li>You check who you are, and accept the documents yourself.</li><li>Your investments move across. You don’t need your parent’s approval. Nothing is sold, and your garden stays.</li></ol>
        <button type="button" className="b pri wide" id="own-name-start" disabled={!h.can_start} onClick={() => setForm(true)}>Start moving my account</button>
        <p className="hint center">{h.can_start ? 'It takes about 10 minutes. You’ll need your ID.' : h.day18 ? `This opens on ${longDate(h.day18)}, your 18th birthday. We’ll remind you and your parent.` : h.details === false ? 'This opens on your 18th birthday. We don’t ask for your birth date yet, because no real money moves.' : 'This opens on your 18th birthday. We’ll remind you and your parent.'}</p>
      </>}
      {h && form && !h.steps?.email && <NewLogin name={me?.nickname ?? ''} onDone={() => { setForm(false); void load() }} />}
      {h && started && h.status === 'started' && !form && <>
        <p id="own-next">{h.steps?.email ? 'Log in with your new email to do the rest.' : 'Open the email we sent you and tap the link. Then log in with your new email and password.'}</p>
        {!h.steps?.email && <p><button type="button" className="linkish" id="own-again" onClick={() => setForm(true)}>Wrong email? Start again</button></p>}
        <Steps h={h} words={MINE} />
        {h.waiting_on_money && <p className="hint">An order or payment is still on its way. The move waits for it.</p>}
        <p className="hint">Log in with your email from the start screen, under Parents. Your garden stays here. After the move you set a new PIN for it.</p>
      </>}
    </Flow>
  )
}

function NewLogin({ name, onDone }: { name: string; onDone: () => void }) {
  const [f, setF] = useState({ name, email: '', password: '', again: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }))
  const go = async (e: FormEvent) => {
    e.preventDefault(); setError('')
    if (!f.name.trim()) return setError('Enter your first name.')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.trim())) return setError('Check your email address.')
    if (f.password.length < 10) return setError('Please use a password of at least 10 characters.')
    if (f.password !== f.again) return setError('The two passwords don’t match.')
    setBusy(true)
    try { await callFn('own-name', { name: f.name, email: f.email, password: f.password }); onDone() } catch (x) { setError(errorText(x)); setBusy(false) }
  }
  return (
    <form onSubmit={(e) => void go(e)} noValidate id="own-form">
      <p>Use your own email, not your parent’s.</p>
      <Field label="Your first name">{({ id }) => <input id={id} type="text" autoComplete="given-name" maxLength={60} value={f.name} onChange={set('name')} />}</Field>
      <Field label="Your email">{({ id }) => <input id={id} type="email" inputMode="email" autoComplete="email" value={f.email} onChange={set('email')} />}</Field>
      <Field label="Choose a password" hint="At least 10 characters.">{({ id, describedBy }) => <input id={id} type="password" autoComplete="new-password" aria-describedby={describedBy} value={f.password} onChange={set('password')} />}</Field>
      <Field label="Enter it again">{({ id }) => <input id={id} type="password" autoComplete="new-password" value={f.again} onChange={set('again')} />}</Field>
      {error && <p className="err" role="alert">{error}</p>}
      <button type="submit" className="b pri wide" disabled={busy}>{busy ? 'Making your login…' : 'Make my login'}</button>
    </form>
  )
}
