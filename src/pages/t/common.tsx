// Stage 10 teen screens: the shell (tabs + Me via the avatar) and small shared helpers.
import { type ReactNode } from 'react'
import { Link } from '../../lib/router'
import { useFamily, type TeenLite } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'
import { teenLevel, type LevelState } from '../../lib/stats'
import { Avatar, Banner, Bell, LoadProblem, RowsLoading, Shell } from '../../components/rd'
import { Spinner } from '../../components/ui'

/** `own`: the screen draws its own placeholders while the family loads. */
export function TShell({ title, children, sub, own }: { title: string; children: ReactNode; sub?: ReactNode; own?: boolean }) {
  const fam = useFamily()
  const me = fam.teens[0]
  return (
    <Shell side="teen" title={title} sub={sub} badge={useReady(me?.id ?? '')}
      avatar={<><Bell to="/teen/alerts" /><Link to="/teen/me" className="av-btn" id="me-open" aria-label="Me: level, badges and settings"><Avatar avatar={me?.avatar ?? 'fox'} size={40} /></Link></>}>
      {fam.error && fam.loaded && <p className="err" role="alert">{fam.error}</p>}
      {fam.loading && !own ? <RowsLoading id="teen-loading" /> : children}
    </Shell>
  )
}

/** The signed-in teen (a teen's family data holds only them). */
export const useMe = (): TeenLite | undefined => useFamily().teens[0]

/** The teen's level state (same numbers the parent sees). */
export function useLevel(teenId: string): LevelState {
  const fam = useFamily()
  const inv = useInvest()
  return teenLevel(teenId, fam.balances[teenId] ?? 0, inv.plans, inv.milestones)
}

export const cap = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) : t)

/** Tasks ready to do (the Tasks tab badge and the garden chip show the same number). */
export function useReady(teenId: string): number {
  return useFamily().tasks.filter((t) => t.teen_id === teenId && t.status === 'open').length
}

/** Stage 13 Part G: shown while the teen's own details load, instead of a blank screen. */
export function TeenLoading() {
  const fam = useFamily()
  return (
    <div className="rd-app teen">
      <Banner />
      <main className="rd-main" id="main">{!fam.loading && fam.error && !fam.loaded ? <LoadProblem retry={fam.reload} /> : <Spinner />}</main>
    </div>
  )
}
