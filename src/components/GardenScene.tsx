import { useEffect, useMemo, useState } from 'react'
import { describeGarden, gardenSVG, sydneyEvening, wxIconSVG, type GardenState, type Weather } from '../lib/garden'

/**
 * The v6 garden picture. `now` gardens remember each plant's growth step on this phone, so a
 * plant that just grew plays v6's small "grew" animation once (none with reduced motion).
 */
export function GardenScene({ state, weather, progress, who, when, teenId, now, small, live, onPlant }: {
  state: GardenState; weather: Weather; progress: number | null; who: string; when: string; teenId: string; now: boolean; small?: boolean
  /** The teen's own garden today: bigger, plants sway, tap a plant to open its fund. */
  live?: boolean
  onPlant?: (category: string) => void
}) {
  const grew = useMemo(() => {
    const out = new Set<string>()
    if (!now) return out
    const key = `garden-stages:${teenId}`
    let before: Record<string, number> = {}
    try { before = JSON.parse(localStorage.getItem(key) ?? '{}') } catch { /* private mode */ }
    const after: Record<string, number> = {}
    for (const p of state.plants) {
      after[p.category] = p.stage
      if (before[p.category] !== undefined && before[p.category] < p.stage) out.add(p.category)
      if (before[p.category] === undefined && Object.keys(before).length) out.add(p.category)
    }
    try { localStorage.setItem(key, JSON.stringify(after)) } catch { /* private mode */ }
    return out
  }, [now, teenId, state])
  // Day or evening sky by Sydney time, for today's garden (checked again every 10 minutes).
  const [evening, setEvening] = useState(() => now && sydneyEvening())
  useEffect(() => {
    if (!now) return
    const t = window.setInterval(() => setEvening(sydneyEvening()), 600_000)
    return () => window.clearInterval(t)
  }, [now])
  const svg = useMemo(() => gardenSVG(state, weather, progress, grew, `${teenId.slice(0, 8)}-${state.at}`, { evening: now && evening, live }),
    [state, weather, progress, grew, teenId, now, evening, live])
  const tap = (e: React.MouseEvent) => {
    const g = (e.target as Element).closest?.('[data-cat]')
    const cat = g?.getAttribute('data-cat')
    if (cat && onPlant) onPlant(cat)
  }
  return (
    <div className={`garden${small ? ' small' : ''}${live ? ' live' : ''}${now && evening ? ' evening' : ''}`}>
      <svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMax slice" role="img" onClick={live ? tap : undefined}
        aria-label={`${describeGarden(state, weather, who, when)}${now && evening ? ' Evening sky.' : ''}`} dangerouslySetInnerHTML={{ __html: svg }} />
    </div>
  )
}

export function WxIcon({ w }: { w: Weather }) {
  return <svg viewBox="0 0 32 32" aria-hidden="true" className="wxsvg" dangerouslySetInnerHTML={{ __html: wxIconSVG(w) }} />
}
