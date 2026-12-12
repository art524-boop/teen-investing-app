import { useState } from 'react'
import { useFamily } from '../lib/familyData'
import { useInvest } from '../lib/investData'
import { money } from '../lib/invest'
import { growthSteps } from '../lib/garden'
import { useGarden } from '../lib/gardenData'

/**
 * Stage 8 D3: a calm weekly recap, shown each Monday (Sydney time) on the teen Garden and parent
 * Home: credits earned, modules passed, what was invested, garden growth — for last Mon–Sun.
 * No streaks, no pressure. "Got it" hides it until next Monday on this phone.
 * Testing: open any screen with ?recap=1 to show it on another day (this browser tab only).
 */
const SYD = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' })
const WD = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', weekday: 'short' })
const SHORT = new Intl.DateTimeFormat('en-AU', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })
const sydDate = (d: Date | string) => SYD.format(typeof d === 'string' ? new Date(d) : d)
const addDays = (ymd: string, n: number) => {
  const d = new Date(`${ymd}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function forced() {
  try {
    if (new URLSearchParams(location.search).get('recap') === '1') sessionStorage.setItem('show-recap', '1')
    return sessionStorage.getItem('show-recap') === '1'
  } catch { return false }
}

/** Last Mon–Sun (Sydney) and this Monday's date. Shown on Mondays, or any day when forced. */
function week(now = new Date()) {
  const today = sydDate(now)
  const back = DAYS.indexOf(WD.format(now).slice(0, 3))
  const monday = addDays(today, -Math.max(0, back))
  return { show: back === 0 || forced(), monday, from: addDays(monday, -7), to: addDays(monday, -1) }
}

export function WeeklyRecap({ teenId, name, teen }: { teenId: string; name: string; teen: boolean }) {
  const fam = useFamily()
  const inv = useInvest()
  const w = week()
  const hideKey = `recap-seen:${teenId}:${w.monday}`
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(hideKey) === '1' } catch { return false } })
  const on = w.show && !hidden && !!teenId
  const then = useGarden(on ? teenId : '', w.to)
  const now = useGarden(on ? teenId : '', null)
  if (!on || fam.loading || inv.loading) return null

  const inWeek = (ts: string | null) => { if (!ts) return false; const d = sydDate(ts); return d >= w.from && d <= w.to }
  const credits = fam.ledger.filter((l) => l.teen_id === teenId && l.change > 0 && inWeek(l.created_at)).reduce((a, l) => a + l.change, 0)
  const mods = fam.progress.filter((p) => p.teen_id === teenId && inWeek(p.passed_at))
    .map((p) => fam.modules.find((m) => m.id === p.module_id)?.title ?? p.module_id)
  const fills = inv.orders.filter((o) => o.teen_id === teenId && o.status === 'filled' && inWeek(o.filled_at))
  const invested = fills.reduce((a, o) => a + o.amount, 0)
  const growth = then.snap && now.snap ? growthSteps(now.snap.state) - growthSteps(then.snap.state) : null
  const quiet = !credits && !mods.length && !fills.length && !growth
  const range = `${SHORT.format(new Date(`${w.from}T00:00:00Z`))} – ${SHORT.format(new Date(`${w.to}T00:00:00Z`))}`
  const you = teen ? 'You' : name

  const dismiss = () => { try { localStorage.setItem(hideKey, '1') } catch { /* private mode */ } setHidden(true) }
  return (
    <section className="card recap" id="weekly-recap" aria-labelledby="recap-h">
      <div className="row al"><h2 id="recap-h" style={{ margin: 0 }}>{teen ? 'Your week' : `${name}'s week`}</h2><span className="lbl">{range}</span></div>
      {quiet ? (
        <p className="fine">A quiet week. That's fine: the garden keeps everything it has grown.</p>
      ) : (
        <ul className="recap-list">
          <li><b>{credits ? `+${credits}` : '0'}</b><span>credits earned</span></li>
          <li><b>{mods.length}</b><span>{mods.length === 1 ? 'module passed' : 'modules passed'}{mods.length ? `: ${mods.join(', ')}` : ''}</span></li>
          <li><b>{fills.length ? money(invested) : '$0'}</b><span>{fills.length ? `invested (${fills.length} order${fills.length === 1 ? '' : 's'} filled, practice money)` : 'invested'}</span></li>
          <li><b>{growth == null ? '…' : growth > 0 ? `+${growth}` : '0'}</b><span>garden growth step{growth === 1 ? '' : 's'}</span></li>
        </ul>
      )}
      {!quiet && <p className="fine">{you} can see every detail in {teen ? 'Journey and Money' : 'Activity'}.</p>}
      <button type="button" className="btn sm" onClick={dismiss}>Got it</button>
    </section>
  )
}
