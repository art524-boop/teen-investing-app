// The cards a parent says yes or "Not yet" on: a finished task and a passed lesson. Used by the Tasks
// tab and, for the first thing waiting, by Home.
import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { useFamily, type Progress, type Submission, type TeenLite } from '../../lib/familyData'
import { auDate, plural, sydDay } from '../../lib/stats'
import { lessonTitle, outOf } from '../../courses/index'
import { Avatar, Coin, Icon, useUi } from '../../components/rd'

// Quick reasons from v6 (weekly wording: tasks repeat weekly here).
export const TASK_REASONS = ['Nearly there, finish it off', "Let's chat about it", 'Have another go this week']
export const SHOUT_REASONS = ['Thanks for telling me. Not this time, but keep it up.', "Let's chat about it"]
export const MODULE_REASONS = ["Let's go over it together first", 'Explain it to me, then have another go']

export const ago = (iso: string) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} h ago`
  const d = Math.round(h / 24)
  return d === 1 ? 'yesterday' : d < 7 ? `${d} days ago` : auDate(sydDay(iso))
}

/** Run a decision; on success a toast (screen readers hear it too) and a refresh. */
export function useDecide() {
  const { reload } = useFamily()
  const { say } = useUi()
  const [busy, setBusy] = useState<string | null>(null)
  const run = async (id: string, fn: string, args: Record<string, unknown>, done: string) => {
    if (busy) return false
    setBusy(id)
    const { error } = await supabase.rpc(fn, args)
    setBusy(null)
    if (error) { say(errorText(error)); return false }
    say(done)
    await reload()
    return true
  }
  return { busy, run }
}

export function useTeenName() {
  const fam = useFamily()
  return (id: string): [string, TeenLite | undefined] => { const t = fam.teens.find((x) => x.id === id); return [t?.nickname ?? 'your teen', t] }
}

export function From({ teen, what, at }: { teen: TeenLite | undefined; what: string; at: string }) {
  return <div className="from">{teen && <Avatar avatar={teen.avatar} size={24} />}<span className="muted">{what} · {teen?.nickname ?? 'Your teen'} · {ago(at)}</span></div>
}

export function Reasons({ reasons, name, busy, onPick, onCancel }: { reasons: string[]; name: string; busy: boolean; onPick: (r: string) => void; onCancel: () => void }) {
  const [own, setOwn] = useState('')
  return (
    <div className="reasons">
      <div className="lbl">Pick a kind reason {name} will see:</div>
      {reasons.map((r) => <button key={r} type="button" className="b sm" disabled={busy} onClick={() => onPick(r)}>{r}</button>)}
      <label className="fld"><span>Or write your own</span><input value={own} maxLength={200} onChange={(e) => setOwn(e.target.value)} /></label>
      <div className="two">
        <button type="button" className="b sm ghost" onClick={onCancel}>Cancel</button>
        <button type="button" className="b sm" disabled={busy || !own.trim()} onClick={() => onPick(own.trim())}>Send</button>
      </div>
    </div>
  )
}

/** `home`: the one thing at the top of Home, said in full. */
export function TaskCard({ sub, home }: { sub: Submission; home?: boolean }) {
  const fam = useFamily()
  const nameOf = useTeenName()
  const { busy, run } = useDecide()
  const [asking, setAsking] = useState(false)
  const task = fam.tasks.find((t) => t.id === sub.task_id)
  const [name, teen] = nameOf(sub.teen_id)
  const credits = task?.credits ?? 0
  return (
    <article className={`card task-card${home ? ' first-up' : ''}`}>
      {home ? <><div className="wait-l">Waiting for you</div><h2>{task?.title ?? 'Task'}</h2><p>{name} finished this task. It’s worth {plural(credits, 'credit')}.</p></> : <>
        <From teen={teen} what="Task" at={sub.submitted_at} />
        <div className="row"><b>{task?.title ?? 'Task'}</b><Coin n={credits} /></div></>}
      {task?.proof_type === 'check-in' && <div className="muted small">You said you'd check this one in person.</div>}
      {sub.note && <p className="quote">“{sub.note}”</p>}
      {asking ? (
        <Reasons reasons={TASK_REASONS} name={name} busy={!!busy} onCancel={() => setAsking(false)}
          onPick={(r) => void run(sub.id, 'decide_submission', { p_id: sub.id, p_decision: 'not_yet', p_reason: r }, `Sent back kindly. ${name} can try again.`)} />
      ) : (
        <div className="acts">
          <button type="button" className="b ok" disabled={!!busy} onClick={() => void run(sub.id, 'decide_submission', { p_id: sub.id, p_decision: 'approve' }, `+${credits} credits sent to ${name}`)}>
            <Icon n="check" size={18} />{busy ? 'Saving…' : `Approve +${credits}`}
          </button>
          <button type="button" className="b" disabled={!!busy} onClick={() => setAsking(true)}>Not yet</button>
        </div>
      )}
    </article>
  )
}

export function LessonCard({ prog, home }: { prog: Progress; home?: boolean }) {
  const { lessonCredits } = useFamily()
  const nameOf = useTeenName()
  const { busy, run } = useDecide()
  const [asking, setAsking] = useState(false)
  const [name, teen] = nameOf(prog.teen_id)
  const credits = prog.credits ?? lessonCredits
  const id = `${prog.teen_id}-${prog.module_id}`
  const args = { p_teen: prog.teen_id, p_module: prog.module_id }
  return (
    <article className={`card task-card${home ? ' first-up' : ''}`}>
      {home ? <><div className="wait-l">Waiting for you</div><h2>{lessonTitle(prog.module_id)}</h2><p>{name} passed this lesson with {prog.best_score} of {outOf(prog.module_id)}. It’s worth {plural(credits, 'credit')}.</p></> : <>
        <From teen={teen} what="Lesson passed" at={prog.updated_at} />
        <div className="row"><b>{lessonTitle(prog.module_id)}</b><Coin n={credits} /></div>
        <div className="muted small">Passed with {prog.best_score} of {outOf(prog.module_id)}</div></>}
      {asking ? (
        <Reasons reasons={MODULE_REASONS} name={name} busy={!!busy} onCancel={() => setAsking(false)}
          onPick={(r) => void run(id, 'decide_module_credit', { ...args, p_decision: 'not_yet', p_reason: r }, `Sent back kindly. ${name} can pass it again to ask again.`)} />
      ) : (
        <div className="acts">
          <button type="button" className="b ok" disabled={!!busy} onClick={() => void run(id, 'decide_module_credit', { ...args, p_decision: 'approve' }, `+${credits} credits sent to ${name}`)}><Icon n="check" size={18} />Approve +{credits}</button>
          <button type="button" className="b" disabled={!!busy} onClick={() => setAsking(true)}>Not yet</button>
        </div>
      )}
    </article>
  )
}

