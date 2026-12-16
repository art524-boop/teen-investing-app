// Stage 12: where each person is in their first-run tour. Kept on this phone (localStorage) and
// saved to the server (save_tour) so the tour resumes on any phone. Nothing here changes money
// or credits; the server only keeps step numbers.
import { useSyncExternalStore } from 'react'
import { supabase } from '../lib/supabase'
import { track } from '../lib/track'

export type TourRole = 'parent' | 'teen'
export type TourStatus = 'active' | 'paused' | 'skipped' | 'finished'
export interface TourProg {
  tour: TourRole
  step: number
  beat: number
  status: TourStatus
  /** Run every step, even ones already done (Help → "Take the tour again", Show me). */
  all?: boolean
  /** Steps finished or seen (for the checklist's last item). */
  seen: string[]
  /** Set when a step was started by a link in the bubble (no automatic page change next). */
  stay?: boolean
}

const key = (uid: string) => `tour:${uid}`
const subs = new Set<() => void>()
let cache: Record<string, TourProg | null> = {}

export function readTour(uid: string | null | undefined): TourProg | null {
  if (!uid) return null
  if (uid in cache) return cache[uid]
  let p: TourProg | null = null
  try { const raw = localStorage.getItem(key(uid)); p = raw ? (JSON.parse(raw) as TourProg) : null } catch { p = null }
  cache[uid] = p
  return p
}

export function writeTour(uid: string, p: TourProg | null, opts: { server?: boolean } = {}) {
  cache[uid] = p
  try { if (p) localStorage.setItem(key(uid), JSON.stringify(p)); else localStorage.removeItem(key(uid)) } catch { /* private mode */ }
  subs.forEach((f) => f())
  if (p && opts.server !== false) {
    // Best effort: the tour still works on this phone if the server can't be reached.
    void supabase.rpc('save_tour', { p_step: Math.min(p.step, 20), p_status: p.status, p_skipped_step: null }).then(() => {}, () => {})
  }
}

export function useTour(uid: string | null | undefined): TourProg | null {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => readTour(uid), () => null)
}

/** Load the server copy once per sign-in, when this phone has none. */
export async function loadServerTour(uid: string): Promise<TourProg | null> {
  if (readTour(uid)) return readTour(uid)
  try {
    const { data, error } = await supabase.from('tour_progress').select('tour, step, status').eq('user_id', uid).maybeSingle()
    if (error || !data) return null
    const p: TourProg = { tour: data.tour as TourRole, step: data.step as number, beat: 0, status: data.status as TourStatus, seen: [] }
    writeTour(uid, p, { server: false })
    return p
  } catch { return null }
}

export function startTour(uid: string, role: TourRole, step = 0, opts: { all?: boolean } = {}) {
  const prev = readTour(uid)
  writeTour(uid, { tour: role, step, beat: 0, status: 'active', all: opts.all, seen: prev?.seen ?? [] })
  track(prev ? 'tour_resumed' : 'tour_started', role)
}

/** Preview only: forget every first-run thing for this person on this phone (and the server step). */
export function resetFirstRun(uid: string | null | undefined) {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i) ?? ''
      if (/^(tour:|tip:|intro-seen:|checklist-done:|tourcl:)/.test(k)) localStorage.removeItem(k)
    }
  } catch { /* private mode */ }
  cache = {}
  subs.forEach((f) => f())
  if (uid) void supabase.rpc('save_tour', { p_step: 0, p_status: 'active', p_skipped_step: null }).then(() => {}, () => {})
}

/* ------------------------------------------------------------------ events from the real screens */

/** Real screens say what just happened (a teen was added, a task saved …); the tour listens. */
export function tourEvent(name: string, detail: Record<string, unknown> = {}) {
  try { window.dispatchEvent(new CustomEvent('tour', { detail: { name, ...detail } })) } catch { /* old browser */ }
}
