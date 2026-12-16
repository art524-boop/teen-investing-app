// Stage 13 Part F: Account → Parent PIN (set, change, turn off on this phone).
import { useState } from 'react'
import { Flow, useBack } from '../../components/rd'
import { Spinner } from '../../components/ui'
import { callFn, errorText } from '../../lib/api'
import { pinDevice, SetPinForm, usePin } from '../../lib/pin'

export default function PinSettings() {
  const back = useBack('/parent/account')
  const pin = usePin()
  const [mode, setMode] = useState<'view' | 'set'>('view')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const s = pin.status
  const remove = async () => {
    if (!(await pin.ask())) return
    setBusy(true); setMsg('')
    try { await callFn('parent-pin', { action: 'remove', device_id: pinDevice() }); await pin.refresh(); setMsg('The PIN is off on this phone.') }
    catch (e) { setMsg(errorText(e)) }
    finally { setBusy(false) }
  }
  const change = async () => { if (await pin.ask()) { setMsg(''); setMode('set') } }
  return (
    <Flow side="parent" title="Parent PIN" onBack={back}>
      {!s ? <Spinner /> : !s.enabled ? (
        <p className="muted" id="pin-off">The parent PIN isn’t switched on for this app yet. You’ll log in with your password and authenticator code as now.</p>
      ) : mode === 'set' ? (
        <SetPinForm onDone={() => { setMode('view'); void pin.refresh(); setMsg('PIN saved for this phone.') }} onLater={() => setMode('view')} laterLabel="Cancel" />
      ) : (
        <>
          <p>{s.has_pin ? 'This phone has a parent PIN.' : 'This phone has no parent PIN yet.'}</p>
          <ul className="muted">
            <li>The parent side asks for it when the app opens and after 5 minutes without use.</li>
            <li>Approvals and money moves ask for it if it wasn’t entered in the last 5 minutes.</li>
            <li>5 wrong tries turn it off; then you log in with your password and authenticator code.</li>
          </ul>
          <button type="button" className="b pri wide" id="pin-change" onClick={() => void change()}>{s.has_pin ? 'Change PIN' : 'Set a PIN'}</button>
          {s.has_pin && <button type="button" className="b wide" id="pin-lock" onClick={() => void pin.lock()}>Lock parent side now</button>}
          {s.has_pin && <button type="button" className="b link" id="pin-remove" disabled={busy} onClick={() => void remove()}>Turn off the PIN on this phone</button>}
        </>
      )}
      {msg && <p className="ok-msg" role="status">{msg}</p>}
    </Flow>
  )
}
