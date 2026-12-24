import { useState, type FormEvent } from 'react'
import { loggedOutElsewhere } from '../../lib/device'
import { Link, Navigate, useNavigate } from '../../lib/router'
import { Layout } from '../../components/Layout'
import { Assure, Field, Spinner } from '../../components/ui'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { errorText } from '../../lib/api'

export default function ParentLogin() {
  const { loading, session, role, aal, refresh } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (loading) return <Spinner />
  // Parents and the owner both need the authenticator (the owner again from Stage 14, checked on the server).
  if (session && (role === 'parent' || role === 'owner')) return <Navigate to={aal === 'aal2' ? (role === 'owner' ? '/owner' : '/parent') : '/parent/two-step'} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setBusy(false)
    if (error) {
      return setError(
        error.code === 'email_not_confirmed'
          ? 'Please confirm your email first: open the link we sent you.'
          : error.code === 'invalid_credentials' ? 'That email or password isn’t right.' : errorText(error),
      )
    }
    if (!['parent', 'owner'].includes(String((data.user?.app_metadata as Record<string, unknown>)?.role))) {
      await supabase.auth.signOut({ scope: 'local' })
      await refresh()
      return setError('This login is for parents. Teens log in with their username and PIN.')
    }
    await refresh()
    navigate('/parent/two-step', { replace: true })
  }

  return (
    <Layout side="parent" title="Parent log in">
      <p><Link to="/">← Back</Link></p>
      <h1>Parent log in</h1>
      {/[?&]pin=forgot\b/.test(window.location.search) && <p className="tip-card" role="status" id="pin-forgot-note">Forgot your parent PIN? Log in with your password and authenticator code. Then you can set a new PIN.</p>}
      {loggedOutElsewhere() && <p className="tip-card" role="status" id="out-note">You were logged out on this phone. Log in to carry on.</p>}
      <form onSubmit={submit} noValidate>
        <Field label="Email" hint="Use the email you signed up with.">
          {({ id, describedBy }) => <input id={id} type="email" autoComplete="username" inputMode="email" value={email} aria-describedby={describedBy} onChange={(e) => setEmail(e.target.value)} required />}
        </Field>
        <Field label="Password">
          {({ id }) => <input id={id} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />}
        </Field>
        {error && <p className="err" role="alert">{error}</p>}
        <button className="btn pri wide" type="submit" disabled={busy || !email || !password}>{busy ? 'Logging in…' : 'Log in'}</button>
      </form>
      <p className="center" style={{ margin: '4px 0 0' }}><Link className="tap-link" to="/parent/forgot" id="forgot-link">Forgot password?</Link> · <Link className="tap-link" to="/help/ask?about=cant_login">Can’t log in?</Link></p>
      <p className="fine">Next you'll enter the 6-digit code from your authenticator app.</p>
      <div className="card" style={{ marginTop: 20 }}>
        <b>New here?</b>
        <p className="fine" style={{ marginTop: 4 }}>Create a family account, then add your teen.</p>
        <Link className="btn wide" to="/parent/signup">Create family account</Link>
        <p className="fine" style={{ textAlign: 'center' }}>You’ll need an invite code for a new account.</p>
      </div>
      <Assure lines={['Two locks on your account: your password and your authenticator app.', 'Only you can move or invest money. Your teen can look, never touch.']} />
    </Layout>
  )
}
