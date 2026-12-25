// Stage 15 (C7): what the app does without a connection. Nothing is ever kept back and sent later:
// a change made offline is refused at once, so an order or deposit can't go twice.
const KEY = 'last-data'
export const OFFLINE_WORDS = "You're offline, so nothing was sent. Try again when you're connected."

/** Asking for something to look at, not changing anything. */
export const OFFLINE_READ = "You're offline. Connect to see the latest."
const READS = /rpc\/(family_|market_snapshot|invest_snapshot|reference_data|activity_feed|portfolio_history|weekly_summary|monthly_statement|tax_summary|trade_confirmation|quote_sale|fees_now|docs_state|account_state|recovery_state|handover_state|closing_state|my_cases|my_phones|teen_history)/
export const offlineWords = (fn: string) => (READS.test(fn) ? OFFLINE_READ : OFFLINE_WORDS)

/** Called each time the family's data arrives. */
export function dataArrived() {
  try { localStorage.setItem(KEY, String(Date.now())) } catch { /* private mode */ }
}
/** "3:12 pm" today, or "24 Dec, 3:12 pm", or '' when nothing has loaded on this phone yet. */
export function lastData(): string {
  try {
    const at = Number(localStorage.getItem(KEY))
    if (!at) return ''
    const d = new Date(at), t = d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })
    return d.toDateString() === new Date().toDateString() ? t : `${d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}, ${t}`
  } catch { return '' }
}
export const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false
export const offlineLine = () => { const t = lastData(); return t ? `You're offline. What you see is from ${t}.` : "You're offline. Connect to see your account." }

/** Buttons marked data-net need the server. Offline they look switched off, and a tap says why. */
export function guardButtons(say: (m: string) => void) {
  const set = () => {
    const off = offline()
    document.documentElement.classList.toggle('offline', off)
    document.querySelectorAll('[data-net]').forEach((b) => (off ? b.setAttribute('aria-disabled', 'true') : b.removeAttribute('aria-disabled')))
  }
  const stop = (e: Event) => {
    if (!offline() || !(e.target as Element | null)?.closest?.('[data-net]')) return
    e.preventDefault(); e.stopPropagation(); say(OFFLINE_WORDS)
  }
  set()
  window.addEventListener('online', set); window.addEventListener('offline', set)
  document.addEventListener('click', stop, true)
  return () => { window.removeEventListener('online', set); window.removeEventListener('offline', set); document.removeEventListener('click', stop, true) }
}
