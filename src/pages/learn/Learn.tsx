// The teen's Learn tab: one good thing to do next, then everything that is open, by topic. "Still got it?"
// and money questions. It never says how many lessons there are, how many are left or what is still
// closed: a new topic simply appears once the one before has been learned.
import { useEffect, useState } from 'react'
import './course.css'
import { Link, Navigate, useNavigate, useParams } from '../../lib/router'
import { useFamily } from '../../lib/familyData'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { plural } from '../../lib/stats'
import { soundsUnsafe } from '../../lib/care'
import { Helplines, StaysHere } from '../../components/Care'
import { Flow, Icon, RowsLoading, useBack, useUi } from '../../components/rd'
import { FirstTip } from '../../components/FirstTip'
import { TShell } from '../t/common'
import { KIND_WORD, openLesson, stepById, type CourseState, type Kind, type Step } from '../../courses/index'
import { findQuestions, questionById, QUESTIONS, TOPICS } from '../../courses/questions'
import { useAsker, useLearner, type Asker, type Learner } from './common'
import type { Mark } from './Player'

const ICON: Record<Kind, string> = {
  lesson: 'M3 5.500c3-1.500 6-1.500 9 .5 3-2 6-2 9-.5V19c-3-1.500-6-1.500-9 .5-3-2-6-2-9-.5zM12 6v13.500',
  scenario: 'M12 21v-7M12 14c0-5-7-3-7-9M12 14c0-5 7-3 7-9M2.500 7.500 5 5l2.500 2.500M16.500 7.500 19 5l2.500 2.500',
  case: 'M3 7h6l2 2.500h10V19H3zM8 14h8',
}

/** The one dark card: what to do next. With nothing new it offers a lesson from a while ago, so there is no end to reach. */
function NextCard({ me }: { me: Learner }) {
  const { lessonCredits } = useFamily()
  const { next } = me.learning, s = next ?? me.again
  if (!s) return null
  const earns = !next ? ', and some new questions' : s.kind === 'scenario' ? ', no score' : `, ${plural(lessonCredits, 'credit').replace(' ', '\u00a0')} when you pass`
  return (
    <section className="nextcard" aria-labelledby="next-h">
      <p className="kick">{!next ? 'Worth another look' : me.passed.length ? 'Up next' : 'Start here'}</p>
      <h2 id="next-h">{s.title}</h2>
      <p>{s.blurb}.</p>
      <p className="soft">{s.minutes} minutes{earns}</p>
      <Link className="go" id="learn-next" to={`${me.base}/l/${s.id}`}>{next ? 'Start' : 'Take it again'}</Link>
    </section>
  )
}
function StillCard({ me }: { me: Learner }) {
  if (!me.passed.some((id) => stepById(id)?.kind === 'lesson' && id.startsWith('c'))) return null
  return (
    <section className="card still" id="still-card"><div><h2>Still got it?</h2><p>Three quick questions from before. One minute.</p></div><Link className="b" to={`${me.base}/still`} id="still-go">Go</Link></section>
  )
}

/** One topic: its lessons, scenarios and case side by side. The one in the dark card isn't repeated; what hasn't been done comes first. */
function Shelf({ c, me }: { c: CourseState; me: Learner }) {
  const { progress } = useFamily()
  const row = (s: Step) => progress.find((p) => p.teen_id === me.id && p.module_id === s.id)
  const line = (s: Step) => {
    const p = row(s)
    if (!me.learning.passed.has(s.id)) return p?.attempts ? 'Have another go' : `${s.minutes} minutes`
    return s.kind === 'scenario' ? 'Try another ending' : p?.credit_status === 'pending' ? `Credits waiting for ${me.parentName}` : 'Passed'
  }
  const steps = c.steps.filter((s) => s.id !== me.learning.next?.id).sort((a, b) => Number(me.learning.passed.has(a.id)) - Number(me.learning.passed.has(b.id)))
  return (
    <section className="shelf" aria-labelledby={`topic-${c.n}`}>
      <h2 className="sec" id={`topic-${c.n}`}>{c.title}</h2>
      <ul>
        {steps.map((s) => {
          const done = me.learning.passed.has(s.id)
          return (
            <li key={s.id}><Link className={`lcard ${done ? 'done' : ''}`} id={`step-${s.id}`} to={`${me.base}/l/${s.id}`}>
              <span className="ic" aria-hidden="true">{done ? <Icon n="check" size={20} /> : <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={ICON[s.kind]} /></svg>}</span>
              <small className="ty">{KIND_WORD[s.kind]}</small><b>{s.title}</b><small>{line(s)}</small>
            </Link></li>
          )
        })}
      </ul>
    </section>
  )
}

export default function TeenLearn() {
  const me = useLearner()
  const { courses, now } = me.learning
  // The topic being learned first, then the newest of the others.
  const open = courses.filter((c) => c.open).sort((a, b) => Number(b.n === now?.n) - Number(a.n === now?.n) || b.n - a.n)
  return (
    <TShell title="Learn">
      {!me.loaded ? <RowsLoading /> : <>
        <NextCard me={me} />
        {!me.passed.length && <FirstTip id="learn" inline target="#learn-next" text="Guess first, then find out. Passing the check at the end earns credits." />}
        <StillCard me={me} />
        {open.map((c) => <Shelf key={c.n} c={c} me={me} />)}
        {open.length < courses.length && <p className="hint">New topics open as you learn.</p>}
        <Link className="card asklink" to={`${me.base}/ask`} id="ask-open"><Icon n="search" size={20} /><span className="grow">Got a money question?</span><Icon n="chev" size={18} /></Link>
        <p className="hint">General information only. People, shops, funds and offers in the lessons are made up, unless a source is shown.</p>
      </>}
    </TShell>
  )
}

/** A link from an earlier version: the lesson that covers the same ground. */
export function OldLesson() {
  const s = stepById(useParams().id)
  return <Navigate to={s ? `/teen/learn/l/${s.id}` : '/teen/learn'} replace />
}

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
  if (!qs) return <Flow side="teen" title="Still got it?" onBack={back}>{error ? <><p className="err" role="alert">{error}</p><button type="button" className="b wide" onClick={() => void load()}>Try again</button></> : <RowsLoading />}</Flow>
  if (at >= qs.length) {
    const n = marks.filter((m) => m.right).length, missed = [...new Set(marks.filter((m) => !m.right).map((m) => m.lesson))].map(stepById).filter((s): s is Step => !!s)
    return (
      <Flow side="teen" title={n === qs.length ? 'Still got it' : n ? 'Some of it stuck' : 'Time for a second look'} onBack={back} footer={<button type="button" className="b pri wide" id="still-done" onClick={() => go(me.base, { replace: true })}>Done</button>}>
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
    <Flow side="teen" title={q.prompt} step={at + 1} of={qs.length} unit="Question" onBack={back} onClose={back} footer={mark ? <button type="button" className="b pri wide" id="still-next" onClick={() => setAt(at + 1)}>{at < qs.length - 1 ? 'Next' : 'See how I went'}</button> : undefined}>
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
  const me = useAsker()
  const back = useBack(me.side === 'teen' ? me.base : '/help')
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
  const me = useAsker()
  const back = useBack(`${me.base}/ask`)
  const x = questionById(id)
  if (!x) return <Navigate to={`${me.base}/ask`} replace />
  const lesson = me.learning && openLesson(me.learning, x.lesson)
  const others = QUESTIONS.filter((o) => o.topic === x.topic && o.id !== x.id).slice(0, 4)
  return (
    <Flow side={me.side} title={x.q} onBack={back}>
      <section className="card answer" id="answer">{x.a.map((p) => <p key={p}>{p}</p>)}
        {lesson && <Link className="b wide" to={`${me.base}/l/${lesson.id}`} id="ask-lesson">Lesson: {lesson.title}</Link>}
      </section>
      {x.cant && <section className="card cant" id="cant"><h2>What we can’t tell you</h2><p>{x.cant}</p></section>}
      {me.side === 'teen' && <SendQuestion me={me} title={x.q} id={x.id} />}
      <h2 className="sec">Others in this topic</h2>
      <ul className="rows card">{others.map((o) => <li key={o.id}><Link className="row-link" to={`${me.base}/ask/${o.id}`}><span className="grow"><b className="norm">{o.q}</b></span><Icon n="chev" size={18} /></Link></li>)}</ul>
      <p className="hint">General information only, not financial advice.</p>
    </Flow>
  )
}
function SendQuestion({ me, title, id }: { me: Asker; title: string; id: string }) {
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
