import { useLayoutEffect, useState, type FormEvent } from 'react'
import { Link } from '../../lib/router'
import { Layout } from '../../components/Layout'
import { Field } from '../../components/ui'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { errorText } from '../../lib/api'
import { useFamily } from '../../lib/familyData'

/** Your details: your name and the family name. */
export default function Details() {
  const { session, familyId } = useAuth()
  const fam = useFamily()
  const [name, setName] = useState('')
  const [family, setFamily] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  useLayoutEffect(() => { setName(fam.parentName); setFamily(fam.familyName) }, [fam.parentName, fam.familyName])

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setMsg(null)
    if (!name.trim() || !family.trim()) return setMsg({ ok: false, text: 'Please fill in both names.' })
    setBusy(true)
    const [a, b] = await Promise.all([
      supabase.from('parents').update({ display_name: name.trim() }).eq('id', session?.user.id ?? ''),
      supabase.from('families').update({ name: family.trim() }).eq('id', familyId ?? ''),
    ])
    setBusy(false)
    const err = a.error ?? b.error
    if (err) return setMsg({ ok: false, text: errorText(err) })
    setMsg({ ok: true, text: 'Saved.' })
    await fam.reload()
  }

  return (
    <Layout side="parent" title="Your details">
      <p><Link className="backlink" to="/parent/account">Account</Link></p>
      <h1>Your details</h1>
      <form onSubmit={save} noValidate>
        <Field label="Your name">{({ id }) => <input id={id} type="text" maxLength={40} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label="Family name">{({ id }) => <input id={id} type="text" maxLength={40} value={family} onChange={(e) => setFamily(e.target.value)} />}</Field>
        <div className="field"><div className="label">Email</div><div>{session?.user.email}</div><p className="fine" style={{ margin: 0 }}><Link to="/parent/account/security">Change it in Security</Link></p></div>
        {msg && <p className={msg.ok ? 'ok' : 'err'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
        <button className="btn pri wide" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </form>
    </Layout>
  )
}
