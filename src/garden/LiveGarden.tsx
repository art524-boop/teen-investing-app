// Stage 11: the living garden. A wide, pannable scene (sky, parallax hills, lawn, beds, plants,
// creatures, decorations) where every real action shows up: credits drop seeds into the jar, a
// full jar waits for the parent, approval plants the milestone, waiting orders sit in the
// seedling tray and are planted when they fill, steady-plan days bring the watering can, and
// finished topics bring decorations and creatures.
//
// How it stays fast: every moving thing is its own HTML element animated with transform or
// opacity only (the graphics card does the work); the big static art is drawn once; animations
// pause when the screen is hidden or the garden is scrolled away; reduced motion turns movement
// into fades. Every tappable thing is a real <button> with a clear label.
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import * as A from './art'
import * as M from './model'
import './garden.css'

type Sheet =
  | { k: 'plant'; cat: A.Cat } | { k: 'creature'; id: string } | { k: 'decor'; id: string } | { k: 'extra'; id: 'stones' | 'lights' }
  | { k: 'jar' } | { k: 'weather' } | { k: 'tray' } | { k: 'note'; id: string } | { k: 'name' } | { k: 'bed'; level: number } | { k: 'postcard'; url: string }

export interface GardenProps {
  model: M.GardenModel
  mode: 'inline' | 'full'
  time: A.TimeOfDay
  now: number
  marketOpen: boolean
  readOnly?: boolean
  reduced?: boolean
  sounds?: boolean
  arrange?: boolean
  onExpand?: () => void
  onClose?: () => void
  onArrange?: (on: boolean) => void
  onLayout?: (layout: Record<string, string>) => void
  onFence?: (f: A.Fence) => void
  onRename?: (name: string) => void
  onReact?: (noteId: string, emoji: string) => void
  onFund?: (code: string) => void
  onLesson?: (id: string) => void
  /** Per-render ids so two gardens on one page don't share gradient ids. */
  idPrefix?: string
}

const money = (n: number) => `$${n.toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
const dayTime = (t: number) => new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(t).replace(/\s?([ap])m/i, ' $1m').replace(',', '')
function countdown(ms: number) {
  if (ms <= 0) return 'now'
  const m = Math.floor(ms / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60
  return d ? `${d}d ${h}h` : h ? `${h}h ${mm}m` : `${mm}m`
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const fullDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })

/* ------------------------------------------------------------------ sounds (off unless turned on in Me → Settings) */
let actx: AudioContext | null = null
function chime(freq = 660, len = 0.25) {
  try {
    actx ??= new AudioContext()
    const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime
    o.type = 'sine'; o.frequency.value = freq
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.08, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + len)
    o.connect(g).connect(actx.destination); o.start(t); o.stop(t + len + 0.05)
  } catch { /* no audio */ }
}

/* ------------------------------------------------------------------ description for screen readers */
export function describe(m: M.GardenModel, time: A.TimeOfDay, marketOpen: boolean): string {
  const plants = M.placePlants(m).map(({ p }) => `${A.SPECIES[p.category].name.toLowerCase()} (${p.title}), ${A.STAGE_NAMES[M.visualStage(p.steps)].toLowerCase()}`)
  const creatures = M.CREATURES.filter((c) => m.features.includes(c.topic) && (!c.night || time === 'evening' || time === 'night')).map((c) => c.name.toLowerCase())
  const bf = M.butterflies(m)
  if (bf) creatures.push(plural(bf, 'butterfly').replace('butterflys', 'butterflies'))
  const decor = M.decorPlaces(m).map((d) => d.d.name.toLowerCase())
  if (M.EXTRAS.stones.has(m)) decor.push('stepping stones')
  if (M.EXTRAS.lights.has(m)) decor.push('fairy lights')
  const beds = M.openBeds(m).length
  const parts = [
    `${m.name}, ${M.TIME_WORDS[time]}, ${M.WEATHER_WORDS[m.weather].name.toLowerCase()} month${m.weather === 'rain' ? ' (rain is watering the garden)' : ''}.`,
    plants.length ? `${plural(plants.length, 'kind')} of plant: ${plants.join('; ')}.` : 'Nothing planted yet: an empty bed waiting for the first milestone.',
    `${plural(beds, 'garden bed')} open${beds < 4 ? `; the next opens at Level ${M.BEDS[beds].level}` : ''}.`,
    creatures.length ? `Creatures: ${creatures.join(', ')}.` : '',
    decor.length ? `Decorations: ${decor.join(', ')}.` : '',
    m.pending ? `Seed jar full: Level ${m.level + 1} reached, waiting for ${m.parent} to approve.` : `Seed jar: ${m.credits} of ${m.z} seeds to Level ${m.level + 1}.`,
    m.waiting.length ? `Seedling tray: ${m.waiting.map((w) => `${w.title} ${money(w.amount)}, ${marketOpen ? 'buying now' : `arrives ${dayTime(w.opensAt)}`}`).join('; ')}.` : '',
    m.notes.length ? `A wooden sign with a note from ${m.parent}.` : '',
  ]
  return parts.filter(Boolean).join(' ')
}

/* ------------------------------------------------------------------ the sheet (a dialog inside the garden) */
function GSheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useLayoutEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog ref={ref} className="rd-sheet gl-sheet" aria-labelledby={id} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose() }}>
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
  | { t: 'fill'; w: M.GWaiting; grew: boolean } | { t: 'water' } | { t: 'topic'; topic: number } | { t: 'note' }

function diff(a: M.GardenModel, b: M.GardenModel): Ev[] {
  const ev: Ev[] = []
  if ((b as { lessonTick?: number }).lessonTick !== (a as { lessonTick?: number }).lessonTick) ev.push({ t: 'lesson' })
  if (b.level > a.level) {
    const cats = b.plants.filter((p) => { const o = a.plants.find((x) => x.category === p.category); return !o || p.steps > o.steps }).map((p) => p.category)
    ev.push({ t: 'approve', cats, bed: M.openBeds(b).length > M.openBeds(a).length })
  } else if (b.credits > a.credits) ev.push({ t: 'credits', n: b.credits - a.credits })
  if (b.pending && !a.pending) ev.push({ t: 'full' })
  if (b.level === a.level) for (const w of a.waiting) if (!b.waiting.some((x) => x.id === w.id)) ev.push({ t: 'fill', w, grew: !!b.plants.find((p) => p.category === w.category) })
  if (b.steadyTick > a.steadyTick) ev.push({ t: 'water' })
  for (const t of b.features) if (!a.features.includes(t)) ev.push({ t: 'topic', topic: t })
  if (b.notes.length > a.notes.length) ev.push({ t: 'note' })
  return ev
}

interface Fx { id: number; x: number; y: number; w: number; h: number; svg?: string; vb?: string; cls?: string; text?: string; kf: Keyframe[]; opt: KeyframeAnimationOptions; done: () => void }
let fxSeq = 0
const STAGE_IS = ['a seedling', 'a sprout', 'young', 'mature', 'flourishing']
// Stars scattered with the golden ratio (even, never in rows).
const STARS = Array.from({ length: 40 }, (_, i) => [((i * 61.8034) % 100), ((i * 0.7548776) % 1) * 0.9 + 0.02] as [number, number])

/* ------------------------------------------------------------------ the garden */
export function LiveGarden(props: GardenProps) {
  const { model, mode, time, now, marketOpen, readOnly, reduced, sounds, arrange } = props
  const pre = (props.idPrefix ?? 'g') + mode
  const root = useRef<HTMLElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const far = useRef<HTMLDivElement>(null), mid = useRef<HTMLDivElement>(null), fore = useRef<HTMLDivElement>(null)
  const jarRef = useRef<HTMLButtonElement>(null)
  const descId = useId()
  const [size, setSize] = useState({ w: 375, h: 440 })
  const s = size.h / M.H
  const [disp, setDisp] = useState(model)
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [say, setSay] = useState('')
  const [fx, setFx] = useState<Fx[]>([])
  const [entering, setEntering] = useState<Set<string>>(new Set())
  const [grow, setGrow] = useState<Set<string>>(new Set())
  const [paused, setPaused] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const [jarTip, setJarTip] = useState(false)
  const last = useRef(model)
  const queue = useRef<{ evs: Ev[]; target: M.GardenModel }[]>([])
  const running = useRef(false)
  const dispRef = useRef(disp)
  dispRef.current = disp
  const sRef = useRef(s)
  sRef.current = s

  /* size and parallax */
  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    const set = () => setSize({ w: el.clientWidth || 375, h: el.clientHeight || 440 })
    set()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(set) : null
    ro?.observe(el)
    return () => ro?.disconnect()
  }, [mode])
  const parallax = useCallback(() => {
    const sc = scroller.current
    if (!sc) return
    const x = sc.scrollLeft / sRef.current
    if (far.current) far.current.style.transform = `translate3d(${(x * 0.65).toFixed(1)}px,0,0)`
    if (mid.current) mid.current.style.transform = `translate3d(${(x * 0.35).toFixed(1)}px,0,0)`
    if (fore.current) fore.current.style.transform = `translate3d(${(-x * 0.18).toFixed(1)}px,0,0)`
  }, [])
  // Start centred on the main bed.
  useLayoutEffect(() => {
    const sc = scroller.current
    if (!sc) return
    sc.scrollLeft = mode === 'inline' ? 24 * s : Math.max(0, 300 * s - size.w / 2)
    parallax()
  }, [s, size.w, mode, parallax])
  const onScroll = useRef(0)
  const scrolled = () => { if (!onScroll.current) onScroll.current = requestAnimationFrame(() => { onScroll.current = 0; parallax() }) }

  /* pause when hidden or scrolled away (battery) */
  useEffect(() => {
    const el = root.current
    let vis = true, seen = true
    const upd = () => setPaused(!(vis && seen))
    const v = () => { vis = !document.hidden; upd() }
    document.addEventListener('visibilitychange', v)
    const io = typeof IntersectionObserver !== 'undefined' && el ? new IntersectionObserver(([e]) => { seen = e.isIntersecting; upd() }, { threshold: 0.05 }) : null
    if (io && el) io.observe(el)
    return () => { document.removeEventListener('visibilitychange', v); io?.disconnect() }
  }, [])

  /* helpers: where things are on screen (px inside the garden box) */
  const toPx = useCallback((x: number, y: number) => ({ x: x * sRef.current - (scroller.current?.scrollLeft ?? 0), y: y * sRef.current }), [])
  const panTo = useCallback(async (x: number) => {
    const sc = scroller.current
    if (!sc) return
    const px = x * sRef.current, vis = px - sc.scrollLeft
    if (vis > 60 && vis < sc.clientWidth - 60) return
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

  /* where a plant is (world units), from the displayed state */
  const plantAt = useCallback((m: M.GardenModel, cat: A.Cat) => {
    const pl = M.placePlants(m).find((q) => q.p.category === cat)
    if (!pl) return null
    const vs = M.visualStage(pl.p.steps), b = A.plantBox(cat, vs)
    return { x: pl.x, y: pl.y, top: pl.y - b.h * 0.6 }
  }, [])
  const jarPx = () => {
    const j = jarRef.current, r = root.current
    if (!j || !r) return { x: 40, y: size.h - 60 }
    const a = j.getBoundingClientRect(), b = r.getBoundingClientRect()
    return { x: a.left - b.left + a.width / 2, y: a.top - b.top + a.height * 0.2 }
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

  /* ------------------------------------------------------------------ the event runner */
  const run = useCallback(async () => {
    if (running.current) return
    running.current = true
    while (queue.current.length) {
      const { evs, target } = queue.current.shift()!
      for (const e of evs) {
        const d = dispRef.current
        if (e.t === 'lesson') {
          const j = jarPx(); sparkle(j.x, j.y - 10)
          flash('Lesson passed — 3 seeds for your jar')
          if (sounds) chime(880)
          await sleep(500)
        } else if (e.t === 'credits') {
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
          setSay(`${plural(e.n, 'seed')} in the jar: ${target.credits} of ${target.z} to Level ${target.level + 1}.`)
        } else if (e.t === 'full') {
          setDisp((x) => ({ ...x, credits: target.credits, pending: true }))
          flash(`Level ${target.level + 1} reached — waiting for ${target.parent}`)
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
          if (e.bed) mark(setEntering, [`bed-${M.openBeds(target).slice(-1)[0].id}`], 1800)
          for (const c of e.cats) { const p = plantAt(target, c)!, q = toPx(p.x, p.top); burst(q.x, q.y, 14) }
          if (sounds) { chime(660); setTimeout(() => chime(880), 140); setTimeout(() => chime(1100, 0.5), 280) }
          const names = e.cats.map((c) => target.plants.find((p) => p.category === c)!.title).join(' and ')
          flash(`Level ${target.level}! Your milestone was planted${names ? ` in ${names}` : ''}.${e.bed ? ' A new garden bed opened.' : ''}`)
          await sleep(1300)
        } else if (e.t === 'fill') {
          const p = plantAt({ ...d, plants: target.plants, level: target.level }, e.w.category)
          if (p) await panTo(Math.min(p.x, M.TRAY[0]))
          const from = toPx(M.TRAY[0] - 10, M.TRAY[1] - 34)
          setDisp((x) => ({ ...x, waiting: x.waiting.filter((w) => w.id !== e.w.id) }))
          if (p) {
            const to = toPx(p.x, p.y)
            const dx = to.x - from.x, dy = to.y - from.y, k = sRef.current * 1.3
            await spawn({ x: from.x, y: from.y, w: 30 * k, h: 30 * k, svg: A.POT_SVG, vb: '-12 -28 24 30',
              kf: [{ transform: 'translate(0,0)' }, { transform: `translate(${dx * 0.5}px,${Math.min(dy, 0) - 60}px) rotate(-8deg)`, offset: 0.5 }, { transform: `translate(${dx}px,${dy}px)`, opacity: 1, offset: 0.92 }, { transform: `translate(${dx}px,${dy}px) scale(.6)`, opacity: 0 }],
              opt: { duration: 1100, easing: 'ease-in-out' } })
          }
          setDisp((x) => ({ ...x, plants: target.plants }))
          mark(setGrow, [e.w.category])
          const after = target.plants.find((q) => q.category === e.w.category)
          if (p) { const q = toPx(p.x, p.top); sparkle(q.x, q.y) }
          if (sounds) chime(784, 0.35)
          flash(after ? `${e.w.title} arrived — your ${A.SPECIES[e.w.category].name.toLowerCase()} is ${STAGE_IS[M.visualStage(after.steps)]} now` : `${e.w.title} was planted`)
          await sleep(900)
        } else if (e.t === 'water') {
          const cats = target.steady.filter((c) => target.plants.some((p) => p.category === c))
          flash(`Steady plan day: ${money(target.steadyAmount)} added — watering ${cats.map((c) => target.plants.find((p) => p.category === c)!.title).join(' and ')}`)
          for (const c of cats) {
            const p = plantAt(target, c)
            if (!p) continue
            await panTo(p.x)
            const q = toPx(p.x + 34, p.top - 4), k = sRef.current * 2.4
            const can = spawn({ x: q.x, y: q.y, w: 48 * k, h: 36 * k, svg: A.CAN_SVG, vb: '-18 -36 52 38',
              kf: [{ transform: 'translate(30px,-30px) rotate(0)', opacity: 0 }, { transform: 'translate(0,0) rotate(0)', opacity: 1, offset: 0.25 }, { transform: 'translate(0,0) rotate(-35deg)', offset: 0.45 }, { transform: 'translate(0,0) rotate(-35deg)', offset: 0.8 }, { transform: 'translate(20px,-20px) rotate(0)', opacity: 0 }],
              opt: { duration: 1800, easing: 'ease-in-out' } })
            for (let i = 0; i < 14; i++) void spawn({ x: q.x - 24 * k + (i % 5) * 6, y: q.y - 4, w: 7, h: 11, svg: '<path d="M2.5 0Q5 4 5 5.5A2.5 2.5 0 0 1 0 5.5Q0 4 2.5 0Z" fill="#6cc3e6"/>', vb: '0 0 5 8',
              kf: [{ transform: 'translateY(0)', opacity: 0 }, { opacity: 1, offset: 0.2 }, { transform: `translateY(${40 * k}px)`, opacity: 0 }], opt: { duration: 650, delay: 700 + i * 60, easing: 'ease-in' } })
            await can
            mark(setGrow, [c], 900)
          }
          setDisp((x) => ({ ...x, steadyTick: target.steadyTick }))
        } else if (e.t === 'topic') {
          const decor = M.DECOR.find((x) => x.has(target) && !x.has(d) )
          const cr = M.CREATURES.find((c) => c.topic === e.topic)
          setDisp((x) => ({ ...x, features: [...new Set([...x.features, e.topic])] }))
          const keys = [cr ? `cr-${cr.id}` : '', decor ? `de-${decor.id}` : ''].filter(Boolean)
          mark(setEntering, keys, 2200)
          const spot = decor ? M.decorPlaces(target).find((x) => x.d.id === decor.id)?.spot : null
          if (spot) { await panTo(spot.x); const q = toPx(spot.x, spot.y - 20); setTimeout(() => sparkle(q.x, q.y), 350) }
          if (sounds) { chime(700); setTimeout(() => chime(940, 0.4), 160) }
          flash(`Topic finished: ${M.TOPIC_NAMES[e.topic]}${decor ? ` — a ${decor.name.toLowerCase()} appeared` : ''}${cr ? `${decor ? ' and' : ' —'} ${cr.night ? 'a possum visits at night' : `a ${cr.name.toLowerCase()} moved in`}` : ''}.`)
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
  }, [burst, flash, mark, panTo, plantAt, sounds, sparkle, spawn, toPx])

  useLayoutEffect(() => {
    const prev = last.current
    last.current = model
    if (prev === model) return
    const evs = diff(prev, model)
    if (!evs.length) { if (!running.current) setDisp(model); else queue.current.push({ evs: [], target: model }); return }
    if (reduced) {
      // Reduced motion: no movement. New things fade in and the change is read out.
      setDisp(model)
      const keys: string[] = []
      for (const e of evs) {
        if (e.t === 'topic') { const cr = M.CREATURES.find((c) => c.topic === e.topic); if (cr) keys.push(`cr-${cr.id}`); M.DECOR.filter((x) => x.has(model) && !x.has(prev)).forEach((x) => keys.push(`de-${x.id}`)) }
        if (e.t === 'note') keys.push('note')
        if (e.t === 'approve') { keys.push(...e.cats.map((c) => `pl-${c}`)); if (e.bed) keys.push(`bed-${M.openBeds(model).slice(-1)[0].id}`) }
        if (e.t === 'fill') keys.push(`pl-${e.w.category}`)
      }
      mark(setEntering, keys, 900)
      const e = evs[evs.length - 1]
      flash(e.t === 'credits' ? `${plural(e.n, 'seed')} in the jar: ${model.credits} of ${model.z} to Level ${model.level + 1}.`
        : e.t === 'full' ? `Level ${model.level + 1} reached — waiting for ${model.parent}`
        : e.t === 'approve' ? `Level ${model.level}! Your milestone was planted.` : e.t === 'fill' ? `${e.w.title} arrived and was planted.`
        : e.t === 'water' ? `Steady plan day: ${money(model.steadyAmount)} added.` : e.t === 'topic' ? `Topic finished: ${M.TOPIC_NAMES[e.topic]}.`
        : e.t === 'lesson' ? 'Lesson passed — 3 seeds for your jar' : `New note from ${model.parent}`)
      return
    }
    // Keep what the animation will reveal; everything else (weather, name, layout) changes now.
    const d = dispRef.current
    setDisp({ ...model, plants: d.plants, level: d.level, credits: d.credits, pending: d.pending, waiting: d.waiting, features: d.features, notes: d.notes, steadyTick: d.steadyTick, z: d.z })
    queue.current.push({ evs, target: model })
    void run()
  }, [model, reduced, run, flash, mark])

  /* ambient life: a galah or a bee crosses now and then */
  useEffect(() => {
    if (reduced || paused) return
    let t = 0
    const next = () => {
      t = window.setTimeout(() => {
        const bird = Math.random() < 0.6
        const w = root.current?.clientWidth ?? 375, h = root.current?.clientHeight ?? 440
        const k = sRef.current * 1.2
        if (bird) void spawn({ x: -50, y: h * (0.08 + Math.random() * 0.18), w: 40 * k, h: 26 * k, cls: 'gl-flap', svg: A.CREATURE_SVG.galah.svg, vb: '-20 -24 40 26', kf: [{ transform: 'translate(0,0)' }, { transform: `translate(${w * 0.5}px,-14px)`, offset: 0.5 }, { transform: `translate(${w + 100}px,6px)` }], opt: { duration: 7000, easing: 'linear' } })
        else void spawn({ x: w + 20, y: h * (0.55 + Math.random() * 0.15), w: 20 * k, h: 16 * k, svg: A.CREATURE_SVG.bee.svg, vb: '-10 -14 20 16', kf: [{ transform: 'translate(0,0)' }, { transform: `translate(${-w * 0.3}px,-20px)`, offset: 0.3 }, { transform: `translate(${-w * 0.6}px,14px)`, offset: 0.65 }, { transform: `translate(${-w - 60}px,-10px)` }], opt: { duration: 6500, easing: 'ease-in-out' } })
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
  const placed = useMemo(() => M.placePlants(m), [m])
  const decor = useMemo(() => M.decorPlaces(m), [m])
  const beds = M.BEDS
  const creatures = M.CREATURES.filter((c) => m.features.includes(c.topic) && (!c.night || night))
  const bf = night ? 0 : M.butterflies(m)
  const sky = A.skyColours(time, m.weather)
  const sun = A.SUN_AT[time]
  const showSun = !night && m.weather !== 'cloud' && m.weather !== 'rain'
  const cloudN = m.weather === 'rain' ? 6 : m.weather === 'cloud' ? 5 : m.weather === 'part' ? 3 : 2
  const cloudCol = m.weather === 'rain' ? '#9aa6b1' : m.weather === 'cloud' ? '#c3ccd4' : '#ffffff'
  const plantSel = sheet?.k === 'plant' ? m.plants.find((p) => p.category === sheet.cat) : null
  const pctNext = Math.min(1, m.credits / m.z)

  // Static scene art (drawn once per change of fence, lights, beds or stones).
  const groundSvg = useMemo(() => {
    let g = `<defs><linearGradient id="${pre}-lawn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7cc46c"/><stop offset=".5" stop-color="#5fae5a"/><stop offset="1" stop-color="#4b9a4a"/></linearGradient>` +
      `<pattern id="${pre}-tex" width="26" height="20" patternUnits="userSpaceOnUse"><path d="M3 15l1-5M7 17l1.5-6M15 9l1-4M19 12l1.2-5M22 18l.8-4" stroke="#3f8a3c" stroke-width="1.2" opacity=".55"/><circle cx="11" cy="4" r=".9" fill="#a6dc8f"/></pattern></defs>`
    g += A.lawnSVG(M.W, M.H, M.LAWN).replace(/gx-lawn/g, `${pre}-lawn`).replace(/gx-tex/g, `${pre}-tex`)
    g += A.fenceSVG(fence, M.W, M.FENCE_Y, 40, 116).replace(/gx-lawn/g, `${pre}-lawn`)
    if (M.EXTRAS.lights.has(m)) g += A.lightsSVG(M.W, M.FENCE_Y - 30, false)
    if (M.EXTRAS.stones.has(m)) g += A.STONES(M.STONES_AT)
    return g
  }, [pre, fence, m])
  const farSvg = useMemo(() => `<defs><linearGradient id="${pre}-far" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b9dcc0"/><stop offset="1" stop-color="#93c59a"/></linearGradient></defs>` + A.farHillsSVG(M.W * 1.7).replace(/gx-far/g, `${pre}-far`), [pre])
  const midSvg = useMemo(() => `<defs><linearGradient id="${pre}-mid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fd394"/><stop offset="1" stop-color="#7fbf74"/></linearGradient></defs>` + A.midHillsSVG(M.W * 1.4).replace(/gx-mid/g, `${pre}-mid`), [pre])

  const item = (key: string, x: number, y: number, w: number, h: number, body: ReactNode, label: string, onClick: (() => void) | null, z?: number, extra = '', style?: CSSProperties) => {
    const minU = Math.max(60, 46 / s)
    const bw = Math.max(w, minU), bh = Math.max(h, minU)
    const st: CSSProperties = { left: x - bw / 2, top: y - bh + 6, width: bw, height: bh, zIndex: z ?? Math.round(y), ...style }
    const cls = `gi ${extra} ${entering.has(key) ? (reduced ? 'fadein' : key.startsWith('cr-') ? 'enter-fly' : 'enter-pop') : ''} ${grow.has(key.slice(3)) && key.startsWith('pl-') ? (reduced ? 'fadein' : 'grew') : ''}`
    // Only the drawn shapes take taps (so a tree's empty corners never block what's behind it),
    // plus a 44 px pad at the base so even a seedling is easy to tap.
    const pad = Math.min(minU, Math.max(w, h))
    const inner = <><span className="gi-hit" style={{ width: Math.max(pad, 46 / s), height: Math.max(Math.min(h, pad), 46 / s) }} />{body && <span className="gi-art" style={{ width: w, height: h }}>{body}</span>}</>
    return onClick
      ? <button key={key} type="button" className={cls} style={st} aria-label={label} onClick={onClick} data-k={key}>{inner}</button>
      : <div key={key} className={cls} style={st} role="img" aria-label={label} data-k={key}>{inner}</div>
  }

  const open = (sh: Sheet) => { if (!arrange) setSheet(sh) }
  const plantsEls = placed.map(({ p, x, y }, i) => {
    const vs = M.visualStage(p.steps), b = A.plantBox(p.category, vs), sp = A.SPECIES[p.category]
    const kind = sp.kind
    return item(`pl-${p.category}`, x, y, b.w, b.h,
      <span className={`sway ${kind === 'grass' || kind === 'strap' ? 'soft' : kind === 'tree' || kind === 'fern' ? 'tree' : ''}`} style={{ animationDelay: `-${(i * 1.7).toFixed(1)}s` }}>
        <Svg svg={A.plantSVG(p.category, vs)} w={b.w} h={b.h} vb={`${-b.w / 2} ${-b.h + 6} ${b.w} ${b.h}`} />
      </span>,
      `${sp.name}, ${p.title}, ${A.STAGE_NAMES[vs].toLowerCase()}. Details`, () => open({ k: 'plant', cat: p.category }))
  })

  const creatureEls = creatures.map((c) => {
    const art = A.CREATURE_SVG[c.id]
    let x = 0, y = 0
    if (c.id === 'rosella') { const bb = decor.find((d) => d.d.id === 'birdbath'); if (bb) { x = bb.spot.x + 8; y = bb.spot.y - 26 } else { x = 300; y = M.FENCE_Y - 28 } }
    if (c.id === 'kookaburra') { x = 140; y = M.FENCE_Y - 28 }
    if (c.id === 'possum') { x = 262; y = M.FENCE_Y - 28 }
    if (c.id === 'lizard') { x = 186; y = 540 }
    if (c.id === 'echidna') { x = 520; y = 524 }
    if (c.id === 'bee') {
      const best = [...placed].sort((a, b) => b.p.steps - a.p.steps)[0]
      x = best ? best.x : 360; y = best ? best.y - Math.min(110, A.plantBox(best.p.category, M.visualStage(best.p.steps)).h * 0.55) : 440
      return item(`cr-${c.id}`, x, y, 60, 50, <span className="bees">{[0, 1, 2].map((k) => <span key={k} className="bee" style={{ animationDelay: `-${k * 1.3}s` }}><Svg svg={art.svg} w={20} h={16} vb="-10 -14 20 16" /></span>)}</span>,
        'Bees. Hear a money tip', () => open({ k: 'creature', id: c.id }), 900)
    }
    const perch = c.id === 'rosella' ? decor.find((d) => d.d.id === 'birdbath') : null
    return item(`cr-${c.id}`, x, y, art.w, art.h, <span className={`idle ${c.id}`}><Svg svg={art.svg} w={art.w} h={art.h} vb={`${-art.w / 2} ${-art.h + 4} ${art.w} ${art.h}`} /></span>,
      `${c.name}. Hear a money tip`, () => open({ k: 'creature', id: c.id }), perch ? perch.spot.y + 2 : y < 400 ? 380 : undefined)
  })
  const bfEls = Array.from({ length: bf }, (_, i) => {
    const pts = [[236, 430], [512, 432], [168, 520], [560, 540]][i]
    return item(`bf-${i}`, pts[0], pts[1], 26, 22, <span className="wings"><Svg svg={A.CREATURE_SVG.butterfly.svg} w={26} h={22} vb="-13 -20 26 22" /></span>,
      'Butterfly. Hear a money tip', () => open({ k: 'creature', id: 'butterfly' }), 950, 'flutter', { animationDelay: `-${i * 2.3}s` })
  })
  const arranging = !!arrange && !readOnly
  const decorEls = decor.map(({ d, spot }) => {
    const art = A.DECOR_SVG[d.id]
    return item(`de-${d.id}`, spot.x, spot.y, art.w, art.h, <Svg svg={art.svg} w={art.w} h={art.h} vb={`${-art.w / 2} ${-art.h + 4} ${art.w} ${art.h}`} />,
      arranging ? `${d.name}, ${spot.name}. ${picked === d.id ? 'Selected — now choose a spot' : 'Select to move'}` : `${d.name}. What unlocked it`,
      () => (arranging ? setPicked(picked === d.id ? null : d.id) : open({ k: 'decor', id: d.id })), undefined, `${arranging ? 'movable' : ''} ${picked === d.id ? 'picked' : ''}`)
  })
  const spotEls = arranging && picked ? M.SPOTS.filter((sp) => sp.size === M.DECOR.find((x) => x.id === picked)!.size).map((sp) => {
    const here = decor.find((x) => x.spot.id === sp.id)
    return <button key={sp.id} type="button" className={`gl-spot ${sp.size}`} style={{ left: sp.x - 34, top: sp.y - 30, zIndex: 1200 }} onClick={() => moveTo(picked, sp.id)}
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
  // Drag to move (pointer): drop on the nearest spot of the right size.
  const drag = useRef<{ id: string; x0: number; y0: number; el: HTMLElement; moved: boolean } | null>(null)
  const onDown = (e: React.PointerEvent) => {
    if (!arranging) return
    const el = (e.target as HTMLElement).closest('.gi.movable') as HTMLElement | null
    if (!el) return
    drag.current = { id: el.dataset.k!.slice(3), x0: e.clientX, y0: e.clientY, el, moved: false }
  }
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x0, dy = e.clientY - d.y0
    if (!d.moved && Math.hypot(dx, dy) < 8) return
    if (!d.moved) { d.moved = true; d.el.setPointerCapture?.(e.pointerId); setPicked(d.id) }
    d.el.style.transform = `translate(${dx / s}px,${dy / s}px) scale(1.08)`
  }
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current
    drag.current = null
    if (!d || !d.moved) return
    d.el.style.transform = ''
    const r = d.el.getBoundingClientRect(), wr = (scroller.current!.firstElementChild as HTMLElement).getBoundingClientRect()
    const wx = (r.left + r.width / 2 - wr.left) / s, wy = (r.bottom - wr.top) / s
    const size = M.DECOR.find((x) => x.id === d.id)!.size
    const best = M.SPOTS.filter((sp) => sp.size === size).sort((a, b) => Math.hypot(a.x - wx, a.y - wy) - Math.hypot(b.x - wx, b.y - wy))[0]
    if (best) moveTo(d.id, best.id)
    e.preventDefault()
  }

  const bedEls = beds.map((b) => {
    const isOpen = m.level >= b.level
    const k = `bed-${b.id}`
    return (
      <div key={k} className={`gl-bed ${entering.has(k) ? (reduced ? 'fadein' : 'enter-pop') : ''}`} style={{ left: b.x - b.w / 2 - 6, top: b.y - b.w * 0.14 - 6, width: b.w + 12, height: b.w * 0.28 + 14 }} aria-hidden="true">
        <Svg svg={A.bedSVG(b.w, isOpen)} w={b.w + 12} h={b.w * 0.28 + 14} vb={`${-b.w / 2 - 6} ${-b.w * 0.14 - 6} ${b.w + 12} ${b.w * 0.28 + 14}`} />
      </div>
    )
  })
  const lockEls = beds.filter((b) => m.level < b.level).map((b) => item(`lock-${b.id}`, b.x, b.y - 4, 46, 46, <Svg svg={A.lockSignSVG(b.level)} w={46} h={46} vb="-23 -46 46 48" />,
    `Garden bed: opens at Level ${b.level}`, () => open({ k: 'bed', level: b.level })))
  const extraEls: ReactNode[] = []
  if (M.EXTRAS.stones.has(m)) extraEls.push(item('ex-stones', 204, 470, 40, 24, null, 'Stepping stones. What unlocked them', () => open({ k: 'extra', id: 'stones' }), 5, 'ghost'))
  if (M.EXTRAS.lights.has(m)) extraEls.push(item('ex-lights', 300, M.FENCE_Y - 16, 40, 24, null, 'Fairy lights. What unlocked them', () => open({ k: 'extra', id: 'lights' }), 6, 'ghost'))
  const gate = item('gate', M.GATE[0], M.GATE[1], 110, 104, <Svg svg={A.gateSVG(m.name, fence)} w={110} h={104} vb="-55 -100 110 104" />,
    readOnly ? `Garden sign: ${m.name}` : `Garden sign: ${m.name}. Rename your garden`, readOnly ? null : () => open({ k: 'name' }), 371)
  const trayEl = m.waiting.length ? item('tray', M.TRAY[0], M.TRAY[1], 70, 64, <Svg svg={A.traySVG(m.waiting.length)} w={70} h={64} vb="-35 -60 70 64" />,
    `Seedling tray: ${m.waiting.map((w) => `${w.title} ${money(w.amount)}, ${marketOpen ? 'buying now' : `arrives ${dayTime(w.opensAt)}, in ${countdown(w.opensAt - now)}`}`).join('; ')}. Details`, () => open({ k: 'tray' }), 373) : null
  const trayTag = m.waiting.length ? (
    <div className="gl-tag" style={{ left: M.TRAY[0], top: M.TRAY[1] - 66 }} aria-hidden="true">
      <b>{m.waiting.length === 1 ? m.waiting[0].title : `${m.waiting.length} orders`}</b>
      <span>{marketOpen ? 'buying now' : `arrives ${dayTime(m.waiting[0].opensAt)}`}</span>
      {!marketOpen && <span className="cd">{countdown(m.waiting[0].opensAt - now)}</span>}
    </div>
  ) : null
  const noteEl = m.notes.length ? item('note', M.NOTE_AT[0], M.NOTE_AT[1], 44, 54, <Svg svg={A.NOTE_SVG} w={44} h={54} vb="-22 -52 44 54" />,
    `Note from ${m.parent}: ${m.notes[m.notes.length - 1].text}${readOnly ? '' : '. React'}`, () => open({ k: 'note', id: m.notes[m.notes.length - 1].id }), 400) : null

  const fireflies = night && !reduced ? Array.from({ length: 10 }, (_, i) => <span key={i} className="ff" style={{ left: 60 + ((i * 53) % 480), top: 380 + ((i * 37) % 170), animationDelay: `-${i * 0.9}s` }} />) : null

  const label = `${m.name}${readOnly ? ` (read-only)` : ''}`
  const description = describe(m, time, marketOpen)
  const full = mode === 'full'

  return (
    <section ref={root} className={`gl ${mode} t-${time} w-${m.weather} ${reduced ? 'rm' : ''} ${paused ? 'paused' : ''} ${arranging ? 'arranging' : ''}`}
      aria-label={label} aria-describedby={descId} style={{ ['--gw' as string]: `${size.w}px`, ['--s' as string]: s }}>
      <div className="gl-sky" style={{ background: `linear-gradient(180deg, ${sky[0]}, ${sky[1]} 62%)` }} aria-hidden="true">
        {time === 'night' && <div className="stars">{STARS.map(([x, y], i) => <i key={i} style={{ left: `${x}%`, top: `${y * 48}%`, animationDelay: `-${i % 5}s` }} className={i % 4 ? '' : 'tw'} />)}</div>}
        {time === 'evening' && <div className="stars few">{STARS.slice(0, 12).map(([x, y], i) => <i key={i} style={{ left: `${x}%`, top: `${y * 30}%` }} />)}</div>}
        {m.weather === 'rainbow' && !night && <div className="rainbow" dangerouslySetInnerHTML={{ __html: A.RAINBOW_SVG }} />}
        {showSun && <div className="sun" style={{ left: `${sun[0] * 100}%`, top: `${sun[1] * 58}%` }}>{(m.weather === 'sun' || m.weather === 'rainbow') && <span className="rays" />}<span className={`disc ${time}`} /></div>}
        {night && <div className="moon" style={{ left: `${A.SUN_AT[time][0] * 100}%`, top: `${A.SUN_AT[time][1] * 58}%` }}><span /></div>}
        <div className="clouds">{Array.from({ length: cloudN }, (_, i) => <span key={i} className="cloud" style={{ top: `${4 + ((i * 13) % 30)}%`, width: 90 + ((i * 47) % 70), height: 38 + ((i * 17) % 24), animationDuration: `${70 + i * 17}s`, animationDelay: `-${i * 23}s`, opacity: night ? 0.5 : 0.95 }} dangerouslySetInnerHTML={{ __html: A.CLOUD_SVG(night ? '#7f879f' : cloudCol) }} />)}</div>
      </div>

      <div ref={scroller} className="gl-scroll" onScroll={scrolled} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        onClick={(e) => { if (!arranging && !(e.target as Element).closest('button') && (e.clientY - root.current!.getBoundingClientRect().top) / s < M.LAWN - 60) open({ k: 'weather' }) }}>
        <div className="gl-world" style={{ width: M.W * s, height: M.H * s }}>
          <div className="gl-layers" style={{ transform: `scale(${s})` }}>
            <div ref={far} className="gl-par" aria-hidden="true"><Svg svg={farSvg} w={M.W * 1.7} h={M.H} vb={`0 0 ${M.W * 1.7} ${M.H}`} style={{ width: M.W * 1.7, height: M.H }} /></div>
            <div ref={mid} className="gl-par" aria-hidden="true"><Svg svg={midSvg} w={M.W * 1.4} h={M.H} vb={`0 0 ${M.W * 1.4} ${M.H}`} style={{ width: M.W * 1.4, height: M.H }} /></div>
            <div className="gl-ground" aria-hidden="true"><Svg svg={groundSvg} w={M.W} h={M.H} vb={`0 0 ${M.W} ${M.H}`} /></div>
            {bedEls}
            {gate}{lockEls}{extraEls}{decorEls}{plantsEls}{trayEl}{trayTag}{noteEl}{creatureEls}{bfEls}{spotEls}
            <div className="gl-tint" style={{ background: A.TINT[time] }} aria-hidden="true" />
            {night && M.EXTRAS.lights.has(m) && <div className="gl-glow" aria-hidden="true"><Svg svg={A.lightsSVG(M.W, M.FENCE_Y - 30, true)} w={M.W} h={M.H} vb={`0 0 ${M.W} ${M.H}`} /></div>}
            {fireflies && <div className="gl-ffs" aria-hidden="true">{fireflies}</div>}
            <div ref={fore} className="gl-fore" aria-hidden="true">{Array.from({ length: 16 }, (_, i) => <span key={i} className="tuft" style={{ left: i * 46 - 20, animationDelay: `-${i * 0.7}s` }}><Svg svg={A.tuftSVG(i)} w={36} h={34} vb="-18 -32 36 34" /></span>)}</div>
          </div>
        </div>
      </div>

      {(m.weather === 'rain') && <div className="gl-rain" aria-hidden="true"><i /><i className="r2" /></div>}
      <div className="gl-fx" aria-hidden="true">{fx.map((f) => <FxEl key={f.id} f={f} />)}</div>

      {/* HUD: weather, full screen, jar, toast */}
      <button type="button" className="gl-wx" onClick={() => open({ k: 'weather' })} aria-haspopup="dialog">
        <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden="true" dangerouslySetInnerHTML={{ __html: A.WX_ICON[m.weather] }} />
        {M.WEATHER_WORDS[m.weather].name} {m.weather === 'rain' ? '· watering' : `so far in ${m.monthLabel}`}
      </button>
      {!full && props.onExpand && <button type="button" className="gl-hud gl-expand" onClick={props.onExpand} aria-label="Open the garden full screen"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" /></svg></button>}
      {full && <>
        <button type="button" className="gl-hud gl-pan l" onClick={() => scroller.current?.scrollBy({ left: -size.w * 0.6, behavior: reduced ? 'auto' : 'smooth' })} aria-label="Look left"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" stroke="currentColor" strokeWidth="2.4" fill="none" strokeLinecap="round" /></svg></button>
        <button type="button" className="gl-hud gl-pan r" onClick={() => scroller.current?.scrollBy({ left: size.w * 0.6, behavior: reduced ? 'auto' : 'smooth' })} aria-label="Look right"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" stroke="currentColor" strokeWidth="2.4" fill="none" strokeLinecap="round" /></svg></button>
      </>}
      {!arranging && (
        <button ref={jarRef} type="button" className={`gl-jar ${m.pending ? 'full' : ''} ${jarTip ? 'tip' : ''}`} onClick={() => open({ k: 'jar' })}
          aria-label={m.pending ? `Seed jar full: Level ${m.level + 1} reached, waiting for ${m.parent}` : `Seed jar: ${m.credits} of ${m.z} seeds to Level ${m.level + 1}`}>
          <span className="jar-art"><Svg svg={A.jarSVG(m.pending ? 1 : pctNext, m.pending)} w={70} h={95} vb="0 0 70 95" /></span>
          <span className="jar-lbl" aria-hidden="true">{m.pending ? <><b>Level {m.level + 1} reached</b><span>waiting for {m.parent}</span></> : <><b>{m.credits} of {m.z}</b><span>to Level {m.level + 1}</span></>}</span>
        </button>
      )}
      {toast && <div className="gl-toast" aria-hidden="true">{toast}</div>}
      <p id={descId} className="sr-only">{description}</p>
      <div className="sr-only" aria-live="polite">{say}</div>

      {arranging && (
        <div className="gl-arrange" role="group" aria-label="Arrange decorations">
          <p>{picked ? <>Moving <b>{M.DECOR.find((x) => x.id === picked)?.name}</b>: tap a <b>+</b> spot, or drag it.</> : decor.length ? 'Tap a decoration, then a spot. Or drag it.' : 'Decorations arrive as you finish topics and reach levels.'}</p>
          <div className="chips" role="radiogroup" aria-label="Fence">
            {(['rustic', 'picket', 'hedge'] as A.Fence[]).map((f) => {
              const okF = M.fenceOptions(m).find((o) => o.id === f)
              return <button key={f} type="button" role="radio" aria-checked={fence === f} disabled={!okF} onClick={() => props.onFence?.(f)}>{f === 'rustic' ? 'Rustic fence' : f === 'picket' ? 'Picket fence' : 'Hedge'}{!okF && <span className="lk"> · {f === 'picket' ? '6 months' : 'Level 5'}</span>}</button>
            })}
          </div>
          <button type="button" className="b pri wide" onClick={() => { setPicked(null); props.onArrange?.(false) }}>Done</button>
        </div>
      )}

      {/* ------------------------------------------------------------------ sheets */}
      <GSheet open={!!plantSel} title={plantSel ? `${A.SPECIES[plantSel.category].name} · ${plantSel.title}` : ''} onClose={() => setSheet(null)}>
        {plantSel && (() => {
          const vs = M.visualStage(plantSel.steps), nx = M.nextStage(plantSel, now), b = A.plantBox(plantSel.category, vs)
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
            <ul className="rows ps-rows">
              <li className="row-static"><span className="grow">Planted</span><b>{fullDate(plantSel.since)}</b></li>
              {plantSel.value != null && <li className="row-static"><span className="grow">Value now</span><b>{money(plantSel.value)}</b></li>}
              {plantSel.putIn != null && <li className="row-static"><span className="grow">Money put in</span><b>{money(plantSel.putIn)}</b></li>}
            </ul>
            {plantSel.fed && <><h3 className="h3" style={{ marginTop: 14 }}>How it was fed</h3>
              <ul className="rows ps-rows">{plantSel.fed.map((f, i) => <li key={i} className="row-static"><span className="grow">{f.label}<span className="muted small one">{fullDate(f.date)}</span></span><b>{money(f.amount)}</b></li>)}</ul></>}
            <div className="ps-actions">
              {plantSel.lesson && <button type="button" className="b wide" onClick={() => { setSheet(null); props.onLesson?.(plantSel.lesson!.id) }}>Learn about this fund</button>}
              {plantSel.etfs[0] && <button type="button" className="b pri wide" onClick={() => { setSheet(null); props.onFund?.(plantSel.etfs[0]) }}>See fund</button>}
            </div>
            <p className="hint">Practice money. {plantSel.fund ?? plantSel.etfs.join(', ')} is a made-up fund for practice. General information only — not advice about any real fund.</p>
          </>
        })()}
      </GSheet>
      <GSheet open={sheet?.k === 'creature'} title={sheet?.k === 'creature' ? (sheet.id === 'butterfly' ? 'Butterfly' : M.CREATURES.find((c) => c.id === sheet.id)!.name) : ''} onClose={() => setSheet(null)}>
        {sheet?.k === 'creature' && (() => {
          const c = sheet.id === 'butterfly' ? { id: 'butterfly', name: 'Butterfly', topic: 0 } : M.CREATURES.find((x) => x.id === sheet.id)!
          const tip = M.creatureTip(c as M.CreatureDef, m.topic)
          const art = A.CREATURE_SVG[c.id === 'bee' ? 'bee' : c.id]
          return <>
            <div className="cr-say"><span className="cr-art"><Svg svg={art.svg} w={art.w} h={art.h} vb={`${-art.w / 2} ${-art.h + 4} ${art.w} ${art.h}`} /></span><p className="bubble">{tip.line.replace('The butterfly says', 'The butterfly says')}</p></div>
            <p className="small muted">{c.id === 'butterfly' ? `Butterflies visit sunny gardens with more kinds of plant — you have ${plural(m.plants.length, 'kind')}.` : `Arrived when you finished ${M.TOPIC_NAMES[c.topic]}.${c.id === 'possum' ? ' Possums only come out at night.' : ''}`}</p>
            {!readOnly && <button type="button" className="b wide" onClick={() => { setSheet(null); props.onLesson?.(tip.module) }}>Lesson: {tip.lesson}</button>}
          </>
        })()}
      </GSheet>
      <GSheet open={sheet?.k === 'decor' || sheet?.k === 'extra'} title={sheet?.k === 'decor' ? M.DECOR.find((d) => d.id === sheet.id)!.name : sheet?.k === 'extra' ? M.EXTRAS[sheet.id].name : ''} onClose={() => setSheet(null)}>
        {sheet?.k === 'decor' && (() => { const d = M.DECOR.find((x) => x.id === sheet.id)!; return <>
          <p>{d.name} — unlocked because {d.why}.</p>
          <p className="small muted">Decorations come from learning, badges and levels. They're never bought.</p>
          {!readOnly && <button type="button" className="b wide" onClick={() => { setSheet(null); props.onArrange?.(true); setPicked(d.id) }}>Move it</button>}
        </> })()}
        {sheet?.k === 'extra' && <p>{M.EXTRAS[sheet.id].name} — unlocked by {M.EXTRAS[sheet.id].why}.</p>}
      </GSheet>
      <GSheet open={sheet?.k === 'bed'} title={sheet?.k === 'bed' ? `New bed at Level ${sheet.level}` : ''} onClose={() => setSheet(null)}>
        {sheet?.k === 'bed' && <><p>This bed opens at Level {sheet.level}, with room for more kinds of plant.</p><p className="small muted">Different kinds of plant are like different kinds of fund: when one has a quiet season, others can still grow. You're on Level {m.level}.</p></>}
      </GSheet>
      <GSheet open={sheet?.k === 'jar'} title="Seed jar" onClose={() => setSheet(null)}>
        {sheet?.k === 'jar' && <>
          <div className="jar-big"><Svg svg={A.jarSVG(m.pending ? 1 : pctNext, m.pending)} w={70} h={95} vb="0 0 70 95" /></div>
          <p className="center"><b>{m.pending ? `Level ${m.level + 1} reached` : `${m.credits} of ${m.z} seeds`}</b><br /><span className="muted">{m.pending ? `Waiting for ${m.parent} to approve` : `to Level ${m.level + 1}`}</span></p>
          <p className="small muted">Every credit you earn from tasks, shout-outs and lessons is a seed. When the jar is full, {m.parent} approves your milestone and the jar plants {money(m.z)} of practice money in your garden. 1 credit stands for $1 of the family's pledge.</p>
        </>}
      </GSheet>
      <GSheet open={sheet?.k === 'weather'} title={`${M.WEATHER_WORDS[m.weather].name} so far in ${m.monthLabel}`} onClose={() => setSheet(null)}>
        {sheet?.k === 'weather' && <><p className="muted">{m.weatherLine || M.WEATHER_WORDS[m.weather].line} The weather shows how markets moved this calendar month and changes once a month. Your plants keep growing either way — the garden never shrinks.</p><p className="hint">Example market notes, made up for practice.</p></>}
      </GSheet>
      <GSheet open={sheet?.k === 'tray'} title="Seedling tray" onClose={() => setSheet(null)}>
        {sheet?.k === 'tray' && <>
          <p className="muted">Orders wait here until the market opens (Mon–Fri, 10 am–4 pm Sydney). When one is bought, its seedling is planted.</p>
          <ul className="rows ps-rows">{m.waiting.map((w) => <li key={w.id} className="row-static"><span className="grow"><b>{w.title}</b><span className="muted small one">{marketOpen ? 'Buying now: the market is open' : `Arrives ${dayTime(w.opensAt)} · in ${countdown(w.opensAt - now)}`}</span></span><b>{money(w.amount)}</b></li>)}</ul>
          <p className="hint">Practice money.</p>
        </>}
      </GSheet>
      <GSheet open={sheet?.k === 'note'} title={`Note from ${m.parent}`} onClose={() => setSheet(null)}>
        {sheet?.k === 'note' && (() => { const n = m.notes.find((x) => x.id === sheet.id)!; return <>
          <p className="note-text">“{n.text}”</p>
          <p className="small muted">{n.from} · {n.at}</p>
          {readOnly ? (n.reaction ? <p>{m.teen} reacted {n.reaction}</p> : null) : (
            <div className="reacts" role="group" aria-label="React">
              {['❤️', '😊', '🙌', '🌱', '😂'].map((e) => <button key={e} type="button" aria-pressed={n.reaction === e} onClick={() => { props.onReact?.(n.id, e); setSay(`You reacted ${e}`) }}><span aria-hidden="true">{e}</span><span className="sr-only">{({ '❤️': 'Love', '😊': 'Smile', '🙌': 'Hooray', '🌱': 'Growing', '😂': 'Laugh' } as Record<string, string>)[e]}</span></button>)}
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
  const st: CSSProperties = { left: f.x - f.w / 2, top: f.y - f.h / 2, width: f.w, height: f.h }
  return <span ref={ref} className={`gl-fxi ${f.cls ?? ''}`} style={st}>{f.text ?? (f.svg && <svg width="100%" height="100%" viewBox={f.vb} aria-hidden="true" dangerouslySetInnerHTML={{ __html: f.svg }} />)}</span>
}

function NameSheet({ open, name, onClose, onSave }: { open: boolean; name: string; onClose: () => void; onSave: (n: string) => void }) {
  const [v, setV] = useState(name)
  useEffect(() => { if (open) setV(name) }, [open, name])
  const ok = v.trim().length >= 2 && v.trim().length <= 24
  return (
    <GSheet open={open} title="Name your garden" onClose={onClose}>
      <label className="fld"><span>Garden name (shown on the gate)</span><input value={v} maxLength={24} onChange={(e) => setV(e.target.value)} /></label>
      <p className="hint">2 to 24 characters. Only your family sees it.</p>
      <button type="button" className="b pri wide" disabled={!ok} onClick={() => onSave(v.trim())}>Save name</button>
    </GSheet>
  )
}

/* ------------------------------------------------------------------ diversity meter (teaching, never a suggestion) */
export function DiversityCard({ m }: { m: M.GardenModel }) {
  const [open, setOpen] = useState(false)
  const n = m.plants.length
  const line = n === 0 ? 'No plants yet — your first arrives with your first milestone' : n === 1 ? '1 kind of plant so far' : `${n} kinds of plant — ${n >= 4 ? 'bees love variety' : n >= 3 ? 'more variety, more visitors' : 'a good start'}`
  return (
    <section className="card gl-div" aria-labelledby="div-h">
      <div className="row"><h2 id="div-h" className="h3" style={{ margin: 0 }}>Garden variety</h2><button type="button" className="info-btn" onClick={() => setOpen(true)} aria-label="About garden variety"><span aria-hidden="true">i</span></button></div>
      <div className="div-row" aria-hidden="true">{m.plants.map((p) => <span key={p.category} className="div-p"><svg viewBox={`-34 -${A.plantBox(p.category, 3).h - 6} 68 ${A.plantBox(p.category, 3).h}`} width="34" height="34" dangerouslySetInnerHTML={{ __html: A.plantSVG(p.category, 3) }} /></span>)}{Array.from({ length: Math.max(0, 4 - n) }, (_, i) => <span key={i} className="div-p empty" />)}</div>
      <p className="small" style={{ margin: '6px 0 0' }}><b>{line}</b></p>
      <GSheet open={open} title="Why variety?" onClose={() => setOpen(false)}>
        <p>Each kind of plant is a different kind of fund. Spreading money across different kinds means one quiet season for one kind matters less — that's called diversification.</p>
        <p className="small muted">More kinds of plant also bring more creatures to your garden. This is general information to learn from — it never suggests a particular fund.</p>
      </GSheet>
    </section>
  )
}

/* ------------------------------------------------------------------ postcard (saved to the phone; no sharing, no links) */
export async function postcard(m: M.GardenModel, time: A.TimeOfDay): Promise<string> {
  const sky = A.skyColours(time, m.weather)
  const placed = M.placePlants(m), decor = M.decorPlaces(m)
  let g = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${M.W} ${M.H + 70}" width="1200" height="${(M.H + 70) * 2}">`
  g += `<defs><linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset=".55" stop-color="${sky[1]}"/></linearGradient>`
  g += `<linearGradient id="gx-far" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b9dcc0"/><stop offset="1" stop-color="#93c59a"/></linearGradient><linearGradient id="gx-mid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fd394"/><stop offset="1" stop-color="#7fbf74"/></linearGradient><linearGradient id="gx-lawn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7cc46c"/><stop offset="1" stop-color="#4b9a4a"/></linearGradient><pattern id="gx-tex" width="26" height="20" patternUnits="userSpaceOnUse"><path d="M3 15l1-5M7 17l1.5-6M15 9l1-4" stroke="#3f8a3c" stroke-width="1.2" opacity=".55"/></pattern></defs>`
  g += `<rect width="${M.W}" height="${M.H}" fill="url(#sk)"/>`
  if (m.weather === 'rainbow') g += `<g transform="translate(60 40) scale(1.2 1)">${A.RAINBOW_SVG.replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g>`
  g += A.farHillsSVG(M.W) + A.midHillsSVG(M.W) + A.lawnSVG(M.W, M.H, M.LAWN) + A.fenceSVG(m.fence ?? 'rustic', M.W, M.FENCE_Y, 40, 116)
  if (M.EXTRAS.lights.has(m)) g += A.lightsSVG(M.W, M.FENCE_Y - 30, false)
  if (M.EXTRAS.stones.has(m)) g += A.STONES(M.STONES_AT)
  for (const b of M.BEDS) g += `<g transform="translate(${b.x} ${b.y})">${A.bedSVG(b.w, m.level >= b.level)}</g>`
  const items: [number, string][] = []
  items.push([M.GATE[1], `<g transform="translate(${M.GATE[0]} ${M.GATE[1]})">${A.gateSVG(m.name, m.fence ?? 'rustic')}</g>`])
  for (const { d, spot } of decor) items.push([spot.y, `<g transform="translate(${spot.x} ${spot.y})">${A.DECOR_SVG[d.id].svg}</g>`])
  for (const { p, x, y } of placed) items.push([y, `<g transform="translate(${x} ${y})">${A.plantSVG(p.category, M.visualStage(p.steps))}</g>`])
  for (const c of M.CREATURES.filter((c) => m.features.includes(c.topic) && !c.night && c.id !== 'bee')) {
    const pos: Record<string, [number, number]> = { rosella: [300, M.FENCE_Y - 28], kookaburra: [140, M.FENCE_Y - 28], lizard: [186, 540], echidna: [520, 524] }
    const q = pos[c.id]
    if (q) items.push([q[1], `<g transform="translate(${q[0]} ${q[1]})">${A.CREATURE_SVG[c.id].svg}</g>`])
  }
  items.sort((a, b) => a[0] - b[0]).forEach(([, s]) => { g += s })
  if (time === 'night' || time === 'evening') g += `<rect y="230" width="${M.W}" height="${M.H - 230}" fill="${A.TINT[time]}"/>`
  const when = new Date().toLocaleDateString('en-AU', { month: 'long', year: 'numeric' })
  const esc = (t: string) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)
  g += `<rect y="${M.H}" width="${M.W}" height="70" fill="#fffdf5"/><text x="24" y="${M.H + 32}" font-family="system-ui, sans-serif" font-size="22" font-weight="700" fill="#13201b">${esc(m.name)}</text><text x="24" y="${M.H + 56}" font-family="system-ui, sans-serif" font-size="14" fill="#5b6b64">${when} · ${plural(m.plants.length, 'kind')} of plant · Level ${m.level}</text>`
  g += `<rect x="4" y="4" width="${M.W - 8}" height="${M.H + 62}" fill="none" stroke="#fff" stroke-width="8" rx="10"/></svg>`
  const img = new Image()
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(g)}`
  await img.decode()
  const c = document.createElement('canvas')
  c.width = 1200; c.height = (M.H + 70) * 2
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return c.toDataURL('image/png')
}
