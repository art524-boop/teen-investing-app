// Stage 11 Step 0: clickable preview of the living garden with fixed sample data.
// Nothing here talks to the database; every switch only changes the sample data in memory.
import { StrictMode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/lexend/latin-400.css'
import '@fontsource/lexend/latin-600.css'
import '@fontsource/lexend/latin-700.css'
import '../styles.css'
import '../rd.css'
import './preview.css'
import { DiversityCard, LiveGarden, postcard } from '../garden/LiveGarden'
import * as A from '../garden/art'
import * as M from '../garden/model'

type Model = M.GardenModel & { lessonTick: number }
const DAY = 86400000

/** Next market open (Mon–Fri 10:00 Sydney; December is daylight time, UTC+11). */
function nextOpen(now: number) {
  for (let d = 0; d < 8; d++) {
    const t = new Date(now + d * DAY)
    const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney' }).format(t)
    const at = Date.parse(`${ymd}T10:00:00+11:00`)
    const wd = new Date(`${ymd}T12:00:00Z`).getUTCDay()
    if (wd >= 1 && wd <= 5 && at > now) return at
  }
  return now + DAY
}

const FUNDS: Record<string, { cat: A.Cat; title: string; name: string; lesson: { id: string; title: string } }> = {
  EX07: { cat: 'gl', title: 'World Shares', name: 'Example World Shares Fund', lesson: { id: 'm6', title: 'Shares and ETFs' } },
  EX01: { cat: 'au', title: 'Australian 200', name: 'Example Australian 200 Fund', lesson: { id: 'm5', title: 'What is investing?' } },
  EX19: { cat: 'pr', title: 'Australian Property', name: 'Example Australian Property Fund', lesson: { id: 'm8', title: 'Diversification' } },
  EX21: { cat: 'bo', title: 'Australian Bond', name: 'Example Australian Bond Fund', lesson: { id: 'm7', title: 'Risk and return' } },
  EX13: { cat: 'em', title: 'Emerging Markets', name: 'Example Emerging Markets Fund', lesson: { id: 'm8', title: 'Diversification' } },
  EX30: { cat: 'et', title: 'Ethically Screened Global', name: 'Example Ethically Screened Global Fund', lesson: { id: 'm11', title: 'Fees and costs' } },
  EX15: { cat: 'se', title: 'Global Technology', name: 'Example Global Technology Fund', lesson: { id: 'm7', title: 'Risk and return' } },
  EX27: { cat: 'di', title: 'Balanced Mix', name: 'Example Balanced Mix Fund', lesson: { id: 'm8', title: 'Diversification' } },
  EX05: { cat: 'sm', title: 'Australian Small Companies', name: 'Example Australian Small Companies Fund', lesson: { id: 'm7', title: 'Risk and return' } },
  EX25: { cat: 'ca', title: 'Cash', name: 'Example Cash Fund', lesson: { id: 'm2', title: 'Saving and interest' } },
}
const NEW_FUNDS = ['EX13', 'EX30', 'EX15', 'EX27', 'EX05', 'EX25']
const plant = (code: string, steps: number, since: string, fed: { label: string; amount: number; date: string }[], growth: number): M.GPlant => {
  const f = FUNDS[code], putIn = fed.reduce((s, x) => s + x.amount, 0)
  return { category: f.cat, title: f.title, steps, since, deposits: fed.length, etfs: [code], fund: f.name, putIn, value: Math.round(putIn * growth * 100) / 100, fed, lesson: f.lesson }
}
function start(now: number): Model {
  return {
    teen: 'Jamie', parent: 'Alex', name: "Jamie's garden",
    plants: [
      plant('EX07', 7, '2026-03-02', [{ label: 'Level 1 milestone', amount: 100, date: '2026-03-02' }, { label: 'Steady plan', amount: 200, date: '2026-06-01' }, { label: 'Invest now', amount: 260, date: '2026-09-14' }], 1.094),
      plant('EX01', 4, '2026-05-18', [{ label: 'Steady plan', amount: 150, date: '2026-05-18' }, { label: 'Steady plan', amount: 150, date: '2026-10-05' }], 1.0625),
      plant('EX19', 2, '2026-08-10', [{ label: 'Invest now', amount: 150, date: '2026-08-10' }], 1.008),
      plant('EX21', 0, '2026-11-20', [{ label: 'Invest now', amount: 100, date: '2026-11-20' }], 1.0035),
    ],
    features: [1], badges: { task: 'x', mod: 'x', mile: 'x' }, level: 1, credits: 81, z: 100, pending: false,
    waiting: [{ id: 'w1', category: 'gl', title: 'World Shares', amount: 100, opensAt: nextOpen(now) }],
    weather: 'sun', weatherLine: '', monthLabel: 'December', layout: {}, notes: [], steady: ['gl', 'au'], steadyTick: 0, steadyAmount: 50, topic: 2, lessonTick: 0,
  }
}

const money = (n: number) => `$${n.toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const reducedPref = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
type View = 'teen' | 'parent' | 'money' | 'art'
type TimeSel = 'auto' | A.TimeOfDay

/* ------------------------------------------------------------------ small sheet */
function Sheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close() }, [open])
  return (
    <dialog ref={ref} className="rd-sheet" aria-label={title} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose() }}>
      <div className="grab" aria-hidden="true" />
      <div className="sheethead"><h2>{title}</h2><button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg></button></div>
      {open && children}
    </dialog>
  )
}

/* ------------------------------------------------------------------ the preview */
function Preview() {
  const [now, setNow] = useState(() => Date.now())
  const [m, setM] = useState<Model>(() => start(Date.now()))
  const [view, setView] = useState<View>(() => (new URLSearchParams(location.search).get('view') as View) || 'teen')
  const [timeSel, setTimeSel] = useState<TimeSel>('auto')
  const [market, setMarket] = useState(false)
  const [reduced, setReduced] = useState(reducedPref)
  const [sounds, setSounds] = useState(false)
  const [full, setFull] = useState<null | 'teen' | 'parent'>(null)
  const [arrange, setArrange] = useState(false)
  const [panel, setPanel] = useState(false)
  const [msg, setMsg] = useState('')
  const [card, setCard] = useState<string | null>(null)
  const [noteOpen, setNoteOpen] = useState(false)
  const time: A.TimeOfDay = timeSel === 'auto' ? M.sydneyTime(new Date(now)) : timeSel
  const mRef = useRef(m)
  mRef.current = m

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 20000); return () => clearInterval(t) }, [])
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(''), 3500); return () => clearTimeout(t) }, [msg])

  // Market open: waiting orders fill (a moment later, like the server job).
  useEffect(() => {
    if (!market || !m.waiting.length) return
    const t = setTimeout(() => setM((x) => {
      let plants = x.plants
      for (const w of x.waiting) {
        const code = Object.keys(FUNDS).find((k) => FUNDS[k].cat === w.category && FUNDS[k].title === w.title)!
        const have = plants.find((p) => p.category === w.category)
        const fed = { label: 'Invest now', amount: w.amount, date: new Date().toISOString().slice(0, 10) }
        plants = have ? plants.map((p) => p.category === w.category ? { ...p, steps: p.steps + 2, deposits: p.deposits + 1, putIn: (p.putIn ?? 0) + w.amount, value: (p.value ?? 0) + w.amount, fed: [...(p.fed ?? []), fed] } : p)
          : [...plants, plant(code, 0, fed.date, [fed], 1)]
      }
      return { ...x, waiting: [], plants }
    }), 1200)
    return () => clearTimeout(t)
  }, [market, m.waiting])

  const act = (a: string) => {
    setPanel(false)
    setM((x) => {
      switch (a) {
        case 'credits': { const c = x.credits + 5; return { ...x, credits: c, pending: c >= x.z } }
        case 'lesson': { const c = x.credits + 3; return { ...x, credits: c, pending: c >= x.z, lessonTick: x.lessonTick + 1 } }
        case 'topic': { const t = [1, 2, 3, 4, 5, 6].find((n) => !x.features.includes(n)); return t ? { ...x, features: [...x.features, t], topic: Math.min(6, t + 1), badges: t === 4 ? { ...x.badges, dip: 'x' } : x.badges } : x }
        case 'fill': return { ...x, credits: Math.max(x.credits, x.z), pending: true }
        case 'approve': return x.pending ? levelUp(x) : x
        case 'water': return { ...x, steadyTick: x.steadyTick + 1, plants: x.plants.map((p) => x.steady.includes(p.category) ? { ...p, steps: p.steps + 1, putIn: (p.putIn ?? 0) + x.steadyAmount / 2, value: (p.value ?? 0) + x.steadyAmount / 2 } : p) }
        case 'note': return { ...x, notes: [...x.notes, { id: `n${x.notes.length + 1}`, text: x.notes.length ? 'Great work on your lessons this week!' : 'So proud of you for finishing Money basics. Keep growing! 🌱', from: x.parent, at: 'Just now' }] }
        case 'order': {
          const code = NEW_FUNDS.find((c) => !x.plants.some((p) => p.category === FUNDS[c].cat) && !x.waiting.some((w) => w.category === FUNDS[c].cat)) ?? 'EX07'
          return { ...x, waiting: [...x.waiting, { id: `w${Date.now()}`, category: FUNDS[code].cat, title: FUNDS[code].title, amount: 50, opensAt: nextOpen(Date.now()) }] }
        }
        case 'six': return { ...x, badges: { ...x.badges, six: 'x' } }
        case 'reset': return start(Date.now())
        default: return x
      }
    })
    if (a === 'jump') {
      const x = mRef.current
      setM({ ...x, credits: Math.max(x.credits, x.z), pending: true })
      setTimeout(() => setM((y) => (y.pending ? levelUp(y) : y)), reduced ? 900 : 2600)
    }
    if (a === 'reset') { setMarket(false); setArrange(false) }
  }
  function levelUp(x: Model): Model {
    const code = NEW_FUNDS.find((c) => !x.plants.some((p) => p.category === FUNDS[c].cat))
    const date = new Date().toISOString().slice(0, 10)
    // The milestone ($100) is split like the plan: half into World Shares, half into a new kind of plant.
    let plants = x.plants.map((p) => p.category === 'gl' ? { ...p, steps: p.steps + 2, deposits: p.deposits + 1, putIn: (p.putIn ?? 0) + x.z / 2, value: (p.value ?? 0) + x.z / 2, fed: [...(p.fed ?? []), { label: `Level ${x.level + 1} milestone`, amount: x.z / 2, date }] } : p)
    if (code) plants = [...plants, plant(code, 0, date, [{ label: `Level ${x.level + 1} milestone`, amount: x.z / 2, date }], 1)]
    return { ...x, level: x.level + 1, credits: x.credits - x.z, pending: false, plants, badges: { ...x.badges, mile: 'x' } }
  }
  useEffect(() => { (window as unknown as { gp: unknown }).gp = { act, setTime: setTimeSel, setWeather: (w: A.GWeather) => setM((x) => ({ ...x, weather: w })), setMarket, setReduced, setView, setFull, setArrange, setSounds, get: () => mRef.current } })

  const common = { time, now, marketOpen: market, reduced, sounds }
  const garden = (mode: 'inline' | 'full', readOnly = false) => (
    <LiveGarden {...common} model={m} mode={mode} readOnly={readOnly} arrange={!readOnly && arrange} idPrefix={readOnly ? 'p' : 't'}
      onExpand={() => setFull(readOnly ? 'parent' : 'teen')} onArrange={setArrange}
      onLayout={(layout) => setM((x) => ({ ...x, layout }))} onFence={(fence) => setM((x) => ({ ...x, fence }))}
      onRename={(name) => setM((x) => ({ ...x, name }))}
      onReact={(id, e) => setM((x) => ({ ...x, notes: x.notes.map((n) => (n.id === id ? { ...n, reaction: e } : n)) }))}
      onFund={(c) => setMsg(`Opens the ${FUNDS[c]?.title ?? c} fund page (real app)`)} onLesson={(id) => setMsg(`Opens lesson ${id} (real app)`)} />
  )
  const savePostcard = async () => { try { setCard(await postcard(m, time)) } catch { setMsg('Could not make the postcard') } }

  return (
    <div className={`rd-app ${view === 'teen' || view === 'art' ? 'teen' : ''} gp`}>
      <header className="gp-top">
        <div className="gp-views" role="tablist" aria-label="Preview screens">
          {([['teen', 'Teen garden'], ['parent', 'Parent home'], ['money', 'Add money'], ['art', 'Art']] as [View, string][]).map(([v, l]) =>
            <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => { setView(v); setArrange(false) }}>{l}</button>)}
        </div>
        <button type="button" className="gp-sw" aria-expanded={panel} aria-controls="gp-panel" onClick={() => setPanel((p) => !p)}>
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h4M12 17h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /><circle cx="16" cy="7" r="2.4" fill="none" stroke="currentColor" strokeWidth="2" /><circle cx="10" cy="17" r="2.4" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
          Switches
        </button>
      </header>
      {panel && <Switches {...{ timeSel, setTimeSel, market, setMarket, reduced, setReduced, sounds, setSounds, act, m, setWeather: (w: A.GWeather) => { setM((x) => ({ ...x, weather: w })); setPanel(false) } }} />}

      {view === 'teen' && (
        <main className="gp-main">
          {!full && garden('inline')}
          <div className="gp-pad">
            <div className="gp-acts">
              <button type="button" className="b sm" onClick={() => setArrange(true)} disabled={arrange}>Arrange</button>
              <button type="button" className="b sm" onClick={savePostcard}>Postcard</button>
              <button type="button" className="b sm" onClick={() => setFull('teen')}>Full screen</button>
            </div>
            <div className="tiles">
              <a className="tile" href="#tasks" onClick={(e) => { e.preventDefault(); setMsg('Opens Tasks (real app)') }}><span className="tile-ic" aria-hidden="true">✓</span><b>Tasks</b><span className="muted">2 ready</span></a>
              <a className="tile" href="#learn" onClick={(e) => { e.preventDefault(); setMsg('Opens Learn (real app)') }}><span className="tile-ic" aria-hidden="true">📖</span><b>Next lesson</b><span className="muted">{M.TOPIC_TIPS[m.topic]?.[0].lesson ?? 'All done'}</span></a>
              <a className="tile" href="#me" onClick={(e) => { e.preventDefault(); setMsg('Opens Me → Settings (real app): gentle sounds switch') }}><span className="tile-ic" aria-hidden="true">🔔</span><b>Sounds</b><span className="muted">{sounds ? 'On' : 'Off'} · Settings</span></a>
            </div>
            <DiversityCard m={m} />
            <section className="card" aria-labelledby="wk-h">
              <div className="row"><h2 id="wk-h" className="h3" style={{ margin: 0 }}>Your week</h2><span className="muted small">7–13 Dec</span></div>
              <ul className="rows"><li className="row-static"><span className="grow">Seeds earned</span><b>+14</b></li><li className="row-static"><span className="grow">Lessons passed</span><b>1</b></li><li className="row-static"><span className="grow">Garden</span><b>{m.plants.length} plants</b></li></ul>
            </section>
            <p className="hint">Preview with made-up sample data. Practice money. Nothing here is saved.</p>
          </div>
        </main>
      )}

      {view === 'parent' && (
        <main className="gp-main gp-pad">
          <h1 className="gp-h1">Home</h1>
          <section className="card gp-visit">
            <div className="gp-thumb" aria-hidden="true">{!full && garden('inline', true)}</div>
            <h2 className="h3">{m.name}</h2>
            <p className="small muted" style={{ marginTop: 0 }}>{m.plants.length} kinds of plant · Level {m.level} · {m.credits} of {m.z} seeds{m.pending ? ' · waiting for you' : ''}</p>
            <div className="gp-acts">
              <button type="button" className="b pri" onClick={() => setFull('parent')}>Visit {m.teen}'s garden</button>
              <button type="button" className="b" onClick={() => setNoteOpen(true)}>Leave a garden note</button>
            </div>
            {m.notes.length > 0 && <p className="small" style={{ marginBottom: 0 }}>Your note: “{m.notes[m.notes.length - 1].text}” {m.notes[m.notes.length - 1].reaction ? <b>· {m.teen} reacted {m.notes[m.notes.length - 1].reaction}</b> : <span className="muted">· not seen yet</span>}</p>}
          </section>
          {m.pending && <section className="card"><b>Level {m.level + 1} reached</b><p className="small muted">{m.teen} filled the seed jar. Approving moves {money(m.z)} of practice money into the milestone plan.</p><button type="button" className="b pri wide" onClick={() => act('approve')}>Approve Level {m.level + 1}</button></section>}
          <p className="hint">Practice money. The visit is read-only: {m.teen}'s layout can't be changed from here.</p>
        </main>
      )}

      {view === 'money' && <AddMoneyDemo onMsg={setMsg} reduced={reduced} />}
      {view === 'art' && <ArtGallery />}

      {full && (
        <FullGarden onClose={() => { setFull(null); setArrange(false) }} label={full === 'parent' ? `${m.teen}'s garden (visiting, read-only)` : m.name}>
          {garden('full', full === 'parent')}
          {full === 'teen' && !arrange && <div className="gp-fullacts"><button type="button" className="b sm" onClick={() => setArrange(true)}>Arrange</button><button type="button" className="b sm" onClick={savePostcard}>Postcard</button></div>}
        </FullGarden>
      )}

      <Sheet open={!!card} title="Your garden postcard" onClose={() => setCard(null)}>
        {card && <><img src={card} alt={`Postcard of ${m.name}`} className="gp-card" /><a className="b pri wide" href={card} download={`${m.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`}>Save to phone</a><p className="hint">Saved as a picture on this phone only. No sharing links, no social apps.</p></>}
      </Sheet>
      <NoteSheet open={noteOpen} onClose={() => setNoteOpen(false)} teen={m.teen} onSend={(text) => { setM((x) => ({ ...x, notes: [...x.notes, { id: `n${x.notes.length + 1}`, text, from: x.parent, at: 'Just now' }] })); setNoteOpen(false); setMsg(`Note left on ${m.teen}'s garden sign`) }} />
      {msg && <div className="gp-msg" role="status">{msg}</div>}
    </div>
  )
}

function Switches(p: { timeSel: TimeSel; setTimeSel: (t: TimeSel) => void; market: boolean; setMarket: (b: boolean) => void; reduced: boolean; setReduced: (b: boolean) => void; sounds: boolean; setSounds: (b: boolean) => void; act: (a: string) => void; m: Model; setWeather: (w: A.GWeather) => void }) {
  const seg = <T extends string>(label: string, val: T, opts: [T, string][], set: (v: T) => void) => (
    <fieldset className="gp-seg"><legend>{label}</legend><div>{opts.map(([v, l]) => <button key={v} type="button" aria-pressed={val === v} onClick={() => set(v)}>{l}</button>)}</div></fieldset>
  )
  const tog = (label: string, on: boolean, set: (b: boolean) => void) => <label className="gp-tog"><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} /><span>{label}</span></label>
  return (
    <section id="gp-panel" className="gp-panel" aria-label="Preview switches">
      {seg('Time of day (Sydney)', p.timeSel, [['auto', 'Now'], ['morning', 'Morning'], ['day', 'Day'], ['golden', 'Golden'], ['evening', 'Evening'], ['night', 'Night']], p.setTimeSel)}
      {seg('This month', p.m.weather, [['sun', 'Sunny'], ['cloud', 'Cloudy'], ['rain', 'Rainy'], ['rainbow', 'Recovery']], p.setWeather)}
      <div className="gp-togs">{tog('Market open', p.market, p.setMarket)}{tog('Reduced motion', p.reduced, p.setReduced)}{tog('Gentle sounds', p.sounds, p.setSounds)}</div>
      <fieldset className="gp-seg"><legend>Things that happen</legend><div className="gp-grid">
        <button type="button" onClick={() => p.act('credits')}>Task approved +5</button>
        <button type="button" onClick={() => p.act('lesson')}>Lesson passed +3</button>
        <button type="button" onClick={() => p.act('fill')} disabled={p.m.pending}>Fill the jar</button>
        <button type="button" onClick={() => p.act('approve')} disabled={!p.m.pending}>Parent approves</button>
        <button type="button" className="hi" onClick={() => p.act('jump')}>Jump to next level</button>
        <button type="button" onClick={() => p.act('topic')} disabled={p.m.features.length >= 6}>Finish a topic</button>
        <button type="button" onClick={() => p.act('order')}>Order while closed</button>
        <button type="button" onClick={() => p.act('water')}>Steady plan day</button>
        <button type="button" onClick={() => p.act('note')}>Parent note</button>
        <button type="button" onClick={() => p.act('six')} disabled={!!p.m.badges.six}>6 months badge</button>
        <button type="button" onClick={() => p.act('reset')}>Reset</button>
      </div></fieldset>
      <p className="small muted" style={{ margin: 0 }}>Level {p.m.level} · {p.m.credits}/{p.m.z} seeds · topics {p.m.features.join(', ')} · {p.m.waiting.length} waiting</p>
    </section>
  )
}

function FullGarden({ onClose, label, children }: { onClose: () => void; label: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} className="gp-full" aria-label={label} onClose={onClose}>
      {children}
      <button type="button" className="gp-close" onClick={onClose} aria-label="Close full-screen garden"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg></button>
    </dialog>
  )
}

function NoteSheet({ open, onClose, onSend, teen }: { open: boolean; onClose: () => void; onSend: (t: string) => void; teen: string }) {
  const [v, setV] = useState('')
  useEffect(() => { if (open) setV('') }, [open])
  return (
    <Sheet open={open} title="Leave a garden note" onClose={onClose}>
      <p className="muted" style={{ marginTop: 0 }}>It appears on a little wooden sign in {teen}'s garden. {teen} can react with an emoji.</p>
      <label className="fld"><span>Your note</span><textarea rows={3} maxLength={140} value={v} onChange={(e) => setV(e.target.value)} /></label>
      <p className="hint">Up to 140 characters. Only your family sees it.</p>
      <button type="button" className="b pri wide" disabled={!v.trim()} onClick={() => onSend(v.trim())}>Put up the sign</button>
    </Sheet>
  )
}

/* ------------------------------------------------------------------ Part G5: Add practice money */
function parseAmt(s: string) { return /^\d{1,9}(\.\d{0,2})?$/.test(s) ? Number(s) : NaN }
function AddMoneyDemo({ onMsg, reduced }: { onMsg: (s: string) => void; reduced: boolean }) {
  const [wallet, setWallet] = useState(850)
  const [open, setOpen] = useState(false)
  const [done, setDone] = useState<{ n: number; after: number } | null>(null)
  const [bump, setBump] = useState(0)
  const chip = useRef<HTMLButtonElement>(null)
  const added = (n: number) => {
    const after = Math.round((wallet + n) * 100) / 100
    setOpen(false)
    if (!reduced && chip.current) {
      const r = chip.current.getBoundingClientRect()
      for (let i = 0; i < 6; i++) {
        const c = document.createElement('span')
        c.className = 'gp-coin'
        c.style.left = `${r.left + r.width / 2 - 11 + (i % 3 - 1) * 10}px`
        c.style.top = `${r.top - 150}px`
        document.body.append(c)
        c.animate([{ transform: 'translateY(0) rotateY(0)', opacity: 0 }, { opacity: 1, offset: 0.15 }, { transform: `translateY(${150 + r.height / 2 - 11}px) rotateY(720deg)`, opacity: 1, offset: 0.9 }, { transform: `translateY(${150 + r.height / 2 - 11}px) scale(.6)`, opacity: 0 }], { duration: 800, delay: i * 90, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'forwards' }).finished.then(() => c.remove())
      }
      setTimeout(() => { setWallet(after); setBump((b) => b + 1) }, 900)
    } else setWallet(after)
    setDone({ n, after })
  }
  return (
    <main className="gp-main gp-pad">
      <div className="row"><h1 className="gp-h1">Invest</h1><button ref={chip} type="button" className={`gp-wchip ${bump ? 'bump' : ''}`} key={bump} onClick={() => setOpen(true)} aria-label={`Practice wallet ${money(wallet)}. Add practice money`}><span aria-hidden="true">👛</span>{money(wallet)}</button></div>
      <p className="small muted" style={{ marginTop: 0 }}>Practice money</p>
      {done && (
        <section className="card gp-done" role="status">
          <b>Added {money(done.n)} — wallet now {money(done.after)}</b>
          <div className="gp-acts"><button type="button" className="b pri" onClick={() => onMsg('Opens Invest now with the wallet amount ready (real app)')}>Invest it now</button><button type="button" className="b" onClick={() => setDone(null)}>Done</button></div>
        </section>
      )}
      <div className="gp-entry">
        <p className="small muted">The same sheet opens from every place money is added:</p>
        <div className="gp-grid2">
          <button type="button" className="b" onClick={() => setOpen(true)}>Home quick action</button>
          <button type="button" className="b" onClick={() => setOpen(true)}>Wallet chip</button>
          <button type="button" className="b" onClick={() => setOpen(true)}>Invest overview</button>
          <button type="button" className="b" onClick={() => setOpen(true)}>Checklist step 4</button>
        </div>
      </div>
      <AddMoney open={open} onClose={() => setOpen(false)} wallet={wallet} teen="Jamie" onAdded={added} />
    </main>
  )
}
function AddMoney({ open, onClose, wallet, teen, onAdded }: { open: boolean; onClose: () => void; wallet: number; teen: string; onAdded: (n: number) => void }) {
  const [amt, setAmt] = useState('')
  const inp = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => { if (open) { setAmt(''); setTimeout(() => inp.current?.focus(), 60) } }, [open])
  const n = parseAmt(amt)
  const ok = n > 0
  const bad = amt !== '' && !ok
  return (
    <Sheet open={open} title="Add practice money" onClose={onClose}>
      <p className="muted" style={{ marginTop: 0 }}>Goes into {teen}'s practice wallet.</p>
      <label className="gp-amt"><span className="sr-only">Amount in dollars</span><span aria-hidden="true">$</span>
        <input ref={inp} inputMode="decimal" enterKeyHint="done" placeholder="0" value={amt} aria-describedby="gp-after" aria-invalid={bad}
          onChange={(e) => setAmt(e.target.value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1'))} onKeyDown={(e) => { if (e.key === 'Enter' && ok) onAdded(n) }} /></label>
      <p id="gp-after" className={bad ? 'err' : 'gp-after'} role={bad ? 'alert' : undefined}>{bad ? 'Enter dollars and cents, like 250 or 99.50.' : <>Wallet after: <b>{money(wallet + (ok ? n : 0))}</b></>}</p>
      <button type="button" className="b pri wide" disabled={!ok} onClick={() => onAdded(n)}>Add money</button>
      <p className="hint">Practice money only — not real money.</p>
    </Sheet>
  )
}

/* ------------------------------------------------------------------ art gallery (every growth stage, creature and decoration) */
function ArtGallery() {
  const cats = Object.keys(A.SPECIES) as A.Cat[]
  const v = useMemo(() => cats.map((c) => ({ c, stages: [0, 1, 2, 3, 4].map((s) => ({ s, b: A.plantBox(c, s), svg: A.plantSVG(c, s) })) })), [cats])
  return (
    <main className="gp-main gp-pad">
      <h1 className="gp-h1">Garden art</h1>
      <p className="small muted" style={{ marginTop: 0 }}>Hand-drawn SVG, Australian natives. Five growth stages, each a different shape: seedling, sprout, young, mature, flourishing.</p>
      {v.map(({ c, stages }) => (
        <section key={c} className="card gp-art">
          <h2 className="h3" style={{ margin: 0 }}>{A.SPECIES[c].name}</h2>
          <div className="gp-stages">{stages.map(({ s, b, svg }) => <figure key={s}><svg viewBox={`${-b.w / 2} ${-b.h + 6} ${b.w} ${b.h}`} width="100%" height="84" preserveAspectRatio="xMidYMax meet" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} /><figcaption>{A.STAGE_NAMES[s]}</figcaption></figure>)}</div>
        </section>
      ))}
      <section className="card gp-art"><h2 className="h3" style={{ margin: 0 }}>Creatures</h2>
        <div className="gp-stages wrap">{Object.entries(A.CREATURE_SVG).map(([k, a]) => <figure key={k}><svg viewBox={`${-a.w / 2} ${-a.h + 4} ${a.w} ${a.h}`} width="100%" height="56" aria-hidden="true" dangerouslySetInnerHTML={{ __html: a.svg }} /><figcaption>{k}</figcaption></figure>)}</div></section>
      <section className="card gp-art"><h2 className="h3" style={{ margin: 0 }}>Decorations</h2>
        <div className="gp-stages wrap">{Object.entries(A.DECOR_SVG).map(([k, a]) => <figure key={k}><svg viewBox={`${-a.w / 2} ${-a.h + 4} ${a.w} ${a.h}`} width="100%" height="60" aria-hidden="true" dangerouslySetInnerHTML={{ __html: a.svg }} /><figcaption>{k}</figcaption></figure>)}</div></section>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<StrictMode><Preview /></StrictMode>)
