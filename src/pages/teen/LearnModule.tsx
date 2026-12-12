import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useParams } from '../../lib/router'
import { Layout } from '../../components/Layout'
import { TeenTabs } from '../../components/Tabs'
import { Spinner } from '../../components/ui'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { errorText } from '../../lib/api'
import { useFamily } from '../../lib/familyData'
import { ModChip } from './Learn'

interface QuizQuestion { id: string; prompt: string; options: { i: number; text: string }[] }
interface Feedback { right: boolean; why: string }
/** fb: what the server said after each answer (right / not quite + why). An answer is locked once checked. */
interface Quiz { questions: QuizQuestion[]; at: number; answers: Record<string, number>; fb?: Record<string, Feedback> }
interface Result {
  score: number
  out_of: number
  passed: boolean
  first_pass: boolean
  credit_status: 'none' | 'pending' | 'given' | 'not_yet'
  credits: number
  results: { id: string; prompt: string; your_answer: string; right: boolean; correct_answer: string | null }[]
}

const PASS = 8

/** Saved so "Save and finish later" works. Holds questions and the teen's picks only — never answers. */
const saveKey = (user: string, mod: string) => `quiz:${user}:${mod}`
function loadSaved(key: string): Quiz | null {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as Quiz) : null } catch { return null }
}
function save(key: string, q: Quiz | null) {
  try { if (q) localStorage.setItem(key, JSON.stringify(q)); else localStorage.removeItem(key) } catch { /* private mode */ }
}

export default function LearnModule() {
  const { id = '' } = useParams()
  const { session } = useAuth()
  const { loading, teens, topics, modules, progress, parentName, reload } = useFamily()
  const key = saveKey(session?.user.id ?? '', id)
  const [quiz, setQuiz] = useState<Quiz | null>(null)
  const [saved, setSaved] = useState<Quiz | null>(() => loadSaved(key))
  const [result, setResult] = useState<Result | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const headRef = useRef<HTMLHeadingElement>(null)

  // Move focus to the new question / result heading so screen readers announce it.
  useEffect(() => { headRef.current?.focus() }, [quiz?.at, result])

  const me = teens[0]
  const m = modules.find((x) => x.id === id)
  if (loading) return <Spinner />
  if (!m || !me) return <Navigate to="/teen/learn" replace />
  const topic = topics.find((t) => t.id === m.topic_id)
  if (topic && topic.unlock_level > me.unlocked_level) {
    // Locked topic (e.g. "Learn more" from a fund): a peek at what it covers, no quiz yet.
    return (
      <Layout side="teen" title={m.title} tabs={<TeenTabs />}>
        <p><Link className="btn ghost sm" to="/teen/learn">← Learn</Link></p>
        <h1>{m.title}</h1>
        <p className="lbl">{topic.title} · opens with your Level {topic.unlock_level} milestone</p>
        <div className="card lock">
          <b>What it covers</b>
          <ul className="pts">{m.key_points.map((k) => <li key={k}>{k}</li>)}</ul>
          <p className="fine">The quiz opens when {parentName} approves your Level {topic.unlock_level} milestone.</p>
        </div>
      </Layout>
    )
  }
  const p = progress.find((x) => x.teen_id === me.id && x.module_id === id)

  const start = async () => {
    setError('')
    setBusy(true)
    const { data, error } = await supabase.rpc('start_quiz', { p_module: id })
    setBusy(false)
    if (error) return setError(errorText(error))
    const q: Quiz = { questions: (data as { questions: QuizQuestion[] }).questions, at: 0, answers: {} }
    setResult(null)
    setQuiz(q)
    save(key, q)
    setSaved(null)
  }

  const submit = async () => {
    if (!quiz || busy) return
    setError('')
    setBusy(true)
    const { data, error } = await supabase.rpc('submit_quiz', { p_module: id, p_answers: quiz.answers })
    setBusy(false)
    if (error) return setError(errorText(error))
    save(key, null)
    setQuiz(null)
    setResult(data as Result)
    void reload()
  }

  const back = <Link className="btn ghost sm" to="/teen/learn">← My learning</Link>

  // ---------------- quiz: one question at a time, focus mode (no tabs), feedback after each answer
  if (quiz) {
    const q = quiz.questions[quiz.at]
    const last = quiz.at === quiz.questions.length - 1
    const chosen = quiz.answers[q.id]
    const fb = quiz.fb?.[q.id]
    const set = (next: Quiz) => { setQuiz(next); save(key, next) }
    const pick = async (i: number) => {
      if (fb || busy) return
      setError('')
      setBusy(true)
      const { data, error } = await supabase.rpc('check_answer', { p_module: id, p_question: q.id, p_option: i })
      setBusy(false)
      if (error) return setError(errorText(error))
      const d = data as { answer: number; right: boolean; why: string }
      set({ ...quiz, answers: { ...quiz.answers, [q.id]: d.answer }, fb: { ...quiz.fb, [q.id]: { right: d.right, why: d.why } } })
    }
    const answered = Object.keys(quiz.fb ?? {}).length
    return (
      <Layout side="teen" title={`${m.title} quiz`}>
        <div className="quiz-top">
          <button type="button" className="btn ghost sm" onClick={() => { setSaved(quiz); setQuiz(null) }}>Save and finish later</button>
          <span className="lbl">question {quiz.at + 1} of {quiz.questions.length}</span>
        </div>
        <div className="dots" role="img" aria-label={`Question ${quiz.at + 1} of ${quiz.questions.length}, ${answered} answered`}>
          {quiz.questions.map((x, k) => <i key={x.id} className={k === quiz.at ? 'now' : quiz.fb?.[x.id] ? (quiz.fb[x.id].right ? 'done' : 'miss') : ''} />)}
        </div>
        <div className="card quiz-card" style={{ marginTop: 12 }}>
          <h2 id="qh" ref={headRef} tabIndex={-1} style={{ marginTop: 0 }}>{q.prompt}</h2>
          <div role="group" aria-labelledby="qh">
            {q.options.map((o) => (
              <button key={o.i} type="button" aria-pressed={chosen === o.i} disabled={!!fb && chosen !== o.i}
                className={`btn opt${fb && chosen === o.i ? (fb.right ? ' right' : ' miss') : ''}`}
                onClick={() => pick(o.i)}>
                {o.text}
              </button>
            ))}
          </div>
          <div aria-live="polite">
            {fb && (
              <div className={`qfb ${fb.right ? 'right' : 'miss'}`} id="quiz-feedback">
                <b>{fb.right ? '✓ Right' : 'Not quite'}</b> {fb.why}
              </div>
            )}
          </div>
          {error && <p className="err" role="alert">{error}</p>}
          <div className="two" style={{ marginTop: 14 }}>
            <button type="button" className="btn" disabled={quiz.at === 0} onClick={() => set({ ...quiz, at: quiz.at - 1 })}>Back</button>
            {last ? (
              <button type="button" className="btn pri" disabled={!fb || busy || answered < quiz.questions.length} onClick={submit}>
                {busy ? 'Checking…' : 'See my score'}
              </button>
            ) : (
              <button type="button" className="btn pri" disabled={!fb} onClick={() => set({ ...quiz, at: quiz.at + 1 })}>Next</button>
            )}
          </div>
          <p className="fine">Pass mark {PASS} of {quiz.questions.length}. Once you answer, it stays locked.</p>
        </div>
      </Layout>
    )
  }

  // ---------------- result
  if (result) {
    const ok = result.passed
    return (
      <Layout side="teen" title={`${m.title} result`} tabs={<TeenTabs />}>
        {back}
        <div className="card" style={{ marginTop: 8 }}>
          <h2 ref={headRef} tabIndex={-1} style={{ marginTop: 0 }}>{m.title}</h2>
          <div className="big" aria-label={`${result.score} out of ${result.out_of}`}>{result.score} / {result.out_of}</div>
          <div className={`chg ${ok ? 'up' : 'down'}`}>{ok ? '✓ Passed' : `Not yet — try again. You need ${PASS} to pass.`}</div>
          <p className="fine" role="status">
            {ok
              ? result.first_pass
                ? result.credit_status === 'given' ? `+${result.credits} credits added.` : `Your ${m.credits} credits are waiting for ${parentName} to approve.`
                : 'Retakes are for practice, so no extra credits this time.'
              : 'Nothing is lost. Read the key points again, then retake. The questions and answers are shuffled each time.'}
          </p>
          <button type="button" className={`btn wide ${ok ? '' : 'pri'}`} disabled={busy} onClick={start}>
            {ok ? 'Retake for practice (no extra credits)' : 'Retake quiz'}
          </button>
        </div>
        <div className="card">
          <b>{ok ? 'Your answers' : 'How you went'}</b>
          <ul className="rev">
            {result.results.map((r) => (
              <li key={r.id}>
                <span className={`mark ${r.right ? 'up' : 'down'}`} aria-label={r.right ? 'Right' : 'Not right'}>{r.right ? '✓' : '✕'}</span>
                {r.prompt}
                <div className="lbl">
                  {r.right ? `Your answer: ${r.your_answer}`
                    : r.correct_answer ? `Correct answer: ${r.correct_answer} · your answer: ${r.your_answer}`
                    : `Your answer: ${r.your_answer} · check the key points`}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </Layout>
    )
  }

  // ---------------- module: key points first, then "Start quiz"
  return (
    <Layout side="teen" title={m.title} tabs={<TeenTabs />}>
      {back}
      <h1 ref={headRef} tabIndex={-1} style={{ marginTop: 6 }}>{m.title}</h1>
      <div className="lbl">{topic?.title} · about {m.minutes} minutes · 10 questions · pass mark {PASS}</div>
      <div className="card" style={{ marginTop: 12 }}>
        <b>Key points</b>
        <ul className="pts">{m.key_points.map((k) => <li key={k}>{k}</li>)}</ul>
      </div>
      <div className="card">
        <div className="row"><ModChip m={m} p={p} parentName={parentName} /></div>
        {p?.credit_status === 'not_yet' && p.credit_reason && <div className="quote">{parentName}: {p.credit_reason}</div>}
        {p && p.attempts > 0 && <p className="fine">Last score: {p.last_score}/10. {p.attempts} attempt{p.attempts === 1 ? '' : 's'} so far.</p>}
        {error && <p className="err" role="alert">{error}</p>}
        {saved ? (
          <>
            <button type="button" className="btn pri wide" onClick={() => { setQuiz(saved); setSaved(null) }}>
              Continue quiz (question {saved.at + 1} of {saved.questions.length})
            </button>
            <button type="button" className="btn wide" disabled={busy} onClick={start}>Start again</button>
          </>
        ) : (
          <button type="button" className="btn pri wide" disabled={busy} onClick={start}>
            {busy ? 'Getting questions…' : p?.passed_at ? 'Retake for practice (no extra credits)' : p && p.attempts > 0 ? 'Retake quiz' : 'Start quiz'}
          </button>
        )}
      </div>
    </Layout>
  )
}
