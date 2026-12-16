import { useEffect, useRef, useState } from 'react'
import { SUPABASE_KEY, SUPABASE_URL, markStep, requestTimeline, supabase } from '../lib/supabase'

/**
 * Stage 13 Part G: shown inside a loading screen. After 8 seconds it says "Taking longer than
 * usual…" with a Retry button. If the screen takes more than 10 seconds to open (or the person
 * taps Retry, or it is still loading after 15 seconds, or the person leaves), the time and the request
 * timeline go to our own error log (app_errors): step names and times only, never ids, names or
 * amounts.
 */
export function SlowStart({ screen }: { screen: string }) {
  const start = useRef(performance.now() < 5000 ? 0 : performance.now())
  const logged = useRef(false)
  const token = useRef('')
  const [slow, setSlow] = useState(false)
  const log = (leaving = false) => {
    const ms = Math.round(performance.now() - start.current)
    if (logged.current || ms < 10_000 || !navigator.onLine) return
    logged.current = true
    const args = { p_ms: ms, p_screen: screen, p_version: __APP_VERSION__, p_timeline: requestTimeline() }
    if (leaving) {
      // The page is going away: a keep-alive request still reaches the server after it closes.
      void fetch(`${SUPABASE_URL}/rest/v1/rpc/log_slow_open`, {
        method: 'POST', keepalive: true,
        headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${token.current || SUPABASE_KEY}` },
        body: JSON.stringify(args),
      }).catch(() => {})
      return
    }
    void supabase.rpc('log_slow_open', args).then(() => {}, () => {})
  }
  useEffect(() => {
    markStep(`${screen} loading`)
    void supabase.auth.getSession().then(({ data }) => { token.current = data.session?.access_token ?? '' }, () => {})
    const id = window.setTimeout(() => setSlow(true), Math.max(0, 8000 - (performance.now() - start.current)))
    // Still loading after 15 s: log now, while the page is alive (a person may give up and close it).
    const still = window.setTimeout(() => { markStep(`${screen} still loading`); log() }, Math.max(0, 15_000 - (performance.now() - start.current)))
    const away = () => { markStep(`${screen} left while loading`); log(true) }
    window.addEventListener('pagehide', away)
    return () => { window.clearTimeout(id); window.clearTimeout(still); window.removeEventListener('pagehide', away); markStep(`${screen} shown`); log() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  if (!slow) return null
  return (
    <div className="slow-start" role="status">
      <p>Taking longer than usual…</p>
      <p className="muted small">{navigator.onLine ? 'The connection may be slow.' : 'You look to be offline.'}</p>
      <button type="button" className="b" id="slow-retry" onClick={() => { markStep('retry'); log(true); window.location.reload() }}>Retry</button>
    </div>
  )
}
