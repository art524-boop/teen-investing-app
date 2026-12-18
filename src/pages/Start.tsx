import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type Ref } from 'react'
import { Link, Navigate } from '../lib/router'
import { Banner, Icon, reducedMotion, useTitle } from '../components/rd'
import { Spinner } from '../components/ui'
import { lastSide, useAuth } from '../lib/auth'
import { track } from '../lib/track'
import { GENERAL_INFO } from '../lib/glossary'
import { AVATARS } from '../lib/avatars'
import { CAN_SVG, POT_SVG, SPECIES, STAGE_NAMES, bedSVG, jarSVG, plantBox, plantSVG, SEED_SVG, type Cat } from '../garden/art'
import './start.css'

/** Start screen (Stage 13): a "For parents" / "For teens" switch, four interactive cards for each,
 *  then the parent / teen / demo buttons. Nothing is signed in or saved (only which side is shown,
 *  for this visit); it works offline. */
export default function Start() {
  const { loading, session, role, aal } = useAuth()
  useTitle('Welcome')
  if (loading) return <Spinner />
  // Someone is already signed in on this phone: open their side.
  if (session && role === 'parent') return <Navigate to={aal === 'aal2' ? '/parent' : '/parent/two-step'} replace />
  if (session && role === 'teen') return <Navigate to="/teen" replace />
  if (session && role === 'owner') return <Navigate to="/owner" replace />
  return <StartScreen />
}

/* ------------------------------------------------------------------ who the cards are for */

type Side = 'parents' | 'teens'
const SIDES: { v: Side; label: string }[] = [{ v: 'parents', label: 'For parents' }, { v: 'teens', label: 'For teens' }]
const SIDE_KEY = 'start-side'
function readSide(): Side {
  try { return sessionStorage.getItem(SIDE_KEY) === 'teens' ? 'teens' : 'parents' } catch { return 'parents' }
}
function saveSide(s: Side) {
  try { sessionStorage.setItem(SIDE_KEY, s) } catch { /* private mode: remembered for this page view only */ }
}

const DECKS = {
  parents: [
    { key: 'how', name: 'How it works' },
    { key: 'ways', name: 'Three ways to invest' },
    { key: 'control', name: 'You stay in control' },
    { key: 'watch', name: 'Watch it grow' },
  ],
  teens: [
    { key: 'earn', name: 'Earn' },
    { key: 'learn', name: 'Learn' },
    { key: 'garden', name: 'Your garden' },
    { key: 'grow', name: 'Grow' },
  ],
} as const
type Key = (typeof DECKS)[Side][number]['key']

function StartScreen() {
  const last = lastSide()
  const counted = useRef(false)
  const [side, setSide] = useState<Side>(readSide)
  // A deck is only built once it has been shown (the teen cards wait for the switch).
  const [built, setBuilt] = useState<Record<Side, boolean>>(() => ({ parents: side === 'parents', teens: side === 'teens' }))
  const [say, setSay] = useState('')
  const allDone = useRef(false)
  const tabs = useRef<Record<Side, HTMLButtonElement | null>>({ parents: null, teens: null })
  useEffect(() => {
    if (counted.current) return
    counted.current = true
    track('start_viewed')
  }, [])
  const choose = (s: Side, focus = false) => {
    if (focus) tabs.current[s]?.focus()
    if (s === side) return
    setSide(s)
    setBuilt((b) => (b[s] ? b : { ...b, [s]: true }))
    saveSide(s)
    setSay(`Showing the cards ${s === 'parents' ? 'for parents' : 'for teens'}. Card 1 of 4.`)
  }
  // Tabs pattern: arrow keys move between the two tabs (and show them), Home and End too.
  const onKey = (e: KeyboardEvent) => {
    const to = ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key) ? (side === 'parents' ? 'teens' : 'parents') : e.key === 'Home' ? 'parents' : e.key === 'End' ? 'teens' : null
    if (!to) return
    e.preventDefault()
    choose(to, true)
  }
  const finished = useCallback(() => {
    if (allDone.current) return
    allDone.current = true
    track('start_cards_done')
  }, [])
  return (
    <div className="rd-app start s12 s13">
      <header><Banner /></header>
      <main className="rd-main startmain" id="main">
        {new URLSearchParams(window.location.search).get('deleted') === '1' && (
          <p className="okbox" role="status">Your family's data has been deleted and you've been signed out.</p>
        )}
        <div className="st-top">
          <div className="brand st-brand"><span className="logo" aria-hidden="true">🌱</span>Teen Invest</div>
          <h1 className="st-h">Earn. Learn. Invest. Grow.</h1>
          <p className="st-sub">A practice-money investing game for families.</p>
          <div className="st-side" role="tablist" aria-label="Show the cards" onKeyDown={onKey}>
            {SIDES.map((s) => (
              <button key={s.v} type="button" role="tab" id={`st-tab-${s.v}`} aria-controls={`st-panel-${s.v}`} aria-selected={side === s.v}
                tabIndex={side === s.v ? 0 : -1} ref={(el) => { tabs.current[s.v] = el }} onClick={() => choose(s.v)}>
                {s.label}
              </button>
            ))}
          </div>
        </div>
        {SIDES.map((s) => (
          <div key={s.v} id={`st-panel-${s.v}`} role="tabpanel" aria-labelledby={`st-tab-${s.v}`} className="st-panel" hidden={side !== s.v}>
            {built[s.v] && <Story side={s.v} shown={side === s.v} say={setSay} onFinished={finished} />}
          </div>
        ))}
        <p className="sr-only st-say" aria-live="polite" aria-atomic="true">{say}</p>
        <div className="start-btns st-btns" id="st-start">
          <Link className="b pri wide" to="/parent/login">I'm a parent</Link>
          <Link className="b wide teenbtn" to={last === 'teen' ? '/teen/login' : '/teen/join'}>I'm a teen</Link>
          <Link className="b ghost wide st-demo" to="/demo"><span>Try the demo family</span><small>your own private copy</small></Link>
        </div>
        <p className="start-links st-links">
          <Link to="/privacy">Privacy policy</Link> · <Link to="/privacy/teen">Teen privacy guide</Link> · <Link to="/notice">Practice money notice</Link><br />
          General information only, not financial advice.
        </p>
      </main>
    </div>
  )
}

/* ------------------------------------------------------------------ the carousel */

/** setTimeout that is cleared when the screen closes. */
function useLater() {
  const ids = useRef<number[]>([])
  useEffect(() => () => ids.current.forEach((t) => clearTimeout(t)), [])
  return useCallback((fn: () => void, ms: number) => { ids.current.push(window.setTimeout(fn, ms)) }, [])
}

/** Where a flying coin or seed starts and lands, relative to its scene (null with reduced motion). */
type Flight = { x: number; y: number; dx: number; dy: number }
function flight(scene: HTMLElement | null, from: HTMLElement | null, to: HTMLElement | null, fy = 0.5, ty = 0.35): Flight | null {
  if (reducedMotion() || !scene || !from || !to) return null
  const s = scene.getBoundingClientRect(), a = from.getBoundingClientRect(), j = to.getBoundingClientRect()
  const ax = a.x + a.width / 2, ay = a.y + a.height * fy
  return { x: ax - s.x, y: ay - s.y, dx: j.x + j.width / 2 - ax, dy: j.y + j.height * ty - ay }
}

interface CardProps { shown: boolean; done: boolean; onDone: (msg: string) => void; say: (m: string) => void }

function Story({ side, shown, say, onFinished }: { side: Side; shown: boolean; say: (m: string) => void; onFinished: () => void }) {
  const cards = DECKS[side]
  const n = cards.length
  const track_ = useRef<HTMLDivElement>(null)
  const [idx, setIdx] = useState(0)
  const [done, setDone] = useState<Partial<Record<Key, boolean>>>({})
  const [seeds, setSeeds] = useState(0)
  const seen = useRef(new Set<string>())

  // Count each card the first time it is shown.
  useEffect(() => {
    if (!shown) return
    const k = cards[idx].key
    if (seen.current.has(k)) return
    seen.current.add(k)
    track('start_card', 'visitor', k)
  }, [idx, shown, cards])

  // The card in view follows the scroll position (touch swipe, trackpad, Next/Back, dots).
  useEffect(() => {
    const t = track_.current
    if (!t) return
    let raf = 0
    const onScroll = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const w = t.clientWidth
        if (!w) return // hidden deck
        setIdx(Math.max(0, Math.min(n - 1, Math.round(t.scrollLeft / w))))
      })
    }
    t.addEventListener('scroll', onScroll, { passive: true })
    return () => { t.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf) }
  }, [n])

  // Keep the current card lined up when the screen size or orientation changes, or the deck is shown again.
  const idxRef = useRef(idx)
  idxRef.current = idx
  useEffect(() => {
    const t = track_.current
    if (!t || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => { if (t.clientWidth) t.scrollLeft = idxRef.current * t.clientWidth })
    ro.observe(t)
    return () => ro.disconnect()
  }, [])

  const goTo = (i: number) => {
    const t = track_.current
    if (!t) return
    const k = Math.max(0, Math.min(n - 1, i))
    t.scrollTo({ left: k * t.clientWidth, behavior: reducedMotion() ? 'auto' : 'smooth' })
    setIdx(k)
    say(`Card ${k + 1} of ${n}: ${cards[k].name}`)
  }
  const lastKey = cards[n - 1].key
  const finish = useCallback((k: Key, msg: string) => {
    setDone((d) => (d[k] ? d : { ...d, [k]: true }))
    if (msg) say(msg)
    if (k === lastKey) onFinished()
  }, [say, lastKey, onFinished])
  // One stable onDone per card (cards use it in effects).
  const onDone = useMemo(() => Object.fromEntries(cards.map((c) => [c.key, (m: string) => finish(c.key, m)])) as Record<Key, (m: string) => void>, [cards, finish])
  const last = idx === n - 1
  const next = () => {
    if (!last) return goTo(idx + 1)
    const b = document.querySelector<HTMLAnchorElement>('#st-start a')
    b?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' })
    b?.focus({ preventScroll: true })
  }
  const props = (k: Key, i: number): CardProps => ({ shown: shown && i === idx, done: !!done[k], onDone: onDone[k], say })

  return (
    <section className="st-deck" data-side={side} aria-roledescription="carousel" aria-label={side === 'parents' ? 'How Teen Invest works, for parents' : 'How Teen Invest works, for teens'}>
      <div className="st-track" ref={track_}>
        {cards.map((c, i) => (
          <div key={c.key} className={`st-slide${i === idx ? ' cur' : ''}`} role="group" aria-roledescription="card" aria-label={`Card ${i + 1} of ${n}: ${c.name}`} data-card={c.key} inert={i !== idx}>
            {c.key === 'how' && <HowCard {...props(c.key, i)} />}
            {c.key === 'ways' && <WaysCard {...props(c.key, i)} />}
            {c.key === 'control' && <ControlCard {...props(c.key, i)} />}
            {c.key === 'watch' && <GrowCard {...props(c.key, i)} forParents />}
            {c.key === 'earn' && <EarnCard {...props(c.key, i)} seeds={seeds} onEarn={() => setSeeds((s) => s + 10)} />}
            {c.key === 'learn' && <LearnCard {...props(c.key, i)} seeds={seeds} onEarn={() => setSeeds((s) => s + 3)} />}
            {c.key === 'garden' && <GardenCard {...props(c.key, i)} />}
            {c.key === 'grow' && <GrowCard {...props(c.key, i)} />}
          </div>
        ))}
      </div>
      <div className="st-nav">
        <button type="button" className="icon-btn st-back" onClick={() => goTo(idx - 1)} disabled={idx === 0} aria-label="Back to the previous card"><Icon n="back" /></button>
        <div className="st-dots">
          {cards.map((c, i) => (
            <button key={c.key} type="button" className={`st-dot${i === idx ? ' on' : ''}${done[c.key] ? ' ok' : ''}`} onClick={() => goTo(i)} aria-label={`Card ${i + 1}: ${c.name}`} aria-current={i === idx ? 'true' : undefined}><i /></button>
          ))}
        </div>
        <button type="button" className={`b sm pri st-next${done[cards[idx].key] ? ' go' : ''}`} onClick={next}>{last ? 'Done' : 'Next'}</button>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ shared art */

const coinSVG = (n = '') => `<circle cx="24" cy="24" r="17" fill="#ffc83d"/><circle cx="24" cy="24" r="12" fill="none" stroke="#c99400" stroke-width="2"/>${n ? `<text x="24" y="29" text-anchor="middle" font-size="14" font-weight="700" fill="#6e5100">${n}</text>` : ''}`
const Coin = ({ n, className, style }: { n?: string; className?: string; style?: CSSProperties }) =>
  <svg className={className} style={style} viewBox="0 0 48 48" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: coinSVG(n) }} />
const Coins = ({ fly }: { fly: Flight | null }) => (fly ? <>{[0, 1, 2, 3, 4].map((k) => (
  <Coin key={k} className="st-fly" style={{ left: fly.x, top: fly.y, '--dx': `${fly.dx + (k - 2) * 3}px`, '--dy': `${fly.dy}px`, animationDelay: `${k * 70}ms` } as CSSProperties} />
))}</> : null)
const FlyingSeed = ({ fly }: { fly: Flight | null }) => (fly
  ? <svg className="st-fly st-fly-seed" viewBox="-6 -6 12 12" style={{ left: fly.x, top: fly.y, '--dx': `${fly.dx}px`, '--dy': `${fly.dy}px` } as CSSProperties} aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: SEED_SVG }} />
  : null)

/** Two rolling hills, stretched to the scene and pinned to its bottom. */
function hillsSVG(h = 200) {
  return `<path d="M0 ${h * 0.68}Q90 ${h * 0.52} 186 ${h * 0.64}T360 ${h * 0.6}V${h}H0Z" fill="#acdaa2"/><path d="M0 ${h * 0.8}Q120 ${h * 0.7} 240 ${h * 0.79}T360 ${h * 0.76}V${h}H0Z" fill="#82c674"/>`
}
const CLOUD = '<g fill="#fff"><ellipse cx="40" cy="20" rx="36" ry="11"/><ellipse cx="54" cy="13" rx="20" ry="12"/></g>'
/** Lawn along the bottom of a 360-wide picture, running past both edges (the picture can be wider than 360). */
const lawn = (y: number) => `<rect x="-400" y="${y}" width="1160" height="60" fill="#82c674"/>`
/** Sky (the scene's gradient), sun and clouds in the corners, hills along the bottom. */
const Sky = ({ h = 200, sun = true }: { h?: number; sun?: boolean }) => (
  <>
    {sun && <svg className="st-sun" viewBox="0 0 60 60" aria-hidden="true" focusable="false"><circle cx="30" cy="30" r="28" fill="#ffc83d" opacity=".2" /><circle cx="30" cy="30" r="18" fill="#ffc83d" /></svg>}
    <svg className="st-cloud c1" viewBox="0 0 80 32" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: CLOUD }} />
    <svg className="st-cloud c2" viewBox="0 0 80 32" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: CLOUD }} />
    <svg className="st-sky st-hills" viewBox={`0 0 360 ${h}`} preserveAspectRatio="none" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: hillsSVG(h) }} />
  </>
)

function Jar({ id, fill, full = false }: { id: string; fill: number; full?: boolean }) {
  const html = useMemo(() => jarSVG(Math.min(1, fill), full).replace(/jarclip/g, `jarclip-${id}`), [id, fill, full])
  return <svg className="st-jar-svg" viewBox="-6 2 82 98" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: html }} />
}

/** A short "+n" that floats up from the jar and fades (or simply shows, with reduced motion). */
function Pop({ text, show }: { text: string; show: boolean }) {
  return show ? <span className="st-pop" aria-hidden="true">{text}</span> : null
}

/** A soil bed with a seedling once planted, and its tag. */
function Bed({ planted, tag, bedRef }: { planted: boolean; tag: string; bedRef?: Ref<HTMLDivElement> }) {
  const bedHtml = useMemo(() => bedSVG(110, true), [])
  const seedling = useMemo(() => plantSVG('gl', 0), [])
  return (
    <div className="st-bed" ref={bedRef}>
      <svg className="st-bed-svg" viewBox="-62 -22 124 44" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: bedHtml }} />
      {planted && <svg className="st-seedling" viewBox="-56 -98 112 104" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: seedling }} />}
      {planted && <span className="st-tag">{tag}</span>}
    </div>
  )
}

const Body = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="st-body"><h2>{title}</h2>{children}</div>
)
const Status = ({ done, children }: { done: boolean; children: ReactNode }) => <p className={`st-do${done ? ' ok' : ''}`}>{children}</p>

/* ================================================================== parent cards */

/* ------------------------------------------------------------------ P1. How it works */

const HOW_STEPS = [
  'Your teen ticks off a task.',
  'You approve it with one tap.',
  'Credits fill their jar ($1 each).',
  'Milestones invest practice money.',
]
const KANGAROO = AVATARS.find((a) => a.key === 'kangaroo') ?? AVATARS[0]

function HowCard({ done, onDone, say }: CardProps) {
  const scene = useRef<HTMLDivElement>(null)
  const note = useRef<HTMLDivElement>(null)
  const jar = useRef<HTMLDivElement>(null)
  const bed = useRef<HTMLDivElement>(null)
  const later = useLater()
  // 0: task ticked, waiting for you · 1: credits flying · 2: jar full, milestone waiting · 3: seed flying · 4: invested
  const [phase, setPhase] = useState(done ? 4 : 0)
  const [coins, setCoins] = useState<Flight | null>(null)
  const [seed, setSeed] = useState<Flight | null>(null)
  const [pop, setPop] = useState(false)
  const busy = phase === 1 || phase === 3
  const approveTask = () => {
    const land = () => { setCoins(null); setPhase(2); setPop(true); later(() => setPop(false), 1600); say('Approved: plus 10 credits. The jar is full: 100 credits, a milestone. Next, approve the $100 milestone.') }
    const f = flight(scene.current, note.current, jar.current)
    if (!f) return land()
    setPhase(1); setCoins(f); later(land, 850)
  }
  const approveMilestone = () => {
    const land = () => { setSeed(null); setPhase(4); onDone('Milestone approved: $100 of practice money is invested and a plant starts growing. Next card: Three ways to invest.') }
    const f = flight(scene.current, jar.current, bed.current, 0.25, 0.55)
    if (!f) return land()
    setPhase(3); setSeed(f); later(land, 800)
  }
  const act = () => {
    if (busy) return
    if (phase === 0) approveTask()
    else if (phase === 2) approveMilestone()
    else { setPhase(0); setPop(false); say('From the start: your teen has ticked off a task.') }
  }
  const now = [2, 3, 4, 4, 5][phase] // the step happening now (5: all done)
  const msg = [<><b>Jamie</b> ticked off “Mow the lawn”</>, <><b>Approved:</b> +10 credits</>, <><b>Jar full:</b> milestone reached</>, <><b>Approved:</b> $100 milestone</>, <><b>$100 invested</b> · practice money</>][phase]
  const label = phase <= 1 ? 'Approve “Mow the lawn”' : phase <= 3 ? 'Approve the $100 milestone' : 'See it again'
  return (
    <div className="st-card">
      <div className="st-scene st-scene-how" ref={scene}>
        <Sky />
        <div className={`st-note${phase >= 4 ? ' ok' : ''}`} ref={note} aria-hidden="true">
          <span className="st-note-av" style={{ background: KANGAROO.bg }}>{KANGAROO.emoji}</span>
          <span className="st-note-t">{msg}</span>
        </div>
        <div className={`st-jar st-jar-how${phase === 2 ? ' full' : ''}`} ref={jar}>
          <Jar id="how" fill={phase >= 4 ? 0 : phase >= 2 ? 1 : 0.9} full={phase === 2} />
          <span className="st-count">{phase >= 4 ? '0 credits' : `${phase >= 2 ? 100 : 90} credits`}</span>
          <Pop text="+10" show={pop} />
        </div>
        <svg className="st-path" viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true"><path d="M2 14Q50 -6 98 14" fill="none" stroke="#fff" strokeWidth="2.2" strokeDasharray="4 5" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>
        <Bed planted={phase >= 4} tag="$100 · practice" bedRef={bed} />
        <Coins fly={coins} />
        <FlyingSeed fly={seed} />
      </div>
      <Body title="How it works">
        <ol className="st-steps">
          {HOW_STEPS.map((t, i) => {
            const k = i + 1, ok = k < now
            return <li key={k} className={ok ? 'ok' : k === now ? 'now' : ''} aria-current={k === now ? 'step' : undefined}><span className="st-step-n" aria-hidden="true">{ok ? '✓' : k}</span><span>{t}{ok && <span className="sr-only"> Done.</span>}</span></li>
          })}
        </ol>
        {phase >= 4 && <Status done>Done: $100 of practice money is invested, and the next learning topic unlocks.</Status>}
        <button type="button" className={`b sm st-act ${phase >= 4 ? 'ghost' : 'pri'}`} onClick={act} aria-disabled={busy || undefined}>{label}</button>
      </Body>
    </div>
  )
}

/* ------------------------------------------------------------------ P2. Three ways to invest */

type Way = 'steady' | 'milestone' | 'now'
const WAYS: { v: Way; label: string; text: string; beats: string[]; told: string }[] = [
  {
    v: 'steady', label: 'Steady plan',
    text: 'Adds the same amount on a schedule (weekly, fortnightly or monthly) and invests it automatically once it reaches your auto-invest amount.',
    beats: ['$25 added each week', 'Week 1: $25 of $100', 'Week 2: $50 of $100', 'Week 3: $75 of $100', 'Week 4: $100 reached', '$100 invested automatically'],
    told: 'Steady plan: $25 is added each week. At $100 it is invested automatically and a plant grows.',
  },
  {
    v: 'milestone', label: 'Milestones',
    text: 'You set an amount (at least $100). When your teen earns that many credits, you approve and that amount is invested.',
    beats: ['0 of 100 credits', '35 of 100 credits', '70 of 100 credits', '100 credits: milestone', 'You approve: $100 invested'],
    told: 'Milestones: your teen earns 100 credits, you approve, and $100 is invested. A plant grows.',
  },
  {
    v: 'now', label: 'Invest now',
    text: 'Invest free wallet cash in a fund you choose, whenever you like (at least $50 a fund). Outside market hours it waits for the next open.',
    beats: ['You choose a fund and amount', 'Buying at the market price', '$50 invested, once'],
    told: 'Invest now: you choose a fund and an amount, and it is invested once. A plant grows.',
  },
]

/** The mini garden for one way at beat `n` (0 … last). Only the piece added at this beat animates. */
function waysSVG(way: Way, n: number, last: number): string {
  const G = 178
  let s = lawn(G - 8) + `<g transform="translate(252 ${G})">${bedSVG(100, true)}</g>`
  if (n >= last) s += `<g transform="translate(252 ${G}) scale(.6)"><g class="st-w-new st-w-grow">${plantSVG('gl', 2)}</g></g>`
  if (way === 'steady') {
    const fill = n >= last ? 0 : Math.min(4, n) // quarters of the bucket; it empties when invested
    s += `<g transform="translate(46 96) rotate(45) scale(1.45)">${CAN_SVG}</g>`
    // The bucket holds the plan's money until it reaches the auto-invest amount.
    const B = 'M-26-52h52l-6 52h-40Z'
    s += `<g transform="translate(118 ${G})"><path d="${B}" fill="#eef7f9" stroke="#8fb3bd" stroke-width="2.5"/>`
    if (fill) s += `<clipPath id="st-bk"><path d="${B}"/></clipPath><rect x="-30" y="${-13 * fill}" width="60" height="${13 * fill}" fill="#7cc3e0" clip-path="url(#st-bk)"/>`
    for (let i = 1; i < 4; i++) s += `<path d="M14 ${-13 * i}h8" stroke="#8fb3bd" stroke-width="2" stroke-linecap="round"/>`
    s += '</g>'
    if (n >= 1 && n <= 4) s += `<g transform="translate(106 92)"><g class="st-w-new st-w-drop"><path d="M0-9Q7 0 7 4A7 7 0 0 1-7 4Q-7 0 0-9Z" fill="#6cc3e6"/></g></g>`
    if (n === 4) s += `<g transform="translate(118 ${G - 70})"><g class="st-w-new st-w-pop"><circle r="10" fill="#ffc83d"/><path d="M-4.5 0l3 3.2 6-6.4" stroke="#6e5100" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g></g>`
  } else if (way === 'milestone') {
    const p = [0, 0.35, 0.7, 1, 0][Math.min(n, 4)] // the jar starts again once the milestone is invested
    s += `<g transform="translate(84 ${G - 90})">${jarSVG(p, n === 3).replace(/jarclip/g, 'jarclip-ways')}</g>`
  } else if (n === 0) {
    s += `<g transform="translate(112 ${G})"><g class="st-w-new st-w-pop"><g transform="scale(2.4)">${POT_SVG}</g></g></g>`
  } else if (n === 1) {
    // One pot, carried to the bed in one go.
    s += `<g transform="translate(252 ${G - 4})"><g class="st-w-new st-w-carry"><g transform="scale(2.4)">${POT_SVG}</g></g></g>`
  }
  return s
}

function WaysCard({ shown, done, onDone, say }: CardProps) {
  const later = useLater()
  const [way, setWay] = useState<Way>('steady')
  const [beat, setBeat] = useState(0)
  const [run, setRun] = useState(0) // bumps to play the same way again
  const [seen, setSeen] = useState<Set<Way>>(() => new Set())
  const cur = WAYS.find((w) => w.v === way)!
  const lastBeat = cur.beats.length - 1
  // Play the beats only while this card is on screen. Reduced motion: the finished picture straight away.
  useEffect(() => {
    if (!shown) return
    if (reducedMotion()) { setBeat(lastBeat); return }
    setBeat(0)
    let alive = true
    const step = (b: number) => later(() => { if (!alive) return; setBeat(b); if (b < lastBeat) step(b + 1) }, b === 1 ? 600 : 800)
    step(1)
    return () => { alive = false }
  }, [shown, run, lastBeat, later])
  // A way counts as seen once its last beat has shown.
  useEffect(() => {
    if (!shown || beat !== lastBeat || seen.has(way)) return
    const s = new Set(seen).add(way)
    setSeen(s)
    if (s.size === WAYS.length && !done) onDone(`${cur.told} That's all three ways. Next card: You stay in control.`)
    else say(cur.told)
  }, [beat, lastBeat, shown, way, seen, done, onDone, say, cur.told])
  const pick = (w: Way) => {
    setWay(w)
    setBeat(reducedMotion() ? WAYS.find((x) => x.v === w)!.beats.length - 1 : 0) // never show a beat the new way doesn't have
    setRun((r) => r + 1)
  }
  const html = useMemo(() => waysSVG(way, beat, lastBeat), [way, beat, lastBeat])
  const left = WAYS.filter((w) => !seen.has(w.v) && w.v !== way).map((w) => w.label)
  return (
    <div className="st-card">
      <div className="st-scene st-scene-w" data-way={way} data-beat={beat}>
        <Sky />
        <svg key={`${way}-${run}`} className="st-sky st-art" viewBox="0 0 360 200" preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: html }} />
        <span className={`st-month st-beat${beat === lastBeat ? ' ok' : ''}`} aria-hidden="true">{cur.beats[Math.min(beat, lastBeat)]}</span>
      </div>
      <Body title="Three ways to invest">
        <div className="st-ways" role="group" aria-label="Show me">
          {WAYS.map((w) => (
            <button key={w.v} type="button" className={`st-way${w.v === way ? ' on' : ''}${seen.has(w.v) ? ' seen' : ''}`} aria-pressed={w.v === way} onClick={() => pick(w.v)}>{w.label}</button>
          ))}
        </div>
        <p className="st-way-t">{cur.text}</p>
        <Status done={done}>{done ? 'Use one, two or all three. Each one plants practice money in the same garden.' : `Try it: tap ${left.join(' and ') || 'the other ways'}.`}</Status>
      </Body>
    </div>
  )
}

/* ------------------------------------------------------------------ P3. You stay in control */

const COLLECT = ['Nickname', 'Age band', 'Avatar', 'Username']
const NEVER = ['Teen email', 'Phone', 'Birth date', 'Photos', 'Location']

function ControlCard({ shown, done, onDone }: CardProps) {
  // Reading it is the whole card: it counts as done once shown (quietly).
  useEffect(() => { if (shown && !done) onDone('') }, [shown, done, onDone])
  return (
    <div className="st-card st-card-ctl">
      <div className="st-scene st-scene-ctl">
        <Sky />
        <div className="st-profile" aria-hidden="true">
          <span className="st-prof-av" style={{ background: KANGAROO.bg }}>{KANGAROO.emoji}</span>
          <span className="st-prof-t"><b>Jamie</b><span>Age 14 · @jamie_k</span></span>
          <span className="st-prof-lock"><svg viewBox="0 0 24 24" width="22" height="22"><rect x="5" y="10" width="14" height="10" rx="2.5" fill="#2f9a4f" /><path d="M8.5 10V7.5a3.5 3.5 0 0 1 7 0V10" fill="none" stroke="#2f9a4f" strokeWidth="2.2" /></svg></span>
        </div>
      </div>
      <Body title="You stay in control">
        <ul className="st-facts">
          <li>You approve every task and every dollar.</li>
          <li>A PIN locks the parent side on your phone.</li>
          <li>Practice money only: no bank details, no real trades.</li>
        </ul>
        <h3 className="st-h3" id="st-collect">What we collect about your teen</h3>
        <ul className="st-chips" aria-labelledby="st-collect">
          {COLLECT.map((k) => <li key={k}>{k}</li>)}
        </ul>
        <h3 className="st-h3" id="st-never">What we never collect</h3>
        <ul className="st-chips st-never" aria-labelledby="st-never">
          {NEVER.map((k) => <li key={k}><span aria-hidden="true">✕ </span>{k}</li>)}
        </ul>
      </Body>
    </div>
  )
}

/* ================================================================== teen cards */

/* ------------------------------------------------------------------ T1. Earn */

function EarnCard({ seeds, done, onDone, onEarn }: CardProps & { seeds: number; onEarn: () => void }) {
  const scene = useRef<HTMLDivElement>(null)
  const tick = useRef<HTMLButtonElement>(null)
  const jar = useRef<HTMLDivElement>(null)
  const later = useLater()
  const [ticked, setTicked] = useState(done)
  const [fly, setFly] = useState<Flight | null>(null)
  const [pop, setPop] = useState(false)
  const tap = () => {
    if (ticked) return
    setTicked(true)
    const land = () => { setFly(null); onEarn(); onDone('Task done: plus 10 credits in your seed jar. Next card: Learn.'); setPop(true); later(() => setPop(false), 1600) }
    const f = flight(scene.current, tick.current, jar.current)
    if (!f) return land()
    setFly(f)
    later(land, 850)
  }
  return (
    <div className="st-card">
      <div className="st-scene" ref={scene}>
        <Sky />
        <div className="st-task">
          <span className="st-task-ic" aria-hidden="true"><svg viewBox="0 0 32 32" width="30" height="30"><circle cx="16" cy="16" r="15" fill="#e6f5e2" /><path d="M6 22h20" stroke="#4f8f3a" strokeWidth="2.4" strokeLinecap="round" /><path d="M9 22l1.5-6M13 22l.5-7M17 22l-.5-6M21 22l1-7M24 22l1-5" stroke="#6cbf5a" strokeWidth="2" strokeLinecap="round" /></svg></span>
          <span className="st-task-t"><b>Mow the lawn</b><span className="st-task-r"><Coin className="st-mini-coin" />+10 credits</span></span>
          <button type="button" ref={tick} className={`st-tick${ticked ? ' on' : ''}`} onClick={tap} aria-pressed={ticked} aria-label={ticked ? 'Mow the lawn: done' : 'Mark “Mow the lawn” done'}>
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M5 12.5 10 17l9-10" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
        </div>
        <div className="st-jar st-jar-earn" ref={jar}>
          <Jar id="earn" fill={seeds / 100} />
          <span className="st-count">{seeds} seeds</span>
          <Pop text="+10" show={pop} />
        </div>
        <Coins fly={fly} />
      </div>
      <Body title="Earn">
        <p>Do a task at home. Your parent approves it and you earn credits — seeds for your jar.</p>
        <Status done={done}>{done ? '+10 credits! Every credit is a seed in your jar.' : 'Try it: tap the tick.'}</Status>
      </Body>
    </div>
  )
}

/* ------------------------------------------------------------------ T2. Learn */

const ANSWERS = [
  { t: 'A savings account at a bank', ok: false, why: 'an ETF isn’t a bank account. It’s a basket of many companies’ shares.' },
  { t: 'A basket of many companies’ shares you buy in one go', ok: true, why: '' },
  { t: 'A share in just one company', ok: false, why: 'one company’s share is just one company. An ETF holds lots of companies at once.' },
]

function LearnCard({ seeds, done, onDone, onEarn, say }: CardProps & { seeds: number; onEarn: () => void }) {
  const later = useLater()
  const [tried, setTried] = useState<number[]>([])
  const [wrong, setWrong] = useState<number | null>(null)
  const [pop, setPop] = useState(false)
  const pick = (i: number) => {
    if (done) return
    const a = ANSWERS[i]
    setTried((t) => (t.includes(i) ? t : [...t, i]))
    if (a.ok) { setWrong(null); onEarn(); onDone('Correct! Plus 3 seeds. Next card: Your garden.'); setPop(true); later(() => setPop(false), 1600) }
    else { setWrong(i); say(`Not quite — ${a.why} Try again.`) }
  }
  return (
    <div className="st-card">
      <div className="st-scene st-scene-q">
        <Sky h={120} sun={false} />
        <div className="st-book" aria-hidden="true"><svg viewBox="0 0 120 80" width="100%"><path d="M0 8Q30 -2 60 8V72Q30 62 0 72Z" fill="#fff" stroke="#c8d6cf" /><path d="M60 8Q90 -2 120 8V72Q90 62 60 72Z" fill="#fffdf5" stroke="#c8d6cf" />{[0, 1, 2, 3].map((k) => <g key={k}><rect x="10" y={20 + k * 11} width="40" height="4" rx="2" fill="#dfe8e2" /><rect x="70" y={20 + k * 11} width={40 - (k % 2) * 12} height="4" rx="2" fill="#efe4c4" /></g>)}</svg></div>
        <p className="st-q" id="st-q"><span className="st-q-n">Question 1 of 10</span>What is an ETF?</p>
        <div className="st-jar st-jar-learn">
          <Jar id="learn" fill={seeds / 100} />
          <span className="st-count">{seeds} seeds</span>
          <Pop text="+3" show={pop} />
        </div>
      </div>
      <Body title="Learn">
        <p>Pass a 10-question quiz to earn 3 credits.</p>
        <div className="st-opts" role="group" aria-labelledby="st-q">
          {ANSWERS.map((a, i) => {
            const right = done && a.ok, no = tried.includes(i) && !a.ok
            return (
              <button key={i} type="button" className={`st-opt${right ? ' right' : ''}${no ? ' no' : ''}`} onClick={() => pick(i)}>
                <span className="st-opt-k" aria-hidden="true">{right ? '✓' : no ? '✕' : String.fromCharCode(65 + i)}</span>
                <span>{a.t}{right && <span className="sr-only"> (correct)</span>}{no && <span className="sr-only"> (not quite)</span>}</span>
              </button>
            )
          })}
        </div>
        {done
          ? <p className="st-do ok st-fb"><b>Correct! +3 seeds.</b> One ETF lets you own a little of lots of companies.</p>
          : wrong !== null
            ? <p className="st-do st-fb st-not"><b>Not quite —</b> {ANSWERS[wrong].why} Try again: “Not yet” never costs anything.</p>
            : <p className="st-do">Pick an answer.</p>}
      </Body>
    </div>
  )
}

/* ------------------------------------------------------------------ T3. Your garden */

/** Four plants and the kind of fund each one stands for (v6 FCAT, in plain words). x = centre in a 360-wide picture. */
const GARDEN: { c: Cat; x: number; kind: string; what: string }[] = [
  { c: 'gl', x: 64, kind: 'Global shares', what: 'Small pieces of lots of companies around the world, not just in Australia.' },
  { c: 'au', x: 160, kind: 'Australian shares', what: 'Small pieces of lots of Australian companies.' },
  { c: 'pr', x: 240, kind: 'Property', what: 'Companies that own buildings like shopping centres, offices and warehouses.' },
  { c: 'bo', x: 314, kind: 'Bonds', what: 'Loans to governments and companies that pay interest. Usually steadier than shares.' },
]
const PLANT_K = 0.6, PLANT_STAGE = 2, GARDEN_G = 186

function GardenCard({ done, onDone, say }: CardProps) {
  const [sel, setSel] = useState<Cat | null>(null)
  const plants = useMemo(() => GARDEN.map((p) => {
    const b = plantBox(p.c, PLANT_STAGE)
    return { ...p, b, svg: plantSVG(p.c, PLANT_STAGE) }
  }), [])
  const pick = (p: (typeof GARDEN)[number]) => {
    setSel(p.c)
    const msg = `${SPECIES[p.c].name}: ${p.kind}. ${p.what}`
    if (!done) onDone(`${msg} Tap the others too. Next card: Grow.`)
    else say(msg)
  }
  const cur = GARDEN.find((p) => p.c === sel)
  return (
    <div className="st-card">
      <div className="st-scene st-scene-gd">
        <Sky />
        <svg className="st-sky st-art" viewBox="0 0 360 200" preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: lawn(GARDEN_G - 10) }} />
        <div className="st-plants" role="group" aria-label="Plants: tap one to see what it is">
          {plants.map((p) => (
            <button key={p.c} type="button" className={`st-plant${sel === p.c ? ' on' : ''}`} aria-pressed={sel === p.c} onClick={() => pick(p)}
              style={{ left: `${(p.x / 360) * 100}%`, bottom: `${((200 - GARDEN_G - 4) / 200) * 100}%`, height: `${((p.b.h + 8) * PLANT_K / 200) * 100}%`, aspectRatio: `${p.b.w} / ${p.b.h + 8}` }}>
              <svg viewBox={`${-p.b.w / 2} ${-p.b.h} ${p.b.w} ${p.b.h + 8}`} aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: p.svg }} />
              <span className="sr-only">{SPECIES[p.c].name}</span>
            </button>
          ))}
        </div>
        {cur && <span key={cur.c} className="st-plant-tag" aria-hidden="true"><b>{SPECIES[cur.c].name}</b> · {cur.kind}</span>}
      </div>
      <Body title="Your garden">
        <p>Each plant stands for a kind of fund your parent invests in for you. Your parent chooses the funds.</p>
        {cur
          ? <p className="st-fb st-plant-info"><b>{SPECIES[cur.c].name}: {cur.kind}.</b> {cur.what}</p>
          : <Status done={false}>Try it: tap a plant.</Status>}
        <p className="st-gi">{GENERAL_INFO}</p>
      </Body>
    </div>
  )
}

/* ------------------------------------------------------------------ Grow (teens) and Watch it grow (parents) */

/** Three plants, each planted by a deposit (months 0, 6 and 12), growing with time. */
const PLANTS: { c: Cat; at: number; x: number }[] = [{ c: 'gl', at: 0, x: 72 }, { c: 'au', at: 6, x: 184 }, { c: 'pr', at: 12, x: 292 }]
/** Visual stage after `e` months: seedling, sprout, young, mature. */
const stageAt = (e: number) => (e < 0 ? -1 : e < 3 ? 0 : e < 7 ? 1 : e < 12 ? 2 : 3)
const K = 0.6, GROUND = 186
const stageName = (v: number) => (STAGE_NAMES as readonly string[])[v] ?? ''

function gardenSVG(month: number, grew: Set<number>) {
  let s = lawn(GROUND - 8)
  PLANTS.forEach((p, i) => {
    s += `<g transform="translate(${p.x} ${GROUND})">${bedSVG(78, true)}</g>`
    const vs = stageAt(month - p.at)
    if (vs >= 0) s += `<g transform="translate(${p.x} ${GROUND}) scale(${vs <= 1 ? 0.8 : K})"><g class="st-pl${grew.has(i) ? ' grew' : ''}">${plantSVG(p.c, vs)}</g></g>`
  })
  return s
}

function GrowCard({ done, onDone, forParents = false }: CardProps & { forParents?: boolean }) {
  const [month, setMonth] = useState(0)
  const prev = useRef<number[]>(PLANTS.map((p) => stageAt(0 - p.at)))
  const stages = PLANTS.map((p) => stageAt(month - p.at))
  const grew = new Set<number>()
  stages.forEach((v, i) => { if (v > prev.current[i]) grew.add(i) })
  useEffect(() => { prev.current = stages })
  const html = gardenSVG(month, grew)
  const desc = (i: number) => (stages[i] < 0 ? 'not planted yet' : stageName(stages[i]).toLowerCase())
  const text = `Month ${month}: ` + PLANTS.map((p, i) => `${SPECIES[p.c].name.toLowerCase()} ${desc(i)}`).join(', ')
  const change = (m: number) => {
    setMonth(m)
    if (m >= 24 && !done) onDone(forParents ? 'Two years on, in this example: every plant has grown. Choose how to start below.' : 'Two years on: every plant has grown. Choose how to start below.')
  }
  const id = forParents ? 'st-months-p' : 'st-months'
  return (
    <div className="st-card">
      <div className="st-scene st-scene-g">
        <Sky h={210} />
        <svg className="st-sky st-art" viewBox="0 0 360 210" preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: html }} />
        <span className="st-month" aria-hidden="true">{forParents && <span className="st-eg-tag">Example</span>}Month {month}</span>
      </div>
      <Body title={forParents ? 'Watch it grow' : 'Grow'}>
        {forParents
          ? <p><b>An example, not a promise.</b> Plants grow with deposits and time and never shrink. Dollar values can go down as well as up.</p>
          : <p className="st-rule">Plants grow with deposits and time — never shrink.</p>}
        <ul className="st-legend" aria-label={forParents ? 'Plants in this example' : 'Your plants'}>
          {PLANTS.map((p, i) => (
            <li key={p.c} className={stages[i] < 0 ? 'wait' : ''}><b>{SPECIES[p.c].name}</b><span>{stages[i] < 0 ? `From month ${p.at}` : stageName(stages[i])}</span></li>
          ))}
        </ul>
        <div className="st-range">
          <span className="st-range-l"><label htmlFor={id}>Months: 0–24</label><output htmlFor={id} aria-hidden="true">{month} {month === 1 ? 'month' : 'months'}</output></span>
          <input id={id} type="range" min={0} max={24} step={1} value={month} onChange={(e) => change(Number(e.target.value))} aria-valuetext={text} />
        </div>
        <Status done={done}>{done ? (forParents ? 'Two years of deposits and time, in this example.' : 'Two years of deposits and time: a garden in full leaf.') : 'Try it: slide to 24 months.'}</Status>
        {forParents && <p className="st-gi">{GENERAL_INFO}</p>}
      </Body>
    </div>
  )
}
