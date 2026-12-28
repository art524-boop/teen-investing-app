// Stage 13 Part E: notification settings on this phone (parent: Account → Notifications,
// teen: Me → Notifications). On/off per kind, and dollar amounts on the lock screen (off by default).
import { useEffect, useState } from 'react'
import { Flow, useBack } from '../components/rd'
import { Link } from '../lib/router'
import { useAuth } from '../lib/auth'
import { useFamily } from '../lib/familyData'
import { useCached, rpc } from '../lib/cache'
import { ALWAYS, currentSubscription, loadPrefs, MONEY_KINDS, PARENT_KINDS, pushSupport, savePrefs, TEEN_KINDS, turnOffPush, turnOnPush, type Prefs, type PushKind } from '../lib/push'

const HOURS = Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h % 12 || 12} {h < 12 ? 'am' : 'pm'}</option>)
const at = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Australia/Sydney' })

/** "Did it reach me?": the last pushes and emails, and whether each one went. */
function Delivered() {
  const { data } = useCached('deliveries', () => rpc<{ via: 'push' | 'email'; title: string; at: string; sent_at: string | null; status: 'sent' | 'waiting' | 'failed' }[]>('notice_deliveries', { p_limit: 20 }))
  if (!data?.length) return null
  const word = { sent: 'Sent', waiting: 'Not sent yet', failed: 'Didn’t go through' }
  return (
    <details className="card" id="deliveries"><summary><b>What was sent</b></summary>
      <ul className="plain-list">{data.map((d, i) => <li key={i}><b>{d.title}</b><span className="muted" style={{ display: 'block' }}>{d.via === 'push' ? 'Push' : 'Email'} · {at.format(new Date(d.sent_at ?? d.at))} · {word[d.status]}</span></li>)}</ul>
    </details>
  )
}

export default function Notifications() {
  const { role } = useAuth()
  const fam = useFamily()
  const teen = role === 'teen'
  const back = useBack(teen ? '/teen/me' : '/parent/account')
  const kinds = teen ? TEEN_KINDS : [...PARENT_KINDS, ...MONEY_KINDS]
  const [on, setOn] = useState<boolean | null>(null)
  const [prefs, setPrefs] = useState<Prefs | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const support = pushSupport()
  useEffect(() => {
    void currentSubscription().then((s) => setOn(!!s))
    void loadPrefs(teen).then(setPrefs).catch(() => setPrefs({ off: [], show_amounts: false, quiet_from: teen ? 21 : null, quiet_to: teen ? 7 : null, news: false }))
  }, [teen])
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
          {!teen && <div className="switch-row static" id="push-always"><span className="grow"><b>Money and security</b><span className="muted" style={{ display: 'block' }}>{ALWAYS}</span></span><span className="pill">Always on</span></div>}
          <label className="switch-row">
            <span className="grow"><b>Show amounts on the lock screen</b><span className="muted one">Off: notifications never show dollar amounts.</span></span>
            <input type="checkbox" role="switch" id="push-amounts" checked={prefs.show_amounts} onChange={() => void save({ ...prefs, show_amounts: !prefs.show_amounts })} />
          </label>
        </fieldset>
      )}
      {prefs && !fam.isDemo && (
        <fieldset className="card plain" id="push-quiet">
          <legend className="lbl">Quiet hours</legend>
          <label className="switch-row">
            <span className="grow"><b>No pushes at night</b><span className="muted" style={{ display: 'block' }}>They wait until morning, Sydney time.{teen ? '' : ' Security alerts still come straight away.'}</span></span>
            <input type="checkbox" role="switch" checked={prefs.quiet_from != null} onChange={() => void save({ ...prefs, ...(prefs.quiet_from == null ? { quiet_from: 21, quiet_to: 7 } : { quiet_from: null, quiet_to: null }) })} />
          </label>
          {prefs.quiet_from != null && <div className="row gap">
            <label className="fld grow"><span>From</span><select value={prefs.quiet_from} onChange={(e) => void save({ ...prefs, quiet_from: Number(e.target.value) })}>{HOURS}</select></label>
            <label className="fld grow"><span>To</span><select value={prefs.quiet_to ?? 7} onChange={(e) => void save({ ...prefs, quiet_to: Number(e.target.value) })}>{HOURS}</select></label>
          </div>}
        </fieldset>
      )}
      {prefs && !fam.isDemo && !teen && (
        <label className="switch-row card" id="news-row">
          <span className="grow"><b>News by email</b><span className="muted" style={{ display: 'block' }}>What’s new in the app, now and then. Off unless you turn it on, and every email has a link to stop them.</span></span>
          <input type="checkbox" role="switch" checked={prefs.news} onChange={() => void save({ ...prefs, news: !prefs.news })} />
        </label>
      )}
      {!fam.isDemo && <Delivered />}
      <p><Link to={teen ? '/teen/alerts' : '/parent/alerts'}>See all your alerts</Link></p>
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
