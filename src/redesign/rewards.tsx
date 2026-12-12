// Reward moments: calm, short, kind. Reduced motion turns every one of them into a plain fade
// (html.rm, set from the phone's setting or the preview switch). Screen readers hear the words
// through the shared live region (Announcer), e.g. "+10 credits. Wash the car approved by Alex".
import { useEffect, useRef, useState } from 'react'
import { FLORA } from '../lib/garden'
import { Coin, PlantArt, Ring, TEEN, useStore, type Reward } from './core'

export function Confetti({ n = 28 }: { n?: number }) {
  const cols = ['#ffc83d', '#2f9a4f', '#7cc3e0', '#ff8a8a', '#b24a9b', '#f6f1ff']
  return (
    <div className="confetti" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <i key={i} style={{ left: `${(i * 37) % 100}%`, background: cols[i % cols.length], animationDelay: `${(i % 7) * 0.07}s`, transform: `rotate(${i * 29}deg)` }} />
      ))}
    </div>
  )
}

/** A seed drops into the soil and a sprout comes up (order placed). */
export function SeedPlanting() {
  return (
    <div className="seedscene" aria-hidden="true">
      <svg viewBox="0 0 200 140" width="220" height="154">
        <ellipse cx="100" cy="122" rx="86" ry="14" fill="#82c674" />
        <ellipse cx="100" cy="118" rx="34" ry="7" fill="#7a5a3a" />
        <g className="seed"><ellipse cx="100" cy="40" rx="6" ry="8" fill="#a86a43" /></g>
        <g className="sprout">
          <path d="M100 118V92" stroke="#4f8f3a" strokeWidth="4" strokeLinecap="round" />
          <ellipse cx="90" cy="92" rx="11" ry="5" fill="#6cbf5a" transform="rotate(-25 90 92)" />
          <ellipse cx="110" cy="88" rx="11" ry="5" fill="#6cbf5a" transform="rotate(25 110 88)" />
        </g>
      </svg>
    </div>
  )
}

/** Animates a ring from `from` to `to` credits after it appears. */
function MovingRing({ from, to, max }: { from: number; to: number; max: number }) {
  const [v, setV] = useState(from)
  useEffect(() => { const t = window.setTimeout(() => setV(to), 350); return () => clearTimeout(t) }, [to])
  return <Ring value={Math.min(v, max)} max={max} size={120} stroke={11} label={`${to} of ${max} credits to Level 2`}><b className="ringnum">{Math.min(v, max)}</b><span className="ringof">/ {max}</span></Ring>
}

export function RewardOverlay() {
  const { reward: r, closeReward } = useStore()
  const btn = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (r) btn.current?.focus() }, [r])
  useEffect(() => {
    if (!r) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') closeReward() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [r, closeReward])
  if (!r) return null
  return (
    <div className={`reward k-${r.kind}`} role="dialog" aria-modal="true" aria-label={r.title}>
      {(r.kind === 'module' || r.kind === 'milestone' || r.kind === 'badge') && <Confetti />}
      <div className="reward-card">
        <Art r={r} />
        <h2>{r.title}</h2>
        {r.sub && <p>{r.sub}</p>}
        <button ref={btn} type="button" className="b pri wide" onClick={closeReward}>{r.kind === 'milestone' ? 'Yay!' : 'Nice!'}</button>
      </div>
    </div>
  )
}

function Art({ r }: { r: Reward }) {
  if (r.kind === 'credits' || r.kind === 'module') return (
    <div className="r-credits">
      <div className="pop-coin"><Coin n={r.credits ?? 0} /></div>
      {r.from != null && r.to != null && <MovingRing from={r.from} to={r.to} max={100} />}
    </div>
  )
  if (r.kind === 'order') return <SeedPlanting />
  if (r.kind === 'filled' || r.kind === 'plant') return <div className="r-plant"><div className="grow-in"><PlantArt c={r.cat ?? 'gl'} st={r.kind === 'plant' ? 2 : 5} size={140} /></div>{r.kind === 'plant' && r.cat && <span className="chip-new">New: {FLORA[r.cat].plant}</span>}</div>
  if (r.kind === 'badge') return <div className="r-badge"><span className="badge-big" aria-hidden="true">{r.badge ?? '🏅'}</span></div>
  return <div className="r-mile"><span className="lvl-big" aria-hidden="true">{TEEN.avatar}</span></div>
}
