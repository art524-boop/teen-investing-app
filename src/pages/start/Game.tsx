// Start screen, after "I'm a teen" (Stage 13b): a 60-second "build your garden" game in six steps.
// Every step is a tap, swipe or drag, and every drag or swipe has a tap (and keyboard) way too.
// Under 10 words of our own text per screen. Progress dots at the top; Back and Skip always there.
// Reduced motion: still pictures, nothing flies. Sounds only after a tap (the audio is made on the
// first tap). The first name and animal stay on this phone (localStorage); nothing about the game is
// sent to the server except the anonymous funnel counts (which step was shown, no name).
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react'
import { Link } from '../../lib/router'
import { Icon, reducedMotion } from '../../components/rd'
import { AVATARS } from '../../lib/avatars'
import { CREATURE_SVG, REACT_SVG, SEED_SVG, VISITOR_SVG, bedSVG, gateArt, jarSVG, plantBox, plantSVG } from '../../garden/art'
import { track } from '../../lib/track'
import './game.css'
import { APP_NAME } from '../../lib/app'
import { Animal } from '../../art/Art'

const STEPS = [
  { key: 'yours', name: 'Make it yours', hint: 'Pick an animal and type your first name.' },
  { key: 'earn', name: 'Earn', hint: 'Tap each chore bubble to earn seeds for your jar.' },
  { key: 'learn', name: 'Learn', hint: 'True or false: an ETF holds lots of companies. Swipe the card right for true or left for false, or use the buttons.' },
  { key: 'plant', name: 'Plant', hint: 'Your jar is full. Drag the seed into the garden bed, or tap the seed.' },
  { key: 'grow', name: 'Grow', hint: 'Drag the sun across the sky, or pick 1, 3 or 5 years. An example, not a promise.' },
  { key: 'finish', name: 'Ready', hint: '' },
] as const
type StepKey = (typeof STEPS)[number]['key']
const N = STEPS.length

/** Garden animals from the avatar set (the sunflower and dolphin don't live in a garden). */
export const ANIMALS = AVATARS.filter((a) => ['koala', 'kangaroo', 'wombat', 'platypus', 'owl', 'frog'].includes(a.key))
export const CHORES = ['Mow the lawn', 'Walk the dog', 'Help with dinner'] as const
const PER = 10, FULL = 30, BONUS = 5
const YEARS = [0, 1, 3, 5] as const
/** Where the sun sits for each stop (left %, top %): an arc across the sky. */
const SUN_AT: Record<number, [number, number]> = { 0: [6, 44], 1: [30, 14], 3: [60, 6], 5: [86, 26] }
/** Plant stage for each stop: sprout, young, mature, flourishing tree. */
const STAGE_AT: Record<number, number> = { 0: 1, 1: 2, 3: 3, 5: 4 }

const NAME_KEY = 'my-garden-name', ANIMAL_KEY = 'my-garden-animal'
function load(k: string): string { try { return localStorage.getItem(k) ?? '' } catch { return '' } }
function keep(k: string, v: string) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k) } catch { /* private mode: this visit only */ } }
/** Letters, spaces, hyphens and apostrophes; at most 16. */
export const cleanName = (v: string) => v.replace(/[^\p{L}\p{M}' -]/gu, '').replace(/\s{2,}/g, ' ').slice(0, 16)
export const gardenOf = (name: string) => (name.trim() ? `${name.trim()}'s garden` : 'Your garden')

/* ------------------------------------------------------------------ sound (only after a tap) */

let ac: AudioContext | null = null
let quiet = (() => { try { return localStorage.getItem('game-quiet') === '1' } catch { return false } })()
function audio(): AudioContext | null {
  if (quiet) return null
  try {
    if (!ac) {
      const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!C) return null
      ac = new C()
    }
    if (ac.state === 'suspended') void ac.resume()
    return ac
  } catch { return null }
}
function tone(a: AudioContext, f0: number, f1: number, at: number, dur: number, type: OscillatorType = 'sine', vol = 0.05) {
  const o = a.createOscillator(), g = a.createGain()
  o.type = type
  o.frequency.setValueAtTime(f0, a.currentTime + at)
  o.frequency.exponentialRampToValueAtTime(f1, a.currentTime + at + dur)
  g.gain.setValueAtTime(0.0001, a.currentTime + at)
  g.gain.exponentialRampToValueAtTime(vol, a.currentTime + at + 0.015)
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + at + dur)
  o.connect(g).connect(a.destination)
  o.start(a.currentTime + at); o.stop(a.currentTime + at + dur + 0.02)
}
const sound = {
  pop() { const a = audio(); if (a) tone(a, 520, 980, 0, 0.12, 'triangle') },
  chime() { const a = audio(); if (a) { tone(a, 660, 660, 0, 0.18); tone(a, 880, 880, 0.12, 0.22); tone(a, 1320, 1320, 0.26, 0.3) } },
  /** A short kookaburra laugh: rising "koo-koo-kaa-kaa" chuckles. */
  laugh() {
    const a = audio(); if (!a) return
    const notes = [[700, 900], [760, 1000], [820, 1150], [900, 1300], [980, 1400], [1050, 1500], [1100, 1550], [980, 1350], [900, 1200], [820, 1050]]
    notes.forEach(([f0, f1], i) => tone(a, f0, f1, i * 0.09, 0.07, 'sawtooth', 0.025))
  },
}
function buzz(ms = 25) { try { if (!reducedMotion()) navigator.vibrate?.(ms) } catch { /* not supported */ } }

/* ------------------------------------------------------------------ art helpers */

const Svg = ({ vb, html, className, style, fill }: { vb: string; html: string; className?: string; style?: CSSProperties; fill?: boolean }) =>
  <svg className={className} style={style} viewBox={vb} preserveAspectRatio={fill ? 'none' : undefined} aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: html }} />

const HILLS = '<path d="M0 132Q90 104 186 126T360 118V200H0Z" fill="#acdaa2"/><path d="M0 156Q120 138 240 154T360 150V200H0Z" fill="#82c674"/>'
const CLOUD = '<g fill="#fff"><ellipse cx="40" cy="20" rx="36" ry="11"/><ellipse cx="54" cy="13" rx="20" ry="12"/></g>'
const SUN = '<circle cx="30" cy="30" r="28" fill="#ffc83d" opacity=".25"/><circle cx="30" cy="30" r="18" fill="#ffc83d"/>'

/** A drawing whose base sits on the ground: `h` is its height in scene units (the scene is 200 tall). */
function Piece({ vb, html, left, bottom, h, aspect, className, style }: { vb: string; html: string; left: number; bottom: number; h: number; aspect: number; className?: string; style?: CSSProperties }) {
  return (
    <div className={`gm-piece ${className ?? ''}`} style={{ left: `${left}%`, bottom: `${bottom}%`, height: `${h / 2}%`, aspectRatio: String(aspect), ...style }}>
      <Svg vb={vb} html={html} />
    </div>
  )
}

function Plant({ stage, left = 54 }: { stage: number; left?: number }) {
  const b = plantBox('gl', stage)
  const html = useMemo(() => plantSVG('gl', stage), [stage])
  return <Piece key={stage} className="gm-plant" vb={`${-b.w / 2} ${-b.h} ${b.w} ${b.h + 8}`} html={html} left={left} bottom={9} h={(b.h + 8) * 0.6} aspect={b.w / (b.h + 8)} />
}

const vbOf = (w: number, h: number) => `${-w / 2} ${-h + 2} ${w} ${h + 2}`

/** Seeds flying from one place in the scene to another. */
interface Fly { id: number; x: number; y: number; dx: number; dy: number; delay: number }

/* ------------------------------------------------------------------ the game */

export default function Game({ shown, onExit, onFinished }: { shown: boolean; onExit: () => void; onFinished: () => void }) {
  const [mute, setMute] = useState(quiet)
  const flip = () => { quiet = !mute; setMute(quiet); try { localStorage.setItem('game-quiet', quiet ? '1' : '0') } catch { /* private mode */ } }
  const [step, setStep] = useState(0)
  const [name, setName] = useState(() => cleanName(load(NAME_KEY)))
  const [animal, setAnimal] = useState(() => { const k = load(ANIMAL_KEY); return ANIMALS.some((a) => a.key === k) ? k : '' })
  const [chores, setChores] = useState<boolean[]>([false, false, false])
  const [seeds, setSeeds] = useState(0)
  const [answer, setAnswer] = useState<'right' | 'wrong' | 'skipped' | null>(null)
  const [planted, setPlanted] = useState(false)
  const [years, setYears] = useState(0)
  const [grown, setGrown] = useState(false)
  const [flies, setFlies] = useState<Fly[]>([])
  const [say, setSay] = useState('')
  const [note, setNote] = useState('')
  const scene = useRef<HTMLDivElement>(null)
  const jar = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const moved = useRef(false)
  const timers = useRef<number[]>([])
  useEffect(() => () => timers.current.forEach((t) => clearTimeout(t)), [])
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)) }
  const key: StepKey = STEPS[step].key
  const garden = gardenOf(name)

  // Count each step the first time it is shown (anonymous: which step, nothing else).
  const seen = useRef(new Set<string>())
  useEffect(() => {
    if (!shown || seen.current.has(key)) return
    seen.current.add(key)
    track('start_card', 'visitor', `game-${key}`)
    if (key === 'finish') onFinished()
  }, [key, shown, onFinished])

  const announce = (i: number) => setSay(`Step ${i + 1} of ${N}: ${i === N - 1 ? `${garden} is ready` : STEPS[i].name}. ${STEPS[i].hint}`)
  const go = (i: number) => {
    const k = Math.max(0, Math.min(N - 1, i))
    setStep(k); setNote(''); announce(k)
    // The new step's heading takes focus (after it renders), so a screen reader starts there.
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
    scene.current?.closest('.gm')?.scrollIntoView({ block: 'nearest', behavior: 'auto' })
  }

  /** Seeds fly from `from` to the jar (none with reduced motion). */
  const launch = useCallback((from: Element | null, n: number) => {
    const s = scene.current, j = jar.current
    if (reducedMotion() || !s || !from || !j) return
    const sr = s.getBoundingClientRect(), a = from.getBoundingClientRect(), b = j.getBoundingClientRect()
    const x = a.x + a.width / 2 - sr.x, y = a.y + a.height / 2 - sr.y
    const dx = b.x + b.width / 2 - sr.x - x, dy = b.y + b.height * 0.35 - sr.y - y
    const batch = Array.from({ length: n }, (_, i) => ({ id: Math.random(), x, y, dx: dx + (i - (n - 1) / 2) * 4, dy, delay: i * 70 }))
    setFlies((f) => [...f, ...batch])
    later(() => setFlies((f) => f.filter((q) => !batch.includes(q))), 900 + n * 70)
  }, [])

  /* ---- 1. make it yours */
  const pickAnimal = (k: string) => { setAnimal(k); keep(ANIMAL_KEY, k); sound.pop(); setSay(`${AVATARS.find((a) => a.key === k)?.label ?? ''} picked.`) }
  const typeName = (v: string) => { const c = cleanName(v); setName(c); keep(NAME_KEY, c.trim()) }

  /* ---- 2. earn */
  const tapChore = (i: number, el: HTMLElement) => {
    if (chores[i]) return
    const next = chores.map((c, k) => c || k === i)
    setChores(next)
    sound.pop(); buzz()
    launch(el, 4)
    const land = () => setSeeds((s) => Math.min(FULL, s + PER))
    if (reducedMotion()) land(); else later(land, 650)
    const left = next.filter((c) => !c).length
    setSay(`${CHORES[i]}: done, plus ${PER} seeds.${left ? ` ${left} to go.` : ' Your jar is full!'}`)
  }
  const earned = chores.every(Boolean)

  /* ---- 3. learn */
  const owl = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState(0)
  const dragFrom = useRef<number | null>(null)
  const answerIs = (t: boolean) => {
    if (answer) return
    setDrag(0)
    if (t) {
      setAnswer('right'); sound.chime()
      later(() => launch(owl.current, 3), reducedMotion() ? 0 : 500)
      const land = () => setSeeds((s) => s + BONUS)
      if (reducedMotion()) land(); else later(land, 1100)
      setSay(`Right! An ETF holds lots of companies. The owl brings ${BONUS} bonus seeds.`)
    } else {
      setAnswer('wrong')
      setSay('Not quite: one ETF holds many companies at once. Tap Next to keep going.')
    }
  }
  const cardDown = (e: RPointerEvent<HTMLDivElement>) => { if (answer) return; dragFrom.current = e.clientX; e.currentTarget.setPointerCapture?.(e.pointerId) }
  const cardMove = (e: RPointerEvent<HTMLDivElement>) => { if (dragFrom.current !== null) setDrag(e.clientX - dragFrom.current) }
  const cardUp = () => {
    if (dragFrom.current === null) return
    dragFrom.current = null
    if (drag > 60) answerIs(true); else if (drag < -60) answerIs(false); else setDrag(0)
  }
  const cardKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); answerIs(true) }
    if (e.key === 'ArrowLeft') { e.preventDefault(); answerIs(false) }
  }

  /* ---- 4. plant */
  const bed = useRef<HTMLDivElement>(null)
  const [seedAt, setSeedAt] = useState<{ x: number; y: number } | null>(null)
  const seedFrom = useRef<{ x: number; y: number } | null>(null)
  const plant = () => {
    if (planted) return
    setPlanted(true); setSeedAt(null)
    sound.laugh(); buzz(40)
    setSay('Planted! It sprouted, and a kookaburra is laughing.')
  }
  const seedDown = (e: RPointerEvent<HTMLButtonElement>) => {
    if (planted) return
    moved.current = false
    seedFrom.current = { x: e.clientX, y: e.clientY }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const seedMove = (e: RPointerEvent<HTMLButtonElement>) => {
    const f = seedFrom.current
    if (!f) return
    const d = { x: e.clientX - f.x, y: e.clientY - f.y }
    if (Math.abs(d.x) + Math.abs(d.y) > 6) moved.current = true
    setSeedAt(d)
  }
  const seedUp = (e: RPointerEvent<HTMLButtonElement>) => {
    if (!seedFrom.current) return
    seedFrom.current = null
    if (!moved.current) return // a tap: the click plants it
    const b = bed.current?.getBoundingClientRect()
    const hit = b && e.clientX >= b.left - 16 && e.clientX <= b.right + 16 && e.clientY >= b.top - 30 && e.clientY <= b.bottom + 16
    if (hit) plant(); else setSeedAt(null)
  }
  const seedClick = () => { if (moved.current) { moved.current = false; return } plant() }

  /* ---- 5. grow */
  const sky = useRef<HTMLDivElement>(null)
  const sunDrag = useRef(false)
  const setYear = (y: number) => {
    setYears(y)
    if (y === 5 && !grown) { setGrown(true); sound.chime() }
    setSay(`${y === 0 ? 'Now' : `${y} ${y === 1 ? 'year' : 'years'}`}: ${['a sprout', 'a young tree', 'a tall tree, and a fairy-wren came to visit', 'a big gum tree, and animals came to stay'][YEARS.indexOf(y as 0)]}. Example, not a promise.`)
  }
  const nearest = (clientX: number) => {
    const r = sky.current?.getBoundingClientRect()
    if (!r) return years
    const p = ((clientX - r.left) / r.width) * 100
    return YEARS.reduce((best, y) => (Math.abs(SUN_AT[y][0] - p) < Math.abs(SUN_AT[best][0] - p) ? y : best), 0 as number)
  }
  const sunDown = (e: RPointerEvent<HTMLDivElement>) => { sunDrag.current = true; e.currentTarget.setPointerCapture?.(e.pointerId) }
  const sunMove = (e: RPointerEvent<HTMLDivElement>) => { if (sunDrag.current) { const y = nearest(e.clientX); if (y !== years) setYear(y) } }
  const sunUp = () => { sunDrag.current = false }
  const sunKey = (e: KeyboardEvent) => {
    const i = YEARS.indexOf(years as 0)
    const to = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? i + 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? YEARS.length - 1 : null
    if (to === null) return
    e.preventDefault()
    const k = Math.max(0, Math.min(YEARS.length - 1, to))
    if (YEARS[k] !== years) setYear(YEARS[k])
  }

  /* ---- 6. finish */
  const share = async () => {
    const url = `${window.location.origin}/?for=parents`
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: APP_NAME, text: `Can you set up my ${APP_NAME} garden?`, url })
        setNote('Sent. It opens a page for your parent. They need an invite code to open an account.')
        return
      }
    } catch (e) {
      if ((e as { name?: string })?.name === 'AbortError') return
    }
    try { await navigator.clipboard.writeText(url); setNote('Link copied. Send it to your parent. They need an invite code to open an account.') } catch { setNote(`Send your parent this link: ${url}`) }
  }

  /* ---- nav: Next, Back, Skip */
  const done = [true, earned, !!answer, planted, grown, true][step]
  const next = () => { if (done) go(step + 1) }
  const back = () => { if (step === 0) onExit(); else go(step - 1) }
  const skip = () => {
    if (key === 'finish') {
      const b = document.querySelector<HTMLAnchorElement>('#st-start a')
      b?.scrollIntoView({ block: 'nearest' }); b?.focus({ preventScroll: true })
      return
    }
    // Skipping finishes the step for you, so the next one makes sense.
    if (key === 'earn') { setChores([true, true, true]); setSeeds((s) => Math.max(s, FULL)) }
    if (key === 'learn' && !answer) { setAnswer('skipped'); setSeeds((s) => Math.max(s, FULL)) }
    if (key === 'plant') { setPlanted(true); setSeeds((s) => Math.max(s, FULL)) }
    if (key === 'grow') { setYears(5); setGrown(true); setPlanted(true) }
    go(step + 1)
  }

  /* ---- the picture */
  const av = ANIMALS.find((a) => a.key === animal)
  const sign = useMemo(() => gateArt(garden, 'rustic'), [garden])
  const jarHtml = useMemo(() => jarSVG(Math.min(1, seeds / FULL), seeds >= FULL).replace(/jarclip/g, 'gm-jarclip'), [seeds])
  const bedHtml = useMemo(() => bedSVG(110, true), [])
  const stage = key === 'grow' ? STAGE_AT[years] : key === 'finish' ? 4 : 1
  const showPlant = planted && (key === 'plant' || key === 'grow' || key === 'finish')
  const showJar = key === 'earn' || key === 'learn' || (key === 'plant' && !planted)
  const visitors = key === 'finish' ? 5 : key === 'grow' ? years : 0
  const sun = key === 'grow' ? SUN_AT[years] : null
  const kooka = REACT_SVG.kooka, owlA = REACT_SVG.owl
  const pct = (n: number) => `${n}%`

  const words: Record<StepKey, string> = { yours: '', earn: 'Tap each chore', learn: '', plant: planted ? 'It sprouted!' : 'Drag or tap the seed', grow: 'Example, not a promise.', finish: '' }
  const title = key === 'finish' ? `${garden} is ready` : STEPS[step].name

  return (
    <section className="gm" data-step={key} aria-label="Build your garden: a one-minute game">
      <div className="gm-dots" role="progressbar" aria-label="Game progress" aria-valuemin={1} aria-valuemax={N} aria-valuenow={step + 1} aria-valuetext={`Step ${step + 1} of ${N}: ${STEPS[step].name}`}>
        {STEPS.map((s, i) => <i key={s.key} className={i === step ? 'on' : i < step ? 'ok' : ''} aria-hidden="true" />)}
      </div>
      <button type="button" className="gm-mute" id="game-mute" aria-pressed={mute} onClick={flip}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18V6L7.5 9.5z" fill="currentColor" />{mute ? <path d="M16 9.5l5 5M21 9.5l-5 5" /> : <path d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />}</svg><span className="sr-only">Mute sounds</span></button>
      <div className="gm-card">
        <div className={`gm-scene gm-s-${key}`} ref={scene}>
          <Svg className="gm-bg" vb="0 0 360 200" html={HILLS} fill />
          <Svg className="gm-cloud c1" vb="0 0 80 32" html={CLOUD} />
          <Svg className="gm-cloud c2" vb="0 0 80 32" html={CLOUD} />
          {!sun && <Svg className="gm-sun-still" vb="0 0 60 60" html={SUN} />}

          <Piece className="gm-sign" vb={sign.vb} html={sign.svg} left={2} bottom={8} h={sign.h * 0.8} aspect={sign.w / sign.h} />
          {av && <div key={animal} className="gm-av" style={{ background: av.bg }} aria-hidden="true"><Animal k={av.key} size="100%" /></div>}
          <div className="gm-bed" ref={bed}><Svg vb="-62 -22 124 44" html={bedHtml} /></div>
          {showPlant && <Plant stage={stage} />}

          {visitors >= 3 && <Piece className="gm-vis v1" vb={vbOf(VISITOR_SVG.wren.w, VISITOR_SVG.wren.h)} html={VISITOR_SVG.wren.svg} left={16} bottom={64} h={30} aspect={VISITOR_SVG.wren.w / VISITOR_SVG.wren.h} />}
          {visitors >= 3 && <Piece className="gm-vis v2" vb={vbOf(CREATURE_SVG.butterfly.w, CREATURE_SVG.butterfly.h)} html={CREATURE_SVG.butterfly.svg} left={40} bottom={60} h={20} aspect={CREATURE_SVG.butterfly.w / CREATURE_SVG.butterfly.h} />}
          {visitors >= 5 && <Piece className="gm-vis v3" vb={vbOf(VISITOR_SVG.wombat.w, VISITOR_SVG.wombat.h)} html={VISITOR_SVG.wombat.svg} left={82} bottom={6} h={34} aspect={VISITOR_SVG.wombat.w / VISITOR_SVG.wombat.h} />}
          {visitors >= 5 && <Piece className="gm-vis v4" vb={vbOf(VISITOR_SVG.koala.w, VISITOR_SVG.koala.h)} html={VISITOR_SVG.koala.svg} left={70} bottom={8} h={46} aspect={VISITOR_SVG.koala.w / VISITOR_SVG.koala.h} />}

          {showJar && (
            <div className={`gm-jar${seeds >= FULL ? ' full' : ''}`} ref={jar}>
              <Svg vb="-6 2 82 98" html={jarHtml} />
              <span className="gm-count" aria-hidden="true">{seeds} seeds</span>
            </div>
          )}

          {key === 'earn' && (
            <div className="gm-bubbles" role="group" aria-label="Chores: tap each one">
              {CHORES.map((c, i) => (
                <button key={c} type="button" className={`gm-bubble b${i}${chores[i] ? ' popped' : ''}`} aria-pressed={chores[i]}
                  aria-label={chores[i] ? `${c}: done` : `${c}: tap to earn ${PER} seeds`} onClick={(e) => tapChore(i, e.currentTarget)}>
                  <span className="gm-bubble-in">{chores[i] && <span className="gm-tick" aria-hidden="true">✓</span>}{c}</span>
                </button>
              ))}
            </div>
          )}

          {key === 'learn' && (
            <>
              {!answer && (
                <div className="gm-swipe" tabIndex={0} role="group" aria-roledescription="swipe card" aria-labelledby="gm-q" aria-describedby="gm-q-how"
                  style={{ transform: drag ? `translateX(${drag}px) rotate(${drag / 18}deg)` : undefined }}
                  onPointerDown={cardDown} onPointerMove={cardMove} onPointerUp={cardUp} onPointerCancel={() => { dragFrom.current = null; setDrag(0) }} onKeyDown={cardKey}>
                  <span className="gm-swipe-l" aria-hidden="true">←</span>
                  <p id="gm-q">An ETF holds lots of companies</p>
                  <span className="gm-swipe-r" aria-hidden="true">→</span>
                  <span id="gm-q-how" className="sr-only">Swipe right or press the right arrow for true. Swipe left or press the left arrow for false.</span>
                </div>
              )}
              {answer === 'right' && <div className="gm-owl" ref={owl}><Svg vb={owlA.vb} html={owlA.svg} /></div>}
              {answer && answer !== 'skipped' && <p className={`gm-said ${answer}`}>{answer === 'right' ? 'Right! Bonus seeds.' : 'Not quite: one ETF holds many companies.'}</p>}
            </>
          )}

          {key === 'plant' && !planted && (
            <>
              <svg className="gm-path" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><path d="M92 8Q60 -6 40 30" fill="none" stroke="#fff" strokeWidth="2.4" strokeDasharray="4 5" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>
              <button type="button" className="gm-seed" aria-label="Seed: tap to plant it in the garden bed"
                style={seedAt ? { transform: `translate(${seedAt.x}px, ${seedAt.y}px) scale(1.15)` } : undefined}
                onPointerDown={seedDown} onPointerMove={seedMove} onPointerUp={seedUp} onPointerCancel={() => { seedFrom.current = null; setSeedAt(null) }} onClick={seedClick}>
                <Svg vb="-6 -6 12 12" html={SEED_SVG} />
              </button>
            </>
          )}
          {key === 'plant' && planted && <div className="gm-kooka laughing"><Svg vb={kooka.vb} html={kooka.svg} /></div>}

          {key === 'grow' && (
            <div className="gm-sky" ref={sky}>
              <div className="gm-sun" role="slider" tabIndex={0} aria-label="Sun: drag across the sky to move time on"
                aria-valuemin={0} aria-valuemax={5} aria-valuenow={years} aria-valuetext={years === 0 ? 'Now' : `${years} ${years === 1 ? 'year' : 'years'}`}
                style={{ left: pct(sun![0]), top: pct(sun![1]) }}
                onPointerDown={sunDown} onPointerMove={sunMove} onPointerUp={sunUp} onPointerCancel={sunUp} onKeyDown={sunKey}>
                <Svg vb="0 0 60 60" html={SUN} />
              </div>
            </div>
          )}
          {(key === 'grow' || key === 'finish') && <span className="gm-eg">Example, not a promise.</span>}
          {key === 'grow' && years > 0 && <span className="gm-year" aria-hidden="true">{years} {years === 1 ? 'year' : 'years'}</span>}

          {flies.map((f) => (
            <Svg key={f.id} className="gm-fly" vb="-6 -6 12 12" html={SEED_SVG}
              style={{ left: f.x, top: f.y, '--dx': `${f.dx}px`, '--dy': `${f.dy}px`, animationDelay: `${f.delay}ms` } as CSSProperties} />
          ))}
        </div>

        <div className="gm-body">
          <h2 ref={heading} tabIndex={-1}>{title}</h2>
          {words[key] && key !== 'grow' && <p className="gm-words">{words[key]}</p>}

          {key === 'yours' && (
            <>
              <div className="gm-animals" role="radiogroup" aria-label="Pick an animal">
                {ANIMALS.map((a) => (
                  <button key={a.key} type="button" role="radio" aria-checked={animal === a.key} aria-label={a.label} className={`gm-animal${animal === a.key ? ' on' : ''}`}
                    style={{ background: a.bg }} onClick={() => pickAnimal(a.key)}><Animal k={a.key} size={38} /></button>
                ))}
              </div>
              <label className="gm-name"><span>First name</span>
                <input value={name} maxLength={16} autoComplete="off" autoCapitalize="words" spellCheck={false} enterKeyHint="next" inputMode="text"
                  onChange={(e) => typeName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); next() } }} />
              </label>
            </>
          )}

          {key === 'learn' && !answer && (
            <div className="gm-tf" role="group" aria-label="True or false">
              <button type="button" className="b gm-false" onClick={() => answerIs(false)}>← False</button>
              <button type="button" className="b gm-true" onClick={() => answerIs(true)}>True →</button>
            </div>
          )}

          {key === 'grow' && (
            <div className="gm-years" role="group" aria-label="Years">
              <span className="gm-years-l" aria-hidden="true">Years</span>
              {YEARS.slice(1).map((y) => (
                <button key={y} type="button" className={`gm-yr${years === y ? ' on' : ''}`} aria-pressed={years === y} aria-label={`${y} ${y === 1 ? 'year' : 'years'}`} onClick={() => setYear(y)}>{y}</button>
              ))}
            </div>
          )}

          {key === 'finish' && (
            <>
              <Link className="b wide gm-code" to="/teen/join">I have an invite code</Link>
              {note && <p className="gm-note" role="status">{note}</p>}
            </>
          )}
        </div>

        <div className="gm-foot">
          <button type="button" className="b sm gm-back" onClick={back} aria-label={step === 0 ? 'Back to the start' : 'Back'}><Icon n="back" size={20} /><span className="gm-back-t">Back</span></button>
          {key === 'finish'
            ? <button type="button" className="b pri gm-main gm-share" onClick={() => void share()}>Ask my parent to set it up</button>
            : <button type="button" className={`b pri gm-main${done ? ' go' : ''}`} disabled={!done} onClick={next}>Next</button>}
          <button type="button" className="b sm ghost gm-skip" onClick={skip} aria-label={key === 'finish' ? 'Skip to join or log in' : 'Skip this step'}>Skip</button>
        </div>
      </div>
      <p className="sr-only" aria-live="polite" aria-atomic="true">{say}</p>
    </section>
  )
}
