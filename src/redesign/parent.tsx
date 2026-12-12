import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { FLORA } from '../lib/garden'
import {
  ACTIVITY, CATS, Coin, Disclaimer, ETFS, Flow, Garden, HISTORY, Icon, Info, MIN_PER_ETF, MixBar, PARENT, ParentAvatar, PRICES, QUOTES,
  RangeChips, Segments, Sheet, Shell, Spark, TEEN, TimeChart, Avatar, ago, cat, countdown, etf, go, holdingsValue, longDate, money, nowMs, openText, pctTxt, price, putIn,
  r2, signed, sliceRange, useMore, useRoute, useStore, when, whole, type ActRow, type Order, type Task,
} from './core'
import { SeedPlanting, Confetti } from './rewards'
import { GardenBody } from './teen'

/* ------------------------------------------------------------------ shell with account menu */

function PShell({ title, children, sub }: { title: string; children: ReactNode; sub?: ReactNode }) {
  const [menu, setMenu] = useState(false)
  return (
    <Shell side="parent" title={title} sub={sub} avatar={<ParentAvatar onClick={() => setMenu(true)} />}>
      {children}
      <AccountMenu open={menu} onClose={() => setMenu(false)} />
    </Shell>
  )
}

function AccountMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const item = (label: string, to: string, icon = 'chev') => (
    <li><a href={`#${to}`} onClick={onClose}><span>{label}</span><Icon n={icon} size={18} /></a></li>
  )
  return (
    <Sheet open={open} onClose={onClose} title="Account">
      <div className="who">
        <span className="rd-av parent" aria-hidden="true">A</span>
        <div><b>{PARENT.name}</b><div className="muted">{PARENT.family}</div></div>
      </div>
      <div className="lbl">Teen</div>
      <div className="switcher">
        <button type="button" className="teenchip on" aria-pressed="true"><Avatar size={28} />{TEEN.name}</button>
        <a className="teenchip add" href="#/p/more/add-teen" onClick={onClose}><Icon n="plus" size={18} />Add a teen</a>
      </div>
      <ul className="menu">
        {item('Family settings', '/p/more/family')}
        {item('Your details', '/p/more/details')}
        {item('Security', '/p/more/security')}
        {item('Documents and disclosures', '/p/more/docs')}
        {item('Help', '/p/more/help')}
        {item('Feedback', '/p/more/feedback')}
      </ul>
      <a className="b wide" href="#/start" onClick={onClose}>Log out</a>
    </Sheet>
  )
}

/* ------------------------------------------------------------------ Home */

const WEEK_START = '2026-12-07'
function weekStats(s: ReturnType<typeof useStore>['s']) {
  const approvedWeek = s.subs.filter((x) => x.status === 'approved' && x.at >= WEEK_START)
  const credits = approvedWeek.reduce((a, x) => a + x.credits, 0) + s.shouts.filter((x) => x.status === 'given').reduce((a, x) => a + (x.credits ?? 0), 0)
  const invested = s.orders.filter((o) => o.placed_at >= WEEK_START && o.status !== 'cancelled').reduce((a, o) => a + o.amount, 0)
  return { credits, tasks: approvedWeek.length, invested }
}

export function ParentHome() {
  const { s, milestoneDue } = useStore()
  if (s.fresh && s.checklist.length < 5) return <ChecklistHome />
  const value = holdingsValue(s.holdings), put = putIn(s.holdings), ch = r2(value - put)
  const pending = s.subs.filter((x) => x.status === 'pending')
  const ideas = s.ideas.filter((x) => x.status === 'pending').length + s.shouts.filter((x) => x.status === 'pending').length
  const waiting = s.orders.filter((o) => o.status === 'waiting')
  const wk = weekStats(s)
  const needs: { to: string; icon: string; title: string; sub: string; tone?: string }[] = []
  if (milestoneDue) needs.push({ to: '/p/milestone', icon: 'star', title: `${TEEN.name} reached Level ${s.level + 1}`, sub: `Review and invest ${whole(s.milestoneAmount)}`, tone: 'gold' })
  if (pending.length) needs.push({ to: '/p/tasks', icon: 'approve', title: `${pending.length} task${pending.length > 1 ? 's' : ''} to approve`, sub: pending.map((p) => p.title).join(' · ') })
  if (ideas) needs.push({ to: '/p/tasks?seg=ideas', icon: 'bell', title: `${ideas} idea${ideas > 1 ? 's' : ''} and shout-outs`, sub: `From ${TEEN.name}` })
  if (waiting.length) needs.push({ to: '/p/orders', icon: 'clock', title: `${waiting.length} order${waiting.length > 1 ? 's' : ''} waiting`, sub: `${money(waiting[0].amount)} · buys ${openText()}` })
  return (
    <PShell title={`Hi ${PARENT.name}`}>
      <TeenSwitcher />
      <a className="hero" href="#/p/invest" aria-label={`${TEEN.name}'s investments ${money(value)}, ${signed(ch)} since start. Open Invest.`}>
        <div className="lbl">{TEEN.name}'s investments</div>
        <div className="hero-row">
          <div>
            <div className="big">{money(value)}</div>
            <div className={ch >= 0 ? 'up' : 'down'}>{signed(ch)} since start</div>
          </div>
          <Spark values={HISTORY.map((h) => h.value - h.put_in)} />
        </div>
        <Icon n="chev" size={18} />
      </a>

      {needs.length > 0 && (
        <section aria-labelledby="needs">
          <h2 id="needs" className="sec">Needs you</h2>
          <ul className="rows card">
            {needs.slice(0, 5).map((n) => (
              <li key={n.title}><a href={`#${n.to}`} className={`row-link ${n.tone ?? ''}`}><span className="ri"><Icon n={n.icon} size={20} /></span><span className="grow"><b>{n.title}</b><span className="muted one">{n.sub}</span></span><Icon n="chev" size={18} /></a></li>
            ))}
          </ul>
        </section>
      )}

      <h2 className="sec">Quick actions</h2>
      <QuickActions badge={pending.length} />

      <section className="card" aria-labelledby="wk">
        <div className="row"><h2 id="wk" className="h3">This week</h2><span className="muted">Mon 7 – Sun 13 Dec</span></div>
        <div className="stats3">
          <div><b>+{wk.credits}</b><span>credits earned</span></div>
          <div><b>{wk.tasks}</b><span>tasks done</span></div>
          <div><b>{money(wk.invested)}</b><span>invested</span></div>
        </div>
      </section>

      <a className="card garden-card" href="#/p/sees">
        <Garden progress={Math.min(1, s.credits / 100)} small label={`${TEEN.name}'s garden: 4 plants and a bird bath`} />
        <div className="row"><span><b>What {TEEN.name} sees</b><span className="muted one">Garden, tasks and lessons</span></span><Icon n="chev" size={18} /></div>
      </a>
    </PShell>
  )
}

function TeenSwitcher() {
  const { s } = useStore()
  return (
    <div className="teenbar">
      <Avatar size={36} />
      <div className="grow"><b>{TEEN.name}</b><span className="muted"> · Level {s.level} · {s.credits} credits</span></div>
      <a className="b sm ghost" href="#/p/more/add-teen">Switch</a>
    </div>
  )
}

function QuickActions({ badge }: { badge: number }) {
  const [money, setMoney] = useState(false)
  return (
    <>
      <div className="quick">
        <a href="#/p/tasks/new"><span className="qi"><Icon n="plus" /></span>Add task</a>
        <a href="#/p/tasks"><span className="qi"><Icon n="approve" />{badge > 0 && <span className="dot">{badge}</span>}</span>Approve</a>
        <a href="#/p/funds"><span className="qi"><Icon n="invest" /></span>Invest</a>
        <button type="button" onClick={() => setMoney(true)}><span className="qi"><Icon n="wallet" /></span>Add money</button>
      </div>
      <AddMoney open={money} onClose={() => setMoney(false)} />
    </>
  )
}

function AddMoney({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { s, a } = useStore()
  const [amt, setAmt] = useState('250')
  const n = Number(amt)
  const ok = n >= 1 && s.free + n <= 5000
  return (
    <Sheet open={open} onClose={onClose} title="Add practice money">
      <p className="muted">Goes into {TEEN.name}'s practice wallet. Wallet now: <b>{money(s.free)}</b>.</p>
      <div className="picks">{[100, 250, 500].map((v) => <button key={v} type="button" aria-pressed={amt === String(v)} onClick={() => setAmt(String(v))}>{whole(v)}</button>)}</div>
      <label className="fld"><span>Amount</span><span className="money-in"><span aria-hidden="true">$</span><input inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^\d.]/g, ''))} /></span></label>
      <p className="hint">{ok ? 'The wallet holds up to $5,000 of practice money.' : 'The wallet holds up to $5,000 of practice money.'}</p>
      <button type="button" className="b pri wide" disabled={!ok} onClick={() => { a.addMoney(n); onClose() }}>Add {ok ? money(n) : ''}</button>
    </Sheet>
  )
}

function ChecklistHome() {
  const { s, a } = useStore()
  const steps = [
    ['teen', 'Add your teen', 'Nickname, avatar and a PIN — no email needed', '/p/more/add-teen'],
    ['tasks', 'Add 3 tasks', 'Templates make it quick', '/p/tasks/new'],
    ['milestone', 'Set the milestone', 'How much each level invests (from $100)', '/p/milestones'],
    ['money', 'Add practice money', 'Fill the practice wallet', '/p/invest'],
    ['invest', 'Make a first investment', 'Pick a fund and plant the first seed', '/p/funds'],
  ] as const
  const done = (k: string) => s.checklist.includes(k)
  const next = steps.find(([k]) => !done(k))
  return (
    <PShell title={`Welcome, ${PARENT.name}`} sub="Five steps to get your family started">
      <div className="card">
        <div className="row"><b>{s.checklist.length} of 5 done</b><span className="muted">About 5 minutes</span></div>
        <div className="bar"><span style={{ width: `${(s.checklist.length / 5) * 100}%` }} /></div>
      </div>
      <ol className="checklist">
        {steps.map(([k, t, d, to], i) => (
          <li key={k} className={done(k) ? 'done' : next?.[0] === k ? 'next' : ''}>
            <span className="num" aria-hidden="true">{done(k) ? <Icon n="check" size={16} /> : i + 1}</span>
            <span className="grow"><b>{t}</b><span className="muted one">{done(k) ? 'Done' : d}</span></span>
            {!done(k) && next?.[0] === k
              ? <a className="b pri sm" href={`#${to}`} onClick={() => { if (k === 'teen' || k === 'milestone') a.set({ checklist: [...s.checklist, k] }) }}>Start</a>
              : !done(k) && <a className="b sm" href={`#${to}`} aria-label={`${t}`} onClick={() => { if (k === 'teen' || k === 'milestone') a.set({ checklist: [...s.checklist, k] }) }}>Open</a>}
          </li>
        ))}
      </ol>
      <p className="hint">Home shows {TEEN.name}'s investments once these are done. You can see the intro again any time in Help.</p>
    </PShell>
  )
}

/* ------------------------------------------------------------------ Tasks */

const TASK_REASONS = ['Nearly there, finish it off', "Let's chat about it", 'Have another go this week']

export function ParentTasks() {
  const { q } = useRoute()
  const { s } = useStore()
  const [seg, setSeg] = useState<'approve' | 'tasks' | 'ideas'>((q.get('seg') as 'ideas') ?? 'approve')
  const pending = s.subs.filter((x) => x.status === 'pending')
  const ideasN = s.ideas.filter((x) => x.status === 'pending').length + s.shouts.filter((x) => x.status === 'pending').length
  return (
    <PShell title="Tasks">
      <Segments label="Task lists" value={seg} onChange={setSeg} items={[
        { v: 'approve', label: 'To approve', badge: pending.length },
        { v: 'tasks', label: 'Tasks' },
        { v: 'ideas', label: 'Ideas & shout-outs', badge: ideasN },
      ]} />
      <div role="tabpanel">
        {seg === 'approve' && <ToApprove />}
        {seg === 'tasks' && <TaskList />}
        {seg === 'ideas' && <IdeasShouts />}
      </div>
    </PShell>
  )
}

function ToApprove() {
  const { s, a } = useStore()
  const pending = s.subs.filter((x) => x.status === 'pending')
  const [list, more] = useMore(pending)
  const [asking, setAsking] = useState<string | null>(null)
  if (!pending.length) return <Empty icon="approve" title="All caught up" text={`When ${TEEN.name} marks a task done, it shows up here.`} />
  return (
    <>
      {list.map((p) => (
        <article key={p.id} className="card task-card">
          <div className="row"><b>{p.title}</b><Coin n={p.credits} /></div>
          <div className="muted">{TEEN.name} · {ago(p.at)}</div>
          {p.note && <p className="quote">“{p.note}”</p>}
          {asking === p.id ? (
            <div className="reasons">
              <div className="lbl">Pick a kind reason {TEEN.name} will see:</div>
              {TASK_REASONS.map((r) => <button key={r} type="button" className="b sm" onClick={() => { a.notYet(p.id, r); setAsking(null) }}>{r}</button>)}
              <button type="button" className="b sm ghost" onClick={() => setAsking(null)}>Cancel</button>
            </div>
          ) : (
            <div className="acts">
              <button type="button" className="b ok" onClick={() => a.approve(p.id)}><Icon n="check" size={18} />Approve +{p.credits}</button>
              <button type="button" className="b" onClick={() => setAsking(p.id)}>Not yet</button>
            </div>
          )}
        </article>
      ))}
      {more}
      <p className="hint">“Not yet” never costs {TEEN.name} anything.</p>
    </>
  )
}

function TaskList() {
  const { s } = useStore()
  const [list, more] = useMore(s.tasks)
  return (
    <>
      <a className="b pri wide" href="#/p/tasks/new"><Icon n="plus" size={18} />Add task</a>
      <ul className="rows card">
        {list.map((t) => (
          <li key={t.id}><a className="row-link" href={`#/p/task/${t.id}`}>
            <span className="grow"><b>{t.title}</b><span className="muted one">{t.repeats === 'weekly' ? 'Weekly' : 'One-off'} · {statusWord(t)}</span></span>
            <Coin n={t.credits} /><Icon n="chev" size={18} />
          </a></li>
        ))}
      </ul>
      {more}
    </>
  )
}
const statusWord = (t: Task) => (t.status === 'waiting' ? 'waiting for you' : t.status === 'done' ? (t.repeats === 'weekly' ? 'done this week' : 'done') : 'to do')

function IdeasShouts() {
  const { s, a } = useStore()
  const ideas = s.ideas.filter((x) => x.status === 'pending')
  const shouts = s.shouts.filter((x) => x.status === 'pending')
  if (!ideas.length && !shouts.length) return <Empty icon="bell" title="Nothing new" text={`${TEEN.name}'s task ideas and shout-outs show up here.`} />
  return (
    <>
      {shouts.map((x) => (
        <article key={x.id} className="card">
          <div className="row"><span className="tag">Shout-out</span><span className="muted">{ago(x.at)}</span></div>
          <p className="quote">“{x.text}”</p>
          <div className="lbl">Give credits</div>
          <div className="picks">{[2, 5, 10].map((c) => <button key={c} type="button" onClick={() => a.shout(x.id, c)}>+{c}</button>)}<button type="button" onClick={() => a.shout(x.id, 0)}>Thanks only</button></div>
        </article>
      ))}
      {ideas.map((x) => (
        <article key={x.id} className="card">
          <div className="row"><span className="tag">Task idea</span><span className="muted">{ago(x.at)}</span></div>
          <div className="row" style={{ marginTop: 6 }}><b>{x.title}</b><Coin n={x.credits} /></div>
          <div className="acts">
            <button type="button" className="b ok" onClick={() => a.idea(x.id, true)}>Add as a task</button>
            <button type="button" className="b" onClick={() => a.idea(x.id, false)}>Not yet</button>
          </div>
        </article>
      ))}
    </>
  )
}

function Empty({ icon, title, text }: { icon: string; title: string; text: string }) {
  return <div className="empty"><span className="ei"><Icon n={icon} size={28} /></span><b>{title}</b><p className="muted">{text}</p></div>
}

const TEMPLATES = [
  { title: 'Wash the dishes', credits: 5, repeats: 'weekly', proof: 'check-in' },
  { title: 'Mow the lawn', credits: 10, repeats: 'weekly', proof: 'check-in' },
  { title: 'Cook a family dinner', credits: 10, repeats: 'weekly', proof: 'check-in' },
  { title: 'Read for 30 minutes', credits: 5, repeats: 'weekly', proof: 'note' },
  { title: 'Track a week of spending', credits: 10, repeats: 'none', proof: 'note' },
  { title: 'Compare prices for something you want', credits: 5, repeats: 'none', proof: 'note' },
]

export function AddTaskFlow() {
  const { a } = useStore()
  const [step, setStep] = useState(1)
  const [t, setT] = useState({ title: '', credits: 10, repeats: 'weekly', proof: 'check-in', due: '' })
  const close = () => go('/p/tasks?seg=tasks')
  const backStep = () => (step > 1 ? setStep(step - 1) : close())
  const titles = ['What is the task?', 'How many credits?', 'How will you check it?']
  const footer = step === 1
    ? <button type="button" className="b pri wide" disabled={!t.title.trim()} onClick={() => setStep(2)}>Next</button>
    : step === 2 ? <button type="button" className="b pri wide" onClick={() => setStep(3)}>Next</button>
      : <button type="button" className="b pri wide" onClick={() => { a.addTask({ title: t.title.trim(), credits: t.credits, repeats: t.repeats, proof_type: t.proof, due_date: t.due || null, category: 'Home' }); close() }}>Add task</button>
  return (
    <Flow side="parent" title={titles[step - 1]} step={step} of={3} onBack={backStep} onClose={close} footer={footer}>
      {step === 1 && (
        <>
          <label className="fld"><span>Task name</span><input value={t.title} onChange={(e) => setT({ ...t, title: e.target.value })} placeholder="e.g. Wash the dishes" maxLength={80} /></label>
          <div className="lbl" style={{ marginTop: 18 }}>Or start from an idea</div>
          <div className="tpl">
            {TEMPLATES.map((x) => (
              <button key={x.title} type="button" aria-pressed={t.title === x.title} onClick={() => setT({ ...t, title: x.title, credits: x.credits, repeats: x.repeats, proof: x.proof })}>
                <span>{x.title}</span><Coin n={x.credits} />
              </button>
            ))}
          </div>
        </>
      )}
      {step === 2 && (
        <>
          <div className="lbl">Credits</div>
          <div className="picks big">{[5, 10, 15].map((c) => <button key={c} type="button" aria-pressed={t.credits === c} onClick={() => setT({ ...t, credits: c })}>{c}</button>)}</div>
          <label className="fld"><span>Other amount</span><input inputMode="numeric" value={String(t.credits)} onChange={(e) => setT({ ...t, credits: Math.max(1, Number(e.target.value.replace(/\D/g, '')) || 1) })} /></label>
          <p className="hint">1 credit stands for $1 of your pledge. {TEEN.name} needs 100 for the next level.</p>
          <div className="lbl" style={{ marginTop: 18 }}>Repeats</div>
          <Segments label="Repeats" value={t.repeats} onChange={(v) => setT({ ...t, repeats: v })} items={[{ v: 'none', label: 'One-off' }, { v: 'weekly', label: 'Every week' }]} />
        </>
      )}
      {step === 3 && (
        <>
          <div className="lbl">Proof</div>
          <div className="options">
            {[['none', 'No proof', 'Credits go straight to the approval list'], ['check-in', 'I’ll check in person', 'You look, then approve'], ['note', 'A short note', `${TEEN.name} writes what they did`]].map(([v, l, d]) => (
              <label key={v} className={`opt ${t.proof === v ? 'on' : ''}`}><input type="radio" name="proof" checked={t.proof === v} onChange={() => setT({ ...t, proof: v })} /><span><b>{l}</b><span className="muted one">{d}</span></span></label>
            ))}
          </div>
          <label className="fld" style={{ marginTop: 14 }}><span>Due date (optional)</span><input type="date" value={t.due} onChange={(e) => setT({ ...t, due: e.target.value })} /></label>
          <p className="hint">No penalty if it's late.</p>
          <div className="card soft summary">
            <b>{t.title}</b><span className="muted">{t.credits} credits · {t.repeats === 'weekly' ? 'every week' : 'one-off'}</span>
          </div>
        </>
      )}
    </Flow>
  )
}

export function TaskScreen({ id }: { id: string }) {
  const { s, a } = useStore()
  const t = s.tasks.find((x) => x.id === id)
  const [edit, setEdit] = useState(false)
  const [draft, setDraft] = useState({ title: t?.title ?? '', credits: t?.credits ?? 5 })
  if (!t) return <Flow side="parent" title="Task archived" onBack={() => go('/p/tasks?seg=tasks')}><p className="muted">This task is no longer on the list.</p></Flow>
  const hist = s.subs.filter((x) => x.task_id === id)
  const [list, more] = useMore(hist)
  return (
    <Flow side="parent" title={t.title} onBack={() => go('/p/tasks?seg=tasks')}>
      <div className="facts card">
        <div><span>Credits</span><b>{t.credits}</b></div>
        <div><span>Repeats</span><b>{t.repeats === 'weekly' ? 'Every week' : 'One-off'}</b></div>
        <div><span>Proof</span><b>{t.proof_type === 'note' ? 'A short note' : t.proof_type === 'check-in' ? 'Check in person' : 'None'}</b></div>
        <div><span>Status</span><b>{statusWord(t)}</b></div>
        {t.due_date && <div><span>Due</span><b>{longDate(t.due_date)}</b></div>}
      </div>
      <div className="acts">
        <button type="button" className="b" onClick={() => setEdit(true)}>Edit</button>
        <button type="button" className="b" onClick={() => { a.archiveTask(id); go('/p/tasks?seg=tasks') }}>Archive</button>
      </div>
      <h2 className="sec">History</h2>
      {hist.length ? (
        <ul className="rows card">{list.map((h) => <li key={h.id} className="row-static"><span className="grow">{longDate(h.at)}<span className="muted one">{h.status === 'approved' ? `Approved · +${h.credits}` : h.status === 'pending' ? 'Waiting for you' : `Not yet · ${h.reason ?? ''}`}</span></span></li>)}</ul>
      ) : <p className="muted">Not done yet.</p>}
      {more}
      <Sheet open={edit} onClose={() => setEdit(false)} title="Edit task">
        <label className="fld"><span>Task name</span><input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label>
        <div className="lbl">Credits</div>
        <div className="picks">{[5, 10, 15].map((c) => <button key={c} type="button" aria-pressed={draft.credits === c} onClick={() => setDraft({ ...draft, credits: c })}>{c}</button>)}</div>
        <button type="button" className="b pri wide" onClick={() => { a.editTask(id, draft); setEdit(false) }}>Save</button>
      </Sheet>
    </Flow>
  )
}

/* ------------------------------------------------------------------ Invest */

export function Invest() {
  const { s, milestoneDue } = useStore()
  const [range, setRange] = useState('3M')
  const [wallet, setWallet] = useState(false)
  const value = holdingsValue(s.holdings), put = putIn(s.holdings), ch = r2(value - put)
  const data = sliceRange(HISTORY, range)
  const hold = [...s.holdings].sort((x, y) => y.units * price(y.code) - x.units * price(x.code))
  const waiting = s.orders.filter((o) => o.status === 'waiting').length
  return (
    <PShell title="Invest">
      <section className="card">
        <div className="lbl">{TEEN.name}'s practice investments</div>
        <div className="big">{money(value)}</div>
        <div className={ch >= 0 ? 'up' : 'down'}>{signed(ch)} ({pctTxt((ch / (put || 1)) * 100)}) since start</div>
        <TimeChart data={data} series={[{ key: 'value', colour: '#1f6b4f', fill: '#1f6b4f14' }, { key: 'put_in', colour: '#8a9a93', dash: true, step: false }]} summary={`Value ${money(value)}; money put in ${money(put)}.`} />
        <div className="row"><span className="legend"><i className="l1" />Value <i className="l2" />Put in</span><RangeChips value={range} onChange={setRange} items={['1M', '3M', 'All']} /></div>
      </section>

      <button type="button" className="walletchip" onClick={() => setWallet(true)}><Icon n="wallet" size={18} />Wallet <b>{money(s.free)}</b> free<Icon n="chev" size={16} /></button>

      <h2 className="sec">Holdings</h2>
      <ul className="rows card">
        {hold.slice(0, 4).map((h) => {
          const v = h.units * price(h.code), g = v - h.invested, e = etf(h.code)
          return <li key={h.code}><a className="row-link" href={`#/p/fund/${h.code}`}><span className="dotc" style={{ background: FLORA[e.category].col }} /><span className="grow"><b>{e.short_name}</b><span className="muted one">{e.code}</span></span><span className="num"><b>{money(v)}</b><span className={g >= 0 ? 'up' : 'down'}>{signed(g)}</span></span></a></li>
        })}
      </ul>
      <a className="more-btn" href="#/p/holdings">See all holdings</a>

      <ul className="rows card links">
        <li><a className="row-link" href="#/p/steady"><span className="ri"><Icon n="repeat" size={20} /></span><span className="grow"><b>Steady plan</b><span className="muted one">{money(s.steady.amount)} fortnightly · next {longDate(s.steady.next)}</span></span><Icon n="chev" size={18} /></a></li>
        <li><a className={`row-link ${milestoneDue ? 'gold' : ''}`} href="#/p/milestones"><span className="ri"><Icon n="star" size={20} /></span><span className="grow"><b>Milestones</b><span className="muted one">{milestoneDue ? `Level ${s.level + 1} reached — review` : `Level ${s.level + 1} at 100 credits · ${s.credits} now`}</span></span><Icon n="chev" size={18} /></a></li>
        <li><a className="row-link" href="#/p/orders"><span className="ri"><Icon n="clock" size={20} /></span><span className="grow"><b>Orders</b><span className="muted one">{waiting ? `${waiting} waiting for the market` : 'All filled'}</span></span>{waiting > 0 && <span className="dot inline">{waiting}</span>}<Icon n="chev" size={18} /></a></li>
      </ul>

      <div className="sticky-cta"><a className="b pri wide" href="#/p/funds">Invest</a></div>
      <Disclaimer />
      <WalletSheet open={wallet} onClose={() => setWallet(false)} />
    </PShell>
  )
}

function WalletSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { s } = useStore()
  const [add, setAdd] = useState(false)
  return (
    <>
      <Sheet open={open && !add} onClose={onClose} title="Practice wallet">
        <div className="facts">
          <div><span>Free to invest</span><b>{money(s.free)}</b></div>
          <div><span>Saved for the steady plan</span><b>{money(s.steadyCash)}</b></div>
          <div><span>Waiting orders</span><b>{money(s.orders.filter((o) => o.status === 'waiting').reduce((a, o) => a + o.amount, 0))}</b></div>
        </div>
        <button type="button" className="b pri wide" onClick={() => setAdd(true)}>Add practice money</button>
      </Sheet>
      <AddMoney open={add} onClose={() => { setAdd(false); onClose() }} />
    </>
  )
}

export function Holdings() {
  const { s } = useStore()
  const value = holdingsValue(s.holdings)
  const parts = Object.values(s.holdings.reduce<Record<string, { cat: string; value: number }>>((m, h) => { const c = etf(h.code).category; m[c] = { cat: c, value: (m[c]?.value ?? 0) + h.units * price(h.code) }; return m }, {}))
  return (
    <Flow side="parent" title="Holdings" onBack={() => go('/p/invest')}>
      <div className="card"><div className="lbl">Total</div><div className="big">{money(value)}</div><MixBar parts={parts} /></div>
      <ul className="rows card">
        {s.holdings.map((h) => { const e = etf(h.code), v = h.units * price(h.code); return <li key={h.code}><a className="row-link" href={`#/p/fund/${h.code}`}><span className="dotc" style={{ background: FLORA[e.category].col }} /><span className="grow"><b>{e.short_name}</b><span className="muted one">{h.units.toFixed(3)} units · put in {money(h.invested)}</span></span><span className="num"><b>{money(v)}</b><span className={v >= h.invested ? 'up' : 'down'}>{signed(v - h.invested)}</span></span></a></li> })}
      </ul>
      <Disclaimer />
    </Flow>
  )
}

/* ------------------------------------------------------------------ fund browser + fund page */

const SORTS = { name: 'Name', y1: '1-year change', fee: 'Lowest fee', risk: 'Lowest risk' } as const
const RISK_ORDER = ['Lowest', 'Lower', 'Medium', 'Higher', 'Highest']

export function Funds({ pick }: { pick?: (code: string) => void }) {
  const [qq, setQ] = useState('')
  const [c, setC] = useState('all')
  const [sort, setSort] = useState<keyof typeof SORTS>('name')
  const list = useMemo(() => {
    const t = qq.trim().toLowerCase()
    const l = ETFS.filter((e) => (c === 'all' || e.category === c) && (!t || `${e.code} ${e.name} ${e.short_name}`.toLowerCase().includes(t)))
    return l.sort((x, y) => sort === 'name' ? x.short_name.localeCompare(y.short_name) : sort === 'fee' ? x.fee - y.fee : sort === 'risk' ? RISK_ORDER.indexOf(x.risk) - RISK_ORDER.indexOf(y.risk) : (QUOTES[y.code]?.y1_pct ?? 0) - (QUOTES[x.code]?.y1_pct ?? 0))
  }, [qq, c, sort])
  const [shown, more] = useMore(list, 6)
  const body = (
    <>
      <label className="search"><Icon n="search" size={18} /><span className="sr-only">Search funds</span><input type="search" placeholder="Search funds" value={qq} onChange={(e) => setQ(e.target.value)} /></label>
      <div className="chipsx" role="group" aria-label="Category">
        <button type="button" aria-pressed={c === 'all'} onClick={() => setC('all')}>All</button>
        {CATS.map((k) => <button key={k.code} type="button" aria-pressed={c === k.code} onClick={() => setC(k.code)}>{k.title}</button>)}
      </div>
      <div className="row sortrow"><span className="muted">{list.length} funds</span><label className="sortsel"><span>Sort</span><select value={sort} onChange={(e) => setSort(e.target.value as keyof typeof SORTS)}>{Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></div>
      <ul className="rows card">
        {shown.map((e) => (
          <li key={e.code}>{pick
            ? <button type="button" className="row-link" onClick={() => pick(e.code)}><FundRowInner code={e.code} /></button>
            : <a className="row-link" href={`#/p/fund/${e.code}`}><FundRowInner code={e.code} /></a>}</li>
        ))}
      </ul>
      {more}
    </>
  )
  if (pick) return body
  return <Flow side="parent" title="Choose a fund" onBack={() => go('/p/invest')}>{body}<Disclaimer /></Flow>
}
function FundRowInner({ code }: { code: string }) {
  const e = etf(code), q = QUOTES[code]
  return (
    <>
      <span className="dotc" style={{ background: FLORA[e.category].col }} />
      <span className="grow"><b>{e.short_name}</b><span className="muted one">{e.code} · {cat(e.category).title}</span></span>
      <Spark values={q.spark} />
      <span className="num"><b>{money(q.price)}</b><span className={(q.m1_pct ?? 0) >= 0 ? 'up' : 'down'}>{pctTxt(q.m1_pct ?? 0)} 1M</span></span>
    </>
  )
}

export function FundPage({ code }: { code: string }) {
  const { s, a } = useStore()
  const e = etf(code), q = QUOTES[code], k = cat(e.category)
  const [range, setRange] = useState('1M')
  const [moreFacts, setMoreFacts] = useState(false)
  const series = PRICES[code] ? sliceRange(PRICES[code], range) : q.spark.map((p, i) => ({ date: new Date(Date.parse(`${q.date}T00:00:00Z`) - (q.spark.length - 1 - i) * 1.35 * 86400000).toISOString().slice(0, 10), price: p }))
  const ch = (series[series.length - 1].price / series[0].price - 1) * 100
  const held = s.holdings.find((h) => h.code === code)
  return (
    <Flow side="parent" title={e.short_name} onBack={() => back2('/p/funds')} footer={<button type="button" className="b pri wide" onClick={() => { a.setBasket([{ code, amount: '100' }]); go('/p/order') }}>Buy</button>}>
      <div className="muted fundsub">{e.code} · {e.name}</div>
      <div className="big">{money(q.price)}</div>
      <div className={ch >= 0 ? 'up' : 'down'}>{pctTxt(ch)} over {range === '1M' ? '1 month' : range === '6M' ? '6 months' : 'this range'}</div>
      <TimeChart data={series} series={[{ key: 'price', colour: ch >= 0 ? '#1f7a45' : '#b4382f', fill: ch >= 0 ? '#1f7a4512' : '#b4382f10' }]} summary={`${e.short_name} price over ${range}: ${money(series[0].price)} to ${money(q.price)}.`} />
      <div className="row"><span className="muted">Made-up price, {longDate(q.date)}</span>{PRICES[code] && <RangeChips value={range} onChange={setRange} items={['1M', '6M']} />}</div>
      {held && <a className="card soft heldrow" href="#/p/holdings"><span>{TEEN.name} holds <b>{money(held.units * price(code))}</b></span><Icon n="chev" size={16} /></a>}
      <h2 className="sec">Key facts <Info title="What is an ETF?"><p>An ETF (exchange-traded fund) is one investment that holds many companies or bonds at once, so your money is spread out.</p><p className="muted">General information only. These funds and prices are made up for practice.</p></Info></h2>
      <div className={`facts card ${moreFacts ? '' : 'clamp'}`}>
        <div><span>Type</span><b>{k.title}</b></div>
        <div><span>Risk</span><b><RiskMeter r={e.risk} /> {e.risk}</b></div>
        <div><span>Yearly fee</span><b>{e.fee.toFixed(2)}% · {money(e.fee)} per $100</b></div>
        {moreFacts && <>
          <div className="wide"><span>What's inside</span><b className="norm">{e.description}</b></div>
          <div className="wide"><span>What it's for</span><b className="norm">{k.purpose}</b></div>
          <div className="wide"><span>How it moves</span><b className="norm">{k.moves}</b></div>
          <div><span>1-year change</span><b>{pctTxt(q.y1_pct ?? 0)}</b></div>
        </>}
      </div>
      <button type="button" className="more-btn" aria-expanded={moreFacts} onClick={() => setMoreFacts(!moreFacts)}>{moreFacts ? 'Less' : 'More'}</button>
      <Disclaimer />
    </Flow>
  )
}
const back2 = (fb: string) => { if (history.length > 1) history.back(); else go(fb) }
function RiskMeter({ r }: { r: string }) {
  const n = RISK_ORDER.indexOf(r) + 1
  return <span className="meter" aria-hidden="true">{[1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= n ? 'on' : ''} />)}</span>
}

/* ------------------------------------------------------------------ order flow */

export function OrderAmount() {
  const { s, a } = useStore()
  const [basket, setBasket] = useState(s.basket.length ? s.basket : [{ code: 'EX07', amount: '100' }])
  const [adding, setAdding] = useState(false)
  useEffect(() => { a.setBasket(basket) }, [basket]) // eslint-disable-line react-hooks/exhaustive-deps
  const total = r2(basket.reduce((x, b) => x + (Number(b.amount) || 0), 0))
  const bad = basket.find((b) => (Number(b.amount) || 0) < MIN_PER_ETF)
  const over = total > s.free
  const upd = (i: number, amount: string) => setBasket(basket.map((b, k) => (k === i ? { ...b, amount: amount.replace(/[^\d.]/g, '') } : b)))
  return (
    <Flow side="parent" title="How much?" step={1} of={3} onBack={() => back2('/p/funds')} onClose={() => go('/p/invest')}
      footer={<><div className="foot-sum"><span>Total</span><b>{money(total)}</b></div><button type="button" className="b pri wide" disabled={!!bad || over || !total} onClick={() => go('/p/order/review')}>Review</button></>}>
      {basket.map((b, i) => {
        const e = etf(b.code)
        return (
          <div key={b.code} className="card amt">
            <div className="row"><span className="row gap"><span className="dotc" style={{ background: FLORA[e.category].col }} /><b>{e.short_name}</b></span>{basket.length > 1 && <button type="button" className="b sm ghost" onClick={() => setBasket(basket.filter((_, k) => k !== i))}>Remove</button>}</div>
            <label className="bigmoney"><span className="sr-only">Amount for {e.short_name}</span><span aria-hidden="true">$</span><input inputMode="decimal" value={b.amount} onChange={(ev) => upd(i, ev.target.value)} /></label>
            <div className="picks">{[50, 100, 200].map((v) => <button key={v} type="button" aria-pressed={b.amount === String(v)} onClick={() => upd(i, String(v))}>{whole(v)}</button>)}</div>
            {(Number(b.amount) || 0) < MIN_PER_ETF && <p className="err" role="alert">At least {whole(MIN_PER_ETF)} per fund.</p>}
          </div>
        )
      })}
      <button type="button" className="b dash wide" onClick={() => setAdding(true)}><Icon n="plus" size={18} />Add another fund</button>
      <p className="hint">Min {whole(MIN_PER_ETF)} per fund · <b>{money(s.free)}</b> free in the wallet{over ? ' — that’s less than the total.' : ''}</p>
      <Sheet open={adding} onClose={() => setAdding(false)} title="Add a fund">
        <Funds pick={(code) => { if (!basket.some((b) => b.code === code)) setBasket([...basket, { code, amount: '50' }]); setAdding(false) }} />
      </Sheet>
    </Flow>
  )
}

export function OrderReview() {
  const { s, a } = useStore()
  const [tick, setTick] = useState(s.ack)
  const total = r2(s.basket.reduce((x, b) => x + Number(b.amount), 0))
  if (!s.basket.length) return <Flow side="parent" title="Nothing to review" onBack={() => go('/p/funds')}><a className="b wide" href="#/p/funds">Choose a fund</a></Flow>
  return (
    <Flow side="parent" title="Check and confirm" step={2} of={3} onBack={() => go('/p/order')} onClose={() => go('/p/invest')}
      footer={<button type="button" className="b pri wide" disabled={!tick} onClick={() => { if (!s.ack) a.acknowledge(); a.placeOrder(); go('/p/order/done') }}>Confirm {money(total)}</button>}>
      <ul className="rows card">
        {s.basket.map((b) => <li key={b.code} className="row-static"><span className="dotc" style={{ background: FLORA[etf(b.code).category].col }} /><span className="grow"><b>{etf(b.code).short_name}</b><span className="muted one">{b.code}</span></span><b>{money(Number(b.amount))}</b></li>)}
      </ul>
      <div className="facts card">
        <div className="wide"><span>When it buys</span><b>{s.marketOpen ? 'Now, at the current price' : `${openText()}, when the market opens`}</b>{!s.marketOpen && <span>in {countdown(Date.parse('2026-12-13T23:00:00Z') - nowMs())}</span>}</div>
        <div><span>Wallet after</span><b>{money(s.free - total)}</b></div>
        <div><span>For</span><b>{TEEN.name}</b></div>
      </div>
      {!s.marketOpen && <p className="hint">You can cancel a waiting order until then.</p>}
      {!s.ack && (
        <label className="ack"><input type="checkbox" checked={tick} onChange={(e) => setTick(e.target.checked)} /><span>I understand this is general information, not advice, and uses practice money only. <span className="muted">(Asked once.)</span></span></label>
      )}
      <Disclaimer />
    </Flow>
  )
}

export function OrderDone() {
  const { s } = useStore()
  const o = s.orders.find((x) => x.id === s.lastOrder)
  if (!o) return <Flow side="parent" title="Order" onBack={() => go('/p/invest')}><a className="b wide" href="#/p/invest">Back to Invest</a></Flow>
  const first = etf(o.lines[0].code)
  const plant = FLORA[first.category].plant.toLowerCase()
  return (
    <Flow side="parent" title={o.status === 'filled' ? 'Bought!' : 'Order placed'} step={3} of={3} onBack={() => go('/p/invest')}
      footer={<div className="two"><a className="b" href="#/p/orders">View order</a><a className="b pri" href="#/p/invest">Done</a></div>}>
      <div className="done-hero">
        <SeedPlanting />
        <p className="lead-big">{o.status === 'filled' ? `Bought at ${money(o.lines[0].price!)}` : `${TEEN.name}'s ${plant} arrives ${openText()}`}</p>
        <p className="muted">{money(o.amount)} · {o.lines.map((l) => etf(l.code).short_name).join(' + ')}</p>
        <p className="live-note"><span className="pulse" aria-hidden="true" />{TEEN.name}'s phone shows it now</p>
      </div>
    </Flow>
  )
}

export function Orders() {
  const { s, a } = useStore()
  const [list, more] = useMore(s.orders)
  return (
    <Flow side="parent" title="Orders" onBack={() => go('/p/invest')}>
      {list.map((o) => <OrderCard key={o.id} o={o} hi={o.id === s.lastOrder} onCancel={() => a.cancelOrder(o.id)} />)}
      {more}
      <Disclaimer />
    </Flow>
  )
}
function OrderCard({ o, hi, onCancel }: { o: Order; hi: boolean; onCancel: () => void }) {
  const kind = o.kind === 'now' ? 'Invest now' : o.kind === 'steady' ? 'Steady plan' : `Milestone · Level ${o.level}`
  return (
    <article className={`card order ${hi ? 'hi' : ''}`}>
      <div className="row"><b>{money(o.amount)} · {kind}</b><span className={`st ${o.status}`}>{o.status === 'waiting' ? 'Waiting' : o.status === 'filled' ? 'Filled' : 'Cancelled'}</span></div>
      <div className="muted">{o.lines.map((l) => `${etf(l.code).short_name}${l.price ? ` at ${money(l.price)}` : ''}`).join(' · ')}</div>
      <div className="muted">Placed {when(o.placed_at)}{o.filled_at ? ` · filled ${when(o.filled_at)}` : ''}</div>
      {o.status === 'waiting' && (
        <div className="row" style={{ marginTop: 8 }}>
          <span className="muted">Buys {openText()}</span>
          {o.kind !== 'milestone' ? <button type="button" className="b sm" onClick={onCancel}>Cancel</button> : <span className="muted">Milestone orders can't be cancelled</span>}
        </div>
      )}
    </article>
  )
}

/* ------------------------------------------------------------------ steady plan + milestones */

export function Steady() {
  const { s, a } = useStore()
  const [edit, setEdit] = useState(false)
  const [d, setD] = useState(s.steady)
  return (
    <Flow side="parent" title="Steady plan" onBack={() => go('/p/invest')}>
      <div className="card">
        <div className="big">{money(s.steady.amount)} <span className="muted small">{s.steady.frequency}</span></div>
        <div className="muted">Next on {longDate(s.steady.next)} at 9 am</div>
        <MixBar parts={Object.entries(s.steady.split).map(([c, p]) => ({ cat: etf(c).category, value: p }))} />
      </div>
      <div className="facts card">
        <div><span>Invests once the wallet has</span><b>{money(s.steady.auto)}</b></div>
        <div><span>Saved so far</span><b>{money(s.steadyCash)}</b></div>
        <div className="wide"><span>Split</span><b className="norm">{Object.entries(s.steady.split).map(([c, p]) => `${p}% ${etf(c).short_name}`).join(' · ')}</b></div>
      </div>
      <h2 className="sec">How it works <Info title="Steady plan"><p>Practice money is added on the due day at 9 am Sydney time. Once {money(s.steady.auto)} has built up, it's invested in the split above.</p></Info></h2>
      <button type="button" className="b pri wide" onClick={() => setEdit(true)}>Change plan</button>
      <Disclaimer />
      <Sheet open={edit} onClose={() => setEdit(false)} title="Change steady plan">
        <label className="fld"><span>Amount</span><span className="money-in"><span aria-hidden="true">$</span><input inputMode="decimal" value={String(d.amount)} onChange={(e) => setD({ ...d, amount: Number(e.target.value.replace(/[^\d.]/g, '')) || 0 })} /></span></label>
        <div className="lbl">How often</div>
        <Segments label="How often" value={d.frequency} onChange={(v) => setD({ ...d, frequency: v })} items={[{ v: 'weekly', label: 'Weekly' }, { v: 'fortnightly', label: 'Fortnightly' }, { v: 'monthly', label: 'Monthly' }]} />
        <label className="fld"><span>Invest once it reaches (min $100)</span><span className="money-in"><span aria-hidden="true">$</span><input inputMode="decimal" value={String(d.auto)} onChange={(e) => setD({ ...d, auto: Number(e.target.value.replace(/[^\d.]/g, '')) || 0 })} /></span></label>
        <button type="button" className="b pri wide" disabled={d.auto < 100 || d.amount <= 0} onClick={() => { a.set({ steady: d }); setEdit(false) }}>Save plan</button>
      </Sheet>
    </Flow>
  )
}

export function Milestones() {
  const { s, a, milestoneDue } = useStore()
  const [edit, setEdit] = useState(false)
  const [amt, setAmt] = useState(String(s.milestoneAmount))
  const [perk, setPerk] = useState(s.nextPerk)
  return (
    <Flow side="parent" title="Milestones" onBack={() => go('/p/invest')}>
      <div className={`card ms-now ${milestoneDue ? 'gold' : ''}`}>
        <div className="row"><b>Level {s.level + 1}</b><span className="muted">{Math.min(s.credits, s.milestoneAmount)} / {s.milestoneAmount} credits</span></div>
        <div className="bar"><span style={{ width: `${Math.min(100, (s.credits / s.milestoneAmount) * 100)}%` }} /></div>
        <div className="muted">Invests {money(s.milestoneAmount)} · unlocks “{s.nextPerk}”</div>
        {milestoneDue && <a className="b pri wide" href="#/p/milestone" style={{ marginTop: 12 }}>Review and approve</a>}
      </div>
      <h2 className="sec">Reached</h2>
      <ol className="timeline">
        {Array.from({ length: s.level }, (_, i) => i + 1).reverse().map((l) => <li key={l}><span className="tl-dot" aria-hidden="true"><Icon n="check" size={14} /></span><span><b>Level {l}</b><span className="muted one">{money(100)} invested · {l === s.level ? s.perk : 'Movie night'}</span></span></li>)}
      </ol>
      <button type="button" className="b wide" onClick={() => setEdit(true)}>Milestone settings</button>
      <Disclaimer />
      <Sheet open={edit} onClose={() => setEdit(false)} title="Milestone settings">
        <label className="fld"><span>Amount per level (at least $100)</span><span className="money-in"><span aria-hidden="true">$</span><input inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^\d.]/g, ''))} /></span></label>
        <p className="hint">Each level needs that many credits.</p>
        <label className="fld"><span>Perk for the next level</span><input value={perk} onChange={(e) => setPerk(e.target.value)} /></label>
        <button type="button" className="b pri wide" disabled={Number(amt) < 100} onClick={() => { a.set({ milestoneAmount: Number(amt), nextPerk: perk }); setEdit(false) }}>Save</button>
      </Sheet>
    </Flow>
  )
}

export function MilestoneFlow({ step }: { step: 1 | 2 | 3 }) {
  const { s, a, milestoneDue } = useStore()
  const [tick, setTick] = useState(s.ack)
  const lvl = step === 3 ? s.level : s.level + 1
  if (step < 3 && !milestoneDue) return (
    <Flow side="parent" title="Not reached yet" onBack={() => go('/p/milestones')}>
      <p className="muted">{TEEN.name} has {s.credits} of {s.milestoneAmount} credits. Approve the two waiting tasks to reach Level 2 in this preview, or use “Jump to Level 2” on the preview index.</p>
      <a className="b wide" href="#/p/tasks">Go to Tasks</a>
    </Flow>
  )
  if (step === 1) return (
    <Flow side="parent" title={`${TEEN.name} reached Level ${lvl}`} step={1} of={3} onBack={() => go('/p')} onClose={() => go('/p')} footer={<button type="button" className="b pri wide" onClick={() => go('/p/milestone/confirm')}>Next</button>}>
      <div className="card ms-hero"><Ring100 /><div><b>{s.credits} credits</b><span className="muted one">earned from tasks and lessons</span></div></div>
      <div className="facts card">
        <div><span>Invests</span><b>{money(s.milestoneAmount)}</b></div>
        <div><span>Split</span><b className="norm">50% World Shares · 50% Bonds</b></div>
        <div><span>Perk</span><b>{s.nextPerk}</b></div>
        <div><span>Unlocks</span><b className="norm">New topic: Earning and banking</b></div>
      </div>
    </Flow>
  )
  if (step === 2) return (
    <Flow side="parent" title="Confirm" step={2} of={3} onBack={() => go('/p/milestone')} onClose={() => go('/p')}
      footer={<button type="button" className="b pri wide" disabled={!tick || s.free < s.milestoneAmount} onClick={() => { if (!s.ack) a.acknowledge(); a.approveMilestone(); go('/p/milestone/done') }}>Approve and invest {money(s.milestoneAmount)}</button>}>
      <div className="facts card">
        <div><span>From the wallet</span><b>{money(s.milestoneAmount)}</b></div>
        <div><span>Wallet after</span><b>{money(s.free - s.milestoneAmount)}</b></div>
        <div className="wide"><span>When it buys</span><b>{s.marketOpen ? 'Now, at the current price' : `${openText()}, when the market opens`}</b></div>
      </div>
      <p className="hint">Milestone orders can't be cancelled once approved.</p>
      {!s.ack && <label className="ack"><input type="checkbox" checked={tick} onChange={(e) => setTick(e.target.checked)} /><span>I understand this is general information, not advice, and uses practice money only.</span></label>}
      <Disclaimer />
    </Flow>
  )
  return (
    <Flow side="parent" title={`Level ${lvl} reached!`} step={3} of={3} onBack={() => go('/p')} footer={<a className="b pri wide" href="#/p">Done</a>}>
      <div className="done-hero celebrate">
        <Confetti />
        <div className="lvl-badge" aria-hidden="true"><span>{lvl}</span></div>
        <p className="lead-big">{money(s.milestoneAmount)} invested for {TEEN.name}</p>
        <p className="muted">{s.perk} unlocked · New topic: Earning and banking</p>
        <p className="live-note"><span className="pulse" aria-hidden="true" />{TEEN.name}'s phone is celebrating too</p>
      </div>
    </Flow>
  )
}
function Ring100() {
  return <div className="ring-done" aria-hidden="true"><span>100</span></div>
}

/* ------------------------------------------------------------------ Activity */

/** "Task approved · Mow the lawn" → name "Mow the lawn", type "Task approved". */
const actName = (r: ActRow) => { const i = r.title.indexOf(' · '); return i < 0 ? r.title : r.title.slice(i + 3) }
const actType = (r: ActRow) => { const i = r.title.indexOf(' · '); return i < 0 ? (r.kind === 'account' ? 'Account' : 'Update') : r.title.slice(0, i) }
const KINDS = [['all', 'All'], ['money', 'Money'], ['tasks', 'Tasks'], ['learning', 'Learning'], ['account', 'Account']] as const
export function Activity() {
  const [k, setK] = useState<string>('all')
  const [open, setOpen] = useState<ActRow | null>(null)
  const rows = ACTIVITY.filter((r) => (k === 'all' || r.kind === k) && !/Feed the dog/.test(r.title))
  const [list, more] = useMore(rows, 20)
  return (
    <PShell title="Activity">
      <div className="chipsx" role="group" aria-label="Show">{KINDS.map(([v, l]) => <button key={v} type="button" aria-pressed={k === v} onClick={() => setK(v)}>{l}</button>)}</div>
      <ul className="rows card act">
        {list.map((r) => (
          <li key={r.id}><button type="button" className="row-link" onClick={() => setOpen(r)}>
            <span className={`ai k-${r.kind}`} aria-hidden="true"><Icon n={r.kind === 'money' ? 'wallet' : r.kind === 'tasks' ? 'approve' : r.kind === 'learning' ? 'learn' : 'info'} size={18} /></span>
            <span className="grow"><b className="one">{actName(r)}</b><span className="muted one">{actType(r)} · {r.who} · {ago(r.at)}</span></span>
            {r.amount && <span className="amt">{r.amount}</span>}
          </button></li>
        ))}
      </ul>
      {more}
      <p className="hint">Every approval and money action is kept here. Nothing can be edited or deleted.</p>
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.title ?? ''}>
        {open && (
          <div className="facts">
            <div><span>When</span><b>{when(open.at)}</b></div>
            <div><span>Who</span><b>{open.who}</b></div>
            {open.teen && <div><span>Teen</span><b>{open.teen}</b></div>}
            {open.amount && <div><span>Amount</span><b>{open.amount}</b></div>}
            {open.status && <div><span>Status</span><b>{open.status}</b></div>}
            {open.sub && <div className="wide"><span>Details</span><b className="norm">{open.sub}</b></div>}
          </div>
        )}
      </Sheet>
    </PShell>
  )
}

/* ------------------------------------------------------------------ What Jamie sees + account pages */

export function WhatTeenSees() {
  return (
    <Flow side="teen" title={`What ${TEEN.name} sees`} onBack={() => go('/p')}>
      <p className="hint">Read-only: this is {TEEN.name}'s Garden tab right now.</p>
      <GardenBody readOnly />
    </Flow>
  )
}

const MORE: Record<string, [string, ReactNode]> = {
  family: ['Family settings', <><p className="muted">Family name, teens, milestone defaults and automatic module credits. (Tasks now live in the Tasks tab.)</p><a className="b wide" href="#/p/more/delete">Delete our family's data</a></>],
  details: ['Your details', <p className="muted">Name and email. Same as today.</p>],
  security: ['Security', <p className="muted">Password and two-step verification (authenticator app). Same as today.</p>],
  docs: ['Documents and disclosures', <ul className="rows card"><li className="row-static">Privacy</li><li className="row-static">General information, not advice</li><li className="row-static">How practice prices work</li></ul>],
  help: ['Help', <><a className="b wide" href="#/onboard/parent">See the intro again</a><p className="muted">Short answers to common questions, as today.</p></>],
  feedback: ['Feedback', <p className="muted">Send the founders a note. Same as today.</p>],
  'add-teen': ['Add a teen', <p className="muted">Same as today: nickname, age band, avatar, consent, then an invite code.</p>],
  delete: ["Delete our family's data", <p className="muted">Same as today.</p>],
}
export function MorePage({ id }: { id: string }) {
  const [t, body] = MORE[id] ?? ['Not found', null]
  return <Flow side="parent" title={t} onBack={() => go('/p')}>{body}<p className="hint">Preview: this screen keeps today's content; only its place in the menu changes.</p></Flow>
}

