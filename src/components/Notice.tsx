// Stage 15 (C6): the owner's message to everyone, for an outage or planned work. Read every 5 minutes.
import { useSyncExternalStore } from 'react'
import { supabase } from '../lib/supabase'

interface Msg { is_on: boolean; level: 'info' | 'problem'; text: string; ends_at: string | null }
let now: Msg | null = null
let at = 0
const subs = new Set<() => void>()
function look() {
  if (Date.now() - at < 300_000 || document.hidden) return
  at = Date.now()
  void supabase.from('app_notice').select('is_on, level, text, ends_at').maybeSingle().then(({ data }) => { if (data) { now = data as Msg; subs.forEach((f) => f()) } }, () => {})
}
const subscribe = (f: () => void) => {
  subs.add(f)
  const first = window.setTimeout(look, 1500) // after the first screen has its data
  const t = window.setInterval(look, 60_000)
  return () => { subs.delete(f); window.clearTimeout(first); window.clearInterval(t) }
}
export function Notice() {
  const m = useSyncExternalStore(subscribe, () => now)
  if (!m?.is_on || (m.ends_at && new Date(m.ends_at).getTime() < Date.now())) return null
  return <div className={`app-notice ${m.level}`} role="status" id="app-notice">{m.text}</div>
}
