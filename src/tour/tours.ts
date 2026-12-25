// Stage 12: the two guided tours. Each step is one or more "beats": one control in the spotlight,
// one short sentence (15 words or fewer), and one thing to do on the real screen.
// No beat gives credits or money: credits only come from real tasks, shout-outs and lessons.
import type { TourRole } from './store'

export interface TourCtx {
  teen: string
  teenId: string | null
  parent: string
  /** Credits per level (= dollars per milestone). */
  z: number
  nextLevel: number
  moduleId: string | null
  /** The teen chose the plainer home, so the garden is on its own screen. */
  plain: boolean
  /** The last tour event's details (e.g. the order just placed). */
  last: Record<string, unknown>
  has: (sel: string) => boolean
}
type F<T> = T | ((c: TourCtx) => T)
export interface Beat {
  /** Where this beat happens (opened automatically when the beat starts). */
  path?: F<string | null>
  /** Pages this beat shows on. */
  on: RegExp
  target?: F<string | null>
  text: F<string>
  /** 'next': a Next button. 'click': tapping the spotlighted control. Anything else: a tour event. */
  wait: F<string>
  /** Also move on when this tour event arrives. */
  orEvent?: string
  cta?: { label: string; to: F<string> }
  reward?: 'coin' | 'seed' | 'check' | 'confetti'
  /** Leave this beat out. */
  skip?: (c: TourCtx) => boolean
}
export interface Step { key: string; title: string; beats: Beat[] }

export const val = <T,>(v: F<T>, c: TourCtx): T => (typeof v === 'function' ? (v as (c: TourCtx) => T)(c) : v)

const PARENT: Step[] = [
  {
    key: 'teen', title: 'Add your teen', beats: [
      { path: '/parent/add-teen', on: /^\/parent\/add-teen$/, target: '[data-tour="nickname"]', text: 'Pick a nickname, age and avatar. No email needed.', wait: 'teen-added' },
      { on: /^\/parent\/add-teen$/, target: '[data-tour="invite"]', text: 'Send this code to your teen. They use it once to join.', wait: 'next', reward: 'check' },
    ],
  },
  {
    key: 'task', title: 'Add a first task', beats: [
      { path: '/parent/tasks/new', on: /^\/parent\/tasks\/new$/, target: '[data-tour="templates"]', text: 'Pick a template or write your own, then save it.', wait: 'task-added' },
      { on: /^\/parent/, text: (c) => `Task saved. ${c.teen} will see this instantly.`, wait: 'next', reward: 'check' },
    ],
  },
  {
    // Stage 13: each of the three ways to invest has a "Show me" on its real screen (nothing is saved).
    key: 'milestone', title: 'Set the milestone', beats: [
      { path: '/parent/invest/milestones', on: /^\/parent\/invest\/milestones$/, target: '[data-tour="milestone-show"]', text: 'Tap Show me to watch a level fill up. Nothing is saved.', wait: 'milestone-shown', orEvent: 'milestone-saved' },
      { on: /^\/parent\/invest\/milestones$/, target: '[data-tour="milestone"]', text: (c) => `Every ${c.z} credits, you invest $${c.z}.`, wait: 'next', orEvent: 'milestone-saved' },
    ],
  },
  {
    key: 'money', title: 'Add money', beats: [
      { path: '/parent/invest?add=1', on: /^\/parent\/invest$/, target: '[data-tour="keypad"]', text: 'Type any amount, then add it.', wait: 'money-added' },
      { on: /^\/parent\/invest$/, target: '[data-tour="money-done"]', text: 'Money on its way to the cash account. Now you can try an investment.', wait: 'next', reward: 'coin' },
    ],
  },
  {
    key: 'invest', title: 'Try an investment', beats: [
      { path: '/parent/invest/funds', on: /^\/parent\/invest\/funds$/, target: '[data-tour="fund"]', text: 'Pick a fund to see what is inside.', wait: 'click' },
      { on: /^\/parent\/invest\/etf\//, target: '[data-tour="buy"]', text: (c) => `Tap Buy to plant a seed in ${c.teen}'s garden.`, wait: 'click' },
      { on: /^\/parent\/invest\/order$/, target: '[data-tour="order-amount"]', text: 'Type an amount. The seed shows what you would plant.', wait: 'next' },
      { on: /^\/parent\/invest\/order$/, target: '[data-tour="order-next"]', text: 'Review it, then confirm. Nothing is bought until you confirm.', wait: 'order-placed' },
      {
        on: /^\/parent/, reward: 'seed', wait: 'next',
        text: (c) => c.last.status === 'waiting'
          ? `It buys ${String(c.last.opens ?? 'when the market opens')} — ${c.teen} sees a seedling now.`
          : `Bought! ${c.teen}'s garden has a new plant.`,
      },
    ],
  },
  {
    key: 'steady', title: 'See the steady plan', beats: [
      { path: '/parent/invest/steady', on: /^\/parent\/invest\/steady$/, target: '[data-tour="steady-show"]', text: 'Tap Show me to see a steady plan build up. Nothing is saved.', wait: 'steady-shown', orEvent: 'steady-saved' },
      { on: /^\/parent\/invest\/steady$/, target: '[data-tour="steady-on"]', text: 'Turn it on whenever you like. Nothing changes until you save.', wait: 'next', orEvent: 'steady-saved' },
    ],
  },
  {
    key: 'visit', title: 'See what your teen sees', beats: [
      { path: (c) => (c.teenId ? `/parent/teen-view/${c.teenId}` : null), on: /^\/parent\/teen-view\//, target: '.gl-jar', text: (c) => `${c.teen}'s seed jar fills with credits toward the next level.`, wait: 'next' },
      { on: /^\/parent\/teen-view\//, target: (c) => (c.has('button.gi[data-k^="pl-"]') ? 'button.gi[data-k^="pl-"]' : c.has('button.gi[data-k="tray"]') ? 'button.gi[data-k="tray"]' : null), text: 'Each fund grows as a plant. The garden never shrinks.', wait: 'next' },
    ],
  },
]

/** The garden: its own screen for a teen whose home shows money first. */
const garden = (c: TourCtx) => (c.plain ? '/teen/garden' : '/teen')

const TEEN: Step[] = [
  {
    key: 'name', title: 'Name your garden', beats: [
      { path: garden, on: /^\/teen(\/garden)?$/, target: '.gl-lbl.gate', text: 'Tap the sign to give your garden a name.', wait: 'garden-named' },
    ],
  },
  {
    key: 'jar', title: 'Meet the seed jar', beats: [
      { path: garden, on: /^\/teen(\/garden)?$/, target: '.gl-jar', text: (c) => `Every credit is a seed. Fill the jar to reach Level ${c.nextLevel}.`, wait: 'next' },
    ],
  },
  {
    key: 'plant', title: 'Tap a plant', beats: [
      {
        path: garden, on: /^\/teen(\/garden)?$/,
        target: (c) => (c.has('button.gi[data-k^="pl-"]') ? 'button.gi[data-k^="pl-"]' : '.gl-bed'),
        text: (c) => (c.has('button.gi[data-k^="pl-"]') ? 'Tap a plant to see how it grew.' : 'Your first plant arrives with your first milestone.'),
        wait: (c) => (c.has('button.gi[data-k^="pl-"]') ? 'click' : 'next'),
      },
    ],
  },
  {
    key: 'rosella', title: 'Tap the rosella', beats: [
      { path: garden, on: /^\/teen(\/garden)?$/, target: 'button.gi[data-k="cr-rosella"]', text: 'Tap the rosella to hear a money tip.', wait: 'click', skip: (c) => !c.has('button.gi[data-k="cr-rosella"]') },
    ],
  },
  {
    key: 'money', title: 'How your money gets invested', beats: [
      { path: '/teen/money', on: /^\/teen\/money$/, target: '[data-tour="money-sources"]', text: (c) => `Your money is invested at milestones, by the steady plan, and whenever ${c.parent} chooses.`, wait: 'next' },
    ],
  },
  {
    key: 'task', title: 'Do your first task', beats: [
      { path: garden, on: /^\/teen(\/garden)?$/, target: 'nav a[href="/teen/tasks"]', text: 'Open Tasks to do your first one.', wait: 'click' },
      {
        on: /^\/teen\/tasks$/, target: (c) => (c.has('[data-tour="todo"]') ? '[data-tour="todo"]' : null),
        text: (c) => (c.has('[data-tour="todo"]') ? 'Done it in real life? Tap it, then Mark done.' : `No tasks yet. ${c.parent} adds them for you.`),
        wait: (c) => (c.has('[data-tour="todo"]') ? 'task-submitted' : 'next'),
      },
      { on: /^\/teen/, text: (c) => `Sent! ${c.parent} will check it — you'll see the seeds land.`, wait: 'next', reward: 'check', skip: (c) => c.last.name !== 'task-submitted' },
    ],
  },
  {
    key: 'lesson', title: 'Your first lesson', beats: [
      { path: (c) => (c.moduleId ? `/teen/learn/m/${c.moduleId}` : '/teen/learn'), on: /^\/teen\/learn/, target: '[data-tour="lesson-card"]', text: 'Lessons are short cards. Read the key point.', wait: 'next' },
      { on: /^\/teen\/learn/, text: "Pass this lesson's quiz to earn more seeds.", wait: 'next', cta: { label: 'Start', to: (c) => (c.moduleId ? `/teen/learn/quiz/${c.moduleId}` : '/teen/learn') } },
    ],
  },
  {
    key: 'done', title: 'Your garden is ready', beats: [
      { path: garden, on: /^\/teen(\/garden)?$/, text: (c) => `Your garden is ready. Come back when ${c.parent} approves your task.`, wait: 'next', reward: 'confetti' },
    ],
  },
]

export const TOURS: Record<TourRole, Step[]> = { parent: PARENT, teen: TEEN }
/** Steps that count on the parent's checklist (all of them). */
export const PARENT_STEPS = PARENT.map((s) => ({ key: s.key, title: s.title }))
