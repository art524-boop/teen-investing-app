// The three ways to invest: where each one stands (Home), and the page that explains all three.
import { Link } from '../../lib/router'
import { useFamily, type TeenLite } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'
import { buying, money, sydDate, sydDayTime, whole } from '../../lib/invest'
import { teenLevel } from '../../lib/stats'
import { Disclaimer, Flow, Icon, useBack } from '../../components/rd'
import { WayPic, type WayKey } from '../../art/WayPic'
import { useTeen } from './common'
import './home.css'

const EACH = { weekly: 'each week', fortnightly: 'each fortnight', monthly: 'each month' } as const
/** What each way is doing now, in one line; "Not set up" for one that isn't used. */
export function useWayStates(teen: TeenLite | undefined): Record<WayKey, { on: boolean; line: string; to: string }> {
  const fam = useFamily()
  const inv = useInvest()
  const id = teen?.id ?? ''
  const steady = inv.plans.find((p) => p.teen_id === id && p.kind === 'steady')
  const mile = inv.plans.find((p) => p.teen_id === id && p.kind === 'milestone'), set = !!mile && Object.keys(mile.etf_split ?? {}).length > 0
  const st = teenLevel(id, fam.balances[id] ?? 0, inv.plans, inv.milestones)
  const free = inv.wallets[id]?.free_cash ?? 0
  const out = inv.orders.filter((o) => o.teen_id === id && buying(o)).reduce((a, o) => a + Number(o.amount), 0)
  return {
    steady: {
      to: '/parent/invest/steady', on: !!steady?.active,
      line: steady?.active ? `${money(steady.amount)} ${EACH[steady.frequency ?? 'fortnightly']}${steady.next_due ? `, next on ${sydDate(steady.next_due)}` : ''}` : steady?.paused_reason ? 'Paused' : 'Not set up',
    },
    milestones: {
      to: '/parent/invest/milestones', on: set,
      line: st.pending || st.reached ? `Milestone ${st.pending?.level ?? st.level} reached. It’s waiting for your yes` : set ? `${Math.min(st.credits, st.z)} of ${st.z} credits, then ${whole(st.z)} once you approve` : 'Not set up',
    },
    now: {
      to: '/parent/invest/funds', on: inv.orders.some((o) => o.teen_id === id && o.kind === 'now' && o.status !== 'cancelled'),
      line: out > 0 ? `${money(out)} waiting to buy, ${sydDayTime(inv.market.nextOpen)}` : `${money(free)} in the cash account`,
    },
  }
}
const NAME: Record<WayKey, string> = { steady: 'Steady plan', milestones: 'Milestones', now: 'Invest now' }
const KEYS: WayKey[] = ['steady', 'milestones', 'now']

export function WayRows({ teen }: { teen: TeenLite | undefined }) {
  const st = useWayStates(teen)
  return (
    <ul className="rows card ways" id="home-ways">
      {KEYS.map((k) => <li key={k}><Link className="row-link" to={st[k].to} id={`way-${k}`}><WayPic way={k} /><span className="grow"><b>{NAME[k]}</b><span className="muted">{st[k].line}</span></span><Icon n="chev" size={18} /></Link></li>)}
    </ul>
  )
}

/** The words each way is always described with (the start screen says the same). */
export const WAY_WORDS: Record<WayKey, { line: string; eg: string }> = {
  steady: { line: 'The same amount, on a schedule.', eg: '$25 a week, invested each time it reaches $100.' },
  milestones: { line: 'A set amount, each time they earn it.', eg: '$100 when they reach 100 credits from tasks and lessons, and you approve.' },
  now: { line: 'One amount, whenever you decide.', eg: '$50 in one fund today.' },
}
export default function Ways() {
  const teen = useTeen()
  const back = useBack('/parent')
  const st = useWayStates(teen)
  return (
    <Flow side="parent" title={`Three ways to invest for ${teen?.nickname ?? 'your teen'}`} onBack={back}>
      <ul className="waylist">
        {KEYS.map((k) => (
          <li key={k} className="card waycard">
            <WayPic way={k} size={92} />
            <div><h2>{NAME[k]}</h2><p>{WAY_WORDS[k].line}</p><p className="muted">Example: {WAY_WORDS[k].eg}</p>
              {teen && <Link className="b" to={st[k].to} id={`set-${k}`}>{k === 'now' ? 'Choose a fund' : st[k].on ? 'Change it' : 'Set it up'}</Link>}</div>
          </li>
        ))}
      </ul>
      <p>Use one, two or all three. You choose the funds, and you can stop at any time. Values can fall.</p>
      {!teen && <Link className="b pri wide" to="/parent/add-teen">Add your teen first</Link>}
      <Disclaimer />
    </Flow>
  )
}
