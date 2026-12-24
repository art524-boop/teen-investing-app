import { useState, type FormEvent } from 'react'
import { Link } from '../../lib/router'
import { Layout } from '../../components/Layout'
import { Field } from '../../components/ui'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { errorText } from '../../lib/api'

export default function Security() {
  const { session } = useAuth()
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [nonce, setNonce] = useState<string | null>(null) // null until the server asks for an emailed code
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const change = async (e: FormEvent) => {
    e.preventDefault()
    setMsg(null)
    if (pw.length < 10) return setMsg({ ok: false, text: 'Please use at least 10 characters.' })
    if (pw !== pw2) return setMsg({ ok: false, text: 'The two passwords don’t match.' })
    setBusy(true)
    const { error } = await supabase.auth.updateUser(nonce ? { password: pw, nonce: nonce.trim() } : { password: pw })
    // Logged in for a while: the server wants to know it's still you, with a code sent by email.
    if (error?.code === 'reauthentication_needed') {
      const { error: sent } = await supabase.auth.reauthenticate()
      setBusy(false)
      if (sent) return setMsg({ ok: false, text: 'We couldn’t send a code just now. Log out, log in again, then change your password.' })
      setNonce('')
      return setMsg({ ok: true, text: 'We emailed you a code to make sure it’s you. Enter it below, then tap Change password.' })
    }
    setBusy(false)
    if (error) return setMsg({ ok: false, text: error.code === 'reauthentication_not_valid' ? 'That code isn’t right, or it has run out. Check the newest email.' : error.code === 'same_password' ? 'That’s the password you have now. Choose a new one.' : errorText(error) })
    setPw(''); setPw2(''); setNonce(null)
    setMsg({ ok: true, text: 'Your password has been changed.' })
  }


  return (
    <Layout side="parent" title="Security">
      <p><Link to="/parent/account">← Account</Link></p>
      <h1>Security</h1>
      <div className="card">
        <div className="lbl">Logged in as</div>
        <div>{session?.user.email}</div>
        <p className="fine">Two-step verification is on: you enter a code from your authenticator app each time you log in.</p>
      </div>

      <h2>Change password</h2>
      <form onSubmit={change} noValidate>
        <Field label="New password" hint="At least 10 characters.">
          {({ id, describedBy }) => (
            <input id={id} type="password" autoComplete="new-password" value={pw} aria-describedby={describedBy} onChange={(e) => setPw(e.target.value)} />
          )}
        </Field>
        <Field label="Enter it again">
          {({ id }) => <input id={id} type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />}
        </Field>
        {nonce !== null && (
          <Field label="Code from your email">
            {({ id }) => <input id={id} type="text" inputMode="numeric" autoComplete="one-time-code" value={nonce} onChange={(e) => setNonce(e.target.value)} />}
          </Field>
        )}
        {msg && <p className={msg.ok ? 'ok' : 'err'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
        <button className="btn pri wide" type="submit" disabled={busy || !pw || nonce === ''}>{busy ? 'Saving…' : 'Change password'}</button>
      </form>

      <p className="fine" style={{ marginTop: 16 }}>Lost your authenticator app? For now, ask the app owners to reset it for you.</p>
    </Layout>
  )
}
