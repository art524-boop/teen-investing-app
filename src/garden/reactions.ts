// Stage 13 Part B: the garden's animals react to real progress. Each event comes from the live data
// the teen's phone already has (family and investing providers): a task or shout-out approved, a
// lesson passed, a level approved, money planted (an order filled: milestone, steady plan or
// Invest now). Each plays once per teen on this phone: what has been played is remembered in
// localStorage (try/catch; a blocked store falls back to memory for this visit). The first time a
// phone opens the garden, everything already there is marked as seen quietly. Selling and
// cancelling are never celebrated: only filled orders make a reaction.
import { isScenario, lessonTitle } from '../courses/index'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useFamily, type TeenLite } from '../lib/familyData'
import { useInvest } from '../lib/investData'
import type { Cat } from './art'

export type GardenEventKind = 'task' | 'module' | 'level' | 'plant'
export interface GardenEvent {
  id: string
  k: GardenEventKind
  at: number
  /** task or lesson title */
  title?: string
  /** level reached (level), or the milestone level an order planted (plant) */
  level?: number
  /** credits the level took (level) */
  credits?: number
  /** plant: amount, fund names, main kind of fund, who planted it */
  amount?: number
  funds?: string[]
  cat?: Cat
  who?: string
}

const RECENT_MS = 3 * 24 * 3600 * 1000
const MAX_KEEP = 400
export const seenKey = (teenId: string) => `garden-reacted:${teenId}`
const memory = new Map<string, Set<string>>()
function readSeen(key: string): Set<string> | null {
  try {
    const v = localStorage.getItem(key)
    if (v) return new Set(JSON.parse(v) as string[])
    return memory.get(key) ?? null
  } catch { return memory.get(key) ?? null }
}
function writeSeen(key: string, seen: Set<string>) {
  const list = [...seen].slice(-MAX_KEEP)
  memory.set(key, new Set(list))
  try { localStorage.setItem(key, JSON.stringify(list)) } catch { /* private mode: memory only */ }
}

/** "World Shares", "World Shares and US 500", "World Shares, US 500 and 1 more fund". */
export function fundList(funds: string[]) {
  if (funds.length <= 2) return funds.join(' and ')
  const more = funds.length - 2
  return `${funds.slice(0, 2).join(', ')} and ${more} more fund${more === 1 ? '' : 's'}`
}

/** Reactions the garden hasn't played yet for this teen, oldest first, and a way to mark them played. */
export function useGardenEvents(teen: TeenLite | undefined, on: boolean) {
  const fam = useFamily()
  const inv = useInvest()
  const teenId = teen?.id ?? ''
  const key = teenId ? seenKey(teenId) : ''
  const all = useMemo<GardenEvent[] | null>(() => {
    if (!on || !teenId || fam.loading || inv.loading) return null
    const now = Date.now(), out: GardenEvent[] = []
    const add = (e: Omit<GardenEvent, 'at'>, when: string | null | undefined) => {
      const at = when ? new Date(when).getTime() : NaN
      if (at > now - RECENT_MS) out.push({ ...e, at })
    }
    for (const s of fam.submissions) {
      if (s.teen_id !== teenId || s.decision !== 'approved') continue
      add({ id: `task:${s.id}`, k: 'task', title: fam.tasks.find((t) => t.id === s.task_id)?.title ?? 'Task' }, s.decided_at)
    }
    for (const s of fam.shoutouts) {
      if (s.teen_id !== teenId || s.status !== 'approved' || !s.credits_given) continue
      add({ id: `shout:${s.id}`, k: 'task', title: 'Shout-out' }, s.decided_at)
    }
    for (const p of fam.progress) {
      if (p.teen_id !== teenId || !p.passed_at || isScenario(p.module_id)) continue
      add({ id: `mod:${p.module_id}`, k: 'module', title: lessonTitle(p.module_id) }, p.passed_at)
    }
    for (const m of inv.milestones) {
      if (m.teen_id !== teenId || !m.approved_at) continue
      add({ id: `lvl:${m.id}`, k: 'level', level: m.level, credits: m.credits_total }, m.approved_at)
    }
    const byCode = Object.fromEntries(inv.etfs.map((e) => [e.code, e]))
    for (const o of inv.orders) {
      if (o.teen_id !== teenId || o.status !== 'filled' || !o.filled_at) continue
      const lines = [...(o.lines ?? [])].sort((a, b) => Number(b.amount) - Number(a.amount))
      const funds = [...new Set(lines.map((l) => byCode[l.etf_code]?.short_name ?? l.etf_code))]
      add({ id: `ord:${o.id}`, k: 'plant', amount: Number(o.amount), funds, cat: (byCode[lines[0]?.etf_code ?? '']?.category ?? 'gl') as Cat, who: fam.parentName, level: o.kind === 'milestone' ? o.milestone_level ?? undefined : undefined }, o.filled_at)
    }
    return out.sort((a, b) => a.at - b.at)
  }, [on, teenId, fam.loading, inv.loading, fam.submissions, fam.shoutouts, fam.tasks, fam.progress, fam.parentName, inv.milestones, inv.orders, inv.etfs])

  const [ver, setVer] = useState(0)
  // The first time this phone opens the garden for this teen: what's already there is seen.
  useEffect(() => {
    if (!all || !key || readSeen(key)) return
    writeSeen(key, new Set(all.map((e) => e.id)))
    setVer((v) => v + 1)
  }, [all, key])
  const events = useMemo(() => {
    if (!all || !key) return []
    const seen = readSeen(key)
    return seen ? all.filter((e) => !seen.has(e.id)) : []
  }, [all, key, ver]) // eslint-disable-line react-hooks/exhaustive-deps
  const markSeen = useCallback((ids: string[]) => {
    if (!key || !ids.length) return
    const seen = readSeen(key) ?? new Set<string>()
    ids.forEach((id) => seen.add(id))
    writeSeen(key, seen)
  }, [key])
  return { events, markSeen }
}
