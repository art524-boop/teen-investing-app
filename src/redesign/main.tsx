import { createRoot } from 'react-dom/client'
import '@fontsource/lexend/latin-400.css'
import '@fontsource/lexend/latin-600.css'
import '@fontsource/lexend/latin-700.css'
import './rd.css'
import { Announcer, StoreProvider, useRoute } from './core'
import { RewardOverlay } from './rewards'
import { Index, Onboarding, Start } from './misc'
import {
  Activity, AddTaskFlow, FundPage, Funds, Holdings, Invest, MilestoneFlow, Milestones, MorePage, OrderAmount, OrderDone, OrderReview, Orders,
  ParentHome, ParentTasks, Steady, TaskScreen, WhatTeenSees,
} from './parent'
import { LearnPath, Me, ModuleCards, Quiz, QuizResult, TeenActivity, TeenFund, TeenGarden, TeenMoney, TeenTasks, TopicScreen } from './teen'

function Screen() {
  const { path } = useRoute()
  const seg = path.split('/').filter(Boolean)
  const [a, b, c] = seg
  if (!a) return <Index />
  if (a === 'start') return <Start />
  if (a === 'onboard') return <Onboarding key={b} role={b === 'teen' ? 'teen' : 'parent'} />
  if (a === 'p') {
    switch (b) {
      case undefined: return <ParentHome />
      case 'tasks': return c === 'new' ? <AddTaskFlow /> : <ParentTasks key={location.hash} />
      case 'task': return <TaskScreen key={c} id={c} />
      case 'invest': return <Invest />
      case 'holdings': return <Holdings />
      case 'funds': return <Funds />
      case 'fund': return <FundPage key={c} code={c} />
      case 'order': return c === 'review' ? <OrderReview /> : c === 'done' ? <OrderDone /> : <OrderAmount />
      case 'orders': return <Orders />
      case 'steady': return <Steady />
      case 'milestones': return <Milestones />
      case 'milestone': return <MilestoneFlow key={c ?? 'r'} step={c === 'confirm' ? 2 : c === 'done' ? 3 : 1} />
      case 'activity': return <Activity />
      case 'sees': return <WhatTeenSees />
      case 'more': return <MorePage key={c} id={c} />
    }
  }
  if (a === 't') {
    switch (b) {
      case undefined: return <TeenGarden />
      case 'tasks': return <TeenTasks />
      case 'learn': return <LearnPath />
      case 'topic': return <TopicScreen key={c} id={Number(c)} />
      case 'module': return <ModuleCards key={c} id={c} />
      case 'quiz': return <Quiz key={c + location.hash} id={c} />
      case 'result': return <QuizResult key={location.hash} id={c} />
      case 'money': return <TeenMoney />
      case 'fund': return <TeenFund key={c} code={c} />
      case 'activity': return <TeenActivity />
      case 'me': return <Me />
    }
  }
  return <Index />
}

createRoot(document.getElementById('root')!).render(
  <StoreProvider>
    <Screen />
    <RewardOverlay />
    <Announcer />
  </StoreProvider>,
)
