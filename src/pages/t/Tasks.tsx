// Stage 10 teen Tasks tab: To do / Waiting / Done, coin badges, a Mark done sheet, and
// Suggest a task / Shout-out sheets. Approval arrives live as a +credits reward (see Rewards).
import { useEffect, useLayoutEffect, useState } from 'react'
import { tourEvent } from '../../tour/store'
import { Link, useSearchParams } from '../../lib/router'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { latestSubmission, useFamily, type Task } from '../../lib/familyData'
import { auDate, dueWords, sydDay } from '../../lib/stats'
import { Cols, Coin, Empty, Icon, Segments, Sheet, useMore, useUi } from '../../components/rd'
import { useInvest } from '../../lib/investData'
import { TShell, useLevel, useMe } from './common'
import { Pic } from '../../art/Art'

type Seg = 'todo' | 'wait' | 'done'
const ago = (iso: string) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} h ago`
  const d = Math.round(h / 24)
  return d === 1 ? 'yesterday' : d < 7 ? `${d} days ago` : auDate(sydDay(iso))
}

export default function TeenTasks() {
  const fam = useFamily()
  const { tasks, submissions, ideas, shoutouts, parentName, newDecisions, markDecisionsSeen } = fam
  const [params, setParams] = useSearchParams()
  const seg = (['todo', 'wait', 'done'].includes(params.get('s') ?? '') ? params.get('s') : 'todo') as Seg
  const [mark, setMark] = useState<Task | null>(null)
  const [sheet, setSheet] = useState<'idea' | 'shout' | null>(null)
  // Opening Tasks clears the "new decisions" badge.
  useEffect(() => { if (newDecisions > 0) markDecisionsSeen() }, [newDecisions, markDecisionsSeen])

  // Newest first, so a task the parent just added is at the top (not behind "Show more").
  const todo = tasks.filter((t) => t.status === 'open').sort((a, b) => b.created_at.localeCompare(a.created_at))
  const waitTasks = tasks.filter((t) => t.status === 'submitted')
  const waitIdeas = ideas.filter((i) => i.status === 'pending')
  const waitShouts = shoutouts.filter((s) => s.status === 'pending')
  const waitN = waitTasks.length + waitIdeas.length + waitShouts.length
  // Done: approved tasks, accepted ideas and answered shout-outs, newest first.
  const done = [
    ...submissions.filter((s) => s.decision === 'approved').map((s) => ({ id: `s${s.id}`, at: s.decided_at ?? s.submitted_at, title: tasks.find((t) => t.id === s.task_id)?.title ?? 'Task', credits: s.credits_given ?? 0, what: 'Task approved' })),
    ...ideas.filter((i) => i.status !== 'pending').map((i) => ({ id: `i${i.id}`, at: i.decided_at ?? i.created_at, title: i.final_title ?? i.title, credits: i.status === 'approved' ? (i.final_credits ?? 0) : 0, what: i.status === 'approved' ? 'Your idea was added as a task' : 'Idea · not this time' })),
    ...shoutouts.filter((s) => s.status !== 'pending').map((s) => ({ id: `h${s.id}`, at: s.decided_at ?? s.created_at, title: s.text, credits: s.credits_given ?? 0, what: s.status === 'approved' ? ((s.credits_given ?? 0) > 0 ? 'Shout-out' : `Shout-out · ${parentName} said thanks`) : `Shout-out · not yet${s.reason ? `: ${s.reason}` : ''}` })),
  ].sort((a, b) => b.at.localeCompare(a.at))
  const [doneList, more] = useMore(done)
  const [todoList, moreTodo] = useMore(todo)

  return (
    <TShell title="Tasks">
      <Cols side={<>
        <h2 className="sec">Got something else?</h2>
        <div className="askcards">
          <button type="button" className="askcard" onClick={() => setSheet('idea')}><Pic n="idea" size={56} /><span><b>Suggest a task</b><span className="muted one">Name it and the credits you think it's worth</span></span></button>
          <button type="button" className="askcard" onClick={() => setSheet('shout')}><Pic n="shout" size={56} /><span><b>Shout-out</b><span className="muted one">Tell {parentName} about something you did without being asked</span></span></button>
        </div>
      </>}>
      <NextLevel worth={todo.reduce((a, t) => a + t.credits, 0)} />
      <Segments label="Task lists" value={seg} onChange={(v) => setParams(new URLSearchParams({ s: v }), { replace: true })} items={[
        { v: 'todo', label: 'To do', badge: todo.length, word: 'to do' },
        { v: 'wait', label: 'Waiting', badge: waitN },
        { v: 'done', label: 'Done' },
      ]} />
      <div role="tabpanel" aria-label={seg === 'todo' ? 'To do' : seg === 'wait' ? 'Waiting' : 'Done'}>
        {seg === 'todo' && (todo.length ? <>
          <ul className="tcards" id="todo-list">
            {todoList.map((t, ti) => {
              const last = latestSubmission(submissions, t.id)
              const ny = last?.decision === 'not_yet' ? last : undefined
              return (
                <li key={t.id}><button type="button" className="tcard" onClick={() => setMark(t)} data-tour={ti === 0 ? 'todo' : undefined}>
                  <Coin n={t.credits} />
                  <span className="grow"><b>{t.title}</b><span className="muted clamp2">{t.repeats === 'weekly' ? 'Every week' : 'One-off'}{t.due_date ? ` · by ${dueWords(t.due_date)}` : ''}</span>{ny && <span className="notyet">Not yet: {ny.reason ?? 'have another go'}</span>}</span>
                  <span className="b sm">{ny ? 'Try again' : 'Mark done'}</span>
                </button></li>
              )
            })}
          </ul>
          {moreTodo}
        </> : <Empty icon="sprig" title="Nothing to do right now" text={`Tasks earn you credits toward your next milestone. None are open yet — ask ${parentName} for one, or suggest your own.`} action={<button type="button" className="b pri wide" onClick={() => setSheet('idea')}>Suggest your own task</button>} />)}

        {seg === 'wait' && (waitN ? (
          <ul className="tcards" id="wait-list">
            {waitTasks.map((t) => {
              const s = latestSubmission(submissions, t.id)
              return <li key={t.id} className="tcard static"><Coin n={t.credits} /><span className="grow"><b>{t.title}</b><span className="muted clamp2">Sent {s ? ago(s.submitted_at) : ''} · waiting for {parentName}</span>{s?.note && <span className="quote" style={{ display: 'block' }}>“{s.note}”</span>}</span></li>
            })}
            {waitIdeas.map((i) => <li key={i.id} className="tcard static"><Coin n={i.credits_asked} /><span className="grow"><b>{i.title}</b><span className="muted clamp2">Task idea · waiting for {parentName}</span></span></li>)}
            {waitShouts.map((s) => <li key={s.id} className="tcard static"><Pic n="shout" size={34} /><span className="grow"><b className="clamp2">{s.text}</b><span className="muted clamp2">Shout-out · waiting for {parentName}</span></span></li>)}
          </ul>
        ) : <Empty icon="clock" title="Nothing waiting" text={`When you mark a task done, it waits here for ${parentName}.`} />)}

        {seg === 'done' && (done.length ? <>
          <ul className="tcards" id="done-list">
            {doneList.map((x) => <li key={x.id} className="tcard static done">{x.credits > 0 ? <Coin n={x.credits} /> : <span className="coin" aria-hidden="true">·</span>}<span className="grow"><b className="clamp2">{x.title}</b><span className="muted clamp2">{x.what} · {auDate(sydDay(x.at))}</span></span>{x.credits > 0 && <Icon n="check" size={18} />}</li>)}
          </ul>
          {more}
          <Link className="more-btn" to="/teen/tasks/history">Everything you’ve done</Link>
        </> : <Empty icon="task" title="Nothing done yet" text="Approved tasks and shout-outs show up here." />)}
      </div>

      </Cols>
      <MarkDone task={mark} onClose={() => setMark(null)} />
      <SuggestSheet open={sheet === 'idea'} onClose={() => setSheet(null)} />
      <ShoutSheet open={sheet === 'shout'} onClose={() => setSheet(null)} />
    </TShell>
  )
}

/** How far to the next level, and what the open tasks are worth: the reason to be on this screen. */
function NextLevel({ worth }: { worth: number }) {
  const me = useMe()
  const st = useLevel(me?.id ?? '')
  const inv = useInvest()
  if (inv.loading || !me) return <div className="nextlevel skel-block" aria-hidden="true"><span className="skel" style={{ width: '60%' }} /><span className="skel" style={{ width: '100%', height: 14 }} /></div>
  const have = Math.min(st.credits, st.z), next = st.done.length + 1
  if (st.pending || st.reached) return <section className="nextlevel" id="next-level"><b>Milestone {st.pending?.level ?? next} reached</b><span className="muted one">Waiting for the okay from home. Credits you earn now count toward the next one.</span></section>
  const left = st.z - have
  return (
    <section className="nextlevel" id="next-level" aria-label={`Milestone ${next}: ${have} of ${st.z} credits`}>
      <div className="row"><b>{left} credits to Milestone {next}</b><span className="muted">{have} of {st.z}</span></div>
      <div className="lvlbar" aria-hidden="true"><span style={{ width: `${(have / st.z) * 100}%` }} />{worth > 0 && <i style={{ left: `${(have / st.z) * 100}%`, width: `${(Math.min(worth, left) / st.z) * 100}%` }} />}</div>
      {worth > 0 && <span className="muted one">Your open tasks are worth {worth}{worth >= left ? ', enough to get there' : ''}.</span>}
    </section>
  )
}

function MarkDone({ task: t, onClose }: { task: Task | null; onClose: () => void }) {
  const { parentName, reload } = useFamily()
  const { say } = useUi()
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  // Before paint, so a note typed straight away is never wiped.
  useLayoutEffect(() => { setNote(''); setErr('') }, [t?.id])
  const send = async () => {
    if (!t || busy) return
    if (t.proof_type === 'note' && !note.trim()) { setErr(`Add a short note for ${parentName} first.`); return }
    setBusy(true)
    const { error } = await supabase.from('task_submissions').insert({ task_id: t.id, note: note.trim() || null })
    setBusy(false)
    if (error) { setErr(errorText(error)); return }
    onClose()
    say(`Sent to ${parentName}. It's in Waiting.`)
    tourEvent('task-submitted')
    await reload()
  }
  return (
    <Sheet open={!!t} onClose={onClose} title={t ? `Done: ${t.title}?` : ''}>
      {t && <>
        <div className="row"><span className="muted">You'll get</span><Coin n={t.credits} /></div>
        {t.due_date && <p className="muted">Due {dueWords(t.due_date)}. No penalty if it's late.</p>}
        {t.proof_type === 'note' && <label className="fld"><span>A short note for {parentName}</span><textarea rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What did you do?" /></label>}
        {t.proof_type === 'check-in' && <p className="muted">{parentName} will check this one in person.</p>}
        {err && <p className="err" role="alert">{err}</p>}
        <button type="button" className="b pri wide" disabled={busy} onClick={send}>{busy ? 'Sending…' : `Send to ${parentName}`}</button>
      </>}
    </Sheet>
  )
}

function SuggestSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { parentName, reload } = useFamily()
  const { say } = useUi()
  const [t, setT] = useState('')
  const [c, setC] = useState(5)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const send = async () => {
    if (!t.trim()) { setErr('Give the task idea a name first.'); return }
    setBusy(true)
    const { error } = await supabase.from('task_ideas').insert({ title: t.trim(), credits_asked: c })
    setBusy(false)
    if (error) { setErr(errorText(error)); return }
    setT(''); setErr(''); onClose()
    say(`Idea sent to ${parentName}.`)
    await reload()
  }
  return (
    <Sheet open={open} onClose={onClose} title="Suggest a task">
      <label className="fld"><span>What could you do?</span><input value={t} maxLength={80} onChange={(e) => setT(e.target.value)} placeholder="e.g. Plan and cook Sunday lunch" /></label>
      <div className="lbl" id="ask-l">Credits to ask for</div>
      <div className="picks" role="group" aria-labelledby="ask-l">{[5, 10, 15].map((v) => <button key={v} type="button" aria-pressed={c === v} onClick={() => setC(v)}>{v}</button>)}</div>
      <p className="hint">{parentName} decides, and can change it.</p>
      {err && <p className="err" role="alert">{err}</p>}
      <button type="button" className="b pri wide" disabled={busy} onClick={send}>{busy ? 'Sending…' : 'Send idea'}</button>
    </Sheet>
  )
}

function ShoutSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { parentName, reload } = useFamily()
  const { say } = useUi()
  const [t, setT] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const send = async () => {
    if (!t.trim()) { setErr('Write a few words first.'); return }
    setBusy(true)
    const { error } = await supabase.from('shoutouts').insert({ text: t.trim() })
    setBusy(false)
    if (error) { setErr(errorText(error)); return }
    setT(''); setErr(''); onClose()
    say(`Shout-out sent to ${parentName}.`)
    await reload()
  }
  return (
    <Sheet open={open} onClose={onClose} title="Shout-out">
      <label className="fld"><span>Did something good on your own? Tell {parentName}.</span><textarea rows={3} value={t} maxLength={280} onChange={(e) => setT(e.target.value)} placeholder="I helped…" /></label>
      <p className="hint">{parentName} decides if it earns credits.</p>
      {err && <p className="err" role="alert">{err}</p>}
      <button type="button" className="b pri wide" disabled={busy} onClick={send}>{busy ? 'Sending…' : 'Send shout-out'}</button>
    </Sheet>
  )
}
