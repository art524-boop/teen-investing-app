import { useEffect, useRef, useState } from 'react'
import { markStep, requestTimeline, supabase } from '../lib/supabase'

/**
 * Stage 13 Part G: shown inside a loading screen. After 8 seconds it says "Taking longer than
 * usual…" with a Retry button. If the screen takes more than 10 seconds to open (or the person
 * taps Retry after that), the time and the request timeline go to our own error log (app_errors):
 * step names and times only, never ids, names or amounts.
 */
export function SlowStart({ screen }: { screen: string }) {
  const start = useRef(performance.now() < 5000 ? 0 : performance.now())
  const logged = useRef(false)
  const [slow, setSlow] = useState(false)
  const log = () => {
    const ms = Math.round(performance.now() - start.current)
    if (logged.current || ms < 10_000 || !navigator.onLine) return
    logged.current = true
    void supabase.rpc('log_slow_open', { p_ms: ms, p_screen: screen, p_version: __APP_VERSION__, p_timeline: requestTimeline() }).then(() => {}, () => {})
  }
  useEffect(() => {
    markStep(`${screen} loading`)
    const id = window.setTimeout(() => setSlow(true), Math.max(0, 8000 - (performance.now() - start.current)))
    return () => { window.clearTimeout(id); markStep(`${screen} shown`); log() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  if (!slow) return null
  return (
    <div className="slow-start" role="status">
      <p>Taking longer than usual…</p>
      <p className="muted small">{navigator.onLine ? 'The connection may be slow.' : 'You look to be offline.'}</p>
      <button type="button" className="b" id="slow-retry" onClick={() => { markStep('retry'); log(); window.location.reload() }}>Retry</button>
    </div>
  )
}
