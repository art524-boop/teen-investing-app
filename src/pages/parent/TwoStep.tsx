import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from '../../lib/router'
import { Layout } from '../../components/Layout'
import { Field, Spinner } from '../../components/ui'
import { CopyKey } from '../../components/CopyKey'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { errorText } from '../../lib/api'
import { verifyCode } from '../../lib/mfa'
import { LostAuthenticator } from './LostAuthenticator'
import { track } from '../../lib/track'
import '../signup.css'
import { APP_NAME } from '../../lib/app'

type Mode =
  | { kind: 'loading' }
  | { kind: 'verify'; factorId: string }
  | { kind: 'enroll'; factorId: string; qr: string; secret: string }
  | { kind: 'error'; message: string }

// A half-finished set-up younger than this may still be on screen somewhere
// (another tab, or this screen mounting twice), so it is never deleted.
const STALE_MS = 10 * 60 * 1000

async function prepare(): Promise<Mode> {
  const { data, error } = await supabase.auth.mfa.listFactors()
  if (error) return { kind: 'error', message: errorText(error) }
  const verified = data.totp.find((f) => f.status === 'verified')
  if (verified) return { kind: 'verify', factorId: verified.id }
  // Tidy up only old, abandoned set-ups.
  for (const f of data.all) {
    if (f.factor_type === 'totp' && f.status !== 'verified' && Date.now() - new Date(f.created_at).getTime() > STALE_MS) {
      await supabase.auth.mfa.unenroll({ factorId: f.id })
    }
  }
  const { data: en, error: enErr } = await supabase.auth.mfa.enroll({
    factorType: 'totp',
    friendlyName: `Authenticator ${new Date().toISOString()}`, // unique, so set-ups never clash
    issuer: APP_NAME,
  })
  if (enErr || !en) return { kind: 'error', message: errorText(enErr) }
  return { kind: 'enroll', factorId: en.id, qr: en.totp.qr_code, secret: en.totp.secret }
}

// One set-up per page load: if this screen mounts twice, both get the same QR code.
let pending: Promise<Mode> | null = null
function setupOnce(fresh = false): Promise<Mode> {
  if (!pending || fresh) pending = prepare()
  return pending
}

/** Sets up the authenticator app the first time, then asks for its 6-digit code at every log in. */
export default function ParentTwoStep() {
  const { loading, session, role, aal, refresh, signOut } = useAuth()
  const navigate = useNavigate()
  const [mode, setMode] = useState<Mode>({ kind: 'loading' })
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const started = useRef(false)
  const [lost, setLost] = useState(false)

  useEffect(() => {
    if (loading || !session || (role !== 'parent' && role !== 'owner') || aal === 'aal2' || started.current) return
    started.current = true
    setupOnce().then(setMode)
  }, [loading, session, role, aal])

  // Funnel count: the first-time set-up was shown (once per visit).
  const shown = useRef(false)
  useEffect(() => {
    if (mode.kind !== 'enroll' || shown.current || role === 'owner') return
    shown.current = true
    track('twostep_setup_shown', 'parent')
  }, [mode.kind, role])

  if (loading) return <Spinner />
  if (!session || (role !== 'parent' && role !== 'owner')) return <Navigate to="/parent/login" replace />
  if (aal === 'aal2') return <Navigate to={role === 'owner' ? '/owner' : '/parent'} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (mode.kind !== 'verify' && mode.kind !== 'enroll') return
    setError('')
    setBusy(true)
    if (mode.kind === 'verify') {
      const wrong = await verifyCode(code)
      if (wrong) { setBusy(false); setCode(''); return setError(wrong) }
    }
    const { error } = mode.kind === 'verify' ? { error: null } : await supabase.auth.mfa.challengeAndVerify({ factorId: mode.factorId, code })
    setBusy(false)
    if (error) {
      setCode('')
      if (error.code === 'mfa_factor_not_found') {
        // The set-up on screen no longer exists: start a fresh one.
        setMode({ kind: 'loading' })
        setMode(await setupOnce(true))
        return setError(`That set-up had expired, so here is a new QR code. In your authenticator app, delete the old “${APP_NAME}” entry, scan this new code, then enter its 6-digit code.`)
      }
      return setError(error.code === 'mfa_verification_failed' ? 'That code didn’t match. Codes change every 30 seconds, so try the current one.' : errorText(error))
    }
    pending = null
    if (mode.kind === 'enroll' && role !== 'owner') track('twostep_done', 'parent')
    await refresh()
    navigate(role === 'owner' ? '/owner' : '/parent', { replace: true })
  }

  const logOut = () => signOut('/')
  // The old authenticator is gone: the session learns that, then a new one is set up here.
  const replaced = async () => {
    await supabase.auth.refreshSession()
    setLost(false); setMode({ kind: 'loading' })
    setMode(await setupOnce(true))
  }

  const codeField = (
    <form onSubmit={submit} noValidate>
      <Field label="6-digit code from your authenticator app" error={error}>
        {({ id, describedBy, invalid }) => (
          <input
            id={id} className="pin" type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="one-time-code"
            maxLength={6} value={code} aria-describedby={describedBy} aria-invalid={invalid || undefined} autoFocus
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          />
        )}
      </Field>
      <button className="btn pri wide" type="submit" disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Continue'}</button>
    </form>
  )

  if (lost) return <Layout side="parent" title="Lost your authenticator"><LostAuthenticator onReplaced={replaced} onCancel={() => setLost(false)} /></Layout>
  return (
    <Layout side="parent" title="Two-step verification">
      <h1>{mode.kind === 'enroll' ? 'Set up two-step verification' : 'Enter your code'}</h1>
      {mode.kind === 'loading' && <Spinner label="Getting ready…" />}
      {mode.kind === 'error' && <p className="err" role="alert">{mode.message}</p>}
      {mode.kind === 'verify' && (
        <>
          <p className="lead">Open your authenticator app and enter the code for {APP_NAME}.</p>
          {codeField}
          {role === 'parent' && <p className="center"><button type="button" className="linkish" id="lost-link" onClick={() => setLost(true)}>Lost your authenticator?</button></p>}
        </>
      )}
      {mode.kind === 'enroll' && (
        <>
          <div className="tsx-hero">
            <PhoneCode />
            <div>
              <p className="tsx-big">A 6-digit code on your phone keeps your family safe</p>
              <p className="fine">Even if someone learns your password, they can't log in without it.</p>
            </div>
          </div>
          <ol className="tsx-steps">
            <li>
              <b>Get an authenticator app</b>
              <span>Free apps that work well:</span>
              <span className="tsx-apps">
                <a href="https://support.google.com/accounts/answer/1066447" target="_blank" rel="noopener noreferrer">Google Authenticator<span className="sr-only"> (opens in a new tab)</span></a>
                <a href="https://www.microsoft.com/en-au/security/mobile-authenticator-app" target="_blank" rel="noopener noreferrer">Microsoft Authenticator<span className="sr-only"> (opens in a new tab)</span></a>
              </span>
            </li>
            <li>
              <b>Scan the QR code</b>
              <span>In the app, add an account, then point your camera at the code below.</span>
            </li>
            <li>
              <b>Enter the 6-digit code</b>
              <span>Type the code the app shows for {APP_NAME}. It changes every 30 seconds.</span>
            </li>
          </ol>
          <img className="qr" src={mode.qr} alt={`QR code to add ${APP_NAME} to your authenticator app`} />
          <p className="fine">Can't scan? On this phone, copy this key, then choose “enter a setup key” in the app:</p>
          <CopyKey secret={mode.secret} />
          {codeField}
          <p className="fine">Once you’re in, save your backup codes in Account, Security. They let you log in if you lose this phone.</p>
        </>
      )}
      <button type="button" className="btn ghost wide" onClick={logOut}>Log out</button>
    </Layout>
  )
}

/** A phone showing a 6-digit code (decoration: the sentence next to it says the same). */
function PhoneCode() {
  return (
    <svg className="tsx-art" viewBox="0 0 96 120" width="72" height="90" aria-hidden="true" focusable="false">
      <rect x="18" y="4" width="60" height="112" rx="12" fill="#1d4a3b" />
      <rect x="23" y="16" width="50" height="86" rx="6" fill="#f4f8f5" />
      <rect x="40" y="9" width="16" height="3" rx="1.5" fill="#4f7d6c" />
      <path d="M48 26l11 4v8c0 7-5 11-11 13-6-2-11-6-11-13v-8z" fill="#2f9a4f" />
      <path d="M43 38l4 4 7-8" stroke="#fff" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="27" y="60" width="42" height="20" rx="5" fill="#fff" stroke="#cfdad4" />
      <text x="48" y="74.5" textAnchor="middle" fontSize="11" fontWeight="700" fill="#13201b" fontFamily="ui-monospace, Menlo, monospace" letterSpacing="0.5">482 913</text>
      <rect x="31" y="86" width="34" height="4" rx="2" fill="#e3e9e5" />
      <rect x="31" y="86" width="20" height="4" rx="2" fill="#ffc83d" />
    </svg>
  )
}
