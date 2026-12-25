// Stage 15 (A2): getting back in without the authenticator. A backup code works straight away.
// Without one, a person checks who is asking and the account waits a few days, on purpose.
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from '../../lib/router'
import { Field, Spinner } from '../../components/ui'
import { supabase } from '../../lib/supabase'
import { callFn, errorText, fmtDate } from '../../lib/api'

export interface Recovery { can_ask?: boolean; status: 'none' | 'asked' | 'approved'; asked_at: string | null; ready_at: string | null; codes_left: number; codes_made_at: string | null; hold_until: string | null }
export async function loadRecovery(): Promise<Recovery> {
  const { data, error } = await supabase.rpc('recovery_state')
  if (error) throw error
  return data as Recovery
}

export function LostAuthenticator({ onReplaced, onCancel }: { onReplaced: () => Promise<void>; onCancel: () => void }) {
  const [state, setState] = useState<Recovery | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const load = useCallback(() => loadRecovery().then(setState).catch((e) => setError(errorText(e))), [])
  useEffect(() => { void load() }, [load])

  const run = async (body: Record<string, unknown>, then: () => Promise<unknown>) => {
    setBusy(true); setError('')
    try { await callFn('account-security', body); await then() } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  const use = (e: FormEvent) => { e.preventDefault(); void run({ action: 'use_code', backup: code }, onReplaced) }
  const ready = state?.status === 'approved' && !!state.ready_at && new Date(state.ready_at).getTime() <= Date.now()
  return (
    <div id="lost-authenticator">
      <h1>Lost your authenticator?</h1>
      {!state && !error && <Spinner />}
      {state && (
        <>
          <form onSubmit={use} noValidate className="card">
            <h2 style={{ marginTop: 0 }}>Use a backup code</h2>
            <p className="fine">These are the 10 codes you saved from Account, Security. Each one works once.</p>
            <Field label="Backup code">
              {({ id }) => <input id={id} type="text" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={14} placeholder="ABCDE-23456" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />}
            </Field>
            <button className="btn pri wide" type="submit" disabled={busy || code.replace(/[^A-Z0-9]/g, '').length !== 10}>{busy ? 'Checking…' : 'Continue'}</button>
          </form>
          <div className="card">
            <h2 style={{ marginTop: 0 }}>No backup codes?</h2>
            {state.status === 'none' && !state.can_ask && <div id="recovery-closed">
              <p className="fine">We can’t replace a lost authenticator for you yet, so without a code from it, or a backup code, you can’t log in. These can still get you in:</p>
              <ul className="fine">
                <li><b>Your old phone.</b> If it still turns on, the authenticator app on it still works, even without a SIM.</li>
                <li><b>A new phone.</b> Install the same authenticator app and sign in to it with the account you used before. If it was backed up, your codes come back.</li>
                <li><b>Another phone or computer where you’re still logged in.</b> It keeps working, except for changes to your security. Don’t log out there.</li>
              </ul>
              <p className="fine">If none of these work, tell us from Get help. We’ll have your message, but we can’t let you in until this is ready. Your account and its investments stay as they are, and your teen can still log in.</p>
            </div>}
            {state.status === 'none' && state.can_ask && <>
              <p className="fine">We’ll check it’s really you, then wait 3 days before the change, so nobody else can take over your account quickly. We email you at every step.</p>
              <button type="button" className="btn wide" id="ask-recovery" disabled={busy} onClick={() => void run({ action: 'ask' }, load)}>Ask us to replace it</button>
            </>}
            {state.status === 'asked' && <p className="ok" role="status" id="recovery-asked">We have your request from {fmtDate(state.asked_at!)}. We’ll email you to check it’s you. Only answer from the email on your account.</p>}
            {state.status === 'approved' && !ready && <p className="ok" role="status" id="recovery-waiting">We checked it’s you. Come back after {fmtDate(state.ready_at!)} to set up a new authenticator.</p>}
            {ready && <>
              <p className="ok" role="status">You can set up a new authenticator now.</p>
              <button type="button" className="btn pri wide" id="finish-recovery" disabled={busy} onClick={() => void run({ action: 'finish' }, onReplaced)}>{busy ? 'One moment…' : 'Set up a new one'}</button>
            </>}
          </div>
          <p className="fine">Afterwards, other phones are logged out and withdrawals pause for 3 days. Your investments aren’t affected.</p>
        </>
      )}
      {error && <p className="err" role="alert">{error}</p>}
      <button type="button" className="btn ghost wide" onClick={onCancel}>Back to the code</button>
      <p className="fine center"><Link to="/help/ask?about=cant_login">Something else? Get help</Link></p>
    </div>
  )
}
