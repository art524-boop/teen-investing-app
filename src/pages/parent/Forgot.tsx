// Parent "Forgot password?": asks for the email and always gives the same answer, whether or not
// that email has an account. The server (parent-reset) limits how often a link can be asked for,
// never sends one for the demo family, and writes each link to the family's audit log.
import { useState, type FormEvent } from 'react'
import { Link } from '../../lib/router'
import { Layout } from '../../components/Layout'
import { Field } from '../../components/ui'
import { callFn, errorText } from '../../lib/api'
import { APP_NAME } from '../../lib/app'

export default function ParentForgot() {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return setError('Enter the email you signed up with.')
    setBusy(true)
    try {
      await callFn('parent-reset', { action: 'request', email: email.trim(), redirect: `${window.location.origin}/parent/reset` })
      setSent(true)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Layout side="parent" title="Forgot password">
      <p><Link className="backlink" to="/parent/login">Log in</Link></p>
      <h1>Forgot your password?</h1>
      {sent ? (
        <div id="reset-sent">
          <p className="ok" role="status">If that email has an account, we've sent a link.</p>
          <ol className="fine steps-list">
            <li>Open the email from {APP_NAME} and tap the link. It works for 1 hour.</li>
            <li>Choose a new password.</li>
            <li>Enter the 6-digit code from your authenticator app, as always.</li>
          </ol>
          <p className="fine">No email after a few minutes? Check your spam folder, then try again. You can ask for a new link once a minute, up to 3 times an hour.</p>
          <button type="button" className="btn wide" onClick={() => { setSent(false); setEmail('') }}>Use a different email</button>
          <Link className="btn wide" to="/parent/login" style={{ marginTop: 8 }}>Back to log in</Link>
        </div>
      ) : (
        <form onSubmit={submit} noValidate>
          <p className="lead" style={{ marginTop: 0 }}>We'll email you a link to set a new password. You'll still need the code from your authenticator app.</p>
          <Field label="Email" hint="Use the email you signed up with." error={error}>
            {({ id, describedBy, invalid }) => <input id={id} type="email" autoComplete="username" inputMode="email" value={email}
              aria-describedby={describedBy} aria-invalid={invalid || undefined} onChange={(e) => setEmail(e.target.value)} required />}
          </Field>
          <button className="btn pri wide" type="submit" disabled={busy || !email}>{busy ? 'Sending…' : 'Send reset link'}</button>
        </form>
      )}
      <p className="fine" style={{ marginTop: 20 }}>Teens don't use email: if a teen forgot their username or PIN, their parent can see the username and reset the PIN under Account → Your teens.</p>
    </Layout>
  )
}
