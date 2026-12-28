// Who is learning: a teen in their own account. Parents see how it is going, and can look up a money question.
import { useMemo } from 'react'
import { useLocation } from '../../lib/router'
import { useFamily, type TeenLite } from '../../lib/familyData'
import { learning, stepById, teenPassed, type Learning, type Step } from '../../courses/index'

export interface Learner {
  id: string
  parentName: string
  /** Where learning lives. */
  base: string
  passed: string[]
  level: number
  learning: Learning
  /** Something to take again when nothing is new: the lesson left alone the longest. */
  again?: Step
  loaded: boolean
}
/** Where one teen is (their own screens, and what a parent sees). */
export function useTeenLearning(teen: TeenLite | undefined): Learning {
  const { progress } = useFamily()
  return useMemo(() => learning(teenPassed(teen?.id, progress), teen?.learn_level ?? 0), [teen, progress])
}
export function useLearner(): Learner {
  const fam = useFamily()
  const teen = fam.teens[0]
  const l = useTeenLearning(teen)
  return useMemo(() => {
    const old = fam.progress.filter((p) => p.teen_id === teen?.id && p.passed_at && stepById(p.module_id)?.id === p.module_id && stepById(p.module_id)?.kind === 'lesson').sort((a, b) => a.updated_at.localeCompare(b.updated_at))[0]
    return { id: teen?.id ?? '', parentName: fam.parentName || 'your parent', base: '/teen/learn', passed: teenPassed(teen?.id, fam.progress), level: teen?.learn_level ?? 0, learning: l, again: stepById(old?.module_id), loaded: fam.loaded }
  }, [teen, l, fam.progress, fam.parentName, fam.loaded])
}

/** Money questions: a teen finds them under Learn, a parent under Help. */
export interface Asker { side: 'teen' | 'parent'; id: string; parentName: string; base: string; learning?: Learning }
export function useAsker(): Asker {
  const { pathname } = useLocation()
  const me = useLearner()
  return pathname.startsWith('/parent') ? { side: 'parent', id: '', parentName: me.parentName, base: '/parent/help' } : { side: 'teen', ...me }
}
