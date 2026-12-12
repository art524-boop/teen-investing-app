import { useEffect, useRef, useState } from 'react'
import { liveChannel, supabase } from './supabase'
import { errorText } from './api'
import type { GardenState, MonthWeather } from './garden'

interface Snapshot { state: GardenState; weather: MonthWeather }
const cache = new Map<string, Snapshot>()

/** First day of the month (yyyy-mm-01) for a yyyy-mm-dd date. */
export const monthStart = (d: string) => `${d.slice(0, 7)}-01`
/** Last day of a month, as yyyy-mm-dd. */
export function monthEnd(d: string) {
  const [y, m] = d.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
}

/**
 * garden_state + month_weather for a teen, now (at = null) or at the end of a past month.
 * Live: refetches when one of the teen's orders fills (garden_ticks) or when `refreshKey` changes
 * (a module passed, a topic unlocked, a milestone approved).
 */
export function useGarden(teenId: string, at: string | null, refreshKey = '') {
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [error, setError] = useState('')
  const [tick, setTick] = useState(0)
  const live = useRef(true)

  // A fill changes what's planted: listen for this teen's garden tick.
  useEffect(() => {
    if (!teenId) return
    const stop = liveChannel(`garden:${teenId}:${Math.random().toString(36).slice(2, 7)}`, (ch) => {
      ch.on('postgres_changes', { event: '*', schema: 'public', table: 'garden_ticks', filter: `teen_id=eq.${teenId}` }, () => setTick((t) => t + 1))
        .subscribe()
    })
    // Back after 30 s or more: the garden may have grown meanwhile.
    let hiddenAt = 0
    const onVisible = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now()
      else if (hiddenAt && Date.now() - hiddenAt > 30000) setTick((t) => t + 1)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => { stop(); document.removeEventListener('visibilitychange', onVisible) }
  }, [teenId])

  // Anything new: forget cached months for this teen (badges and features can change past months too).
  const gen = `${refreshKey}|${tick}`
  const lastGen = useRef(gen)
  if (lastGen.current !== gen) {
    lastGen.current = gen
    for (const k of [...cache.keys()]) if (k.startsWith(`${teenId}:`)) cache.delete(k)
  }

  useEffect(() => {
    live.current = true
    if (!teenId) return
    const key = `${teenId}:${at ?? 'now'}`
    const hit = cache.get(key)
    if (hit) { setSnap(hit); return }
    void (async () => {
      const [g, w] = await Promise.all([
        supabase.rpc('garden_state', { p_teen: teenId, p_at: at }),
        supabase.rpc('month_weather', { p_teen: teenId, p_month: at ? monthStart(at) : null }),
      ])
      if (!live.current) return
      const err = g.error ?? w.error
      if (err) { setError(errorText(err)); return }
      const s = { state: g.data as GardenState, weather: w.data as MonthWeather }
      cache.set(key, s)
      setError('')
      setSnap(s)
    })()
    return () => { live.current = false }
  }, [teenId, at, gen])

  return { snap, error, loading: !snap && !error }
}
