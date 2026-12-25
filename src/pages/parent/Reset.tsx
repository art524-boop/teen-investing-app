// Parent password reset, from the link in the reset email.
// 1. "Set a new password" (twice). 2. "Enter your code" from the authenticator app. Only when the
// code is right does the server (parent-reset) save the new password, so a reset never skips the
// authenticator. A parent who never finished setting one up saves the password, then sets it up.
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate } from '../../lib/router'
import { Layout } from '../../components/Layout'
import { Field, Spinner } from '../../components/ui'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { callFn, errorText } from '../../lib/api'
import { verifyCode } from '../../lib/mfa'
import { LostAuthenticator } from './LostAuthenticator'
import { APP_NAME } from '../../lib/app'

/** An error the email link came back with (expired or already used). */
function linkError(): string | null {
  const p = new URLSearchParams(window.location.hash.slice(1) || window.location.search.slice(1))
  const code = p.get('error_code') ?? p.get('error') ?? (window as unknown as { __linkError?: string }).__linkError
  if (!code) return null
  return code === 'otp_expired' ? 'This link has expired or was already used.' : 'This link didn’t work.'
}

export default function ParentReset() {
  const { loading, session, role, hasFactor, refresh } = useAuth()
  const navigate = useNavigate()
  const bad = useMemo(linkError, [])
  const [fromLink, setFromLink] = useState<boolean | null>(null)
  const [step, setStep] = useState<'password' | 'code' | 'done'>('password')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [lost, setLost] = useState(false)

  // Only a session made by the reset link may set a new password here.
  useEffect(() => {
    if (!session) return
    let off = false
    void supabase.auth.mfa.getAuthenticatorAssuranceLevel().then(({ data }) => {
      const m = (data?.currentAuthenticationMethods ?? []) as { method: string }[]
      // Once seen, keep it: the code step swaps the session for a stronger one mid-way.
      if (!off) setFromLink((v) => v === true || m.some((x) => x.method === 'recovery' || x.method === 'otp'))
    })
    return () => { off = true }
  }, [session])

  const savePassword = async () => {
    await callFn('parent-reset', { action: 'complete', password: pw })
    await refresh()
  }

  const next = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (pw.length < 10) return setError('Please use a password of at least 10 characters.')
    if (pw !== pw2) return setError('The two passwords don’t match.')
    if (hasFactor) { setStep('code'); return }
    // No authenticator yet: save the password, then set one up (the app always needs it).
    setBusy(true)
    try { await savePassword(); navigate('/parent/two-step', { replace: true }) } catch (err) { setError(errorText(err)) } finally { setBusy(false) }
  }

  const verify = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const wrong = await verifyCode(code)
      if (wrong) return setError(wrong)
      await savePassword()
      setStep('done')
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <Spinner />
  // The old authenticator is gone, so the new password can be saved; a new authenticator comes next.
  const replaced = async () => {
    await supabase.auth.refreshSession()
    await savePassword()
    navigate('/parent/two-step', { replace: true })
  }
  if (lost) return <Layout side="parent" title="Lost your authenticator"><LostAuthenticator onReplaced={replaced} onCancel={() => setLost(false)} /></Layout>
  const ask = <Link className="btn pri wide" to="/parent/forgot">Ask for a new link</Link>

  return (
    <Layout side="parent" title={step === 'code' ? 'Enter your code' : 'Set a new password'}>
      <p><Link className="backlink" to="/parent/login">Log in</Link></p>
      {bad && !session ? (
        <>
          <h1>Set a new password</h1>
          <p className="err" role="alert">{bad} Ask for a new one: links work for 1 hour, once.</p>
          {ask}
        </>
      ) : !session || role !== 'parent' || fromLink === false ? (
        <>
          <h1>Set a new password</h1>
          <p className="lead">Open the link in the email we sent you to set a new password.</p>
          {ask}
        </>
      ) : fromLink === null ? <Spinner /> : step === 'password' ? (
        <form onSubmit={next} noValidate id="reset-password">
          <h1>Set a new password</h1>
          <p className="lead" style={{ marginTop: 0 }}>{hasFactor ? 'Next you’ll enter the 6-digit code from your authenticator app. Your new password is saved once the code is right.' : 'Then you’ll set up your authenticator app.'}</p>
          <Field label="New password" hint="At least 10 characters.">
            {({ id, describedBy }) => <input id={id} type="password" autoComplete="new-password" value={pw} aria-describedby={describedBy} onChange={(e) => setPw(e.target.value)} required />}
          </Field>
          <Field label="Enter it again">
            {({ id }) => <input id={id} type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required />}
          </Field>
          {error && <p className="err" role="alert">{error}</p>}
          <button className="btn pri wide" type="submit" disabled={busy || !pw || !pw2}>{busy ? 'Saving…' : hasFactor ? 'Next' : 'Save new password'}</button>
        </form>
      ) : step === 'code' ? (
        <form onSubmit={verify} noValidate id="reset-code">
          <h1>Enter your code</h1>
          <p className="lead" style={{ marginTop: 0 }}>Open your authenticator app and enter the code for {APP_NAME}. A new password always needs it.</p>
          <Field label="6-digit code from your authenticator app" error={error}>
            {({ id, describedBy, invalid }) => (
              <input id={id} className="pin" type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="one-time-code" maxLength={6}
                value={code} aria-describedby={describedBy} aria-invalid={invalid || undefined} autoFocus
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
            )}
          </Field>
          <button className="btn pri wide" type="submit" disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Save new password'}</button>
          <button type="button" className="btn wide" style={{ marginTop: 8 }} onClick={() => { setStep('password'); setError(''); setCode('') }}>Back</button>
          <p className="center"><button type="button" className="linkish" id="lost-link" onClick={() => setLost(true)}>Lost your authenticator?</button></p>
        </form>
      ) : (
        <div id="reset-done">
          <h1>Password changed</h1>
          <p className="ok" role="status">Your new password is saved. Any other phone signed in to your account has been logged out.</p>
          <button type="button" className="btn pri wide" onClick={() => navigate('/parent', { replace: true })}>Go to Home</button>
        </div>
      )}
    </Layout>
  )
}
