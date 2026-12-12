import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { FLORA, WXN, wxIconSVG, type Weather } from '../lib/garden'
import {
  ACTIVITY, CREDIT_HISTORY, Coin, Disclaimer, Flow, GARDEN, Garden, HISTORY, Icon, Info, MODULES, MixBar, PARENT, PlantArt, QUESTIONS, RangeChips, Ring, Segments,
  Sheet, Shell, TEEN, TOPICS, TimeChart, WEATHER, Avatar, ago, cat, countdown, etf, go, heldFor, holdingsValue, longDate, money, nowMs, openText, pctTxt, price, putIn,
  r2, signed, sliceRange, useMore, useRoute, useStore, when, type Module,
} from './core'
import { Confetti } from './rewards'
import rawAll from './demo.json'

/* ------------------------------------------------------------------ shell: rewards sent from the parent's phone arrive here */

function TShell({ title, children, sub }: { title: string; children: ReactNode; sub?: ReactNode }) {
  const { s, a, reward, celebrate } = useStore()
  useEffect(() => {
    if (reward || !s.teenInbox.length) return
    const t = window.setTimeout(() => { const r = a.takeInbox(); if (r) celebrate(r) }, 450)
    return () => clearTimeout(t)
  }, [s.teenInbox.length, reward]) // eslint-disable-line react-hooks/exhaustive-deps
  return <Shell side="teen" title={title} sub={sub} avatar={<Avatar size={40} onClick={() => go('/t/me')} label="Me: level, badges and settings" />}>{children}</Shell>
}

const nextModule = (passed: string[], level: number) =>
  MODULES.filter((m) => TOPICS.find((t) => t.id === m.topic_id)!.unlock_level <= level)
    .sort((x, y) => topicOrder(x) - topicOrder(y) || x.sort_order - y.sort_order)
    .find((m) => !passed.includes(m.id))
const topicOrder = (m: Module) => TOPICS.find((t) => t.id === m.topic_id)!.sort_order

/* ------------------------------------------------------------------ Garden */

const TIPS = [
  'Spreading money across many companies means one bad day for one company matters less.',
  'Fees come out every year. A small difference adds up over a long time.',
  'Prices go up and down. Time in the market usually matters more than timing it.',
]

export function TeenGarden() {
  return <TShell title={`Hi ${TEEN.name}`}><GardenBody /></TShell>
}

export function GardenBody({ readOnly }: { readOnly?: boolean }) {
  const { s } = useStore()
  const [wx, setWx] = useState(false)
  const ready = s.tasks.filter((t) => t.status === 'open').length
  const next = nextModule(s.passed, s.level)
  const waiting = s.orders.filter((o) => o.status === 'waiting')
  const [left, setLeft] = useState(() => Date.parse('2026-12-13T23:00:00Z') - nowMs())
  useEffect(() => { const t = window.setInterval(() => setLeft(Date.parse('2026-12-13T23:00:00Z') - nowMs()), 30000); return () => clearInterval(t) }, [])
  const href = (to: string) => (readOnly ? undefined : `#${to}`)
  const tipN = 0
  return (
    <>
      <div className="garden-wrap">
        <Garden progress={Math.min(1, s.credits / 100)} label={`${TEEN.name}'s garden: a gum tree (growing), a saltbush, a bottlebrush and a tree fern (just planted), a bird bath; cloudy sky.`} />
        <button type="button" className="wxpill" onClick={() => setWx(true)} aria-haspopup="dialog">
          <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: `<svg width="22" height="22" viewBox="0 0 32 32">${wxIconSVG(WEATHER.weather)}</svg>` }} />
          {cap(WXN[WEATHER.weather])} so far in December
        </button>
      </div>

      <div className="tiles">
        <a className="tile" href={href('/t/me')}>
          <Ring value={s.credits} max={100} size={54} stroke={6} label={`Level ${s.level + 1}: ${Math.min(s.credits, 100)} of 100 credits`}><Icon n="star" size={20} /></Ring>
          <span><b>Level {s.level + 1}</b><span className="muted">{s.credits >= 100 ? 'Reached!' : `${s.credits}/100 credits`}</span></span>
        </a>
        <a className="tile" href={href('/t/tasks')}>
          <span className="tile-ic"><Icon n="tasks" size={24} /></span>
          <span><b>Tasks</b><span className="muted">{ready} ready</span></span>
        </a>
        <a className="tile" href={href(next ? `/t/module/${next.id}` : '/t/learn')}>
          <span className="tile-ic"><Icon n="learn" size={24} /></span>
          <span><b>Next lesson</b><span className="muted one">{next?.title ?? 'All done'}</span></span>
        </a>
      </div>

      {waiting.length > 0 && (
        <a className="waitbanner" href={href('/t/money')}>
          <span className="seedico" aria-hidden="true">🌱</span>
          <span className="grow"><b>{money(waiting[0].amount)} {etf(waiting[0].lines[0].code).short_name} on its way</b><span className="muted one">Arrives {openText()} · in {countdown(left)}</span></span>
        </a>
      )}

      <section className="card recap" aria-labelledby="recap">
        <h2 id="recap" className="h3">Your week</h2>
        <ul className="recap-list">
          <li><Coin n={23} /><span>credits from 3 tasks</span></li>
          <li><span className="seedico" aria-hidden="true">🌱</span><span>1 seed planted by {PARENT.name}</span></li>
          <li><span className="seedico" aria-hidden="true">🐦</span><span>Bird bath in your garden since Money basics</span></li>
        </ul>
      </section>

      <section className="card tip">
        <div className="lbl">Money tip of the week</div>
        <p>{TIPS[tipN]}</p>
      </section>

      <Sheet open={wx} onClose={() => setWx(false)} title={`${cap(WXN[WEATHER.weather])} so far in December`}>
        <p className="muted">Weather shows how the markets moved this calendar month so far (1–12 Dec). It changes once a month. Your plants keep growing either way — the garden never shrinks.</p>
        <ul className="rows">
          {WEATHER.categories.map((c) => (
            <li key={c.category} className="row-static">
              <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: `<svg width="26" height="26" viewBox="0 0 32 32">${wxIconSVG(c.weather as Weather)}</svg>` }} />
              <span className="grow"><b>{c.title}</b><span className="muted one">{c.note}</span></span>
              <span className={(c.pct ?? 0) >= 0 ? 'up' : 'down'}>{pctTxt(c.pct ?? 0)}</span>
            </li>
          ))}
        </ul>
        <p className="hint">Fund pages show a rolling “1 month” change, so their numbers can differ from this calendar-month weather.</p>
      </Sheet>
    </>
  )
}
const cap = (t: string) => t[0].toUpperCase() + t.slice(1)

/* ------------------------------------------------------------------ Tasks */

export function TeenTasks() {
  const { s } = useStore()
  const [seg, setSeg] = useState<'todo' | 'wait' | 'done'>('todo')
  const [mark, setMark] = useState<string | null>(null)
  const [sheet, setSheet] = useState<'idea' | 'shout' | null>(null)
  const todo = s.tasks.filter((t) => t.status === 'open')
  const waiting = s.subs.filter((x) => x.status === 'pending')
  const done = s.subs.filter((x) => x.status === 'approved')
  const [doneList, more] = useMore(done)
  const lastNotYet = (id: string) => s.subs.find((x) => x.task_id === id && x.status === 'not_yet' && Date.parse(x.at) > nowMs() - 7 * 864e5)
  return (
    <TShell title="Tasks">
      <Segments label="Task lists" value={seg} onChange={setSeg} items={[{ v: 'todo', label: 'To do', badge: todo.length }, { v: 'wait', label: 'Waiting' }, { v: 'done', label: 'Done' }]} />
      <div role="tabpanel">
        {seg === 'todo' && (todo.length ? (
          <ul className="tcards">
            {todo.map((t) => { const ny = lastNotYet(t.id); return (
              <li key={t.id}><button type="button" className="tcard" onClick={() => setMark(t.id)}>
                <Coin n={t.credits} />
                <span className="grow"><b>{t.title}</b><span className="muted one">{t.repeats === 'weekly' ? 'Every week' : 'One-off'}{t.due_date ? ` · by ${longDate(t.due_date)}` : ''}</span>{ny && <span className="notyet">Not yet: {ny.reason}</span>}</span>
                <span className="b sm">Mark done</span>
              </button></li>
            ) })}
          </ul>
        ) : <p className="empty muted">Nothing to do right now. Suggest a task below!</p>)}
        {seg === 'wait' && (waiting.length ? (
          <ul className="tcards">{waiting.map((x) => <li key={x.id} className="tcard static"><Coin n={x.credits} /><span className="grow"><b>{x.title}</b><span className="muted one">Sent {ago(x.at)} · waiting for {PARENT.name}</span></span></li>)}</ul>
        ) : <p className="empty muted">Nothing waiting.</p>)}
        {seg === 'done' && <><ul className="tcards">{doneList.map((x) => <li key={x.id} className="tcard static done"><Coin n={x.credits} /><span className="grow"><b>{x.title}</b><span className="muted one">Approved · {longDate(x.at)}</span></span><Icon n="check" size={18} /></li>)}</ul>{more}</>}
      </div>
      <div className="two" style={{ marginTop: 16 }}>
        <button type="button" className="b" onClick={() => setSheet('idea')}>Suggest a task</button>
        <button type="button" className="b" onClick={() => setSheet('shout')}>Shout-out</button>
      </div>
      <MarkDone id={mark} onClose={() => setMark(null)} />
      <SuggestSheet open={sheet === 'idea'} onClose={() => setSheet(null)} />
      <ShoutSheet open={sheet === 'shout'} onClose={() => setSheet(null)} />
    </TShell>
  )
}

function MarkDone({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { s, a } = useStore()
  const t = s.tasks.find((x) => x.id === id)
  const [note, setNote] = useState('')
  useEffect(() => setNote(''), [id])
  return (
    <Sheet open={!!t} onClose={onClose} title={t ? `Done: ${t.title}?` : ''}>
      {t && <>
        <div className="row"><span className="muted">You'll get</span><Coin n={t.credits} /></div>
        {t.proof_type === 'note' && <label className="fld"><span>A short note for {PARENT.name}</span><textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What did you do?" /></label>}
        {t.proof_type === 'check-in' && <p className="muted">{PARENT.name} will check this one in person.</p>}
        <button type="button" className="b pri wide" disabled={t.proof_type === 'note' && !note.trim()} onClick={() => { a.markDone(t.id, note); onClose() }}>Send to {PARENT.name}</button>
      </>}
    </Sheet>
  )
}
function SuggestSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { a } = useStore()
  const [t, setT] = useState(''), [c, setC] = useState(5)
  return (
    <Sheet open={open} onClose={onClose} title="Suggest a task">
      <label className="fld"><span>What could you do?</span><input value={t} onChange={(e) => setT(e.target.value)} placeholder="e.g. Plan and cook Sunday lunch" /></label>
      <div className="lbl">Credits to ask for</div>
      <div className="picks">{[5, 10, 15].map((v) => <button key={v} type="button" aria-pressed={c === v} onClick={() => setC(v)}>{v}</button>)}</div>
      <button type="button" className="b pri wide" disabled={!t.trim()} onClick={() => { a.suggest(t.trim(), c); setT(''); onClose() }}>Send idea</button>
    </Sheet>
  )
}
function ShoutSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { a } = useStore()
  const [t, setT] = useState('')
  return (
    <Sheet open={open} onClose={onClose} title="Shout-out">
      <label className="fld"><span>Did something good on your own? Tell {PARENT.name}.</span><input value={t} onChange={(e) => setT(e.target.value)} placeholder="I helped…" maxLength={280} /></label>
      <p className="hint">2 a month. {PARENT.name} decides if it earns credits.</p>
      <button type="button" className="b pri wide" disabled={!t.trim()} onClick={() => { a.sendShout(t.trim()); setT(''); onClose() }}>Send shout-out</button>
    </Sheet>
  )
}

/* ------------------------------------------------------------------ Learn: path, topic, key points, quiz, result */

export function LearnPath() {
  const { s } = useStore()
  const [locked, setLocked] = useState<number | null>(null)
  const topics = [...TOPICS].sort((x, y) => x.sort_order - y.sort_order)
  const state = (tid: number) => {
    const t = TOPICS.find((x) => x.id === tid)!
    const mods = MODULES.filter((m) => m.topic_id === tid)
    const passed = mods.filter((m) => s.passed.includes(m.id)).length
    return { passed, total: mods.length, open: t.unlock_level <= s.level, done: passed === mods.length }
  }
  const current = topics.find((t) => state(t.id).open && !state(t.id).done)
  const W = 340, step = 150, top = 44
  const xs = [0.5, 0.74, 0.5, 0.26, 0.5, 0.74].map((f) => f * W)
  const path = topics.map((_, i) => (i ? `C${xs[i - 1]} ${top + i * step - step / 2} ${xs[i]} ${top + (i - 1) * step + step / 2} ${xs[i]} ${top + i * step}` : `M${xs[0]} ${top}`)).join(' ')
  const lt = locked != null ? TOPICS.find((t) => t.id === locked) : null
  return (
    <TShell title="Learn" sub={`${s.passed.length} of ${MODULES.length} lessons passed`}>
      <div className="path" style={{ height: topics.length * step }}>
        <svg className="pathline" viewBox={`0 0 ${W} ${topics.length * step}`} preserveAspectRatio="none" aria-hidden="true"><path d={path} fill="none" stroke="#e7dcb8" strokeWidth="10" strokeLinecap="round" strokeDasharray="2 16" /></svg>
        <ol>
          {topics.map((t, i) => {
            const st = state(t.id), cur = current?.id === t.id
            const cls = st.done ? 'done' : cur ? 'cur' : st.open ? 'open' : 'lock'
            return (
              <li key={t.id} style={{ left: `${(xs[i] / W) * 100}%`, top: top + i * step - 34 }}>
                <button type="button" className={`node ${cls}`} onClick={() => (st.open ? go(`/t/topic/${t.id}`) : setLocked(t.id))}
                  aria-label={`${t.title}: ${st.done ? 'done' : st.open ? `${st.passed} of ${st.total} lessons passed` : `locked until Level ${t.unlock_level}`}`}>
                  <span className="disc">{st.done ? <Icon n="check" size={28} /> : st.open ? <span className="tnum">{i + 1}</span> : <Icon n="lock" size={24} />}</span>
                  <span className="nlabel"><b>{t.title}</b><span className="muted">{st.done ? 'Done' : st.open ? `${st.passed}/${st.total} lessons` : `Unlocks at Level ${t.unlock_level}`}</span></span>
                </button>
              </li>
            )
          })}
        </ol>
      </div>
      <Sheet open={!!lt} onClose={() => setLocked(null)} title={lt?.title ?? ''}>
        {lt && <><p>Unlocks at <b>Level {lt.unlock_level}</b>.</p><p className="muted">You have {Math.min(s.credits, 100)} of 100 credits toward Level {s.level + 1}. Tasks and lessons get you there.</p></>}
      </Sheet>
    </TShell>
  )
}

export function TopicScreen({ id }: { id: number }) {
  const { s } = useStore()
  const t = TOPICS.find((x) => x.id === id)!
  const mods = MODULES.filter((m) => m.topic_id === id).sort((x, y) => x.sort_order - y.sort_order)
  return (
    <Flow side="teen" title={t.title} onBack={() => go('/t/learn')}>
      <ul className="tcards">
        {mods.map((m) => {
          const p = s.passed.includes(m.id)
          return <li key={m.id}><a className="tcard" href={`#/t/module/${m.id}`}><span className={`mstat ${p ? 'ok' : ''}`} aria-hidden="true">{p ? <Icon n="check" size={18} /> : m.sort_order}</span><span className="grow"><b>{m.title}</b><span className="muted one">{m.minutes} min · {p ? 'Passed' : `+${m.credits} credits`}</span></span><Icon n="chev" size={18} /></a></li>
        })}
      </ul>
      <p className="hint">Finish every lesson in this topic to add {['a bird bath', 'a garden bench', 'bees', 'a pond', 'a birdhouse', 'a flower bed'][t.sort_order - 1]} to your garden.</p>
    </Flow>
  )
}

export function ModuleCards({ id }: { id: string }) {
  const m = MODULES.find((x) => x.id === id)!
  const [i, setI] = useState(0)
  const ref = useRef<HTMLDivElement>(null)
  const n = m.key_points.length
  const onScroll = () => { const el = ref.current; if (el) setI(Math.round(el.scrollLeft / el.clientWidth)) }
  const to = (k: number) => { const el = ref.current; if (el) el.scrollTo({ left: k * el.clientWidth, behavior: document.documentElement.classList.contains('rm') ? 'auto' : 'smooth' }) }
  return (
    <Flow side="teen" title={m.title} onBack={() => go(`/t/topic/${m.topic_id}`)}
      footer={i >= n - 1 ? <a className="b pri wide" href={`#/t/quiz/${id}`}>Start quiz</a> : <button type="button" className="b pri wide" onClick={() => to(i + 1)}>Next card</button>}>
      <div className="muted">Key points · {i + 1} of {n} · swipe</div>
      <div className="kp" ref={ref} onScroll={onScroll} tabIndex={0} aria-label="Key points, swipe or use arrow keys" onKeyDown={(e) => { if (e.key === 'ArrowRight') to(Math.min(n - 1, i + 1)); if (e.key === 'ArrowLeft') to(Math.max(0, i - 1)) }}>
        {m.key_points.map((k, j) => <div key={j} className="kpcard" aria-hidden={j !== i}><span className="kpn">{j + 1}</span><p>{k}</p></div>)}
      </div>
      <div className="dots" aria-hidden="true">{m.key_points.map((_, j) => <i key={j} className={j === i ? 'on' : ''} />)}</div>
      <p className="hint">10 questions · pass with 8 · +{m.credits} credits the first time</p>
    </Flow>
  )
}

const shuffle = <T,>(arr: T[], seed: number) => { const a = [...arr]; let x = seed || 1; for (let i = a.length - 1; i > 0; i--) { x = (x * 16807) % 2147483647; const j = x % (i + 1); [a[i], a[j]] = [a[j], a[i]] } return a }

export function Quiz({ id }: { id: string }) {
  const { a } = useStore()
  const seed = useMemo(() => Math.floor(Math.random() * 1e6) + 1, [id])
  const qs = useMemo(() => shuffle(QUESTIONS.filter((q) => q.module_id === id), seed).map((q, k) => {
    const order = shuffle(q.options.map((_, j) => j), seed + k)
    return { ...q, opts: order.map((j) => q.options[j]), right: order.indexOf(q.answer) }
  }), [id, seed])
  const [i, setI] = useState(0)
  const [pick, setPick] = useState<number | null>(null)
  const [score, setScore] = useState(0)
  const q = qs[i]
  const finish = () => { const r = a.passModule(id, score); if (score >= 8) go(`/t/result/${id}?s=${score}&f=${r.first ? 1 : 0}&b=${r.before}&a=${r.after}`); else go(`/t/result/${id}?s=${score}`) }
  if (!q) return null
  return (
    <Flow side="teen" title={q.prompt} step={i + 1} of={qs.length} unit="Question" onBack={() => go(`/t/module/${id}`)} onClose={() => go(`/t/module/${id}`)}
      footer={pick == null ? <p className="muted center">Pick an answer</p> : <button type="button" className="b pri wide" onClick={() => { if (i + 1 < qs.length) { setI(i + 1); setPick(null) } else finish() }}>{i + 1 < qs.length ? 'Next question' : 'See result'}</button>}>
      <div className="quiz">
        {q.opts.map((o, j) => {
          const state = pick == null ? '' : j === q.right ? 'right' : j === pick ? 'wrong' : 'dim'
          return <button key={j} type="button" className={`qopt ${state}`} disabled={pick != null} aria-pressed={pick === j} onClick={() => { setPick(j); if (j === q.right) setScore(score + 1) }}><span className="ql" aria-hidden="true">{'ABCD'[j]}</span><span className="grow">{o}</span>{state === 'right' && <Icon n="check" size={20} />}</button>
        })}
      </div>
      {pick != null && (
        <div className={`feedback ${pick === q.right ? 'ok' : 'no'}`} role="status">
          <b>{pick === q.right ? 'Right!' : `Not quite — the answer is “${q.opts[q.right]}”.`}</b>
          <p>{q.why}</p>
        </div>
      )}
    </Flow>
  )
}

export function QuizResult({ id }: { id: string }) {
  const { q } = useRoute()
  const m = MODULES.find((x) => x.id === id)!
  const score = Number(q.get('s') ?? 0), pass = score >= 8, first = q.get('f') === '1'
  const before = Number(q.get('b') ?? 0), after = Number(q.get('a') ?? 0)
  const [ring, setRing] = useState(before)
  const { speak, s } = useStore()
  useEffect(() => {
    if (!pass) return
    const t = window.setTimeout(() => setRing(after), 500)
    speak(first ? `You passed with ${score} out of 10. Plus ${m.credits} credits.` : `You passed with ${score} out of 10.`)
    return () => clearTimeout(t)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Flow side="teen" title={pass ? 'You passed!' : 'Not yet'} onBack={() => go(`/t/topic/${m.topic_id}`)}
      footer={pass ? <a className="b pri wide" href="#/t/learn">Back to Learn</a> : <a className="b pri wide" href={`#/t/quiz/${id}`}>Try again</a>}>
      <div className={`done-hero ${pass ? 'celebrate' : ''}`}>
        {pass && <Confetti />}
        <div className="score"><b>{score}</b><span>/ 10</span></div>
        {pass ? (
          <>
            {first ? <p className="lead-big">+{m.credits} credits</p> : <p className="muted">Credits come with the first pass only — nice practice!</p>}
            <Ring value={Math.min(first ? ring : s.credits, 100)} max={100} size={110} stroke={10} label={`${first ? after : s.credits} of 100 credits to Level ${s.level + 1}`}><b className="ringnum">{Math.min(first ? ring : s.credits, 100)}</b><span className="ringof">/ 100</span></Ring>
          </>
        ) : <p className="muted">You need 8 to pass. Nothing is lost — the questions and answers shuffle each time.</p>}
      </div>
    </Flow>
  )
}

/* ------------------------------------------------------------------ Money */

export function TeenMoney() {
  const { s } = useStore()
  const [range, setRange] = useState('3M')
  const value = holdingsValue(s.holdings), put = putIn(s.holdings), g = r2(value - put)
  const funds = [...s.holdings].sort((x, y) => y.units * price(y.code) - x.units * price(x.code))
  const parts = Object.values(s.holdings.reduce<Record<string, { cat: string; value: number }>>((m, h) => { const c = etf(h.code).category; m[c] = { cat: c, value: (m[c]?.value ?? 0) + h.units * price(h.code) }; return m }, {}))
  return (
    <TShell title="Money">
      <section className="card">
        <div className="lbl">Your investments</div>
        <div className="big">{money(value)}</div>
        <div className="muted">Put in {money(put)} · Growth <span className={g >= 0 ? 'up' : 'down'}>{signed(g)}</span></div>
        <TimeChart data={sliceRange(HISTORY, range)} series={[{ key: 'value', colour: '#237a3c', fill: '#2f9a4f18' }, { key: 'put_in', colour: '#9aa79f', dash: true }]} summary={`Worth ${money(value)}; put in ${money(put)}.`} />
        <div className="row"><span className="legend"><i className="l1 t" />Worth <i className="l2" />Put in</span><RangeChips value={range} onChange={setRange} items={['1M', '3M', 'All']} /></div>
        <MixBar parts={parts} />
      </section>

      <h2 className="sec">Your funds</h2>
      <div className="plantcards">
        {funds.map((h) => {
          const e = etf(h.code), v = h.units * price(h.code), pl = GARDEN.plants.find((p) => p.category === e.category)
          return (
            <a key={h.code} className="plantcard" href={`#/t/fund/${h.code}`}>
              <PlantArt c={e.category} st={pl?.stage ?? 2} size={64} />
              <b>{e.short_name}</b>
              <span className="muted small">{FLORA[e.category].plant}</span>
              <span className="pv">{money(v)}</span>
              <span className={`small ${v >= h.invested ? 'up' : 'down'}`}>{signed(v - h.invested)}</span>
            </a>
          )
        })}
      </div>

      <div className="split2">
        <div className="card mini"><div className="lbl">Wallet</div><b>{money(s.free)}</b><span className="muted small">ready for {PARENT.name} to invest</span></div>
        <div className="card mini"><div className="lbl">Steady plan</div><b>{money(s.steady.amount)}</b><span className="muted small">fortnightly · next {longDate(s.steady.next)}</span></div>
      </div>

      <a className="row-link card" href="#/t/activity"><span className="grow"><b>Activity</b><span className="muted one">Every order, deposit and milestone</span></span><span className="muted">See all</span><Icon n="chev" size={18} /></a>
      <Disclaimer />
    </TShell>
  )
}

export function TeenFund({ code }: { code: string }) {
  const { s } = useStore()
  const e = etf(code), k = cat(e.category), h = s.holdings.find((x) => x.code === code)
  const f = (raw_ti as { code: string; first_bought: string; sources: { kind: string; level: number | null; amount: number }[] }[]).find((x) => x.code === code)
  const v = h ? h.units * price(code) : 0
  return (
    <Flow side="teen" title={e.short_name} onBack={() => go('/t/money')}>
      <div className="fundhero"><PlantArt c={e.category} st={GARDEN.plants.find((p) => p.category === e.category)?.stage ?? 2} size={110} /><div><div className="big">{money(v)}</div>{h && <div className={v >= h.invested ? 'up' : 'down'}>{signed(v - h.invested)} on {money(h.invested)} put in</div>}<div className="muted">Your {FLORA[e.category].plant.toLowerCase()}</div></div></div>
      <div className="facts card">
        <div className="wide"><span>What it is</span><b className="norm">{e.description}</b></div>
        <div><span>Type</span><b>{k.title}</b></div>
        <div><span>Ups and downs</span><b className="row gap">{e.risk}<Info title={`How ${k.title.toLowerCase()} move`}><p>{k.purpose}</p><p>{k.moves}</p></Info></b></div>
        {f && <div><span>Held for</span><b>{heldFor(f.first_bought)}</b></div>}
        {f && <div className="wide"><span>Where it came from</span><b className="norm">{f.sources.map((x) => `${money(x.amount)} ${x.kind === 'milestone' ? `from Level ${x.level}` : x.kind === 'steady' ? 'steady plan' : `invested by ${PARENT.name}`}`).join(' · ')}</b></div>}
      </div>
      <a className="row-link card" href="#/t/module/m6"><span className="tile-ic sm"><Icon n="learn" size={20} /></span><span className="grow"><b>Lesson: Shares and ETFs</b><span className="muted one">Learn how funds like this work</span></span><Icon n="chev" size={18} /></a>
      <Disclaimer />
    </Flow>
  )
}
const raw_ti = (rawAll as unknown as { teen_investments: { funds: unknown[] } }).teen_investments.funds

export function TeenActivity() {
  const rows = ACTIVITY.filter((r) => r.kind === 'money' || r.kind === 'learning' || r.kind === 'tasks')
  const [list, more] = useMore(rows, 20)
  return (
    <Flow side="teen" title="Activity" onBack={() => go('/t/money')}>
      <ul className="rows card act">{list.map((r) => <li key={r.id} className="row-static"><span className="grow"><b className="one">{r.title}</b><span className="muted one">{when(r.at)}</span></span>{r.amount && <span className="amt">{r.amount}</span>}</li>)}</ul>
      {more}
    </Flow>
  )
}

/* ------------------------------------------------------------------ Me */

const BADGES: [string, string, string, string][] = [
  ['task', 'First task', '✅', 'Get a task approved'],
  ['mod', 'First lesson passed', '📘', 'Pass any lesson'],
  ['mile', 'First milestone', '⭐', 'Reach Level 1'],
  ['dip', 'Held through a dip', '🌦️', 'Stay invested through a cloudy month'],
  ['cert', 'First topic done', '🎓', 'Finish every lesson in a topic'],
  ['six', 'Six months planted', '🌳', 'Six months since your first plant'],
]
export function Me() {
  const { s } = useStore()
  const [badge, setBadge] = useState<string | null>(null)
  const b = BADGES.find((x) => x[0] === badge)
  const lifetime = CREDIT_HISTORY.map((c) => ({ date: c.date, added: c.added }))
  return (
    <TShell title="Me">
      <div className="me-head"><Avatar size={64} /><div><b className="name">{TEEN.name}</b><span className="muted one">Level {s.level} · {s.credits} credits · @{TEEN.username}</span></div></div>

      <section className="card"><h2 className="h3">Levels</h2>
        <ol className="timeline">
          <li className="done"><span className="tl-dot" aria-hidden="true"><Icon n="check" size={14} /></span><span><b>Level 1</b><span className="muted one">Reached 22 Sep · Movie night</span></span></li>
          {s.level >= 2 && <li className="done"><span className="tl-dot" aria-hidden="true"><Icon n="check" size={14} /></span><span><b>Level 2</b><span className="muted one">Reached today · {s.perk}</span></span></li>}
          <li className="cur"><span className="tl-dot" aria-hidden="true" /><span><b>Level {s.level + 1}</b><span className="muted one">{Math.min(s.credits, 100)} of 100 credits · {s.nextPerk}</span></span></li>
          <li className="lock"><span className="tl-dot" aria-hidden="true" /><span><b>Level {s.level + 2}</b><span className="muted one">After that</span></span></li>
        </ol>
      </section>

      <section className="card"><h2 className="h3">Badges</h2>
        <div className="badges">
          {BADGES.map(([k, name, emo, how]) => { const on = !!s.badges[k]; return (
            <button key={k} type="button" className={`bd ${on ? 'on' : ''}`} onClick={() => setBadge(k)} aria-label={`${name}: ${on ? `earned ${longDate(s.badges[k])}` : `not earned yet. ${how}`}`}>
              <span className="bdi" aria-hidden="true">{emo}</span><span className="bdn">{name}</span>{!on && <span className="bdh" aria-hidden="true">{how}</span>}
            </button>
          ) })}
        </div>
      </section>

      <section className="card"><h2 className="h3">Credits earned, all time</h2>
        <div className="big">{lifetime[lifetime.length - 1].added}</div>
        <TimeChart data={lifetime} series={[{ key: 'added', colour: '#c99400', fill: '#ffc83d33', step: true }]} unit="" summary={`Credits earned over time, ${lifetime[lifetime.length - 1].added} in total.`} />
      </section>

      <section className="card perk"><span aria-hidden="true">🎬</span><div><div className="lbl">Your perk</div><b>{s.perk}</b></div></section>

      <ul className="rows card">
        <li><a className="row-link" href="#/t/me"><span className="grow">Change avatar</span><Icon n="chev" size={18} /></a></li>
        <li><a className="row-link" href="#/t/me"><span className="grow">Privacy</span><Icon n="chev" size={18} /></a></li>
        <li><a className="row-link" href="#/onboard/teen"><span className="grow">See the intro again</span><Icon n="chev" size={18} /></a></li>
      </ul>
      <a className="b wide" href="#/start">Log out</a>
      <Sheet open={!!b} onClose={() => setBadge(null)} title={b?.[1] ?? ''}>
        {b && <div className="center"><span className="badge-big" aria-hidden="true">{b[2]}</span><p>{s.badges[b[0]] ? `Earned ${longDate(s.badges[b[0]])}` : `How to earn it: ${b[3]}.`}</p></div>}
      </Sheet>
    </TShell>
  )
}
