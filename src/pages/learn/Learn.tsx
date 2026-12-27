// Stage 16: the teen's Learn tab, a course's own page (teens and parents), "Still got it?", and money
// questions. Courses open one after the other, by finishing the one before.
import { useEffect, useState, type ReactNode } from 'react'
import './course.css'
import { Link, Navigate, useNavigate, useParams } from '../../lib/router'
import { useFamily } from '../../lib/familyData'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { plural } from '../../lib/stats'
import { FEATURE_NAME } from '../../lib/garden'
import { soundsUnsafe } from '../../lib/care'
import { Helplines, StaysHere } from '../../components/Care'
import { Flow, Icon, RowsLoading, useBack, useUi } from '../../components/rd'
import { FirstTip } from '../../components/FirstTip'
import { TShell } from '../t/common'
import { COURSES, KIND_WORD, learning, stepById, type CourseState, type Kind, type Step } from '../../courses/index'
import { findQuestions, questionById, QUESTIONS, TOPICS } from '../../courses/questions'
import { useLearner, type Learner } from './common'
import type { Mark } from './Player'

const ICON: Record<Kind, string> = {
  lesson: 'M3 5.500c3-1.500 6-1.500 9 .5 3-2 6-2 9-.5V19c-3-1.500-6-1.500-9 .5-3-2-6-2-9-.5zM12 6v13.500',
  scenario: 'M12 21v-7M12 14c0-5-7-3-7-9M12 14c0-5 7-3 7-9M2.500 7.500 5 5l2.500 2.500M16.500 7.500 19 5l2.500 2.500',
  case: 'M3 7h6l2 2.500h10V19H3zM8 14h8',
}
const numberWord = (n: number) => ['no', 'one', 'two', 'three', 'four', 'five', 'six'][n] ?? String(n)
/** "11 minutes, 3 credits when you pass" */
export const stepLine = (s: Step, credits: number, me: Pick<Learner, 'side'>) => `${s.minutes} minutes${me.side === 'teen' ? (s.kind === 'scenario' ? ', no score' : `, ${plural(credits, 'credit').replace(' ', '\u00a0')} when you pass`) : ''}`

/** The next lesson, in the one dark card on the screen. */
export function NextCard({ me, label, cta, children }: { me: Learner; label: string; cta?: string; children?: ReactNode }) {
  const { lessonCredits } = useFamily()
  const { next, now, finished } = me.learning
  if (!next) return (
    <section className="nextcard" id="learn-next"><p className="kick">{finished === COURSES.length ? 'All six courses finished' : label}</p><h2>{finished === COURSES.length ? 'You’ve done the lot' : 'All caught up'}</h2><p>Open any course to take a lesson again. Some of the questions change each time.</p></section>
  )
  return (
    <section className="nextcard" aria-labelledby="next-h">
      <p className="kick">{label}</p>
      <h2 id="next-h">{next.title}</h2>
      <p>{next.blurb}.</p>
      {children}
      <p className="soft">Course {now!.n}, {now!.title} · {stepLine(next, lessonCredits, me)}</p>
      <Link className="go" id="learn-next" to={`${me.base}/l/${next.id}`}>{cta ?? (me.passed.length ? 'Start' : 'Start the first lesson')}</Link>
    </section>
  )
}
export function StillCard({ me }: { me: Learner }) {
  if (!me.passed.some((id) => stepById(id)?.kind === 'lesson' && id.startsWith('c'))) return null
  return (
    <section className="card still" id="still-card"><div><h2>Still got it?</h2><p>Three questions from lessons you’ve passed. One minute.</p></div><Link className="b" to={`${me.base}/still`} id="still-go">Go</Link></section>
  )
}
export function CourseList({ me, heading }: { me: Learner; heading: string }) {
  return (
    <>
      <h2 className="sec">{heading}</h2>
      <ol className="courses card">
        {me.learning.courses.map((c) => (
          <li key={c.n} className={c.done ? 'done' : c.open ? (me.learning.now?.n === c.n ? 'now' : '') : 'shut'}>
            <Link to={`${me.base}/course/${c.n}`} id={`course-${c.n}`}>
              <span className="cn" aria-hidden="true">{c.done ? <Icon n="check" size={18} /> : c.open ? c.n : <Icon n="lock" size={16} />}</span>
              <span className="grow"><b>{c.title}</b><span className="muted">{c.done ? 'Finished. ' : c.open && c.passed ? `${c.passed} of ${c.total} done. ` : c.open ? '' : <span className="sr-only">Not open yet. </span>}{c.can}</span></span>
              <Icon n="chev" size={18} />
            </Link>
          </li>
        ))}
      </ol>
    </>
  )
}
export const AskLink = ({ me }: { me: Learner }) => <Link className="card asklink" to={`${me.base}/ask`} id="ask-open"><Icon n="search" size={20} /><span className="grow">Got a money question?</span><Icon n="chev" size={18} /></Link>

export default function TeenLearn() {
  const me = useLearner()
  return (
    <TShell title="Learn" sub={me.loaded ? (me.learning.finished ? `${me.learning.finished} of 6 courses finished` : undefined) : undefined}>
      {!me.loaded ? <RowsLoading /> : <>
        <NextCard me={me} label={me.passed.length ? 'Your next lesson' : 'Start here'} />
        {!me.passed.length && <FirstTip id="learn" inline target="#learn-next" text="Guess first, then find out. Passing the check at the end earns credits." />}
        <StillCard me={me} />
        <CourseList me={me} heading="Six courses, each harder than the last" />
        <AskLink me={me} />
      </>}
    </TShell>
  )
}

/** A link from before the six courses: the lesson that covers the same ground. */
export function OldLesson() {
  const s = stepById(useParams().id)
  return <Navigate to={s ? `/teen/learn/l/${s.id}` : '/teen/learn'} replace />
}

/* ------------------------------------------------------------------ one course */

export function CoursePage() {
  const { n = '' } = useParams()
  const me = useLearner()
  const fam = useFamily()
  const back = useBack(me.base)
  const c = me.learning.courses[Number(n) - 1] as CourseState | undefined
  if (!c) return <Navigate to={me.base} replace />
  const before = COURSES[c.n - 2]
  // In this course, whichever course is being worked on elsewhere.
  const next = c.open ? (me.learning.now?.n === c.n ? me.learning.next : c.steps.find((s) => !me.learning.passed.has(s.id))) : undefined
  const feature = me.side === 'teen' ? FEATURE_NAME[c.n] : undefined
  // Who else has passed each lesson: a parent sees their teen, a teen sees their parent. Never a score.
  const other = new Set(me.side === 'parent' ? learning(fam.progress.filter((p) => p.teen_id === me.id && p.passed_at).map((p) => p.module_id), 'all').passed : fam.parentLessons.filter((l) => l.passed_at).map((l) => l.module_id))
  const otherName = me.side === 'parent' ? me.name : me.parentName
  return (
    <Flow side={me.side} title={c.title} onBack={back}>
      <p className="crs-can">After this you can {c.can.charAt(0).toLowerCase() + c.can.slice(1)}.</p>
      {!me.loaded ? <RowsLoading rows={5} /> : <>
        {c.open
          ? <div className="crs-bar" role="img" aria-label={`${c.passed} of ${c.total} done`}><i style={{ width: `${(c.passed / c.total) * 100}%` }} /></div>
          : <p className="crs-shut"><Icon n="lock" size={18} /> Opens when you finish course {before.n}, {before.title}.</p>}
        {c.done && c.passed < c.total && <p className="hint">You finished this with the earlier lessons. The new ones are open if you want them{me.side === 'teen' ? ', and they earn credits' : ''}.</p>}
        <ol className="stops">
          {c.steps.map((s) => {
            const done = me.learning.passed.has(s.id), p = me.side === 'teen' ? fam.progress.find((x) => x.teen_id === me.id && x.module_id === s.id) : undefined
            const of = s.kind === 'case' ? 6 : 10
            const line = done ? (s.kind === 'scenario' ? 'Played. Try another ending' : p ? (p.credit_status === 'pending' ? `Passed, ${p.best_score} of ${of}. Credits waiting for ${me.parentName}` : `Passed, ${p.best_score} of ${of}`) : 'Passed')
              : p && p.attempts > 0 ? `Best so far ${p.best_score} of ${of}. Have another go` : s.blurb
            const theirs = other.has(s.id) ? otherName : ''
            return (
              <li key={s.id} className={done ? 'done' : s.id === next?.id ? 'now' : ''}>
                <span className="ic" aria-hidden="true">{done ? <Icon n="check" size={22} /> : <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={ICON[s.kind]} /></svg>}</span>
                {c.open ? <Link className="stop" id={`step-${s.id}`} to={`${me.base}/l/${s.id}`}><Stop s={s} line={line} theirs={theirs} /></Link> : <div className="stop"><Stop s={s} line={s.blurb} theirs={theirs} /></div>}
              </li>
            )
          })}
        </ol>
        <p className="hint">{me.side === 'teen' ? `Pass the ${numberWord(c.total - 1)} lessons and the case study to finish. Scenarios are extra, with no score and no credits.${feature ? ` Finishing adds ${feature} to your garden.` : ''}` : `${me.name} takes the same steps, and earns credits for passing. Your results are only for you.`}</p>
        <p className="hint">General information only. People, shops, funds and offers in the lessons are made up, unless a source is shown.</p>
      </>}
    </Flow>
  )
}
const Stop = ({ s, line, theirs }: { s: Step; line: string; theirs: string }) => <><small className="ty">{KIND_WORD[s.kind]} · {s.minutes} min</small><b>{s.title}</b><small>{line}</small>{theirs && <small className="ty">{theirs} has done this one</small>}</>

/* ------------------------------------------------------------------ "Still got it?" */

interface Recall { id: string; prompt: string; unit: string | null; options: string[] | null }
type RecallMark = Mark & { lesson: string }
export function StillGotIt() {
  const me = useLearner()
  const back = useBack(me.base)
  const go = useNavigate()
  const { speak } = useUi()
  const [qs, setQs] = useState<Recall[] | null>(null)
  const [at, setAt] = useState(0)
  const [marks, setMarks] = useState<RecallMark[]>([])
  const [num, setNum] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const load = async () => {
    setError('')
    const { data, error: e } = await supabase.rpc('recall_start')
    if (e) setError(errorText(e)); else { setQs(data as Recall[]); setAt(0); setMarks([]) }
  }
  useEffect(() => { void load() }, [])
  if (qs && !qs.length) return <Navigate to={me.base} replace />
  if (!qs) return <Flow side={me.side} title="Still got it?" onBack={back}>{error ? <><p className="err" role="alert">{error}</p><button type="button" className="b wide" onClick={() => void load()}>Try again</button></> : <RowsLoading />}</Flow>
  if (at >= qs.length) {
    const n = marks.filter((m) => m.right).length, missed = [...new Set(marks.filter((m) => !m.right).map((m) => m.lesson))].map(stepById).filter((s): s is Step => !!s)
    return (
      <Flow side={me.side} title={n === qs.length ? 'Still got it' : `${n} of ${qs.length} still there`} onBack={back} footer={<button type="button" className="b pri wide" id="still-done" onClick={() => go(me.base, { replace: true })}>Done</button>}>
        <p>{n === qs.length ? 'All of them, and with no warning. That’s how you know you’ve learned something.' : 'Forgetting is normal. A second look now makes it last much longer.'}</p>
        {missed.length > 0 && <ul className="rows card">{missed.map((s) => <li key={s.id}><Link className="row-link" to={`${me.base}/l/${s.id}`}><span className="grow"><b>{s.title}</b><span className="muted one">Look at it again</span></span><Icon n="chev" size={18} /></Link></li>)}</ul>}
        <p className="hint">Nothing here is scored or saved.</p>
      </Flow>
    )
  }
  const q = qs[at], mark = marks[at]
  const answer = async (v: string) => {
    if (busy || mark) return
    setBusy(true); setError('')
    const { data, error: e } = await supabase.rpc('recall_check', { p_question: q.id, p_answer: v })
    setBusy(false)
    if (e) { setError(errorText(e)); return }
    const m = data as RecallMark
    setMarks([...marks, m]); setNum(''); speak(m.right ? 'Right.' : 'Not quite.')
  }
  return (
    <Flow side={me.side} title={q.prompt} step={at + 1} of={qs.length} unit="Question" onBack={back} onClose={back} footer={mark ? <button type="button" className="b pri wide" id="still-next" onClick={() => setAt(at + 1)}>{at < qs.length - 1 ? 'Next' : 'See how I went'}</button> : undefined}>
      {q.unit == null ? (
        <div className="quiz" role="group" aria-label="Answers">{(q.options ?? []).map((o, j) => { const st = !mark ? '' : o === mark.answer ? 'right' : o === mark.yours ? 'wrong' : 'dim'; return <button key={o} type="button" className={`qopt ${st}`} disabled={!!mark || busy} onClick={() => void answer(o)}><span className="ql" aria-hidden="true">{'ABCDEF'[j]}</span><span className="grow">{o}</span>{st === 'right' && <><Icon n="check" size={20} /><span className="sr-only">right answer</span></>}{st === 'wrong' && <span className="sr-only">your answer</span>}</button> })}</div>
      ) : (
        <form className="ansline" onSubmit={(e) => { e.preventDefault(); if (num.trim()) void answer(num); else setError('Type a number first.') }}>
          <label className="sr-only" htmlFor="recall-num">Your answer in {q.unit === '$' ? 'dollars' : q.unit}</label>
          <input id="recall-num" inputMode="decimal" autoComplete="off" placeholder={q.unit} value={mark ? mark.yours : num} disabled={!!mark || busy} onChange={(e) => setNum(e.currentTarget.value)} />
          <button className="b pri" disabled={!!mark || busy}>Check</button>
        </form>
      )}
      <div aria-live="polite">{mark && <div className={`feedback ${mark.right ? 'ok' : 'no'}`}><b>{mark.right ? 'Right!' : q.unit != null ? `Not quite. It’s ${mark.answer}.` : 'Not quite.'}</b><p>{mark.why}</p></div>}</div>
      {error && <p className="err" role="alert">{error}</p>}
    </Flow>
  )
}

/* ------------------------------------------------------------------ money questions */

/** What was typed before opening an answer, so Back brings it back. Never in the address: that stays in the phone's history. */
let typedBefore = ''

export function Questions() {
  const me = useLearner()
  const back = useBack(me.base)
  const [text, setText] = useState(typedBefore)
  useEffect(() => { typedBefore = '' }, [])
  const typed = text.trim(), found = findQuestions(typed), unsafe = soundsUnsafe(typed), stays = unsafe && me.side === 'teen'
  const list = (items: typeof QUESTIONS) => <ul className="rows card">{items.map((x) => <li key={x.id}><Link className="row-link" to={`${me.base}/ask/${x.id}`} onClick={() => { typedBefore = unsafe ? '' : typed }}><span className="grow"><b className="norm">{x.q}</b></span><Icon n="chev" size={18} /></Link></li>)}</ul>
  return (
    <Flow side={me.side} title="Money questions" onBack={back}>
      <label className="askbox" htmlFor="ask-text"><span>What do you want to know?</span><input id="ask-text" type="search" autoComplete="off" maxLength={120} value={text} onChange={(e) => setText(e.currentTarget.value)} placeholder="Try “fall”, “fees” or “tax”" /></label>
      {unsafe && <Helplines now />}
      {stays && <StaysHere parentName={me.parentName} />}
      <div aria-live="polite" className="sr-only">{typed && `${plural(found.length, 'answer')} found`}</div>
      {typed ? (found.length ? list(found) : !stays && (
        <section className="card" id="ask-none"><h2 className="h3" style={{ marginTop: 0 }}>No answer to that one yet</h2><p>These answers are written in advance, so there are gaps.{me.side === 'teen' ? ` ${me.parentName} may know.` : ''}</p>{me.side === 'teen' && <SendQuestion me={me} title={typed} id={`own:${typed.toLowerCase().slice(0, 50)}`} />}</section>
      )) : TOPICS.map((t) => <section key={t}><h2 className="sec">{t}</h2>{list(QUESTIONS.filter((x) => x.topic === t))}</section>)}
      <p className="hint">Written and checked by us, not by a chatbot. General information only, not financial advice.</p>
    </Flow>
  )
}
export function QuestionPage() {
  const { id } = useParams()
  const me = useLearner()
  const back = useBack(`${me.base}/ask`)
  const x = questionById(id)
  if (!x) return <Navigate to={`${me.base}/ask`} replace />
  const lesson = stepById(x.lesson)!, open = me.learning.courses[lesson.course - 1].open
  const others = QUESTIONS.filter((o) => o.topic === x.topic && o.id !== x.id).slice(0, 4)
  return (
    <Flow side={me.side} title={x.q} onBack={back}>
      <section className="card answer" id="answer">{x.a.map((p) => <p key={p}>{p}</p>)}
        <Link className="b wide" to={open ? `${me.base}/l/${lesson.id}` : `${me.base}/course/${lesson.course}`} id="ask-lesson">Lesson: {lesson.title}</Link>
        {!open && <p className="hint" style={{ margin: '8px 0 0' }}>It’s in course {lesson.course}, which isn’t open yet.</p>}
      </section>
      {x.cant && <section className="card cant" id="cant"><h2>What we can’t tell you</h2><p>{x.cant}</p></section>}
      {me.side === 'teen' && <SendQuestion me={me} title={x.q} id={x.id} />}
      <h2 className="sec">Others in this topic</h2>
      <ul className="rows card">{others.map((o) => <li key={o.id}><Link className="row-link" to={`${me.base}/ask/${o.id}`}><span className="grow"><b className="norm">{o.q}</b></span><Icon n="chev" size={18} /></Link></li>)}</ul>
      <p className="hint">General information only, not financial advice.</p>
    </Flow>
  )
}
function SendQuestion({ me, title, id }: { me: Learner; title: string; id: string }) {
  const { talks, reload } = useFamily()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [now, setNow] = useState(false)
  const sent = now || talks.some((t) => t.teen_id === me.id && t.kind === 'question' && t.ref === id && Date.now() - Date.parse(t.created_at) < 7 * 864e5)
  const send = async () => {
    setBusy(true); setError('')
    const { error: e } = await supabase.rpc('send_talk', { p_kind: 'question', p_ref: id, p_title: title, p_body: null })
    setBusy(false)
    if (e) setError(errorText(e)); else { setNow(true); void reload() }
  }
  return <div className="sendq">{sent ? <p id="ask-sent" role="status"><Icon n="check" size={18} /> Sent to {me.parentName}. You can talk about it tonight.</p> : <button type="button" className="b wide" id="ask-send" disabled={busy} onClick={() => void send()}>{busy ? 'Sending…' : `Send this question to ${me.parentName}`}</button>}{error && <p className="err" role="alert">{error}</p>}</div>
}
