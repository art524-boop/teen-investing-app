import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ComponentType, type ReactNode, type Ref } from 'react'
import { Link, Navigate, useLocation, useNavigate } from '../lib/router'
import { Banner, Icon, reducedMotion, useTitle } from '../components/rd'
import { Spinner } from '../components/ui'
import { lastSide, useAuth } from '../lib/auth'
import { track } from '../lib/track'
import { GENERAL_INFO } from '../lib/glossary'
import { AVATARS } from '../lib/avatars'
import { bedSVG, jarSVG, plantSVG, SEED_SVG, type Cat } from '../garden/art'
import { WayPic } from '../art/WayPic'
import { WAYS, WAY_WORDS } from '../lib/ways'
import './start.css'
import { APP_NAME } from '../lib/app'
import { ExampleLine } from '../components/ExampleLine'
import { Animal, Logo } from '../art/Art'

/** The teens' game is only loaded once "I'm a teen" is chosen. If it can't load (offline before
 *  the app has been saved on this phone), a short note and "Try again" show instead. */
type GameProps = { shown: boolean; onExit: () => void; onFinished: () => void }
function gameLoader(retry: () => void) {
  return lazy<ComponentType<GameProps>>(() => import('./start/Game').catch(() => ({
    default: (() => (
      <div className="st-game-wait" role="status">
        <p>The game needs the internet the first time.</p>
        <button type="button" className="b sm" onClick={retry}>Try again</button>
      </div>
    )),
  })))
}

/** Start screen: first "I'm a parent" / "I'm a teen" (or a demo code). Choosing opens the parent tour
 *  (four cards, the three ways to invest first) or the teens' one-minute "build your garden" game straight away, with the
 *  ways to join or log in always along the bottom. The choice lives in the address (/?for=parents or
 *  /?for=teens), so the phone's Back button goes back to the choice and a link can open a side.
 *  Nothing is signed in or saved; it works offline. */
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
/** What each choice opens, and where to go from there. */
const SIDES: Record<Side, { title: string; join: { to: string; label: string }; login: string }> = {
  parents: { title: 'Parent tour', join: { to: '/parent/signup', label: 'Create account' }, login: '/parent/login' },
  teens: { title: 'Teen game', join: { to: '/teen/join', label: 'Join with a code' }, login: '/teen/login' },
}

const DECKS = {
  parents: [
    { key: 'ways', name: 'Three ways to invest', next: 'Next: what your teen learns' },
    { key: 'learn', name: 'Your teen learns how it works', next: 'Next: how credits work' },
    { key: 'how', name: 'Tasks and lessons earn credits', next: 'Next: what you control' },
    { key: 'control', name: 'You stay in control', next: '' },
  ],
} as const
type Key = (typeof DECKS)['parents'][number]['key']

function StartScreen() {
  const { search } = useLocation()
  const q = new URLSearchParams(search)
  const chosen = q.get('for')
  const side: Side | null = chosen === 'parents' || chosen === 'teens' ? chosen : null
  const counted = useRef(false)
  const allDone = useRef(false)
  useEffect(() => {
    if (counted.current) return
    counted.current = true
    track('start_viewed')
  }, [])
  const finished = useCallback(() => {
    if (allDone.current) return
    allDone.current = true
    track('start_cards_done')
  }, [])
  // After a choice (or Back), the new heading takes focus, so a screen reader starts there.
  const heading = useRef<HTMLHeadingElement>(null)
  const shownSide = useRef(side)
  useEffect(() => {
    if (shownSide.current === side) return
    shownSide.current = side
    heading.current?.focus({ preventScroll: true })
  }, [side])
  return (
    <div className="rd-app start s12 s13">
      <header><Banner /></header>
      <main className="rd-main startmain" id="main">
        {side ? <SideView key={side} side={side} heading={heading} onFinished={finished} /> : <Choose heading={heading} deleted={q.get('deleted') === '1'} />}
        <p className="start-links st-links">
          <Link to="/how-it-works">How it works</Link> · <Link to="/safety">Safety</Link> · <Link to="/cost">What it costs</Link> · <Link to="/about">About us</Link><br />
          <Link to="/legal/privacy">Privacy policy</Link> · <Link to="/legal/teen_guide">Teen guide</Link> · <Link to="/legal">Legal documents</Link> · <Link to="/accessibility">Accessibility</Link><br />
          General information only, not financial advice.
        </p>
      </main>
    </div>
  )
}

/** The first screen: who is here? */
function Choose({ heading, deleted }: { heading: Ref<HTMLHeadingElement>; deleted: boolean }) {
  const garden = useMemo(gardenSVG, [])
  return (
    <>
      <div className="st-top">
        {deleted && <p className="okbox" role="status">Your family's data has been deleted and you've been signed out.</p>}
        <div className="brand st-brand"><Logo size={34} />{APP_NAME}</div>
        <h1 className="st-h" ref={heading} tabIndex={-1}>Parents invest. Teens learn how it works.</h1>
        <p className="st-sub">A family investing app for Australian teens.</p>
        <ExampleLine />
      </div>
      <div className="st-hero st-scene st-scene-g" aria-hidden="true">
        <Sky h={210} />
        <svg className="st-sky st-art" viewBox="0 0 360 210" preserveAspectRatio="xMidYMax meet" focusable="false" dangerouslySetInnerHTML={{ __html: garden }} />
      </div>
      <div className="start-btns st-choose">
        <Link className="b pri wide st-who" to="/?for=parents"><span>I'm a parent</span><small>see how it works</small></Link>
        <Link className="b wide teenbtn st-who" to="/?for=teens"><span>I'm a teen</span><small>play the garden game</small></Link>
        <Link className="st-demo" to="/demo">I have a demo code</Link>
      </div>
    </>
  )
}

/** The parent tour or the teen game, with the ways to join or log in along the bottom. */
function SideView({ side, heading, onFinished }: { side: Side; heading: Ref<HTMLHeadingElement>; onFinished: () => void }) {
  const navigate = useNavigate()
  const { title, join, login } = SIDES[side]
  const [say, setSay] = useState('')
  const [last, setLast] = useState(false) // the parent tour is on its last card
  const back_ = useRef<(() => boolean) | null>(null) // the tour's own Back: true when it had a card to go back to
  const [tries, setTries] = useState(0)
  const Game = useMemo(() => gameLoader(() => setTries((t) => t + 1)), [tries])
  // Someone who has logged in on this phone before gets "Log in" first.
  const back = lastSide() === (side === 'parents' ? 'parent' : 'teen')
  const links = [{ ...join, key: 'join' }, { to: login, label: 'Log in', key: 'login' }]
  if (back) links.reverse()
  return (
    <>
      <div className="st-top st-in">
        <Link className="icon-btn st-in-back" to="/" aria-label="Back" onClick={(e) => { if (back_.current?.()) e.preventDefault() }}><Icon n="back" /></Link>
        <h1 className="st-in-h" ref={heading} tabIndex={-1}>{title}</h1>
        <ExampleLine />
      </div>
      <div id={`st-panel-${side}`} className="st-panel">
        {side === 'parents'
          ? <Story shown say={setSay} onFinished={onFinished} back={back_} onLast={setLast} />
          : <Suspense fallback={<div className="st-game-wait"><Spinner /></div>}><Game shown onExit={() => navigate('/')} onFinished={onFinished} /></Suspense>}
      </div>
      <p className="sr-only st-say" aria-live="polite" aria-atomic="true">{say}</p>
      <div className="start-btns st-btns" id="st-start">
        {links.map((l, i) => <Link key={l.key} className={`b wide${!i && (side === 'teens' || last) ? ' pri' : ''}`} to={l.to}>{l.label}</Link>)}
      </div>
    </>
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

function Story({ shown, say, onFinished, back, onLast }: { shown: boolean; say: (m: string) => void; onFinished: () => void; back: { current: (() => boolean) | null }; onLast: (last: boolean) => void }) {
  const side = 'parents'
  const cards = DECKS[side]
  const n = cards.length
  const track_ = useRef<HTMLDivElement>(null)
  const [idx, setIdx] = useState(0)
  const [done, setDone] = useState<Partial<Record<Key, boolean>>>({})
  const seen = useRef(new Set<string>())
  const going = useRef<number | null>(null)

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
        // On its way to a card that Next, Back or a dot asked for: the cards it passes don't count.
        if (going.current !== null) { if (Math.abs(t.scrollLeft - going.current * w) > 2) return; going.current = null }
        setIdx(Math.max(0, Math.min(n - 1, Math.round(t.scrollLeft / w))))
      })
    }
    const mine = () => { going.current = null }
    t.addEventListener('scroll', onScroll, { passive: true })
    t.addEventListener('touchstart', mine, { passive: true })
    t.addEventListener('wheel', mine, { passive: true })
    return () => { t.removeEventListener('scroll', onScroll); t.removeEventListener('touchstart', mine); t.removeEventListener('wheel', mine); cancelAnimationFrame(raf) }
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
    going.current = Math.abs(t.scrollLeft - k * t.clientWidth) > 2 ? k : null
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
  useEffect(() => { onLast(last) }, [last, onLast])
  useEffect(() => { back.current = () => { if (!idx) return false; goTo(idx - 1); return true } })
  useEffect(() => () => { back.current = null }, [back])
  // Next: the new card's title takes focus, so the keyboard and a screen reader carry on from there.
  const next = (i: number) => {
    goTo(i + 1)
    window.setTimeout(() => {
      document.querySelector<HTMLElement>(`[data-card="${cards[i + 1].key}"] h2`)?.focus({ preventScroll: true })
      const top = track_.current?.getBoundingClientRect().top ?? 0
      if (top < 0) track_.current?.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' })
    }, 60)
  }
  const props = (k: Key, i: number): CardProps => ({ shown: shown && i === idx, done: !!done[k], onDone: onDone[k], say })

  return (
    <section className="st-deck" data-side={side} aria-roledescription="carousel" aria-label={`How ${APP_NAME} works, for parents`}>
      <div className="st-track" ref={track_}>
        {cards.map((c, i) => (
          <div key={c.key} className={`st-slide${i === idx ? ' cur' : ''}`} role="group" aria-roledescription="card" aria-label={`Card ${i + 1} of ${n}: ${c.name}`} data-card={c.key} inert={i !== idx}>
            <div className={`st-card st-card-${c.key}`}>
              {c.key === 'ways' && <WaysCard {...props(c.key, i)} />}
              {c.key === 'learn' && <LearnCard {...props(c.key, i)} />}
              {c.key === 'how' && <HowCard {...props(c.key, i)} />}
              {c.key === 'control' && <ControlCard {...props(c.key, i)} />}
              {c.next && <button type="button" className="b pri wide st-next" onClick={() => next(i)}>{c.next}</button>}
            </div>
          </div>
        ))}
      </div>
      <div className="st-nav">
        <div className="st-dots">
          {cards.map((c, i) => (
            <button key={c.key} type="button" className={`st-dot${i === idx ? ' on' : ''}${done[c.key] ? ' ok' : ''}`} onClick={() => goTo(i)} aria-label={`Card ${i + 1}: ${c.name}`} aria-current={i === idx ? 'true' : undefined}><i /></button>
          ))}
        </div>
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
  <div className="st-body"><h2 tabIndex={-1}>{title}</h2>{children}</div>
)
const Status = ({ done, children }: { done: boolean; children: ReactNode }) => <p className={`st-do${done ? ' ok' : ''}`}>{children}</p>

/* ================================================================== parent cards */

/* ------------------------------------------------------------------ Tasks and lessons earn credits */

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
    const land = () => { setSeed(null); setPhase(4); onDone('Milestone approved: $100 is invested and a plant starts growing.') }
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
  const msg = [<><b>Jamie</b> ticked off “Mow the lawn”</>, <><b>Approved:</b> +10 credits</>, <><b>Jar full:</b> milestone reached</>, <><b>Approved:</b> $100 milestone</>, <><b>$100 invested</b> in the funds you chose</>][phase]
  const label = phase <= 1 ? 'Approve “Mow the lawn”' : phase <= 3 ? 'Approve the $100 milestone' : 'See it again'
  return (
    <>
      <div className="st-scene st-scene-how" ref={scene}>
        <Sky />
        <div className={`st-note${phase >= 4 ? ' ok' : ''}`} ref={note} aria-hidden="true">
          <span className="st-note-av" style={{ background: KANGAROO.bg }}><Animal k="kangaroo" size="100%" /></span>
          <span className="st-note-t">{msg}</span>
        </div>
        <div className={`st-jar st-jar-how${phase === 2 ? ' full' : ''}`} ref={jar}>
          <Jar id="how" fill={phase >= 4 ? 0 : phase >= 2 ? 1 : 0.9} full={phase === 2} />
          <span className="st-count">{phase >= 4 ? '0 credits' : `${phase >= 2 ? 100 : 90} credits`}</span>
          <Pop text="+10" show={pop} />
        </div>
        <svg className="st-path" viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true"><path d="M2 14Q50 -6 98 14" fill="none" stroke="#fff" strokeWidth="2.2" strokeDasharray="4 5" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>
        <Bed planted={phase >= 4} tag="$100 invested" bedRef={bed} />
        <Coins fly={coins} />
        <FlyingSeed fly={seed} />
      </div>
      <Body title="Tasks and lessons earn credits">
        <p>You approve a task, and credits fill the jar. At the number you set, you approve the milestone and that amount is invested from the cash account.</p>
        <button type="button" className={`b st-act ${phase >= 4 ? 'ghost' : 'sample'}`} onClick={act} aria-disabled={busy || undefined}>{label}</button>
        {phase >= 4 && <Status done>That’s one milestone. Values can fall as well as rise.</Status>}
      </Body>
    </>
  )
}

/* ------------------------------------------------------------------ Three ways to invest: all on one page */

/** Reading a card is the whole card: it counts as done once shown (quietly). */
function useRead({ shown, done, onDone }: CardProps) {
  useEffect(() => { if (shown && !done) onDone('') }, [shown, done, onDone])
}

function WaysCard(p: CardProps) {
  useRead(p)
  return (
    <Body title="Three ways to invest for your teen">
      <ul className="st-ways">
        {WAYS.map((k) => (
          <li key={k}>
            <WayPic way={k} size={76} />
            <span><b>{WAY_WORDS[k].name}</b><span>{WAY_WORDS[k].line}</span><small>Example: {WAY_WORDS[k].eg}</small></span>
          </li>
        ))}
      </ul>
      <p>Use one, two or all three. You choose the funds, and you can stop at any time. Values can fall.</p>
      <p className="st-gi">{GENERAL_INFO}</p>
    </Body>
  )
}

/* ------------------------------------------------------------------ Your teen learns: one question from the first lesson */

const GUESSES = [390, 780, 1170], REAL = 1170
const usd = (n: number) => `$${n.toLocaleString('en-AU')}`

function LearnCard({ onDone }: CardProps) {
  const [pick, setPick] = useState<number | null>(null)
  const choose = (g: number) => {
    if (pick !== null) return
    setPick(g)
    onDone(`${g === REAL ? 'Right.' : 'Not quite.'} It’s ${usd(REAL)} a year.`)
  }
  const bars: [string, string, number, string][] = [['$22.50', 'A week', 3, 'w'], [pick ? usd(pick) : '?', 'Your guess', ((pick ?? 520) / REAL) * 62, 'g'], [pick ? usd(REAL) : '', 'A year', pick ? 62 : 0, 'y']]
  return (
    <>
      <div className="st-scene st-scene-q">
        <p className="st-q"><small>Try a question</small>Three bubble teas a week, $7.50 each. What’s that in a year?</p>
        <div className="st-bars" aria-hidden="true">
          {bars.map(([v, l, h, k]) => <span key={k} className={`st-bar ${k}`}><b>{v}</b><i style={{ height: `${h}%` }} /><small>{l}</small></span>)}
        </div>
      </div>
      <Body title="Your teen learns how it works">
        <div className="st-guess" role="group" aria-label="Your guess">
          {GUESSES.map((g) => (
            <button key={g} type="button" className={pick !== null && g === REAL ? 'right' : pick === g ? 'miss' : ''} aria-pressed={pick === g} aria-disabled={pick !== null || undefined} onClick={() => choose(g)}>
              {usd(g)}{pick !== null && g === REAL && <span className="sr-only"> is right</span>}
            </button>
          ))}
        </div>
        {pick !== null && <p><b>{pick === REAL ? 'Right.' : `It’s ${usd(REAL)}.`}</b> 3 × $7.50 is $22.50 a week, and there are 52 weeks. Small costs feel like their weekly price.</p>}
        <p>Short lessons and stories, from a first budget to working out what a business is worth. There’s nothing for you to study: you just see how they’re going.</p>
      </Body>
    </>
  )
}

/* ------------------------------------------------------------------ You stay in control */

const COLLECT = ['Nickname', 'Age band', 'Avatar', 'Username']

function ControlCard(p: CardProps) {
  useRead(p)
  return (
    <>
      <div className="st-scene st-scene-ctl">
        <Sky />
        <div className="st-profile" aria-hidden="true">
          <span className="st-prof-av" style={{ background: KANGAROO.bg }}><Animal k="kangaroo" size="100%" /></span>
          <span className="st-prof-t"><b>Jamie</b><span>Age 14 · @jamie_k</span></span>
          <span className="st-prof-lock"><svg viewBox="0 0 24 24" width="22" height="22"><rect x="5" y="10" width="14" height="10" rx="2.5" fill="#2f9a4f" /><path d="M8.5 10V7.5a3.5 3.5 0 0 1 7 0V10" fill="none" stroke="#2f9a4f" strokeWidth="2.2" /></svg></span>
        </div>
      </div>
      <Body title="You stay in control">
        <ul className="st-facts">
          <li>You choose the funds, the amounts and what a milestone takes.</li>
          <li>Nothing is invested unless you set it up or approve it.</li>
          <li>Your teen sees every dollar and can’t move any of it.</li>
          <li>You can lock the parent side with a PIN.</li>
        </ul>
        <h3 className="st-h3" id="st-collect">What we ask for about your teen</h3>
        <ul className="st-chips" aria-labelledby="st-collect">
          {COLLECT.map((k) => <li key={k}>{k}</li>)}
        </ul>
        <p className="st-fine">No email, phone number, photos or location.</p>
      </Body>
    </>
  )
}

/* ------------------------------------------------------------------ the first screen's garden */

const PLANTS: { c: Cat; stage: number; x: number }[] = [{ c: 'gl', stage: 3, x: 72 }, { c: 'au', stage: 3, x: 184 }, { c: 'pr', stage: 3, x: 292 }]
const GROUND = 186
function gardenSVG() {
  return lawn(GROUND - 8) + PLANTS.map((p) => `<g transform="translate(${p.x} ${GROUND})">${bedSVG(78, true)}</g><g transform="translate(${p.x} ${GROUND}) scale(.6)">${plantSVG(p.c, p.stage)}</g>`).join('')
}
