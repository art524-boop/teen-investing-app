import { useEffect, useLayoutEffect, useState } from 'react'
import { tourEvent } from '../../tour/store'
import { Link, useNavigate, useParams, useSearchParams } from '../../lib/router'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { PROOF_LABEL, useFamily, type Idea, type Module, type Progress, type Proof, type Shoutout, type Submission, type Task, type TeenLite } from '../../lib/familyData'
import { auDate, dueWords, sydDay, plural } from '../../lib/stats'
import { Avatar, Coin, Empty, Flow, Icon, Segments, Sheet, useBack, useMore, useUi } from '../../components/rd'
import { PShell, TeenBar, useLevelsWaiting, useTeen } from './common'
import { whole } from '../../lib/invest'
import { Spinner } from '../../components/ui'

// Quick reasons from v6 (weekly wording: tasks repeat weekly here).
const TASK_REASONS = ['Nearly there, finish it off', "Let's chat about it", 'Have another go this week']
const SHOUT_REASONS = ['Thanks for telling me. Not this time, but keep it up.', "Let's chat about it"]
const MODULE_REASONS = ["Let's go over it together first", 'Read the key points again with me']

const ago = (iso: string) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} h ago`
  const d = Math.round(h / 24)
  return d === 1 ? 'yesterday' : d < 7 ? `${d} days ago` : auDate(sydDay(iso))
}

/** Run a decision; on success a toast (screen readers hear it too) and a refresh. */
function useDecide() {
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

type Seg = 'approve' | 'tasks' | 'ideas'

export default function ParentTasks() {
  const fam = useFamily()
  const [params, setParams] = useSearchParams()
  const approveN = fam.submissions.filter((x) => x.decision === 'pending').length + fam.progress.filter((p) => p.credit_status === 'pending').length
  const lv = useLevelsWaiting().length
  // Nothing to approve: open on the tasks themselves, and say so.
  const clear = !fam.loading && !approveN && !lv
  const seg = (['approve', 'tasks', 'ideas'].includes(params.get('s') ?? '') ? params.get('s') : clear ? 'tasks' : 'approve') as Seg
  const ideasN = fam.ideas.filter((x) => x.status === 'pending').length + fam.shoutouts.filter((x) => x.status === 'pending').length
  return (
    <PShell title="Tasks">
      <Segments label="Task lists" value={seg} onChange={(v) => setParams(new URLSearchParams({ s: v }), { replace: true })} items={[
        { v: 'approve', label: 'Approve', badge: approveN },
        { v: 'tasks', label: 'Tasks' },
        { v: 'ideas', label: 'Ideas', badge: ideasN },
      ]} />
      <div role="tabpanel" aria-label={seg === 'approve' ? 'Approve' : seg === 'tasks' ? 'Tasks' : 'Ideas and shout-outs'}>
        {seg === 'approve' && <ToApprove />}
        {seg === 'tasks' && <>{clear && !params.get('s') && <Caught />}<TaskList title="Open tasks" /></>}
        {seg === 'ideas' && <IdeasShouts />}
      </div>
      <Link className="more-btn" to="/parent/tasks/history" id="tasks-history">Full history</Link>
    </PShell>
  )
}

/* ------------------------------------------------------------------ Approve */

const Caught = () => <div className="caught" role="status"><Icon n="check" size={20} /><span><b>All caught up</b><span className="muted one">When your teen marks a task done, it waits under Approve.</span></span></div>

type Item = { kind: 'task'; at: string; sub: Submission } | { kind: 'module'; at: string; prog: Progress }

function ToApprove() {
  const fam = useFamily()
  const items: Item[] = [
    ...fam.submissions.filter((s) => s.decision === 'pending').map((sub): Item => ({ kind: 'task', at: sub.submitted_at, sub })),
    ...fam.progress.filter((p) => p.credit_status === 'pending').map((prog): Item => ({ kind: 'module', at: prog.updated_at, prog })),
  ].sort((a, b) => a.at.localeCompare(b.at))
  const lv = useLevelsWaiting()
  const [list, more] = useMore(items)
  if (fam.loading) return <Spinner />
  const levels = lv.map((l) => (
    <Link key={l.teen.id} className="card row-link gold levelcard" to={`/parent/invest/milestone?teen=${l.teen.id}`}><span className="ri"><Icon n="star" size={20} /></span><span className="grow"><b>{l.teen.nickname} reached Level {l.level}</b><span className="muted one">Review it, then {whole(l.amount)} is invested</span></span><Icon n="chev" size={18} /></Link>
  ))
  if (!items.length && levels.length) return <>{levels}</>
  if (!items.length) return <Caught />
  const subs = items.flatMap((it) => (it.kind === 'task' ? [it.sub] : []))
  return (
    <>
      {levels}
      {subs.length >= 2 && <ApproveAll subs={subs} />}
      {list.map((it) => it.kind === 'task'
        ? <TaskCard key={it.sub.id} sub={it.sub} />
        : <ModuleCard key={`${it.prog.teen_id}-${it.prog.module_id}`} prog={it.prog} module={fam.modules.find((m) => m.id === it.prog.module_id)} />)}
      {more}
      <p className="hint">“Not yet” never costs your teen anything. They see your reason and can try again.</p>
    </>
  )
}

/** Stage 13: approve every waiting task in one go. The sheet lists exactly what will be approved
 *  and the total; only those submissions are sent (approve_all takes their ids), so nothing that
 *  arrives while the sheet is open is approved by surprise. Learning credits stay one by one. */
function ApproveAll({ subs }: { subs: Submission[] }) {
  const fam = useFamily()
  const nameOf = useTeenName()
  const { say } = useUi()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [picked, setPicked] = useState<Submission[]>([])
  const creditsOf = (s: Submission) => fam.tasks.find((t) => t.id === s.task_id)?.credits ?? 0
  const total = subs.reduce((a, s) => a + creditsOf(s), 0)
  const pickedTotal = picked.reduce((a, s) => a + creditsOf(s), 0)
  const go = async () => {
    if (busy) return
    setBusy(true)
    const { data, error } = await supabase.rpc('approve_all', { p_ids: picked.map((s) => s.id) })
    setBusy(false)
    if (error) { say(errorText(error)); return }
    const r = (data ?? {}) as { approved?: number; credits?: number }
    setOpen(false)
    say(r.approved ? `Approved ${r.approved} ${r.approved === 1 ? 'task' : 'tasks'} · +${r.credits ?? 0} credits sent` : 'These were already approved')
    await fam.reload()
  }
  return (
    <>
      <div className="card approve-all">
        <span className="grow">{subs.length} tasks waiting · <b>+{total} credits</b></span>
        <button type="button" className="b ok" id="approve-all" onClick={() => { setPicked(subs); setOpen(true) }}><Icon n="check" size={18} />Approve all</button>
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title={`Approve ${picked.length} tasks?`}>
        <ul className="rows approve-list">
          {picked.map((s) => {
            const [name, teen] = nameOf(s.teen_id)
            const t = fam.tasks.find((x) => x.id === s.task_id)
            return <li key={s.id} className="row-static">{teen && <Avatar avatar={teen.avatar} size={24} />}<span className="grow">{t?.title ?? 'Task'}{fam.teens.length > 1 && <span className="muted one">{name}</span>}</span><Coin n={creditsOf(s)} /></li>
          })}
        </ul>
        <div className="row total-row"><span>Total</span><b>+{pickedTotal} credits</b></div>
        <p className="hint">Credits are points, not money. Each approval goes in the audit log.</p>
        <button type="button" className="b pri wide" id="approve-all-go" data-net disabled={busy} onClick={() => void go()}>{busy ? 'Approving…' : `Approve all · +${pickedTotal} credits`}</button>
        <button type="button" className="b ghost wide" onClick={() => setOpen(false)}>Cancel</button>
      </Sheet>
    </>
  )
}

function useTeenName() {
  const fam = useFamily()
  return (id: string): [string, TeenLite | undefined] => { const t = fam.teens.find((x) => x.id === id); return [t?.nickname ?? 'your teen', t] }
}

function From({ teen, what, at }: { teen: TeenLite | undefined; what: string; at: string }) {
  return <div className="from">{teen && <Avatar avatar={teen.avatar} size={24} />}<span className="muted">{what} · {teen?.nickname ?? 'Your teen'} · {ago(at)}</span></div>
}

function Reasons({ reasons, name, busy, onPick, onCancel }: { reasons: string[]; name: string; busy: boolean; onPick: (r: string) => void; onCancel: () => void }) {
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

function TaskCard({ sub }: { sub: Submission }) {
  const fam = useFamily()
  const nameOf = useTeenName()
  const { busy, run } = useDecide()
  const [asking, setAsking] = useState(false)
  const task = fam.tasks.find((t) => t.id === sub.task_id)
  const [name, teen] = nameOf(sub.teen_id)
  const credits = task?.credits ?? 0
  return (
    <article className="card task-card">
      <From teen={teen} what="Task" at={sub.submitted_at} />
      <div className="row"><b>{task?.title ?? 'Task'}</b><Coin n={credits} /></div>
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

function ModuleCard({ prog, module }: { prog: Progress; module: Module | undefined }) {
  const nameOf = useTeenName()
  const { busy, run } = useDecide()
  const [asking, setAsking] = useState(false)
  const [name, teen] = nameOf(prog.teen_id)
  const credits = prog.credits ?? module?.credits ?? 3
  const id = `${prog.teen_id}-${prog.module_id}`
  const args = { p_teen: prog.teen_id, p_module: prog.module_id }
  return (
    <article className="card task-card">
      <From teen={teen} what="Lesson passed" at={prog.updated_at} />
      <div className="row"><b>{module?.title ?? 'Lesson'}</b><Coin n={credits} /></div>
      <div className="muted small">Passed with {prog.best_score}/10</div>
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

/* ------------------------------------------------------------------ Tasks list */

export const statusWord = (t: Task) => (t.status === 'submitted' ? 'waiting for you' : t.status === 'done' ? (t.repeats === 'weekly' ? 'done this week' : 'done') : t.status === 'archived' ? 'archived' : 'to do')

function TaskList({ title = 'Tasks' }: { title?: string }) {
  const fam = useFamily()
  const teen = useTeen()
  const [showArchived, setShowArchived] = useState(false)
  // Newest first, so a task just added is at the top (not behind "Show more").
  const mine = fam.tasks.filter((t) => !teen || t.teen_id === teen.id).sort((a, b) => b.created_at.localeCompare(a.created_at))
  const live = mine.filter((t) => t.status !== 'archived')
  const archived = mine.filter((t) => t.status === 'archived')
  const [list, more] = useMore(live)
  if (!teen) return <Empty icon="party" title="Add your teen first" action={<Link className="b pri wide" to="/parent/add-teen">Add a teen</Link>} />
  return (
    <>
      <div className="row listhead"><h2 className="sec" tabIndex={-1}>{title}</h2><Link className="b pri sm" to="/parent/tasks/new"><Icon n="plus" size={18} />Add task</Link></div>
      {fam.teens.length > 1 && <TeenBar teen={teen} />}
      {live.length ? (
        <ul className="rows card taskgrid" style={{ marginTop: 12 }}>
          {list.map((t) => (
            <li key={t.id}><Link className="row-link" to={`/parent/tasks/${t.id}`}>
              <span className="grow"><b>{t.title}</b><span className="muted one">{plural(t.credits, 'credit')} · {t.repeats === 'weekly' ? 'weekly' : 'one-off'} · {statusWord(t)}{t.due_date ? ` · due ${auDate(t.due_date)}` : ''}</span></span>
              <Coin n={t.credits} /><Icon n="chev" size={18} />
            </Link></li>
          ))}
        </ul>
      ) : <Empty icon="notes" title="No tasks yet" text={`Tasks are jobs ${teen.nickname} does to earn credits toward a milestone. Add the first one, or start from a template.`} action={<Link className="b pri wide" to="/parent/tasks/new">Add a first task</Link>} />}
      {more}
      {archived.length > 0 && <button type="button" className="more-btn" aria-expanded={showArchived} onClick={() => setShowArchived(!showArchived)}>{showArchived ? 'Hide archived' : `Archived (${archived.length})`}</button>}
      {showArchived && (
        <ul className="rows card">
          {archived.map((t) => <li key={t.id}><Link className="row-link" to={`/parent/tasks/${t.id}`}><span className="grow"><b>{t.title}</b><span className="muted one">Archived</span></span><Coin n={t.credits} /><Icon n="chev" size={18} /></Link></li>)}
        </ul>
      )}
    </>
  )
}

/* ------------------------------------------------------------------ Ideas and shout-outs */

function IdeasShouts() {
  const fam = useFamily()
  const ideas = fam.ideas.filter((x) => x.status === 'pending')
  const shouts = fam.shoutouts.filter((x) => x.status === 'pending')
  const all = [...shouts.map((s) => ({ at: s.created_at, s })), ...ideas.map((i) => ({ at: i.created_at, i }))].sort((a, b) => a.at.localeCompare(b.at))
  const [list, more] = useMore(all)
  if (fam.loading) return <Spinner />
  if (!all.length) return <Empty icon="idea" title="Nothing new" text="Your teen's task ideas and shout-outs show up here." />
  return (
    <>
      {list.map((x) => ('s' in x && x.s ? <ShoutCard key={x.s.id} shout={x.s} /> : 'i' in x && x.i ? <IdeaCard key={x.i.id} idea={x.i} /> : null))}
      {more}
    </>
  )
}

function ShoutCard({ shout }: { shout: Shoutout }) {
  const nameOf = useTeenName()
  const { busy, run } = useDecide()
  const [asking, setAsking] = useState(false)
  const [other, setOther] = useState('')
  const [name, teen] = nameOf(shout.teen_id)
  const give = (c: number) => void run(shout.id, 'decide_shoutout', { p_id: shout.id, p_decision: 'approve', p_credits: c }, c ? `+${c} credits sent to ${name}` : `Thanks sent to ${name}`)
  const n = Math.round(Number(other))
  return (
    <article className="card">
      <From teen={teen} what="Shout-out" at={shout.created_at} />
      <p className="quote">“{shout.text}”</p>
      {asking ? (
        <Reasons reasons={SHOUT_REASONS} name={name} busy={!!busy} onCancel={() => setAsking(false)}
          onPick={(r) => void run(shout.id, 'decide_shoutout', { p_id: shout.id, p_decision: 'not_yet', p_reason: r }, 'Sent back kindly')} />
      ) : (
        <>
          <div className="lbl">Give credits</div>
          <div className="picks" role="group" aria-label="Give credits">{[2, 5, 10].map((c) => <button key={c} type="button" disabled={!!busy} onClick={() => give(c)}>+{c}</button>)}</div>
          <div className="row" style={{ alignItems: 'flex-end', marginTop: 8 }}>
            <label className="fld grow" style={{ margin: 0 }}><span>Other amount</span><input inputMode="numeric" value={other} onChange={(e) => setOther(e.target.value.replace(/\D/g, ''))} /></label>
            <button type="button" className="b" disabled={!!busy || !(n > 0)} onClick={() => give(n)}>Give</button>
          </div>
          <div className="acts">
            <button type="button" className="b sm" disabled={!!busy} onClick={() => give(0)}>Thanks only</button>
            <button type="button" className="b sm" disabled={!!busy} onClick={() => setAsking(true)}>Not yet</button>
          </div>
        </>
      )}
    </article>
  )
}

function IdeaCard({ idea }: { idea: Idea }) {
  const nameOf = useTeenName()
  const { busy, run } = useDecide()
  const [edit, setEdit] = useState(false)
  const [title, setTitle] = useState(idea.title)
  const [credits, setCredits] = useState(String(idea.credits_asked))
  const [name, teen] = nameOf(idea.teen_id)
  return (
    <article className="card">
      <From teen={teen} what="Task idea" at={idea.created_at} />
      <div className="row" style={{ marginTop: 6 }}><b>{idea.title}</b><Coin n={idea.credits_asked} /></div>
      <div className="acts">
        <button type="button" className="b ok" disabled={!!busy} onClick={() => void run(idea.id, 'decide_idea', { p_id: idea.id, p_decision: 'approve' }, `Added to ${name}'s tasks`)}>Add as a task</button>
        <button type="button" className="b" disabled={!!busy} onClick={() => void run(idea.id, 'decide_idea', { p_id: idea.id, p_decision: 'decline' }, 'Declined with a kind note')}>Not yet</button>
      </div>
      <button type="button" className="more-btn" onClick={() => setEdit(true)}>Change it, then add</button>
      <Sheet open={edit} onClose={() => setEdit(false)} title="Change the idea">
        <label className="fld"><span>Task name</span><input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="fld"><span>Credits</span><input inputMode="numeric" value={credits} onChange={(e) => setCredits(e.target.value.replace(/\D/g, ''))} /></label>
        <button type="button" className="b pri wide" disabled={!!busy || !title.trim() || credits === ''}
          onClick={async () => { if (await run(idea.id, 'decide_idea', { p_id: idea.id, p_decision: 'approve', p_final_title: title.trim(), p_final_credits: Number(credits) }, `Added to ${name}'s tasks`)) setEdit(false) }}>Save and add</button>
      </Sheet>
    </article>
  )
}

/* ------------------------------------------------------------------ Add task (full-screen flow) */

const TEMPLATES: { title: string; credits: number; repeats: 'none' | 'weekly'; proof: Proof; category: string }[] = [
  { title: 'Wash the dishes', credits: 5, repeats: 'weekly', proof: 'check-in', category: 'Home' },
  { title: 'Mow the lawn', credits: 10, repeats: 'weekly', proof: 'check-in', category: 'Outdoors' },
  { title: 'Cook a family dinner', credits: 10, repeats: 'weekly', proof: 'check-in', category: 'Home' },
  { title: 'Read for 30 minutes', credits: 5, repeats: 'weekly', proof: 'note', category: 'Study' },
  { title: 'Track a week of spending', credits: 10, repeats: 'none', proof: 'note', category: 'Money skills' },
  { title: 'Compare prices for something you want', credits: 5, repeats: 'none', proof: 'note', category: 'Money skills' },
]
/** Jobs that earn money outside the family. The credits are for the effort of finding out and trying. */
const EARNING: typeof TEMPLATES = [
  { title: 'List three skills someone might pay for', credits: 5, repeats: 'none', proof: 'note', category: 'Earning' },
  { title: 'Ask a neighbour if they need a hand', credits: 5, repeats: 'none', proof: 'check-in', category: 'Earning' },
  { title: 'Write a one-page résumé', credits: 10, repeats: 'none', proof: 'check-in', category: 'Earning' },
  { title: 'Practise three interview questions together', credits: 10, repeats: 'none', proof: 'check-in', category: 'Earning' },
  { title: 'Sell something you no longer use', credits: 10, repeats: 'none', proof: 'note', category: 'Earning' },
  { title: 'Check a payslip: hours, pay, tax and super', credits: 5, repeats: 'none', proof: 'note', category: 'Earning' },
]
const PROOFS: [Proof, string, string][] = [
  ['none', 'No proof', 'It goes straight to your approval list'],
  ['check-in', 'I’ll check in person', 'You look, then approve'],
  ['note', 'A short note', 'Your teen writes what they did'],
]

/** Due date quick picks (Sydney dates): today, this weekend (Sunday), next week, or a date. */
function duePicks() {
  const today = sydDay()
  const add = (n: number) => new Date(Date.parse(`${today}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10)
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay() // 0 = Sunday
  return [['today', 'Today', today], ['weekend', 'This weekend', add(dow === 0 ? 0 : 7 - dow)], ['next', 'Next week', add(7)]] as const
}

function DuePicker({ value, onChange }: { value: string; onChange: (d: string) => void }) {
  const picks = duePicks()
  const custom = !!value && !picks.some((p) => p[2] === value)
  const [pick, setPick] = useState(custom)
  return (
    <div>
      <div className="lbl" id="due-lbl">Due date (optional)</div>
      <div className="chipsx wrapchips" role="group" aria-labelledby="due-lbl">
        <button type="button" aria-pressed={!value && !pick} onClick={() => { setPick(false); onChange('') }}>No date</button>
        {picks.map(([k, l, d]) => <button key={k} type="button" aria-pressed={value === d && !pick} onClick={() => { setPick(false); onChange(d) }}>{l}</button>)}
        <button type="button" aria-pressed={pick} onClick={() => setPick(true)}>Pick a date</button>
      </div>
      {pick && <label className="fld"><span>Date</span><input type="date" min={sydDay()} value={value} onChange={(e) => onChange(e.target.value)} /></label>}
      {value && <p className="hint">Due {dueWords(value)}. No penalty if it's late.</p>}
    </div>
  )
}

export function AddTaskFlow() {
  const fam = useFamily()
  const current = useTeen()
  const navigate = useNavigate()
  const { say } = useUi()
  const [teenId, setTeenId] = useState(current?.id ?? '')
  useEffect(() => { if (!teenId && current) setTeenId(current.id) }, [current, teenId])
  const teen = fam.teens.find((t) => t.id === teenId)
  const [step, setStep] = useState(1)
  const [pack, setPack] = useState<'home' | 'earn'>('home')
  const [t, setT] = useState({ title: '', credits: 10, repeats: 'weekly' as 'none' | 'weekly', proof: 'none' as Proof, due: '', category: 'Home' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const close = () => navigate('/parent/tasks?s=tasks', { replace: true })
  const titles = ['What is the task?', 'How many credits?', 'How will you check it?']
  const save = async () => {
    if (!teen) return
    setBusy(true); setErr('')
    const { error } = await supabase.from('tasks').insert({ teen_id: teen.id, title: t.title.trim(), category: t.category, credits: t.credits, repeats: t.repeats, proof_type: t.proof, due_date: t.due || null })
    setBusy(false)
    if (error) { setErr(errorText(error)); return }
    await fam.reload()
    say(`Task added — ${teen.nickname} can see it now`)
    tourEvent('task-added')
    close()
    // The form is gone: keyboard and screen-reader users land on the list's heading, not at the top of the page.
    window.setTimeout(() => document.querySelector<HTMLElement>('.rd-main h2, h1')?.focus(), 80)
  }
  const footer = step === 1
    ? <button type="button" className="b pri wide" disabled={!t.title.trim() || !teen} onClick={() => setStep(2)}>Next</button>
    : step === 2 ? <button type="button" className="b pri wide" disabled={!(t.credits >= 1)} onClick={() => setStep(3)}>Next</button>
      : <button type="button" className="b pri wide" disabled={busy} onClick={save}>{busy ? 'Adding…' : 'Add task'}</button>
  return (
    <Flow side="parent" title={titles[step - 1]} step={step} of={3} onBack={() => (step > 1 ? setStep(step - 1) : close())} onClose={close} footer={footer}>
      {step === 1 && (
        <>
          {fam.teens.length > 1 && (
            <div className="switcher" role="group" aria-label="For which teen" style={{ marginBottom: 12 }}>
              {fam.teens.map((x) => <button key={x.id} type="button" className={`teenchip ${x.id === teenId ? 'on' : ''}`} aria-pressed={x.id === teenId} onClick={() => setTeenId(x.id)}><Avatar avatar={x.avatar} size={28} />{x.nickname}</button>)}
            </div>
          )}
          <label className="fld"><span>Task name</span><input value={t.title} onChange={(e) => setT({ ...t, title: e.target.value })} placeholder="e.g. Wash the dishes" maxLength={80} /></label>
          <div className="lbl" style={{ marginTop: 18 }}>Or start from an idea</div>
          <Segments label="Ideas" value={pack} onChange={setPack} items={[{ v: 'home', label: 'Home and study' }, { v: 'earn', label: 'Earning' }]} />
          {pack === 'earn' && <p className="hint">First steps to earning outside the family. The credits are for the effort, not for what they make.</p>}
          <div className="tpl" data-tour="templates">
            {(pack === 'earn' ? EARNING : TEMPLATES).map((x) => (
              <button key={x.title} type="button" aria-pressed={t.title === x.title} onClick={() => setT({ ...t, title: x.title, credits: x.credits, repeats: x.repeats, proof: x.proof, category: x.category })}>
                <span>{x.title}</span><Coin n={x.credits} />
              </button>
            ))}
          </div>
        </>
      )}
      {step === 2 && (
        <>
          <div className="lbl" id="cr-lbl">Credits</div>
          <div className="picks big" role="group" aria-labelledby="cr-lbl">{[5, 10, 15].map((c) => <button key={c} type="button" aria-pressed={t.credits === c} onClick={() => setT({ ...t, credits: c })}>{c}</button>)}</div>
          <label className="fld"><span>Other amount</span><input inputMode="numeric" value={String(t.credits || '')} onChange={(e) => setT({ ...t, credits: Number(e.target.value.replace(/\D/g, '')) || 0 })} /></label>
          <p className="hint">1 credit stands for $1 of the milestone amount you choose.</p>
          <div className="lbl" style={{ marginTop: 18 }}>Repeats</div>
          <Segments label="Repeats" value={t.repeats} onChange={(v) => setT({ ...t, repeats: v })} items={[{ v: 'none', label: 'One-off' }, { v: 'weekly', label: 'Every week' }]} />
        </>
      )}
      {step === 3 && (
        <>
          <fieldset className="options">
            <legend className="lbl">Proof</legend>
            {PROOFS.map(([v, l, d]) => (
              <label key={v} className={`opt ${t.proof === v ? 'on' : ''}`}><input type="radio" name="proof" checked={t.proof === v} onChange={() => setT({ ...t, proof: v })} /><span><b>{l}</b><span className="muted one">{d}</span></span></label>
            ))}
          </fieldset>
          <div style={{ marginTop: 16 }}><DuePicker value={t.due} onChange={(d) => setT({ ...t, due: d })} /></div>
          <div className="card soft summary">
            <b>{t.title}</b><span className="muted">{t.credits} credits · {t.repeats === 'weekly' ? 'every week' : 'one-off'}{teen && fam.teens.length > 1 ? ` · for ${teen.nickname}` : ''}</span>
          </div>
          {err && <p className="err" role="alert">{err}</p>}
        </>
      )}
    </Flow>
  )
}

/* ------------------------------------------------------------------ one task: details, edit, archive */

export function TaskScreen() {
  const { id } = useParams<{ id: string }>()
  const fam = useFamily()
  const { say } = useUi()
  const back = useBack('/parent/tasks?s=tasks')
  const t = fam.tasks.find((x) => x.id === id)
  const [edit, setEdit] = useState(false)
  const hist = fam.submissions.filter((x) => x.task_id === id).sort((a, b) => b.submitted_at.localeCompare(a.submitted_at))
  const [list, more] = useMore(hist)
  if (fam.loading) return <Flow side="parent" title="Task" onBack={back}><p className="muted">Loading…</p></Flow>
  if (!t) return <Flow side="parent" title="Task not found" onBack={back}><p className="muted">This task is no longer on the list.</p></Flow>
  const teen = fam.teens.find((x) => x.id === t.teen_id)
  const setStatus = async (status: 'archived' | 'open') => {
    const { error } = await supabase.from('tasks').update({ status }).eq('id', t.id)
    if (error) { say(errorText(error)); return }
    await fam.reload()
    say(status === 'archived' ? 'Task archived' : 'Task back on the list')
  }
  return (
    <Flow side="parent" title={t.title} onBack={back}>
      <div className="facts card">
        <div><span>Credits</span><b>{t.credits}</b></div>
        <div><span>Repeats</span><b>{t.repeats === 'weekly' ? 'Every week' : 'One-off'}</b></div>
        <div><span>Proof</span><b>{PROOF_LABEL[t.proof_type]}</b></div>
        <div><span>Status</span><b>{statusWord(t)}</b></div>
        {t.due_date && <div><span>Due</span><b>{dueWords(t.due_date)}</b></div>}
        {teen && fam.teens.length > 1 && <div><span>For</span><b>{teen.nickname}</b></div>}
      </div>
      {t.status !== 'archived' && <TrustSwitch task={t} name={teen?.nickname ?? 'your teen'} />}
      <div className="acts">
        <button type="button" className="b" onClick={() => setEdit(true)}>Edit</button>
        {t.status === 'archived'
          ? <button type="button" className="b" onClick={() => void setStatus('open')}>Restore</button>
          : <button type="button" className="b" onClick={() => void setStatus('archived')}>Archive</button>}
      </div>
      <h2 className="sec">History</h2>
      {hist.length ? (
        <ul className="rows card">{list.map((h) => <li key={h.id} className="row-static"><span className="grow">{auDate(sydDay(h.submitted_at))}<span className="muted one">{h.decision === 'approved' ? `Approved · +${h.credits_given ?? 0} credits` : h.decision === 'pending' ? 'Waiting for you' : `Not yet · ${h.reason ?? ''}`}</span></span></li>)}</ul>
      ) : <p className="muted">Not done yet.</p>}
      {more}
      <EditTaskSheet open={edit} onClose={() => setEdit(false)} task={t} />
    </Flow>
  )
}

/** Stage 13: a trusted task approves itself when the teen marks it done (server trigger). Read
 *  straight from the tasks table (family_snapshot is shared with the live app and stays as it is). */
function TrustSwitch({ task, name }: { task: Task; name: string }) {
  const { say } = useUi()
  const [on, setOn] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true
    void supabase.from('tasks').select('trusted').eq('id', task.id).maybeSingle().then(({ data }) => { if (live) setOn(!!(data as { trusted?: boolean } | null)?.trusted) })
    return () => { live = false }
  }, [task.id])
  if (on === null) return null
  const flip = async () => {
    if (busy) return
    setBusy(true)
    const { data, error } = await supabase.rpc('set_task_trusted', { p_task: task.id, p_trusted: !on })
    setBusy(false)
    if (error) { say(errorText(error)); return }
    const now = !!(data as { trusted?: boolean } | null)?.trusted
    setOn(now)
    say(now ? `Trusted. When ${name} marks it done, it approves itself.` : 'You’ll approve this task yourself again.')
  }
  return (
    <label className="card switch-row trust">
      <span className="grow"><b>Trust this task</b><span className="muted one">{on ? `Approves itself when ${name} marks it done. +${task.credits} credits each time. It still shows in Activity.` : `Skip the approval step for a task ${name} always does well.`}</span></span>
      <input type="checkbox" role="switch" id="trust-task" checked={on} disabled={busy} onChange={() => void flip()} aria-label="Trust this task" />
    </label>
  )
}

function EditTaskSheet({ open, onClose, task }: { open: boolean; onClose: () => void; task: Task }) {
  const fam = useFamily()
  const { say } = useUi()
  const [d, setD] = useState({ title: task.title, credits: task.credits, repeats: task.repeats, proof: task.proof_type, due: task.due_date ?? '' })
  const [busy, setBusy] = useState(false)
  // Fill the form when the sheet opens (or shows another task), not on every data refresh: a refresh
  // while the parent is typing would otherwise put the old values back and save those.
  // Before the sheet is drawn (layout effect), so a value typed straight away is never put back.
  useLayoutEffect(() => { if (open) setD({ title: task.title, credits: task.credits, repeats: task.repeats, proof: task.proof_type, due: task.due_date ?? '' }) }, [open, task.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    setBusy(true)
    const { error } = await supabase.from('tasks').update({ title: d.title.trim(), credits: d.credits, repeats: d.repeats, proof_type: d.proof, due_date: d.due || null }).eq('id', task.id)
    setBusy(false)
    if (error) { say(errorText(error)); return }
    await fam.reload()
    say('Task saved')
    onClose()
  }
  return (
    <Sheet open={open} onClose={onClose} title="Edit task">
      <label className="fld"><span>Task name</span><input value={d.title} maxLength={80} onChange={(e) => setD({ ...d, title: e.target.value })} /></label>
      <label className="fld"><span>Credits</span><input inputMode="numeric" value={String(d.credits || '')} onChange={(e) => setD({ ...d, credits: Number(e.target.value.replace(/\D/g, '')) || 0 })} /></label>
      <div className="lbl">Repeats</div>
      <Segments label="Repeats" value={d.repeats} onChange={(v) => setD({ ...d, repeats: v })} items={[{ v: 'none', label: 'One-off' }, { v: 'weekly', label: 'Every week' }]} />
      <label className="fld"><span>Proof</span><select value={d.proof} onChange={(e) => setD({ ...d, proof: e.target.value as Proof })}>{PROOFS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      <DuePicker value={d.due} onChange={(due) => setD({ ...d, due })} />
      <button type="button" className="b pri wide" style={{ marginTop: 12 }} disabled={busy || !d.title.trim() || !(d.credits >= 1)} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
    </Sheet>
  )
}
