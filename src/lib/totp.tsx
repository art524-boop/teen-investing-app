// Stage 14: "Enter the code from your authenticator app" for a parent who hasn't set a parent PIN.
// The server asks for it (hint "totp_required") before account-opening changes; the request is
// sent again once the code is verified (see onTotpRequired in supabase.ts).
import { useEffect, useId, useState, type ReactNode } from 'react'
import { onTotpRequired } from './supabase'
import { verifyCode } from './mfa'
import { errorText } from './api'
import { Sheet } from '../components/rd'
import { PinInput } from '../components/ui'

export function TotpGate({ children }: { children: ReactNode }) {
  const [asking, setAsking] = useState<((ok: boolean) => void) | null>(null)
  useEffect(() => {
    onTotpRequired(() => new Promise<boolean>((resolve) => setAsking(() => resolve)))
    return () => onTotpRequired(null)
  }, [])
  const done = (ok: boolean) => { asking?.(ok); setAsking(null) }
  return <>{children}<TotpSheet open={!!asking} onDone={done} /></>
}

function TotpSheet({ open, onDone }: { open: boolean; onDone: (ok: boolean) => void }) {
  const id = useId()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => { if (open) { setCode(''); setErr('') } }, [open])
  const submit = async (c = code) => {
    if (c.length !== 6 || busy) return
    setBusy(true); setErr('')
    try {
      const wrong = await verifyCode(c)
      if (wrong) { setCode(''); setErr(wrong); return }
      onDone(true)
    } catch (e) {
      setCode('')
      setErr(errorText(e))
    } finally { setBusy(false) }
  }
  return (
    <Sheet open={open} onClose={() => onDone(false)} title="Confirm it's you">
      <p className="muted" style={{ marginTop: 0 }}>Enter the 6-digit code from your authenticator app to change your account details. (Set a parent PIN in Account to use that instead.)</p>
      <div className="field">
        <label htmlFor={id}>Authenticator code</label>
        <PinInput id={id} autoComplete="one-time-code" value={code} onChange={(v) => { setCode(v); setErr(''); if (v.length === 6) void submit(v) }} describedBy={err ? `${id}-err` : undefined} />
        {err && <div className="err" id={`${id}-err`} role="alert">{err}</div>}
      </div>
      <button type="button" className="b pri wide" disabled={busy || code.length !== 6} onClick={() => void submit()}>{busy ? 'Checking…' : 'Confirm'}</button>
    </Sheet>
  )
}
