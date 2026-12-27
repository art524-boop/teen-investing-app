// Stage 11: the living garden, the teen's full-screen home. A wide, pannable scene (sky, parallax
// hills, lawn, beds, plants, creatures, decorations) where every real action shows up: credits drop
// seeds into the jar, a full jar waits for the parent, approval plants the milestone, waiting orders
// sit in the seedling tray and are planted when they fill, steady-plan days bring the watering can,
// and finished courses bring decorations and creatures.
//
// Layout: the host says how much room its floating controls take on each side (`insets`). The
// scene is scaled so every tappable thing sits between them, and the ground is drawn as wide as the
// screen (landscape, tablets) so it never stops part-way. Labels are drawn at 12 px or more.
//
// How it stays fast: moving things are their own elements animated with transform or opacity only;
// rain, stars and fireflies share one canvas; the big static art is drawn once; everything pauses
// when the screen is hidden or the garden is off screen; reduced motion shows a still scene.
// Every tappable thing is a real <button> whose tap pad sits above all the artwork (scene.ts keeps
// pads apart), so nothing can ever cover something you can tap.
import { COURSES } from '../courses/index'
import { ExampleLine } from '../components/ExampleLine'
import { Link } from '../lib/router'
import { lazy, Suspense, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import * as A from './art'
import { SourceSplit } from '../components/SourceSplit'
import * as M from './model'
import { buildScene, describeScene, GATE_LABEL_Y, LIGHTS_PAD, STONES_PAD, type Scene } from './scene'
import { nextFact, VISITORS, visitorForLevel } from './visitors'
import { fundList, type GardenEvent } from './reactions'
import { useUi, WordsToKnow } from '../components/rd'
import './garden.css'

const ArrangePanel = lazy(() => import('./arrange'))

type Sheet =
  | { k: 'plant'; cat: A.Cat } | { k: 'creature'; id: string; fact: string } | { k: 'decor'; id: string } | { k: 'extra'; id: 'stones' | 'lights' }
  | { k: 'jar' } | { k: 'weather' } | { k: 'tray' } | { k: 'note'; id: string } | { k: 'name' } | { k: 'bed'; level: number }

export interface Insets { top: number; bottom: number; left: number; right: number }
const NO_INSETS: Insets = { top: 0, bottom: 0, left: 0, right: 0 }

export interface GardenProps {
  model: M.GardenModel
  time: A.TimeOfDay
  now: number
  marketOpen: boolean
  readOnly?: boolean
  reduced?: boolean
  sounds?: boolean
  arrange?: boolean
  /** Room (px) the host's floating controls take; the garden keeps every tappable thing clear of it. */
  insets?: Insets
  /** Where the seed jar is shown (the host's bottom strip or side rail). Inside the garden when absent. */
  jarHost?: HTMLElement | null
  /** A shorter weather pill (landscape phones). */
  compactWx?: boolean
  /** More for the weather sheet (each kind of fund's weather). */
  weatherExtra?: ReactNode
  onArrange?: (on: boolean) => void
  onLayout?: (layout: Record<string, string>) => void
  onFence?: (f: A.Fence) => void
  onRename?: (name: string) => void
  onReact?: (noteId: string, emoji: string) => void
  onFund?: (code: string) => void
  /** Why a parent chose the funds in a plant, when they've said. */
  why?: (codes: string[]) => ReactNode
  onLesson?: (id: string) => void
  /** Per-render ids so two gardens on one page don't share gradient ids. */
  idPrefix?: string
  /** Stage 13: real progress the animals react to (each played once), and who the money facts are for. */
  reactions?: GardenEvent[]
  onReacted?: (ids: string[]) => void
  factKey?: string
}

// Formatters are made once: building one per call is slow on a phone (seen while planting).
const MONEY = new Intl.NumberFormat('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const DAY_TIME = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', weekday: 'short', hour: 'numeric', minute: '2-digit' })
const FULL_DATE = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })
const money = (n: number) => `$${MONEY.format(n)}`
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
const dayTime = (t: number) => DAY_TIME.format(t).replace(/\s?([ap])m/i, ' $1m').replace(',', '')
function countdown(ms: number) {
  if (ms <= 0) return 'now'
  const m = Math.floor(ms / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60
  return d ? `${d}d ${h}h` : h ? `${h}h ${mm}m` : `${mm}m`
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const fullDate = (d: string) => FULL_DATE.format(new Date(`${d}T12:00:00Z`))
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/* ------------------------------------------------------------------ sounds (off unless turned on in Me → Garden sounds) */
// Never before the person has touched this page (no autoplay): the first real tap or key press is
// remembered here. (navigator.userActivation isn't used: some browsers report it as active after a
// navigation with no tap at all.)
let actx: AudioContext | null = null
let touched = false
if (typeof window !== 'undefined') {
  const on = (e: Event) => { if (!e.isTrusted) return; touched = true; window.removeEventListener('pointerdown', on, true); window.removeEventListener('keydown', on, true) }
  window.addEventListener('pointerdown', on, true); window.addEventListener('keydown', on, true)
}
export const canPlaySound = () => touched
function tone(freq: number, len: number, { type = 'sine' as OscillatorType, to = 0, vol = 0.08, at = 0 } = {}) {
  if (!canPlaySound()) return
  try {
    actx ??= new AudioContext()
    if (actx.state === 'suspended') void actx.resume()
    const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + at
    o.type = type; o.frequency.setValueAtTime(freq, t)
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + len)
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + len)
    o.connect(g).connect(actx.destination); o.start(t); o.stop(t + len + 0.05)
  } catch { /* no audio */ }
}
function chime(freq = 660, len = 0.25) { tone(freq, len) }
/** Short animal sounds, made on the phone (no sound files). */
function sfx(kind: 'chirp' | 'hoot' | 'laugh' | 'buzz') {
  if (kind === 'chirp') { tone(2600, 0.09, { to: 3400, vol: 0.05 }); tone(2900, 0.09, { to: 3800, vol: 0.05, at: 0.13 }) }
  if (kind === 'hoot') { tone(420, 0.28, { to: 380, vol: 0.07 }); tone(420, 0.34, { to: 370, vol: 0.07, at: 0.42 }) }
  if (kind === 'laugh') for (let i = 0; i < 9; i++) tone(700 + (i % 3) * 180 + (i > 5 ? -120 : 0), 0.11, { type: 'triangle', to: 900 + (i % 3) * 160, vol: 0.045, at: i * 0.13 })
  if (kind === 'buzz') tone(190, 0.9, { type: 'sawtooth', to: 215, vol: 0.018 })
}

/* ------------------------------------------------------------------ geometry */
/** World units above this hold nothing tappable (sky and hills), so the scale keeps them clear of the top controls. */
const BAND = 250
/** Where the far hills meet the sky (world units). */
const HORIZON = 265
export interface Geo { s: number; ox: number; wv: number; top: number; availW: number; availH: number }
export function geometry(w: number, h: number, ins: Insets): Geo {
  const availW = Math.max(200, w - ins.left - ins.right), availH = Math.max(200, h - ins.bottom)
  // Framed on the beds: the bottom of the garden sits on the bottom controls and the sky takes
  // about a quarter of the screen. Everything tappable (BAND..600) stays below the top controls
  // and the pan arrows (52 px), and a phone always shows at least 260 units of garden width.
  const fit = (availH - ins.top - 52) / (M.H - BAND)
  const sky = (availH - h * 0.25) / (M.H - HORIZON)
  const cap = availW >= 700 ? availW / 420 : availW / 260
  const s = clamp(Math.min(fit, sky, cap), 0.45, 4)
  const wv = Math.max(M.W, Math.ceil(availW / s) + 2)
  return { s, ox: (wv - M.W) / 2, wv, top: availH - M.H * s, availW, availH }
}

/* ------------------------------------------------------------------ the sheet (a dialog inside the garden) */
export function GSheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  // Checked on every render, not only when `open` changes: a quick second tap on the same kind of
  // thing (two plants) can batch "closed" and "open again" into one update, so `open` never
  // changes even though Escape shut the dialog. And the native close event arrives a moment
  // late: if the sheet is open again by then, or another sheet took over, it is ignored.
  // Escape is handled on `cancel`, which fires at once: the state closes the dialog. Before, the
  // dialog shut natively and a re-render in the gap before the close event (a toast or garden
  // moment landing) opened it again, so it took a second Escape.
  const isOpen = useRef(open)
  isOpen.current = open
  useLayoutEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  })
  return (
    <dialog ref={ref} className="rd-sheet gl-sheet" aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose() }} onClose={() => { if (isOpen.current && !ref.current?.open) onClose() }} onClick={(e) => { if (e.target === ref.current) onClose() }}>
      <div className="grab" aria-hidden="true" />
      <div className="sheethead"><h2 id={id}>{title}</h2><button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg></button></div>
      {open && children}
    </dialog>
  )
}
const Svg = ({ svg, w, h, vb, className, style }: { svg: string; w: number; h: number; vb: string; className?: string; style?: CSSProperties }) =>
  <svg className={className} style={style} width="100%" height="100%" viewBox={vb} preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false" data-w={w} data-h={h} dangerouslySetInnerHTML={{ __html: svg }} />

/* ------------------------------------------------------------------ events (what changed since the last data) */
type Ev =
  | { t: 'credits'; n: number } | { t: 'lesson' } | { t: 'full' } | { t: 'approve'; cats: A.Cat[]; bed: boolean }
  | { t: 'fill'; w: M.GWaiting; grew: boolean } | { t: 'water' } | { t: 'course'; course: number } | { t: 'note' }

/** `early`: plants that grew (in the last two minutes) while the level stayed the same and no order
 *  filled. The garden's plants and its level come from two answers; when the plants land first, the
 *  level-up that follows still spotlights them. */
function diff(a: M.GardenModel, b: M.GardenModel, early: Map<A.Cat, number> = new Map()): Ev[] {
  const ev: Ev[] = []
  const grown = b.plants.filter((p) => { const o = a.plants.find((x) => x.category === p.category); return !o || p.steps > o.steps }).map((p) => p.category)
  if ((b as { lessonTick?: number }).lessonTick !== (a as { lessonTick?: number }).lessonTick) ev.push({ t: 'lesson' })
  if (b.level > a.level) {
    const cats = grown.length ? grown : b.plants.filter((p) => Date.now() - (early.get(p.category) ?? 0) < 120_000).map((p) => p.category)
    early.clear()
    ev.push({ t: 'approve', cats, bed: M.openBeds(b).length > M.openBeds(a).length })
  } else if (b.credits > a.credits) ev.push({ t: 'credits', n: b.credits - a.credits })
  if (b.pending && !a.pending) ev.push({ t: 'full' })
  if (b.level === a.level) {
    const filled = new Set<A.Cat>()
    for (const w of a.waiting) if (!b.waiting.some((x) => x.id === w.id) && !b.cancelled?.includes(w.id)) { filled.add(w.category); ev.push({ t: 'fill', w, grew: !!b.plants.find((p) => p.category === w.category) }) }
    for (const c of grown) if (!filled.has(c)) early.set(c, Date.now())
  }
  if (b.steadyTick > a.steadyTick) ev.push({ t: 'water' })
  for (const t of b.features) if (!a.features.includes(t)) ev.push({ t: 'course', course: t })
  if (b.notes.length > a.notes.length) ev.push({ t: 'note' })
  return ev
}

interface Fx { id: number; x: number; y: number; w: number; h: number; svg?: string; vb?: string; cls?: string; text?: string; st?: CSSProperties; kf: Keyframe[]; opt: KeyframeAnimationOptions; done: () => void }
let fxSeq = 0
const STAGE_IS = ['a seedling', 'a sprout', 'young', 'mature', 'flourishing']
const animalName = (id: string) => id === 'butterfly' ? 'Butterfly' : VISITORS.find((v) => v.id === id)?.name ?? M.CREATURES.find((c) => c.id === id)?.name ?? 'Visitor'
/** "Your banksia is planted!" / "Your gum tree grew!" */
/** Approved, but the order hasn't filled yet: nothing is planted until it does. */
const APPROVED_WAITING = 'Your milestone is approved, planting when the market opens'
const spotLine = (c: A.Cat, isNew: boolean) => `Your ${A.SPECIES[c].name.toLowerCase()} ${isNew ? 'is planted' : 'grew'}!`

/* ------------------------------------------------------------------ rain, stars and fireflies: one canvas */
function Ambient({ w, h, rain, time, paused, reduced, skyBottom, lawnTop }: { w: number; h: number; rain: boolean; time: A.TimeOfDay; paused: boolean; reduced: boolean; skyBottom: number; lawnTop: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const night = time === 'night', evening = time === 'evening'
  useEffect(() => {
    const c = ref.current
    const g = c?.getContext('2d')
    if (!c || !g) return
    // Soft glows and thin streaks look the same at 1× pixels, and a quarter of the pixels to redraw
    // every frame keeps slower phones smooth.
    const dpr = 1
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr)
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, w, h)
    const rnd = (() => { let a = 7; return () => { a = (a * 16807) % 2147483647; return a / 2147483647 } })()
    const drops = rain ? Array.from({ length: Math.round((w * h) / 4200) }, () => ({ x: rnd() * w * 1.15, y: rnd() * h, v: 560 + rnd() * 260, l: 10 + rnd() * 9 })) : []
    const stars = night || evening ? Array.from({ length: night ? 46 : 14 }, (_, i) => ({ x: ((i * 61.8034) % 100) / 100 * w, y: (((i * 0.7548776) % 1) * 0.9 + 0.02) * skyBottom * (night ? 0.95 : 0.55), r: i % 4 ? 1 : 1.6, p: i * 1.37, tw: i % 4 === 0 })) : []
    const flies = (night || evening) && !rain ? Array.from({ length: 10 }, (_, i) => ({ x: ((i * 53) % 100) / 100 * w, y: lawnTop + 20 + (((i * 37) % 100) / 100) * Math.max(40, h - lawnTop - 60), p: i * 0.9 })) : []
    if (!drops.length && !stars.length && !flies.length) return
    // A soft glow, drawn once and stamped for each firefly.
    const glow = document.createElement('canvas')
    glow.width = glow.height = 32
    const gg = glow.getContext('2d')!
    const grad = gg.createRadialGradient(16, 16, 0, 16, 16, 16)
    grad.addColorStop(0, '#fffbd0'); grad.addColorStop(0.25, '#ffef7acc'); grad.addColorStop(1, '#ffe95e00')
    gg.fillStyle = grad; gg.fillRect(0, 0, 32, 32)
    // Stars and fireflies drift slowly: 30 drawings a second is enough (rain needs every frame).
    const every = drops.length ? 0 : 1000 / 30 - 4
    let raf = 0, last = performance.now(), drawn = -1e9
    const frame = (t: number) => {
      if (t - drawn < every) { if (!paused && !reduced) raf = requestAnimationFrame(frame); return }
      drawn = t
      const dt = Math.min(0.05, (t - last) / 1000)
      last = t
      g.clearRect(0, 0, w, h)
      g.fillStyle = '#fff'
      for (const s of stars) { g.globalAlpha = s.tw ? 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t / 800 + s.p)) : night ? 0.85 : 0.55; g.fillRect(s.x, s.y, s.r * 2, s.r * 2) }
      for (const f of flies) {
        const k = t / 1000 + f.p
        g.globalAlpha = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(k * 1.3))
        g.drawImage(glow, f.x + Math.sin(k * 0.45) * 26 - 16, f.y + Math.cos(k * 0.37) * 20 - 16)
      }
      if (drops.length) {
        g.globalAlpha = 0.65; g.strokeStyle = '#e8f4ff'; g.lineWidth = 1.5; g.lineCap = 'round'
        g.beginPath()
        for (const d of drops) {
          d.y += d.v * dt; d.x -= d.v * dt * 0.12
          if (d.y > h + d.l) { d.y = -d.l; d.x = rnd() * w * 1.15 }
          g.moveTo(d.x, d.y); g.lineTo(d.x + d.l * 0.12, d.y - d.l)
        }
        g.stroke()
      }
      g.globalAlpha = 1
      if (!paused && !reduced) raf = requestAnimationFrame(frame)
    }
    frame(last)
    return () => cancelAnimationFrame(raf)
  }, [w, h, rain, night, evening, paused, reduced, skyBottom, lawnTop])
  return <canvas ref={ref} className="gl-amb" aria-hidden="true" style={{ width: w, height: h }} />
}

/* ------------------------------------------------------------------ the garden */
/** Things in the garden, left to right, so a screen reader or the Tab key walks the garden in the
 *  order it is laid out. Stacking does not change: every item sets its own z-index. */
function inGardenOrder(els: ReactNode[]): ReactNode[] {
  const at = (e: ReactNode) => {
    const st = (e as { props?: { style?: CSSProperties } } | null)?.props?.style
    return st ? Number(st.left ?? 0) + Number(st.width ?? 0) / 2 : 0
  }
  return els.filter(Boolean).map((e, i) => ({ e, x: at(e), i })).sort((a, b) => a.x - b.x || a.i - b.i).map((o) => o.e)
}

export function LiveGarden(props: GardenProps) {
  const { model, time, now, marketOpen, readOnly, reduced, sounds, arrange } = props
  const ins = props.insets ?? NO_INSETS
  const pre = props.idPrefix ?? 'g'
  const root = useRef<HTMLElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const far = useRef<HTMLDivElement>(null), mid = useRef<HTMLDivElement>(null), fore = useRef<HTMLDivElement>(null)
  const jarRef = useRef<HTMLButtonElement>(null)
  const labelsRef = useRef<HTMLDivElement>(null)
  const descId = useId()
  const [size, setSize] = useState({ w: 375, h: 667 })
  const geo = geometry(size.w, size.h, ins)
  const { s, ox, wv, top } = geo
  const [disp, setDisp] = useState(model)
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [say, setSay] = useState('')
  const [fx, setFx] = useState<Fx[]>([])
  const [entering, setEntering] = useState<Set<string>>(new Set())
  const [grow, setGrow] = useState<Set<string>>(new Set())
  // Stage 13: a new plant sprouts; every plant cheers (grows a little, visual only) at a new level.
  const [sprout, setSprout] = useState<Set<string>>(new Set())
  const [cheer, setCheer] = useState<Set<string>>(new Set())
  const [paused, setPaused] = useState(false)
  const pausedRef = useRef(false)
  pausedRef.current = paused
  const [picked, setPicked] = useState<string | null>(null)
  const [jarTip, setJarTip] = useState(false)
  const last = useRef(model)
  const queue = useRef<{ evs: Ev[]; target: M.GardenModel }[]>([])
  // Reactions waiting to play (real progress), and every one already queued or played.
  const reacts = useRef<GardenEvent[]>([])
  const knownReacts = useRef(new Set<string>())
  /** Visitors that have just flown in (so a reaction doesn't fly them in twice). */
  const arrived = useRef(new Set<string>())
  const propsRef = useRef(props)
  propsRef.current = props
  const night0 = useRef(false)
  night0.current = time === 'night' || time === 'evening'
  const running = useRef(false)
  // While a reward card ("+25 credits", "Level reached") is open, garden moments wait, so the
  // spotlight and caption are never played hidden behind it.
  const ui = useUi() as ReturnType<typeof useUi> | undefined
  const rewardOpen = useRef(false)
  rewardOpen.current = !!ui?.reward
  const dispRef = useRef(disp)
  dispRef.current = disp
  const geoRef = useRef({ ...geo, left: ins.left })
  geoRef.current = { ...geo, left: ins.left }

  // Script-driven moments (a bird flying over, seeds dropping) pause with the rest of the garden
  // while the app is hidden; CSS's animation-play-state only reaches CSS animations.
  useEffect(() => {
    const r = root.current
    if (!r?.getAnimations) return
    for (const a of r.getAnimations({ subtree: true })) {
      if ((typeof CSSAnimation !== 'undefined' && a instanceof CSSAnimation) || (typeof CSSTransition !== 'undefined' && a instanceof CSSTransition)) continue
      if (paused && a.playState === 'running') a.pause()
      else if (!paused && a.playState === 'paused') a.play()
    }
  }, [paused])

  /* size and parallax */
  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    const set = () => setSize({ w: el.clientWidth || 375, h: el.clientHeight || 667 })
    set()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(set) : null
    ro?.observe(el)
    return () => ro?.disconnect()
  }, [])
  /** Screen position (px inside the garden box) of a world point. */
  const toPx = useCallback((x: number, y: number) => {
    const g = geoRef.current
    return { x: g.left + (x + g.ox) * g.s - (scroller.current?.scrollLeft ?? 0), y: g.top + y * g.s }
  }, [])
  // Labels (the seedling-tray tag, bed signs, the garden's name) are overlays at 12–13 px on every
  // screen. Each follows its spot in the garden but is kept fully on screen; it hides once its spot
  // has scrolled away.
  const placeLabels = useCallback(() => {
    const box = labelsRef.current, g = geoRef.current
    if (!box) return
    for (const el of Array.from(box.children) as HTMLElement[]) {
      const a = toPx(Number(el.dataset.x), Number(el.dataset.y))
      const tw = el.offsetWidth, th = el.offsetHeight, lean = Number(el.dataset.lean ?? 0.5)
      const lo = g.left + 6, hi = g.left + g.availW - 6 - tw
      const out = a.x < g.left - tw * 0.5 - 4 || a.x > g.left + g.availW + tw * 0.5 + 4
      el.style.transform = `translate3d(${clamp(a.x - tw * lean, lo, hi).toFixed(1)}px,${(a.y - th).toFixed(1)}px,0)`
      el.style.visibility = out ? 'hidden' : 'visible'
    }
  }, [toPx])
  const parallax = useCallback(() => {
    const sc = scroller.current
    if (!sc) return
    const x = sc.scrollLeft / geoRef.current.s
    if (far.current) far.current.style.transform = `translate3d(${(x * 0.65).toFixed(1)}px,0,0)`
    if (mid.current) mid.current.style.transform = `translate3d(${(x * 0.35).toFixed(1)}px,0,0)`
    if (fore.current) fore.current.style.transform = `translate3d(${(-x * 0.18).toFixed(1)}px,0,0)`
    placeLabels()
  }, [placeLabels])
  // Start centred on the main bed.
  useLayoutEffect(() => {
    const sc = scroller.current
    if (!sc) return
    sc.scrollLeft = Math.max(0, (330 + ox) * s - geo.availW / 2)
    parallax()
  }, [s, ox, geo.availW, parallax])
  useLayoutEffect(() => { placeLabels() })
  const onScroll = useRef(0)
  const scrolled = () => { if (!onScroll.current) onScroll.current = requestAnimationFrame(() => { onScroll.current = 0; parallax() }) }

  /* pause when hidden or off screen (battery) */
  useEffect(() => {
    const el = root.current
    let vis = !document.hidden, seen = true
    const upd = () => setPaused(!(vis && seen))
    const v = () => { vis = !document.hidden; upd() }
    document.addEventListener('visibilitychange', v)
    const io = typeof IntersectionObserver !== 'undefined' && el ? new IntersectionObserver(([e]) => { seen = e.isIntersecting; upd() }, { threshold: 0.05 }) : null
    if (io && el) io.observe(el)
    upd()
    return () => { document.removeEventListener('visibilitychange', v); io?.disconnect() }
  }, [])

  const panTo = useCallback(async (x: number) => {
    const sc = scroller.current, g = geoRef.current
    if (!sc) return
    const px = (x + g.ox) * g.s, vis = px - sc.scrollLeft
    if (vis > 70 && vis < sc.clientWidth - 70) return
    sc.scrollTo({ left: Math.max(0, px - sc.clientWidth / 2), behavior: reduced ? 'auto' : 'smooth' })
    await sleep(reduced ? 0 : 450)
  }, [reduced])
  const spawn = useCallback((f: Omit<Fx, 'id' | 'done'>) => new Promise<void>((done) => {
    const id = ++fxSeq
    setFx((l) => [...l, { ...f, id, done: () => { setFx((x) => x.filter((q) => q.id !== id)); done() } }])
  }), [])
  const flash = useCallback((text: string) => { setToast(text); setSay(text) }, [])
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 3600); return () => clearTimeout(t) }, [toast])
  const mark = useCallback((set: typeof setEntering, keys: string[], ms = 1600) => {
    set((x) => new Set([...x, ...keys]))
    setTimeout(() => set((x) => { const n = new Set(x); keys.forEach((k) => n.delete(k)); return n }), ms)
  }, [])

  /* where a plant is (world units) */
  const plantAt = useCallback((m: M.GardenModel, cat: A.Cat) => {
    const pl = buildScene(m, false, geoRef.current.s).plants.find((q) => q.p.category === cat)
    return pl ? { x: pl.x, y: pl.y, top: pl.y - pl.h * 0.6, h: pl.h, w: pl.w } : null
  }, [])
  const jarPx = () => {
    const j = jarRef.current, r = root.current
    if (!j || !r) return { x: 40, y: size.h - 60 }
    const a = j.getBoundingClientRect(), b = r.getBoundingClientRect()
    return { x: a.left - b.left + Math.min(a.width, 52) / 2, y: a.top - b.top + a.height * 0.2 }
  }
  const burst = useCallback((x: number, y: number, n = 12, colours = ['#ffd23f', '#ff8a8a', '#8fd174', '#7cc3e0', '#ffffff']) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, d = 40 + (i % 3) * 16
      void spawn({ x, y, w: 9, h: 9, cls: 'gl-petal', svg: `<ellipse cx="4.5" cy="4.5" rx="4.5" ry="2.6" fill="${colours[i % colours.length]}"/>`, vb: '0 0 9 9',
        kf: [{ transform: 'translate(0,0) rotate(0) scale(.6)', opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d - 20}px) rotate(${i * 50}deg) scale(1)`, opacity: 1, offset: 0.6 }, { transform: `translate(${Math.cos(a) * d * 1.1}px,${Math.sin(a) * d + 30}px) rotate(${i * 80}deg) scale(.8)`, opacity: 0 }],
        opt: { duration: 1100, easing: 'cubic-bezier(.2,.7,.3,1)', delay: i * 12 } })
    }
  }, [spawn])
  const sparkle = useCallback((x: number, y: number) => {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2
      void spawn({ x, y, w: 14, h: 14, svg: '<path d="M7 0L8.6 5.4L14 7L8.6 8.6L7 14L5.4 8.6L0 7L5.4 5.4Z" fill="#ffe27a"/>', vb: '0 0 14 14',
        kf: [{ transform: 'translate(0,0) scale(.2)', opacity: 0 }, { transform: `translate(${Math.cos(a) * 26}px,${Math.sin(a) * 26}px) scale(1)`, opacity: 1, offset: 0.5 }, { transform: `translate(${Math.cos(a) * 34}px,${Math.sin(a) * 34}px) scale(.4)`, opacity: 0 }],
        opt: { duration: 800, easing: 'ease-out', delay: i * 30 } })
    }
  }, [spawn])
  /** Spotlight a new or grown plant: the garden dims around it, a soft glow, and a line under it. */
  const spotlight = useCallback((p: { x: number; y: number; w: number; h: number }, line: string) => {
    const g = geoRef.current
    const c = toPx(p.x, p.y - p.h * 0.45), r = Math.max(56, Math.max(p.w, p.h) * g.s * 0.62)
    const hold = [{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }]
    void spawn({ x: c.x, y: c.y, w: r * 2, h: r * 2, cls: 'gl-sl', kf: hold, opt: { duration: 2600, easing: 'ease-out' } })
    const ty = clamp(toPx(p.x, p.y).y + 30, 70, (root.current?.clientHeight ?? 600) - 60)
    // The line fits the screen: up to 360 px wide (12 px clear of each side), on two lines if long.
    const cw = root.current?.clientWidth ?? 375, cwid = Math.min(360, cw - 24), two = line.length * 8.4 > cwid - 28
    void spawn({ x: clamp(c.x, cwid / 2 + 12, cw - cwid / 2 - 12), y: ty, w: cwid, h: two ? 58 : 40, cls: `gl-cap${two ? ' two' : ''}`, text: line,
      kf: [{ opacity: 0, transform: 'translateY(8px) scale(.9)' }, { opacity: 1, transform: 'none', offset: 0.15 }, { opacity: 1, transform: 'none', offset: 0.82 }, { opacity: 0 }], opt: { duration: 2600, easing: 'ease-out' } })
    setSay(line)
  }, [spawn, toPx])

  /* ------------------------------------------------------------------ Stage 13: animals react to real progress */
  /** The part of the garden on screen now (world units). */
  const view = useCallback(() => {
    const g = geoRef.current, l = (scroller.current?.scrollLeft ?? 0) / g.s - g.ox, wv2 = g.availW / g.s
    return { l, r: l + wv2, c: l + wv2 / 2 }
  }, [])
  /** Wait (up to `ms`) until `ok()` holds and the garden's own changes have played. */
  const until = useCallback(async (ok: () => boolean, ms = 6000) => {
    for (const end = Date.now() + ms; Date.now() < end;) {
      if (ok() && !queue.current.length) return
      await sleep(200)
    }
  }, [])
  /** A still picture of an animal fading in and out (reduced motion: nothing moves). */
  const still = useCallback((svg: string, vb: string, x: number, y: number, w: number, h: number) =>
    spawn({ x, y, w, h, svg, vb, kf: [{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], opt: { duration: 3200, easing: 'ease' } }), [spawn])

  const playReaction = useCallback(async (e: GardenEvent, n: number) => {
    const g = geoRef.current, k = g.s
    const W2 = root.current?.clientWidth ?? 375
    const d = dispRef.current
    const sounds2 = propsRef.current.sounds
    if (e.k === 'task') {
      // A finch carries a seed into the jar.
      const line = n > 1 ? `${n} tasks and shout-outs approved — a finch brought your seeds` : `${e.title === 'Shout-out' ? 'Shout-out' : `“${e.title}”`} approved — a finch brought a seed to your jar`
      const j = jarPx(), fw = 34 * k * 1.9, fh = 24 * k * 1.9
      if (reduced) { void still(A.REACT_SVG.finch.svg, A.REACT_SVG.finch.vb, j.x + 30, j.y - 40, fw, fh); flash(line); await sleep(1200); return }
      const sx = W2 + fw, sy = clamp(j.y - 230, 90, j.y - 60)
      const dx = j.x + 8 - sx, dy = j.y - 30 - sy
      const T = 2800
      if (sounds2) setTimeout(() => sfx('chirp'), 700)
      const bird = spawn({ x: sx, y: sy, w: fw, h: fh, svg: A.REACT_SVG.finch.svg, vb: A.REACT_SVG.finch.vb, cls: 'gl-flap gl-finch',
        kf: [
          { transform: 'translate(0,0) scaleX(-1) rotate(-6deg)', easing: 'cubic-bezier(.35,.1,.45,1)' },
          { transform: `translate(${dx * 0.55}px,${dy * 0.45 - 46}px) scaleX(-1) rotate(4deg)`, offset: 0.3, easing: 'cubic-bezier(.3,.5,.4,1)' },
          { transform: `translate(${dx}px,${dy}px) scaleX(-1) rotate(10deg)`, offset: 0.55, easing: 'ease-in-out' },
          { transform: `translate(${dx}px,${dy - 8}px) scaleX(-1) rotate(0)`, offset: 0.7, easing: 'cubic-bezier(.5,0,.7,.4)' },
          { transform: `translate(${dx - 80}px,${dy - 170}px) scaleX(-1) rotate(-14deg)`, opacity: 1, offset: 0.93 },
          { transform: `translate(${dx - 100}px,${dy - 200}px) scaleX(-1) rotate(-14deg)`, opacity: 0 },
        ], opt: { duration: T } })
      void spawn({ x: j.x + 2, y: j.y - 30, w: 14, h: 10, svg: A.SEED_SVG, vb: '-6 -4.5 12 9',
        kf: [{ transform: 'translateY(0) rotate(0)', opacity: 0 }, { opacity: 1, offset: 0.12 }, { transform: 'translateY(30px) rotate(200deg)', opacity: 1, offset: 0.85 }, { transform: 'translateY(34px) rotate(220deg)', opacity: 0 }],
        opt: { duration: 520, delay: T * 0.6, easing: 'cubic-bezier(.5,0,.9,.6)' } })
      if (sounds2) setTimeout(() => chime(760, 0.15), T * 0.6 + 480)
      flash(line)
      await bird
      return
    }
    if (e.k === 'module') {
      // An owl lands on the fence nearby, looks around, blinks and flies off.
      const line = n > 1 ? `${n} lessons passed — an owl came to see` : `Lesson passed: ${e.title} — an owl came to see`
      const v = view(), x = clamp(v.c - 60, v.l + 40, v.r - 40), at = toPx(x, M.FENCE_Y - 28)
      const ow = 40 * k * 1.25, oh = 44 * k * 1.25, y = at.y - oh / 2 + 4
      if (reduced) { void still(A.REACT_SVG.owl.svg, A.REACT_SVG.owl.vb, at.x, y, ow, oh); flash(line); await sleep(1200); return }
      const T = 4600
      if (sounds2) setTimeout(() => sfx('hoot'), 1500)
      flash(line)
      await spawn({ x: at.x, y, w: ow, h: oh, svg: A.REACT_SVG.owl.svg, vb: A.REACT_SVG.owl.vb, cls: 'gl-owl', st: { ['--t' as string]: `${T}ms` },
        kf: [
          { transform: 'translate(-170px,-240px) scale(.8)', opacity: 0, easing: 'cubic-bezier(.25,.6,.35,1)' },
          { opacity: 1, offset: 0.06 },
          { transform: 'translate(4px,-10px) scale(1)', offset: 0.3, easing: 'ease-out' },
          { transform: 'translate(0,2px) scale(1.05,.95)', offset: 0.35, easing: 'ease-out' },
          { transform: 'translate(0,0) scale(1)', offset: 0.4 },
          { transform: 'translate(0,0) scale(1)', offset: 0.8, easing: 'cubic-bezier(.5,0,.75,.4)' },
          { transform: 'translate(170px,-230px) scale(.85)', opacity: 1, offset: 0.95 },
          { transform: 'translate(200px,-270px) scale(.8)', opacity: 0 },
        ], opt: { duration: T } })
      return
    }
    if (e.k === 'level') {
      // A kookaburra lands and laughs; every plant grows a little (just for show); the level's
      // visitor flies in.
      const lv = e.level ?? d.level
      const vis = visitorForLevel(lv)
      const line = `Milestone ${lv} approved — the kookaburra is laughing${vis ? `. A ${vis.name.toLowerCase()} came to stay!` : '!'}`
      const v = view(), kw = 48 * k * 1.2, kh = 50 * k * 1.2
      const at = toPx(clamp(v.c + 70, v.l + 40, v.r - 40), M.FENCE_Y - 28), y = at.y - kh / 2 + 4
      // Keep the bird and its "ha ha" (which drift up and to the right) clear of the seedling
      // tray's tag, measured where it is on screen now.
      const tag = root.current?.querySelector('.gl-tag')?.getBoundingClientRect(), box = root.current?.getBoundingClientRect()
      if (tag && box && tag.width) {
        const tl = tag.left - box.left, tr = tag.right - box.left, cw = box.width
        if (at.x + kw * 0.3 + 64 > tl && at.x - kw / 2 < tr) {
          const left = tl - kw * 0.3 - 64, right = tr + kw / 2 + 8
          at.x = left >= kw / 2 + 8 ? left : right + kw * 0.3 + 56 <= cw ? right : Math.max(kw / 2 + 8, left)
        }
      }
      const cats = dispRef.current.plants.map((p) => p.category)
      const visit = () => {
        if (!vis || arrived.current.has(vis.id)) return
        arrived.current.add(vis.id)
        mark(setEntering, [`vi-${vis.id}`], 2200)
      }
      if (reduced) { void still(A.REACT_SVG.kooka.svg, A.REACT_SVG.kooka.vb, at.x, y, kw, kh); visit(); flash(line); await sleep(1400); return }
      const T = 4800
      flash(line)
      const bird = spawn({ x: at.x, y, w: kw, h: kh, svg: A.REACT_SVG.kooka.svg, vb: A.REACT_SVG.kooka.vb, cls: 'gl-kooka', st: { ['--t' as string]: `${T}ms` },
        kf: [
          { transform: 'translate(190px,-210px) rotate(-12deg) scale(.85)', opacity: 0, easing: 'cubic-bezier(.25,.6,.35,1)' },
          { opacity: 1, offset: 0.05 },
          { transform: 'translate(-3px,-6px) rotate(2deg) scale(1)', offset: 0.26, easing: 'ease-out' },
          { transform: 'translate(0,2px) rotate(0) scale(1.05,.95)', offset: 0.3, easing: 'ease-out' },
          { transform: 'translate(0,0) rotate(0) scale(1)', offset: 0.34 },
          { transform: 'translate(0,0) rotate(0) scale(1)', offset: 0.82, easing: 'cubic-bezier(.5,0,.75,.4)' },
          { transform: 'translate(-180px,-230px) rotate(-8deg) scale(.85)', opacity: 1, offset: 0.96 },
          { transform: 'translate(-200px,-260px) rotate(-8deg) scale(.8)', opacity: 0 },
        ], opt: { duration: T } })
      setTimeout(() => {
        if (sounds2) sfx('laugh')
        // "ha ha ha": each one pops out by the beak and drifts up, a little to one side.
        const spread = [-20, 18, -4, 30, 8]
        for (let i = 0; i < 5; i++) void spawn({ x: at.x + kw * 0.3 + spread[i], y: y - kh * 0.4 - (i % 2) * 10, w: 40, h: 22, text: 'ha', cls: 'gl-ha',
          kf: [{ transform: 'translate(0,0) scale(.5)', opacity: 0 }, { transform: `translate(${spread[i] * 0.3}px,-14px) scale(1)`, opacity: 1, offset: 0.3 }, { transform: `translate(${spread[i] * 0.6}px,-44px) scale(1.05)`, opacity: 0 }],
          opt: { duration: 1200, delay: i * 320, easing: 'cubic-bezier(.2,.7,.3,1)' } })
        mark(setCheer, cats, 1500)
      }, T * 0.36)
      setTimeout(visit, T * 0.6)
      await bird
      if (vis) {
        const sp = buildScene(dispRef.current, false, geoRef.current.s).visitors.find((q) => q.id === vis.id)
        if (sp) await panTo(sp.x)
      }
      return
    }
    if (e.k === 'plant') {
      // Money planted: the new plant sprouts and bees (or butterflies on a sunny day) visit it.
      const line = `${e.who ?? 'Your parent'} planted ${money(e.amount ?? 0)} in ${fundList(e.funds ?? [])}`
      const cat = e.cat!
      await until(() => dispRef.current.plants.some((p) => p.category === cat))
      const dd = dispRef.current
      const pl = dd.plants.find((p) => p.category === cat)
      const p = pl ? plantAt(dd, cat) : null
      if (!p || !pl) { flash(line); await sleep(1600); return }
      const isNew = pl.deposits <= 1
      if (reduced) { mark(setEntering, [`pl-${cat}`], 900); flash(line); await sleep(1600); return }
      await panTo(p.x)
      mark(isNew ? setSprout : setCheer, [cat], 1800)
      spotlight(p, line)
      if (sounds2) sfx('buzz')
      const q = toPx(p.x, p.top), sunny = !night0.current && (dd.weather === 'sun' || dd.weather === 'part' || dd.weather === 'rainbow')
      const art = sunny ? A.CREATURE_SVG.butterfly : A.CREATURE_SVG.bee
      const vb = sunny ? '-13 -20 26 22' : '-10 -14 20 16'
      const bw = art.w * k * 1.35, bh = art.h * k * 1.35
      const flies: Promise<void>[] = []
      for (let i = 0; i < (sunny ? 2 : 3); i++) {
        const fromLeft = i % 2 === 1
        const sx = fromLeft ? -bw : W2 + bw, sy = clamp(q.y - 120 + i * 40, 70, (root.current?.clientHeight ?? 600) - 80)
        const P = (ox: number, oy: number) => [q.x + ox - sx, q.y + oy - sy]
        const pts = [P(22, -6), P(-22, -16), P(14, -26), P(-8, 0)]
        const face = (dir: number) => `scaleX(${dir})`
        const into = fromLeft ? 1 : -1
        const T = sunny ? 5200 : 4600
        const tr = (xy: number[], f: number) => `translate(${xy[0].toFixed(1)}px,${xy[1].toFixed(1)}px) ${face(f)}`
        const out = fromLeft ? [W2 + 60 - sx, -140] : [-60 - sx, -140]
        flies.push(spawn({ x: sx, y: sy, w: bw, h: bh, svg: art.svg, vb, cls: sunny ? 'gl-flap gl-visit' : 'gl-buzz gl-visit',
          kf: [
            { transform: tr([0, 0], into), easing: 'cubic-bezier(.3,.5,.4,1)' },
            { transform: tr(pts[0], into), offset: 0.26, easing: 'ease-in-out' },
            { transform: tr(pts[1], into), offset: 0.4, easing: 'ease-in-out' },
            { transform: tr(pts[1], -into), offset: 0.45, easing: 'ease-in-out' },
            { transform: tr(pts[2], -into), offset: 0.58, easing: 'ease-in-out' },
            { transform: tr(pts[2], into), offset: 0.63, easing: 'ease-in-out' },
            { transform: tr(pts[3], into), offset: 0.76, easing: 'cubic-bezier(.5,0,.7,.4)' },
            { transform: tr([out[0], pts[3][1] + out[1]], fromLeft ? 1 : -1), opacity: 1, offset: 0.97 },
            { transform: tr([out[0], pts[3][1] + out[1]], fromLeft ? 1 : -1), opacity: 0 },
          ], opt: { duration: T, delay: i * 280 } }))
      }
      await Promise.all(flies)
      return
    }
  }, [flash, mark, panTo, plantAt, reduced, spawn, spotlight, still, toPx, until, view]) // eslint-disable-line react-hooks/exhaustive-deps

/* ------------------------------------------------------------------ the event runner */
  /** Take a reaction off the queue (tasks and lessons: all of that kind at once) and mark it played. */
  const take = useCallback((e: GardenEvent) => {
    const group = e.k === 'task' || e.k === 'module' ? reacts.current.filter((x) => x.k === e.k) : [e]
    reacts.current = reacts.current.filter((x) => !group.includes(x))
    propsRef.current.onReacted?.(group.map((x) => x.id))
    return group
  }, [])
  const run = useCallback(async () => {
    if (running.current) return
    running.current = true
    while (queue.current.length || reacts.current.length) {
      if (!queue.current.length) {
        // Reactions play after the garden's own changes (the plant, the level) have landed, one
        // kind at a time: several tasks or lessons at once make one visit.
        await sleep(500)
        if (queue.current.length) continue
        // Wait while a reward card is open, or while the garden is hidden (nothing plays unseen).
        while (rewardOpen.current || pausedRef.current) await sleep(250)
        const e = reacts.current[0]
        if (!e) continue
        // A level or a new plant plays once the garden shows it. The garden's own changes come
        // through the queue, so a wait gives way to the queue (else the plant never lands).
        const shown = () => (e.k === 'level' || e.k === 'plant' ? dispRef.current.level >= (e.level ?? 0) : true)
          && (e.k !== 'plant' || dispRef.current.plants.some((p) => p.category === e.cat))
        for (const end = Date.now() + 20000; !shown() && !queue.current.length && Date.now() < end;) await sleep(200)
        if (queue.current.length) continue
        const group = take(e)
        await playReaction(group[0], group.length)
        continue
      }
      const { evs, target } = queue.current.shift()!
      for (const e of evs) {
        while (rewardOpen.current) await sleep(250)
        const d = dispRef.current
        if (e.t === 'lesson') {
          const j = jarPx(); sparkle(j.x, j.y - 10)
          // Stage 13: the owl comes to see (its line says the lesson was passed).
          const owl = reacts.current.find((x) => x.k === 'module')
          if (owl) { const g = take(owl); await playReaction(g[0], g.length) } else {
            flash('Lesson passed. More credits for your jar')
            if (sounds) chime(880)
            await sleep(500)
          }
        } else if (e.t === 'credits') {
          // Stage 13: a finch brings the first seed for an approved task, then the rest pour in.
          const finch = reacts.current.find((x) => x.k === 'task')
          if (finch) { const g = take(finch); await playReaction(g[0], g.length) }
          const j = jarPx(), n = Math.min(8, e.n)
          void spawn({ x: j.x + 14, y: j.y - 34, w: 60, h: 24, text: `+${e.n}`, cls: 'gl-plus', kf: [{ transform: 'translateY(0)', opacity: 0 }, { transform: 'translateY(-14px)', opacity: 1, offset: 0.25 }, { transform: 'translateY(-34px)', opacity: 0 }], opt: { duration: 1400, easing: 'ease-out' } })
          const drops: Promise<void>[] = []
          for (let i = 0; i < n; i++) {
            drops.push(spawn({ x: j.x + (i % 3 - 1) * 8, y: j.y - 70, w: 12, h: 9, svg: A.SEED_SVG, vb: '-6 -4.5 12 9',
              kf: [{ transform: 'translateY(0) rotate(0)', opacity: 0 }, { opacity: 1, offset: 0.15 }, { transform: `translateY(78px) rotate(${200 + i * 40}deg)`, opacity: 1, offset: 0.9 }, { transform: `translateY(82px) rotate(${220 + i * 40}deg)`, opacity: 0 }],
              opt: { duration: 700, easing: 'cubic-bezier(.5,0,.9,.6)', delay: i * 90 } }))
          }
          if (sounds) for (let i = 0; i < n; i++) setTimeout(() => chime(700 + i * 40, 0.12), 560 + i * 90)
          await Promise.all(drops)
          setDisp((x) => ({ ...x, credits: target.credits }))
          setSay(`${plural(e.n, 'credit')} in the jar: ${target.credits} of ${target.z} to Milestone ${target.level + 1}.`)
        } else if (e.t === 'full') {
          setDisp((x) => ({ ...x, credits: target.credits, pending: true }))
          flash(`Milestone ${target.level + 1} reached — waiting for ${target.parent}`)
          if (sounds) chime(990, 0.5)
          await sleep(900)
        } else if (e.t === 'approve') {
          const first = e.cats[0] ? plantAt(target, e.cats[0]) : null
          if (first) await panTo(first.x)
          setJarTip(true)
          if (sounds) chime(520, 0.4)
          await sleep(450)
          const j = jarPx()
          await Promise.all(e.cats.map((c, i) => {
            const p = plantAt(target, c)!, to = toPx(p.x, p.y - 8)
            const dx = to.x - j.x, dy = to.y - j.y
            return spawn({ x: j.x, y: j.y, w: 18, h: 13, svg: A.SEED_SVG, vb: '-6 -4.5 12 9',
              kf: [{ transform: 'translate(0,0) scale(1)' }, { transform: `translate(${dx * 0.5}px,${Math.min(dy, 0) - 90}px) scale(1.6) rotate(240deg)`, offset: 0.5 }, { transform: `translate(${dx}px,${dy}px) scale(1) rotate(480deg)` }],
              opt: { duration: 950, easing: 'cubic-bezier(.3,.6,.4,1)', delay: i * 160 } })
          }))
          setJarTip(false)
          setDisp((x) => ({ ...x, plants: target.plants, level: target.level, credits: target.credits, pending: target.pending, z: target.z }))
          mark(setGrow, e.cats)
          // The level's visitor flies in with the new plants.
          const newVis = VISITORS.filter((v) => v.level > d.level && v.level <= target.level && !arrived.current.has(v.id))
          newVis.forEach((v) => arrived.current.add(v.id))
          if (newVis.length) mark(setEntering, newVis.map((v) => `vi-${v.id}`), 2200)
          if (e.bed) mark(setEntering, [`bed-${M.openBeds(target).slice(-1)[0].id}`], 1800)
          for (const c of e.cats) { const p = plantAt(target, c)!, q = toPx(p.x, p.top); burst(q.x, q.y, 14) }
          if (sounds) { chime(660); setTimeout(() => chime(880), 140); setTimeout(() => chime(1100, 0.5), 280) }
          const names = e.cats.map((c) => target.plants.find((p) => p.category === c)!.title).join(' and ')
          const lead = e.cats.find((c) => !d.plants.some((p) => p.category === c)) ?? e.cats[0]
          const lp = lead ? plantAt(target, lead) : null
          if (lead && lp) spotlight(lp, spotLine(lead, !d.plants.some((p) => p.category === lead)))
          setToast(`Milestone ${target.level}!${names ? '' : ` ${APPROVED_WAITING}.`}${e.bed ? ' A new garden bed opened.' : ''}`)
          setSay(`Milestone ${target.level}! ${names ? `Your milestone was planted in ${names}` : APPROVED_WAITING}.${e.bed ? ' A new garden bed opened.' : ''}`)
          await sleep(2200)
        } else if (e.t === 'fill') {
          const p = plantAt({ ...d, plants: target.plants, level: target.level }, e.w.category)
          if (p) await panTo(Math.min(p.x, M.TRAY[0]))
          const from = toPx(M.TRAY[0] - 10, M.TRAY[1] - 34)
          setDisp((x) => ({ ...x, waiting: x.waiting.filter((w) => w.id !== e.w.id) }))
          if (p) {
            const to = toPx(p.x, p.y)
            const dx = to.x - from.x, dy = to.y - from.y, k = geoRef.current.s * 1.3
            await spawn({ x: from.x, y: from.y, w: 30 * k, h: 30 * k, svg: A.POT_SVG, vb: '-12 -28 24 30',
              kf: [{ transform: 'translate(0,0)' }, { transform: `translate(${dx * 0.5}px,${Math.min(dy, 0) - 60}px) rotate(-8deg)`, offset: 0.5 }, { transform: `translate(${dx}px,${dy}px)`, opacity: 1, offset: 0.92 }, { transform: `translate(${dx}px,${dy}px) scale(.6)`, opacity: 0 }],
              opt: { duration: 1100, easing: 'ease-in-out' } })
          }
          setDisp((x) => ({ ...x, plants: target.plants }))
          const after = target.plants.find((q) => q.category === e.w.category)
          // Stage 13: with reactions on, the planting moment (sprout, bees, "Alex planted …") follows.
          const reacting = !!propsRef.current.reactions
          if (!reacting) mark(setGrow, [e.w.category])
          if (p && !reacting) { const q = toPx(p.x, p.top); sparkle(q.x, q.y); spotlight(p, spotLine(e.w.category, !d.plants.some((q2) => q2.category === e.w.category))) }
          if (sounds) chime(784, 0.35)
          setSay(after ? `${e.w.title} arrived — your ${A.SPECIES[e.w.category].name.toLowerCase()} is ${STAGE_IS[M.visualStage(after)]} now` : `${e.w.title} was planted`)
          await sleep(2000)
        } else if (e.t === 'water') {
          const cats = target.steady.filter((c) => target.plants.some((p) => p.category === c))
          flash(`Steady plan day: ${money(target.steadyAmount)} added — watering ${cats.map((c) => target.plants.find((p) => p.category === c)!.title).join(' and ')}`)
          for (const c of cats) {
            const p = plantAt(target, c)
            if (!p) continue
            await panTo(p.x)
            const q = toPx(p.x + 34, p.top - 4), k = geoRef.current.s * 2.4
            const can = spawn({ x: q.x, y: q.y, w: 48 * k, h: 36 * k, svg: A.CAN_SVG, vb: '-18 -36 52 38',
              kf: [{ transform: 'translate(30px,-30px) rotate(0)', opacity: 0 }, { transform: 'translate(0,0) rotate(0)', opacity: 1, offset: 0.25 }, { transform: 'translate(0,0) rotate(-35deg)', offset: 0.45 }, { transform: 'translate(0,0) rotate(-35deg)', offset: 0.8 }, { transform: 'translate(20px,-20px) rotate(0)', opacity: 0 }],
              opt: { duration: 1800, easing: 'ease-in-out' } })
            for (let i = 0; i < 14; i++) void spawn({ x: q.x - 24 * k + (i % 5) * 6, y: q.y - 4, w: 7, h: 11, svg: '<path d="M2.5 0Q5 4 5 5.5A2.5 2.5 0 0 1 0 5.5Q0 4 2.5 0Z" fill="#6cc3e6"/>', vb: '0 0 5 8',
              kf: [{ transform: 'translateY(0)', opacity: 0 }, { opacity: 1, offset: 0.2 }, { transform: `translateY(${40 * k}px)`, opacity: 0 }], opt: { duration: 650, delay: 700 + i * 60, easing: 'ease-in' } })
            await can
            mark(setGrow, [c], 900)
          }
          setDisp((x) => ({ ...x, steadyTick: target.steadyTick }))
        } else if (e.t === 'course') {
          const decor = M.DECOR.find((x) => x.has(target) && !x.has(d) )
          const cr = M.CREATURES.find((c) => c.course === e.course)
          setDisp((x) => ({ ...x, features: [...new Set([...x.features, e.course])] }))
          const keys = [cr ? `cr-${cr.id}` : '', decor ? `de-${decor.id}` : ''].filter(Boolean)
          mark(setEntering, keys, 2200)
          const spot = decor ? M.decorPlaces(target).find((x) => x.d.id === decor.id)?.spot : null
          if (spot) { await panTo(spot.x); const q = toPx(spot.x, spot.y - 20); setTimeout(() => sparkle(q.x, q.y), 350) }
          if (sounds) { chime(700); setTimeout(() => chime(940, 0.4), 160) }
          flash(`Course finished: ${COURSES[e.course - 1].title}${decor ? ` — a ${decor.name.toLowerCase()} appeared` : ''}${cr ? `${decor ? ' and' : ' —'} ${cr.night ? 'a possum visits at night' : `a ${cr.name.toLowerCase()} moved in`}` : ''}.`)
          await sleep(1600)
        } else if (e.t === 'note') {
          setDisp((x) => ({ ...x, notes: target.notes }))
          mark(setEntering, ['note'], 1800)
          await panTo(M.NOTE_AT[0])
          flash(`New note from ${target.parent} — tap the wooden sign`)
          await sleep(900)
        }
      }
      setDisp(target)
    }
    running.current = false
  }, [burst, flash, mark, panTo, plantAt, playReaction, sounds, sparkle, spawn, spotlight, take, toPx, until])

  const early = useRef(new Map<A.Cat, number>())
  useLayoutEffect(() => {
    const prev = last.current
    last.current = model
    if (prev === model) return
    const evs = diff(prev, model, early.current)
    if (!evs.length) { if (!running.current) setDisp(model); else queue.current.push({ evs: [], target: model }); return }
    if (reduced) {
      // Reduced motion: no movement. New things fade in and the change is read out.
      setDisp(model)
      const keys: string[] = []
      for (const e of evs) {
        if (e.t === 'course') { const cr = M.CREATURES.find((c) => c.course === e.course); if (cr) keys.push(`cr-${cr.id}`); M.DECOR.filter((x) => x.has(model) && !x.has(prev)).forEach((x) => keys.push(`de-${x.id}`)) }
        if (e.t === 'note') keys.push('note')
        if (e.t === 'approve') { keys.push(...e.cats.map((c) => `pl-${c}`)); if (e.bed) keys.push(`bed-${M.openBeds(model).slice(-1)[0].id}`) }
        if (e.t === 'fill') keys.push(`pl-${e.w.category}`)
      }
      mark(setEntering, keys, 900)
      const e = evs[evs.length - 1]
      flash(e.t === 'credits' ? `${plural(e.n, 'credit')} in the jar: ${model.credits} of ${model.z} to Milestone ${model.level + 1}.`
        : e.t === 'full' ? `Milestone ${model.level + 1} reached — waiting for ${model.parent}`
        : e.t === 'approve' ? `Milestone ${model.level}! ${e.cats[0] ? spotLine(e.cats[0], !prev.plants.some((p) => p.category === e.cats[0])) : `${APPROVED_WAITING}.`}` : e.t === 'fill' ? `${e.w.title} arrived. ${spotLine(e.w.category, !prev.plants.some((p) => p.category === e.w.category))}`
        : e.t === 'water' ? `Steady plan day: ${money(model.steadyAmount)} added.` : e.t === 'course' ? `Course finished: ${COURSES[e.course - 1].title}.`
        : e.t === 'lesson' ? 'Lesson passed. More credits for your jar' : `New note from ${model.parent}`)
      return
    }
    // Keep what the animation will reveal; everything else (weather, name, layout) changes now.
    const d = dispRef.current
    setDisp({ ...model, plants: d.plants, level: d.level, credits: d.credits, pending: d.pending, waiting: d.waiting, features: d.features, notes: d.notes, steadyTick: d.steadyTick, z: d.z })
    queue.current.push({ evs, target: model })
    void run()
  }, [model, reduced, run, flash, mark])

  // Stage 13: queue each new reaction once (it is marked as played when it starts).
  useEffect(() => {
    if (readOnly || arrange) return
    const fresh = (props.reactions ?? []).filter((e) => !knownReacts.current.has(e.id))
    if (!fresh.length) return
    fresh.forEach((e) => knownReacts.current.add(e.id))
    reacts.current.push(...fresh)
    void run()
  }, [props.reactions, readOnly, arrange, run])

  /* ambient life: a galah crosses the sky or a bee crosses the lawn now and then (they never take taps) */
  useEffect(() => {
    if (reduced || paused) return
    let t = 0
    const next = () => {
      t = window.setTimeout(() => {
        const g = geoRef.current, w = root.current?.clientWidth ?? 375
        const k = g.s * 1.2, bird = Math.random() < 0.6
        const skyY = clamp(g.top + (120 + Math.random() * 80) * g.s, 70, g.top + 220 * g.s)
        // Stage 13: smoother flight — each leg eases into the next (a gentle rise and dip, a slight
        // bank), and the bee turns round (an eased flip) when it changes direction.
        if (bird) void spawn({ x: -50, y: skyY, w: 40 * k, h: 26 * k, cls: 'gl-flap', svg: A.CREATURE_SVG.galah.svg, vb: '-20 -24 40 26',
          kf: [
            { transform: 'translate(0,0) rotate(-4deg)', easing: 'cubic-bezier(.45,.05,.55,.95)' },
            { transform: `translate(${w * 0.28}px,-16px) rotate(-1deg)`, offset: 0.27, easing: 'cubic-bezier(.45,.05,.55,.95)' },
            { transform: `translate(${w * 0.55}px,-4px) rotate(2deg)`, offset: 0.52, easing: 'cubic-bezier(.45,.05,.55,.95)' },
            { transform: `translate(${w * 0.8}px,-18px) rotate(-2deg)`, offset: 0.76, easing: 'cubic-bezier(.45,.05,.55,.95)' },
            { transform: `translate(${w + 100}px,2px) rotate(3deg)` },
          ], opt: { duration: 7600 } })
        else void spawn({ x: w + 20, y: g.top + (430 + Math.random() * 60) * g.s, w: 20 * k, h: 16 * k, cls: 'gl-buzz', svg: A.CREATURE_SVG.bee.svg, vb: '-10 -14 20 16',
          kf: [
            { transform: 'translate(0,0) scaleX(-1)', easing: 'ease-in-out' },
            { transform: `translate(${-w * 0.32}px,-20px) scaleX(-1)`, offset: 0.3, easing: 'ease-in-out' },
            { transform: `translate(${-w * 0.36}px,-12px) scaleX(1)`, offset: 0.38, easing: 'ease-in-out' },
            { transform: `translate(${-w * 0.24}px,6px) scaleX(1)`, offset: 0.48, easing: 'ease-in-out' },
            { transform: `translate(${-w * 0.27}px,10px) scaleX(-1)`, offset: 0.56, easing: 'ease-in-out' },
            { transform: `translate(${-w * 0.62}px,14px) scaleX(-1)`, offset: 0.78, easing: 'ease-in-out' },
            { transform: `translate(${-w - 60}px,-10px) scaleX(-1)` },
          ], opt: { duration: 7000 } })
        next()
      }, 9000 + Math.random() * 16000)
    }
    next()
    return () => clearTimeout(t)
  }, [reduced, paused, spawn])

  /* ------------------------------------------------------------------ what to draw */
  const m = disp
  const night = time === 'night' || time === 'evening'
  const fence: A.Fence = m.fence ?? 'rustic'
  const sRound = Math.round(s * 100) / 100
  const scene: Scene = useMemo(() => buildScene(m, night, sRound), [m, night, sRound])
  const sky = A.skyColours(time, m.weather)
  const sun = A.SUN_AT[time]
  const showSun = !night && m.weather !== 'cloud' && m.weather !== 'rain'
  const cloudN = m.weather === 'rain' ? 6 : m.weather === 'cloud' ? 5 : m.weather === 'part' ? 3 : 2
  const cloudCol = m.weather === 'rain' ? '#9aa6b1' : m.weather === 'cloud' ? '#c3ccd4' : '#ffffff'
  const plantSel = sheet?.k === 'plant' ? m.plants.find((p) => p.category === sheet.cat) : null
  const pctNext = Math.min(1, m.credits / m.z)
  const skyH = Math.max(top + M.LAWN * s, ins.top + 40)

  // Static scene art (drawn once per change of fence, lights, stones or width).
  const groundSvg = useMemo(() => {
    let g = `<defs><linearGradient id="${pre}-lawn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7cc46c"/><stop offset=".5" stop-color="#5fae5a"/><stop offset="1" stop-color="#4b9a4a"/></linearGradient>` +
      `<pattern id="${pre}-tex" width="26" height="20" patternUnits="userSpaceOnUse"><path d="M3 15l1-5M7 17l1.5-6M15 9l1-4M19 12l1.2-5M22 18l.8-4" stroke="#3f8a3c" stroke-width="1.2" opacity=".55"/><circle cx="11" cy="4" r=".9" fill="#a6dc8f"/></pattern></defs>`
    g += A.lawnSVG(wv, M.H, M.LAWN, -ox).replace(/gx-lawn/g, `${pre}-lawn`).replace(/gx-tex/g, `${pre}-tex`)
    g += A.fenceSVG(fence, wv, M.FENCE_Y, 40, 116, -ox).replace(/gx-lawn/g, `${pre}-lawn`)
    if (scene.lights) g += A.lightsSVG(wv, M.FENCE_Y - 30, false, -ox)
    if (scene.stones) g += A.STONES(M.STONES_AT)
    return g
  }, [pre, fence, scene.lights, scene.stones, wv, ox])
  const farW = Math.round(wv * 1.7), midW = Math.round(wv * 1.4)
  const farSvg = useMemo(() => `<defs><linearGradient id="${pre}-far" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b9dcc0"/><stop offset="1" stop-color="#93c59a"/></linearGradient></defs>` + A.farHillsSVG(farW).replace(/gx-far/g, `${pre}-far`), [pre, farW])
  const midSvg = useMemo(() => `<defs><linearGradient id="${pre}-mid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fd394"/><stop offset="1" stop-color="#7fbf74"/></linearGradient></defs>` + A.midHillsSVG(midW).replace(/gx-mid/g, `${pre}-mid`), [pre, midW])

  // One tappable thing. The artwork is depth-sorted by its base (z); the tap pad sits above all
  // artwork (3000 + z) so a tree's leaves or a creature can never cover another thing's pad.
  const item = (key: string, x: number, y: number, w: number, h: number, body: ReactNode, label: string, onClick: (() => void) | null, z?: number, extra = '', style?: CSSProperties) => {
    const min = 46 / s, minU = Math.max(60, min)
    const bw = Math.max(w, minU), bh = Math.max(h, minU)
    const zz = z ?? Math.round(y)
    const st: CSSProperties = { left: x - bw / 2, top: y - bh + 6, width: bw, height: bh, ...style }
    const pk = key.startsWith('pl-') ? key.slice(3) : ''
    // Animals move about and can be drawn bigger than their tap pad, so only the pad takes taps (a wing or
    // shadow never covers a neighbour's pad). Plants and decorations keep their painted shapes tappable.
    const cls = `gi ${/^(cr|vi|bf)-/.test(key) ? 'animal' : ''} ${extra} ${entering.has(key) ? (reduced ? 'fadein' : /^(cr|vi)-/.test(key) ? 'enter-fly' : 'enter-pop') : ''} ${pk && grow.has(pk) ? (reduced ? 'fadein' : 'grew') : pk && sprout.has(pk) ? (reduced ? 'fadein' : 'sprout') : pk && cheer.has(pk) && !reduced ? 'cheer' : ''}`
    const pad = Math.min(minU, Math.max(w, h))
    const inner = <><span className="gi-hit" style={{ width: Math.max(pad, min), height: Math.max(Math.min(h, pad), min), zIndex: 3000 + zz }} />{body && <span className="gi-art" style={{ width: w, height: h, zIndex: zz }}>{body}</span>}</>
    return onClick
      ? <button key={key} type="button" className={cls} style={st} aria-label={label} onClick={onClick} data-k={key}>{inner}</button>
      : <div key={key} className={cls} style={st} role="img" aria-label={label} data-k={key}>{inner}</div>
  }

  const open = (sh: Sheet) => { if (!arrange) setSheet(sh) }
  /** Tap an animal: a different money fact each time. */
  const openAnimal = (id: string) => open({ k: 'creature', id, fact: nextFact(props.factKey ?? pre) })
  const plantsEls = scene.plants.map(({ p, x, y, w, h, vs }, i) => {
    const sp = A.SPECIES[p.category], kind = sp.kind
    return item(`pl-${p.category}`, x, y, w, h,
      <span className={`sway ${kind === 'grass' || kind === 'strap' ? 'soft' : kind === 'tree' || kind === 'fern' ? 'tree' : ''}`} style={{ animationDelay: `-${(i * 1.7).toFixed(1)}s` }}>
        <Svg svg={A.plantSVG(p.category, vs)} w={w} h={h} vb={`${-w / 2} ${-h + 6} ${w} ${h}`} />
      </span>,
      `${sp.name}, ${p.title}, ${A.STAGE_NAMES[vs].toLowerCase()}. Details`, () => open({ k: 'plant', cat: p.category }))
  })
  const creatureEls = scene.creatures.map((c) => {
    const art = A.CREATURE_SVG[c.id]
    if (c.id === 'bee') return item('cr-bee', c.x, c.y, 60, 50, <span className="bees">{[0, 1, 2].map((k) => <span key={k} className="bee" style={{ animationDelay: `-${k * 1.3}s` }}><Svg svg={art.svg} w={20} h={16} vb="-10 -14 20 16" /></span>)}</span>,
      'Bees. Hear a money fact', () => openAnimal('bee'), 900)
    return item(`cr-${c.id}`, c.x, c.y, art.w, art.h, <span className={`idle ${c.id}`}><Svg svg={art.svg} w={art.w} h={art.h} vb={`${-art.w / 2} ${-art.h + 4} ${art.w} ${art.h}`} /></span>,
      `${c.name}. Hear a money fact`, () => openAnimal(c.id), c.y < 400 ? 380 : undefined)
  })
  // Stage 13: the native animals earned with each level.
  const visitorEls = scene.visitors.map((c) => {
    const art = A.VISITOR_SVG[c.id]
    return item(`vi-${c.id}`, c.x, c.y, art.w, art.h, <span className={`idle v-${c.id}`}><Svg svg={art.svg} w={art.w} h={art.h} vb={`${-art.w / 2} ${-art.h + 4} ${art.w} ${art.h}`} /></span>,
      `${c.name}. Hear a money fact`, () => openAnimal(c.id), c.y < 400 ? 380 : undefined)
  })
  // Butterflies flutter inside their own small patch of sky; the tap pad stays put.
  const bfEls = scene.butterflies.map((b, i) => item(`bf-${i}`, b.x, b.y, 26, 22,
    <span className="flutter" style={{ animationDelay: `-${i * 2.3}s` }}><span className="wings"><Svg svg={A.CREATURE_SVG.butterfly.svg} w={26} h={22} vb="-13 -20 26 22" /></span></span>,
    'Butterfly. Hear a money fact', () => openAnimal('butterfly'), 950))
  const arranging = !!arrange && !readOnly
  const decorEls = scene.decor.map(({ d, spot }) => {
    const art = A.DECOR_SVG[d.id]
    return item(`de-${d.id}`, spot.x, spot.y, art.w, art.h, <Svg svg={art.svg} w={art.w} h={art.h} vb={`${-art.w / 2} ${-art.h + 4} ${art.w} ${art.h}`} />,
      arranging ? `${d.name}, ${spot.name}. ${picked === d.id ? 'Selected — now choose a spot' : 'Select to move'}` : `${d.name}. What unlocked it`,
      () => (arranging ? setPicked(picked === d.id ? null : d.id) : open({ k: 'decor', id: d.id })), undefined, `${arranging ? 'movable' : ''} ${picked === d.id ? 'picked' : ''}`)
  })
  const spotEls = arranging && picked ? M.SPOTS.filter((sp) => sp.size === M.DECOR.find((x) => x.id === picked)!.size).map((sp) => {
    const here = scene.decor.find((x) => x.spot.id === sp.id)
    return <button key={sp.id} type="button" className={`gl-spot ${sp.size}`} style={{ left: sp.x - 34, top: sp.y - 30 }} onClick={() => moveTo(picked, sp.id)}
      aria-label={here ? (here.d.id === picked ? `${sp.name}: here now` : `Move to ${sp.name} (swap with ${here.d.name.toLowerCase()})`) : `Move to ${sp.name}`}><span aria-hidden="true">{here?.d.id === picked ? '✓' : '+'}</span></button>
  }) : null
  function moveTo(id: string, spotId: string) {
    const cur = M.decorPlaces(m)
    const mine = cur.find((x) => x.d.id === id), other = cur.find((x) => x.spot.id === spotId)
    const lay: Record<string, string> = Object.fromEntries(cur.map((x) => [x.d.id, x.spot.id]))
    lay[id] = spotId
    if (other && mine && other.d.id !== id) lay[other.d.id] = mine.spot.id
    props.onLayout?.(lay)
    setPicked(null)
    setSay(`${M.DECOR.find((x) => x.id === id)!.name} moved to ${M.SPOTS.find((x) => x.id === spotId)!.name}.`)
  }

  // Pointer: drag a decoration in Arrange; otherwise a mouse drag pans the garden (touch pans natively).
  const drag = useRef<{ id: string; x0: number; y0: number; el: HTMLElement; moved: boolean } | null>(null)
  // Stage 12 tour: bring a spot of the garden into view (e.g. the sign when it has scrolled away).
  useEffect(() => {
    const on = (e: Event) => { const d = (e as CustomEvent).detail as { name?: string; x?: number }; if (d?.name === 'garden-pan' && Number.isFinite(d.x)) void panTo(Number(d.x)) }
    window.addEventListener('tour', on)
    return () => window.removeEventListener('tour', on)
  }, [panTo])
  const pan = useRef<{ x0: number; sl: number; moved: boolean; id: number } | null>(null)
  const swallow = useRef(false)
  const onDown = (e: React.PointerEvent) => {
    if (arranging) {
      const el = (e.target as HTMLElement).closest('.gi.movable') as HTMLElement | null
      if (el) drag.current = { id: el.dataset.k!.slice(3), x0: e.clientX, y0: e.clientY, el, moved: false }
      return
    }
    if (e.pointerType === 'mouse' && e.button === 0 && scroller.current) pan.current = { x0: e.clientX, sl: scroller.current.scrollLeft, moved: false, id: e.pointerId }
  }
  const onMove = (e: React.PointerEvent) => {
    const p = pan.current
    if (p) {
      const dx = e.clientX - p.x0
      if (!p.moved && Math.abs(dx) < 6) return
      if (!p.moved) { p.moved = true; scroller.current?.setPointerCapture?.(p.id); scroller.current?.classList.add('grabbing') }
      scroller.current!.scrollLeft = p.sl - dx
      return
    }
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x0, dy = e.clientY - d.y0
    if (!d.moved && Math.hypot(dx, dy) < 8) return
    if (!d.moved) { d.moved = true; d.el.setPointerCapture?.(e.pointerId); setPicked(d.id) }
    d.el.style.transform = `translate(${dx / s}px,${dy / s}px) scale(1.08)`
  }
  const onUp = (e: React.PointerEvent) => {
    const p = pan.current
    pan.current = null
    if (p) { if (p.moved) { swallow.current = true; setTimeout(() => { swallow.current = false }, 0); scroller.current?.classList.remove('grabbing') } return }
    const d = drag.current
    drag.current = null
    if (!d || !d.moved) return
    d.el.style.transform = ''
    const r = d.el.getBoundingClientRect(), wr = (scroller.current!.firstElementChild as HTMLElement).getBoundingClientRect()
    const wx = (r.left + r.width / 2 - wr.left) / s - ox, wy = (r.bottom - wr.top) / s - 6
    const size = M.DECOR.find((x) => x.id === d.id)!.size
    const best = M.SPOTS.filter((sp) => sp.size === size).sort((a, b) => Math.hypot(a.x - wx, a.y - wy) - Math.hypot(b.x - wx, b.y - wy))[0]
    if (best) moveTo(d.id, best.id)
    e.preventDefault()
  }
  // A mouse wheel turns the page sideways (the garden only scrolls sideways).
  const onWheel = (e: React.WheelEvent) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && scroller.current) scroller.current.scrollLeft += e.deltaY }

  const goalSay = m.goal ? `. Growing towards: ${m.goal}` : ''
  const goalLine = m.goal ? <small>Growing towards: {m.goal}</small> : null
  const bedEls = M.BEDS.map((b) => {
    const isOpen = m.level >= b.level
    const k = `bed-${b.id}`
    return (
      <div key={k} className={`gl-bed ${entering.has(k) ? (reduced ? 'fadein' : 'enter-pop') : ''}`} style={{ left: b.x - b.w / 2 - 6, top: b.y - b.w * 0.14 - 6, width: b.w + 12, height: b.w * 0.28 + 14 }} aria-hidden="true">
        <Svg svg={A.bedSVG(b.w, isOpen)} w={b.w + 12} h={b.w * 0.28 + 14} vb={`${-b.w / 2 - 6} ${-b.w * 0.14 - 6} ${b.w + 12} ${b.w * 0.28 + 14}`} />
      </div>
    )
  })
  const lockEls = scene.locks.map(({ b }) => item(`lock-${b.id}`, b.x, b.y - 4, 46, 46, <Svg svg={A.LOCK_POST_SVG} w={46} h={46} vb="-23 -46 46 48" />,
    `Garden bed: opens at Milestone ${b.level}`, () => open({ k: 'bed', level: b.level })))
  const extraEls: ReactNode[] = []
  if (scene.stones) extraEls.push(item('ex-stones', STONES_PAD[0], STONES_PAD[1], 40, 24, null, 'Stepping stones. What unlocked them', () => open({ k: 'extra', id: 'stones' }), 5, 'ghost'))
  if (scene.lights) extraEls.push(item('ex-lights', LIGHTS_PAD[0], LIGHTS_PAD[1], 40, 24, null, 'Fairy lights. What unlocked them', () => open({ k: 'extra', id: 'lights' }), 6, 'ghost'))
  const gate = <div key="gate" className="gl-gate" style={{ left: M.GATE[0] - scene.gate.w / 2, top: M.GATE[1] - scene.gate.h + 4, width: scene.gate.w, height: scene.gate.h, zIndex: 371 }} aria-hidden="true"><Svg svg={scene.gate.svg} w={scene.gate.w} h={scene.gate.h} vb={scene.gate.vb} /></div>
  const trayEl = m.waiting.length ? item('tray', M.TRAY[0], M.TRAY[1], 70, 64, <Svg svg={A.traySVG(m.waiting.length)} w={70} h={64} vb="-35 -60 70 64" />,
    `Seedling tray: ${m.waiting.map((w) => `${w.title} ${money(w.amount)}, ${marketOpen ? 'planting now' : `ready to plant when the market opens ${dayTime(w.opensAt)}, in ${countdown(w.opensAt - now)}`}`).join('; ')}. Details`, () => open({ k: 'tray' }), 373) : null
  const noteEl = m.notes.length ? item('note', M.NOTE_AT[0], M.NOTE_AT[1], 44, 54, <Svg svg={A.NOTE_SVG} w={44} h={54} vb="-22 -52 44 54" />,
    `Note from ${m.parent}: ${m.notes[m.notes.length - 1].text}${readOnly ? '' : '. React'}`, () => open({ k: 'note', id: m.notes[m.notes.length - 1].id }), 400) : null

  const label = `${m.name}${readOnly ? ' (read-only)' : ''}`
  const description = describeScene(m, scene, time, marketOpen, dayTime)
  const canPan = wv * s > geo.availW + 4
  const panBy = (dir: number) => scroller.current?.scrollBy({ left: dir * geo.availW * 0.6, behavior: reduced ? 'auto' : 'smooth' })

  const jar = !arranging && (
    <button ref={jarRef} type="button" className={`gl-jar ${m.pending ? 'full' : ''} ${jarTip ? 'tip' : ''} ${paused ? 'paused' : ''}`} onClick={() => open({ k: 'jar' })} id={`${pre}-jar`}
      aria-label={m.pending ? `Milestone ${m.level + 1} reached waiting for ${m.parent}. Your seed jar is full` : `${m.credits} of ${m.z} to Milestone ${m.level + 1}. Your seed jar`}>
      <span className="jar-art"><Svg svg={A.jarSVG(m.pending ? 1 : pctNext, m.pending)} w={70} h={95} vb="0 0 70 95" /></span>
      <span className="jar-lbl" aria-hidden="true">{m.pending ? <><b>Milestone {m.level + 1} reached</b>{' '}<span>waiting for {m.parent}</span></> : <><b>{m.credits} of {m.z}</b>{' '}<span>to Milestone {m.level + 1}</span></>}</span>
    </button>
  )

  return (
    <section ref={root} className={`gl t-${time} w-${m.weather} ${reduced ? 'rm' : ''} ${paused ? 'paused' : ''} ${arranging ? 'arranging' : ''}`}
      aria-label={label} aria-describedby={descId} style={{ ['--gw' as string]: `${size.w}px` }} data-s={s.toFixed(3)}>
      {/* Read first: what the garden looks like, before any of its buttons. */}
      <p id={descId} className="sr-only" data-desc="">{description}</p>
      <div className="gl-sky" style={{ background: `linear-gradient(180deg, ${sky[0]}, ${sky[1]} ${Math.round(clamp(skyH / size.h, 0.3, 0.9) * 100)}%)` }} aria-hidden="true">
        {m.weather === 'rainbow' && !night && <div className="rainbow" style={{ height: skyH * 0.55 }} dangerouslySetInnerHTML={{ __html: A.RAINBOW_SVG }} />}
        {showSun && <div className="sun" style={{ left: `${sun[0] * 100}%`, top: Math.max(ins.top + 30, sun[1] * skyH * 0.75) }}>{(m.weather === 'sun' || m.weather === 'rainbow') && <span className="rays" />}<span className={`disc ${time}`} /></div>}
        {night && <div className="moon" style={{ left: `${A.SUN_AT[time][0] * 100}%`, top: Math.max(ins.top + 30, A.SUN_AT[time][1] * skyH * 0.75) }}><span /></div>}
        <div className="clouds" style={{ height: skyH }}>{Array.from({ length: cloudN }, (_, i) => <span key={i} className="cloud" style={{ top: `${6 + ((i * 13) % 34)}%`, width: 90 + ((i * 47) % 70), height: 38 + ((i * 17) % 24), animationDuration: `${70 + i * 17}s`, animationDelay: `-${i * 23}s`, opacity: night ? 0.5 : 0.95 }} dangerouslySetInnerHTML={{ __html: A.CLOUD_SVG(night ? '#7f879f' : cloudCol) }} />)}</div>
      </div>
      <div className="gl-under" style={{ top: top + (M.LAWN + 40) * s, background: `linear-gradient(${A.TINT[time]}, ${A.TINT[time]}), linear-gradient(#5fae5a, #4b9a4a 40%)` }} aria-hidden="true" />

      <div ref={scroller} className="gl-scroll" style={{ left: ins.left, right: ins.right }} onScroll={scrolled} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onWheel={onWheel}
        onClickCapture={(e) => { if (swallow.current) { e.stopPropagation(); e.preventDefault(); swallow.current = false } }}
        onClick={(e) => { if (!arranging && !(e.target as Element).closest('button') && (e.clientY - root.current!.getBoundingClientRect().top - top) / s < M.LAWN - 60) open({ k: 'weather' }) }}>
        <div className="gl-world" style={{ width: wv * s, height: M.H * s, marginTop: top }}>
          <div className="gl-layers" style={{ width: wv, transform: `scale(${s})` }}>
            <div ref={far} className="gl-par" aria-hidden="true"><Svg svg={farSvg} w={farW} h={M.H} vb={`0 0 ${farW} ${M.H}`} style={{ width: farW, height: M.H }} /></div>
            <div ref={mid} className="gl-par" aria-hidden="true"><Svg svg={midSvg} w={midW} h={M.H} vb={`0 0 ${midW} ${M.H}`} style={{ width: midW, height: M.H }} /></div>
            <div className="gl-ground" style={{ width: wv }} aria-hidden="true"><Svg svg={groundSvg} w={wv} h={M.H} vb={`${-ox} 0 ${wv} ${M.H}`} /></div>
            <div className="gl-items" style={{ left: ox }}>
              {bedEls}{gate}
              {inGardenOrder([...lockEls, ...extraEls, ...decorEls, ...plantsEls, trayEl, noteEl, ...creatureEls, ...visitorEls, ...bfEls])}{spotEls}
              {night && scene.lights && <div className="gl-glow" aria-hidden="true"><Svg svg={A.lightsSVG(M.W, M.FENCE_Y - 30, true)} w={M.W} h={M.H} vb={`0 0 ${M.W} ${M.H}`} /></div>}
            </div>
            <div className="gl-tint" style={{ width: wv, background: A.TINT[time] }} aria-hidden="true" />
            <div ref={fore} className="gl-fore" style={{ width: wv * 1.2 + 60 }} aria-hidden="true">{Array.from({ length: Math.ceil((wv * 1.2 + 60) / 46) }, (_, i) => <span key={i} className="tuft" style={{ left: i * 46 - 20, animationDelay: `-${(i % 16) * 0.7}s` }}><Svg svg={A.tuftSVG(i % 16)} w={36} h={34} vb="-18 -32 36 34" /></span>)}</div>
          </div>
        </div>
      </div>

      <Ambient w={size.w} h={size.h} rain={m.weather === 'rain'} time={time} paused={paused} reduced={!!reduced} skyBottom={skyH} lawnTop={top + M.LAWN * s} />
      <div ref={labelsRef} className="gl-labels">
        {readOnly
          ? <div className="gl-lbl gate" data-x={M.GATE[0]} data-y={GATE_LABEL_Y} role="img" aria-label={`Garden sign: ${m.name}${goalSay}`}><span>{m.name}{goalLine}</span></div>
          : <button type="button" className="gl-lbl gate" data-x={M.GATE[0]} data-y={GATE_LABEL_Y} onClick={() => open({ k: 'name' })} aria-label={`Garden sign: ${m.name}${goalSay}. Change your sign`}><span>{m.name}{goalLine}</span></button>}
        {scene.locks.map(({ b }) => <div key={b.id} className="gl-lbl lock" data-x={b.x} data-y={b.y - 30} aria-hidden="true"><svg width="11" height="12" viewBox="0 0 11 12"><path d="M3 5V3.4a2.5 2.5 0 0 1 5 0V5" fill="none" stroke="currentColor" strokeWidth="1.6" /><rect x="1.2" y="5" width="8.6" height="6.4" rx="1.4" fill="currentColor" /></svg> New bed at Milestone {b.level}</div>)}
        {m.waiting.length > 0 && (
          <div className="gl-tag" data-x={M.TRAY[0]} data-y={M.TRAY[1] - 68} data-lean="0.6" aria-hidden="true">
            <b>{m.waiting.length === 1 ? m.waiting[0].title : `${m.waiting.length} orders`}</b>
            <span>{marketOpen ? 'planting now' : `ready to plant ${dayTime(m.waiting[0].opensAt)}`}</span>
            {!marketOpen && <span className="cd">{countdown(m.waiting[0].opensAt - now)}</span>}
          </div>
        )}
      </div>
      <div className="gl-fx" aria-hidden="true">{fx.map((f) => <FxEl key={f.id} f={f} />)}</div>

      {/* floating: weather, pan arrows, toast (the host adds the rest) */}
      <button type="button" className="gl-wx" style={{ left: ins.left + 10 }} onClick={() => open({ k: 'weather' })} aria-haspopup="dialog" aria-label={`Weather: ${M.WEATHER_WORDS[m.weather].name} this month${m.weather === 'rain' ? ', rain is watering the garden' : ''}. What it means`}>
        <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden="true" dangerouslySetInnerHTML={{ __html: A.WX_ICON[m.weather] }} />
        <span aria-hidden="true">{M.WEATHER_WORDS[m.weather].name}{props.compactWx ? '' : m.weather === 'rain' ? ' · watering' : ' this month'}</span>
      </button>
      {canPan && !arranging && <>
        <button type="button" className="gl-hud gl-pan l" style={{ left: ins.left + 8, top: ins.top + 4 }} onClick={() => panBy(-1)} aria-label="Look left"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" stroke="currentColor" strokeWidth="2.4" fill="none" strokeLinecap="round" /></svg></button>
        <button type="button" className="gl-hud gl-pan r" style={{ right: ins.right + 8, top: ins.top + 4 }} onClick={() => panBy(1)} aria-label="Look right"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" stroke="currentColor" strokeWidth="2.4" fill="none" strokeLinecap="round" /></svg></button>
      </>}
      {props.jarHost ? (jar ? createPortal(jar, props.jarHost) : null) : jar}
      {toast && <div className="gl-toast" style={{ top: ins.top + 4, left: ins.left + 60, right: ins.right + 60 }} aria-hidden="true">{toast}</div>}
      <div className="sr-only" aria-live="polite">{say}</div>

      {arranging && <Suspense fallback={null}><div className="gl-arrange-wrap" style={{ left: ins.left + 8, right: ins.right + 8 }}><ArrangePanel m={m} fence={fence} picked={picked} count={scene.decor.length} onFence={(f) => props.onFence?.(f)} onDone={() => { setPicked(null); props.onArrange?.(false) }} /></div></Suspense>}

      {/* ------------------------------------------------------------------ sheets */}
      <GSheet open={!!plantSel} title={plantSel ? `${A.SPECIES[plantSel.category].name} · ${plantSel.title}` : ''} onClose={() => setSheet(null)}>
        {plantSel && (() => {
          const vs = M.visualStage(plantSel), nx = M.nextStage(plantSel, now), b = A.plantBox(plantSel.category, vs)
          return <>
            <div className="ps-head">
              <div className="ps-art"><Svg svg={A.plantSVG(plantSel.category, vs)} w={b.w} h={b.h} vb={`${-b.w / 2} ${-b.h + 6} ${b.w} ${b.h}`} /></div>
              <div>
                <div className="lbl">Growth stage</div>
                <b className="ps-stage">{A.STAGE_NAMES[vs]} <span className="muted">· {vs + 1} of 5</span></b>
                <div className="ps-bar" role="progressbar" aria-label={`Progress to ${vs < 4 ? A.STAGE_NAMES[vs + 1] : 'flourishing'}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(nx.frac * 100)}><span style={{ width: `${Math.round(nx.frac * 100)}%` }} /></div>
                <p className="small muted" style={{ margin: '6px 0 0' }}>{M.growText(plantSel, now)}</p>
              </div>
            </div>
            <p className="small muted">Plants grow with deposits and time held — never with price, so your garden never shrinks.</p>
            {props.why?.(plantSel.etfs)}
            {plantSel.held === false && <p className="note info" id="plant-not-held">This fund isn’t held any more. The plant stays, with everything it grew.</p>}
            <ExampleLine />
            <ul className="rows ps-rows">
              <li className="row-static"><span className="grow">Planted</span><b>{fullDate(plantSel.since)}</b></li>
              {plantSel.value != null && <li className="row-static"><span className="grow">Value now</span><b>{money(plantSel.value)}</b></li>}
              {plantSel.putIn != null && <li className="row-static"><span className="grow">Money put in</span><b>{money(plantSel.putIn)}</b></li>}
            </ul>
            {plantSel.fed && <><h3 className="h3" style={{ marginTop: 14 }}>How it was fed</h3>
              {plantSel.fedBy && <SourceSplit compact parts={plantSel.fedBy} id="plant-sources" title="How this plant's money was invested" />}
              <ul className="rows ps-rows ps-fed">{plantSel.fed.slice(0, 12).map((f, i) => <li key={i} className="row-static"><span className="grow">{f.label}<span className="muted small one">{fullDate(f.date)}</span></span><b>{money(f.amount)}</b></li>)}</ul>
              {plantSel.fed.length > 12 && <p className="small muted" style={{ margin: '6px 0 0' }}>and {plural(plantSel.fed.length - 12, 'earlier deposit')}. Every order is in Money.</p>}
              {plantSel.sold && <p className="small muted" id="plant-sold" style={{ margin: '6px 0 0' }}>{money(plantSel.sold)} of this fund was sold later, so less is held now. The plant keeps its size.</p>}</>}
            <div className="ps-actions">
              {plantSel.lesson && <button type="button" className="b wide" onClick={() => { setSheet(null); props.onLesson?.(plantSel.lesson!.id) }}>Learn about this fund</button>}
              {plantSel.etfs[0] && <button type="button" className="b pri wide" onClick={() => { setSheet(null); props.onFund?.(plantSel.etfs[0]) }}>See fund</button>}
            </div>
            <p className="hint">{plantSel.fund ?? plantSel.etfs.join(', ')}: general information, not advice.</p>
          </>
        })()}
      </GSheet>
      <GSheet open={sheet?.k === 'creature'} title={sheet?.k === 'creature' ? animalName(sheet.id) : ''} onClose={() => setSheet(null)}>
        {sheet?.k === 'creature' && (() => {
          const vis = VISITORS.find((v) => v.id === sheet.id)
          const cr = M.CREATURES.find((x) => x.id === sheet.id)
          const art = vis ? A.VISITOR_SVG[vis.id] : A.CREATURE_SVG[sheet.id]
          const name = animalName(sheet.id)
          return <>
            <div className="cr-say"><span className="cr-art"><Svg svg={art.svg} w={art.w} h={art.h} vb={`${-art.w / 2} ${-art.h + 4} ${art.w} ${art.h}`} /></span><p className="bubble" aria-live="polite"><span className="sr-only">{`The ${name.toLowerCase().replace(/^bees$/, 'bee')} says: `}</span>{sheet.fact}</p></div>
            <p className="small muted">{vis ? `Arrived at Milestone ${vis.level} — earned with your milestone.` : sheet.id === 'butterfly' ? `Butterflies visit sunny gardens with more kinds of plant — you have ${plural(m.plants.length, 'kind')}.` : cr ? `Arrived when you finished ${COURSES[cr.course - 1].title}.${cr.id === 'possum' ? ' Possums only come out at night.' : ''}` : ''}</p>
            <p className="hint">Tap any animal for another money fact. General information, not advice.</p>
          </>
        })()}
      </GSheet>
      <GSheet open={sheet?.k === 'decor' || sheet?.k === 'extra'} title={sheet?.k === 'decor' ? M.DECOR.find((d) => d.id === sheet.id)!.name : sheet?.k === 'extra' ? M.EXTRAS[sheet.id].name : ''} onClose={() => setSheet(null)}>
        {sheet?.k === 'decor' && (() => { const d = M.DECOR.find((x) => x.id === sheet.id)!; return <>
          <p>{d.name} — unlocked because {d.why}.</p>
          <p className="small muted">Decorations come from learning, badges and milestones. They're never bought.</p>
          {!readOnly && <button type="button" className="b wide" onClick={() => { setSheet(null); props.onArrange?.(true); setPicked(d.id) }}>Move it</button>}
        </> })()}
        {sheet?.k === 'extra' && <p>{M.EXTRAS[sheet.id].name} — unlocked by {M.EXTRAS[sheet.id].why}.</p>}
      </GSheet>
      <GSheet open={sheet?.k === 'bed'} title={sheet?.k === 'bed' ? `New bed at Milestone ${sheet.level}` : ''} onClose={() => setSheet(null)}>
        {sheet?.k === 'bed' && <><p>This bed opens at Milestone {sheet.level}, with room for more kinds of plant.</p><p className="small muted">Different kinds of plant are like different kinds of fund: when one has a quiet season, others can still grow. {m.level ? `You've reached Milestone ${m.level}.` : 'Your first milestone is on its way.'}</p></>}
      </GSheet>
      <GSheet open={sheet?.k === 'jar'} title="Seed jar" onClose={() => setSheet(null)}>
        {sheet?.k === 'jar' && <>
          <div className="jar-big"><Svg svg={A.jarSVG(m.pending ? 1 : pctNext, m.pending)} w={70} h={95} vb="0 0 70 95" /></div>
          <p className="center"><b>{m.pending ? `Milestone ${m.level + 1} reached` : `${m.credits} of ${m.z} credits`}</b><br /><span className="muted">{m.pending ? `Waiting for ${m.parent} to approve` : `to Milestone ${m.level + 1}`}</span></p>
          <p className="small muted">Every credit you earn from tasks, shout-outs and lessons is a seed. When the jar is full, {m.parent} approves your milestone and the jar plants {money(m.z)} in your garden. 1 credit stands for $1 of the milestone amount your parent chooses.</p>
        </>}
      </GSheet>
      <GSheet open={sheet?.k === 'weather'} title={`${M.WEATHER_WORDS[m.weather].name} this month`} onClose={() => setSheet(null)}>
        {sheet?.k === 'weather' && <><p className="muted">{m.weatherLine || M.WEATHER_WORDS[m.weather].line} The weather is set on the 1st from how markets moved in {m.monthLabel || 'the month before'}, then stays the same all month. Your plants keep growing either way — the garden never shrinks.</p>{props.weatherExtra}<p className="hint">Example market notes. General information, not advice.</p></>}
      </GSheet>
      <GSheet open={sheet?.k === 'tray'} title="Seedling tray" onClose={() => setSheet(null)}>
        {sheet?.k === 'tray' && <>
          <p className="muted">Orders wait here until the market opens (trading days, 10 am–4 pm Sydney time). When one is bought, its seedling is planted.</p>
          <ul className="rows ps-rows">{m.waiting.map((w) => <li key={w.id} className="row-static"><span className="grow"><b>{w.title}</b><span className="muted small one">{marketOpen ? 'Planting now: the market is open' : `Ready to plant when the market opens ${dayTime(w.opensAt)} · in ${countdown(w.opensAt - now)}`}</span></span><b>{money(w.amount)}</b></li>)}</ul>
        </>}
      </GSheet>
      <GSheet open={sheet?.k === 'note'} title={`Note from ${m.parent}`} onClose={() => setSheet(null)}>
        {sheet?.k === 'note' && (() => { const n = m.notes.find((x) => x.id === sheet.id)!; return <>
          <p className="note-text">“{n.text}”</p>
          <p className="small muted">{n.from} · {n.at}</p>
          {readOnly ? (n.reaction ? <p>{m.teen} reacted {n.reaction}</p> : null) : (
            <div className="reacts" role="group" aria-label="React">
              {M.REACTIONS.map(([, e, word]) => <button key={e} type="button" aria-pressed={n.reaction === e} onClick={() => { props.onReact?.(n.id, e); setSay(`You reacted: ${word}`) }}><span aria-hidden="true">{e}</span><span className="sr-only">{word}</span></button>)}
            </div>
          )}
        </> })()}
      </GSheet>
      <NameSheet open={sheet?.k === 'name'} name={m.name} onClose={() => setSheet(null)} onSave={(n) => { props.onRename?.(n); setSheet(null) }} />
    </section>
  )
}

function FxEl({ f }: { f: Fx }) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !el.animate) { f.done(); return }
    const a = el.animate(f.kf, { fill: 'forwards', ...f.opt })
    a.finished.then(f.done, f.done)
    return () => a.cancel()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const st: CSSProperties = { left: f.x - f.w / 2, top: f.y - f.h / 2, width: f.w, height: f.h, ...f.st }
  return <span ref={ref} className={`gl-fxi ${f.cls ?? ''}`} style={st}>{f.text ?? (f.svg && <svg width="100%" height="100%" viewBox={f.vb} aria-hidden="true" dangerouslySetInnerHTML={{ __html: f.svg }} />)}</span>
}

export function NameSheet({ open, name, onClose, onSave }: { open: boolean; name: string; onClose: () => void; onSave: (n: string) => void }) {
  const [v, setV] = useState(name)
  useEffect(() => { if (open) setV(name) }, [open, name])
  const ok = v.trim().length >= 2 && v.trim().length <= 24
  return (
    <GSheet open={open} title="Name your garden" onClose={onClose}>
      <label className="fld"><span>Garden name (shown on the gate)</span><input value={v} maxLength={24} onChange={(e) => setV(e.target.value)} /></label>
      <p className="hint">2 to 24 characters. Only your family sees it.</p>
      <p style={{ margin: '0 0 10px' }}><Link to="/teen/me/garden-name">Add what you’re growing towards</Link></p>
      <button type="button" className="b pri wide" disabled={!ok} onClick={() => onSave(v.trim())}>Save name</button>
    </GSheet>
  )
}

/* ------------------------------------------------------------------ diversity meter (teaching, never a suggestion) */
export function DiversityCard({ m }: { m: M.GardenModel }) {
  const [open, setOpen] = useState(false)
  const n = m.plants.length
  const line = n === 0 ? m.waiting?.length ? 'Your first plant is on its way' : 'No plants yet. Your first comes with your first investment' : n === 1 ? '1 kind of plant so far' : `${n} kinds of plant — ${n >= 4 ? 'bees love variety' : n >= 3 ? 'more variety, more visitors' : 'a good start'}`
  return (
    <section className="card gl-div" aria-labelledby="div-h">
      <div className="row"><h2 id="div-h" className="h3" style={{ margin: 0 }}>Garden variety</h2><button type="button" className="info-btn" onClick={() => setOpen(true)} aria-label="About garden variety"><span aria-hidden="true">i</span></button></div>
      <div className="div-row" aria-hidden="true">{m.plants.map((p) => {
        // Each icon shows the plant at the stage it has reached in the garden (not the grown-up form).
        const vs = M.visualStage(p), b = A.plantBox(p.category, vs)
        return <span key={p.category} className="div-p"><svg viewBox={`${-b.w / 2} -${b.h - 6} ${b.w} ${b.h}`} width="34" height="34" dangerouslySetInnerHTML={{ __html: A.plantSVG(p.category, vs) }} /></span>
      })}{Array.from({ length: Math.max(0, 4 - n) }, (_, i) => <span key={i} className="div-p empty" />)}</div>
      <p className="small" style={{ margin: '6px 0 0' }}><b>{line}</b></p>
      <GSheet open={open} title="Why variety?" onClose={() => setOpen(false)}>
        <p>Each kind of plant is a different kind of fund. Spreading money across different kinds means one quiet season for one kind matters less — that's called diversification.</p>
        <p className="small muted">More kinds of plant also bring more creatures to your garden. This is general information to learn from — it never suggests a particular fund.</p>
        <WordsToKnow terms={['diversification', 'etf', 'weather']} />
      </GSheet>
    </section>
  )
}

