// Stage 11 teen home: the living garden fills the whole screen. Floating over it: the weather pill,
// the ✎ menu (Arrange, Postcard, Rename) and the avatar (Me); chips for ready tasks and the next
// lesson; a see-through tab bar; and a swipe-up sheet with Your week, Garden variety and the money
// tip. The seed jar sits in the sheet's peek strip, so it never covers the garden. In landscape the
// tabs and jar move to a rail on the left and the sheet becomes a side panel.
// The parent's "Visit Jamie's garden" is the same garden, read-only, with garden notes.
import { errorText } from '../../lib/api'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useOnline } from '../../components/Layout'
import { offlineLine } from '../../lib/net'
import { SlowStart } from '../../components/SlowStart'
import { tourEvent } from '../../tour/store'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from '../../lib/router'
import { currentTopic, useFamily, type TeenLite } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'
import { rpc } from '../../lib/cache'
import { buying, money, countdown, sydDayTime } from '../../lib/invest'
import { describeGarden, growthSteps, wxIconSVG, type GardenState } from '../../lib/garden'
import { monthEnd, monthStart, useGarden } from '../../lib/gardenData'
import { nextModule, plural, weekStats, weekTip } from '../../lib/stats'
import { Avatar, Coin, Disclaimer, GardenPic, Icon, Sheet, TabBar, reducedMotion, useTitle, useUi } from '../../components/rd'
import { DiversityCard, LiveGarden, NameSheet, type Insets } from '../../garden/LiveGarden'
import { REACTIONS, sydneyTime, type GardenModel } from '../../garden/model'
import type { Fence } from '../../garden/art'
import { useGardenModel } from '../../garden/useGardenModel'
import { useGardenEvents } from '../../garden/reactions'
import { useMe, useReady } from './common'
import { SimpleHome } from './Simple'
import { Pic } from '../../art/Art'
import '../../garden/home.css'

/** /teen: the garden, or the plainer home a 16 or 17-year-old chose. /teen/garden is always the garden. */
export default function Garden() {
  const me = useMe()
  const { pathname } = useLocation()
  if (me?.simple_home && pathname === '/teen') return <SimpleHome teen={me} />
  return me ? <GardenHome teen={me} /> : <div className="th"><div className="th-loading" aria-busy="true"><SlowStart screen="garden" /></div></div>
}

/** Parent → "Visit Jamie's garden": the same full-screen garden, read-only, with garden notes. */
export function WhatTeenSees() {
  const { teenId = '' } = useParams()
  const fam = useFamily()
  const teen = fam.teens.find((t) => t.id === teenId)
  return teen ? <GardenHome teen={teen} readOnly /> : <div className="th" />
}

/* ------------------------------------------------------------------ screen size and safe areas */
function useViewport() {
  const get = () => ({ w: window.innerWidth, h: window.innerHeight })
  const [v, setV] = useState(get)
  useEffect(() => {
    const on = () => setV(get())
    window.addEventListener('resize', on)
    window.visualViewport?.addEventListener('resize', on)
    return () => { window.removeEventListener('resize', on); window.visualViewport?.removeEventListener('resize', on) }
  }, [])
  return v
}
/** The phone's safe areas (notch, home indicator) in px, read from CSS env(). */
function useSafeArea(dep: unknown) {
  const [sa, setSa] = useState({ t: 0, b: 0, l: 0, r: 0 })
  useLayoutEffect(() => {
    const d = document.createElement('div')
    d.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'
    document.body.appendChild(d)
    const cs = getComputedStyle(d)
    setSa({ t: parseFloat(cs.paddingTop) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0, r: parseFloat(cs.paddingRight) || 0 })
    d.remove()
  }, [dep])
  return sa
}
function useReducedMotion() {
  const [r, setR] = useState(reducedMotion)
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const on = () => setR(!!mq?.matches)
    mq?.addEventListener?.('change', on)
    return () => mq?.removeEventListener?.('change', on)
  }, [])
  return r
}
/** A clock that ticks once a minute (the garden doesn't need seconds). */
function useMinute() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t) }, [])
  return now
}

const PEEK = 76, TABS = 64, ROW = 44

/* ------------------------------------------------------------------ the home */
function GardenHome({ teen, readOnly }: { teen: TeenLite; readOnly?: boolean }) {
  const fam = useFamily()
  const inv = useInvest()
  const nav = useNavigate()
  const ui = useUi()
  const vp = useViewport()
  const safe = useSafeArea(`${vp.w}x${vp.h}`)
  const reduced = useReducedMotion()
  const clock = useMinute()
  const { model: base, error, sounds, home, reload } = useGardenModel(teen)
  const g = useGarden(teen.id, null)
  // Stage 13: real progress the garden's animals react to (the teen's own phone only).
  const reactions = useGardenEvents(teen, !readOnly)
  useTitle(readOnly ? `${teen.nickname}'s garden` : `Hi ${teen.nickname}`)

  // Saved changes show at once (then the server's copy replaces them).
  const [patch, setPatch] = useState<Partial<GardenModel>>({})
  // Keep a just-saved change until the server's copy has it (an older copy can arrive first).
  useEffect(() => {
    setPatch((p) => {
      const l = home?.layout
      if (!l) return p
      const n = { ...p }
      if (n.name !== undefined && l.name === n.name) delete n.name
      if (n.fence !== undefined && l.fence === n.fence) delete n.fence
      if (n.layout !== undefined && JSON.stringify(l.layout ?? {}) === JSON.stringify(n.layout)) delete n.layout
      return Object.keys(n).length === Object.keys(p).length ? p : n
    })
  }, [home])
  const model = useMemo(() => (base ? { ...base, ...patch } : null), [base, patch])

  const now = clock + inv.market.offset
  const marketOpen = inv.market.open ? !inv.market.closesAt || now < inv.market.closesAt : now >= inv.market.nextOpen
  const time = sydneyTime(new Date(now))
  const [arrange, setArrange] = useState(false)
  // Me → Decorations opens the garden in arrange mode (the same as ✎ → Arrange).
  const [qs, setQs] = useSearchParams()
  const wantArrange = !readOnly && qs.get('arrange') === '1'
  useEffect(() => {
    if (!wantArrange || !model) return
    setArrange(true)
    setQs((p) => { const n = new URLSearchParams(p); n.delete('arrange'); return n }, { replace: true })
  }, [wantArrange, model, setQs])
  const [menu, setMenu] = useState(false)
  const [rename, setRename] = useState(false)
  const [card, setCard] = useState<string | null>(null)
  const [notes, setNotes] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [jarHost, setJarHost] = useState<HTMLElement | null>(null)

  const land = vp.w > vp.h
  const panelFixed = land && vp.w >= 1000 && !readOnly
  const ready = useReady(teen.id)
  const next = nextModule(teen, fam.topics, fam.modules, fam.progress)
  const railW = 84 + safe.l
  // Short phones (e.g. 320×568) keep one row of top controls; the chips move into the swipe-up
  // sheet so the garden can zoom in further. Narrow phones use short chip and weather words.
  const short = !land && !readOnly && vp.h <= 700
  const narrow = vp.w < 440
  const insets: Insets = readOnly
    ? { top: safe.t + 8 + ROW + 6, bottom: 80 + safe.b, left: safe.l, right: safe.r }
    : land
      ? { top: safe.t + 8 + ROW + 6, bottom: safe.b, left: railW, right: (panelFixed ? 360 : 0) + safe.r }
      : { top: safe.t + 8 + ROW + 6 + (short ? 0 : ROW + 6), bottom: TABS + safe.b + PEEK, left: safe.l, right: safe.r }

  const save = useCallback(async (p: { name?: string; fence?: Fence; layout?: Record<string, string> }) => {
    setPatch((x) => ({ ...x, ...p }))
    try {
      await rpc('save_garden', { p_name: p.name ?? null, p_fence: p.fence ?? null, p_layout: p.layout ?? null, p_sounds: null })
      if (p.name) tourEvent('garden-named')
      reload()
    } catch (e) { setPatch({}); ui.say(errorText(e)) }
  }, [reload, ui])
  const react = useCallback(async (noteId: string, emoji: string) => {
    const key = REACTIONS.find(([, e]) => e === emoji)?.[0]
    if (!key) return
    try { await rpc('react_garden_note', { p_note: noteId, p_reaction: key }); reload() } catch (e) { ui.say(errorText(e)) }
  }, [reload, ui])
  const makePostcard = async () => {
    setMenu(false)
    if (!model) return
    try { const { postcard } = await import('../../garden/postcard'); setCard(await postcard(model, time)) } catch { ui.say('Could not make the postcard') }
  }

  const W = g.snap?.weather
  const weatherExtra = W && W.categories.length > 0 ? (
    <ul className="rows">
      {W.categories.map((c) => (
        <li key={c.category} className="row-static">
          <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: `<svg width="26" height="26" viewBox="0 0 32 32">${wxIconSVG(c.weather)}</svg>` }} />
          <span className="grow"><b>{c.title}</b><span className="muted clamp2">{c.note}</span></span>
          {c.pct != null && <span className={c.pct >= 0 ? 'up' : 'down'}>{`${c.pct >= 0 ? '+' : '−'}${Math.abs(c.pct).toFixed(1)}%`}</span>}
        </li>
      ))}
    </ul>
  ) : null

  // Short words on narrow screens; screen readers always hear the full words.
  const makeChips = (brief: boolean) => !readOnly && (
    <>
      <Link className="th-chip" to="/teen/tasks" id="chip-tasks"><Icon n="tasks" size={18} /><span>{ready ? `${plural(ready, 'task')} ready` : 'No tasks ready'}</span></Link>
      <Link className={`th-chip${brief ? ' brief' : ''}`} to={next ? `/teen/learn/m/${next.id}` : '/teen/learn'} id="chip-lesson">
        <Icon n="learn" size={18} />
        <span>{next ? <>{brief ? <span className="sr-only">Next lesson: </span> : 'Next lesson: '}{next.title}</> : <>{brief ? <span className="sr-only">Lessons: </span> : 'Lessons: '}{brief ? 'All caught up' : 'all caught up'}</>}</span>
      </Link>
    </>
  )
  const chips = short ? null : makeChips(narrow)
  const week = model && <WeekPanel teen={teen} model={model} readOnly={readOnly} chips={short ? makeChips(false) : null} />
  const style = { ['--safe-t' as string]: `${safe.t}px`, ['--safe-b' as string]: `${safe.b}px`, ['--safe-l' as string]: `${safe.l}px`, ['--safe-r' as string]: `${safe.r}px` } as CSSProperties

  return (
    <div className={`th teen ${land ? "land" : "port"} ${readOnly ? "visit" : ""} ${arrange ? "arranging" : ""}`} style={style}>
      <main id="main" className="th-main">
        <h1 className="sr-only">{readOnly ? `${teen.nickname}'s garden (read-only)` : `${teen.nickname}'s garden`}</h1>
        {model ? (
          <LiveGarden model={model} time={time} now={now} marketOpen={marketOpen} readOnly={readOnly} reduced={reduced} sounds={!readOnly && sounds}
            arrange={arrange} insets={insets} jarHost={jarHost} reactions={readOnly ? undefined : reactions.events} onReacted={reactions.markSeen} factKey={teen.id} compactWx={land ? vp.w < 900 : narrow} weatherExtra={weatherExtra} idPrefix={readOnly ? 'p' : 't'}
            onArrange={setArrange} onLayout={(layout) => void save({ layout })} onFence={(fence) => void save({ fence })} onRename={(name) => void save({ name })}
            onReact={readOnly ? undefined : (id, e) => void react(id, e)}
            onFund={(code) => nav(readOnly ? `/parent/invest/etf/${code}` : `/teen/money/fund/${code}`)} onLesson={(id) => nav(readOnly ? '/parent/docs' : `/teen/learn/m/${id}`)} />
        ) : <div className="th-loading" aria-busy="true"><span className="sr-only">Loading the garden…</span><SlowStart screen="garden" /></div>}
        {error && <p className="err th-err" role="alert">{error}</p>}
        <GardenOffline />
      </main>

      {/* top right: ✎ and the avatar (teen) or Close (parent); chips under them or beside them */}
      {!arrange && (
        <nav className="th-tr" aria-label="Garden shortcuts">
          {land && chips && <div className="th-chips in-row">{chips}</div>}
          {!readOnly && land && !panelFixed && <button type="button" className="th-btn" onClick={() => setSheetOpen(true)} aria-label="Your week, garden variety and money tip" aria-haspopup="dialog"><Icon n="list" size={22} /></button>}
          {!readOnly && <button type="button" className="th-btn" id="garden-edit" onClick={() => setMenu(true)} aria-haspopup="dialog" aria-label="Edit garden: arrange, postcard, rename"><span aria-hidden="true" className="pen">✎</span></button>}
          {readOnly
            ? <button type="button" className="th-btn" onClick={() => nav(-1)} aria-label="Close the garden"><Icon n="close" size={22} /></button>
            : <Link to="/teen/me" className="th-av" id="me-open" aria-label="Me: level, badges and settings"><Avatar avatar={teen.avatar ?? 'fox'} size={40} /></Link>}
        </nav>
      )}
      {!land && chips && !arrange && <nav className="th-chips row2" aria-label="Next steps">{chips}</nav>}

      {/* bottom: tabs + sheet (portrait), rail + panel (landscape), note bar (parent) */}
      {readOnly ? (
        <div className="th-visitbar">
          <div className="th-jarhost" ref={setJarHost} />
          <button type="button" className="b pri" onClick={() => setNotes(true)}>Garden notes</button>
        </div>
      ) : land ? (
        <>
          <aside className="th-rail" aria-label="Tabs and seed jar">
            <TabBar side="teen" badge={ready} variant="rail" />
            <div className="th-jarhost" ref={setJarHost} />
          </aside>
          {panelFixed && <aside className="th-panel" aria-label="Your week"><div className="th-panel-in">{week}</div></aside>}
          {!panelFixed && <Sheet open={sheetOpen} onClose={() => setSheetOpen(false)} title="Your week">{week}</Sheet>}
        </>
      ) : (
        <>
          <SwipeSheet open={sheetOpen} setOpen={setSheetOpen} peek={<div className="th-jarhost" ref={setJarHost} />} hidden={arrange}>{week}</SwipeSheet>
          <TabBar side="teen" badge={ready} variant="glass" />
        </>
      )}

      <Sheet open={menu} onClose={() => setMenu(false)} title="Edit garden">
        <div className="th-menu">
          <button type="button" className="b wide" onClick={() => { setMenu(false); setArrange(true) }}>Arrange decorations and fence</button>
          <button type="button" className="b wide" onClick={() => void makePostcard()}>Make a postcard</button>
          <button type="button" className="b wide" onClick={() => { setMenu(false); setRename(true) }}>Rename the garden</button>
        </div>
      </Sheet>
      {model && <NameSheet open={rename} name={model.name} onClose={() => setRename(false)} onSave={(n) => { setRename(false); void save({ name: n }) }} />}
      <Sheet open={!!card} title="Your garden postcard" onClose={() => setCard(null)}>
        {card && model && <><img src={card} alt={`Postcard of ${model.name}`} className="th-card" /><a className="b pri wide" href={card} download={`${model.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`}>Save to this device</a><p className="hint">Saved as a picture on this device only. No sharing links, no social apps.</p></>}
      </Sheet>
      {readOnly && <NotesSheet open={notes} onClose={() => setNotes(false)} teen={teen} notes={home?.notes ?? []} onChange={reload} />}
    </div>
  )
}

/* ------------------------------------------------------------------ the swipe-up sheet (portrait) */
/** Peeks above the tab bar (with the seed jar); drag it up to read, down to hide. The title button
 *  does the same for keyboards and screen readers. */
function SwipeSheet({ open, setOpen, peek, hidden, children }: { open: boolean; setOpen: (o: boolean) => void; peek: ReactNode; hidden?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const drag = useRef<{ y0: number; t0: number; base: number; id: number; moved: boolean } | null>(null)
  const travel = () => (ref.current ? ref.current.offsetHeight - PEEK : 0)
  const setY = (y: number | null) => { const el = ref.current; if (el) { el.style.transform = y == null ? '' : `translate3d(0,${y}px,0)`; el.classList.toggle('dragging', y != null) } }
  // The drag follows the pointer anywhere on the page once it starts on the peek (a quick mouse
  // drag leaves the 76 px strip before it counts as a drag; touches are captured anyway).
  const down = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('.gl-jar')) return
    drag.current = { y0: e.clientY, t0: performance.now(), base: open ? 0 : travel(), id: e.pointerId, moved: false }
    const mv = (ev: PointerEvent) => { if (ev.pointerId === drag.current?.id) move(ev) }
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== drag.current?.id) return
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end)
      up(ev)
    }
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end)
  }
  const move = (e: PointerEvent) => {
    const d = drag.current
    if (!d) return
    const dy = e.clientY - d.y0
    if (!d.moved && Math.abs(dy) < 6) return
    if (!d.moved) d.moved = true
    setY(Math.max(0, Math.min(travel(), d.base + dy)))
  }
  const up = (e: PointerEvent) => {
    const d = drag.current
    drag.current = null
    if (!d || !d.moved) return
    const dy = e.clientY - d.y0, v = dy / Math.max(1, performance.now() - d.t0)
    setY(null)
    setOpen(v < -0.4 || (v <= 0.4 && d.base + dy < travel() / 2))
    swallow.current = true
    setTimeout(() => { swallow.current = false }, 0)
  }
  const swallow = useRef(false)
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, setOpen])
  return (
    <section ref={ref} className={`th-sheet ${open ? 'open' : ''} ${hidden ? 'hide' : ''}`} aria-label="Your week, garden variety and money tip">
      <div className="th-peek" onPointerDown={down} onClickCapture={(e) => { if (swallow.current) { e.stopPropagation(); e.preventDefault() } }}>
        <span className="th-grab" aria-hidden="true" />
        {peek}
        <button type="button" className="th-peek-btn" aria-expanded={open} aria-controls="th-week" onClick={() => setOpen(!open)} id="sheet-toggle">
          <span>Your week</span><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" className="chev"><path d="M6 15l6-6 6 6" stroke="currentColor" strokeWidth="2.4" fill="none" strokeLinecap="round" /></svg>
        </button>
      </div>
      <div className="th-week" id="th-week" inert={!open ? true : undefined}>{children}</div>
    </section>
  )
}

/* ------------------------------------------------------------------ Your week, Garden variety, money tip */
const MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const monthLabel = (d: string) => `${MON3[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`
function monthsFrom(start: string, end: string) {
  const out: string[] = []
  let [y, m] = start.split('-').map(Number)
  const [ey, em] = end.split('-').map(Number)
  while (y < ey || (y === ey && m <= em)) { out.push(`${y}-${String(m).padStart(2, '0')}-01`); m++; if (m > 12) { m = 1; y++ } }
  return out
}

function WeekPanel({ teen, model, readOnly, chips }: { teen: TeenLite; model: GardenModel; readOnly?: boolean; chips?: ReactNode }) {
  const fam = useFamily()
  const inv = useInvest()
  const g = useGarden(teen.id, null)
  const [past, setPast] = useState(false)
  const now = Date.now() + inv.market.offset
  const open = inv.market.open ? !inv.market.closesAt || now < inv.market.closesAt : now >= inv.market.nextOpen
  const waiting = inv.orders.filter((o) => o.teen_id === teen.id && buying(o))
  const waitSum = waiting.reduce((a, o) => a + Number(o.amount), 0)
  const wk = weekStats(teen.id, { ledger: fam.ledger, submissions: fam.submissions, orders: inv.orders, progress: fam.progress })
  const topic = currentTopic(teen, fam.topics, fam.modules, fam.progress)
  const tip = weekTip(topic?.id)
  const tipMod = fam.modules.find((m) => m.id === tip.module)
  const tipOpen = !!tipMod && (fam.topics.find((t) => t.id === tipMod.topic_id)?.unlock_level ?? 99) <= teen.unlocked_level
  const S = g.snap?.state
  return (
    <div className="th-weekin">
      {chips && <nav className="th-chips insheet" aria-label="Next steps">{chips}</nav>}
      {waiting.length > 0 && (() => {
        const head = waiting.length === 1
          ? `${money(waitSum)} on its way to your garden`
          : `${plural(waiting.length, 'order')} on their way · ${money(waitSum)}`
        const sub = open ? 'Buying now: the market is open' : `Ready to plant when the market opens ${sydDayTime(inv.market.nextOpen)} · in ${countdown(Math.max(0, inv.market.nextOpen - now))}`
        const body = <><Pic n="seed" size={30} /><span className="grow"><b>{head}</b><span className="muted one">{sub}</span></span></>
        return readOnly ? <div className="waitbanner" id="waiting-banner">{body}</div> : <Link className="waitbanner" id="waiting-banner" to="/teen/money">{body}</Link>
      })()}

      <section className="card recap" aria-labelledby="recap-h" id="your-week">
        <div className="row"><h2 id="recap-h" className="h3">Your week</h2><span className="muted small">{wk.label}</span></div>
        <ul className="recap-list">
          {wk.credits > 0 && <li><Coin n={wk.credits} /><span>credits earned</span></li>}
          {wk.tasks > 0 && <li><Pic n="task" size={30} /><span>{plural(wk.tasks, 'task')} approved</span></li>}
          {wk.modules > 0 && <li><Pic n="lesson" size={30} /><span>{plural(wk.modules, 'lesson')} passed</span></li>}
          {wk.invested > 0 && <li><Pic n="tree" size={30} /><span>{money(wk.invested)} invested</span></li>}
          {wk.waitingCount > 0 && <li><Pic n="seed" size={30} /><span>{money(wk.waiting)} waiting for the market ({plural(wk.waitingCount, 'order')})</span></li>}
          {!wk.credits && !wk.tasks && !wk.modules && !wk.invested && !wk.waitingCount && <li><span>A quiet week so far. Tasks and lessons show up here.</span></li>}
        </ul>
      </section>

      <DiversityCard m={model} />

      <section className="card tip" id="money-tip">
        <div className="lbl">Money tip of the week</div>
        <p>{tip.text}</p>
        {tipOpen && tipMod && !readOnly && <Link className="row-link" style={{ padding: '6px 0', minHeight: 44 }} to={`/teen/learn/m/${tipMod.id}`}><span className="grow"><b>Lesson: {tipMod.title}</b></span><Icon n="chev" size={18} /></Link>}
      </section>

      {S && S.plants.length === 0 && (
        <div className="card">
          <b>Your first plant arrives with your first milestone</b>
          <p className="muted" style={{ marginBottom: readOnly ? 0 : undefined }}>Earn {model.z} credits from tasks, shout-outs and lessons. When {fam.parentName} approves your milestone, it's invested and your first plant appears.</p>
          {!readOnly && <Link className="b wide" to="/teen/tasks">See your tasks</Link>}
        </div>
      )}
      {S && (S.first_fill ?? S.started) && <button type="button" className="more-btn" onClick={() => setPast(true)}>See your garden over time</button>}
      {S && <PastSheet open={past} onClose={() => setPast(false)} teen={teen} now={S} />}
      <p className="hint">Plants grow with deposits and time held — never with price, so the garden never shrinks.</p>
      <Disclaimer />
    </div>
  )
}

/* ------------------------------------------------------------------ parent: garden notes */
function NotesSheet({ open, onClose, teen, notes, onChange }: { open: boolean; onClose: () => void; teen: TeenLite; notes: { id: string; body: string; reaction: string | null; created_at: string; from: string }[]; onChange: () => void }) {
  const ui = useUi()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const emoji = Object.fromEntries(REACTIONS.map(([k, e, w]) => [k, `${e} ${w}`]))
  const send = async () => {
    setBusy(true)
    try { await rpc('post_garden_note', { p_teen: teen.id, p_body: text.trim() }); setText(''); onChange(); ui.say(`Note left on ${teen.nickname}'s garden sign`) } catch (e) { ui.say(errorText(e)) } finally { setBusy(false) }
  }
  const fam = useFamily()
  const dropGoal = async () => {
    try { await rpc('remove_goal', { p_teen: teen.id }); await fam.reload(); ui.say('Taken down') } catch (e) { ui.say(errorText(e)) }
  }
  const del = async (id: string) => {
    try { await rpc('delete_garden_note', { p_note: id }); onChange(); ui.say('Note removed') } catch (e) { ui.say(errorText(e)) }
  }
  const ok = text.trim().length >= 1 && text.trim().length <= 140
  return (
    <Sheet open={open} onClose={onClose} title="Garden notes">
      {teen.goal && <div className="row-static" id="teen-goal"><span className="grow"><b className="clamp2">“{teen.goal}”</b><span className="muted one">{teen.nickname}’s own words on the garden sign</span></span><button type="button" className="b sm" onClick={() => void dropGoal()} aria-label={`Take down “${teen.goal}”`}>Take down</button></div>}
      <p className="muted">A short note appears on a wooden sign in {teen.nickname}'s garden. {teen.nickname} can react with an emoji. Notes only go one way, and you can remove them.</p>
      <label className="fld"><span>Your note ({140 - text.length} characters left)</span><textarea value={text} maxLength={140} rows={3} onChange={(e) => setText(e.target.value)} /></label>
      <button type="button" className="b pri wide" disabled={!ok || busy} onClick={() => void send()}>{busy ? 'Sending…' : 'Leave the note'}</button>
      {notes.length > 0 && <>
        <h3 className="h3" style={{ marginTop: 16 }}>Recent notes</h3>
        <ul className="rows">
          {notes.map((n) => (
            <li key={n.id} className="row-static">
              <span className="grow"><b className="clamp2">“{n.body}”</b><span className="muted one">{new Date(n.created_at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })} · {n.reaction ? `${teen.nickname} reacted ${emoji[n.reaction] ?? ''}` : 'not reacted yet'}</span></span>
              <button type="button" className="b sm" onClick={() => void del(n.id)} aria-label={`Remove the note “${n.body}”`}>Remove</button>
            </li>
          ))}
        </ul>
      </>}
    </Sheet>
  )
}

/** v6 cmpText: then versus now. */
function compareText(then: GardenState, now: GardenState, label: string) {
  const dd = now.deposits - then.deposits
  const gs = growthSteps(now) - growthSteps(then)
  const nk = now.plants.length - then.plants.length
  return `${label} → now: ${plural(dd, 'more deposit')}, ${plural(gs, 'more growth step')}${nk > 0 ? `, ${plural(nk, 'new kind')} of plant` : ''}. Your garden grows with deposits and time, whatever the weather was.`
}

/** "Garden over time": a month slider (the garden then, compared with now). */
function PastSheet({ open, onClose, teen, now }: { open: boolean; onClose: () => void; teen: TeenLite; now: GardenState }) {
  const months = useMemo(() => monthsFrom(monthStart(now.first_fill ?? now.started ?? now.at), monthStart(now.at)), [now])
  const last = months.length - 1
  const [i, setI] = useState(Math.max(0, last - 1))
  const at = i < last ? monthEnd(months[i]) : null
  const then = useGarden(teen.id, open ? at : null)
  const shown = at ? then.snap : null
  return (
    <Sheet open={open} onClose={onClose} title="Your garden over time">
      {shown ? <GardenPic g={shown.state} weather={shown.weather.weather} progress={null} small label={describeGarden(shown.state, shown.weather.weather, `${teen.nickname}'s`, `in ${monthLabel(months[i])}`)} />
        : at ? <div className="garden small" style={{ aspectRatio: '400 / 190', background: '#e2f5fb' }} aria-busy="true" /> : <GardenPic g={now} weather="sun" progress={null} small label={describeGarden(now, 'sun', `${teen.nickname}'s`, 'now')} />}
      {last > 0 && (
        <div className="fld" style={{ marginTop: 12 }}>
          <label htmlFor="g-at"><span>Month: <b>{at ? monthLabel(months[i]) : 'Now'}</b></span></label>
          <input id="g-at" type="range" min={0} max={last} step={1} value={i} aria-valuetext={at ? monthLabel(months[i]) : 'Now'} onChange={(e) => setI(Number(e.target.value))} style={{ width: '100%', minHeight: 44 }} />
        </div>
      )}
      <p className="muted" aria-live="polite">{at ? (shown ? compareText(shown.state, now, monthLabel(months[i])) : 'Loading…') : 'Drag back to see an earlier month.'}</p>
    </Sheet>
  )
}

/** Stage 13 Part G: the full-screen garden has no top banner, so offline gets its own small notice. */
function GardenOffline() {
  const online = useOnline()
  return online ? null : <div className="rd-offline th-offline" role="status">{offlineLine()}</div>
}
