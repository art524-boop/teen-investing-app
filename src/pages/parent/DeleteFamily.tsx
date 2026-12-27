import { useState, type FormEvent } from 'react'
import { Link } from '../../lib/router'
import { Layout } from '../../components/Layout'
import { Field } from '../../components/ui'
import { clearPhone } from '../../lib/device'
import { supabase } from '../../lib/supabase'
import { callFn, errorText } from '../../lib/api'
import { useFamily } from '../../lib/familyData'
import { LICENSED } from '../../lib/app'

/**
 * "Delete our family's data": password + a fresh authenticator code + the family name typed.
 * Everything for the family is deleted on the server; every signed-in phone is signed out.
 */
export default function DeleteFamily() {
  const fam = useFamily()
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const matches = confirm.trim().toLowerCase() === fam.familyName.trim().toLowerCase() && !!fam.familyName

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await callFn('delete-family', { password, code, family_name: confirm })
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
      clearPhone(true)
      window.location.replace('/?deleted=1')
    } catch (err) {
      setBusy(false)
      setCode('')
      setError(errorText(err))
    }
  }

  if (fam.isDemo) {
    return (
      <Layout side="parent" title="Delete our family's data">
        <p><Link className="backlink" to="/parent/account">Account</Link></p>
        <h1>Delete our family's data</h1>
        <p>The demo family can't be deleted. It resets to its starting state every night.</p>
      </Layout>
    )
  }

  return (
    <Layout side="parent" title="Delete our family's data">
      <p><Link className="backlink" to="/parent/account">Account</Link></p>
      <h1>Delete our family's data</h1>
      <div className="warn" role="note">
        <b>This can't be undone.</b> It deletes everything for <b>{fam.familyName}</b>: your account and your teens' accounts,
        tasks, notes, credits, learning progress, the garden, the activity log, invite codes and any feedback you sent. Every phone signed in to your family is signed out.
      </div>
      <p>Money still in the account? <Link to="/parent/account/close">Close your account</Link> instead: it takes you through selling and withdrawing first.</p>
      {LICENSED && <p className="fine">If you ever added money, we keep these in a locked place for 7 years, the time financial businesses are generally asked to keep records: orders, deposits, withdrawals, payments from funds, statements, the log of money actions and the documents you accepted, with your legal names, birth dates, home address, and the name, BSB and last 3 digits of your bank account. Then they are deleted.</p>}
      <p className="fine">{LICENSED ? 'If you never did, we' : 'We'} keep a note with a random number, the date and how many teens there were. Complaints, and our staff log if one of us opened your family to help, are kept too. If a message to us may be about someone’s safety, we keep it, who it’s about and what we did, even after the rest is deleted. <Link to="/legal/privacy">Our privacy policy has the details.</Link></p>
      <form onSubmit={submit} noValidate>
        <Field label="Your password">
          {({ id }) => <input id={id} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
        </Field>
        <Field label="6-digit code from your authenticator app">
          {({ id }) => <input id={id} type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />}
        </Field>
        <Field label={`Type your family name to confirm: ${fam.familyName}`}>
          {({ id }) => <input id={id} type="text" autoComplete="off" value={confirm} onChange={(e) => setConfirm(e.target.value)} />}
        </Field>
        {error && <p className="err" role="alert">{error}</p>}
        <button className="btn danger wide" type="submit" disabled={busy || !password || code.length !== 6 || !matches}>
          {busy ? 'Deleting…' : 'Delete everything for our family'}
        </button>
      </form>
      <p className="fine">Teens can't do this. Only a parent, with their password and authenticator, can.</p>
    </Layout>
  )
}
