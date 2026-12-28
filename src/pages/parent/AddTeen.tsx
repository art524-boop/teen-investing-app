import { useState, type FormEvent } from 'react'
import { Link } from '../../lib/router'
import { Layout } from '../../components/Layout'
import { AvatarPicker, Field } from '../../components/ui'
import { InviteCard, type Invite } from './InviteCard'
import { callFn, errorText } from '../../lib/api'
import { useFamily } from '../../lib/familyData'
import { tourEvent } from '../../tour/store'
import { APP_NAME } from '../../lib/app'

const AGES = [13, 14, 15, 16, 17]

export default function AddTeen() {
  const { reload } = useFamily()
  const [nickname, setNickname] = useState('')
  const [age, setAge] = useState<number | null>(null)
  const [avatar, setAvatar] = useState('')
  const [guardian, setGuardian] = useState(false)
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<{ nickname: string; invite: Invite } | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (!nickname.trim()) return setError('Please enter a nickname.')
    if (!age) return setError('Please choose an age.')
    if (!avatar) return setError('Please choose an avatar.')
    if (!guardian) return setError('Please tick the box to confirm you are their parent or legal guardian.')
    if (!consent) return setError('Please tick the box to agree to us using your teen’s details.')
    setBusy(true)
    try {
      const r = await callFn<{ teen: { nickname: string }; invite: Invite }>('create-teen', {
        nickname: nickname.trim(), age_band: age, avatar, consent: true,
      })
      setResult({ nickname: r.teen.nickname, invite: r.invite })
      tourEvent('teen-added')
      void reload()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  if (result) {
    return (
      <Layout side="parent" title="Invite code">
        <h1>{result.nickname} is added</h1>
        <InviteCard nickname={result.nickname} invite={result.invite} />
        <Link className="btn pri wide" to="/parent">Done</Link>
      </Layout>
    )
  }

  return (
    <Layout side="parent" title="Add a teen">
      <p><Link className="backlink" to="/parent">Home</Link></p>
      <h1>Add a teen</h1>
      <p className="lead">A nickname, an age and an animal are all we need. You get a code for their phone, and they choose a username and PIN.</p>
      <form onSubmit={submit} noValidate data-tour="teen-form">
        <Field label="Nickname" hint="What your teen likes to be called.">
          {({ id, describedBy }) => (
            <input id={id} type="text" data-tour="nickname" value={nickname} maxLength={30} autoComplete="off" aria-describedby={describedBy} onChange={(e) => setNickname(e.target.value)} />
          )}
        </Field>
        <div className="field" role="group" aria-labelledby="age-label">
          <div className="label" id="age-label">Age</div>
          <div className="seg">
            {AGES.map((a) => (
              <button type="button" key={a} aria-pressed={age === a} onClick={() => setAge(a)}>{a}</button>
            ))}
          </div>
        </div>
        <AvatarPicker value={avatar} onChange={setAvatar} />
        <label className="chk">
          <input type="checkbox" id="is-guardian" checked={guardian} onChange={(e) => setGuardian(e.target.checked)} />
          <span>I’m {nickname.trim() || 'this teen'}’s parent or legal guardian.</span>
        </label>
        <label className="chk">
          <input type="checkbox" id="agree-details" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span>I agree to {APP_NAME} collecting and using {nickname.trim() ? `${nickname.trim()}’s` : 'their'} details to run their space.</span>
        </label>
        <p className="hint" id="consent-why">That’s their nickname, age, animal, username, a scrambled PIN and what they do in the app. No ads, no trackers. You can stop at any time and have it deleted. Read the <Link to="/legal/privacy" target="_blank">privacy policy<span className="sr-only"> (opens in a new tab)</span></Link> and the <Link to="/legal/teen_guide" target="_blank">teen guide<span className="sr-only"> (opens in a new tab)</span></Link>.</p>
        {error && <p className="err" role="alert">{error}</p>}
        <button className="btn pri wide" type="submit" disabled={busy}>{busy ? 'Adding…' : 'Add teen and get invite code'}</button>
      </form>
    </Layout>
  )
}
