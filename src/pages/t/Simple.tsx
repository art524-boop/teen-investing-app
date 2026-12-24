// Stage 15: the plainer home a 16 or 17-year-old can choose under Me. Money first, then the next
// level, tasks and the next lesson. The garden, badges and every rule stay as they are, one tap away.
import { Link } from '../../lib/router'
import { useFamily, type TeenLite } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'
import { usePortfolio, usePortfolioHistory, pctText } from '../../lib/portfolio'
import { buying, money, signed } from '../../lib/invest'
import { nextModule, plural } from '../../lib/stats'
import { Disclaimer, Icon, LoadProblem, RowsLoading, Spark } from '../../components/rd'
import { TShell, useLevel, useReady } from './common'

export function SimpleHome({ teen }: { teen: TeenLite }) {
  const fam = useFamily()
  const inv = useInvest()
  const pf = usePortfolio(teen.id)
  const { data: hist } = usePortfolioHistory(teen.id, 'All')
  const st = useLevel(teen.id)
  const ready = useReady(teen.id)
  const next = nextModule(teen, fam.topics, fam.modules, fam.progress)
  const waiting = inv.orders.filter((o) => o.teen_id === teen.id && buying(o))
  const have = Math.min(st.credits, st.z)
  const spark = (hist ?? []).map((h) => h.value)
  const row = (to: string, icon: string, title: string, sub: string, id: string) => (
    <li><Link className="row-link" to={to} id={id}><span className="ri"><Icon n={icon} size={20} /></span><span className="grow"><b>{title}</b><span className="muted one">{sub}</span></span><Icon n="chev" size={18} /></Link></li>
  )
  return (
    <TShell title={`Hi ${teen.nickname}`}>
      {inv.loading && !inv.loaded ? <RowsLoading rows={4} /> : inv.error && !inv.loaded ? <LoadProblem retry={inv.reload} /> : (
        <>
          <Link className="hero" to="/teen/money" id="simple-total">
            <div className="lbl">Your investments</div>
            <div className="hero-row">
              <div>
                <div className="big">{money(pf.value)}</div>
                <div className={pf.growth >= 0 ? 'up' : 'down'}>{signed(pf.growth)} ({pctText(pf.pct)}) <span className="hero-k">Growth since start</span></div>
              </div>
              {spark.length > 1 && <Spark values={spark} up={pf.growth >= 0} />}
            </div>
            <Icon n="chev" size={18} />
          </Link>
          {waiting.length > 0 && <p className="hint">{money(waiting.reduce((a, o) => a + Number(o.amount), 0))} {inv.market.open ? 'more is being invested now.' : 'more is waiting for the market to open.'}</p>}
          <section className="card" aria-labelledby="sl-h" id="simple-level">
            <div className="row"><h2 id="sl-h" className="h3" style={{ margin: 0 }}>{st.pending ? `Level ${st.pending.level} reached` : `Level ${st.done.length + 1}`}</h2><span className="muted">{st.pending ? `Waiting for ${fam.parentName}` : `${have} of ${st.z} credits`}</span></div>
            {!st.pending && <div className="bar" role="progressbar" aria-label={`Progress to Level ${st.done.length + 1}`} aria-valuemin={0} aria-valuemax={st.z} aria-valuenow={have}><span style={{ width: `${st.z ? (have / st.z) * 100 : 0}%` }} /></div>}
            <p className="hint" style={{ marginBottom: 0 }}>{st.pending ? `${money(Number(st.pending.amount))} is invested for you once it’s approved.` : `${money(st.z)} is invested for you when you get there.`}</p>
          </section>
          <ul className="rows card">
            {row('/teen/tasks', 'tasks', ready ? `${plural(ready, 'task')} ready` : 'No tasks ready', ready ? 'Finish one to earn credits' : 'Suggest one of your own', 'simple-tasks')}
            {row(next ? `/teen/learn/m/${next.id}` : '/teen/learn', 'learn', next ? next.title : 'All caught up', next ? `Next lesson · +${next.credits} credits` : 'Every open lesson is passed', 'simple-lesson')}
            {row('/teen/garden', 'garden', 'Your garden', teen.goal ? `Growing towards: ${teen.goal}` : 'Everything you’ve grown so far', 'simple-garden')}
          </ul>
          <Disclaimer />
        </>
      )}
    </TShell>
  )
}
