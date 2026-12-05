import { useMemo } from 'react'
import { describeGarden, gardenSVG, wxIconSVG, type GardenState, type Weather } from '../lib/garden'

/**
 * The v6 garden picture. `now` gardens remember each plant's growth step on this phone, so a
 * plant that just grew plays v6's small "grew" animation once (none with reduced motion).
 */
export function GardenScene({ state, weather, progress, who, when, teenId, now, small }: {
  state: GardenState; weather: Weather; progress: number | null; who: string; when: string; teenId: string; now: boolean; small?: boolean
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
  const svg = useMemo(() => gardenSVG(state, weather, progress, grew, `${teenId.slice(0, 8)}-${state.at}`), [state, weather, progress, grew, teenId])
  return (
    <div className={`garden${small ? ' small' : ''}`}>
      <svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMax slice" role="img"
        aria-label={describeGarden(state, weather, who, when)} dangerouslySetInnerHTML={{ __html: svg }} />
    </div>
  )
}

export function WxIcon({ w }: { w: Weather }) {
  return <svg viewBox="0 0 32 32" aria-hidden="true" className="wxsvg" dangerouslySetInnerHTML={{ __html: wxIconSVG(w) }} />
}
