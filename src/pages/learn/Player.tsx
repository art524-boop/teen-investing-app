// Stage 16: the lesson player, for teens and for parents. One step at a time: a question, a guess, a
// working model, the idea, a case, study notes, then a check that the server draws and marks.
// The top half is the thing to look at; the bottom half is what to do. On a wide screen they sit side by side.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import './learn.css'
import { Navigate, useNavigate, useParams } from '../../lib/router'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { useFamily } from '../../lib/familyData'
import { FEATURE_NAME } from '../../lib/garden'
import { plural } from '../../lib/stats'
import { Banner, Confetti, Sheet, Toasts, useTitle, useUi } from '../../components/rd'
import { markCelebrated } from '../../components/Celebrations'
import { Spinner } from '../../components/ui'
import { money, setRoot, svg, tbl } from '../../courses/kit.js'
import { TALK } from '../../courses/talk'
import { COURSES, stepById, KIND_WORD, learning, nextIn, type Step } from '../../courses/index'
import { loadLesson, type Choice, type Ctx, type LessonDef, type LessonStep, type Notes, type Scene, type Story, type Tap } from '../../courses/load'
import { useLearner, type Learner } from './common'
import { ExplainBack } from './Talk'
import { LookAtYours, LOOK } from './Look'

const PASS = 8
const still = () => document.documentElement.classList.contains('rm')
/** Lesson text is ours, written with a little HTML; links to outside sources open in a new tab. */
const html = (t: string) => ({ __html: t.replaceAll('<a href="http', '<a target="_blank" rel="noopener" href="http') })
const H = ({ t, as: As = 'span', className }: { t: string; as?: 'span' | 'p' | 'div' | 'dd'; className?: string }) => <As className={className} dangerouslySetInnerHTML={html(t)} />
/** The reply to an answer is never left under the button. */
const show = (el: Element | null | undefined) => el?.scrollIntoView({ block: 'nearest', behavior: still() ? 'auto' : 'smooth' })

const Line = ({ d, w = 2.2, s = 22 }: { d: string; w?: number; s?: number }) => <svg width={s} height={s} viewBox="0 0 24 24" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" /></svg>
const Tick = () => <Line d="M5 12.500l4.500 4.500L19 7.500" w={2.8} s={18} />

/* ------------------------------------------------------------------ the frame around every step */

interface Nav { onBack: () => void; onClose: () => void }
function Frame({ kick, h, small, stage, children, next, of, at, unit = 'Part', nav, cls = '', rootRef }: {
  kick: ReactNode; h: string; small?: boolean; stage?: ReactNode; children?: ReactNode; next?: { label: string; onClick: () => void; off?: boolean; id?: string }
  at: number; of: number; unit?: string; nav: Nav; cls?: string; rootRef?: React.Ref<HTMLDivElement>
}) {
  const head = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => { window.scrollTo(0, 0); head.current?.focus({ preventScroll: true }) }, [h])
  return (
    <div className={`lsn ${cls}`} ref={rootRef}>
      <header className="stage">
        <div className="lbar">
          <button type="button" onClick={nav.onBack} aria-label="Back" id="lsn-back"><Line d="M15 5l-7 7 7 7" /></button>
          <div className="segs" role="progressbar" aria-valuemin={1} aria-valuemax={of} aria-valuenow={at + 1} aria-label={`${unit} ${at + 1} of ${of}`}>{Array.from({ length: of }, (_, i) => <i key={i} className={i <= at ? 'on' : ''} />)}</div>
          <button type="button" onClick={nav.onClose} aria-label="Close lesson" id="lsn-close"><Line d="M6 6l12 12M18 6L6 18" /></button>
        </div>
        <div className="in"><p className="kick">{kick}</p><h1 ref={head} tabIndex={-1} className={small ? 'q' : ''}>{h}</h1>{stage}</div>
      </header>
      <main className="body" id="main"><div className="in">{children}</div></main>
      {next && <div className="nav"><div className="in"><button type="button" className="pri" id={next.id ?? 'lsn-next'} disabled={next.off} onClick={next.onClick}>{next.label}</button></div></div>}
    </div>
  )
}

/* ------------------------------------------------------------------ answering */

export interface Mark { yours: string; right: boolean; answer: string; why: string }
/** Four choices. `mark`: the answer given, once there is one. */
function Options({ options, mark, busy, onPick }: { options: string[]; mark?: Mark; busy?: string | null; onPick: (o: string) => void }) {
  return (
    <div className="opts" role="group" aria-label="Answers">
      {options.map((o) => {
        const right = !!mark && o === mark.answer, mine = !!mark && o === mark.yours
        return (
          <button key={o} type="button" className={`opt ${mark ? (right ? 'right' : mine ? 'wrong' : 'dim') : busy === o ? 'pick' : ''}`} disabled={!!mark || busy != null} onClick={() => onPick(o)}>
            <H t={o} />{mark && (right || mine) && <em>{right ? '✓' : '✕'}<span className="sr-only"> {right ? 'right answer' : 'your answer'}</span></em>}
          </button>
        )
      })}
    </div>
  )
}
function Reply({ ok, lead, children }: { ok: boolean; lead?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { show(ref.current) }, [])
  return <div className={`why ${ok ? '' : 'no'}`} ref={ref}><b>{lead ?? (ok ? 'Right.' : 'Not quite.')}</b> {children}</div>
}
/** Numbers stay in order; everything else is mixed. */
const mixed = <T,>(list: T[], first: string): T[] => (/^(\d|About|\$)/.test(first) ? list : [...list].map((v) => [Math.random(), v] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]))

function ChoiceBox({ c, onDone }: { c: Choice; onDone: () => void }) {
  const list = useMemo(() => mixed(c.o.map((t, i) => ({ t, i })), c.o[0]), [c])
  const [pick, setPick] = useState<number | null>(null)
  const mark = pick == null ? undefined : { yours: c.o[pick], right: pick === c.a, answer: c.o[c.a], why: Array.isArray(c.why) ? c.why[pick] : c.why }
  return (
    <>
      <Options options={list.map((x) => x.t)} mark={mark} onPick={(o) => { setPick(c.o.indexOf(o)); onDone() }} />
      <div aria-live="polite">{mark && <Reply ok={mark.right}><H t={mark.why} /></Reply>}</div>
      {c.src && <H as="p" className="src" t={c.src} />}
    </>
  )
}

/** Tap steps: spot the problems, sort into groups, or put in order. */
function TapBox({ t, onDone }: { t: Tap; onDone: () => void }) {
  const [hit, setHit] = useState<number[]>([])
  const [said, setSaid] = useState<{ ok: boolean; lead: string; why: string; n: number } | null>(null)
  const [at, setAt] = useState(0)
  const [bin, setBin] = useState<number | null>(null)
  const order = useMemo(() => { const o = (t.order ?? []).map((_, i) => i); if (o.length > 1) do o.sort(() => Math.random() - 0.5); while (o.every((v, i) => v === i)); return o }, [t])
  const say = (ok: boolean, lead: string, why: string) => setSaid((s) => ({ ok, lead, why, n: (s?.n ?? 0) + 1 }))
  const total = t.spot ? t.spot.filter((x) => x[1]).length : t.sort ? t.sort.length : order.length
  const found = t.spot ? hit.filter((i) => t.spot![i][1]).length : t.sort ? at + (bin == null ? 0 : 1) : hit.length
  const over = found === total
  useEffect(() => { if (over) onDone() }, [over]) // eslint-disable-line react-hooks/exhaustive-deps
  const Mk = ({ ok }: { ok: boolean }) => <em>{ok ? '✓' : '✕'}<span className="sr-only">{ok ? ' right' : ' not this one'}</span></em>
  return (
    <>
      {t.spot && <>
        <p className="count" role="status">Found {found} of {total}</p>
        <div className="opts">{t.spot.map(([a, bad, why], i) => <button key={a} type="button" className={`opt ${hit.includes(i) ? (bad ? 'right' : 'wrong') : ''}`} disabled={over || hit.includes(i)} onClick={() => { setHit([...hit, i]); say(!!bad, bad ? 'Yes.' : 'This one’s fine.', why) }}><H t={a} />{hit.includes(i) && <Mk ok={!!bad} />}</button>)}</div>
      </>}
      {t.sort && <>
        <p className="count">{at + 1} of {total}</p>
        <H as="p" className="one" t={t.sort[at][0]} />
        <div className="binrow">{t.bins!.map((b, j) => { const good = bin != null && j === t.sort![at][1]; return <button key={b} type="button" className={`opt ${good ? 'right' : bin === j ? 'wrong' : ''}`} disabled={bin != null} onClick={() => { setBin(j); const ok = j === t.sort![at][1]; say(ok, ok ? 'Right.' : 'Not quite.', t.sort![at][2]) }}><H t={b} />{(good || bin === j) && <Mk ok={good} />}</button> })}</div>
      </>}
      {t.order && <>
        <p className="count" role="status">{!hit.length ? 'Tap what happens first' : over ? 'In order' : 'Now tap what comes next'}</p>
        <div className="opts">{order.map((i) => <button key={i} type="button" className={`opt ${hit.includes(i) ? 'right' : ''}`} disabled={hit.includes(i)} onClick={() => { if (i === hit.length) { setHit([...hit, i]); say(true, '', t.order![i][1]) } else say(false, 'Not yet.', 'Something has to happen before that.') }}>{hit.includes(i) && <span className="ord">{i + 1}</span>}<H t={t.order![i][0]} /></button>)}</div>
      </>}
      <div aria-live="polite">
        {said && <Reply key={said.n} ok={said.ok} lead={said.lead}><H t={said.why} /></Reply>}
        {t.sort && bin != null && !over && <button type="button" className="sec2" id="lsn-one-more" onClick={() => { setAt(at + 1); setBin(null); setSaid(null) }}>Next one</button>}
        {over && <Reply key="end" ok lead="That’s all of them."><H t={t.end} /></Reply>}
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ a lesson's own steps */

const bars = (b: [string, number][]) => { const m = Math.max(...b.map((x) => Math.abs(x[1]))); return `<div class="hb">${[...b].sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).map(([t, v]) => `<div><span>${t}</span><b>${v < 0 ? '−' : '+'}${Math.abs(v)}%</b><i style="width:${(Math.abs(v) / m) * 100}%"></i></div>`).join('')}</div>` }

/** One step. The model draws straight into this element, so it is made afresh for every step. */
function StepScreen({ s, at, of, pics, nav, onNext }: { s: LessonStep; at: number; of: number; pics: Record<string, string>; nav: Nav; onNext: () => void }) {
  const root = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(!(s.gate || s.choice || s.tap))
  const [label, setLabel] = useState(s.next ?? 'Next')
  const ctx = useRef<Ctx>({ open: () => setOpen(true), label: setLabel, onNext: () => false, redraw() {} })
  useLayoutEffect(() => {
    const c = ctx.current
    setRoot(root.current)
    s.run?.(c)
    let t = 0
    const size = () => { clearTimeout(t); t = window.setTimeout(() => c.redraw(), 80) }
    window.addEventListener('resize', size)
    return () => { clearTimeout(t); window.removeEventListener('resize', size); setRoot(null) }
  }, [s])
  const top = `${s.note ? `<p class="note">${s.note}</p>` : ''}${s.pic ? `<div class="plot">${pics[s.pic]}</div>` : ''}${s.figs ? '<div class="figs" id="f"></div>' : ''}${s.plot ? `<div class="plot ${s.cls ?? ''}">${svg(s.plot)}</div>` : ''}${s.table ? `<div class="tblw">${tbl(s.table)}</div>` : ''}${s.bars ? bars(s.bars) : ''}`
  return (
    <Frame rootRef={root} cls={`${s.figs ? 'live' : ''} ${s.figs && (s.body ?? '').split('type="range"').length > 4 ? 'four' : ''}`} kick={s.k} h={s.h ?? ''} at={at} of={of} nav={nav}
      stage={<H as="div" t={top} />} next={{ label, off: !open, onClick: () => { if (!ctx.current.onNext()) onNext() } }}>
      <H as="div" className="txt" t={s.body ?? ''} />
      {s.choice && <ChoiceBox c={s.choice} onDone={() => setOpen(true)} />}
      {s.tap && <TapBox t={s.tap} onDone={() => setOpen(true)} />}
    </Frame>
  )
}

function NotesBody({ n, src, all }: { n: Notes; src?: string; all?: boolean }) {
  const [shown, setShown] = useState(all ? 99 : 1)
  const work = n.worked.slice(1)
  return (
    <>
      <h2>What to remember</h2>
      <ul className="keys">{n.points.map((p) => <li key={p}><span className="tk"><Tick /></span><H t={p} /></li>)}</ul>
      <h2>Words to know</h2>
      <dl>{n.words.map(([a, b]) => <div key={a}><dt>{a}</dt><H as="dd" t={b} /></div>)}</dl>
      <h2>Worked example</h2>
      <div className="work"><b>{n.worked[0]}</b><ol aria-live="polite">{work.slice(0, shown).map((w) => <li key={w}><H t={w} /></li>)}</ol>{shown < work.length && <button type="button" className="sec2" onClick={() => setShown(shown + 1)}>Show the next step</button>}</div>
      <h2>Where people slip</h2>
      {n.traps.map(([a, b]) => <div className="trap" key={a}><s>{a}</s><br /><H t={b} /></div>)}
      {src && <H as="p" className="src" t={src} />}
    </>
  )
}

/* ------------------------------------------------------------------ the check */

interface Question { id: string; prompt: string; level: 1 | 2 | 3; label: string | null; unit: string | null; options: string[] | null }
interface Drawn { lesson: string; pass: number; questions: Question[]; checked: Record<string, Mark> }
export interface Result { score: number; out_of: number; passed: boolean; hard: number; first_pass: boolean; credit_status: 'none' | 'pending' | 'given' | 'not_yet'; credits: number; course_done: boolean }
const LEVEL = ['', 'Warm-up', 'Core', 'Stretch']

function Check({ step, notes, src, file, nav, onDone }: { step: Step; notes?: Notes; src?: string; file?: ReactNode; nav: Nav; onDone: (r: Result) => void }) {
  const [draw, setDraw] = useState<Drawn | null>(null)
  const [marks, setMarks] = useState<Record<string, Mark>>({})
  const [at, setAt] = useState(0)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [look, setLook] = useState(false)
  const [num, setNum] = useState('')
  const start = useCallback(async () => {
    setError(''); setBusy('')
    const { data, error: e } = await supabase.rpc('lesson_start', { p_lesson: step.id })
    setBusy(null)
    if (e) { setError(errorText(e)); return }
    const d = data as Drawn
    const next = d.questions.findIndex((q) => !d.checked[q.id])
    setMarks(d.checked); setAt(next < 0 ? d.questions.length - 1 : next); setDraw(d)
  }, [step.id])
  useEffect(() => { void start() }, [start])
  const isCase = step.kind === 'case'
  if (!draw) return (
    <Frame kick={isCase ? 'Case' : 'Check'} h={step.title} at={0} of={10} nav={nav}>
      {error ? <><p className="err" role="alert">{error}</p><button type="button" className="sec2" onClick={() => void start()}>Try again</button></> : <p role="status">Getting your questions…</p>}
    </Frame>
  )
  const n = draw.questions.length, q = draw.questions[at], mark = marks[q.id]
  const answer = async (v: string) => {
    if (mark || busy != null) return
    setError(''); setBusy(v)
    const { data, error: e } = await supabase.rpc('lesson_check', { p_lesson: step.id, p_question: q.id, p_answer: v })
    setBusy(null)
    if (e) { if (e.hint === 'quiz_over') { setDraw(null); void start() } else setError(errorText(e)); return }
    setMarks((m) => ({ ...m, [q.id]: data as Mark })); setNum('')
  }
  const finish = async () => {
    if (busy != null) return
    const gap = draw.questions.findIndex((x) => !marks[x.id])
    if (gap >= 0) { setAt(gap); return }
    setError(''); setBusy('')
    const { data, error: e } = await supabase.rpc('lesson_finish', { p_lesson: step.id, p_answers: Object.fromEntries(Object.entries(marks).map(([k, m]) => [k, m.yours])) })
    setBusy(null)
    if (e) { if (e.hint === 'quiz_over' || e.hint === 'unanswered') { setDraw(null); void start() } else setError(errorText(e)); return }
    onDone(data as Result)
  }
  const last = at === n - 1
  return (
    <Frame key={q.id} kick={<>{isCase ? 'Case' : 'Check'} · {at + 1} of {n}<span className="lv">{isCase ? q.label : LEVEL[q.level]}</span></>} h={q.prompt} small at={at} of={n} unit="Question"
      nav={{ ...nav, onBack: at ? () => setAt(at - 1) : nav.onBack }}
      next={{ label: !last ? (isCase ? 'Next' : 'Next question') : busy === '' ? 'Adding it up…' : isCase ? 'Close the case' : 'See how I went', off: !mark || busy != null, onClick: () => (last ? void finish() : setAt(at + 1)) }}>
      {q.unit == null ? <Options options={q.options ?? []} mark={mark} busy={busy} onPick={(o) => void answer(o)} /> : (
        <form className="ans" onSubmit={(e) => { e.preventDefault(); if (num.trim()) void answer(num); else setError('Type a number first.') }}>
          <label className="sr-only" htmlFor="num">Your answer in {q.unit === '$' ? 'dollars' : q.unit}</label>
          <input id="num" inputMode="decimal" autoComplete="off" placeholder={q.unit} value={mark ? mark.yours : num} disabled={!!mark || busy != null} onChange={(e) => setNum(e.currentTarget.value)} />
          <button className="pri" disabled={!!mark || busy != null}>Check</button>
        </form>
      )}
      <div aria-live="polite">
        {mark && <Reply ok={mark.right} lead={mark.right ? 'Right.' : q.unit != null ? `Not quite. It’s ${mark.answer}.` : 'Not quite.'}><H t={mark.why} /></Reply>}
        {mark && !mark.right && notes && <button type="button" className="sec2" onClick={() => setLook(true)}>Look at the study notes</button>}
      </div>
      {error && <p className="err" role="alert">{error}</p>}
      {file}
      {notes && <Sheet open={look} onClose={() => setLook(false)} title="Study notes"><div className="lsn-notes"><NotesBody n={notes} src={src} all /><button type="button" className="pri" onClick={() => setLook(false)}>Back to the check</button></div></Sheet>}
    </Frame>
  )
}

function Finish({ step, r, me, close, nav, onAgain, onNotes }: { step: Step; r: Result; me: Learner; close?: string; nav: Nav; onAgain: () => void; onNotes?: () => void }) {
  const go = useNavigate()
  const isCase = step.kind === 'case'
  const after = nextAfter(step, me)
  const course = COURSES[step.course - 1], opens = COURSES[step.course]
  const credits = me.side === 'teen' && r.first_pass
  return (
    <Frame kick={step.title} at={0} of={1} nav={nav}
      h={r.passed ? (isCase ? 'Case closed' : r.score === r.out_of ? 'Mastered' : 'You’ve got this one') : isCase ? 'Not yet. Read the file once more' : 'Not yet, and that costs nothing'}
      stage={<>
        {r.passed && <Confetti />}
        <p className="big" id="lsn-score" aria-label={`${r.score} of ${r.out_of}`}>{r.score}<small> of {r.out_of}</small></p>
        {credits && r.credit_status === 'given' && <p className="gain">+{plural(r.credits, 'credit')}</p>}
        <p className="note">{r.passed ? (credits && r.credit_status === 'pending' ? `Your credits are waiting for ${me.parentName} to approve.` : me.side === 'parent' ? `Your result is yours. ${me.name} sees that you passed, not your score.` : credits ? 'They’re in your jar.' : 'Credits come with the first pass. This one was for you.')
          : isCase ? 'You need 5 of 6. The next try starts fresh.' : r.score >= PASS ? 'You have the 8. A pass also needs at least one stretch question right.' : `You need ${PASS} of 10, with at least one stretch question right.`}</p>
      </>}
      next={r.passed ? { label: after ? `Next: ${after.title}` : 'Back to Learn', onClick: () => go(after ? `${me.base}/l/${after.id}` : me.base, { replace: true }) } : { label: isCase ? 'Open the case again' : 'Try the check again', onClick: onAgain }}>
      {r.course_done && <section className="card good" id="course-done"><b>Course {step.course} finished: {course.title}</b><p>You can now {course.can.charAt(0).toLowerCase() + course.can.slice(1)}.{opens ? ` Course ${opens.n}, ${opens.title}, is open.` : ' That was the last one.'}{FEATURE_NAME[step.course] ? ` There’s something new in your garden: ${FEATURE_NAME[step.course]}.` : ''}</p></section>}
      {close && <H as="p" t={close} />}
      {r.passed && me.side === 'teen' && !isCase && <ExplainBack step={step} parentName={me.parentName} teenId={me.id} />}
      {TALK[step.id] && <><h2>Take it to the kitchen table</h2><p>{TALK[step.id]}</p></>}
      {!r.passed && onNotes && <button type="button" className="sec2" onClick={onNotes}>Go back to the study notes</button>}
      {r.passed && <button type="button" className="sec2" onClick={() => go(`${me.base}/course/${step.course}`, { replace: true })}>See the whole course</button>}
    </Frame>
  )
}
/** What to open next, counting the step just finished. */
function nextAfter(step: Step, me: Learner): Step | undefined {
  const l = learning([...me.passed, step.id], me.level)
  const c = l.courses[step.course - 1]
  return nextIn(c, l.passed) ?? l.next
}

/* ------------------------------------------------------------------ scenarios: a story that keeps count */

function replay(d: LessonDef, trail: number[]) {
  const s: Story = { ...d.start }
  const sceneAt = (i: number): Scene => { const c = d.scenes![i]; return c.variant ? { ...c, ...c.variant(s) } : c }
  const log = trail.map((p, i) => { const c = sceneAt(i); if (c.pay) s.cash += c.pay; c.o[p].f(s); if (c.after) s.saved += s.rate * c.after; return { when: c.when, t: c.o[p].t } })
  return { s, log, sceneAt }
}
function ScenarioScreen({ d, step, nav, me, onDone }: { d: LessonDef; step: Step; nav: Nav; me: Learner; onDone: () => void }) {
  const [trail, setTrail] = useState<number[]>([])
  const [pick, setPick] = useState<number | null>(null)
  const go = useNavigate()
  const n = d.scenes!.length, at = trail.length, over = at === n
  const { s, log, sceneAt } = replay(d, trail)
  const move = (t: number[]) => { setTrail(t); setPick(null) }
  const back = { ...nav, onBack: at ? () => move(trail.slice(0, -1)) : nav.onBack }
  const told = useRef(false)
  useEffect(() => { if (over && !told.current) { told.current = true; onDone() } }, [over]) // eslint-disable-line react-hooks/exhaustive-deps
  const meters = () => <><div className="mets">{d.meters!(s).map(([a, b]) => <div key={a}><b>{b}</b><span>{a}</span></div>)}</div>{d.bar && (([a, b, c]) => <div className="goal" role="img" aria-label={`${money(a)} of ${money(b)} ${c}`}><i style={{ width: `${Math.max(0, Math.min(100, (a / b) * 100))}%` }} /></div>)(d.bar(s))}</>
  if (over) {
    const e = d.end!(s), after = nextAfter(step, me)
    return (
      <Frame key="end" kick="How it ended" h={e.h} stage={<><H as="p" className="note" t={e.t} />{meters()}</>} at={n} of={n + 1} nav={back}
        next={{ label: after ? `Next: ${after.title}` : 'Back to Learn', onClick: () => go(after ? `${me.base}/l/${after.id}` : me.base, { replace: true }) }}>
        <H as="p" t={e.why} />
        <h2>Your choices</h2>
        <ol className="trail">{log.map((l, i) => <li key={i}><small>{l.when}</small><b><H t={l.t} /></b><button type="button" onClick={() => move(trail.slice(0, i))}>Change this choice</button></li>)}</ol>
      </Frame>
    )
  }
  const c = sceneAt(at)
  if (c.pay) s.cash += c.pay
  const msgs = c.msgs?.(s), text = msgs ? '' : c.t!(s), can = c.o.map((o) => !o.ok || o.ok(s))
  if (pick != null) c.o[pick].f(s)
  return (
    <Frame key={at} kick={`Scenario · ${c.when}`} h={(msgs ? c.from : c.h) ?? ''} at={at} of={n + 1} nav={back}
      stage={<>{msgs ? <div className="msgs">{msgs.map((m) => <H as="p" key={m} t={m} />)}</div> : <H as="p" className="note" t={text} />}{meters()}</>}
      next={{ label: at < n - 1 ? 'What happens next' : 'See how it ends', off: pick == null, onClick: () => move([...trail, pick!]) }}>
      {at === 0 && <H as="p" t={d.intro ?? ''} />}
      <p className="ask">What do you do?</p>
      <div className="opts">{c.o.map((o, i) => <button key={o.t} type="button" className={`opt ${pick == null ? '' : pick === i ? 'pick' : 'dim'}`} disabled={pick != null || !can[i]} onClick={() => setPick(i)}><H t={o.t} />{!can[i] && <em className="soft">Can’t afford it</em>}</button>)}</div>
      <div aria-live="polite">{pick != null && <Reply ok lead=""><H t={c.o[pick].say} /></Reply>}</div>
    </Frame>
  )
}

/* ------------------------------------------------------------------ putting one lesson together */

const placeKey = (user: string, id: string) => `lsn:${user}:${id}`
const readPlace = (k: string) => { try { return Number(localStorage.getItem(k)) || 0 } catch { return 0 } }
const writePlace = (k: string, n: number) => { try { if (n) localStorage.setItem(k, String(n)); else localStorage.removeItem(k) } catch { /* private mode */ } }

function Lesson({ step, d, pics, me }: { step: Step; d: LessonDef; pics: Record<string, string>; me: Learner }) {
  const { session } = useAuth()
  const fam = useFamily()
  const { speak, holdRewards } = useUi()
  const go = useNavigate()
  const user = session?.user.id ?? '', key = placeKey(user, step.id)
  const isCase = step.kind === 'case'
  // Steps before the check: the lesson's own, with "Now look at yours" before the study notes.
  const steps = useMemo(() => {
    const own = (d.steps ?? []).filter((s) => !s.end)
    const cut = own.findIndex((s) => s.notes)
    return LOOK[step.id] ? [...own.slice(0, cut), 'look' as const, ...own.slice(cut)] : own
  }, [d, step.id])
  const count = isCase ? 1 : steps.length
  const [at, setAt] = useState(() => Math.min(readPlace(key), count))
  const [result, setResult] = useState<Result | null>(null)
  // A badge or a task approved meanwhile never covers a lesson: it waits until the learner leaves.
  useEffect(() => { holdRewards(true); return () => holdRewards(false) }, [holdRewards])
  const move = (i: number) => { setAt(i); writePlace(key, i) }
  const close = () => go(`${me.base}/course/${step.course}`, { replace: true })
  const nav: Nav = { onClose: close, onBack: at && !result ? () => move(at - 1) : close }
  const notes = d.steps?.find((s) => s.notes)
  const done = (r: Result) => {
    writePlace(key, 0); setResult(r)
    if (r.passed && me.side === 'teen') markCelebrated(user, `mod:${me.id}:${step.id}`)
    speak(r.passed ? `Passed with ${r.score} out of ${r.out_of}.${r.first_pass && r.credit_status === 'given' ? ` Plus ${r.credits} credits.` : ''}` : `${r.score} out of ${r.out_of}. Not yet.`)
    void fam.reload()
  }
  if (step.kind === 'scenario') return <ScenarioScreen d={d} step={step} nav={nav} me={me} onDone={() => { void supabase.rpc('scenario_played', { p_lesson: step.id }).then(() => { if (me.side === 'teen') markCelebrated(user, `mod:${me.id}:${step.id}`); void fam.reload() }) }} />
  if (result) return <Finish step={step} r={result} me={me} close={isCase ? d.close : undefined} nav={nav} onAgain={() => { setResult(null); setAt(count) }} onNotes={notes ? () => { setResult(null); move(steps.findIndex((s) => s !== 'look' && !!s.notes)) } : undefined} />
  const file = (open: boolean) => <><h2>The file</h2>{d.file!.map((f) => <details className="doc" key={f.t} open={open}><summary>{f.t}</summary><H as="div" t={f.b} /></details>)}</>
  if (at >= count) return <Check step={step} notes={notes?.notes} src={notes?.src} file={isCase ? file(false) : undefined} nav={{ ...nav, onBack: () => move(count - 1) }} onDone={done} />
  if (isCase) return <Frame kick={`Case study · about ${step.minutes} min`} h={step.title} stage={<H as="p" className="note" t={d.brief ?? ''} />} at={0} of={2} nav={nav} next={{ label: 'Start the case', onClick: () => move(1) }}>{file(true)}</Frame>
  const s = steps[at], of = count + 1
  if (s === 'look') return <LookAtYours key="look" step={step} frame={(p) => <Frame {...p} at={at} of={of} nav={nav} next={{ label: 'Next', off: p.off, onClick: () => move(at + 1) }} />} />
  if (s.notes) return (
    <Frame key="notes" kick={`Study notes · about ${s.notes.mins} min`} h={step.title} stage={<p className="note">Everything the check will ask about. Take your time, nothing here is scored.</p>} at={at} of={of} nav={nav} next={{ label: 'I’m ready for the check', onClick: () => move(at + 1) }}>
      <NotesBody n={s.notes} src={s.src} />
    </Frame>
  )
  return <StepScreen key={at} s={s} at={at} of={of} pics={pics} nav={nav} onNext={() => move(at + 1)} />
}

/** /teen/learn/l/:id and /parent/learn/l/:id */
export default function Player() {
  const { id = '' } = useParams()
  const me = useLearner()
  const step = stepById(id)
  const [got, setGot] = useState<{ id: string; def: LessonDef; pics: Record<string, string> } | null>(null)
  const [failed, setFailed] = useState(false)
  const course = step ? me.learning.courses[step.course - 1] : undefined
  useTitle(step?.title ?? 'Lesson')
  const load = useCallback(() => {
    if (!step) return
    setFailed(false)
    loadLesson(step.course, step.key).then((r) => setGot({ id: step.id, ...r }), () => setFailed(true))
  }, [step])
  useEffect(load, [load])
  if (!step) return <Navigate to={me.base} replace />
  if (step.id !== id) return <Navigate to={`${me.base}/l/${step.id}`} replace />
  if (me.loaded && !course?.open) return <Navigate to={`${me.base}/course/${step.course}`} replace />
  const ready = me.loaded && got?.id === step.id
  return (
    <div className="lsn-app">
      <Banner />
      {ready ? <Lesson key={step.id} step={step} d={got.def} pics={got.pics} me={me} />
        : failed ? <div className="lsn-wait"><h1>{step.title}</h1><p role="alert">This {KIND_WORD[step.kind].toLowerCase()} didn’t load. Check your connection.</p><button type="button" className="b pri" onClick={load}>Try again</button></div> : <div className="lsn-wait"><Spinner /></div>}
      <Toasts />
    </div>
  )
}
