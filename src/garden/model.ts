// Stage 11 garden model: what the scene shows, where things go, and what unlocks them.
// Everything here is derived from real data (garden_state, month_weather, credits, orders,
// lessons). Plant size comes only from deposits and time held, never from price, so the garden
// never shrinks. Unlocks come from learning, badges and levels — never from spending.
import { COURSES, TIPS } from '../courses/index.ts'
import type { Cat, Fence, GWeather, TimeOfDay } from './art'
import type { SourcePart } from '../lib/sources'
const HM = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

export interface GPlant {
  category: Cat
  /** Fund category title, e.g. "World shares". */
  title: string
  /** garden_state growth steps (v6): 2 per deposit after the first, plus 1 per two months held, up to 12. Use visualStage() for the stage. */
  steps: number
  since: string
  deposits: number
  etfs: string[]
  fund?: string
  value?: number
  putIn?: number
  fed?: { label: string; amount: number; date: string }[]
  /** Dollars of this kind of fund sold since. */
  sold?: number
  /** false: the fund was sold. The plant stays as grown. */
  held?: boolean
  /** Stage 13: the plant's value split by where the money came from (milestones, steady plan, extras). */
  fedBy?: SourcePart[]
  lesson?: { id: string; title: string }
}
export interface GWaiting { id: string; category: Cat; title: string; amount: number; opensAt: number }
export interface GNote { id: string; text: string; from: string; at: string; reaction?: string }
export interface GardenModel {
  teen: string
  parent: string
  name: string
  /** The teen's own few words, on the sign under the garden's name. */
  goal?: string
  plants: GPlant[]
  /** Topics learned. */
  features: number[]
  badges: Partial<Record<'task' | 'mod' | 'mile' | 'dip' | 'six' | 'cert', string>>
  /** Milestone levels approved so far. */
  level: number
  credits: number
  /** Credits needed for the next level (the milestone amount). */
  z: number
  /** The jar is full and the parent has not approved yet. */
  pending: boolean
  waiting: GWaiting[]
  /** Orders that were cancelled (their pots leave the tray quietly — nothing was planted). */
  cancelled?: string[]
  weather: GWeather
  /** Calm one-liner for the weather sheet. */
  weatherLine: string
  monthLabel: string
  layout: Record<string, string>
  fence?: Fence
  notes: GNote[]
  /** Categories the steady plan waters. */
  steady: Cat[]
  /** Bumped by the server job on each steady-plan deposit day (watering can). */
  steadyTick: number
  steadyAmount: number
  /** The course the teen is in (creature tips come from it). */
  course: number
}

/** Reactions to a parent's note: stored as words, shown as emoji. */
export const REACTIONS: [string, string, string][] = [['heart', '❤️', 'Love'], ['smile', '😊', 'Smile'], ['party', '🙌', 'Hooray'], ['sprout', '🌱', 'Growing'], ['thumbs', '👍', 'Thumbs up']]

/* ------------------------------------------------------------------ growth */

/**
 * Growth stage (0 seedling, 1 sprout, 2 young, 3 mature, 4 flourishing): the first deposit plants a
 * seedling, then each later deposit and each two whole months held moves it up one stage.
 * The server's v6 step count is 2 per later deposit plus 1 per two months (capped at 12), so the
 * stage is that count minus the later deposits. A capped count (12) always means 6+ stages: full.
 * Growth never depends on price, and neither number ever goes down, so a plant never shrinks.
 */
export function growthStage(steps: number, deposits: number) {
  if (steps >= 12) return 4
  return Math.max(0, Math.min(4, steps - Math.max(0, deposits - 1)))
}
export const visualStage = (p: Pick<GPlant, 'steps' | 'deposits'>) => growthStage(p.steps, p.deposits)

const SYD_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' })
const DAY = 86400000
/** `since` plus n whole months (a Sydney date, as the server counts them), at midnight UTC. */
function addMonths(since: string, n: number) {
  const [y, m, d] = since.split('-').map(Number)
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate()
  return Date.UTC(y, m - 1 + n, Math.min(d, last))
}
/** What grows this plant to its next stage: its next deposit, or the next two-month mark. */
export function nextStage(p: GPlant, now: number) {
  const vs = visualStage(p)
  if (vs >= 4) return { vs, frac: 1, deposits: 0, days: 0 }
  const today = Date.parse(`${SYD_DATE.format(now)}T00:00:00Z`)
  let k = 1
  while (addMonths(p.since, 2 * k) <= today) k++
  const prev = addMonths(p.since, 2 * (k - 1)), next = addMonths(p.since, 2 * k)
  const frac = Math.min(1, Math.max(0, (today - prev) / (next - prev)))
  return { vs, frac, deposits: 1, days: Math.max(1, Math.round((next - today) / DAY)) }
}
export function growText(p: GPlant, now: number) {
  const n = nextStage(p, now)
  if (n.vs >= 4) return 'Flourishing, fully grown. It keeps flowering with every deposit.'
  const t = n.days < 14 ? `${n.days} days` : n.days < 70 ? `${Math.round(n.days / 7)} weeks` : `${Math.round(n.days / 30)} months`
  return `Next stage with the next deposit, or in about ${t} as it grows over time.`
}

/* ------------------------------------------------------------------ layout (world units, 600 × 600) */

export const W = 600, H = 600, LAWN = 360, FENCE_Y = 372
export const GATE: [number, number] = [78, 372]
/** Beds: the starter bed, then one each at Levels 2, 4 and 6 (room for more kinds of plant). */
export const BEDS = [
  { id: 'a', level: 0, x: 360, y: 458, w: 230, slots: [[368, 446], [298, 466], [428, 468], [356, 492]] },
  { id: 'b', level: 2, x: 92, y: 474, w: 126, slots: [[72, 468], [118, 480]] },
  { id: 'c', level: 4, x: 540, y: 478, w: 104, slots: [[526, 470], [560, 484]] },
  { id: 'd', level: 6, x: 452, y: 556, w: 150, slots: [[422, 552], [486, 560]] },
] as const
/** Plants beyond the open beds still show (real money is never hidden): along the fence. */
export const WILD: [number, number][] = [[250, 396], [470, 396], [180, 400], [330, 398], [560, 400], [410, 404], [130, 590], [580, 590]]
export const TRAY: [number, number] = [500, 398]
export const NOTE_AT: [number, number] = [190, 400]
export const STONES_AT: [number, number][] = [[96, 384], [118, 404], [144, 424], [174, 444], [204, 466], [230, 490], [252, 516], [272, 544], [292, 572]]
export const SPOTS: { id: string; size: 's' | 'l'; x: number; y: number; name: string }[] = [
  { id: 'L1', size: 'l', x: 118, y: 556, name: 'front left' },
  { id: 'L2', size: 'l', x: 352, y: 578, name: 'front middle' },
  { id: 'L3', size: 'l', x: 250, y: 406, name: 'back left' },
  { id: 'L4', size: 'l', x: 552, y: 580, name: 'front right' },
  { id: 'S1', size: 's', x: 30, y: 420, name: 'by the gate' },
  { id: 'S2', size: 's', x: 452, y: 394, name: 'back by the fence' },
  { id: 'S3', size: 's', x: 32, y: 540, name: 'left corner' },
  { id: 'S4', size: 's', x: 580, y: 420, name: 'right by the fence' },
  { id: 'S5', size: 's', x: 340, y: 404, name: 'back middle' },
  { id: 'S6', size: 's', x: 205, y: 556, name: 'beside the path' },
]

/* ------------------------------------------------------------------ unlocks */

export interface DecorDef { id: string; name: string; size: 's' | 'l'; why: string; has: (m: GardenModel) => boolean; def: string }
const course = (t: number) => (m: GardenModel) => m.features.includes(t)
/** Decorations the teen can move in Arrange mode. */
export const DECOR: DecorDef[] = [
  { id: 'birdbath', name: 'Bird bath', size: 's', why: `you learned ${COURSES[1 - 1].title}`, has: course(1), def: 'S2' },
  { id: 'bench', name: 'Garden bench', size: 'l', why: `you learned ${COURSES[2 - 1].title}`, has: course(2), def: 'L1' },
  { id: 'pond', name: 'Pond', size: 'l', why: `you learned ${COURSES[4 - 1].title}`, has: course(4), def: 'L2' },
  { id: 'birdhouse', name: 'Birdhouse', size: 's', why: `you learned ${COURSES[5 - 1].title}`, has: course(5), def: 'S4' },
  { id: 'flowers', name: 'Flower bed', size: 'l', why: `you learned ${COURSES[6 - 1].title}`, has: course(6), def: 'L4' },
  { id: 'letterbox', name: 'Letterbox', size: 's', why: 'your first task was approved', has: (m) => !!m.badges.task, def: 'S1' },
  { id: 'hammock', name: 'Hammock', size: 'l', why: 'you held an investment for 3 months', has: (m) => !!m.badges.dip, def: 'L3' },
  { id: 'veggies', name: 'Veggie patch', size: 'l', why: 'you reached Milestone 4', has: (m) => m.level >= 4, def: 'L4' },
]
/** Fixed extras (not movable). */
export const EXTRAS = {
  stones: { name: 'Stepping stones', why: 'your first milestone', has: (m: GardenModel) => !!m.badges.mile || m.level >= 1 },
  lights: { name: 'Fairy lights', why: 'you reached Milestone 3', has: (m: GardenModel) => m.level >= 3 },
}
/** Fence styles: rustic to start, a white picket fence after six months planted, a hedge at Milestone 5. */
export function fenceOptions(m: GardenModel): { id: Fence; name: string; why: string }[] {
  const out: { id: Fence; name: string; why: string }[] = [{ id: 'rustic', name: 'Rustic fence', why: 'your first garden' }]
  if (m.badges.six) out.push({ id: 'picket', name: 'Picket fence', why: 'six months since your first plant' })
  if (m.level >= 5) out.push({ id: 'hedge', name: 'Hedge', why: 'you reached Milestone 5' })
  return out
}

export interface CreatureDef { id: string; name: string; course: number; night?: boolean }
/** Creatures arrive as topics are learned. */
export const CREATURES: CreatureDef[] = [
  { id: 'rosella', name: 'Crimson rosella', course: 1 },
  { id: 'kookaburra', name: 'Kookaburra', course: 2 },
  { id: 'bee', name: 'Bees', course: 3 },
  { id: 'lizard', name: 'Blue-tongue lizard', course: 4 },
  { id: 'possum', name: 'Brushtail possum', course: 5, night: true },
  { id: 'echidna', name: 'Echidna', course: 6 },
]
/** A creature's one-line tip, from what the teen is learning. */
export function creatureTip(c: CreatureDef, courseNow: number) {
  const list = TIPS.filter((t) => t.course === courseNow)
  const t = list[CREATURES.indexOf(c) % list.length]
  return { ...t, line: `The ${c.name.toLowerCase().replace('bees', 'bee')} says: ${t.text}` }
}

/** Butterflies come with sunny weather and more kinds of plant (variety brings life). */
export const butterflies = (m: GardenModel) => (m.weather === 'sun' || m.weather === 'part' || m.weather === 'rainbow') && m.plants.length >= 2 ? Math.min(4, m.plants.length - 1) : 0

/* ------------------------------------------------------------------ placement */

export interface Placed { p: GPlant; x: number; y: number; bed: string | null }
export const openBeds = (m: GardenModel) => BEDS.filter((b) => m.level >= b.level)
export function placePlants(m: GardenModel): Placed[] {
  const slots: { x: number; y: number; bed: string | null }[] = []
  for (const b of openBeds(m)) for (const [x, y] of b.slots) slots.push({ x, y, bed: b.id })
  for (const [x, y] of WILD) slots.push({ x, y, bed: null })
  return m.plants.map((p, i) => ({ p, ...(slots[i] ?? { x: 60 + i * 30, y: 590, bed: null }) }))
}
export function decorPlaces(m: GardenModel): { d: DecorDef; spot: (typeof SPOTS)[number] }[] {
  const have = DECOR.filter((d) => d.has(m))
  const used = new Set<string>()
  const out: { d: DecorDef; spot: (typeof SPOTS)[number] }[] = []
  // Saved positions first, then each decoration's default spot, then any free spot of its size.
  for (const d of have) { const s = SPOTS.find((x) => x.id === m.layout[d.id] && x.size === d.size); if (s && !used.has(s.id)) { used.add(s.id); out.push({ d, spot: s }) } }
  for (const d of have) {
    if (out.some((o) => o.d.id === d.id)) continue
    const s = [SPOTS.find((x) => x.id === d.def)!, ...SPOTS.filter((x) => x.size === d.size)].find((x) => x && !used.has(x.id))
    if (s) { used.add(s.id); out.push({ d, spot: s }) }
  }
  return out
}

/* ------------------------------------------------------------------ words */

export const WEATHER_WORDS: Record<GWeather, { name: string; line: string }> = {
  sun: { name: 'Sunny', line: 'Prices rose a little so far this month. Sunshine and butterflies.' },
  part: { name: 'Mostly sunny', line: 'Prices barely moved so far this month.' },
  cloud: { name: 'Cloudy', line: 'Prices slipped a little so far this month. Clouds pass, but nobody knows when.' },
  rain: { name: 'Rainy', line: 'Prices fell this month, so the investments may be worth less today. Plants show time and money put in, so they don’t shrink.' },
  rainbow: { name: 'Rainbow', line: 'After last month’s rain, prices picked up again. A rainbow over the garden.' },
}
export const TIME_WORDS: Record<TimeOfDay, string> = { morning: 'morning', day: 'daytime', golden: 'golden hour', evening: 'evening', night: 'night, with stars' }

/** Sydney time of day: morning 6–9, day 9–4:30, golden hour 4:30–6:30, evening 6:30–8:30, night. */
export function sydneyTime(at = new Date()): TimeOfDay {
  const p = HM.formatToParts(at)
  const h = Number(p.find((x) => x.type === 'hour')?.value) + Number(p.find((x) => x.type === 'minute')?.value) / 60
  return h >= 6 && h < 9 ? 'morning' : h >= 9 && h < 16.5 ? 'day' : h >= 16.5 && h < 18.5 ? 'golden' : h >= 18.5 && h < 20.5 ? 'evening' : 'night'
}
