// Stage 11: where everything in the garden goes, with every tap area kept clear of every other.
// Each tappable thing has a tap pad (at least 46 px, at its base). Fixed things (gate, beds, the
// tray, the note, decorations on their chosen spots, plants in beds) are placed first; things that
// can move (plants beyond the open beds, resting creatures, bees, butterflies) take the first
// candidate spot whose pad overlaps no other pad. A creature with no free spot doesn't come out,
// so nothing can ever sit on top of something you can tap.
import * as A from './art'
import * as M from './model'
import { visitorsAt } from './visitors'

export interface Rect { l: number; r: number; t: number; b: number }
/** The tap pad of an item drawn w × h with its base at (x, y). Must match LiveGarden's item(). */
export function padOf(x: number, y: number, w: number, h: number, s: number): Rect {
  const min = 46 / s, pad = Math.min(Math.max(60, min), Math.max(w, h))
  const pw = Math.max(pad, min), ph = Math.max(Math.min(h, pad), min)
  return { l: x - pw / 2, r: x + pw / 2, t: y + 6 - ph, b: y + 6 }
}
const hits = (a: Rect, b: Rect) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b

export interface ScenePlant { p: M.GPlant; x: number; y: number; w: number; h: number; vs: number }
export interface SceneThing { id: string; name: string; x: number; y: number; w: number; h: number }
export interface Scene {
  plants: ScenePlant[]
  decor: { d: M.DecorDef; spot: (typeof M.SPOTS)[number] }[]
  creatures: SceneThing[]
  /** Stage 13: the native animals that arrived with each level (id = the visitor's id). */
  visitors: SceneThing[]
  butterflies: { x: number; y: number }[]
  locks: { b: (typeof M.BEDS)[number] }[]
  /** The gate (posts and rails; its name board is a 13 px overlay label so it reads at every size). */
  gate: { svg: string; w: number; h: number; vb: string }
  stones: boolean
  lights: boolean
}

export const STONES_PAD: [number, number] = [204, 470]
/** World y of the bottom of the gate's name label (just above the gate posts). */
export const GATE_LABEL_Y = M.GATE[1] - 74
export const LIGHTS_PAD: [number, number] = [300, M.FENCE_Y - 16]
const FY = M.FENCE_Y - 28
const PERCH: Record<string, [number, number][]> = {
  rosella: [[404, FY], [330, FY], [212, FY], [560, FY]],
  kookaburra: [[140, FY], [228, FY], [520, FY]],
  possum: [[262, FY], [360, FY], [540, FY]],
  lizard: [[186, 540], [250, 566], [300, 592], [150, 594]],
  echidna: [[520, 524], [486, 592], [580, 548]],
}
/** Where level visitors like to sit: along the fence top, on the open lawn, or by the pond. */
const VISIT_AT: Record<'fence' | 'ground', [number, number][]> = {
  // Fence spots away from the main bed's tall plants first, so a visitor isn't hidden behind a tree.
  fence: [[180, FY], [540, FY], [250, FY], [470, FY], [575, FY], [130, FY], [430, FY], [300, FY], [380, FY]],
  ground: [[250, 566], [175, 594], [560, 598], [40, 598], [330, 598], [590, 540], [200, 528], [410, 598]],
}
const FENCE_SCAN: [number, number][] = Array.from({ length: 28 }, (_, i) => [40 + i * 19, FY] as [number, number])
const LAWN_SCAN: [number, number][] = [596, 572, 548, 524, 500, 476, 452, 428].flatMap((y) => Array.from({ length: 19 }, (_, i) => [30 + i * 30, y] as [number, number]))
const FLUTTER: [number, number][] = [[236, 284], [512, 284], [336, 280], [436, 280], [170, 286], [580, 284]]

export function buildScene(m: M.GardenModel, night: boolean, s: number): Scene {
  const used: Rect[] = []
  const take = (x: number, y: number, w: number, h: number) => { const r = padOf(x, y, w, h, s); used.push(r); return r }
  const free = (x: number, y: number, w: number, h: number) => !used.some((u) => hits(u, padOf(x, y, w, h, s)))

  const gate = A.gateArt(m.name, m.fence ?? 'rustic', 0, false)
  // The gate's name label is a button (rename); keep its area clear (≈ 7.8 px a letter at 13 px).
  const gw = (m.name.length * 7.8 + 28) / s, gh = 46 / s
  used.push({ l: M.GATE[0] - gw / 2, r: M.GATE[0] + gw / 2, t: GATE_LABEL_Y - gh, b: GATE_LABEL_Y })
  // Only the next bed has a sign, so nobody reads a far one as their own level.
  const locks = M.BEDS.filter((b) => m.level < b.level).slice(0, 1).map((b) => { take(b.x, b.y - 4, 46, 46); return { b } })
  const stones = M.EXTRAS.stones.has(m), lights = M.EXTRAS.lights.has(m)
  if (stones) take(STONES_PAD[0], STONES_PAD[1], 40, 24)
  if (lights) take(LIGHTS_PAD[0], LIGHTS_PAD[1], 40, 24)
  const decor = M.decorPlaces(m)
  for (const { d, spot } of decor) { const a = A.DECOR_SVG[d.id]; take(spot.x, spot.y, a.w, a.h) }
  if (m.waiting.length) {
    take(M.TRAY[0], M.TRAY[1], 70, 64)
    // The tray's tag (about 180 × 66 px on screen, 60% of it left of the tray) stays clear too.
    const tw = 184 / s, th = 70 / s
    used.push({ l: M.TRAY[0] - tw * 0.6, r: M.TRAY[0] + tw * 0.4, t: M.TRAY[1] - 68 - th, b: M.TRAY[1] - 68 })
  }
  if (m.notes.length) take(M.NOTE_AT[0], M.NOTE_AT[1], 44, 54)

  // Plants: bed slots first (fixed), then the first free spot along the fence (real money is never hidden).
  const slots: [number, number][] = []
  for (const b of M.openBeds(m)) for (const [x, y] of b.slots) slots.push([x, y])
  const plants: ScenePlant[] = []
  const wild = [...M.WILD]
  m.plants.forEach((p, i) => {
    const vs = M.visualStage(p), b = A.plantBox(p.category, vs)
    let at = slots[i]
    if (!at) {
      const k = wild.findIndex(([x, y]) => free(x, y, b.w, b.h))
      at = k >= 0 ? wild.splice(k, 1)[0] : wild.shift() ?? [60 + i * 30, 590]
    }
    take(at[0], at[1], b.w, b.h)
    plants.push({ p, x: at[0], y: at[1], w: b.w, h: b.h, vs })
  })

  // Resting creatures, then bees by the biggest plant, then butterflies in the sky band.
  const creatures: SceneThing[] = []
  for (const c of M.CREATURES) {
    if (!m.features.includes(c.course) || (c.night && !night)) continue
    if (c.id === 'bee') {
      const cand: [number, number][] = []
      for (const q of [...plants].sort((a, b) => b.p.steps - a.p.steps)) cand.push([q.x, q.y - Math.min(110, q.h * 0.55)], [q.x, q.y - q.h + 26], [q.x + q.w * 0.45, q.y - q.h * 0.7])
      cand.push([300, 300], [420, 300])
      const at = cand.find(([x, y]) => free(x, y, 60, 50))
      if (at) { take(at[0], at[1], 60, 50); creatures.push({ id: 'bee', name: c.name, x: at[0], y: at[1], w: 60, h: 50 }) }
      continue
    }
    const art = A.CREATURE_SVG[c.id]
    const at = (PERCH[c.id] ?? []).find(([x, y]) => free(x, y, art.w, art.h))
    if (at) { take(at[0], at[1], art.w, art.h); creatures.push({ id: c.id, name: c.name, x: at[0], y: at[1], w: art.w, h: art.h }) }
  }
  // Level visitors (one per level reached). A visitor with no free spot waits off screen; the
  // Garden visitors list in Me still shows it.
  const visitors: SceneThing[] = []
  const pond = decor.find((d) => d.d.id === 'pond')?.spot
  for (const v of visitorsAt(m.level)) {
    const art = A.VISITOR_SVG[v.id]
    const cand: [number, number][] = v.where === 'pond' ? [...(pond ? [[pond.x + 62, pond.y + 6], [pond.x - 62, pond.y + 6]] as [number, number][] : []), ...VISIT_AT.ground] : [...VISIT_AT[v.where]]
    // A busy garden (many decorations, a long tray tag) can fill the favourite spots: then any free
    // bit of fence (for climbers and fliers), then any free bit of lawn, so an earned visitor shows.
    if (v.where === 'fence') cand.push(...FENCE_SCAN)
    cand.push(...LAWN_SCAN)
    const at = cand.find(([x, y]) => x > 20 && x < M.W - 20 && free(x, y, art.w, art.h))
    if (at) { take(at[0], at[1], art.w, art.h); visitors.push({ id: v.id, name: v.name, x: at[0], y: at[1], w: art.w, h: art.h }) }
  }
  const butterflies: { x: number; y: number }[] = []
  const want = night ? 0 : M.butterflies(m)
  for (const [x, y] of FLUTTER) {
    if (butterflies.length >= want) break
    if (free(x, y, 26, 22)) { take(x, y, 26, 22); butterflies.push({ x, y }) }
  }
  return { plants, decor, creatures, visitors, butterflies, locks, gate, stones, lights }
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
const MONEY = new Intl.NumberFormat('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const money = (n: number) => `$${MONEY.format(n)}`

/** What the screen shows, in words (built from the same scene the garden draws, so it always matches). */
export function describeScene(m: M.GardenModel, sc: Scene, time: A.TimeOfDay, marketOpen: boolean, arrives: (t: number) => string): string {
  const plants = sc.plants.map(({ p, vs }) => `${A.SPECIES[p.category].name.toLowerCase()} (${p.title}), ${A.STAGE_NAMES[vs].toLowerCase()}`)
  const creatures = [...sc.creatures, ...sc.visitors].map((c) => c.name.toLowerCase())
  if (sc.butterflies.length) creatures.push(sc.butterflies.length === 1 ? '1 butterfly' : `${sc.butterflies.length} butterflies`)
  const decor = sc.decor.map((d) => d.d.name.toLowerCase())
  if (sc.stones) decor.push('stepping stones')
  if (sc.lights) decor.push('fairy lights')
  const beds = M.openBeds(m).length
  return [
    `${m.name}, ${M.TIME_WORDS[time]}, ${M.WEATHER_WORDS[m.weather].name.toLowerCase()} month${m.weather === 'rain' ? ' (rain is watering the garden)' : ''}.`,
    plants.length ? `${plural(plants.length, 'kind')} of plant: ${plants.join('; ')}.` : 'Nothing planted yet: an empty bed waiting for the first investment.',
    `${plural(beds, 'garden bed')} open${beds < 4 ? `; the next opens at Milestone ${M.BEDS[beds].level}` : ''}.`,
    creatures.length ? `Creatures: ${creatures.join(', ')}.` : '',
    decor.length ? `Decorations: ${decor.join(', ')}.` : '',
    m.pending ? `Seed jar full: Milestone ${m.level + 1} reached, waiting for ${m.parent} to approve.` : `Seed jar: ${m.credits} of ${m.z} credits to Milestone ${m.level + 1}.`,
    m.waiting.length ? `Seedling tray: ${m.waiting.map((w) => `${w.title} ${money(w.amount)}, ${marketOpen ? 'planting now' : `ready to plant when the market opens ${arrives(w.opensAt)}`}`).join('; ')}.` : '',
    m.notes.length ? `A wooden sign with a note from ${m.parent}.` : '',
  ].filter(Boolean).join(' ')
}
