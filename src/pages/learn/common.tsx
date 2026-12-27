// Who is learning: a teen in their own account, or a parent taking the same lessons.
import { useMemo } from 'react'
import { useLocation } from '../../lib/router'
import { useAuth } from '../../lib/auth'
import { useFamily, type TeenLite } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'
import { learning, teenPassed, type Learning } from '../../courses/index'

export interface Learner {
  side: 'teen' | 'parent'
  /** The teen: whose lessons these are, or the one the parent is looking at. */
  id: string
  name: string
  parentName: string
  /** Where this side's learning lives: /teen/learn or /parent/learn. */
  base: string
  passed: string[]
  level: number | 'all'
  learning: Learning
  loaded: boolean
}
/** The teen a parent is looking at: the one the Invest tab works on, or the first. */
export function useTeenInView(): TeenLite | undefined {
  const { teens } = useFamily()
  const { teenId } = useInvest()
  return teens.find((t) => t.id === teenId) ?? teens[0]
}
/** Where one teen is in the courses (a teen's own screens, and what a parent sees). */
export function useTeenLearning(teen: TeenLite | undefined): Learning {
  const { progress } = useFamily()
  return useMemo(() => learning(teenPassed(teen?.id, progress), teen?.learn_level ?? 0), [teen, progress])
}
export function useLearner(): Learner {
  const { pathname } = useLocation()
  const { session } = useAuth()
  const fam = useFamily()
  const teen = useTeenInView()
  const side = pathname.startsWith('/parent') ? 'parent' : 'teen'
  const mine = session?.user.id
  return useMemo(() => {
    const passed = side === 'teen' ? teenPassed(teen?.id, fam.progress) : fam.parentLessons.filter((l) => l.parent_id === mine && l.passed_at).map((l) => l.module_id)
    const level = side === 'teen' ? teen?.learn_level ?? 0 : 'all' as const
    return { side, id: teen?.id ?? '', name: teen?.nickname ?? 'your teen', parentName: fam.parentName || 'your parent', base: `/${side}/learn`, passed, level, learning: learning(passed, level), loaded: fam.loaded }
  }, [side, teen, fam.progress, fam.parentLessons, fam.parentName, fam.loaded, mine])
}
