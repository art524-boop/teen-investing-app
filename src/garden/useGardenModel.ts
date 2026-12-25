// Stage 11: the living garden built from real data. Everything comes from the family and
// investing providers (kept live), garden_state + month_weather (useGarden) and garden_home
// (layout, notes, scene, steady-plan waterings). Plant size comes only from deposits and time
// held, never from price.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { rpc, useCached } from '../lib/cache'
import { currentTopic, useFamily, type TeenLite } from '../lib/familyData'
import { useInvest } from '../lib/investData'
import { useGarden } from '../lib/gardenData'
import { useTeenInvestments } from '../lib/teenInvest'
import { liveChannel } from '../lib/supabase'
import { teenLevel } from '../lib/stats'
import { splitBySource } from '../lib/sources'
import { bought, buying } from '../lib/invest'
import type { Cat, Fence, GWeather } from './art'
import { REACTIONS, type GardenModel, type GNote, type GPlant, type GWaiting } from './model'
export { REACTIONS }

export interface GardenHome {
  layout: { name: string | null; fence: Fence; layout: Record<string, string>; sounds: boolean } | null
  notes: { id: string; body: string; reaction: string | null; created_at: string; from: string; author: string | null }[]
  scene: GWeather
  scene_line: string
  unlocks: string[]
  waterings: number
  last_watered: string | null
}

const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const EMOJI = Object.fromEntries(REACTIONS.map(([k, e]) => [k, e]))

/** garden_home for a teen, refreshed live when a note or the layout changes. */
export function useGardenHome(teenId: string) {
  const fam = useFamily()
  const [tick, setTick] = useState(0)
  const bump = useCallback(() => setTick((t) => t + 1), [])
  useEffect(() => {
    if (!teenId) return
    return liveChannel(`garden:${teenId}`, (ch) => {
      for (const table of ['garden_notes', 'garden_layout']) ch.on('postgres_changes', { event: '*', schema: 'public', table, filter: `teen_id=eq.${teenId}` }, bump)
      // Read garden_home again once the live connection is ready, so a note or layout change made
      // while it was connecting isn't missed.
      ch.subscribe((status) => { if (status === 'SUBSCRIBED') bump() })
    })
  }, [teenId, bump])
  const deposits = useInvest().orders.filter((o) => o.teen_id === teenId && o.kind === 'steady').length
  const key = teenId && !fam.loading ? `gh:${teenId}:${tick}:${deposits}:${fam.progress.length}` : null
  const { data, error } = useCached<GardenHome>(key, () => rpc<GardenHome>('garden_home', { p_teen: teenId }))
  return { home: data ?? null, error, reload: bump }
}

const SYD_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' })
const WHEN = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', day: 'numeric', month: 'short' })
const fmtWhen = (iso: string) => WHEN.format(new Date(iso))

/** The GardenModel for a teen (null while loading). */
export function useGardenModel(teen: TeenLite | undefined) {
  const id = teen?.id ?? ''
  const fam = useFamily()
  const inv = useInvest()
  const g = useGarden(id, null)
  const { home, error: homeErr, reload } = useGardenHome(id)
  const ti = useTeenInvestments(id)
  const nextOpen = inv.market.nextOpen
  const st = teenLevel(id, fam.balances[id] ?? 0, inv.plans, inv.milestones)
  // Primitive level numbers so the model only changes when something real changes.
  const lvDone = st.done.length, lvZ = st.z, lvPending = !!st.pending, lvCredits = st.pending ? st.z : Math.min(st.credits, st.z)

  const model = useMemo<GardenModel | null>(() => {
    if (!teen || !g.snap || !home) return null
    const S = g.snap.state, Wx = g.snap.weather
    const cat = Object.fromEntries(inv.etfs.map((e) => [e.code, e.category]))
    const catTitle = Object.fromEntries(inv.cats.map((c) => [c.code, c.title]))
    const funds = ti.data?.funds ?? []
    // How each plant was fed: every filled order with money in that plant's kind of fund.
    const filled = inv.orders.filter((o) => o.teen_id === id && bought(o))
      .sort((a, b) => String(b.filled_at).localeCompare(String(a.filled_at)))
    const fedFor = (category: string) => filled.flatMap((o) => {
      const amount = o.lines.filter((l) => cat[l.etf_code] === category).reduce((a, l) => a + Number(l.amount), 0)
      if (!amount) return []
      // Stage 13: the same words as the Money tab's split by source.
      const label = o.kind === 'milestone' ? `Invested at ${o.milestone_level ? `Level ${o.milestone_level}` : 'a milestone'}` : o.kind === 'steady' ? 'Steady plan' : o.kind === 'reinvest' ? 'Paid by your funds and reinvested' : `Extra from ${fam.parentName || 'your parent'}`
      return [{ label, amount: Math.round(amount * 100) / 100, date: SYD_DATE.format(new Date(o.filled_at!)) }]
    })
    const plants: GPlant[] = S.plants.map((p) => {
      const fs = funds.filter((f) => f.category === p.category)
      const fed = fedFor(p.category)
      const value = fs.length ? fs.reduce((a, f) => a + f.value, 0) : undefined
      const px = (code: string) => funds.find((f) => f.code === code)?.price ?? inv.quotes[code]?.price ?? 0
      const learn = fs.find((f) => f.learn_module)?.learn_module
      const mod = learn ? fam.modules.find((m) => m.id === learn) : null
      return {
        category: p.category as Cat, title: p.title, steps: p.stage, since: p.since, deposits: p.deposits, etfs: p.etfs, held: (p as { held?: boolean }).held,
        fund: fs.length === 1 ? `${fs[0].code} ${fs[0].short_name}` : undefined,
        value,
        putIn: fs.length ? fs.reduce((a, f) => a + f.put_in, 0) : undefined,
        lesson: mod ? { id: mod.id, title: mod.title } : undefined,
        fed: fed.length ? fed : undefined,
        sold: inv.orders.filter((o) => o.teen_id === id && o.kind === 'sell' && o.status === 'filled').flatMap((o) => o.lines).filter((l) => cat[l.etf_code] === p.category).reduce((a, l) => a + Number(l.amount), 0) || undefined,
        fedBy: fed.length ? splitBySource(inv.sources, id, px, fam.parentName, { only: (code) => cat[code] === p.category, total: value }) : undefined,
      }
    })
    const waiting: GWaiting[] = inv.orders.filter((o) => o.teen_id === id && buying(o)).map((o) => {
      const code = o.lines[0]?.etf_code ?? ''
      const c = (cat[code] ?? 'gl') as Cat
      return { id: o.id, category: c, title: o.lines.length > 1 ? `${o.lines.length} funds` : catTitle[c] ?? code, amount: Number(o.amount), opensAt: nextOpen }
    })
    const steadyPlan = inv.plans.find((p) => p.teen_id === id && p.kind === 'steady' && p.active)
    const steady = steadyPlan ? [...new Set(Object.keys(steadyPlan.etf_split ?? {}).map((c) => cat[c] as Cat).filter(Boolean))] : []
    const notes: GNote[] = [...home.notes].reverse().map((n) => ({ id: n.id, text: n.body, from: n.from, at: fmtWhen(n.created_at), reaction: n.reaction ? EMOJI[n.reaction] : undefined }))
    const topic = currentTopic(teen, fam.topics, fam.modules, fam.progress)
    const passed = fam.progress.filter((p) => p.teen_id === id && p.passed_at).length
    const month = Wx.month ? MON[Number(Wx.month.slice(5, 7)) - 1] : ''
    const scene = (Wx as unknown as { scene?: GWeather }).scene ?? home.scene ?? Wx.weather
    return {
      goal: teen.goal || undefined,
      teen: teen.nickname,
      parent: fam.parentName,
      name: home.layout?.name || `${teen.nickname}'s garden`,
      plants,
      features: S.features,
      badges: S.badges as GardenModel['badges'],
      level: lvDone,
      credits: lvCredits,
      z: lvZ,
      pending: lvPending,
      waiting,
      cancelled: inv.orders.filter((o) => o.teen_id === id && o.status === 'cancelled').map((o) => o.id),
      weather: scene,
      weatherLine: (Wx as unknown as { scene_line?: string }).scene_line ?? home.scene_line ?? Wx.line,
      monthLabel: month,
      layout: home.layout?.layout ?? {},
      fence: home.layout?.fence ?? 'rustic',
      notes,
      steady,
      steadyTick: home.waterings,
      steadyAmount: Number(steadyPlan?.amount ?? 0),
      topic: fam.topics.find((t) => t.id === topic?.id)?.sort_order ?? 1,
      lessonTick: passed,
    } as GardenModel
  }, [teen, g.snap, home, inv.etfs, inv.cats, inv.orders, inv.plans, inv.quotes, ti.data, fam.modules, fam.topics, fam.progress, fam.parentName, lvDone, lvZ, lvPending, lvCredits, id, nextOpen])

  // A level approved or an order filled shows up in the money data a moment before the garden's
  // plants are fetched again. Hold that change until the new plants arrive, so the planting
  // animation sees the plants that grew (and spotlights them) instead of nothing.
  const held = useRef<{ m: GardenModel; snap: unknown } | null>(null)
  let out = model
  const h = held.current
  const ahead = !!model && !!h && h.m.teen === model.teen && g.snap === h.snap && (
    model.level > h.m.level || h.m.waiting.some((w) => !model.waiting.some((x) => x.id === w.id) && !model.cancelled?.includes(w.id)))
  if (ahead) out = h!.m
  else if (model) held.current = { m: model, snap: g.snap }

  return { model: out, error: g.error || homeErr, sounds: !!home?.layout?.sounds, home, reload }
}
