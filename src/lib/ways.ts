import type { WayKey } from '../art/WayPic'

/** The three ways to invest, in the order the app always shows them, with the same words everywhere. */
export const WAYS: WayKey[] = ['steady', 'milestones', 'now']
export const WAY_WORDS: Record<WayKey, { name: string; line: string; eg: string }> = {
  steady: { name: 'Steady plan', line: 'The same amount, on a schedule.', eg: '$25 a week, invested each time it reaches $100.' },
  milestones: { name: 'Milestones', line: 'A set amount, each time they earn it.', eg: '$100 when they reach 100 credits from tasks and lessons, and you approve.' },
  now: { name: 'Invest now', line: 'One amount, whenever you decide.', eg: '$50 in one fund today.' },
}
