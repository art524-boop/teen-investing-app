import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from '../../lib/router'
import { Flow, useBack } from '../../components/rd'
import { Field, PinInput, Spinner } from '../../components/ui'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { ApiError, callFn, errorText } from '../../lib/api'
import { weakPin } from '../../lib/avatars'
import { track } from '../../lib/track'
import { StepNames } from '../SignupSteps'

type Step = 'code' | 'username' | 'pin'

/** Invite code → choose username → choose PIN (twice). One server call at the end. */
export default function TeenJoin() {
  const { loading, session, role, refresh } = useAuth()
  const navigate = useNavigate()
  const [step, setStep] = useState<Step>('code')
  const [code, setCode] = useState('')
  const [username, setUsername] = useState('')
  const [pin, setPin] = useState('')
  const [easy, setEasy] = useState(false) // the PIN itself needs changing, so the message sits under it
  const [pin2, setPin2] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const leave = useBack('/')

  // Funnel counts: the screen once, each later step the first time it is reached.
  const counted = useRef(new Set<Step>())
  const showing = !loading && !(session && role === 'teen')
  useEffect(() => {
    if (!showing || counted.current.has(step)) return
    counted.current.add(step)
    if (step === 'code') track('join_started', 'teen')
    else track('join_step', 'teen', step)
  }, [showing, step])

  // A problem moves focus to the box that needs fixing (its message is read out too).
  useEffect(() => {
    if (error) document.querySelector<HTMLElement>('#join-form [aria-invalid="true"]')?.focus()
  }, [error])

  if (loading) return <Spinner />
  if (session && role === 'teen') return <Navigate to="/teen" replace />

  const stepNo = step === 'code' ? 1 : step === 'username' ? 2 : 3

  const next = (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (step === 'code') {
      const c = code.toUpperCase().replace(/[\s-]/g, '')
      if (!/^[A-HJ-NP-Z2-9]{6}$/.test(c)) return setError('Invite codes are 6 letters and numbers. Check it with your parent.')
      setCode(c)
      setStep('username')
    } else if (step === 'username') {
      const u = username.trim().toLowerCase()
      if (!/^[a-z0-9_]{3,20}$/.test(u)) return setError('Use 3 to 20 letters, numbers or underscores.')
      setUsername(u)
      setStep('pin')
    } else {
      void finish()
    }
  }

  const finish = async () => {
    const first = (m: string) => { setEasy(true); setError(m); setPin2(''); document.querySelector<HTMLInputElement>('#join-form input[type=password]')?.focus() }
    if (pin.length !== 6) return first('Your PIN must be 6 digits.')
    if (weakPin(pin)) return first('That PIN is too easy to guess. Try a less obvious one.')
    setEasy(false)
    if (pin !== pin2) return setError('The two PINs don’t match. Try again.')
    setBusy(true)
    try {
      const r = await callFn<{ session: { access_token: string; refresh_token: string } }>('teen-join', { code, username, pin })
      // A parent signed in on this phone is replaced by the teen.
      await supabase.auth.setSession(r.session)
      track('join_finished', 'teen')
      await refresh()
      navigate('/teen', { replace: true })
    } catch (e) {
      setBusy(false)
      if (e instanceof ApiError && e.code === 'bad_code') { setStep('code'); setPin(''); setPin2('') }
      if (e instanceof ApiError && e.code === 'username_taken') setStep('username')
      setError(errorText(e))
    }
  }

  const back = () => {
    setError('')
    if (step === 'code') return leave()
    setStep(step === 'pin' ? 'username' : 'code')
  }

  const title = step === 'code' ? 'Join your family' : step === 'username' ? 'Choose a username' : 'Choose a PIN'
  return (
    <Flow side="teen" title={title} step={stepNo} of={3} onBack={back}
      footer={<button className="b pri wide" type="submit" form="join-form" disabled={busy}>{step === 'pin' ? (busy ? 'Joining…' : 'Join') : 'Next'}</button>}>
      <StepNames names={['Invite code', 'Username', 'PIN']} step={stepNo} />
      <form id="join-form" onSubmit={next} noValidate>
        {step === 'code' && (
          <>
            <p className="su-lead">Ask your parent for the 6-letter code from their app.</p>
            <Field label="Invite code" error={error}>
              {({ id, describedBy, invalid }) => (
                <input id={id} className="code-in" type="text" autoComplete="off" autoCapitalize="characters" spellCheck={false}
                  maxLength={8} value={code} aria-describedby={describedBy} aria-invalid={invalid || undefined}
                  onChange={(e) => setCode(e.target.value.toUpperCase())} />
              )}
            </Field>
          </>
        )}
        {step === 'username' && (
          <>
            <p className="su-lead">Pick a name only you and your family will see. No real names needed.</p>
            <Field label="Username" hint="3 to 20 letters, numbers or _. You'll use it to log in." error={error}>
              {({ id, describedBy, invalid }) => (
                <input id={id} type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={20}
                  value={username} aria-describedby={describedBy} aria-invalid={invalid || undefined}
                  onChange={(e) => setUsername(e.target.value.toLowerCase())} />
              )}
            </Field>
          </>
        )}
        {step === 'pin' && (
          <>
            <p className="su-lead">6 digits you'll remember. Don't use your birthday.</p>
            <input type="text" autoComplete="username" value={username} readOnly hidden />
            <Field label="PIN" hint="Not 123456 or the same digit six times." error={easy ? error : ''}>
              {({ id, describedBy, invalid }) => <PinInput id={id} value={pin} onChange={setPin} autoComplete="new-password" describedBy={describedBy} invalid={invalid} />}
            </Field>
            <Field label="Enter your PIN again" error={easy ? '' : error}>
              {({ id, describedBy, invalid }) => (
                <PinInput id={id} value={pin2} onChange={setPin2} autoComplete="new-password" describedBy={describedBy} invalid={invalid} />
              )}
            </Field>
          </>
        )}
      </form>
      <p className="hint su-alt">Already joined? <Link to="/teen/login">Log in</Link></p>
    </Flow>
  )
}
