// Stage 16: the parent's Learn tab. Take the lesson your teen is up to, see what they sent you to talk
// about, and three short guides.
import { useEffect } from 'react'
import './course.css'
import { Link, Navigate, useParams } from '../../lib/router'
import { useFamily, type Talk } from '../../lib/familyData'
import { supabase } from '../../lib/supabase'
import { Flow, Icon, RowsLoading, useBack } from '../../components/rd'
import { Pic } from '../../art/Art'
import { TALK } from '../../courses/talk'
import { stepById } from '../../courses/index'
import { GUIDES, guideById, minutes } from '../../courses/guides'
import { questionById } from '../../courses/questions'
import { PShell, TeenBar, useTeen } from '../p/common'
import { AskLink, CourseList, StillCard } from './Learn'
import { useLearner, useTeenLearning } from './common'

/** A lesson's own question, as the parent meets it. */
export function askLine(lesson: string): { lead: boolean; text: string } | null {
  const t = TALK[lesson]
  if (!t) return null
  const m = /^Ask a parent: (.)(.*)$/s.exec(t)
  return m ? { lead: true, text: m[1].toUpperCase() + m[2] } : { lead: false, text: t }
}

export default function ParentLearn() {
  const me = useLearner()
  const fam = useFamily()
  const teen = useTeen()
  const theirs = useTeenLearning(teen)
  if (!teen) return (
    <PShell title="Learn">
      {!fam.loaded ? <RowsLoading /> : <>
        <section className="nextcard"><p className="kick">Six courses</p><h2>The lessons your teen will take</h2><p>From a first budget to working out what a business is worth. You can take every one of them yourself.</p><Link className="go" to="/parent/learn/l/c1-where" id="learn-next">Try the first lesson</Link></section>
        <CourseList me={me} heading="Six courses, each harder than the last" />
        <Guides /><AskLink me={me} /></>}
    </PShell>
  )
  const { next, now, finished } = theirs, going = theirs.courses.filter((c) => !c.done && c.passed > 0).length
  const mine = !!next && me.learning.passed.has(next.id)
  // The question from the last lesson they passed is ready to talk about; before that, the one coming up.
  const last = [...fam.progress].filter((p) => p.teen_id === teen.id && p.passed_at && TALK[p.module_id]).sort((a, b) => b.passed_at!.localeCompare(a.passed_at!))[0]
  const dinner = last?.module_id ?? next?.id ?? '', ask = askLine(dinner)
  const talks = fam.talks.filter((t) => t.teen_id === teen.id).slice(0, 4)
  return (
    <PShell title={`Learn with ${teen.nickname}`}>
      <TeenBar teen={teen} plain />
      {!me.loaded ? <RowsLoading /> : <>
        {next ? (
          <section className="nextcard" aria-labelledby="next-h">
            <p className="kick">{teen.nickname}’s next lesson</p>
            <h2 id="next-h">{next.title}</h2>
            <p>{next.blurb}.{mine ? ' You’ve done this one.' : ` Guess before ${teen.nickname} does.`}</p>
            <Link className="go" id="learn-next" to={`/parent/learn/l/${next.id}`}>{mine ? 'Do it again' : `Do the same lesson, ${next.minutes} min`}</Link>
          </section>
        ) : <section className="nextcard"><p className="kick">All six courses</p><h2>{teen.nickname} has finished every one</h2><p>Ask for the hardest question in the last course.</p></section>}
        {talks.length > 0 && <TalkList talks={talks} name={teen.nickname} />}
        {ask && (
          <section className="card dinner" id="dinner">
            <h2>Ask at dinner</h2>
            <p className="qt">{ask.lead ? `“${ask.text}”` : ask.text}</p>
            <p className="muted">{ask.lead ? `${teen.nickname}’s lesson ends with this question for you. Then let them explain “${stepById(dinner)!.title}” to you.` : `${teen.nickname}’s lesson, “${stepById(dinner)!.title}”, ends with this.`}</p>
          </section>
        )}
        <section className="card" id="teen-courses">
          <h2>{teen.nickname}’s courses</h2>
          <div className="six" role="img" aria-label={`${finished} of 6 courses finished${going ? `, ${going} under way` : ''}`}>{theirs.courses.map((c) => <i key={c.n}><b style={{ width: `${c.done ? 100 : (c.passed / c.total) * 100}%` }} /></i>)}</div>
          <p>{finished === 6 ? 'All six finished.' : [finished ? `${finished} finished` : '', going ? `${going} under way` : '', `${6 - finished - going} to come`].filter(Boolean).join(', ') + '. Each is harder than the last.'}{now ? ` Now: ${now.title}.` : ''}</p>
          <Link className="b wide" to={`/parent/learn/course/${now?.n ?? 1}`} id="see-course">See {now ? `course ${now.n}` : 'the courses'}</Link>
        </section>
        <Guides />
        <StillCard me={me} />
        <CourseList me={me} heading="Your own lessons" />
        <AskLink me={me} />
      </>}
    </PShell>
  )
}
/** What a teen sent: a lesson in their own words, or a question. */
function TalkList({ talks, name }: { talks: Talk[]; name: string }) {
  const { reload } = useFamily()
  const fresh = talks.filter((t) => !t.seen_at).map((t) => t.id).join()
  useEffect(() => {
    if (!fresh) return
    const t = window.setTimeout(() => { void Promise.all(fresh.split(',').map((id) => supabase.rpc('talk_seen', { p_id: id }))).then(() => reload()) }, 4000)
    return () => clearTimeout(t)
  }, [fresh, reload])
  return (
    <section className="card" id="talks">
      <h2>From {name}</h2>
      <ul className="talks">{talks.map((t) => {
        const q = t.kind === 'question' ? questionById(t.ref) : undefined
        return <li key={t.id}>{!t.seen_at && <span className="newdot">New</span>}{t.kind === 'explain' ? <><p>“{t.body}”</p><small>About “{t.title}”</small></> : <><p>“{t.title}”</p><small>{q ? <Link to={`/parent/learn/ask/${q.id}`}>Read what {name} read</Link> : 'We don’t have an answer to this one. It’s yours.'}</small></>}</li>
      })}</ul>
    </section>
  )
}
function Guides() {
  return (
    <>
      <h2 className="sec">Short guides for parents</h2>
      <ul className="rows card" id="guides">{GUIDES.map((g) => <li key={g.id}><Link className="row-link" to={`/parent/learn/guide/${g.id}`}><span className="grow"><b className="norm">{g.title}</b><span className="muted one">{minutes(g)} {minutes(g) === 1 ? 'minute' : 'minutes'}</span></span><Icon n="chev" size={18} /></Link></li>)}</ul>
    </>
  )
}
export function GuidePage() {
  const { id } = useParams()
  const back = useBack('/parent/learn')
  const g = guideById(id)
  if (!g) return <Navigate to="/parent/learn" replace />
  const s = stepById(g.lesson)!
  return (
    <Flow side="parent" title={g.title} onBack={back}>
      <p className="lead-in">{g.lead}</p>
      <article className="guide">{g.parts.map((x) => <section key={x.h}><h2>{x.h}</h2>{x.p?.map((p) => <p key={p}>{p}</p>)}{x.li && <ul>{x.li.map((l) => <li key={l}>{l}</li>)}</ul>}</section>)}</article>
      <Link className="row-link card" to={`/parent/learn/l/${s.id}`}><Pic n="lesson" size={40} /><span className="grow"><b>Lesson: {s.title}</b><span className="muted one">The one your teen takes, {s.minutes} minutes</span></span><Icon n="chev" size={18} /></Link>
      <p className="hint">General information only, not financial advice.</p>
    </Flow>
  )
}
