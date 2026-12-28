// Account, Security: password, email, authenticators, backup codes and signed-in phones. Every
// change asks for the current password and a fresh code, and ends in an alert.
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from '../../lib/router'
import { Cols, Flow, Icon, LoadProblem, RowsLoading, Sheet, useBack, useUi } from '../../components/rd'
import { Field } from '../../components/ui'
import { CopyKey } from '../../components/CopyKey'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { useFamily } from '../../lib/familyData'
import { callFn, errorText, fmtDate } from '../../lib/api'
import { phoneName } from '../../lib/device'
import { APP_NAME } from '../../lib/app'
import { downloadPdf } from '../../lib/pdf'
import { loadRecovery, type Recovery } from './LostAuthenticator'

interface Phone { id: string; started_at: string; last_used: string; agent: string | null; here: boolean; new: boolean }
interface Phones { mine: Phone[]; teens: { teen_id: string; nickname: string; phones: Phone[] }[] }
interface Factor { id: string; created_at: string }
type Doing = null | 'password' | 'email' | 'codes' | 'add' | { remove: string }

export default function Security() {
  const { session } = useAuth()
  const fam = useFamily()
  const back = useBack('/parent/account')
  const ui = useUi()
  const [phones, setPhones] = useState<Phones | null>(null)
  const [rec, setRec] = useState<Recovery | null>(null)
  const [factors, setFactors] = useState<Factor[]>([])
  const [doing, setDoing] = useState<Doing>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setError('')
    const [p, r, f] = await Promise.allSettled([supabase.rpc('my_phones'), loadRecovery(), supabase.auth.mfa.listFactors()])
    if (p.status === 'fulfilled' && !p.value.error) setPhones(p.value.data as Phones)
    else setError(p.status === 'fulfilled' ? errorText(p.value.error) : errorText(p.reason))
    if (r.status === 'fulfilled') setRec(r.value)
    if (f.status === 'fulfilled' && f.value.data) setFactors(f.value.data.totp.filter((x) => x.status === 'verified'))
  }, [])
  useEffect(() => { void load() }, [load])

  const logOut = async (args: { p_session?: string; p_teen?: string }, said: string) => {
    setBusy(true); setError('')
    const { data, error: e } = await supabase.rpc('log_out_phone', args)
    setBusy(false)
    if (e) return setError(errorText(e))
    setPhones(data as Phones); ui.say(said)
  }
  const stop = async () => {
    const { data, error: e } = await supabase.rpc('stop_recovery')
    if (e) return setError(errorText(e))
    setRec(data as Recovery); ui.say('Stopped. Nothing was changed.')
  }
  const finish = (said: string) => { setDoing(null); ui.say(said); void load() }
  const row = (label: string, sub: ReactNode, onClick: () => void, id: string) => (
    <li><button type="button" className="row-link" id={id} onClick={onClick}><span className="grow"><b>{label}</b><span className="muted" style={{ display: 'block' }}>{sub}</span></span><Icon n="chev" size={18} /></button></li>
  )
  const phoneRow = (p: Phone, who: string) => (
    <li className="row-static" key={p.id}><span className="grow"><b>{phoneName(p.agent)}</b>{p.here && <> <span className="pill st-good">This phone</span></>}{p.new && <> <span className="pill st-wait">New</span></>}
      <span className="muted" style={{ display: 'block' }}>Last used {fmtDate(p.last_used)}</span></span>
      {!p.here && <button type="button" className="b sm" disabled={busy} onClick={() => void logOut({ p_session: p.id }, `Logged out on that ${/computer|Mac|Chromebook/.test(phoneName(p.agent)) ? 'computer' : 'phone'}.`)} aria-label={`Log out ${who} on ${phoneName(p.agent)}`}>Log out</button>}
    </li>
  )
  const others = phones?.mine.filter((p) => !p.here) ?? []
  const pending = (session?.user as { new_email?: string } | undefined)?.new_email
  return (
    <Flow side="parent" title="Security" onBack={back} wide>
      {rec && rec.status !== 'none' && (
        <div className="note bad" role="alert" id="recovery-note"><Icon n="lock" size={20} /><span><b>Someone asked to replace your authenticator</b> on {fmtDate(rec.asked_at!)}. If it wasn’t you, stop it now and change your password.
          <button type="button" className="b wide" style={{ marginTop: 8 }} onClick={() => void stop()}>Stop it</button></span></div>
      )}
      {rec?.hold_until && <div className="note warn" id="hold-note"><Icon n="clock" size={20} /><span>Your authenticator was replaced, so withdrawals are paused until {fmtDate(rec.hold_until)}.</span></div>}
      {pending && <div className="note info"><Icon n="bell" size={20} /><span>To finish changing your email to <b>{pending}</b>, open the link we sent to both addresses.</span></div>}
      {fam.isDemo && <p className="muted">The demo’s login can’t be changed. In your own account, everything here works.</p>}
      <Cols side={<>
        <h2>Your phones</h2>
        {error && !phones ? <LoadProblem retry={() => { void load() }} /> : !phones ? <RowsLoading rows={2} label="Loading your phones…" /> : <>
          <ul className="rows card" id="my-phones">{phones.mine.map((p) => phoneRow(p, 'your account'))}</ul>
          {others.length > 0 && <button type="button" className="b wide" id="logout-others" disabled={busy} onClick={() => void logOut({}, 'Every other phone was logged out.')}>Log out every other phone</button>}
          {phones.teens.map((t) => (
            <div key={t.teen_id}><h2>{t.nickname}’s phones</h2>
              {t.phones.length ? <ul className="rows card">{t.phones.map((p) => phoneRow(p, t.nickname))}</ul> : <p className="muted">{t.nickname} isn’t logged in anywhere.</p>}
              {t.phones.length > 1 && <button type="button" className="b wide" disabled={busy} onClick={() => void logOut({ p_teen: t.teen_id }, `${t.nickname} was logged out everywhere.`)}>Log {t.nickname} out everywhere</button>}
            </div>
          ))}
        </>}
        <p className="hint">Don’t recognise one? Log it out, then change your password. <Link to="/help#lost-phone">Lost a phone?</Link></p>
      </>}>
        <h2 style={{ marginTop: 0 }}>Logging in</h2>
        <ul className="rows card" id="login-rows">
          {row('Email', session?.user.email ?? '', () => setDoing('email'), 'sec-email')}
          {row('Password', 'Change it', () => setDoing('password'), 'sec-password')}
        </ul>
        <h2>Authenticators</h2>
        <ul className="rows card" id="factors">
          {factors.map((f, i) => (
            <li className="row-static" key={f.id}><span className="grow"><b>Authenticator {i + 1}</b><span className="muted" style={{ display: 'block' }}>Added {fmtDate(f.created_at)}</span></span>
              {factors.length > 1 && <button type="button" className="b sm" onClick={() => setDoing({ remove: f.id })} aria-label={`Remove authenticator ${i + 1}`}>Remove</button>}</li>
          ))}
          {factors.length < 2 && row('Add a second one', 'On another phone or tablet, in case you lose this one', () => setDoing('add'), 'sec-add')}
        </ul>
        <h2>Backup codes</h2>
        <ul className="rows card">
          {row(rec?.codes_made_at ? 'Make new codes' : 'Get your backup codes', rec?.codes_made_at ? `${rec.codes_left} of 10 left, made ${fmtDate(rec.codes_made_at)}` : 'They let you log in if you lose your authenticator', () => setDoing('codes'), 'sec-codes')}
        </ul>
        {error && phones && <p className="err" role="alert">{error}</p>}
        <p className="hint">We never ask for your password, PIN or codes by phone, email or message.</p>
      </Cols>
      <PasswordSheet open={doing === 'password'} onClose={() => setDoing(null)} onDone={() => finish('Password changed. Other phones were logged out.')} />
      <EmailSheet open={doing === 'email'} onClose={() => setDoing(null)} />
      <CodesSheet open={doing === 'codes'} have={!!rec?.codes_made_at} email={session?.user.email ?? ''} onClose={() => { setDoing(null); void load() }} />
      <AddSheet open={doing === 'add'} onClose={() => setDoing(null)} onDone={() => finish('Second authenticator added.')} />
      <RemoveSheet factor={doing && typeof doing === 'object' ? doing.remove : null} onClose={() => setDoing(null)} onDone={() => finish('Authenticator removed.')} />
    </Flow>
  )
}

/* ------------------------------------------------------------------ the sheets */

/** Current password and a fresh code: asked for before every change here. */
function usePerson(open: boolean) {
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { if (!open) { setPassword(''); setCode(''); setError('') } }, [open])
  const run = async <T,>(body: Record<string, unknown>): Promise<T | null> => {
    setBusy(true); setError('')
    try { return await callFn<T>('account-security', { ...body, password, code }) } catch (e) { setCode(''); setError(errorText(e)); return null } finally { setBusy(false) }
  }
  const fields = (
    <>
      <Field label="Your current password">{({ id }) => <input id={id} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
      <Field label="Code from your authenticator app">{({ id }) => <input id={id} type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />}</Field>
      {error && <p className="err" role="alert">{error}</p>}
    </>
  )
  return { fields, run, busy, setError, ready: !!password && code.length === 6 }
}

function PasswordSheet({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const me = usePerson(open)
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  useEffect(() => { if (!open) { setA(''); setB('') } }, [open])
  const go = async (e: FormEvent) => {
    e.preventDefault()
    if (a.length < 10) return me.setError('Please use at least 10 characters.')
    if (a !== b) return me.setError('The two passwords don’t match.')
    if (await me.run({ action: 'password', new_password: a })) onDone()
  }
  return (
    <Sheet open={open} onClose={onClose} title="Change your password">
      <form onSubmit={(e) => void go(e)} noValidate>
        <Field label="New password" hint="At least 10 characters.">{({ id, describedBy }) => <input id={id} type="password" autoComplete="new-password" aria-describedby={describedBy} value={a} onChange={(e) => setA(e.target.value)} />}</Field>
        <Field label="Enter it again">{({ id }) => <input id={id} type="password" autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} />}</Field>
        {me.fields}
        <button className="b pri wide" type="submit" disabled={me.busy || !me.ready || !a || !b}>{me.busy ? 'Saving…' : 'Change password'}</button>
        <p className="hint">Your other phones are logged out.</p>
      </form>
    </Sheet>
  )
}

function EmailSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const me = usePerson(open)
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  useEffect(() => { if (!open) { setEmail(''); setSent(false) } }, [open])
  const go = async (e: FormEvent) => {
    e.preventDefault()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return me.setError('Check the new email address.')
    if (await me.run({ action: 'email', email })) setSent(true)
  }
  return (
    <Sheet open={open} onClose={onClose} title="Change your email">
      {sent ? <div id="email-sent">
        <p className="ok-msg" role="status">Check both inboxes.</p>
        <p>We sent a link to your new address and one to your current address. Open both. Until then, you log in with your current email.</p>
        <button type="button" className="b pri wide" onClick={onClose}>Done</button>
      </div> : <form onSubmit={(e) => void go(e)} noValidate>
        <Field label="New email">{({ id }) => <input id={id} type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
        {me.fields}
        <button className="b pri wide" type="submit" disabled={me.busy || !me.ready || !email}>{me.busy ? 'Sending…' : 'Send the links'}</button>
      </form>}
    </Sheet>
  )
}

function CodesSheet({ open, have, email, onClose }: { open: boolean; have: boolean; email: string; onClose: () => void }) {
  const me = usePerson(open)
  const [codes, setCodes] = useState<string[] | null>(null)
  const [kept, setKept] = useState(false)
  useEffect(() => { if (!open) { setCodes(null); setKept(false) } }, [open])
  const go = async (e: FormEvent) => {
    e.preventDefault()
    const r = await me.run<{ codes: string[] }>({ action: 'codes' })
    if (r) setCodes(r.codes)
  }
  const text = codes ? `${APP_NAME} backup codes for ${email}\nEach code works once. Keep them somewhere safe, away from your phone.\n\n${codes.join('\n')}\n` : ''
  return (
    <Sheet open={open} onClose={() => { if (!codes || kept) onClose(); else me.setError('Save your codes first. We can’t show them again.') }} title="Backup codes">
      {codes ? <div id="codes-made">
        <p style={{ marginTop: 0 }}>Each code works once, in place of your authenticator. <b>We can’t show them again.</b></p>
        <ul className="codes" id="backup-codes">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
        <div className="two">
          <button type="button" className="b" onClick={() => downloadPdf(new Blob([text], { type: 'text/plain' }), 'backup-codes.txt')}>Download</button>
          <button type="button" className="b" onClick={() => void navigator.clipboard?.writeText(text)}>Copy</button>
        </div>
        <label className="ack"><input type="checkbox" id="codes-kept" checked={kept} onChange={(e) => setKept(e.target.checked)} /><span>I’ve saved them somewhere safe.</span></label>
        <button type="button" className="b pri wide" disabled={!kept} onClick={onClose}>Done</button>
      </div> : <form onSubmit={(e) => void go(e)} noValidate>
        <p style={{ marginTop: 0 }}>You get 10 codes. If you lose your authenticator, one of them lets you set up a new one straight away.{have ? ' Your old codes stop working.' : ''}</p>
        {me.fields}
        <button className="b pri wide" type="submit" disabled={me.busy || !me.ready}>{me.busy ? 'Making them…' : 'Show my codes'}</button>
      </form>}
    </Sheet>
  )
}

function AddSheet({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const me = usePerson(open)
  const [asked, setAsked] = useState(false) // password and code checked
  const unfinished = useRef<string | null>(null) // removed again if the sheet is closed before its code is checked
  const [f, setF] = useState<{ id: string; qr: string; secret: string } | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) { setF(null); setCode(''); setError(''); setAsked(false); return }
    if (!asked) return
    let live = true
    void supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Authenticator ${new Date().toISOString()}`, issuer: APP_NAME }).then(({ data, error: e }) => {
      if (!live) return
      if (e || !data) return setError(errorText(e))
      unfinished.current = data.id
      setF({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret })
    })
    return () => { live = false }
  }, [open, asked])
  const first = async (e: FormEvent) => { e.preventDefault(); if (await me.run({ action: 'add' })) setAsked(true) }
  const go = async (e: FormEvent) => {
    e.preventDefault()
    if (!f) return
    setBusy(true); setError('')
    const { error: x } = await supabase.auth.mfa.challengeAndVerify({ factorId: f.id, code })
    setBusy(false)
    if (x) { setCode(''); return setError('That code didn’t match. Use the newest one from the second phone.') }
    unfinished.current = null // it's theirs now: the sheet's own closing must not remove it
    onDone()
  }
  const close = () => {
    if (unfinished.current) void supabase.auth.mfa.unenroll({ factorId: unfinished.current })
    unfinished.current = null
    onClose()
  }
  return (
    <Sheet open={open} onClose={close} title="Add a second authenticator">
      <p style={{ marginTop: 0 }}>{asked ? 'On another phone or tablet, open an authenticator app and scan this. Either one can log you in.' : 'First, check it’s you. Then you scan a code on the second phone or tablet.'}</p>
      {!asked && <form onSubmit={(e) => void first(e)} noValidate>
        {me.fields}
        <button className="b pri wide" type="submit" disabled={me.busy || !me.ready}>{me.busy ? 'Checking…' : 'Next'}</button>
      </form>}
      {asked && !f && !error && <RowsLoading rows={2} label="Getting ready…" />}
      {f && <form onSubmit={(e) => void go(e)} noValidate>
        <img className="qr" src={f.qr} alt={`QR code to add ${APP_NAME} to a second authenticator app`} />
        <p className="hint">Can’t scan? Use this key:</p>
        <CopyKey secret={f.secret} className="b sm" />
        <Field label="Code from the second authenticator">{({ id }) => <input id={id} type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />}</Field>
        <button className="b pri wide" type="submit" disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Add it'}</button>
      </form>}
      {error && <p className="err" role="alert">{error}</p>}
    </Sheet>
  )
}

function RemoveSheet({ factor, onClose, onDone }: { factor: string | null; onClose: () => void; onDone: () => void }) {
  const me = usePerson(!!factor)
  const go = async (e: FormEvent) => { e.preventDefault(); if (await me.run({ action: 'remove', factor })) onDone() }
  return (
    <Sheet open={!!factor} onClose={onClose} title="Remove this authenticator?">
      <form onSubmit={(e) => void go(e)} noValidate>
        <p style={{ marginTop: 0 }}>Its codes stop working straight away. Your other authenticator stays.</p>
        {me.fields}
        <button className="b pri wide" type="submit" disabled={me.busy || !me.ready}>{me.busy ? 'Removing…' : 'Remove'}</button>
      </form>
    </Sheet>
  )
}
