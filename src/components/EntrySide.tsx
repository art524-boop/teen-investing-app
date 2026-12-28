// Stage 15: the picture beside sign-in and sign-up on wide screens (loaded only there).
import { useMemo } from 'react'
import { gardenSVG, type GardenState } from '../lib/garden'
import { Icon } from './rd'

const PLANTS: [string, number][] = [['gl', 9], ['au', 7], ['di', 6], ['pr', 7], ['bo', 6]]
const STATE = { plants: PLANTS.map(([category, stage]) => ({ category, title: '', stage, deposits: 4, since: '2026-01-05', etfs: [] })), features: [1, 2, 3, 4], badges: { mile: 'x', six: 'x' } } as unknown as GardenState

const WORDS = {
  parent: { h: 'You invest. They learn why it grows.', li: ['You approve every task and every dollar', 'Your teen sees it all and can’t move any of it', 'Every approval and payment is written down'] },
  teen: { h: 'Your garden grows with every milestone.', li: ['Do tasks and lessons to earn credits', 'See every dollar invested for you', 'Your PIN is yours: we never show it to anyone'] },
}
export default function EntrySide({ side }: { side: 'parent' | 'teen' }) {
  const svg = useMemo(() => gardenSVG(STATE, 'sun', 0.7, new Set(), 'entry', { live: true, big: true }), [])
  const w = WORDS[side]
  return (
    <aside className="entry-side" aria-label="About the app">
      <svg viewBox="60 40 300 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="entry-words"><p>{w.h}</p><ul>{w.li.map((t) => <li key={t}><Icon n="check" size={18} />{t}</li>)}</ul></div>
    </aside>
  )
}
