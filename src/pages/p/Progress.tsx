// How one teen is going, for a parent to read: what they did, week by week, what they have learned and
// what they said about it. Only facts, and nothing here asks a parent to do anything.
import { useEffect } from 'react'
import './home.css'
import { Link, Navigate } from '../../lib/router'
import { useFamily, type Talk, type TeenLite } from '../../lib/familyData'
import { supabase } from '../../lib/supabase'
import { rpc, useCached } from '../../lib/cache'
import { auDate, creditWeeks, levelLine, sydDay, teenLevel, type Earned } from '../../lib/stats'
import { useInvest } from '../../lib/investData'
import { Flow, Icon, LoadProblem, RowsLoading, useBack, useMore } from '../../components/rd'
import { isScenario, lessonTitle, outOf } from '../../courses/index'
import { questionById } from '../../courses/questions'
import { useTeenLearning } from '../learn/common'
import { TeenBar, useTeen } from './common'

interface Journey { credits: Earned[]; totals: { tasks: number; lessons: number; shoutouts: number } }

function Weeks({ weeks }: { weeks: { from: string; n: number }[] }) {
  const max = Math.max(...weeks.map((w) => w.n), 1)
  return (
    <ol className="weeks">
      {weeks.map((w, i) => {
        const name = i === weeks.length - 1 ? 'This week' : auDate(w.from)
        return <li key={w.from} className={i === weeks.length - 1 ? 'now' : ''}><b>{w.n}<span className="sr-only"> credits</span></b><i aria-hidden="true" style={{ height: `${Math.max(3, (w.n / max) * 96)}px` }} /><small>{name}</small></li>
      })}
    </ol>
  )
}

/** What a teen sent: a lesson in their own words, or a question. */
export function Talks({ talks, name }: { talks: Talk[]; name: string }) {
  return (
    <ul className="talks">{talks.map((t) => {
      const q = t.kind === 'question' ? questionById(t.ref) : undefined
      return <li key={t.id}>{!t.seen_at && <span className="newdot">New</span>}<p>“{t.kind === 'explain' ? t.body : t.title}”</p><small>{t.kind === 'explain' ? `${name}, about “${t.title}”` : q ? <Link to={`/parent/help/ask/${q.id}`}>Read what {name} read</Link> : `${name} asked this. We don’t have a written answer to it.`}</small></li>
    })}</ul>
  )
}
/** Once they have been on the screen for a moment, they aren't new any more. */
export function useSeen(talks: Talk[]) {
  const { reload } = useFamily()
  const fresh = talks.filter((t) => !t.seen_at).map((t) => t.id).join()
  useEffect(() => {
    if (!fresh) return
    const t = window.setTimeout(() => { void Promise.all(fresh.split(',').map((id) => supabase.rpc('talk_seen', { p_id: id }))).then(() => reload()) }, 4000)
    return () => clearTimeout(t)
  }, [fresh, reload])
}

function Body({ teen }: { teen: TeenLite }) {
  const fam = useFamily()
  const inv = useInvest()
  const nm = teen.nickname
  const stamp = `${fam.ledger[0]?.id ?? ''}:${fam.progress.length}:${fam.submissions[0]?.decided_at ?? ''}`
  const { data, error } = useCached(`journey:${teen.id}:${stamp}`, () => rpc<Journey>('journey', { p_teen: teen.id }))
  const learn = useTeenLearning(teen)
  const st = teenLevel(teen.id, fam.balances[teen.id] ?? 0, inv.plans, inv.milestones)
  const passed = fam.progress.filter((p) => p.teen_id === teen.id && p.passed_at && !isScenario(p.module_id)).sort((a, b) => b.passed_at!.localeCompare(a.passed_at!))
  const [lessons, moreLessons] = useMore(passed), [said, moreSaid] = useMore(fam.talks.filter((t) => t.teen_id === teen.id), 3)
  useSeen(said)
  const can = learn.courses.filter((c) => c.done).reverse()
  // A copied family (the demo) has a history that is older than its record of the teen.
  const since = [sydDay(teen.created_at), ...(data?.credits.slice(0, 1).map((c) => c.date) ?? []), ...passed.slice(-1).map((p) => sydDay(p.passed_at!))].sort()[0]
  const weeks = data ? creditWeeks(data.credits, since) : []
  return (
    <>
      {error ? <LoadProblem retry={fam.reload} /> : !data ? <RowsLoading rows={2} /> : <>
        <dl className="stats4" id="going-totals">
          {([[data.credits.length ? data.credits[data.credits.length - 1].added : 0, 'credits earned'], [data.totals.tasks, data.totals.tasks === 1 ? 'task approved' : 'tasks approved'], [data.totals.lessons, data.totals.lessons === 1 ? 'lesson passed' : 'lessons passed'], [data.totals.shoutouts, data.totals.shoutouts === 1 ? 'shout-out rewarded' : 'shout-outs rewarded']] as const).map(([n, w]) => <div key={w}><dt>{w}</dt><dd>{n}</dd></div>)}
        </dl>
        <p className="hint" style={{ marginTop: 0 }}>Since {auDate(since)}. {levelLine(st).replace(/Milestone (?=\d)/g, 'Milestone\u00a0')}.</p>
        {weeks.length > 1 && <section className="card" aria-labelledby="wk-h" id="going-weeks"><h2 className="h3" id="wk-h">Credits earned each week</h2><Weeks weeks={weeks} /></section>}
      </>}
      {said.length > 0 && <section className="card" id="talks"><h2 className="h3">In {nm}’s own words</h2><Talks talks={said} name={nm} />{moreSaid}</section>}
      <h2 className="sec">What {nm} has learned</h2>
      {passed.length ? <>
        {can.length > 0 && <section className="card" id="going-can"><h3 className="h3">{nm} can now</h3><ul className="cans">{can.map((c) => <li key={c.n}><Icon n="check" size={18} /><span>{c.can.charAt(0).toLowerCase() + c.can.slice(1)}</span></li>)}</ul></section>}
        <ul className="rows card" id="going-lessons">{lessons.map((p) => <li key={p.module_id} className="row-static"><span className="grow"><b className="norm">{lessonTitle(p.module_id)}</b><span className="muted one">{auDate(sydDay(p.passed_at!))}</span></span><span className="num"><b>{p.best_score} of {outOf(p.module_id)}</b></span></li>)}</ul>
        {moreLessons}
      </> : <p className="hint">Nothing yet. A lesson takes about ten minutes, and passing one shows up here.</p>}
      {learn.next && <p className="hint" id="going-next">Up next for {nm}: {learn.next.title}.</p>}
    </>
  )
}

export default function Progress() {
  const fam = useFamily()
  const inv = useInvest()
  const teen = useTeen()
  const back = useBack('/parent')
  if (fam.loaded && !teen) return <Navigate to="/parent" replace />
  return (
    <Flow side="parent" title={teen ? `How ${teen.nickname} is going` : 'How your teen is going'} onBack={back}>
      {/* The teen's name is known from the last visit, before anything about them is: wait for the family too. */}
      {!teen || !fam.loaded || inv.loading ? (inv.error && !inv.loaded ? <LoadProblem retry={inv.reload} /> : <RowsLoading rows={4} />) : <>
        {fam.teens.length > 1 && <TeenBar teen={teen} plain />}
        <Body teen={teen} key={teen.id} />
      </>}
    </Flow>
  )
}
