import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../lib/auth'
import { useFamily } from '../lib/familyData'
import { useInvest } from '../lib/investData'
import { milestoneMoneyWord, money } from '../lib/invest'
import { FLORA } from '../lib/garden'
import { useGarden } from '../lib/gardenData'
import { BADGES, plural, teenLevel } from '../lib/stats'
import { RewardOverlay, useUi, type Reward } from './rd'

/**
 * Stage 10 rewards. Each event is celebrated once per phone (remembered in localStorage) and only
 * if it happened in the last 3 days; the first time a phone opens the app, what's already there is
 * marked as seen quietly. Teens get the reward overlay (built from real data: the actual task, fund,
 * plant, perk and next topic). Three or more small rewards at once are combined into one; milestones
 * and new plants always show on their own. Parents get a short toast. The overlay fades instead of
 * moving with reduced motion, vibrates where supported and is read out by screen readers (UiProvider).
 */
interface Event { id: string; at: number; reward: Reward; alone?: boolean; parent: string }

const RECENT_MS = 3 * 24 * 3600 * 1000
const seenKey = (user: string) => `celebrated:${user}`
function readSeen(key: string): Set<string> | null {
  try { const v = localStorage.getItem(key); return v ? new Set(JSON.parse(v) as string[]) : null } catch { return new Set() }
}
function writeSeen(key: string, seen: Set<string>) {
  try { localStorage.setItem(key, JSON.stringify([...seen].slice(-400))) } catch { /* private mode */ }
}
/** A screen that celebrates something itself (the quiz result) marks it so it isn't repeated. */
export function markCelebrated(user: string, id: string) {
  const seen = readSeen(seenKey(user)) ?? new Set<string>()
  seen.add(id)
  writeSeen(seenKey(user), seen)
}

export function Celebrations() {
  const { session, role } = useAuth()
  const fam = useFamily()
  const inv = useInvest()
  const ui = useUi()
  const teen = role === 'teen'
  const me = teen ? fam.teens[0] : undefined
  const garden = useGarden(me?.id ?? '', null)
  const badges = garden.snap?.state.badges
  const name = (id: string) => fam.teens.find((t) => t.id === id)?.nickname ?? 'Your teen'

  // The parent phone gets a toast only for things it didn't just do itself (a lesson passed, a
  // level reached, an order filled); its own approvals are already confirmed where they were made.
  const events = useMemo<Event[]>(() => {
    if (fam.loading || inv.loading) return []
    const now = Date.now()
    const out: Event[] = []
    const add = (id: string, when: string | null | undefined, reward: Reward, parent: string, alone?: boolean) => {
      const at = when ? new Date(when).getTime() : NaN
      if (at > now - RECENT_MS) out.push({ id, at, reward, parent, alone })
    }
    const ring = (teenId: string, gained: number) => {
      const st = teenLevel(teenId, fam.balances[teenId] ?? 0, inv.plans, inv.milestones)
      const to = Math.min(st.credits, st.z)
      return { from: Math.max(0, to - gained), to, max: st.z, level: st.done.length + 1 }
    }
    const byCode = Object.fromEntries(inv.etfs.map((e) => [e.code, e]))

    for (const s of fam.submissions) {
      if (s.decision !== 'approved') continue
      const task = fam.tasks.find((t) => t.id === s.task_id)?.title ?? 'Task'
      const c = s.credits_given ?? 0
      add(`sub:${s.id}`, s.decided_at, { kind: 'credits', title: c ? `+${c} credits` : 'Task approved', sub: `${task} · approved by ${fam.parentName}`, credits: c, ...ring(s.teen_id, c) },
        '')
    }
    for (const s of fam.shoutouts) {
      if (s.status !== 'approved' || !s.credits_given) continue
      add(`sh:${s.id}`, s.decided_at, { kind: 'credits', title: `+${s.credits_given} credits`, sub: `For your shout-out · from ${fam.parentName}`, credits: s.credits_given, ...ring(s.teen_id, s.credits_given) },
        '')
    }
    for (const p of fam.progress) {
      if (!p.passed_at) continue
      const m = fam.modules.find((x) => x.id === p.module_id)
      const c = p.credit_status === 'given' ? (m?.credits ?? 3) : 0
      add(`mod:${p.teen_id}:${p.module_id}`, p.passed_at, { kind: 'module', title: 'Lesson passed!', sub: `${m?.title ?? 'Lesson'} · ${p.best_score}/10${c ? ` · +${c} credits` : ''}`, credits: c, ...(c ? ring(p.teen_id, c) : {}) },
        `${name(p.teen_id)} passed ${m?.title ?? 'a lesson'}`)
      // Module credits approved later by the parent: their own small reward.
      if (p.credit_status === 'given' && p.credit_decided_at && p.credit_decided_at !== p.passed_at) {
        add(`modc:${p.teen_id}:${p.module_id}`, p.credit_decided_at, { kind: 'credits', title: `+${c} credits`, sub: `${m?.title ?? 'Lesson'} · approved by ${fam.parentName}`, credits: c, ...ring(p.teen_id, c) },
          '')
      }
    }
    for (const ms of inv.milestones) {
      add(`mile:${ms.id}`, ms.reached_at, { kind: 'milestone', title: `Level ${ms.level} reached!`, sub: `${fam.parentName} will approve it, then ${money(Number(ms.amount))} is invested for you.` },
        `${name(ms.teen_id)} reached Level ${ms.level}`, true)
      if (ms.approved_at) {
        const topic = fam.topics.find((t) => t.unlock_level === ms.level)
        const lines = [`${money(Number(ms.amount))} ${milestoneMoneyWord(ms, inv.orders)}`]
        if (ms.perk) lines.push(`Perk: ${ms.perk}`)
        if (topic) lines.push(`New topic: ${topic.title}`)
        add(`mileok:${ms.id}`, ms.approved_at, { kind: 'milestone', title: `Level ${ms.level} approved!`, sub: `${fam.parentName} approved your milestone.`, lines },
          '', true)
      }
    }
    // Filled orders; the first order with a new kind of fund also brings a new plant.
    const filled = inv.orders.filter((o) => o.status === 'filled' && o.filled_at).sort((a, b) => (a.filled_at ?? '').localeCompare(b.filled_at ?? ''))
    const had = new Map<string, Set<string>>()
    for (const o of filled) {
      const cats = had.get(o.teen_id) ?? new Set<string>()
      const lineCats = (o.lines ?? []).map((l) => byCode[l.etf_code]?.category).filter(Boolean) as string[]
      const fresh = [...new Set(lineCats)].filter((c) => !cats.has(c))
      const big = [...(o.lines ?? [])].sort((a, b) => Number(b.amount) - Number(a.amount))[0]
      const funds = (o.lines ?? []).map((l) => byCode[l.etf_code]?.short_name ?? l.etf_code)
      const fundText = funds.length > 2 ? `${funds.slice(0, 2).join(', ')} and ${plural(funds.length - 2, 'more fund')}` : funds.join(' and ')
      if (cats.size && fresh.length) {
        const c = fresh[0]
        // Stage 13 (Part A 5): the teen sees who planted what — "Alex planted $100 in World Shares".
        add(`plant:${o.id}`, o.filled_at, { kind: 'plant', cat: c, title: `New plant: ${FLORA[c]?.plant ?? 'a plant'}`, sub: `${fam.parentName} planted ${money(Number(o.amount))} in ${fundText}. It's growing in your garden.` },
          `${name(o.teen_id)}'s garden has a new ${FLORA[c]?.plant.toLowerCase() ?? 'plant'}`, true)
        markCelebratedLater.add(`ord:${o.id}`)
      } else {
        add(`ord:${o.id}`, o.filled_at, { kind: 'filled', cat: byCode[big?.etf_code ?? '']?.category, title: `${fam.parentName} planted ${money(Number(o.amount))}`, sub: `in ${fundText} · bought at the market price.` },
          `${name(o.teen_id)}'s order filled · ${money(Number(o.amount))}`)
      }
      lineCats.forEach((c) => cats.add(c))
      had.set(o.teen_id, cats)
    }
    // Badges (teen only: garden_state says when each was earned).
    if (badges) for (const b of BADGES) {
      const when = badges[b.key]
      if (when) add(`badge:${b.key}`, `${when.slice(0, 10)}T12:00:00+10:00`, { kind: 'badge', badge: b.emoji, title: `Badge: ${b.name}`, sub: `${b.how}: done!` }, '')
    }
    return out.sort((a, b) => a.at - b.at)
  }, [fam.loading, inv.loading, fam.submissions, fam.shoutouts, fam.tasks, fam.progress, fam.modules, fam.topics, fam.balances, fam.parentName, inv.milestones, inv.orders, inv.etfs, inv.plans, badges]) // eslint-disable-line react-hooks/exhaustive-deps

  const key = seenKey(session?.user.id ?? '')
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!session || fam.loading || inv.loading) return
    const seen = readSeen(key)
    if (!seen) {
      // First visit on this phone: remember everything quietly.
      writeSeen(key, new Set([...events.map((e) => e.id), ...markCelebratedLater]))
      return
    }
    markCelebratedLater.forEach((id) => seen.add(id))
    const fresh = events.filter((e) => !seen.has(e.id) && (teen || e.parent))
    if (!fresh.length) { writeSeen(key, seen); return }
    fresh.forEach((e) => seen.add(e.id))
    writeSeen(key, seen)
    if (!teen) {
      ui.say(fresh.length > 2 ? `${fresh[fresh.length - 1].parent} (+${fresh.length - 1} more in Activity)` : fresh.map((e) => e.parent).join(' · '))
      return
    }
    const alone = fresh.filter((e) => e.alone)
    const small = fresh.filter((e) => !e.alone)
    if (small.length >= 3) {
      const credits = small.reduce((a, e) => a + (e.reward.credits ?? 0), 0)
      ui.celebrate({ kind: 'many', title: credits ? `+${credits} credits and more` : 'Lots happened!', sub: plural(small.length, 'new thing'), lines: small.map((e) => `${e.reward.title} · ${e.reward.sub ?? ''}`.replace(/ · $/, '')) })
    } else small.forEach((e) => ui.celebrate(e.reward))
    alone.forEach((e) => ui.celebrate(e.reward))
    setTick((t) => t + 1)
  }, [events, key, session, fam.loading, inv.loading, teen]) // eslint-disable-line react-hooks/exhaustive-deps

  const st = me ? teenLevel(me.id, fam.balances[me.id] ?? 0, inv.plans, inv.milestones) : null
  return teen ? <RewardOverlay avatar={me?.avatar} live={st ? { credits: st.credits, z: st.z, level: st.done.length + 1 } : undefined} /> : null
}

/** Orders shown as a "new plant" don't also get an "order filled" reward. */
const markCelebratedLater = new Set<string>()
