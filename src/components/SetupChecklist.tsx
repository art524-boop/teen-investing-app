import { Link } from '../lib/router'
import { useFamily } from '../lib/familyData'
import { useInvest } from '../lib/investData'

/** Stage 8 D4: new-family checklist on parent Home, shown until every step is done. */
export function SetupChecklist() {
  const fam = useFamily()
  const inv = useInvest()
  // With no teen yet, Home's "Add your teen to get started" card is the first step.
  if (fam.loading || inv.loading || fam.isDemo || fam.teens.length === 0) return null
  // New teens come with starter tasks made at the same moment; a task added later is the parent's own.
  const ownTask = fam.tasks.some((t) => {
    const teen = fam.teens.find((x) => x.id === t.teen_id)
    return !!teen && new Date(t.created_at).getTime() - new Date(teen.created_at).getTime() > 2000
  })
  const steps = [
    { done: fam.teens.length > 0, text: 'Add a teen', to: '/parent/add-teen' },
    { done: ownTask, text: 'Add a task', to: '/parent/family' },
    { done: inv.plans.some((p) => p.kind === 'milestone' && Object.keys(p.etf_split ?? {}).length > 0), text: 'Set the milestone', to: '/parent/invest?tab=plans&plan=mile' },
    { done: Object.values(inv.wallets).some((w) => w.free_cash + w.steady_cash > 0) || inv.orders.length > 0, text: 'Add practice money', to: '/parent/invest' },
    { done: inv.orders.some((o) => o.kind === 'now'), text: 'Try Invest now', to: '/parent/invest' },
  ]
  const n = steps.filter((s) => s.done).length
  if (n === steps.length) return null
  return (
    <section className="card" id="setup-checklist" aria-labelledby="setup-h">
      <div className="row al"><h2 id="setup-h" style={{ margin: 0 }}>Getting started</h2><span className="lbl">{n} of {steps.length} done</span></div>
      <ol className="checklist">
        {steps.map((s) => (
          <li key={s.text} className={s.done ? 'done' : ''}>
            <span className="tick" aria-hidden="true">{s.done ? '✓' : ''}</span>
            {s.done ? <span>{s.text} <span className="sr-only">(done)</span></span> : <Link to={s.to}>{s.text}</Link>}
          </li>
        ))}
      </ol>
      <p className="fine">Everything here uses practice money. This list goes away once each step is done.</p>
    </section>
  )
}
