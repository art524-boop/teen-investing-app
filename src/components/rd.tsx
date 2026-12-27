// Stage 10: the shared parts of the redesigned screens (one job per screen, cards, full-screen
// flows, sheets for long text, calm rewards). Every Stage 10 screen renders inside .rd-app.
import { Notice } from './Notice'
import { useUnread } from '../lib/alerts'
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from '../lib/router'
import { useFamilyMaybe } from '../lib/familyData'
import { guardButtons, offlineLine } from '../lib/net'
import { useOnline } from './Layout'
import { applyUpdate, useUpdateReady } from '../lib/pwa'
import { avatarFor } from '../lib/avatars'
import { Animal, Logo, Pic, type PicName } from '../art/Art'
import { FLORA, gardenSVG, plantArt, type GardenState, type Weather } from '../lib/garden'
import { demoTail } from '../lib/demo'
import { retryFailed } from '../lib/cache'
import { GENERAL_INFO, GLOSSARY, termsFor, type TermId } from '../lib/glossary'
import './firsttip.css'
import { APP_NAME, showsMoney } from '../lib/app'
import { ExampleLine } from './ExampleLine'

/* ------------------------------------------------------------------ icons */

const P: Record<string, string> = {
  home: 'M3 11.5 12 4l9 7.5M5.5 10v9.5h13V10',
  tasks: 'M4 6.5h3l1.5 1.5L11 5.5M4 12.5h3l1.5 1.5 2.5-2.5M4 18.5h3M14 7h6M14 13h6M14 19h6',
  invest: 'M4 19h16M6 15l4-4 3 3 5-6M15 8h3v3',
  activity: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  garden: 'M12 21v-8M12 13c0-4 3-6 7-6 0 4-3 6-7 6ZM12 15c0-3-2-5-6-5 0 3 2 5 6 5Z',
  learn: 'M3 6.5 12 3l9 3.5-9 3.5-9-3.5ZM7 8.5V14c3 2 7 2 10 0V8.5M21 6.5v6',
  money: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM14.5 9c-.4-1-1.3-1.5-2.5-1.5-1.5 0-2.5.8-2.5 2 0 2.8 5 1.6 5 4.3 0 1.2-1.1 2-2.5 2-1.3 0-2.2-.6-2.6-1.6M12 6v1.5M12 16v1.5',
  back: 'M15 5l-7 7 7 7',
  close: 'M6 6l12 12M18 6 6 18',
  chev: 'M9 5l7 7-7 7',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM20 20l-4-4',
  plus: 'M12 5v14M5 12h14',
  check: 'M5 12.5 10 17l9-10',
  wallet: 'M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7Zm0 0V6a2 2 0 0 1 2-2h10M16 13.5h.01',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z',
  approve: 'M20 6 9 17l-5-5',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16ZM10 20.5a2 2 0 0 0 4 0',
  repeat: 'M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z',
  info: 'M12 8h.01M11 11h1v6h1',
  clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  list: 'M5 7h14M5 12h14M5 17h9',
}
export function Icon({ n, size = 22 }: { n: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[n]} />{n === 'info' && <circle cx="12" cy="12" r="9" />}</svg>
}

/* ------------------------------------------------------------------ toasts, announcements, rewards */

export interface Reward {
  kind: 'credits' | 'order' | 'filled' | 'module' | 'milestone' | 'badge' | 'plant' | 'many'
  title: string
  sub?: string
  credits?: number
  /** Ring: credits before and after, out of `max`, toward `level`. */
  from?: number; to?: number; max?: number; level?: number
  cat?: string
  badge?: string
  lines?: string[]
}
interface Ui {
  toast: string | null
  /** A short toast that screen readers also hear. */
  say: (msg: string) => void
  /** Screen readers hear it (and the phone vibrates); nothing is shown. */
  speak: (msg: string) => void
  /** Show a reward (queued: one at a time). */
  celebrate: (r: Reward) => void
  reward: Reward | null
  closeReward: () => void
  /** While a teen is in a quiz, or a screen is celebrating by itself (quiz result), queued rewards wait their turn. */
  holdRewards: (on: boolean) => void
  announce: string
}
const UiCtx = createContext<Ui | null>(null)
export const useUi = () => useContext(UiCtx)!

export const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
function buzz() {
  try { if (!reducedMotion()) navigator.vibrate?.([30, 40, 30]) } catch { /* not supported */ }
}

export function UiProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<string | null>(null)
  const [queue, setQueue] = useState<Reward[]>([])
  const [announce, setAnnounce] = useState('')
  const t = useRef<number | undefined>(undefined)
  const say = useCallback((msg: string) => {
    setToast(msg); setAnnounce(msg)
    clearTimeout(t.current); t.current = window.setTimeout(() => setToast(null), 3200)
  }, [])
  useEffect(() => guardButtons(say), [say])
  const speak = useCallback((msg: string) => { setAnnounce(msg); buzz() }, [])
  // Several screens can hold rewards at once (the quiz, then its result): count the holds.
  const [holds, setHolds] = useState(0)
  const holdRewards = useCallback((on: boolean) => setHolds((h) => Math.max(0, h + (on ? 1 : -1))), [])
  const reward = holds > 0 ? null : (queue[0] ?? null)
  // Each reward is read out once, when it appears.
  useEffect(() => {
    if (!reward) return
    setAnnounce(`${reward.title}${reward.sub ? `${/[.!?]$/.test(reward.title) ? '' : '.'} ${reward.sub}` : ''}${reward.lines ? `. ${reward.lines.join('. ')}` : ''}`)
    buzz()
  }, [reward])
  const celebrate = useCallback((r: Reward) => setQueue((q) => [...q, r]), [])
  const closeReward = useCallback(() => setQueue((q) => q.slice(1)), [])
  // Reduced motion: html.rm turns every animation into a fade (follows the phone's setting live).
  useLayoutEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const set = () => document.documentElement.classList.toggle('rm', !!mq?.matches)
    set()
    mq?.addEventListener?.('change', set)
    return () => mq?.removeEventListener?.('change', set)
  }, [])
  const v = useMemo(() => ({ toast, say, speak, celebrate, reward, closeReward, holdRewards, announce }), [toast, say, speak, celebrate, reward, closeReward, holdRewards, announce])
  return <UiCtx.Provider value={v}>{children}<div className="sr-only" aria-live="polite" role="status" id="rd-announce">{announce}</div></UiCtx.Provider>
}

/* ------------------------------------------------------------------ shells */

/** The demo family's banner (says how long the copy lasts). Real families have no banner. */
export function Banner() {
  const fam = useFamilyMaybe()
  return (
    <>
      {fam?.isDemo
        ? <div className="rd-banner" role="note" id="top-banner"><b>Demo family</b> · {demoTail()}</div>
        : null}
      <Notice />
      <Offline />
    </>
  )
}
function Offline() {
  const online = useOnline()
  const ready = useUpdateReady()
  return (
    <>
      {!online && <div className="rd-offline" role="status">{offlineLine()}</div>}
      {ready && <div className="rd-upd" role="status"><span>New version ready</span><button type="button" className="b sm" onClick={applyUpdate}>Update</button></div>}
    </>
  )
}

export function useTitle(title: string) {
  useEffect(() => { document.title = `${title} · ${APP_NAME}` }, [title])
}

/** Couldn't load: says so calmly with Try again, never an empty list or a zero that isn't true. */
export function LoadProblem({ retry }: { retry: () => unknown }) {
  const [busy, setBusy] = useState(false)
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false
  const again = async () => { setBusy(true); retryFailed(); try { await retry() } finally { setBusy(false) } }
  return (
    <section className="card" id="load-problem" role="alert">
      <h2 className="h3" style={{ marginTop: 0 }}>Couldn't load this screen</h2>
      <p className="muted">{offline ? offlineLine() : "The server didn't answer."} Nothing has changed: the money and orders are as they were.</p>
      <button type="button" className="b wide" disabled={busy} onClick={again}>{busy ? 'Trying again…' : 'Try again'}</button>
    </section>
  )
}
/** Grey rows while a list is on its way. */
export function RowsLoading({ label = 'Loading…', rows = 3, id }: { label?: string; rows?: number; id?: string }) {
  return (
    <div aria-busy="true" id={id}>
      <span className="sr-only" role="status">{label}</span>
      {Array.from({ length: rows }, (_, k) => (
        <div key={k} className="card skel-block" aria-hidden="true" style={{ marginBottom: 12 }}><span className="skel" style={{ width: '60%', height: 18 }} /><span className="skel" style={{ width: '80%' }} /></div>
      ))}
    </div>
  )
}
/** The family's data never arrived: every screen says so instead of looking empty. */
function useFamilyProblem() {
  const fam = useFamilyMaybe()
  return fam && !fam.loading && !!fam.error && !fam.loaded ? <LoadProblem retry={fam.reload} /> : null
}

let shownPath = ''
export function Shell({ side, title, avatar, children, tabs = true, sub, badge }: {
  side: 'parent' | 'teen'; title: string; avatar?: ReactNode; children: ReactNode; tabs?: boolean; sub?: ReactNode
  /** Tab badges: parent Tasks (to approve), teen Tasks (to do). */
  badge?: number
}) {
  useTitle(title)
  const h = useRef<HTMLHeadingElement>(null)
  const { pathname } = useLocation()
  // A new tab reads out its title, as a full-screen step does. Not on the first screen of a visit.
  useEffect(() => { if (shownPath && shownPath !== pathname && !document.querySelector('dialog[open], .reward')) h.current?.focus({ preventScroll: true }); shownPath = pathname }, [pathname])
  const problem = useFamilyProblem()
  return (
    <div className={`rd-app ${side}`}>
      {/* First in the page, so a keyboard or screen reader meets the menu before the screen, not after all of it. */}
      {tabs && <TabBar side={side} badge={badge} />}
      <Banner />
      <header className="rd-top">
        <div className="grow">
          <h1 ref={h} tabIndex={-1}>{title}</h1>
          {sub && <div className="rd-sub">{sub}</div>}
        </div>
        {avatar}
      </header>
      <main className="rd-main" id="main">{showsMoney(pathname) && <ExampleLine />}{problem ?? children}</main>
      <Toasts />
    </div>
  )
}

/** The bell in the top bar: opens the alerts, with a dot and a count when some are new. */
export function Bell({ to }: { to: string }) {
  const n = useUnread()
  return <Link to={to} className="icon-btn bell" id="alerts-open" aria-label={n ? `Alerts, ${n} new` : 'Alerts'}><Icon n="bell" />{n > 0 && <span className="dot" aria-hidden="true" data-n={n > 9 ? '9+' : n} />}</Link>
}

const PARENT_TABS = [['/parent', 'Home', 'home'], ['/parent/learn', 'Learn', 'learn'], ['/parent/tasks', 'Tasks', 'tasks'], ['/parent/invest', 'Invest', 'invest']]
const TEEN_TABS = [['/teen', 'Garden', 'garden'], ['/teen/learn', 'Learn', 'learn'], ['/teen/tasks', 'Tasks', 'tasks'], ['/teen/money', 'Money', 'money']]
/** The tab bar. `glass`: see-through over the garden; `rail`: down the left side (landscape garden). */
export function TabBar({ side, badge, variant }: { side: 'parent' | 'teen'; badge?: number; variant?: 'glass' | 'rail' }) {
  const { pathname } = useLocation()
  const plain = !!useFamilyMaybe()?.teens[0]?.simple_home && side === 'teen'
  const tabs = side === 'parent' ? PARENT_TABS : plain ? TEEN_TABS.map((t) => (t[0] === '/teen' ? ['/teen', 'Home', 'home'] : t)) : TEEN_TABS
  const active = (to: string) => (to === '/parent' || to === '/teen' ? pathname === to || (pathname === '/teen/garden' && to === '/teen') || (pathname.startsWith('/parent/teen-view') && to === '/parent') : (to === '/parent/invest' && pathname.startsWith('/parent/statements')) || pathname === to || pathname.startsWith(`${to}/`))
  return (
    <nav className={`rd-tabs ${variant ?? ''}`} aria-label="Main">
      {!variant && <span className="rail-brand" aria-hidden="true"><Logo size={34} />{APP_NAME}</span>}
      {tabs.map(([to, label, icon]) => (
        <Link key={to} to={to} className={active(to) ? 'on' : undefined} aria-current={active(to) ? 'page' : undefined}>
          <span className="ic"><Icon n={icon} />{label === 'Tasks' && !!badge && <span className="dot" aria-hidden="true">{badge}</span>}</span>
          {label}{label === 'Tasks' && !!badge && <span className="sr-only">({badge} {side === 'parent' ? 'to approve' : 'new'})</span>}
        </Link>
      ))}
    </nav>
  )
}

/** Back one screen, or to `fallback` when the app was opened on this screen. */
export function useBack(fallback: string) {
  const navigate = useNavigate()
  return useCallback(() => {
    const idx = (window.history.state as { idx?: number } | null)?.idx
    if ((idx ?? 0) > 0) navigate(-1)
    else navigate(fallback, { replace: true })
  }, [navigate, fallback])
}

/** Full-screen flow step: Back, a progress bar ("Step 2 of 3") and an optional close. No tabs. */
export function Flow({ side, title, step, of, onBack, onClose, children, footer, unit = 'Step', noBack, wide }: {
  side: 'parent' | 'teen'; title: string; step?: number; of?: number; onBack: () => void; onClose?: () => void
  children: ReactNode; footer?: ReactNode; unit?: string; noBack?: boolean
  /** Two panes from 1000 px (with <Cols> inside). */
  wide?: boolean
}) {
  useTitle(title)
  const { pathname } = useLocation()
  const h = useRef<HTMLHeadingElement>(null)
  useEffect(() => { if (!document.querySelector('.reward')) h.current?.focus() }, [title])
  const problem = useFamilyProblem()
  return (
    <div className={`rd-app ${side} flow${wide ? ' two-pane' : ''}`}>
      <Banner />
      <header className="rd-flowtop">
        {noBack ? <span style={{ width: 44 }} /> : <button type="button" className="icon-btn" onClick={onBack} aria-label="Back"><Icon n="back" /></button>}
        <div className="grow">
          {step != null && of != null && (
            <div className="progress" role="progressbar" aria-valuemin={1} aria-valuemax={of} aria-valuenow={step} aria-label={`${unit} ${step} of ${of}`}>
              {Array.from({ length: of }, (_, i) => <span key={i} className={i < step ? 'on' : ''} />)}
            </div>
          )}
          {step != null && <div className="steplbl" aria-hidden="true">{unit} {step} of {of}</div>}
        </div>
        {onClose ? <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><Icon n="close" /></button> : <span style={{ width: 44 }} />}
      </header>
      <main className="rd-main flowmain" id="main">
        <h1 className="flowh" tabIndex={-1} ref={h}>{title}</h1>
        {showsMoney(pathname) && <ExampleLine />}
        {problem ?? children}
      </main>
      {footer && !problem && <div className="rd-footer">{footer}</div>}
      <Toasts />
    </div>
  )
}

/** Two panes from 1000 px; one after the other on a phone (main first). */
/** Two columns on a wide screen. `swap`: the side column is the wide one. */
export function Cols({ children, side, swap, cash }: { children: ReactNode; side: ReactNode; swap?: boolean; cash?: boolean }) {
  return <div className={`cols${swap ? ' swap' : ''}${cash ? ' cash' : ''}`}><div className="col-main">{children}</div><div className="col-side">{side}</div></div>
}

export function Toasts() {
  const { toast } = useUi()
  return toast ? <div className="rd-toast" aria-hidden="true">{toast}</div> : null
}

/* ------------------------------------------------------------------ small parts */

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  // Checked every render (a quick close-and-reopen can batch into no change of `open`); a late
  // native close event is ignored once the sheet is open again. Escape is handled on `cancel`
  // (synchronous): the state closes the dialog, so a re-render in the gap before the native close
  // event can't open it again.
  useLayoutEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  })
  return (
    <dialog ref={ref} className="rd-sheet" aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose() }} onClose={() => { if (!ref.current?.open) onClose() }} onClick={(e) => { if (e.target === ref.current) onClose() }}>
      <div className="grab" aria-hidden="true" />
      <div className="sheethead"><h2 id={id}>{title}</h2><button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><Icon n="close" /></button></div>
      {open && children}
    </dialog>
  )
}

/** ⓘ: a longer explanation lives in a sheet, not on the screen. Under it, "Words to know" shows the
 *  glossary entries for `terms` and a "See all words" button (the full glossary). */
export function Info({ title, children, label, terms = [] }: { title: string; children: ReactNode; label?: string; terms?: TermId[] }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="info-btn" onClick={() => setOpen(true)} aria-label={label ?? `About: ${title}`}><span aria-hidden="true">i</span></button>
      <Sheet open={open} onClose={() => setOpen(false)} title={title}>{children}<WordsToKnow terms={terms} /></Sheet>
    </>
  )
}

/* ------------------------------------------------------------------ glossary (Stage 12) */

/** The general-information note that follows every glossary entry naming an ETF. */
function GlossNote() {
  return <p className="gloss-note">{GENERAL_INFO}</p>
}

/** "Words to know" for one ⓘ sheet, then "See all words" (opens the full glossary on top). */
export function WordsToKnow({ terms = [] }: { terms?: TermId[] }) {
  const [all, setAll] = useState(false)
  const id = useId()
  const list = termsFor(terms)
  return (
    <section className="wtk" aria-labelledby={id}>
      <h3 id={id}>Words to know</h3>
      {list.length > 0 && (
        <dl>
          {list.map((t) => <div key={t.id} className="wtk-term"><dt>{t.word}</dt><dd>{t.text}{t.note && <GlossNote />}</dd></div>)}
        </dl>
      )}
      <button type="button" className="b sm wide" onClick={() => setAll(true)} aria-haspopup="dialog">See all words</button>
      <GlossarySheet open={all} onClose={() => setAll(false)} />
    </section>
  )
}

/** Every glossary entry as a heading and its meaning (Help can show it inline). */
export function GlossaryList({ level = 3 }: { level?: 2 | 3 | 4 }) {
  const H = `h${level}` as 'h2' | 'h3' | 'h4'
  return (
    <div className="gloss">
      {GLOSSARY.map((t) => (
        <section key={t.id} className="gloss-term" id={`word-${t.id}`}>
          <H>{t.word}</H>
          <p>{t.text}</p>
          {t.note && <GlossNote />}
        </section>
      ))}
    </div>
  )
}

/** The full glossary in a sheet: opened by "See all words" in every ⓘ sheet, and from Help. */
export function GlossarySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Glossary">
      <p className="muted" style={{ marginTop: 4 }}>Short meanings of the words the app uses.</p>
      <GlossaryList />
    </Sheet>
  )
}

export function Segments<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: { v: T; label: string; badge?: number; word?: string }[]; label: string }) {
  return (
    <div className="rd-seg" role="tablist" aria-label={label} style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map((it) => (
        <button key={it.v} type="button" role="tab" aria-selected={value === it.v} tabIndex={value === it.v ? 0 : -1} onClick={() => onChange(it.v)}
          onKeyDown={(e) => {
            const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
            if (!d) return
            e.preventDefault()
            const i = (items.findIndex((x) => x.v === value) + d + items.length) % items.length
            onChange(items[i].v); (e.currentTarget.parentElement?.children[i] as HTMLElement | undefined)?.focus()
          }}>
          {it.label}{!!it.badge && <><span className="segdot" aria-hidden="true">{it.badge}</span><span className="sr-only">({it.badge} {it.word ?? 'waiting'})</span></>}
        </button>
      ))}
    </div>
  )
}

/** Short lists: show `n`, then "Show more" adds `step` at a time. */
export function useMore<T>(list: T[], n = 5, step = n) {
  const [k, setK] = useState(n)
  // One more is shown at once: a button for a single line isn't worth the tap.
  const all = list.length <= k + 1
  const more = !all ? <button type="button" className="more-btn" onClick={() => setK(k + step)}>Show more <span className="muted">({list.length - k} more)</span></button> : null
  return [all ? list : list.slice(0, k), more] as const
}

/** "General information, not advice": once, at the bottom of money screens and on order review. */
export function Disclaimer() {
  return <p className="rd-disc">{GENERAL_INFO}</p>
}

export function Avatar({ avatar, size = 40, onClick, label }: { avatar: string; size?: number; onClick?: () => void; label?: string }) {
  const a = avatarFor(avatar)
  const inner = <span className="rd-av" style={{ width: size, height: size, background: a.bg }} aria-hidden={onClick ? true : undefined} role={onClick ? undefined : 'img'} aria-label={onClick ? undefined : a.label}><Animal k={a.key} size="100%" /></span>
  return onClick ? <button type="button" className="av-btn" onClick={onClick} aria-label={label}>{inner}</button> : inner
}

export function Ring({ value, max, size = 64, stroke = 7, label, children }: { value: number; max: number; size?: number; stroke?: number; label?: string; children?: ReactNode }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r
  const p = Math.max(0, Math.min(1, max ? value / max : 0))
  return (
    <div className="ring" style={{ width: size, height: size }} role="img" aria-label={label ?? `${value} of ${max}`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--ring-bg)" strokeWidth={stroke} />
        <circle className="ring-fill" cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--ring)" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - p)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <div className="ring-in" aria-hidden="true">{children}</div>
    </div>
  )
}

export function Coin({ n }: { n: number }) {
  return <span className="coin" role="img" aria-label={`${n} credits`}><span aria-hidden="true">{n}</span></span>
}

/** The garden scene. Live: less sky and bigger plants; small: a strip for previews. */
export function GardenPic({ g, weather, progress, small, label, evening, grew }: { g: GardenState; weather: Weather; progress: number | null; small?: boolean; label: string; evening?: boolean; grew?: Set<string> }) {
  const uid = useId().replace(/[^a-z0-9]/gi, '')
  const svg = useMemo(() => gardenSVG(g, weather, progress, grew ?? new Set(), uid, { live: !small, big: !small, evening }), [g, weather, progress, small, uid, evening, grew])
  return <svg className={`garden ${small ? 'small' : ''}`} viewBox={small ? '0 110 400 190' : '0 40 400 260'} role="img" aria-label={label} dangerouslySetInnerHTML={{ __html: svg }} />
}
export function PlantArt({ c, st = 6, size = 56 }: { c: string; st?: number; size?: number }) {
  return <svg width={size} height={size} viewBox="-42 -114 84 122" aria-hidden="true" dangerouslySetInnerHTML={{ __html: plantArt(c, st) }} />
}

export function Spark({ values, up }: { values: number[]; up?: boolean }) {
  if (values.length < 2) return null
  const lo = Math.min(...values), hi = Math.max(...values), w = 64, h = 24
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${((i * w) / (values.length - 1)).toFixed(1)} ${(h - 2 - ((v - lo) / (hi - lo || 1)) * (h - 4)).toFixed(1)}`).join('')
  const isUp = up ?? values[values.length - 1] >= values[0]
  return <svg className="spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true"><path d={d} fill="none" stroke={isUp ? 'var(--up)' : 'var(--down)'} strokeWidth="2" strokeLinejoin="round" /></svg>
}

export function MixBar({ parts: given }: { parts: { cat: string; title: string; value: number }[] }) {
  const parts = [...given].sort((a, b) => b.value - a.value || a.title.localeCompare(b.title)) // biggest first, everywhere
  const total = parts.reduce((a, p) => a + p.value, 0) || 1
  const pc = (v: number) => Math.round((v / total) * 100)
  return (
    <div>
      <div className="mixbar" role="img" aria-label={`Mix: ${parts.map((p) => `${p.title} ${pc(p.value)}%`).join(', ')}`}>
        {parts.map((p) => <span key={p.cat} style={{ width: `${(p.value / total) * 100}%`, background: FLORA[p.cat]?.col ?? '#8aa' }} />)}
      </div>
      <ul className="mixkey" aria-hidden="true">
        {parts.map((p) => <li key={p.cat}><i style={{ background: FLORA[p.cat]?.col ?? '#8aa' }} />{p.title} {pc(p.value)}%</li>)}
      </ul>
    </div>
  )
}

export function Empty({ icon, title, text, action, id }: { icon: PicName; title: string; text?: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <div className="empty card" id={id}>
      <span className="ei" aria-hidden="true"><Pic n={icon} size={72} /></span>
      <b>{title}</b>
      {text && <p className="muted">{text}</p>}
      {action}
    </div>
  )
}

/* ------------------------------------------------------------------ time-scaled chart (Stage 9 accuracy) */

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dms = (d: string) => Date.parse(`${d.slice(0, 10)}T00:00:00Z`)
export interface Series { key: string; label: string; colour: string; fill?: string; dash?: boolean; step?: boolean }
/**
 * x is placed by date (a real time scale), so a quiet month takes as much room as a busy one.
 * Month labels sit on the 1st of each month, evenly spaced, and are written left to right in the
 * DOM so a screen reader reads "Oct, Nov, Dec". The same legend words everywhere ("Value", "Put in").
 */
export function TimeChart({ data, series, summary, height = 170, unit = '$', legend = true }: {
  data: { date: string }[]; series: Series[]; summary: string; height?: number; unit?: string; legend?: boolean
}) {
  const val = (d: { date: string }, k: string) => Number((d as unknown as Record<string, unknown>)[k]) || 0
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(340)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    setW(el.clientWidth || 340)
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setW(el.clientWidth || 340))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  if (data.length === 0) return <div ref={ref} />
  const H = height, L = 44, Rr = 10, T = 10, B = 22
  const t0 = dms(data[0].date), t1 = Math.max(dms(data[data.length - 1].date), t0 + 86400000)
  const vals = data.flatMap((d) => series.map((s) => val(d, s.key)))
  const lo0 = Math.min(...vals), hi0 = Math.max(...vals)
  const stepped = series.find((s) => s.step)
  const zeroBase = !!stepped
  // Round axis numbers: two to five equal steps of 1, 2, 2.5 or 5 × 10^k that cover every point and
  // leave the least empty space above it. A chart of dollars put in starts at zero; a price doesn't have to.
  const top0 = Math.max(hi0 * 1.02, lo0 + 0.5), room = zeroBase ? top0 : top0 - lo0
  let best = { lo: 0, step: top0 / 2, n: 2 }
  const mag = 10 ** Math.floor(Math.log10(room))
  let gap = Infinity
  for (const m of [0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5].map((k) => k * mag)) {
    const l = zeroBase ? 0 : Math.floor(lo0 / m) * m
    const n = Math.max(2, Math.ceil((top0 - l) / m - 1e-9))
    if (n <= 5 && n * m < gap - 1e-9) { best = { lo: l, step: m, n }; gap = n * m }
  }
  const { lo } = best, hi = lo + best.n * best.step
  const x = (d: string) => L + ((dms(d) - t0) / (t1 - t0)) * (w - L - Rr)
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B)
  // Ticks: the 1st of each month (or each week when the range is shorter than ~2 months), thinned evenly.
  const ticks: { d: string; t: string }[] = []
  const s0 = new Date(t0)
  if (t1 - t0 > 62 * 86400000) {
    for (let m = new Date(Date.UTC(s0.getUTCFullYear(), s0.getUTCMonth() + 1, 1)); m.getTime() <= t1; m = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1))) {
      ticks.push({ d: m.toISOString().slice(0, 10), t: m.getUTCMonth() === 0 ? `${MON[0]} ’${String(m.getUTCFullYear()).slice(2)}` : MON[m.getUTCMonth()] })
    }
  } else {
    for (let d = t0 + 86400000 * 3; d <= t1 - 86400000 * 2; d += 7 * 86400000) {
      const dt = new Date(d)
      ticks.push({ d: dt.toISOString().slice(0, 10), t: `${dt.getUTCDate()} ${MON[dt.getUTCMonth()]}` })
    }
  }
  const every = Math.max(1, Math.ceil(ticks.length / Math.max(1, Math.floor((w - L) / 56))))
  const shown = ticks.filter((_, i) => i % every === 0)
  const fmtAx = (v: number) => `${unit}${v >= 10000 ? `${Math.round(v / 100) / 10}k` : (Math.round(v * 100) / 100).toLocaleString('en-AU')}`
  return (
    <div className="tchart-wrap">
      <div className="tchart" ref={ref} style={{ height: H }}>
        <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} role="img" aria-label={summary}>
          <g fontSize="12" fill="#5b6b64" className="ax-y">
            {Array.from({ length: best.n + 1 }, (_, k) => lo + k * best.step).map((v, k) => <g key={k}><line x1={L} x2={w - Rr} y1={y(v)} y2={y(v)} stroke="#e8eeea" /><text x={L - 6} y={y(v) + 4} textAnchor="end">{fmtAx(v)}</text></g>)}
          </g>
          <g fontSize="12" fill="#5b6b64" className="ax-x">
            {shown.map((t) => <text key={t.d} x={Math.min(Math.max(x(t.d), L + 14), w - Rr - 16)} y={H - 5} textAnchor="middle">{t.t}</text>)}
          </g>
          {series.map((s) => {
            let p: string
            if (s.step) { p = `M${x(data[0].date)} ${y(val(data[0], s.key))}`; data.forEach((d, i) => { if (i) p += `H${x(d.date).toFixed(1)}V${y(val(d, s.key)).toFixed(1)}` }); p += `H${(w - Rr).toFixed(1)}` }
            // The day money went in, the value steps up with it. A slope there would look like growth.
            else p = data.map((d, i) => `${i ? (stepped && val(d, stepped.key) !== val(data[i - 1], stepped.key) ? `H${x(d.date).toFixed(1)}V${y(val(d, s.key)).toFixed(1)}` : `L${x(d.date).toFixed(1)} ${y(val(d, s.key)).toFixed(1)}`) : `M${x(d.date).toFixed(1)} ${y(val(d, s.key)).toFixed(1)}`}`).join('')
            const last = data[data.length - 1]
            return (
              <g key={s.key}>
                {s.fill && <path d={`${p}L${s.step ? w - Rr : x(last.date)} ${y(lo)}L${x(data[0].date)} ${y(lo)}Z`} fill={s.fill} />}
                <path d={p} fill="none" stroke={s.colour} strokeWidth={s.dash ? 1.6 : 2.4} strokeDasharray={s.dash ? '4 3' : undefined} strokeLinejoin="round" />
                {!s.dash && !s.step && <circle cx={x(last.date)} cy={y(val(last, s.key))} r="3.5" fill={s.colour} />}
              </g>
            )
          })}
        </svg>
      </div>
      {legend && series.length > 1 && (
        <ul className="legend" aria-hidden="true">
          {series.map((s) => <li key={s.key}><i className={s.dash ? 'dash' : ''} style={{ borderColor: s.colour, background: s.dash ? 'transparent' : s.colour }} />{s.label}</li>)}
        </ul>
      )}
      <ChartTable data={data} series={series} unit={unit} />
    </div>
  )
}
/** The chart's numbers as a table: up to twelve dates spread over the range, always with the last. */
function ChartTable({ data, series, unit }: { data: { date: string }[]; series: Series[]; unit: string }) {
  const [open, setOpen] = useState(false)
  const n = Math.min(12, data.length)
  const rows = Array.from({ length: n }, (_, i) => data[n === 1 ? 0 : Math.round((i * (data.length - 1)) / (n - 1))])
  const num = (v: unknown) => `${unit}${Number(v ?? 0).toLocaleString('en-AU', unit === '$' ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : {})}`
  return (
    <details className="chart-table" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Show as a table</summary>
      {open && <table><thead><tr><th scope="col">Date</th>{series.map((s) => <th key={s.key} scope="col">{s.label}</th>)}</tr></thead>
        <tbody>{rows.map((d) => <tr key={d.date}><td>{new Date(`${d.date}T00:00:00Z`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}</td>{series.map((s) => <td key={s.key}>{num((d as unknown as Record<string, unknown>)[s.key])}</td>)}</tr>)}</tbody></table>}
    </details>
  )
}

/** The same chart ranges everywhere. There is one price a trading day, so there is no 1D chart until
 *  prices within the day exist: it would have nothing to draw. */
export const RANGES = ['5D', '1M', '6M', '1Y', '5Y', 'All'] as const
export type Range = typeof RANGES[number]
/** Shown only when the data goes back far enough to differ from the range before it. Undefined: not
 *  known yet; null: there is no data, so there are no ranges. */
export function rangesSince(since: string | undefined): Range[] {
  if (!since) return [...RANGES].filter((r) => r !== '5Y')
  const days = (Date.now() - dms(since)) / 864e5
  const need: Record<Range, number> = { '5D': 0, '1M': 7, '6M': 30, '1Y': 183, '5Y': 1460, All: 0 }
  return RANGES.filter((r) => days > need[r])
}
export function RangeChips({ value, onChange, since }: { value: Range; onChange: (v: Range) => void; since?: string | null }) {
  const label: Record<Range, string> = { '5D': '5 trading days', '1M': '1 month', '6M': '6 months', '1Y': '1 year', '5Y': '5 years', All: 'All time' }
  if (since === null) return null
  const list = rangesSince(since)
  const on = list.includes(value) ? value : 'All'
  return (
    <div className="range" role="group" aria-label="Chart range">
      {list.map((r) => <button key={r} type="button" aria-pressed={on === r} title={label[r]} onClick={() => onChange(r)}>{r}</button>)}
    </div>
  )
}
/** Days back for a range ("1M" is the same rolling month the fund list uses). */
export const rangeDays = (r: Range) => (r === '5D' ? 7 : r === '1M' ? 30 : r === '6M' ? 183 : r === '1Y' ? 365 : r === '5Y' ? 1826 : 1e5)
export function sliceRange<T extends { date: string }>(d: T[], r: Range): T[] {
  if (!d.length) return d
  const end = dms(d[d.length - 1].date)
  const from = end - rangeDays(r) * 86400000
  // Keep the last point on or before the start too, so the line begins at the range's start value.
  const i = d.findIndex((p) => dms(p.date) >= from)
  return i <= 0 ? d : d.slice(i - 1)
}

/* ------------------------------------------------------------------ reward overlay */

export function Confetti({ n = 28 }: { n?: number }) {
  const cols = ['#ffc83d', '#2f9a4f', '#7cc3e0', '#ff8a8a', '#b24a9b', '#f6f1ff']
  return (
    <div className="confetti" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <i key={i} style={{ left: `${(i * 37) % 100}%`, background: cols[i % cols.length], animationDelay: `${(i % 7) * 0.07}s`, transform: `rotate(${i * 29}deg)` }} />
      ))}
    </div>
  )
}

/** A seed drops into the soil and a sprout comes up (order placed). */
export function SeedPlanting() {
  return (
    <div className="seedscene" aria-hidden="true">
      <svg viewBox="0 0 200 140" width="220" height="154">
        <ellipse cx="100" cy="122" rx="86" ry="14" fill="#82c674" />
        <ellipse cx="100" cy="118" rx="34" ry="7" fill="#7a5a3a" />
        <g className="seed"><ellipse cx="100" cy="40" rx="6" ry="8" fill="#a86a43" /></g>
        <g className="sprout">
          <path d="M100 118V92" stroke="#4f8f3a" strokeWidth="4" strokeLinecap="round" />
          <ellipse cx="90" cy="92" rx="11" ry="5" fill="#6cbf5a" transform="rotate(-25 90 92)" />
          <ellipse cx="110" cy="88" rx="11" ry="5" fill="#6cbf5a" transform="rotate(25 110 88)" />
        </g>
      </svg>
    </div>
  )
}

/** A ring that moves from `from` to `to` after it appears (the +credits moment). */
export function MovingRing({ from, to, max, level, size = 120 }: { from: number; to: number; max: number; level: number; size?: number }) {
  const [v, setV] = useState(from)
  useEffect(() => { const t = window.setTimeout(() => setV(to), 350); return () => clearTimeout(t) }, [to])
  const shown = Math.min(v, max)
  return <Ring value={shown} max={max} size={size} stroke={size / 11} label={`${Math.min(to, max)} of ${max} credits to Milestone ${level}`}><b className="ringnum">{shown}</b><span className="ringof">/ {max}</span></Ring>
}

/** `live`: the teen's level right now, so a credits ring ends on the real balance even when the
 * reward was queued a moment before the new credits arrived. */
export function RewardOverlay({ avatar, live }: { avatar?: string; live?: { credits: number; z: number; level: number } }) {
  const { reward: r, closeReward } = useUi()
  const btn = useRef<HTMLButtonElement>(null)
  // Focus stays on the card's one button while it is open, then goes back to where it was.
  const came = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (r) { if (!came.current) came.current = document.activeElement as HTMLElement | null; btn.current?.focus(); return }
    if (came.current?.isConnected) came.current.focus({ preventScroll: true })
    came.current = null
  }, [r])
  useEffect(() => {
    if (!r) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') closeReward(); if (e.key === 'Tab') { e.preventDefault(); btn.current?.focus() } }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [r, closeReward])
  if (!r) return null
  return (
    <div className={`reward k-${r.kind}`} role="dialog" aria-modal="true" aria-label={r.title}>
      {(r.kind === 'module' || r.kind === 'milestone' || r.kind === 'badge') && <Confetti />}
      <div className="reward-card">
        <RewardArt r={r} avatar={avatar} live={live} />
        <h2>{r.title}</h2>
        {r.sub && <p>{r.sub}</p>}
        {r.lines && <ul className="reward-lines">{r.lines.map((l) => <li key={l}>{l}</li>)}</ul>}
        <button ref={btn} type="button" className="b pri wide" onClick={closeReward}>{r.kind === 'milestone' ? 'Yay!' : 'Nice!'}</button>
      </div>
    </div>
  )
}

function RewardArt({ r, avatar, live }: { r: Reward; avatar?: string; live?: { credits: number; z: number; level: number } }) {
  if (r.kind === 'credits' || r.kind === 'module') {
    const to = live ? Math.min(Math.max(live.credits, r.to ?? 0), live.z) : r.to
    const max = live?.z ?? r.max
    const from = live && to != null ? Math.max(0, to - (r.credits ?? 0)) : r.from
    return (
      <div className="r-credits">
        <div className="pop-coin"><Coin n={r.credits ?? 0} /></div>
        {from != null && to != null && max != null && <MovingRing from={from} to={to} max={max} level={live?.level ?? r.level ?? 2} />}
      </div>
    )
  }
  if (r.kind === 'order') return <SeedPlanting />
  if ((r.kind === 'filled' || r.kind === 'plant') && r.cat) return <div className="r-plant"><div className="grow-in"><PlantArt c={r.cat} st={r.kind === 'plant' ? 2 : 5} size={140} /></div>{r.kind === 'plant' && <span className="chip-new">New: {FLORA[r.cat]?.plant}</span>}</div>
  if (r.kind === 'badge') return <div className="r-badge"><span className="badge-big" aria-hidden="true"><Pic n={(r.badge as PicName) ?? 'level'} size={104} /></span></div>
  if (r.kind === 'many') return <div className="r-badge"><span className="badge-big" aria-hidden="true"><Pic n="party" size={104} /></span></div>
  return <div className="r-mile"><span className="lvl-big" aria-hidden="true">{avatar ? <Avatar avatar={avatar} size={108} /> : <Pic n="level" size={108} />}</span></div>
}
