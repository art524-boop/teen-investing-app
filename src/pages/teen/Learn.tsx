import { Link } from '../../lib/router'
import { Layout } from '../../components/Layout'
import { TeenTabs } from '../../components/Tabs'
import { Spinner } from '../../components/ui'
import { useFamily, type Module, type Progress } from '../../lib/familyData'

export function Bar({ value, max, label }: { value: number; max: number; label: string }) {
  return (
    <div className="bar thin" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>
      <i style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%` }} />
    </div>
  )
}

/** v6's status chip for a module. */
export function ModChip({ m, p, parentName }: { m: Module; p: Progress | undefined; parentName: string }) {
  if (p?.passed_at) {
    if (p.credit_status === 'pending') return <span className="chip wait">Passed {p.best_score}/10 · waiting for {parentName}</span>
    if (p.credit_status === 'not_yet') return <span className="chip no">Passed {p.best_score}/10 · not yet</span>
    return <span className="chip ok">✓ Passed {p.best_score}/10 · +{m.credits}</span>
  }
  if (p && p.attempts > 0) return <span className="chip no">Retake needed · best {p.best_score}/10</span>
  return <span className="chip">Not started</span>
}

/** Teen › Learn: "My learning" — topics with progress, locked topics, modules. */
export default function Learn() {
  const { loading, error, teens, topics, modules, progress, parentName } = useFamily()
  const me = teens[0]
  if (loading || !me) return <Spinner />
  const mine = (id: string) => progress.find((p) => p.teen_id === me.id && p.module_id === id)
  const passed = modules.filter((m) => mine(m.id)?.passed_at).length
  const doing = modules.filter((m) => { const p = mine(m.id); return p && p.attempts > 0 && !p.passed_at }).length
  const earned = modules.reduce((a, m) => a + (mine(m.id)?.credit_status === 'given' ? m.credits : 0), 0)

  return (
    <Layout side="teen" title="Learn" tabs={<TeenTabs />}>
      <h1>My learning</h1>
      {error && <p className="err" role="alert">{error}</p>}
      <div className="stats">
        <div><b>{passed}/{modules.length}</b><span>modules passed</span></div>
        <div><b>{doing}</b><span>in progress</span></div>
        <div><b>{earned}</b><span>credits earned</span></div>
      </div>
      <p className="fine" style={{ marginTop: 0 }}>
        Each module has key points and a 10-question quiz. Score 8 or more to pass and earn 3 credits. A new topic unlocks at each milestone.
      </p>
      {topics.map((t) => {
        const open = t.unlock_level <= me.unlocked_level
        const mods = modules.filter((m) => m.topic_id === t.id)
        const n = mods.filter((m) => mine(m.id)?.passed_at).length
        const done = n === mods.length
        return (
          <div className={`card ${open ? '' : 'lock'}`} key={t.id}>
            <div className="row" style={{ alignItems: 'flex-start' }}>
              <div>
                <b>{t.title}</b>
                <div className="lbl">{open ? `${n} of ${mods.length} modules passed${done ? ' · topic complete' : ''}` : `Unlocks at milestone ${t.unlock_level}`}</div>
              </div>
              <span className={`chip ${open && done ? 'ok' : ''}`}>{open ? (done ? '✓ Done' : 'Open') : 'Locked'}</span>
            </div>
            {open ? (
              <>
                <Bar value={n} max={mods.length} label={`${t.title} progress`} />
                {mods.map((m) => {
                  const p = mine(m.id)
                  return (
                    <div className="mod" key={m.id}>
                      <b>{m.title}</b>
                      <div className="lbl">10 questions · about {m.minutes} minutes · +{m.credits} credits</div>
                      <div className="row" style={{ marginTop: 6 }}>
                        <ModChip m={m} p={p} parentName={parentName} />
                        <Link className={`btn sm ${p?.passed_at ? '' : 'pri'}`} to={`/teen/learn/${m.id}`}>
                          {p?.passed_at ? 'Review' : p && p.attempts > 0 ? 'Retake' : 'Start'}
                        </Link>
                      </div>
                    </div>
                  )
                })}
              </>
            ) : (
              <>
                <p className="fine">You can read the key points now. The quizzes open with milestone {t.unlock_level}.</p>
                {mods.map((m) => (
                  <div className="mod" key={m.id}>
                    <div className="row">
                      <b>{m.title}</b>
                      <Link className="btn sm" to={`/teen/learn/${m.id}`} aria-label={`Read key points: ${m.title}`}>Read</Link>
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>
        )
      })}
    </Layout>
  )
}
