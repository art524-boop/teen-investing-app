// Stage 10 teen Learn: a winding path of topics, a topic screen, swipeable key-point cards, the quiz
// in focus mode with instant feedback (checked by the server), and a result screen with the ring.
import { Pic, type PicName } from '../../art/Art'
import { LessonPic } from '../../art/Lesson'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from '../../lib/router'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { useFamily, type Module } from '../../lib/familyData'
import { FEATURE_NAME } from '../../lib/garden'
import { nextModule, plural } from '../../lib/stats'
import { Confetti, Flow, Icon, MovingRing, Sheet, useBack, useUi } from '../../components/rd'
import { FirstTip } from '../../components/FirstTip'
import { TShell, TeenLoading, useLevel, useMe } from './common'
import { markCelebrated } from '../../components/Celebrations'

const PASS = 8

function useLearn() {
  const fam = useFamily()
  const me = useMe()
  const passed = useMemo(() => new Set(fam.progress.filter((p) => p.teen_id === me?.id && p.passed_at).map((p) => p.module_id)), [fam.progress, me?.id])
  const topics = useMemo(() => [...fam.topics].sort((a, b) => a.sort_order - b.sort_order), [fam.topics])
  const mods = (tid: number) => fam.modules.filter((m) => m.topic_id === tid).sort((a, b) => a.sort_order - b.sort_order)
  const isOpen = (tid: number) => (fam.topics.find((t) => t.id === tid)?.unlock_level ?? 99) <= (me?.unlocked_level ?? 0)
  return { fam, me, passed, topics, mods, isOpen }
}

/* ------------------------------------------------------------------ path */

const TOPIC_PIC: Record<number, PicName> = { 1: 'seed', 2: 'bank', 3: 'sprig', 4: 'tree', 5: 'orders', 6: 'clock' }

export default function LearnPath() {
  const { fam, me, passed, topics, mods, isOpen } = useLearn()
  const st = useLevel(me?.id ?? '')
  const navigate = useNavigate()
  const [locked, setLocked] = useState<number | null>(null)
  const state = (tid: number) => { const ms = mods(tid); const n = ms.filter((m) => passed.has(m.id)).length; return { n, total: ms.length, open: isOpen(tid), done: ms.length > 0 && n === ms.length } }
  const current = topics.find((t) => state(t.id).open && !state(t.id).done)
  const next = me ? nextModule(me, fam.topics, fam.modules, fam.progress) : undefined
  const W = 340, step = 150, top = 44
  const xs = [0.5, 0.74, 0.5, 0.26, 0.5, 0.74, 0.5, 0.26].map((f) => f * W)
  const path = topics.map((_, i) => (i ? `C${xs[i - 1]} ${top + i * step - step / 2} ${xs[i]} ${top + (i - 1) * step + step / 2} ${xs[i]} ${top + i * step}` : `M${xs[0]} ${top}`)).join(' ')
  const lt = locked != null ? fam.topics.find((t) => t.id === locked) : null
  return (
    <TShell title="Learn" sub={fam.loaded ? `${passed.size} of ${fam.modules.length} lessons passed` : undefined}>
      {next && (
        <Link className="card nextup" id="learn-next" to={`/teen/learn/m/${next.id}`}>
          <span className="np"><LessonPic topic={next.topic_id} /></span>
          <span className="grow"><span className="lbl">{passed.size ? 'Next lesson' : 'Start here'}</span><b>{next.title}</b><span className="muted">{next.minutes} min · {plural(next.credits, 'credit')} when you pass</span></span>
          <Icon n="chev" size={20} />
        </Link>
      )}
      {/* Stage 13: in the page above the path, so it never covers a topic. */}
      {topics.length > 0 && <FirstTip id="learn" inline target=".path .node.cur, .path .node.open" text="Start here: tap your next topic. Pass its lessons to earn credits." />}
      <div className="path" style={{ height: topics.length * step }}>
        <svg className="pathline" viewBox={`0 0 ${W} ${topics.length * step}`} preserveAspectRatio="none" aria-hidden="true"><path d={path} fill="none" stroke="#efe3bd" strokeWidth="14" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>
        <ol>
          {topics.map((t, i) => {
            const s = state(t.id), cur = current?.id === t.id
            const cls = s.done ? 'done' : cur ? 'cur' : s.open ? 'open' : 'lock'
            return (
              <li key={t.id} style={{ left: `${(xs[i] / W) * 100}%`, top: top + i * step - 34 }}>
                <button type="button" className={`node ${cls}`} onClick={() => (s.open ? navigate(`/teen/learn/topic/${t.id}`) : setLocked(t.id))}>
                  <span className="disc" aria-hidden="true"><Pic n={TOPIC_PIC[t.id] ?? 'topic'} size={46} /><span className="dmark">{s.done ? <Icon n="check" size={16} /> : s.open ? i + 1 : <Icon n="lock" size={14} />}</span></span>
                  <span className="nlabel"><b>{t.title}</b><span className="muted">{s.done ? 'Done' : s.open ? <>{s.n}/{s.total} lessons<span className="sr-only"> passed</span></> : `Quiz at Level ${t.unlock_level}`}</span></span>
                </button>
              </li>
            )
          })}
        </ol>
      </div>
      <Sheet open={!!lt} onClose={() => setLocked(null)} title={lt?.title ?? ''}>
        {lt && <>
          <p>Unlocks at <b>Level {lt.unlock_level}</b>, when {fam.parentName} approves that milestone.</p>
          <p className="muted">You have {Math.min(st.credits, st.z)} of {st.z} credits toward Level {st.done.length + 1}. Tasks and lessons get you there.</p>
          <p className="lbl">What it covers</p>
          <ul className="rows">{mods(lt.id).map((m) => <li key={m.id}><Link className="row-link" to={`/teen/learn/m/${m.id}`}><span className="grow"><b>{m.title}</b><span className="muted one">Read the key points now</span></span><Icon n="chev" size={18} /></Link></li>)}</ul>
        </>}
      </Sheet>
    </TShell>
  )
}

/* ------------------------------------------------------------------ topic */

export function TopicScreen() {
  const { id = '' } = useParams()
  const { fam, passed, mods } = useLearn()
  const back = useBack('/teen/learn')
  const t = fam.topics.find((x) => String(x.id) === id)
  if (fam.loaded && !t) return <Navigate to="/teen/learn" replace />
  if (!t) return <TeenLoading />
  const list = mods(t.id)
  const feature = FEATURE_NAME[t.sort_order]
  return (
    <Flow side="teen" title={t.title} onBack={back}>
      <ul className="tcards">
        {list.map((m) => {
          const p = fam.progress.find((x) => x.module_id === m.id)
          const ok = passed.has(m.id)
          return <li key={m.id}><Link className="tcard" to={`/teen/learn/m/${m.id}`}><span className={`mstat ${ok ? 'ok' : ''}`} aria-hidden="true">{ok ? <Icon n="check" size={18} /> : m.sort_order}</span><span className="grow"><b>{m.title}</b><span className="muted clamp2">{m.minutes} min · {ok ? `Passed ${p?.best_score}/10${p?.credit_status === 'pending' ? ' · credits waiting for approval' : ''}` : p && p.attempts > 0 ? `Best ${p.best_score}/10 · have another go` : `+${m.credits} credits`}</span></span><Icon n="chev" size={18} /></Link></li>
        })}
      </ul>
      {feature && <p className="hint">Finish every lesson in this topic to add {feature} to your garden.</p>}
    </Flow>
  )
}

/* ------------------------------------------------------------------ key-point cards */

export function ModuleCards() {
  const { id = '' } = useParams()
  const { fam, me, isOpen } = useLearn()
  const navigate = useNavigate()
  const m = fam.modules.find((x) => x.id === id)
  const back = useBack(m ? `/teen/learn/topic/${m.topic_id}` : '/teen/learn')
  const [i, setI] = useState(0)
  const ref = useRef<HTMLDivElement>(null)
  const { session } = useAuth()
  if (fam.loaded && (!m || !me)) return <Navigate to="/teen/learn" replace />
  if (!m || !me) return <TeenLoading />
  const n = m.key_points.length
  const open = isOpen(m.topic_id)
  const topic = fam.topics.find((t) => t.id === m.topic_id)
  const saved = hasSaved(session?.user.id ?? '', id)
  const onScroll = () => { const el = ref.current; if (el) setI(Math.round(el.scrollLeft / el.clientWidth)) }
  const to = (k: number) => { const el = ref.current; if (el) el.scrollTo({ left: k * el.clientWidth, behavior: document.documentElement.classList.contains('rm') ? 'auto' : 'smooth' }) }
  const footer = !open
    ? <p className="muted center" style={{ margin: 0 }}>The quiz opens with your Level {topic?.unlock_level} milestone.</p>
    : i >= n - 1 ? <button type="button" className="b pri wide" id="start-quiz" onClick={() => navigate(`/teen/learn/quiz/${id}`)}>{saved ? 'Continue quiz' : 'Start quiz'}</button>
      : <button type="button" className="b pri wide" onClick={() => to(i + 1)}>Next card</button>
  return (
    <Flow side="teen" title={m.title} onBack={back} footer={footer}>
      <LessonPic topic={topic?.id ?? 3} />
      <div className="muted" aria-live="polite">Key points · {i + 1} of {n}{n > 1 && <span className="touch-only"> · swipe</span>}</div>
      <div className="kp" data-tour="lesson-card" ref={ref} onScroll={onScroll} tabIndex={0} role="group" aria-label="Key points. Swipe or use the arrow keys."
        onKeyDown={(e) => { if (e.key === 'ArrowRight') to(Math.min(n - 1, i + 1)); if (e.key === 'ArrowLeft') to(Math.max(0, i - 1)) }}>
        {m.key_points.map((k, j) => <div key={j} className="kpcard" aria-hidden={j !== i}><p>{k}</p></div>)}
      </div>
      <div className="dots" aria-hidden="true">{m.key_points.map((_, j) => <i key={j} className={j === i ? 'on' : ''} />)}</div>
      {open && i < n - 1 && <button type="button" className="more-btn" onClick={() => navigate(`/teen/learn/quiz/${id}`)}>Skip to the quiz</button>}
      <p className="hint">10 questions · pass with {PASS} · +{m.credits} credits the first time</p>
    </Flow>
  )
}

/* ------------------------------------------------------------------ quiz */

interface QuizQuestion { id: string; prompt: string; options: { i: number; text: string }[] }
interface Feedback { right: boolean; why: string }
/** Saved on this phone so "finish later" works. Holds the questions and the teen's picks only — never answers. */
interface QuizState { questions: QuizQuestion[]; at: number; answers: Record<string, number>; fb?: Record<string, Feedback> }
interface Result {
  score: number; out_of: number; passed: boolean; first_pass: boolean
  credit_status: 'none' | 'pending' | 'given' | 'not_yet'; credits: number
  results: { id: string; prompt: string; your_answer: string; right: boolean; correct_answer: string | null }[]
}
const saveKey = (user: string, mod: string) => `quiz:${user}:${mod}`
function loadSaved(key: string): QuizState | null { try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as QuizState) : null } catch { return null } }
function save(key: string, q: QuizState | null) { try { if (q) localStorage.setItem(key, JSON.stringify(q)); else localStorage.removeItem(key) } catch { /* private mode */ } }
const hasSaved = (user: string, mod: string) => !!loadSaved(saveKey(user, mod))

export function QuizScreen() {
  const { id = '' } = useParams()
  const { session } = useAuth()
  const { fam, me, isOpen } = useLearn()
  const navigate = useNavigate()
  const { speak, holdRewards } = useUi()
  // A badge earned meanwhile (e.g. a task approved) never covers a question: it waits for the quiz to end.
  useEffect(() => { holdRewards(true); return () => holdRewards(false) }, [holdRewards])
  const st = useLevel(me?.id ?? '')
  const key = saveKey(session?.user.id ?? '', id)
  const [quiz, setQuiz] = useState<QuizState | null>(() => loadSaved(key))
  const [result, setResult] = useState<(Result & { before: number; level: number; max: number }) | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const m = fam.modules.find((x) => x.id === id)
  const started = useRef(false)

  const start = async () => {
    setError(''); setBusy(true)
    const { data, error: e } = await supabase.rpc('start_quiz', { p_module: id })
    setBusy(false)
    if (e) { setError(errorText(e)); return }
    // The server keeps the attempt: what was already answered comes back, and the quiz opens at the next question.
    const d = data as { questions: QuizQuestion[]; checked?: Record<string, Feedback & { answer: number }> }
    const had = d.checked ?? {}
    const next = d.questions.findIndex((x) => !had[x.id])
    const q: QuizState = {
      questions: d.questions, at: next < 0 ? d.questions.length - 1 : next,
      answers: Object.fromEntries(Object.entries(had).map(([k, v]) => [k, v.answer])), fb: Object.fromEntries(Object.entries(had).map(([k, v]) => [k, { right: v.right, why: v.why }])),
    }
    setResult(null); setQuiz(q); save(key, q)
  }
  // The answers switch off once one is picked, so focus moves on to the next step.
  const answeredNow = quiz ? Object.keys(quiz.fb ?? {}).length : 0
  useEffect(() => { if (answeredNow && document.activeElement === document.body) (document.getElementById('quiz-next') ?? document.getElementById('see-result'))?.focus({ preventScroll: true }) }, [answeredNow])
  useEffect(() => {
    if (started.current || quiz || !m || !me || !isOpen(m.topic_id)) return
    started.current = true
    void start()
  }, [m, me]) // eslint-disable-line react-hooks/exhaustive-deps

  if (fam.loaded && (!m || !me)) return <Navigate to="/teen/learn" replace />
  if (!m || !me) return null
  if (!isOpen(m.topic_id)) return <Navigate to={`/teen/learn/m/${id}`} replace />
  if (result) return <QuizResult m={m} r={result} onRetry={() => { started.current = true; void start() }} busy={busy} />

  const leave = () => navigate(`/teen/learn/m/${id}`, { replace: true })
  if (!quiz) return (
    <Flow side="teen" title={m.title} onBack={leave}>
      {error ? <><p className="err" role="alert">{error}</p><button type="button" className="b pri wide" onClick={start}>Try again</button></> : <p className="loading" role="status">Getting your questions…</p>}
    </Flow>
  )

  const q = quiz.questions[quiz.at]
  const fb = quiz.fb?.[q.id]
  const chosen = quiz.answers[q.id]
  const last = quiz.at === quiz.questions.length - 1
  const set = (next: QuizState) => { setQuiz(next); save(key, next) }
  const pick = async (i: number) => {
    if (fb || busy) return
    setError(''); setBusy(true)
    const { data, error: e } = await supabase.rpc('check_answer', { p_module: id, p_question: q.id, p_option: i })
    setBusy(false)
    if (e) {
      // Another phone finished this attempt, or it was started before an update: get the current one.
      if (/not in this quiz/.test(e.message)) { save(key, null); setQuiz(null); void start(); return }
      setError(errorText(e)); return
    }
    const d = data as { answer: number; right: boolean; why: string }
    set({ ...quiz, answers: { ...quiz.answers, [q.id]: d.answer }, fb: { ...quiz.fb, [q.id]: { right: d.right, why: d.why } } })
  }
  const submit = async () => {
    if (busy) return
    setError(''); setBusy(true)
    const before = Math.min(st.credits, st.z)
    const { data, error: e } = await supabase.rpc('submit_quiz', { p_module: id, p_answers: quiz.answers })
    setBusy(false)
    if (e) {
      // Finished on another phone, and a newer quiz is open there: carry on with that one.
      if (e.hint === 'quiz_over' || /Answer all/.test(e.message)) { save(key, null); setQuiz(null); void fam.reload(); void start(); return }
      setError(errorText(e)); return
    }
    const r = data as Result
    // This screen celebrates the pass itself, so the global reward doesn't repeat it.
    if (r.passed) markCelebrated(session?.user.id ?? '', `mod:${me.id}:${id}`)
    save(key, null); setQuiz(null)
    setResult({ ...r, before, level: st.done.length + 1, max: st.z })
    if (r.passed) speak(r.first_pass && r.credit_status === 'given' ? `You passed with ${r.score} out of 10. Plus ${r.credits} credits.` : `You passed with ${r.score} out of 10.`)
    else speak(`${r.score} out of 10. Not yet. You need ${PASS} to pass.`)
    void fam.reload()
  }
  const answered = Object.keys(quiz.fb ?? {}).length
  return (
    <Flow side="teen" title={q.prompt} step={quiz.at + 1} of={quiz.questions.length} unit="Question"
      onBack={() => (quiz.at > 0 ? set({ ...quiz, at: quiz.at - 1 }) : leave())} onClose={leave}
      footer={!fb ? undefined
        : last ? <button type="button" className="b pri wide" id="see-result" disabled={busy || answered < quiz.questions.length} onClick={submit}>{busy ? 'Checking…' : 'See my score'}</button>
          : <button type="button" className="b pri wide" id="quiz-next" onClick={() => set({ ...quiz, at: quiz.at + 1 })}>Next question</button>}>
      <p className="quiztopic"><Pic n={TOPIC_PIC[m.topic_id] ?? 'topic'} size={36} />{m.title}</p>
      <div className="quiz" role="group" aria-label="Answers">
        {q.options.map((o, j) => {
          const state = !fb ? '' : chosen === o.i ? (fb.right ? 'right' : 'wrong') : 'dim'
          return <button key={o.i} type="button" className={`qopt ${state}`} disabled={!!fb || busy} aria-pressed={chosen === o.i} onClick={() => pick(o.i)}><span className="ql" aria-hidden="true">{'ABCD'[j]}</span><span className="grow">{o.text}</span>{state === 'right' && <Icon n="check" size={20} />}</button>
        })}
      </div>
      {!fb && <p className="hint">Pick an answer. Your progress is saved.</p>}
      <div aria-live="polite">
        {fb && <div className={`feedback ${fb.right ? 'ok' : 'no'}`} id="quiz-feedback"><b>{fb.right ? 'Right!' : 'Not quite.'}</b><p>{fb.why}</p></div>}
      </div>
      {error && <p className="err" role="alert">{error}</p>}
    </Flow>
  )
}

function QuizResult({ m, r, onRetry, busy }: { m: Module; r: Result & { before: number; level: number; max: number }; onRetry: () => void; busy: boolean }) {
  const { parentName, progress } = useFamily()
  const p = progress.find((x) => x.module_id === m.id)
  const navigate = useNavigate()
  const [review, setReview] = useState(false)
  const { holdRewards } = useUi()
  // This screen is the celebration: badges and other rewards show once the teen moves on.
  useEffect(() => { holdRewards(true); return () => holdRewards(false) }, [holdRewards])
  const gave = r.passed && r.first_pass && r.credit_status === 'given'
  const after = Math.min(r.before + (gave ? r.credits : 0), r.max)
  return (
    <Flow side="teen" title={r.passed ? 'You passed!' : 'Not yet'} onBack={() => navigate(`/teen/learn/topic/${m.topic_id}`, { replace: true })}
      footer={r.passed ? <button type="button" className="b pri wide" onClick={() => navigate('/teen/learn', { replace: true })}>Back to Learn</button>
        : <button type="button" className="b pri wide" disabled={busy} onClick={onRetry}>{busy ? 'Getting questions…' : 'Try again'}</button>}>
      <div className={`done-hero ${r.passed ? 'celebrate' : ''}`} id="quiz-result">
        {r.passed && <Confetti />}
        <div className="score" aria-label={`${r.score} out of ${r.out_of}`}><b>{r.score}</b><span>/ {r.out_of}</span></div>
        <p className="muted" style={{ marginTop: 0 }}>{m.title}</p>
        {r.passed ? (
          gave ? <>
            <p className="lead-big">+{r.credits} credits</p>
            <MovingRing from={r.before} to={after} max={r.max} level={r.level} size={110} />
          </> : r.first_pass && r.credit_status === 'pending' ? <p className="muted">Your {p?.credits ?? m.credits} credits are waiting for {parentName} to approve.</p>
            : <p className="muted">Credits come with the first pass only. Nice work!</p>
        ) : <p className="muted">You need {PASS} to pass. Nothing is lost. You can try again now, with new questions.</p>}
      </div>
      {r.passed && m.talk && <section className="card talk" id="talk"><div className="lbl">Talk about it with {parentName}</div><p style={{ margin: '4px 0 0' }}>{m.talk}</p></section>}
      <button type="button" className="more-btn" aria-expanded={review} onClick={() => setReview(!review)}>{review ? 'Hide your answers' : 'See your answers'}</button>
      {review && (
        <ul className="rows card">
          {r.results.map((x) => (
            <li key={x.id} className="row-static" style={{ alignItems: 'flex-start' }}>
              <span className={x.right ? 'up' : 'down'} aria-label={x.right ? 'Right' : 'Not right'}>{x.right ? '✓' : '✕'}</span>
              <span className="grow"><b className="norm">{x.prompt}</b><span className="muted">{x.right ? `Your answer: ${x.your_answer}` : x.correct_answer ? `Answer: ${x.correct_answer} · yours: ${x.your_answer}` : `Yours: ${x.your_answer} · check the key points`}</span></span>
            </li>
          ))}
        </ul>
      )}
      {!r.passed && <p className="hint">{plural(r.results.filter((x) => x.right).length, 'answer')} right this time.</p>}
    </Flow>
  )
}
