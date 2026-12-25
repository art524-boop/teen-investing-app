import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from '../../lib/router'
import { Flow, useBack } from '../../components/rd'
import { Field } from '../../components/ui'
import { supabase } from '../../lib/supabase'
import { callFn, errorText } from '../../lib/api'
import { track } from '../../lib/track'
import { StepNames } from '../SignupSteps'
import { APP_NAME } from '../../lib/app'
import { ExampleLine } from '../../components/ExampleLine'
import { Pic } from '../../art/Art'

type Step = 1 | 2 | 3 | 4
type Errs = Partial<Record<'code' | 'name' | 'email' | 'family' | 'consent' | 'password', string>>

const NAMES = ['Invite code', 'You', 'Your family', 'Secure your account']
const TITLES = ['Your invite code', 'Create your family account', 'Your family', 'Secure your account']
const STEP_EVENT: Record<number, string> = { 2: 'you', 3: 'family', 4: 'secure' }
const CODE_CHARS = /[^A-Z0-9]/g

/** Parent sign-up by invite only: Invite code → You → Your family → Secure your account. The code is
 *  checked first (it becomes a short-lived ticket) and used up when the account is created. */
export default function ParentSignUp() {
  const leave = useBack('/')
  const [params] = useSearchParams()
  const [step, setStep] = useState<Step>(1)
  const [code, setCode] = useState(() => (params.get('code') ?? '').toUpperCase().replace(CODE_CHARS, '').slice(0, 8))
  const [ticket, setTicket] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [family, setFamily] = useState('')
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [errs, setErrs] = useState<Errs>({})
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const refs = {
    code: useRef<HTMLInputElement>(null),
    name: useRef<HTMLInputElement>(null), email: useRef<HTMLInputElement>(null), family: useRef<HTMLInputElement>(null),
    consent: useRef<HTMLInputElement>(null), password: useRef<HTMLInputElement>(null),
  }

  // Funnel counts: the screen once, each later step the first time it is reached.
  const counted = useRef(new Set<number>())
  useEffect(() => {
    if (counted.current.has(step)) return
    counted.current.add(step)
    if (step === 1) track('signup_started', 'parent')
    else track('signup_step', 'parent', STEP_EVENT[step])
  }, [step])

  /** Checks one step; shows the problems and moves focus to the first one. */
  const check = (s: Step): boolean => {
    const e: Errs = {}
    if (s === 1) {
      if (code.length !== 8) e.code = 'Enter the 8-character invite code.'
    } else if (s === 2) {
      if (!name.trim()) e.name = 'Please fill in your name.'
      if (!/^\S+@\S+\.\S+$/.test(email.trim())) e.email = 'Please enter your email address, e.g. alex@example.com.'
    } else if (s === 3) {
      if (!family.trim()) e.family = 'Please fill in your family name.'
      if (!consent) e.consent = 'Please tick the box to agree to the privacy policy.'
    } else if (password.length < 10) {
      e.password = 'Please use a password of at least 10 characters.'
    }
    setErrs(e)
    const first = (Object.keys(e) as (keyof Errs)[])[0]
    if (first) refs[first].current?.focus()
    return !first
  }

  /** Typing in a box (or ticking) clears its message. */
  const fix = (k: keyof Errs) => { if (errs[k]) setErrs((all) => { const left = { ...all }; delete left[k]; return left }) }

  const go = (s: Step) => { setErrs({}); setError(''); setStep(s) }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (!check(step)) return
    if (step === 1) {
      setBusy(true)
      try {
        const r = await callFn<{ ticket: string }>('signup-code', { code })
        setTicket(r.ticket)
        track('signup_step', 'parent', 'code')
        go(2)
      } catch (err) {
        setErrs({ code: errorText(err) }); refs.code.current?.focus()
      } finally { setBusy(false) }
      return
    }
    if (step < 4) return go((step + 1) as Step)
    if (!ticket) return go(1)
    // Every step again before the one server call (the data is kept between steps).
    if (!name.trim() || !family.trim()) return setError('Please fill in your name and your family name.')
    if (password.length < 10) return setError('Please use a password of at least 10 characters.')
    if (!consent) return setError('Please tick the box to agree to the privacy policy.')
    setBusy(true)
    const { error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/parent/two-step`,
        data: { display_name: name.trim(), family_name: family.trim(), consent: 'true', signup_ticket: ticket },
      },
    })
    setBusy(false)
    if (error) {
      // The database refuses the account when the code was used up or ran out in the meantime.
      if (/database error saving new user|invite code/i.test(error.message)) {
        setTicket(''); go(1)
        setErrs({ code: 'That invite code can’t be used any more. Check it, or ask for a new one.' })
        return
      }
      return setError(errorText(error))
    }
    track('signup_finished', 'parent')
    setSent(true)
  }

  if (sent) {
    return (
      <Flow side="parent" title="Check your email" noBack onBack={leave}
        footer={<Link className="b pri wide" to="/parent/login">Go to log in</Link>}>
        <p>We sent a link to <b>{email}</b>. Open it on this phone to confirm your address.</p>
        <div className="card soft su-next">
          <b>Next: set up an authenticator app</b>
          <p>After you confirm, you'll add {APP_NAME} to an authenticator app (such as Google Authenticator or Microsoft Authenticator). A 6-digit code on your phone keeps your family safe. It takes about 2 minutes.</p>
        </div>
        <p className="hint">No email after a few minutes? Check your junk folder.</p>
      </Flow>
    )
  }

  const nextLabel = step === 1 ? (busy ? 'Checking…' : 'Next') : step < 4 ? 'Next' : busy ? 'Creating…' : 'Create account'
  return (
    <Flow side="parent" title={TITLES[step - 1]} step={step} of={4} onBack={() => (step > 1 ? go((step - 1) as Step) : leave())}
      footer={<button className="b pri wide" type="submit" form="signup-form" disabled={busy}>{nextLabel}</button>}>
      <StepNames names={NAMES} step={step} />
      <ExampleLine />
      <div className="helphead"><Pic n={(['sprig', 'task', 'gift', 'tree'] as const)[step - 1]} size={56} />
      {step === 1 && <p className="su-lead">{APP_NAME} is invite-only. Enter the code from your invitation. No code? <Link to="/invitation">How to get one</Link></p>}
      {step === 2 && <p className="su-lead">Three quick steps. It takes about a minute.</p>}
      {step === 3 && <p className="su-lead">Your family's name, and our privacy policy.</p>}
      {step === 4 && <p className="su-lead">Last step: choose a password.</p>}</div>
      <form id="signup-form" onSubmit={submit} noValidate>
        {step === 1 && (
          <Field label="Invite code" hint="8 letters and numbers, e.g. K7QM4XPA." error={errs.code}>
            {({ id, describedBy, invalid }) => (
              <input ref={refs.code} id={id} type="text" autoComplete="off" autoCapitalize="characters" spellCheck={false} value={code} maxLength={8}
                aria-describedby={describedBy} aria-invalid={invalid || undefined} className="codein"
                onChange={(e) => { setCode(e.target.value.toUpperCase().replace(CODE_CHARS, '').slice(0, 8)); setTicket(''); fix('code') }} required />
            )}
          </Field>
        )}
        {step === 2 && (
          <>
            <Field label="Your name" hint="Your teen sees this on approvals, e.g. ‘Alex’." error={errs.name}>
              {({ id, describedBy, invalid }) => (
                <input ref={refs.name} id={id} type="text" autoComplete="name" value={name} maxLength={60} aria-describedby={describedBy}
                  aria-invalid={invalid || undefined} onChange={(e) => { setName(e.target.value); fix('name') }} required />
              )}
            </Field>
            <Field label="Email" hint="To log in and to reset your password. We never send marketing." error={errs.email}>
              {({ id, describedBy, invalid }) => (
                <input ref={refs.email} id={id} type="email" autoComplete="email" inputMode="email" value={email} aria-describedby={describedBy}
                  aria-invalid={invalid || undefined} onChange={(e) => { setEmail(e.target.value); fix('email') }} required />
              )}
            </Field>
          </>
        )}
        {step === 3 && (
          <>
            <Field label="Family name" hint="Shown at the top of your teen's app, e.g. “The Nguyens”." error={errs.family}>
              {({ id, describedBy, invalid }) => (
                <input ref={refs.family} id={id} type="text" autoComplete="family-name" value={family} maxLength={60} aria-describedby={describedBy}
                  aria-invalid={invalid || undefined} onChange={(e) => { setFamily(e.target.value); fix('family') }} required />
              )}
            </Field>
            <label className="ack su-consent">
              <input ref={refs.consent} type="checkbox" checked={consent} onChange={(e) => { setConsent(e.target.checked); fix('consent') }}
                aria-invalid={errs.consent ? true : undefined} aria-describedby={`su-consent-why${errs.consent ? ' su-consent-err' : ''}`} />
              <span>I agree to the <Link to="/legal/privacy" target="_blank">privacy policy<span className="sr-only"> (opens in a new tab)</span></Link> (also: <Link to="/legal/teen_guide" target="_blank">teen guide<span className="sr-only"> (opens in a new tab)</span></Link>).</span>
            </label>
            <p className="hint" id="su-consent-why">The privacy policy lists what we collect and why, including the details we’ll need to open an investment account. No ads, no trackers.</p>
            {errs.consent && <p className="err" id="su-consent-err" role="alert">{errs.consent}</p>}
          </>
        )}
        {step === 4 && (
          <>
            <input type="email" autoComplete="username" value={email} readOnly hidden />
            <Field label="Password" hint="At least 10 characters. Your password protects your family's account." error={errs.password}>
              {({ id, describedBy, invalid }) => (
                <input ref={refs.password} id={id} type="password" autoComplete="new-password" value={password} aria-describedby={describedBy}
                  aria-invalid={invalid || undefined} onChange={(e) => { setPassword(e.target.value); fix('password') }} required />
              )}
            </Field>
            <p className="hint">Next you'll confirm your email, then set up a 6-digit code on your phone (two-step verification).</p>
          </>
        )}
        {error && <p className="err" role="alert">{error}</p>}
      </form>
      <p className="hint su-alt">Already have an account? <Link to="/parent/login">Log in</Link></p>
    </Flow>
  )
}
