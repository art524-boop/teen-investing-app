import { supabase } from './supabase'
import { isBrowserNoise } from './errorNoise'

/**
 * App errors go to our own database (app_errors) — never a third-party service. Only the message,
 * the screen and the app version are sent; the server masks emails, ids and long numbers.
 */
let sent = 0
const seen = new Set<string>()

export function reportError(message: string, kind: 'error' | 'server' = 'error') {
  if (!navigator.onLine) return // offline is not an app error
  const m = String(message || '').slice(0, 400)
  if (!m || seen.has(m) || sent >= 20) return // at most 20 a session, no repeats
  seen.add(m)
  sent++
  const screen = window.location.pathname.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, ':id').slice(0, 80)
  void supabase.rpc('log_app_error', { p_message: m, p_screen: screen, p_version: __APP_VERSION__, p_kind: kind }).then(() => {}, () => {})
}

export function installErrorReporting() {
  window.addEventListener('error', (e) => {
    if (e.message && !isBrowserNoise(e.message, e.filename, window.location.origin)) reportError(e.message)
  })
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason as { message?: string } | string | undefined
    const msg = typeof r === 'string' ? r : r?.message
    if (msg && !/Failed to fetch|NetworkError|Load failed|AbortError/.test(msg) && !isBrowserNoise(msg)) reportError(msg)
  })
}
