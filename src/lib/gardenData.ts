import { useMemo } from 'react'
import { rpc, useCached } from './cache'
import { useFamily } from './familyData'
import { useInvest } from './investData'
import { sydDay } from './stats'
import type { GardenState, MonthWeather } from './garden'

interface Snapshot { state: GardenState; weather: MonthWeather }

/** First day of the month (yyyy-mm-01) for a yyyy-mm-dd date. */
export const monthStart = (d: string) => `${d.slice(0, 7)}-01`
/** Last day of a month, as yyyy-mm-dd. */
export function monthEnd(d: string) {
  const [y, m] = d.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
}

/**
 * garden_state + month_weather for a teen, now (at = null) or at the end of a past month.
 * Stage 9 efficiency: cached like other screen data (shared by every screen that shows the garden).
 * The key holds what the garden is built from — passed modules, the unlocked level, approved
 * milestones, filled orders and today's date — so it refetches only when one of those changes
 * (all of them arrive live through the family and investing providers) or the slider month changes.
 */
export function useGarden(teenId: string, at: string | null, refreshKey = '') {
  const fam = useFamily()
  const inv = useInvest()
  const live = useMemo(() => {
    const passed = fam.progress.filter((p) => p.teen_id === teenId && p.passed_at).length
    const lvl = fam.teens.find((t) => t.id === teenId)?.unlocked_level ?? 0
    const ms = inv.milestones.filter((m) => m.teen_id === teenId && m.approved_at).length
    const filled = inv.orders.filter((o) => o.teen_id === teenId && o.status === 'filled').length
    return `${passed}.${lvl}.${ms}.${filled}`
  }, [fam.progress, fam.teens, inv.milestones, inv.orders, teenId])
  const ready = !!teenId && !fam.loading && !inv.loading
  const key = ready ? `garden:${teenId}:${at ?? 'now'}:${sydDay()}:${live}:${refreshKey}` : null
  const { data, error } = useCached<Snapshot>(key, async () => {
    const [state, weather] = await Promise.all([
      rpc<GardenState>('garden_state', { p_teen: teenId, p_at: at }),
      rpc<MonthWeather>('month_weather', { p_teen: teenId, p_month: at ? monthStart(at) : null }),
    ])
    return { state, weather }
  })
  return { snap: data ?? null, error, loading: !data && !error }
}
