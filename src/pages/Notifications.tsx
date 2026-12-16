// Stage 13 Part E: notification settings on this phone (parent: Account → Notifications,
// teen: Me → Notifications). On/off per kind, and dollar amounts on the lock screen (off by default).
import { useEffect, useState } from 'react'
import { Flow, useBack } from '../components/rd'
import { useAuth } from '../lib/auth'
import { useFamily } from '../lib/familyData'
import { currentSubscription, loadPrefs, PARENT_KINDS, pushSupport, savePrefs, TEEN_KINDS, turnOffPush, turnOnPush, type Prefs, type PushKind } from '../lib/push'

export default function Notifications() {
  const { role } = useAuth()
  const fam = useFamily()
  const teen = role === 'teen'
  const back = useBack(teen ? '/teen/me' : '/parent/account')
  const kinds = teen ? TEEN_KINDS : PARENT_KINDS
  const [on, setOn] = useState<boolean | null>(null)
  const [prefs, setPrefs] = useState<Prefs | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const support = pushSupport()
  useEffect(() => {
    void currentSubscription().then((s) => setOn(!!s))
    void loadPrefs().then(setPrefs).catch(() => setPrefs({ off: [], show_amounts: false }))
  }, [])
  const toggleDevice = async () => {
    setBusy(true); setMsg(null)
    try {
      if (on) { await turnOffPush(); setOn(false); setMsg({ ok: true, text: 'Notifications are off on this phone.' }) }
      else { await turnOnPush(); setOn(true); setMsg({ ok: true, text: 'Notifications are on for this phone.' }) }
    } catch (e) { setMsg({ ok: false, text: pushErrorText(e) }) }
    finally { setBusy(false) }
  }
  const save = async (p: Prefs) => {
    setPrefs(p)
    try { await savePrefs(p) } catch (e) { setMsg({ ok: false, text: (e as Error).message }) }
  }
  const flip = (k: PushKind) => prefs && void save({ ...prefs, off: prefs.off.includes(k) ? prefs.off.filter((x) => x !== k) : [...prefs.off, k] })
  return (
    <Flow side={teen ? 'teen' : 'parent'} title="Notifications" onBack={back}>
      {fam.isDemo ? (
        <p className="muted" id="push-demo">Notifications are off in the demo family.</p>
      ) : support === 'ios-home-screen' ? (
        <div className="card tip-card" id="push-ios">
          <b>On iPhone, add the app to your Home Screen first</b>
          <ol className="muted">
            <li>Tap the Share button in Safari.</li>
            <li>Choose “Add to Home Screen”.</li>
            <li>Open the app from your Home Screen and come back here.</li>
          </ol>
        </div>
      ) : support === 'unsupported' ? (
        <p className="muted" id="push-unsupported">This browser can’t show notifications from the app. Try Chrome on Android, or the Home Screen app on iPhone.</p>
      ) : (
        <>
          <div className="card row-between">
            <span className="grow"><b>This phone</b><span className="muted one">{on == null ? 'Checking…' : on ? 'Notifications are on' : 'Notifications are off'}</span></span>
            <button type="button" className={`b ${on ? '' : 'pri'}`} id="push-toggle" disabled={busy || on == null || support === 'denied'} onClick={() => void toggleDevice()}>{on ? 'Turn off' : 'Turn on'}</button>
          </div>
          {support === 'denied' && <p className="err" role="alert">Notifications are blocked for this app. Allow them in your browser or phone settings, then come back.</p>}
        </>
      )}
      {msg && <p className={msg.ok ? 'ok-msg' : 'err'} role="status">{msg.text}</p>}
      {prefs && !fam.isDemo && (
        <fieldset className="card plain" id="push-kinds">
          <legend className="lbl">What to tell {teen ? 'you' : 'you about'}</legend>
          {kinds.map((k) => (
            <label key={k.kind} className="switch-row">
              <span className="grow"><b>{k.label}</b><span className="muted one">{k.hint}</span></span>
              <input type="checkbox" role="switch" checked={!prefs.off.includes(k.kind)} onChange={() => flip(k.kind)} />
            </label>
          ))}
          <label className="switch-row">
            <span className="grow"><b>Show amounts on the lock screen</b><span className="muted one">Off: notifications never show dollar amounts.</span></span>
            <input type="checkbox" role="switch" id="push-amounts" checked={prefs.show_amounts} onChange={() => void save({ ...prefs, show_amounts: !prefs.show_amounts })} />
          </label>
        </fieldset>
      )}
    </Flow>
  )
}

/** Plain words for what the browser or phone says when notifications can't be switched on. */
export function pushErrorText(e: unknown): string {
  const m = `${(e as { name?: string })?.name ?? ''} ${(e as Error)?.message ?? ''}`
  if (/NotAllowed|permission|denied/i.test(m)) return 'Notifications are blocked for this app. Allow them in your browser or phone settings, then try again.'
  if (/AbortError|push service|network|fetch/i.test(m)) return 'We couldn’t reach your phone’s notification service. Check the connection and try again.'
  return (e as Error)?.message || 'Notifications could not be switched on. Please try again.'
}
