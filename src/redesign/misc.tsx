import { useState } from 'react'
import { Banner, Icon, PARENT, TEEN, go, money, useStore, type Reward } from './core'

/* ------------------------------------------------------------------ Start screen */

export function Start() {
  return (
    <div className="rd-app start">
      <Banner />
      <main className="rd-main startmain">
        <div className="brand"><span className="logo" aria-hidden="true">🌱</span>Teen Invest</div>
        <EarnInvestGrow />
        <h1 className="start-h">Teens earn credits by doing tasks and learning. Parents turn credits into practice investments. Watch the garden grow.</h1>
        <div className="start-btns">
          <a className="b pri wide" href="#/onboard/parent">I'm a parent</a>
          <a className="b wide teenbtn" href="#/onboard/teen">I'm a teen</a>
        </div>
        <p className="hint center">Practice money only — no real money, no bank details.</p>
      </main>
    </div>
  )
}

function EarnInvestGrow() {
  return (
    <ol className="eig" aria-label="How it works: earn, invest, grow">
      <li><span className="eig-ic" aria-hidden="true"><svg viewBox="0 0 48 48" width="44" height="44"><circle cx="24" cy="24" r="17" fill="#ffc83d" /><circle cx="24" cy="24" r="12" fill="none" stroke="#c99400" strokeWidth="2" /><text x="24" y="29" textAnchor="middle" fontSize="14" fontWeight="700" fill="#6e5100">10</text></svg></span><b>Earn</b><span>tasks and lessons</span></li>
      <li aria-hidden="true" className="arrow">→</li>
      <li><span className="eig-ic" aria-hidden="true"><svg viewBox="0 0 48 48" width="44" height="44"><rect x="8" y="12" width="32" height="24" rx="5" fill="#1f6b4f" /><path d="M14 30l6-7 5 4 8-9" stroke="#fff" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg></span><b>Invest</b><span>parent turns credits into funds</span></li>
      <li aria-hidden="true" className="arrow">→</li>
      <li><span className="eig-ic" aria-hidden="true"><svg viewBox="0 0 48 48" width="44" height="44"><ellipse cx="24" cy="40" rx="16" ry="4" fill="#82c674" /><path d="M24 40V22" stroke="#4f8f3a" strokeWidth="3" strokeLinecap="round" /><ellipse cx="17" cy="22" rx="8" ry="4" fill="#6cbf5a" transform="rotate(-25 17 22)" /><ellipse cx="31" cy="18" rx="8" ry="4" fill="#6cbf5a" transform="rotate(25 31 18)" /><circle cx="24" cy="14" r="5" fill="#2f9a4f" /></svg></span><b>Grow</b><span>the garden grows</span></li>
    </ol>
  )
}

/* ------------------------------------------------------------------ onboarding: 3 skippable cards per role */

const CARDS = {
  parent: [
    ['🪙', 'Your teen earns credits', 'Add tasks and approve them. Lessons earn credits too. 1 credit stands for $1 of your pledge.'],
    ['⭐', 'Credits unlock milestones', 'When your teen reaches a level, you approve it and that amount is invested with practice money.'],
    ['🌳', 'They watch it grow', 'Each fund becomes a plant in their garden. The garden never shrinks, even when prices dip.'],
  ],
  teen: [
    ['✅', 'Do tasks, earn credits', 'Mark a task done and your parent approves it. “Not yet” never costs you anything.'],
    ['📘', 'Learn and level up', 'Short lessons with a 10-question quiz. Pass with 8 to earn 3 credits.'],
    ['🌱', 'Grow your garden', 'Every level invests practice money for you, and a plant appears in your garden.'],
  ],
}
export function Onboarding({ role }: { role: 'parent' | 'teen' }) {
  const [i, setI] = useState(0)
  const cards = CARDS[role]
  const done = () => go(role === 'parent' ? '/p' : '/t')
  const [icon, title, text] = cards[i]
  return (
    <div className={`rd-app ${role} onboard`}>
      <Banner />
      <header className="rd-flowtop">
        {i > 0 ? <button type="button" className="icon-btn" onClick={() => setI(i - 1)} aria-label="Back"><Icon n="back" /></button> : <a className="icon-btn" href="#/start" aria-label="Back"><Icon n="back" /></a>}
        <div className="grow" />
        <button type="button" className="b sm ghost" onClick={done}>Skip</button>
      </header>
      <main className="rd-main ob">
        <div className="ob-art" aria-hidden="true">{icon}</div>
        <h1 className="ob-h" tabIndex={-1}>{title}</h1>
        <p className="ob-p">{text}</p>
        <div className="dots" role="img" aria-label={`Card ${i + 1} of 3`}>{cards.map((_, j) => <i key={j} className={j === i ? 'on' : ''} />)}</div>
      </main>
      <div className="rd-footer"><button type="button" className="b pri wide" onClick={() => (i < 2 ? setI(i + 1) : done())}>{i < 2 ? 'Next' : role === 'parent' ? 'Get started' : 'Let’s go'}</button></div>
    </div>
  )
}

/* ------------------------------------------------------------------ preview index: every screen and how to reach it */

const P_SCREENS: [string, string, string][] = [
  ['/start', 'Start screen', 'First screen of the app'],
  ['/onboard/parent', 'Parent intro (3 cards)', 'Start → I’m a parent'],
  ['/p', 'Home', 'Tab 1'],
  ['/p?fresh', 'Home — new family checklist', 'Home until the 5 steps are done'],
  ['/p/tasks', 'Tasks — To approve', 'Tab 2'],
  ['/p/tasks?seg=tasks', 'Tasks — Tasks list', 'Tab 2 → Tasks'],
  ['/p/tasks?seg=ideas', 'Tasks — Ideas & shout-outs', 'Tab 2 → Ideas & shout-outs'],
  ['/p/tasks/new', 'Add task (3 steps)', 'Tasks → + Add task, or Home → Add task'],
  ['/p/task/c9742c1c-788e-48df-931b-9b3b5c455c5b', 'Task screen (edit, archive)', 'Tasks → a task'],
  ['/p/invest', 'Invest overview', 'Tab 3'],
  ['/p/holdings', 'All holdings', 'Invest → See all holdings'],
  ['/p/funds', 'Fund browser', 'Invest → Invest'],
  ['/p/fund/EX07', 'Fund page', 'Fund browser → a fund'],
  ['/p/order', 'Order 1 · Amount', 'Fund page → Buy'],
  ['/p/order/review', 'Order 2 · Review', 'Amount → Review'],
  ['/p/orders', 'Orders', 'Invest → Orders'],
  ['/p/steady', 'Steady plan', 'Invest → Steady plan'],
  ['/p/milestones', 'Milestones', 'Invest → Milestones'],
  ['/p/milestone', 'Milestone approval (3 steps)', 'Home → Needs you → Level 2 reached'],
  ['/p/activity', 'Activity', 'Tab 4'],
  ['/p/sees', 'What Jamie sees', 'Home → garden card'],
  ['/p/more/help', 'Help (intro again)', 'Avatar → Help'],
]
const T_SCREENS: [string, string, string][] = [
  ['/onboard/teen', 'Teen intro (3 cards)', 'Start → I’m a teen'],
  ['/t', 'Garden', 'Tab 1'],
  ['/t/tasks', 'Tasks', 'Tab 2'],
  ['/t/learn', 'Learn path', 'Tab 3'],
  ['/t/topic/3', 'Topic', 'Learn → a topic'],
  ['/t/module/m6', 'Key-point cards', 'Topic → a lesson'],
  ['/t/quiz/m6', 'Quiz (focus mode)', 'Key points → Start quiz'],
  ['/t/money', 'Money', 'Tab 4'],
  ['/t/fund/EX07', 'Fund (plant card)', 'Money → a plant card'],
  ['/t/activity', 'Activity', 'Money → See all'],
  ['/t/me', 'Me', 'Avatar (top right)'],
]

export function Index() {
  const { s, a, milestoneDue } = useStore()
  return (
    <div className="rd-app index">
      <Banner />
      <main className="rd-main">
        <h1 className="flowh">Stage 10 redesign — preview</h1>
        <p className="muted">A clickable preview with sample data from the demo family. Nothing here touches the real app or its data; changes stay in this tab and reset when you reload.</p>

        <section className="card">
          <h2 className="h3">Preview switches</h2>
          <label className="switch"><input type="checkbox" checked={s.marketOpen} onChange={(e) => a.set({ marketOpen: e.target.checked })} /><span>Market open (orders buy straight away)</span></label>
          <label className="switch"><input type="checkbox" checked={s.reduced} onChange={(e) => a.set({ reduced: e.target.checked })} /><span>Reduced motion (animations become fades)</span></label>
          <label className="switch"><input type="checkbox" checked={s.fresh} onChange={(e) => a.set({ fresh: e.target.checked, checklist: [] })} /><span>New family (Home shows the checklist)</span></label>
          <div className="two" style={{ marginTop: 10 }}>
            <button type="button" className="b sm" disabled={milestoneDue} onClick={() => a.set({ credits: 100 })}>Jump to Level 2</button>
            <button type="button" className="b sm" onClick={a.reset}>Reset data</button>
          </div>
          <p className="hint">{TEEN.name} has {s.credits} credits · wallet {money(s.free)}. Approving both waiting tasks takes {TEEN.name} to 101.</p>
        </section>

        <h2 className="sec">Parent ({PARENT.name})</h2>
        <ScreenList items={P_SCREENS} />
        <h2 className="sec">Teen ({TEEN.name})</h2>
        <ScreenList items={T_SCREENS} />
        <h2 className="sec">Reward moments</h2>
        <RewardButtons />
      </main>
    </div>
  )
}
function ScreenList({ items }: { items: [string, string, string][] }) {
  const { a } = useStore()
  return (
    <ul className="rows card">
      {items.map(([to, t, how]) => (
        <li key={to}><a className="row-link" href={`#${to.replace('?fresh', '')}`} onClick={() => { if (to.endsWith('?fresh')) a.set({ fresh: true, checklist: [] }); else if (to === '/p') a.set({ fresh: false }) }}>
          <span className="grow"><b>{t}</b><span className="muted one">{how}</span></span><Icon n="chev" size={18} />
        </a></li>
      ))}
    </ul>
  )
}

const DEMO_REWARDS: [string, Reward][] = [
  ['Task approved (+10 credits, ring fills)', { kind: 'credits', title: '+10 credits', sub: 'Wash the car approved by Alex', credits: 10, from: 81, to: 91 }],
  ['Order placed (seed planted)', { kind: 'order', title: 'Alex planted a seed', sub: '$50.00 · arrives Mon 10:00 am', cat: 'gl' }],
  ['Order filled', { kind: 'filled', title: '$50.00 planted', sub: 'Bought at $81.79', cat: 'gl' }],
  ['New plant arrives', { kind: 'plant', title: 'A new wattle!', sub: '$100.00 invested in Australian shares for you', cat: 'au' }],
  ['Lesson passed (confetti, +3)', { kind: 'module', title: '+3 credits', sub: 'You passed Shares and ETFs', credits: 3, from: 81, to: 84 }],
  ['Milestone reached', { kind: 'milestone', title: 'Level 2 reached!', sub: '$100.00 invested for you · Pizza night unlocked · New topic: Earning and banking' }],
  ['Badge earned', { kind: 'badge', title: 'Badge: First topic done', sub: 'You finished every lesson in Investing basics', badge: '🎓' }],
]
function RewardButtons() {
  const { celebrate } = useStore()
  return (
    <ul className="rows card">
      {DEMO_REWARDS.map(([label, r]) => <li key={label}><button type="button" className="row-link" onClick={() => celebrate(r)}><span className="grow"><b>{label}</b></span><span className="muted">Play</span></button></li>)}
    </ul>
  )
}
