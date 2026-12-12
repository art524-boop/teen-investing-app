import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link, Navigate } from '../lib/router'
import { Banner, Icon, reducedMotion, useTitle } from '../components/rd'
import { Spinner } from '../components/ui'
import { lastSide, useAuth } from '../lib/auth'
import { track } from '../lib/track'
import { SPECIES, STAGE_NAMES, bedSVG, jarSVG, plantSVG, SEED_SVG, type Cat } from '../garden/art'
import './start.css'

/** Stage 12 start screen: four swipeable story cards you can play with (Earn, Learn, Invest, Grow),
 *  then the parent / teen / demo buttons. Nothing is signed in or saved; it works offline. */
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

function StartScreen() {
  const last = lastSide()
  const counted = useRef(false)
  useEffect(() => {
    if (counted.current) return
    counted.current = true
    track('start_viewed')
  }, [])
  return (
    <div className="rd-app start s12">
      <header><Banner /></header>
      <main className="rd-main startmain" id="main">
        {new URLSearchParams(window.location.search).get('deleted') === '1' && (
          <p className="okbox" role="status">Your family's data has been deleted and you've been signed out.</p>
        )}
        <div className="brand st-brand"><span className="logo" aria-hidden="true">🌱</span>Teen Invest</div>
        <h1 className="st-h">Earn. Learn. Invest. Grow.</h1>
        <p className="st-sub">A practice-money investing game for families. Swipe through, or try each card.</p>
        <Story />
        <div className="start-btns st-btns" id="st-start">
          <Link className="b pri wide" to="/parent/login">I'm a parent</Link>
          <Link className="b wide teenbtn" to={last === 'teen' ? '/teen/login' : '/teen/join'}>I'm a teen</Link>
          <Link className="b ghost wide st-demo" to="/demo"><span>Try the demo family</span><small>your own private copy</small></Link>
        </div>
        <Link className="st-trust" to="/privacy">
          <span><Tick />Practice money only<span className="sr-only">,</span></span> <span><Tick />No ads<span className="sr-only">,</span></span> <span><Tick />Your data stays in Australia</span><span className="sr-only"> (privacy policy)</span>
        </Link>
        <p className="start-links st-links">
          <Link to="/privacy/teen">Teen privacy guide</Link> · <Link to="/notice">Practice money notice</Link><br />
          General information only, not financial advice.
        </p>
      </main>
    </div>
  )
}

const Tick = () => <svg className="st-tk" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 8.5 6.5 12 13 4.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>

/* ------------------------------------------------------------------ the carousel */

const CARDS = [
  { key: 'earn', name: 'Earn' },
  { key: 'learn', name: 'Learn' },
  { key: 'invest', name: 'Invest' },
  { key: 'grow', name: 'Grow' },
] as const
type Key = (typeof CARDS)[number]['key']

/** setTimeout that is cleared when the screen closes. */
function useLater() {
  const ids = useRef<number[]>([])
  useEffect(() => () => ids.current.forEach((t) => clearTimeout(t)), [])
  return useCallback((fn: () => void, ms: number) => { ids.current.push(window.setTimeout(fn, ms)) }, [])
}

function Story() {
  const track_ = useRef<HTMLDivElement>(null)
  const [idx, setIdx] = useState(0)
  const [done, setDone] = useState<Record<Key, boolean>>({ earn: false, learn: false, invest: false, grow: false })
  const [seeds, setSeeds] = useState(0)
  const [say, setSay] = useState('')
  const seen = useRef(new Set<string>())

  // Count each card the first time it is shown.
  useEffect(() => {
    const k = CARDS[idx].key
    if (seen.current.has(k)) return
    seen.current.add(k)
    track('start_card', 'visitor', k)
  }, [idx])

  // The card in view follows the scroll position (touch swipe, trackpad, Next/Back, dots).
  useEffect(() => {
    const t = track_.current
    if (!t) return
    let raf = 0
    const onScroll = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const w = t.clientWidth || 1
        setIdx(Math.max(0, Math.min(CARDS.length - 1, Math.round(t.scrollLeft / w))))
      })
    }
    t.addEventListener('scroll', onScroll, { passive: true })
    return () => { t.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf) }
  }, [])

  // Keep the current card lined up when the screen size or orientation changes.
  const idxRef = useRef(idx)
  idxRef.current = idx
  useEffect(() => {
    const t = track_.current
    if (!t || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => { t.scrollLeft = idxRef.current * t.clientWidth })
    ro.observe(t)
    return () => ro.disconnect()
  }, [])

  const goTo = (i: number) => {
    const t = track_.current
    if (!t) return
    const n = Math.max(0, Math.min(CARDS.length - 1, i))
    t.scrollTo({ left: n * t.clientWidth, behavior: reducedMotion() ? 'auto' : 'smooth' })
    setIdx(n)
    setSay(`Card ${n + 1} of 4: ${CARDS[n].name}`)
  }
  const finish = (k: Key, msg: string) => {
    setDone((d) => (d[k] ? d : { ...d, [k]: true }))
    setSay(msg)
    if (k === 'grow' && !seen.current.has('done')) { seen.current.add('done'); track('start_cards_done') }
  }
  const last = idx === CARDS.length - 1
  const next = () => {
    if (!last) return goTo(idx + 1)
    const b = document.querySelector<HTMLAnchorElement>('#st-start a')
    b?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' })
    b?.focus({ preventScroll: true })
  }

  return (
    <section className="st-deck" aria-roledescription="carousel" aria-label="How Teen Invest works">
      <div className="st-track" ref={track_}>
        {CARDS.map((c, i) => (
          <div key={c.key} className={`st-slide${i === idx ? ' cur' : ''}`} role="group" aria-roledescription="card" aria-label={`Card ${i + 1} of 4: ${c.name}`} data-card={c.key} inert={i !== idx}>
            {c.key === 'earn' && <EarnCard seeds={seeds} done={done.earn} onDone={() => { setSeeds((s) => s + 10); finish('earn', 'Task done: plus 10 credits in your seed jar. Next card: Learn.') }} />}
            {c.key === 'learn' && <LearnCard seeds={seeds} done={done.learn} onDone={() => { setSeeds((s) => s + 3); finish('learn', 'Correct! Plus 3 seeds. Next card: Invest.') }} onWrong={(m) => setSay(m)} />}
            {c.key === 'invest' && <InvestCard done={done.invest} onDone={() => finish('invest', 'Your parent turns 100 credits into a $100 practice investment. A seed is planted. Next card: Grow.')} />}
            {c.key === 'grow' && <GrowCard done={done.grow} onDone={() => finish('grow', 'Two years on: every plant has grown. Choose how to start below.')} />}
          </div>
        ))}
      </div>
      <div className="st-nav">
        <button type="button" className="icon-btn st-back" onClick={() => goTo(idx - 1)} disabled={idx === 0} aria-label="Back to the previous card"><Icon n="back" /></button>
        <div className="st-dots">
          {CARDS.map((c, i) => (
            <button key={c.key} type="button" className={`st-dot${i === idx ? ' on' : ''}${done[c.key] ? ' ok' : ''}`} onClick={() => goTo(i)} aria-label={`Card ${i + 1}: ${c.name}`} aria-current={i === idx ? 'true' : undefined}><i /></button>
          ))}
        </div>
        <button type="button" className={`b sm pri st-next${done[CARDS[idx].key] ? ' go' : ''}`} onClick={next}>{last ? 'Done' : 'Next'}</button>
      </div>
      <p className="sr-only" aria-live="polite" aria-atomic="true">{say}</p>
    </section>
  )
}

/* ------------------------------------------------------------------ shared art */

const coinSVG = (n = '') => `<circle cx="24" cy="24" r="17" fill="#ffc83d"/><circle cx="24" cy="24" r="12" fill="none" stroke="#c99400" stroke-width="2"/>${n ? `<text x="24" y="29" text-anchor="middle" font-size="14" font-weight="700" fill="#6e5100">${n}</text>` : ''}`
const Coin = ({ n, className, style }: { n?: string; className?: string; style?: CSSProperties }) =>
  <svg className={className} style={style} viewBox="0 0 48 48" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: coinSVG(n) }} />

/** Two rolling hills, drawn to the scene's width and pinned to its bottom. */
function hillsSVG(h = 200) {
  return `<path d="M0 ${h * 0.68}Q90 ${h * 0.52} 186 ${h * 0.64}T360 ${h * 0.6}V${h}H0Z" fill="#acdaa2"/><path d="M0 ${h * 0.8}Q120 ${h * 0.7} 240 ${h * 0.79}T360 ${h * 0.76}V${h}H0Z" fill="#82c674"/>`
}
const CLOUD = '<g fill="#fff"><ellipse cx="40" cy="20" rx="36" ry="11"/><ellipse cx="54" cy="13" rx="20" ry="12"/></g>'
/** Sky (the scene's gradient), sun and clouds in the corners, hills along the bottom. Taller scenes just show more sky. */
const Sky = ({ h = 200, sun = true }: { h?: number; sun?: boolean }) => (
  <>
    {sun && <svg className="st-sun" viewBox="0 0 60 60" aria-hidden="true" focusable="false"><circle cx="30" cy="30" r="28" fill="#ffc83d" opacity=".2" /><circle cx="30" cy="30" r="18" fill="#ffc83d" /></svg>}
    <svg className="st-cloud c1" viewBox="0 0 80 32" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: CLOUD }} />
    <svg className="st-cloud c2" viewBox="0 0 80 32" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: CLOUD }} />
    <svg className="st-sky" viewBox={`0 0 360 ${h}`} preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: hillsSVG(h) }} />
  </>
)

function Jar({ id, seeds, full = false }: { id: string; seeds: number; full?: boolean }) {
  const html = useMemo(() => jarSVG(Math.min(1, seeds / 100), full).replace(/jarclip/g, `jarclip-${id}`), [id, seeds, full])
  return <svg className="st-jar-svg" viewBox="-6 2 82 98" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: html }} />
}

/** A short "+n" that floats up from the jar and fades (or simply shows, with reduced motion). */
function Pop({ text, show }: { text: string; show: boolean }) {
  return show ? <span className="st-pop" aria-hidden="true">{text}</span> : null
}

/* ------------------------------------------------------------------ 1. Earn */

function EarnCard({ seeds, done, onDone }: { seeds: number; done: boolean; onDone: () => void }) {
  const scene = useRef<HTMLDivElement>(null)
  const tick = useRef<HTMLButtonElement>(null)
  const jar = useRef<HTMLDivElement>(null)
  const later = useLater()
  const [ticked, setTicked] = useState(done)
  const [fly, setFly] = useState<{ x: number; y: number; dx: number; dy: number } | null>(null)
  const [pop, setPop] = useState(false)
  const tap = () => {
    if (ticked) return
    setTicked(true)
    const land = () => { setFly(null); onDone(); setPop(true); later(() => setPop(false), 1600) }
    if (reducedMotion() || !scene.current || !tick.current || !jar.current) return land()
    const s = scene.current.getBoundingClientRect(), a = tick.current.getBoundingClientRect(), j = jar.current.getBoundingClientRect()
    const ax = a.x + a.width / 2, ay = a.y + a.height / 2
    setFly({ x: ax - s.x, y: ay - s.y, dx: j.x + j.width / 2 - ax, dy: j.y + j.height * 0.35 - ay })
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
          <Jar id="earn" seeds={seeds} />
          <span className="st-count">{seeds} seeds</span>
          <Pop text="+10" show={pop} />
        </div>
        {fly && [0, 1, 2, 3, 4].map((k) => (
          <Coin key={k} className="st-fly" style={{ left: fly.x, top: fly.y, '--dx': `${fly.dx + (k - 2) * 3}px`, '--dy': `${fly.dy}px`, animationDelay: `${k * 70}ms` } as CSSProperties} />
        ))}
      </div>
      <div className="st-body">
        <h2>Earn</h2>
        <p>Do a task at home. Your parent approves it and you earn credits — seeds for your jar.</p>
        <p className={`st-do${done ? ' ok' : ''}`}>{done ? '+10 credits! Every credit is a seed in your jar.' : 'Try it: tap the tick.'}</p>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ 2. Learn */

const ANSWERS = [
  { t: 'A savings account at a bank', ok: false, why: 'an ETF isn’t a bank account. It’s a basket of many companies’ shares.' },
  { t: 'A basket of many companies’ shares you buy in one go', ok: true, why: '' },
  { t: 'A share in just one company', ok: false, why: 'one company’s share is just one company. An ETF holds lots of companies at once.' },
]

function LearnCard({ seeds, done, onDone, onWrong }: { seeds: number; done: boolean; onDone: () => void; onWrong: (m: string) => void }) {
  const later = useLater()
  const [tried, setTried] = useState<number[]>([])
  const [wrong, setWrong] = useState<number | null>(null)
  const [pop, setPop] = useState(false)
  const pick = (i: number) => {
    if (done) return
    const a = ANSWERS[i]
    setTried((t) => (t.includes(i) ? t : [...t, i]))
    if (a.ok) { setWrong(null); onDone(); setPop(true); later(() => setPop(false), 1600) }
    else { setWrong(i); onWrong(`Not quite — ${a.why} Try again.`) }
  }
  return (
    <div className="st-card">
      <div className="st-scene st-scene-q">
        <Sky h={120} sun={false} />
        <div className="st-book" aria-hidden="true"><svg viewBox="0 0 120 80" width="100%"><path d="M0 8Q30 -2 60 8V72Q30 62 0 72Z" fill="#fff" stroke="#c8d6cf" /><path d="M60 8Q90 -2 120 8V72Q90 62 60 72Z" fill="#fffdf5" stroke="#c8d6cf" />{[0, 1, 2, 3].map((k) => <g key={k}><rect x="10" y={20 + k * 11} width="40" height="4" rx="2" fill="#dfe8e2" /><rect x="70" y={20 + k * 11} width={40 - (k % 2) * 12} height="4" rx="2" fill="#efe4c4" /></g>)}</svg></div>
        <p className="st-q" id="st-q"><span className="st-q-n">Question 1 of 10</span>What is an ETF?</p>
        <div className="st-jar st-jar-learn">
          <Jar id="learn" seeds={seeds} />
          <span className="st-count">{seeds} seeds</span>
          <Pop text="+3" show={pop} />
        </div>
      </div>
      <div className="st-body">
        <h2>Learn</h2>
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
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ 3. Invest */

function InvestCard({ done, onDone }: { done: boolean; onDone: () => void }) {
  const scene = useRef<HTMLDivElement>(null)
  const jar = useRef<HTMLButtonElement>(null)
  const bed = useRef<HTMLDivElement>(null)
  const later = useLater()
  const [fly, setFly] = useState<{ x: number; y: number; dx: number; dy: number } | null>(null)
  const [planted, setPlanted] = useState(done)
  const tap = () => {
    if (planted || fly) return
    const land = () => { setFly(null); setPlanted(true); onDone() }
    if (reducedMotion() || !scene.current || !jar.current || !bed.current) return land()
    const s = scene.current.getBoundingClientRect(), a = jar.current.getBoundingClientRect(), b = bed.current.getBoundingClientRect()
    const ax = a.x + a.width / 2, ay = a.y + a.height * 0.25
    setFly({ x: ax - s.x, y: ay - s.y, dx: b.x + b.width / 2 - ax, dy: b.y + b.height * 0.55 - ay })
    later(land, 800)
  }
  const bedHtml = useMemo(() => bedSVG(110, true), [])
  const seedling = useMemo(() => plantSVG('gl', 0), [])
  return (
    <div className="st-card">
      <div className="st-scene" ref={scene}>
        <Sky />
        <button type="button" ref={jar} className={`st-jar st-jar-big${planted ? ' used' : ''}`} onClick={tap} aria-label={planted ? 'Seed jar: invested' : 'Full seed jar, 100 seeds. Tap to invest'}>
          <Jar id="invest" seeds={100} full={!planted} />
          <span className="st-count">{planted ? 'Invested' : '100 seeds · full!'}</span>
        </button>
        <svg className="st-path" viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true"><path d="M2 14Q50 -6 98 14" fill="none" stroke="#fff" strokeWidth="2.2" strokeDasharray="4 5" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>
        <div className="st-bed" ref={bed}>
          <svg className="st-bed-svg" viewBox="-62 -22 124 44" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: bedHtml }} />
          {planted && <svg className="st-seedling" viewBox="-56 -98 112 104" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: seedling }} />}
          {planted && <span className="st-tag">$100 · practice</span>}
        </div>
        {fly && <svg className="st-fly st-fly-seed" viewBox="-6 -6 12 12" style={{ left: fly.x, top: fly.y, '--dx': `${fly.dx}px`, '--dy': `${fly.dy}px` } as CSSProperties} aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: SEED_SVG }} />}
      </div>
      <div className="st-body">
        <h2>Invest</h2>
        <p>100 credits fill the jar and unlock a milestone.</p>
        <p className={`st-do${done ? ' ok' : ''}`}>{done ? 'Your parent turns 100 credits into a $100 practice investment.' : 'Try it: tap the full jar.'}</p>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ 4. Grow */

/** Three plants, each planted by a deposit (months 0, 6 and 12), growing with time. */
const PLANTS: { c: Cat; at: number; x: number }[] = [{ c: 'gl', at: 0, x: 72 }, { c: 'au', at: 6, x: 184 }, { c: 'pr', at: 12, x: 292 }]
/** Visual stage after `e` months: seedling, sprout, young, mature. */
const stageAt = (e: number) => (e < 0 ? -1 : e < 3 ? 0 : e < 7 ? 1 : e < 12 ? 2 : 3)
const K = 0.6, GROUND = 186
const stageName = (v: number) => (STAGE_NAMES as readonly string[])[v] ?? ''

function gardenSVG(month: number, grew: Set<number>) {
  let s = `<rect x="0" y="${GROUND - 8}" width="360" height="40" fill="#82c674"/>`
  PLANTS.forEach((p, i) => {
    s += `<g transform="translate(${p.x} ${GROUND})">${bedSVG(78, true)}</g>`
    const vs = stageAt(month - p.at)
    if (vs >= 0) s += `<g transform="translate(${p.x} ${GROUND}) scale(${vs <= 1 ? 0.8 : K})"><g class="st-pl${grew.has(i) ? ' grew' : ''}">${plantSVG(p.c, vs)}</g></g>`
  })
  return s
}

function GrowCard({ done, onDone }: { done: boolean; onDone: () => void }) {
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
    if (m >= 24 && !done) onDone()
  }
  return (
    <div className="st-card">
      <div className="st-scene st-scene-g">
        <Sky h={210} />
        <svg className="st-sky" viewBox="0 0 360 210" preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: html }} />
        <span className="st-month" aria-hidden="true">Month {month}</span>
      </div>
      <div className="st-body">
        <h2>Grow</h2>
        <p className="st-rule">Plants grow with deposits and time — never shrink.</p>
        <ul className="st-legend" aria-label="Your plants">
          {PLANTS.map((p, i) => (
            <li key={p.c} className={stages[i] < 0 ? 'wait' : ''}><b>{SPECIES[p.c].name}</b><span>{stages[i] < 0 ? `From month ${p.at}` : stageName(stages[i])}</span></li>
          ))}
        </ul>
        <div className="st-range">
          <span className="st-range-l"><label htmlFor="st-months">Months: 0–24</label><output htmlFor="st-months" aria-hidden="true">{month} {month === 1 ? 'month' : 'months'}</output></span>
          <input id="st-months" type="range" min={0} max={24} step={1} value={month} onChange={(e) => change(Number(e.target.value))} aria-valuetext={text} />
        </div>
        <p className={`st-do${done ? ' ok' : ''}`}>{done ? 'Two years of deposits and time: a garden in full leaf.' : 'Try it: slide to 24 months.'}</p>
      </div>
    </div>
  )
}
