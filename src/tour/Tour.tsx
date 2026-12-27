// Stage 12: the guided tour on the real screens. One control in the spotlight (the rest dimmed),
// one short sentence, one thing to do. Skip a step, pause (Escape or ×) and resume from Help.
// Screen readers hear each step; focus moves to the control (or to Next).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from '../lib/router'
import { useAuth } from '../lib/auth'
import { useFamily } from '../lib/familyData'
import { useInvest } from '../lib/investData'
import { teenLevel } from '../lib/stats'
import { learning, teenPassed } from '../courses/index'
import { Coin, Confetti, Icon, SeedPlanting, reducedMotion, useUi } from '../components/rd'
import { track } from '../lib/track'
import { loadServerTour, readTour, startTour, tourEvent, useTour, writeTour, type TourProg, type TourRole } from './store'
import { TOURS, val, type Beat, type TourCtx } from './tours'
import { hasUnsavedInput, screenBusy } from './busy'
import { Pic } from '../art/Art'
import './tour.css'

const visible = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' }
const pick = (sel: string | null | undefined) => (sel ? [...document.querySelectorAll(sel)].find(visible) ?? null : null)
const FOCUSABLE = 'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
/** How long a tip waits for the control it points at before it shows anyway. */
const TARGET_WAIT_MS = 6000

/** Which parent steps are already done (the first-run tour skips them; "Take the tour again" doesn't). */
function useParentDone() {
  const fam = useFamily()
  const inv = useInvest()
  return useCallback((k: string) => {
    if (fam.loading || inv.loading) return false
    if (k === 'teen') return fam.teens.length > 0
    if (k === 'task') return fam.tasks.some((t) => { const teen = fam.teens.find((x) => x.id === t.teen_id); return !!teen && new Date(t.created_at).getTime() - new Date(teen.created_at).getTime() > 2000 })
    if (k === 'milestone') return inv.plans.some((p) => p.kind === 'milestone' && Object.keys(p.etf_split ?? {}).length > 0)
    if (k === 'money') return Object.values(inv.wallets).some((w) => w.free_cash + w.steady_cash > 0) || inv.orders.length > 0
    if (k === 'invest') return inv.orders.some((o) => o.status !== 'cancelled')
    if (k === 'steady') return inv.plans.some((p) => p.kind === 'steady' && p.active)
    return false
  }, [fam, inv])
}

export function TourHost({ role }: { role: TourRole }) {
  const { session } = useAuth()
  const uid = session?.user.id ?? null
  const prog = useTour(uid)
  const fam = useFamily()
  const inv = useInvest()
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const ui = useUi()
  const parentDone = useParentDone()
  const steps = TOURS[role]
  const [last, setLast] = useState<Record<string, unknown>>({})
  const [, tick] = useState(0)

  // Nobody is put into a tour. Parents start it from Help or "Show me around the app"; a teen's first visit
  // to the garden offers it once (new teens only), and "Not now" is remembered.
  const loaded = !fam.loading && !inv.loading
  const atHome = pathname === '/teen'
  const decided = useRef<string | null>(null)
  const uidNow = useRef(uid)
  uidNow.current = uid
  const [offer, setOffer] = useState<string | null>(null)
  useEffect(() => {
    if (role !== 'teen' || !uid || !loaded || fam.isDemo || decided.current === uid) return
    decided.current = uid
    void loadServerTour(uid).then((p) => { if (!p && !readTour(uid) && uidNow.current === uid) setOffer(uid) })
  }, [uid, loaded, fam.isDemo, role])

  const teen = fam.teens[0]
  const ctx: TourCtx = useMemo(() => {
    const plan = teen ? inv.plans.find((p) => p.teen_id === teen.id && p.kind === 'milestone') : undefined
    const st = teen ? teenLevel(teen.id, fam.balances[teen.id] ?? 0, inv.plans, inv.milestones) : null
    return {
      teen: teen?.nickname ?? 'Your teen', teenId: teen?.id ?? null, parent: fam.parentName || 'your parent',
      z: Math.round(Number(plan?.amount ?? 100)), nextLevel: (st?.done.length ?? 0) + 1,
      // A teen who has passed every lesson still gets a lesson to look at (the first one), so the tip never points at nothing.
      lesson: role === 'teen' && teen ? learning(teenPassed(teen.id, fam.progress), teen.learn_level).next?.id ?? 'c1-where' : null,
      plain: role === 'teen' && !!teen?.simple_home,
      last, has: (sel: string) => !!pick(sel),
    }
  }, [teen, inv.plans, inv.milestones, fam.balances, fam.parentName, fam.progress, role, last])

  const active = !!prog && prog.status === 'active' && prog.tour === role
  const step = active ? steps[prog.step] : undefined
  const beat: Beat | undefined = step?.beats[prog!.beat]
  const beatKey = active ? `${prog!.step}.${prog!.beat}` : ''

  const set = useCallback((p: TourProg) => { if (uid) writeTour(uid, p) }, [uid])
  const finish = useCallback((p: TourProg) => {
    set({ ...p, status: 'finished', stay: false })
    track('tour_finished', role)
    if (role === 'parent') setDone(true)
  }, [set, role])
  const toStep = useCallback((p: TourProg, i: number) => {
    if (i >= steps.length) return finish({ ...p, step: steps.length - 1 })
    set({ ...p, step: i, beat: 0, stay: false })
  }, [steps.length, set, finish])
  const advance = useCallback(() => {
    const p = uid ? readTour(uid) : null
    if (!p || p.status !== 'active') return
    const s = steps[p.step]
    if (p.beat + 1 < s.beats.length) return set({ ...p, beat: p.beat + 1, stay: false })
    track('tour_step', role, s.key)
    toStep({ ...p, seen: [...new Set([...p.seen, s.key])] }, p.step + 1)
  }, [uid, steps, set, toStep, role])
  const skipStep = () => {
    const p = uid ? readTour(uid) : null
    if (!p) return
    track('tour_step_skipped', role, steps[p.step].key)
    toStep(p, p.step + 1)
  }
  const pause = useCallback(() => {
    const p = uid ? readTour(uid) : null
    if (!p) return
    set({ ...p, status: 'paused' })
    track('tour_paused', role, steps[p.step]?.key)
    ui.say('Tour paused. Resume it any time from Help.')
  }, [uid, set, role, steps, ui])

  // Skip steps already done (first run only) and beats that don't apply here.
  useEffect(() => {
    if (!active || !step || !loaded) return
    if (!prog!.all && prog!.beat === 0 && role === 'parent' && parentDone(step.key)) { toStep({ ...prog!, seen: [...new Set([...prog!.seen, step.key])] }, prog!.step + 1); return }
    if (beat?.skip?.(ctx)) advance()
  })

  // Open the beat's page when the beat starts, but never take the person off a screen they are using:
  // with unsaved input there, they get the "Back to the tour" pill instead; while a sheet is open,
  // the tour waits for it to close (and gives up if they go somewhere else meanwhile).
  const navFor = useRef('')
  const navAt = useRef(0)
  const navFrom = useRef({ key: '', path: '' })
  const [navTry, setNavTry] = useState(0)
  /** The sheet the last spotlighted control was in (the tour's own; it doesn't count as busy). */
  const tourSheet = useRef<Element | null>(null)
  const here = pathname + search
  const onPage = !!beat && beat.on.test(pathname)
  useEffect(() => {
    if (!beat || navFor.current === beatKey) return
    if (navFrom.current.key !== beatKey) navFrom.current = { key: beatKey, path: pathname }
    const to = beat.path ? val(beat.path, ctx) : null
    if (!to || prog!.stay || beat.on.test(pathname) || hasUnsavedInput() || navFrom.current.path !== pathname) { navFor.current = beatKey; tick((n) => (n + 1) % 1000); return }
    if (screenBusy(tourSheet.current)) { const w = window.setTimeout(() => setNavTry((n) => n + 1), 400); return () => clearTimeout(w) }
    navFor.current = beatKey
    // The page may take a moment to load: no "Back to the tour" pill while it does.
    navAt.current = Date.now()
    navigate(to)
    const t = window.setTimeout(() => tick((n) => (n + 1) % 1000), 2100)
    return () => clearTimeout(t)
  }, [beatKey, navTry]) // eslint-disable-line react-hooks/exhaustive-deps

  // The spotlighted control (polled: screens load and sheets open at their own pace).
  const [el, setEl] = useState<Element | null>(null)
  const [hidden, setHidden] = useState(false)
  /** When this beat's page was first showing (the tip waits a moment for its control from then). */
  const onPageAt = useRef({ key: '', at: 0 })
  if (onPage && onPageAt.current.key !== beatKey) onPageAt.current = { key: beatKey, at: Date.now() }
  useEffect(() => {
    if (!beat || !onPage) { setEl(null); return }
    let panned = false
    const look = () => {
      const sel = beat.target ? val(beat.target, ctx) : null
      const t = pick(sel)
      // A garden label that has scrolled out of view: ask the garden to bring it back (once).
      if (!t && sel && !panned) { const h = document.querySelector<HTMLElement>(sel); if (h?.dataset.x) { panned = true; tourEvent('garden-pan', { x: Number(h.dataset.x) }) } }
      setEl((o) => (o === t ? o : t))
      tourSheet.current = t?.closest('dialog[open]') ?? null
      // Wait while a reward card is up, or while a sheet that isn't part of this beat is open.
      const dlg = [...document.querySelectorAll('dialog[open]')]
      const reward = !!document.querySelector('.reward[role=dialog]')
      setHidden(reward || (dlg.length > 0 && !(t && dlg.some((d) => d.contains(t)))))
      tick((n) => (n + 1) % 1000)
    }
    look()
    const iv = window.setInterval(look, 250)
    window.addEventListener('resize', look)
    window.addEventListener('scroll', look, true)
    return () => { clearInterval(iv); window.removeEventListener('resize', look); window.removeEventListener('scroll', look, true) }
  }, [beatKey, onPage, here]) // eslint-disable-line react-hooks/exhaustive-deps

  // What moves the tour on: a tap on the control, or a real screen saying something happened.
  const wait = beat ? val(beat.wait, ctx) : ''
  useEffect(() => {
    if (!beat || !onPage) return
    const onEvent = (e: Event) => {
      const d = (e as CustomEvent).detail as Record<string, unknown>
      if (d?.name === wait || (beat.orEvent && d?.name === beat.orEvent)) { setLast(d); advance() }
    }
    const onClick = (e: MouseEvent) => { if (wait === 'click' && el && e.target instanceof Node && el.contains(e.target)) window.setTimeout(advance, 60) }
    window.addEventListener('tour', onEvent)
    document.addEventListener('click', onClick, true)
    return () => { window.removeEventListener('tour', onEvent); document.removeEventListener('click', onClick, true) }
  }, [beatKey, onPage, wait, el, advance]) // eslint-disable-line react-hooks/exhaustive-deps

  // Escape pauses the tour (when no sheet is open).
  useEffect(() => {
    if (!active) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('dialog[open], .reward[role=dialog]')) pause() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [active, pause])

  // Tips stay quiet while a tour runs.
  useEffect(() => {
    if (active) document.documentElement.dataset.tour = '1'; else delete document.documentElement.dataset.tour
    return () => { delete document.documentElement.dataset.tour }
  }, [active])

  const [done, setDone] = useState(false)
  if (done) return <SetUpCard onClose={() => { setDone(false); navigate('/parent') }} />
  if (offer && offer === uid && atHome && !prog && !screenBusy()) return (
    <TourOffer name={fam.teens[0]?.nickname ?? ''} onYes={() => { setOffer(null); startTour(offer, role) }}
      onNo={() => { setOffer(null); writeTour(offer, { tour: role, step: 0, beat: 0, status: 'skipped', seen: [] }) }} />
  )
  if (!active || !beat || !step) return null
  if (!onPage && prog!.stay) return null
  if (!onPage && (navFor.current !== beatKey || Date.now() - navAt.current < 2000)) return null
  if (!onPage) return <BackPill onClick={() => navigate(val(beat.path ?? null, ctx) ?? (role === 'parent' ? '/parent' : '/teen'))} onPause={pause} />
  if (hidden) return null
  // A step that points at a control waits for it (a screen still loading), so the tip never points
  // at nothing; after TARGET_WAIT_MS it shows anyway, in the middle.
  if (beat.target && !el && Date.now() - onPageAt.current.at < TARGET_WAIT_MS) return null
  const n = steps.length, i = prog!.step
  const text = val(beat.text, ctx)
  return (
    <Spotlight key={beatKey} el={el} text={text} wait={wait} count={`Step ${i + 1} of ${n}`} title={step.title} reward={beat.reward}
      cta={beat.cta ? { label: beat.cta.label, go: () => { const to = val(beat.cta!.to, ctx); advance(); const q = readTour(uid!); if (q && q.status === 'active') set({ ...q, stay: true }); navigate(to) } } : undefined}
      last={i === n - 1 && prog!.beat === step.beats.length - 1}
      onNext={advance} onSkip={skipStep} onPause={pause} />
  )
}

function Spotlight({ el, text, wait, count, title, reward, cta, last, onNext, onSkip, onPause }: {
  el: Element | null; text: string; wait: string; count: string; title: string; reward?: Beat['reward']
  cta?: { label: string; go: () => void }; last: boolean; onNext: () => void; onSkip: () => void; onPause: () => void
}) {
  const bub = useRef<HTMLDivElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  // Show, then do: once the person starts the step (a tap or a key outside the tip), the tip shrinks
  // to a small pill so it doesn't cover the form they're filling in. The pill opens it again.
  const doing = wait !== 'next' && wait !== 'click'
  const [mini, setMini] = useState(false)
  useEffect(() => {
    if (!doing) return
    const on = (e: Event) => {
      const t = e.target instanceof Node ? e.target : null
      if (t && (bub.current?.contains(t) || (t as Element).closest?.('.tour-pill'))) return
      if (e instanceof KeyboardEvent && (e.key === 'Escape' || e.key === 'Tab' || e.key === 'Shift')) return
      setMini(true)
    }
    document.addEventListener('pointerdown', on, true)
    document.addEventListener('keydown', on, true)
    return () => { document.removeEventListener('pointerdown', on, true); document.removeEventListener('keydown', on, true) }
  }, [doing])
  type Pos = { left: number; top: number; arrow: 'up' | 'down' | 'none'; ax: number }
  const [pos, setPosRaw] = useState<Pos | null>(null)
  // Placement runs after every render; only store a real change, or React would render forever.
  const setPos = (p: Pos) => setPosRaw((o) => (o && Math.abs(o.left - p.left) < 0.5 && Math.abs(o.top - p.top) < 0.5 && o.arrow === p.arrow && Math.abs(o.ax - p.ax) < 0.5 ? o : p))
  // Into the open sheet when the control is in one (sheets sit in the top layer); else into #root
  // (styles.css hides anything else placed straight in <body>).
  const root = document.getElementById('root') ?? document.body
  const host = (el?.closest('dialog[open]') as HTMLElement | null) ?? root
  const inDialog = host !== root
  const r = el?.getBoundingClientRect()
  const pad = 6
  const hole = r ? { left: r.left - pad, top: r.top - pad, width: r.width + pad * 2, height: r.height + pad * 2 } : null

  // Place the bubble under the control, or above it when there's no room.
  useLayoutEffect(() => {
    const b = bub.current
    if (!b) return
    const bw = b.offsetWidth, bh = b.offsetHeight, vw = innerWidth, vh = innerHeight
    const off = inDialog && getComputedStyle(host).transform !== 'none' ? host.getBoundingClientRect() : { left: 0, top: 0 }
    if (!r) { setPos({ left: (vw - bw) / 2 - off.left, top: vh - bh - 96 - off.top, arrow: 'none', ax: 0 }); return }
    const cx = r.left + r.width / 2
    const left = Math.max(12, Math.min(vw - bw - 12, cx - bw / 2))
    const below = r.bottom + pad + 14
    const top = below + bh < vh - 8 ? below : r.top - pad - 14 - bh >= 8 ? r.top - pad - 14 - bh : Math.max(8, vh - bh - 8)
    setPos({ left: left - off.left, top: top - off.top, arrow: top >= below ? 'up' : top + bh <= r.top ? 'down' : 'none', ax: Math.max(18, Math.min(bw - 18, cx - left)) })
  })

  // Focus: the control when the tour waits for it, otherwise Next. Bring the control into view.
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (el && (el as HTMLElement).scrollIntoView) {
        const rr = el.getBoundingClientRect()
        if (rr.top < 0 || rr.bottom > innerHeight || rr.left < 0 || rr.right > innerWidth) (el as HTMLElement).scrollIntoView({ block: 'center', inline: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' })
      }
      const f = el ? (el.matches(FOCUSABLE) ? el : el.querySelector(FOCUSABLE)) as HTMLElement | null : null
      if (wait !== 'next' && f) f.focus({ preventScroll: true })
      else next.current?.focus({ preventScroll: true })
    }, 120)
    return () => clearTimeout(t)
  }, [el, wait])

  if (mini) {
    return createPortal(
      <div className={`tour ${inDialog ? 'in-dialog' : ''}`}>
        <div className="tour-pill" role="region" aria-label="Guided tour">
          <button type="button" className="b sm" onClick={() => setMini(false)}>{count} · Show tip<span className="sr-only"> ({title})</span></button>
          <button type="button" className="tour-x" onClick={onPause} aria-label="Pause the tour (resume it from Help)"><Icon n="close" size={18} /></button>
        </div>
      </div>, host)
  }
  const body = (
    <div className={`tour ${inDialog ? 'in-dialog' : ''}`}>
      {hole && !inDialog && <div className="tour-hole" style={hole} aria-hidden="true" />}
      {hole && inDialog && <div className="tour-ring" style={hole} aria-hidden="true" />}
      {!hole && !inDialog && <div className="tour-dim" aria-hidden="true" />}
      {reward === 'confetti' && <Confetti n={reducedMotion() ? 0 : 24} />}
      <div ref={bub} className={`tour-bubble ${pos?.arrow ?? 'none'}`} role="dialog" aria-modal="false" aria-labelledby="tour-text" aria-describedby="tour-count"
        style={pos ? { left: pos.left, top: pos.top, ['--ax' as string]: `${pos.ax}px` } : { visibility: 'hidden' }}>
        <div className="tour-head">
          <span id="tour-count" className="tour-count">{count} · {title}</span>
          <button type="button" className="tour-x" onClick={onPause} aria-label="Pause the tour (resume it from Help)"><Icon n="close" size={18} /></button>
        </div>
        {reward && reward !== 'confetti' && <TourReward k={reward} />}
        <p id="tour-text" className="tour-text">{text}</p>
        <div className="tour-btns">
          {!last && <button type="button" className="b sm ghost" onClick={onSkip}>Skip step</button>}
          {cta && <button type="button" className="b sm pri" onClick={cta.go}>{cta.label}</button>}
          {wait === 'next'
            ? <button ref={next} type="button" className={`b sm ${cta ? '' : 'pri'}`} onClick={onNext}>{last ? 'Done' : cta ? 'Later' : 'Next'}</button>
            : <span className="tour-hint" aria-hidden="true">{wait === 'click' ? 'Tap the highlighted part' : 'Your turn'}</span>}
        </div>
      </div>
      <div className="sr-only" role="status" aria-live="polite">{`Tour. ${count}: ${text}`}</div>
    </div>
  )
  return createPortal(body, host)
}

function TourReward({ k }: { k: 'coin' | 'seed' | 'check' }) {
  if (k === 'seed') return <div className="tour-reward seed" aria-hidden="true"><SeedPlanting /></div>
  if (k === 'coin') return <div className="tour-reward coin" aria-hidden="true"><span className="tr-coin"><Coin n={0} /></span><span className="tr-wallet"><Icon n="wallet" size={30} /></span></div>
  return <div className="tour-reward check" aria-hidden="true"><span className="tr-check"><Icon n="check" size={26} /></span></div>
}

/** A teen's first time in the garden: a look around, if they want one. */
function TourOffer({ name, onYes, onNo }: { name: string; onYes: () => void; onNo: () => void }) {
  return (
    <div className="tour-offer" role="region" aria-labelledby="offer-h">
      <b id="offer-h">{name ? `Welcome, ${name}` : 'Welcome'}</b>
      <p>This garden is your account. Want a one-minute look around?</p>
      <div className="tour-btns"><button type="button" className="b sm ghost" id="tour-no" onClick={onNo}>Not now</button><button type="button" className="b sm pri" id="tour-yes" onClick={onYes}>Show me</button></div>
    </div>
  )
}

function BackPill({ onClick, onPause }: { onClick: () => void; onPause: () => void }) {
  return (
    <div className="tour-pill" role="region" aria-label="Guided tour">
      <button type="button" className="b sm pri" onClick={onClick}>Back to the tour</button>
      <button type="button" className="tour-x" onClick={onPause} aria-label="Pause the tour (resume it from Help)"><Icon n="close" size={18} /></button>
    </div>
  )
}

/** The parent's finish: a small celebration, then the checklist is gone. */
function SetUpCard({ onClose }: { onClose: () => void }) {
  const btn = useRef<HTMLButtonElement>(null)
  useEffect(() => { btn.current?.focus() }, [])
  return (
    <div className="reward k-milestone" role="dialog" aria-modal="true" aria-labelledby="setup-done-h">
      {!reducedMotion() && <Confetti />}
      <div className="reward-card">
        <div className="r-badge"><span className="badge-big" aria-hidden="true"><Pic n="seed" size={104} /></span></div>
        <h2 id="setup-done-h">You're set up</h2>
        <p>Your teen can join, earn credits and watch the garden grow.</p>
        <button ref={btn} type="button" className="b pri wide" onClick={onClose}>Go to Home</button>
      </div>
    </div>
  )
}

/** Help and the checklist: start (or restart) the tour, then open the right page. */
export function useStartTour(role: TourRole) {
  const { session } = useAuth()
  const navigate = useNavigate()
  return (step = 0, all = true) => {
    const uid = session?.user.id
    if (!uid) return
    startTour(uid, role, step, { all })
    // The tour lives in the signed-in area; from there it opens the step's own page.
    navigate(role === 'parent' ? '/parent' : '/teen')
  }
}
