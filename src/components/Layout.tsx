import { Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from '../lib/router'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { errorText } from '../lib/api'
import { Field, Sheet } from './ui'
import { applyUpdate, useUpdateReady } from '../lib/pwa'
import { useFamilyMaybe } from '../lib/familyData'
import { demoTail } from '../lib/demo'
import { APP_NAME } from '../lib/app'
import { Notice } from './Notice'
import { offlineLine } from '../lib/net'
import { Logo } from '../art/Art'

const EntrySide = lazy(() => import('./EntrySide'))
/** Sign-in, sign-up and joining: the mark on top, and the garden beside the form on wide screens. */
const ENTRY = /^\/(parent\/(signup|login|two-step|forgot|reset)|teen\/(join|login))$/
const wideNow = () => typeof window !== 'undefined' && !!window.matchMedia?.('(min-width: 1000px)').matches
function useWide() {
  const [wide, setWide] = useState(wideNow)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1000px)')
    const set = () => setWide(mq.matches)
    mq.addEventListener('change', set)
    return () => mq.removeEventListener('change', set)
  }, [])
  return wide
}

/** Every screen: the demo banner (demo family only), the content, and the feedback button. */
export function Layout({ side, title, tabs, children }: { side: 'parent' | 'teen' | 'neutral'; title: string; tabs?: ReactNode; children: ReactNode }) {
  const mainRef = useRef<HTMLElement>(null)
  useEffect(() => {
    document.title = `${title} · ${APP_NAME}`
  }, [title])
  const entry = ENTRY.test(useLocation().pathname) && side !== 'neutral'
  const wide = useWide()
  return (
    <div className={`app ${side === 'teen' ? 'teen' : ''} ${tabs ? 'has-tabs' : ''}${entry ? ' entry' : ''}`}>
      {entry && wide && <Suspense fallback={<div className="entry-side" />}><EntrySide side={side} /></Suspense>}
      <TopBanner />
      <Notice />
      <OfflineBanner />
      <UpdateBanner />
      <main className="scr" ref={mainRef} id="main">
        {entry && <div className="entry-brand"><Logo size={36} />{APP_NAME}</div>}
        {children}
        <footer className="scr-foot"><FeedbackButton screen={title} /></footer>
      </main>
      {tabs}
    </div>
  )
}

/** The demo family's banner (it says when the copy resets). Real families have no banner. */
export function TopBanner() {
  const fam = useFamilyMaybe()
  if (fam?.isDemo) return <div className="banner" role="note" id="top-banner"><b>Demo family</b> · {demoTail()}</div>
  return null
}

/** "You're offline" while the phone has no connection. */
export function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false)
    window.addEventListener('online', on); window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])
  return online
}
export function OfflineBanner() {
  const online = useOnline()
  if (online) return null
  return <div className="offline" role="status">{offlineLine()}</div>
}

export function UpdateBanner() {
  const ready = useUpdateReady()
  if (!ready) return null
  return (
    <div className="upd" role="status">
      <span>New version ready</span>
      <button type="button" className="btn sm" onClick={applyUpdate}>Update</button>
    </div>
  )
}

function FeedbackButton({ screen }: { screen: string }) {
  const { session } = useAuth()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const send = async () => {
    if (!text.trim()) return
    setBusy(true)
    setMsg(null)
    const { error } = await supabase.from('feedback').insert({ screen: `${screen} (${location.pathname})`.slice(0, 60), text: text.trim() })
    setBusy(false)
    if (error) {
      setMsg({ ok: false, text: errorText(error) })
    } else {
      setText('')
      setMsg({ ok: true, text: 'Thanks! Your feedback was sent.' })
    }
  }

  return (
    <>
      <button type="button" className="fb-link" id="feedback-open" onClick={() => { setMsg(null); setOpen(true) }}>
        Send feedback about this screen
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Send feedback">
        {session ? (
          <>
            <p className="fine" style={{ marginTop: 0 }}>Tell us what's confusing, broken or great on this screen.</p>
            <Field label="Your feedback">
              {({ id }) => (
                <textarea id={id} value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} />
              )}
            </Field>
            {msg && <p className={msg.ok ? 'ok' : 'err'} role="status">{msg.text}</p>}
            <div className="two">
              <button type="button" className="btn" onClick={() => setOpen(false)}>Close</button>
              <button type="button" className="btn pri" disabled={busy || !text.trim()} onClick={send}>
                {busy ? 'Sending…' : 'Send'}
              </button>
            </div>
          </>
        ) : (
          <>
            <p>Please log in first, so we know which family the feedback is from.</p>
            <button type="button" className="btn wide" onClick={() => setOpen(false)}>Close</button>
          </>
        )}
      </Sheet>
    </>
  )
}
