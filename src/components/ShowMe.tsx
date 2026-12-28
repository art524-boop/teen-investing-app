// Stage 13 (Part C): "Show me" — a short example on the real steady plan and milestone screens of
// how each way builds up. It only plays an example: nothing is saved or sent anywhere. The parent
// tour waits for it ("steady-shown" / "milestone-shown"). Reduced motion shows every row at once.
import { useEffect, useRef, useState } from 'react'
import { tourEvent } from '../tour/store'
import { money, sydDate, whole } from '../lib/invest'
import { reducedMotion } from './rd'

const STEP_MS = 420

/** Plays rows one by one (or all at once with reduced motion); calls onEnd once at the end. */
function usePlay(n: number, onEnd: () => void) {
  const [shown, setShown] = useState(-1)
  const end = useRef(onEnd)
  end.current = onEnd
  useEffect(() => {
    if (shown < 0) return
    if (shown >= n) { end.current(); return }
    const t = window.setTimeout(() => setShown((k) => k + 1), reducedMotion() ? 0 : STEP_MS)
    return () => clearTimeout(t)
  }, [shown, n])
  return { shown, play: () => setShown(reducedMotion() ? n : 0), playing: shown >= 0 && shown < n }
}

const addDays = (d: string, n: number) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }
const addMonth = (d: string) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCMonth(t.getUTCMonth() + 1); return t.toISOString().slice(0, 10) }
const sydToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney' }).format(new Date())

/** Steady plan: each deposit adds up until the auto-invest amount, then it's invested. */
export function SteadyShowMe({ amount, freq, auto, start, funds, saved = 0 }: {
  amount: number; freq: 'weekly' | 'fortnightly' | 'monthly'; auto: number; start: string | null; funds: string
  /** Already saved toward the auto-invest amount (an active plan): the example starts from there. */
  saved?: number
}) {
  const a = amount > 0 ? amount : 25
  const goal = auto >= 100 ? auto : 100
  const base = saved > 0 && saved < goal ? saved : 0
  const k = Math.min(12, Math.max(1, Math.ceil((goal - base) / a - 1e-9)))
  const rows: { date: string; total: number }[] = []
  let d = start ?? addDays(sydToday(), 1)
  for (let i = 0; i < k; i++) { rows.push({ date: d, total: Math.round((base + a * (i + 1)) * 100) / 100 }); d = freq === 'weekly' ? addDays(d, 7) : freq === 'fortnightly' ? addDays(d, 14) : addMonth(d) }
  const last = rows[rows.length - 1]
  const { shown, play, playing } = usePlay(rows.length + 1, () => tourEvent('steady-shown'))
  // Long plans show the first two deposits, then the one that reaches the amount.
  const vis = rows.length > 4 ? [0, 1, rows.length - 1] : rows.map((_, i) => i)
  const done = shown > rows.length
  const at = Math.min(shown, rows.length)
  const sofar = at <= 0 ? base : rows[at - 1].total
  return (
    <div className="showme" id="steady-showme">
      <button type="button" className="b ghost wide" onClick={play} disabled={playing} data-tour="steady-show" aria-controls={shown >= 0 ? 'steady-demo' : undefined}>{shown < 0 ? 'Show me how it builds up' : 'Show me again'}</button>
      {shown >= 0 && (
        <div className="showme-panel" id="steady-demo" role="group" aria-label="Example: how the steady plan builds up">
          <ol>
            {base > 0 && <li className="on"><span className="smd" aria-hidden="true">✓</span><span className="grow">Saved so far</span><b>{money(base)}</b></li>}
            {vis.map((i, j) => (
              <li key={i} className={i < at ? 'on' : ''}>
                <span className="smd" aria-hidden="true">{i < at ? '+' : ''}</span>
                <span className="grow">{sydDate(rows[i].date)} at 9 am: {money(a)} added{j === 1 && vis.length < rows.length ? ` … ${rows.length - 3} more` : ''}</span>
                <b>{money(rows[i].total)}</b>
              </li>
            ))}
            <li className={`inv ${done ? 'on' : ''}`}><span className="smd" aria-hidden="true">✓</span><span className="grow">Reaches {whole(goal)}: {money(last.total)} invested in {funds || 'the plan’s funds'}</span></li>
          </ol>
          <div className="showme-bar" aria-hidden="true"><span style={{ transform: `scaleX(${Math.min(1, sofar / goal)})` }} /></div>
          <p className="showme-note" role="status">{done ? `Example only. After ${rows.length === 1 ? '1 more deposit' : `${rows.length} more deposits`} it invests, then builds up again. Nothing is saved.` : 'Example only. Nothing is saved.'}</p>
        </div>
      )}
    </div>
  )
}

/** Milestones: credits fill up to the milestone amount, the parent approves, the amount is invested. */
export function MilestoneShowMe({ credits, z, level, teen, funds }: { credits: number; z: number; level: number; teen: string; funds: string }) {
  const from = credits >= z ? 0 : Math.max(0, credits)
  const need = z - from
  const lesson = need > 3 ? 3 : 0
  const tasks = Math.ceil((need - lesson) * 0.6)
  const shout = need - lesson - tasks
  const steps: [string, number][] = ([[`Tasks approved`, tasks], ['A lesson passed', lesson], ['A shout-out', shout]] as [string, number][]).filter(([, n]) => n > 0)
  const finals = [`Milestone ${level} reached: you review it`, `You approve: ${whole(z)} invested in ${funds || 'the milestone funds'}`, `A plant comes up in ${teen}'s garden`]
  const { shown, play, playing } = usePlay(steps.length + finals.length, () => tourEvent('milestone-shown'))
  const at = Math.min(Math.max(shown, 0), steps.length)
  const now = from + steps.slice(0, at).reduce((s, [, n]) => s + n, 0)
  const done = shown >= steps.length + finals.length
  return (
    <div className="showme" id="milestone-showme">
      <button type="button" className="b ghost wide" onClick={play} disabled={playing} data-tour="milestone-show" aria-controls={shown >= 0 ? 'milestone-demo' : undefined}>{shown < 0 ? 'See how a milestone works' : 'Show me again'}</button>
      {shown >= 0 && (
        <div className="showme-panel" id="milestone-demo" role="group" aria-label="Example: how a milestone works">
          <div className="row"><span className="lbl">Credits toward Milestone {level}</span><b>{Math.min(now, z)} of {z}</b></div>
          <div className="showme-bar" aria-hidden="true"><span style={{ transform: `scaleX(${Math.min(1, now / z)})` }} /></div>
          <ol>
            {steps.map(([t, n], i) => <li key={t} className={i < at ? 'on' : ''}><span className="smd" aria-hidden="true">{i < at ? '+' : ''}</span><span className="grow">{t}</span><b>+{n}</b></li>)}
            {finals.map((t, i) => <li key={t} className={`inv ${shown > steps.length + i ? 'on' : ''}`}><span className="smd" aria-hidden="true">✓</span><span className="grow">{t}</span></li>)}
          </ol>
          <p className="showme-note" role="status">{done ? 'Example only. Credits only come from real tasks, shout-outs and lessons. Nothing is saved.' : 'Example only. Nothing is saved.'}</p>
        </div>
      )}
    </div>
  )
}
