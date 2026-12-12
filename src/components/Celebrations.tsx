import { useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../lib/auth'
import { useFamily } from '../lib/familyData'
import { useInvest } from '../lib/investData'
import { money } from '../lib/invest'

/**
 * Small, calm celebrations: a task approved, a module passed, a milestone reached, an order filled.
 * Each event is celebrated once per phone (remembered in localStorage), only if it happened in the
 * last 3 days. The first time a phone opens the app, what's already there is marked as seen without
 * a celebration, so nobody gets a burst of old news. Reduced motion: no animation, no vibration.
 */
interface Event { id: string; text: string; at: number }

const RECENT_MS = 3 * 24 * 3600 * 1000
const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

function readSeen(key: string): Set<string> | null {
  try { const v = localStorage.getItem(key); return v ? new Set(JSON.parse(v) as string[]) : null } catch { return new Set() }
}
function writeSeen(key: string, seen: Set<string>) {
  try { localStorage.setItem(key, JSON.stringify([...seen].slice(-400))) } catch { /* private mode */ }
}

export function Celebrations() {
  const { session, role } = useAuth()
  const fam = useFamily()
  const inv = useInvest()
  const teen = role === 'teen'
  const name = (id: string) => fam.teens.find((t) => t.id === id)?.nickname ?? 'Your teen'

  const events = useMemo<Event[]>(() => {
    if (fam.loading || inv.loading) return []
    const now = Date.now()
    const out: Event[] = []
    const add = (id: string, when: string | null, text: string) => {
      const at = when ? new Date(when).getTime() : NaN
      if (at > now - RECENT_MS) out.push({ id, text, at })
    }
    for (const s of fam.submissions) {
      if (s.decision !== 'approved') continue
      const task = fam.tasks.find((t) => t.id === s.task_id)?.title ?? 'Task'
      const c = s.credits_given ? ` · +${s.credits_given} credits` : ''
      add(`sub:${s.id}`, s.decided_at, teen ? `Task approved: ${task}${c}` : `${name(s.teen_id)}: ${task} approved${c}`)
    }
    for (const p of fam.progress) {
      if (!p.passed_at) continue
      const m = fam.modules.find((x) => x.id === p.module_id)?.title ?? 'Module'
      add(`mod:${p.teen_id}:${p.module_id}`, p.passed_at, teen ? `Module passed: ${m}` : `${name(p.teen_id)} passed ${m}`)
    }
    for (const ms of inv.milestones) {
      add(`mile:${ms.id}`, ms.reached_at, teen ? `Level ${ms.level} reached!` : `${name(ms.teen_id)} reached Level ${ms.level}`)
    }
    for (const o of inv.orders) {
      if (o.status !== 'filled') continue
      add(`ord:${o.id}`, o.filled_at, teen ? `${money(o.amount)} planted in your garden` : `${name(o.teen_id)}'s order filled · ${money(o.amount)}`)
    }
    return out.sort((a, b) => a.at - b.at)
  }, [fam.loading, inv.loading, fam.submissions, fam.tasks, fam.progress, fam.modules, inv.milestones, inv.orders, teen]) // eslint-disable-line react-hooks/exhaustive-deps

  const key = `celebrated:${session?.user.id ?? ''}`
  const [queue, setQueue] = useState<Event[]>([])
  useEffect(() => {
    if (!session || fam.loading || inv.loading) return
    const seen = readSeen(key)
    if (!seen) {
      // First visit on this phone: remember everything quietly.
      writeSeen(key, new Set(events.map((e) => e.id)))
      return
    }
    const fresh = events.filter((e) => !seen.has(e.id))
    if (!fresh.length) return
    fresh.forEach((e) => seen.add(e.id))
    writeSeen(key, seen)
    setQueue((q) => [...q, ...fresh].slice(-3))
  }, [events, key, session, fam.loading, inv.loading])

  const current = queue[0]
  return current ? <Toast key={current.id} text={current.text} more={queue.length - 1} onDone={() => setQueue((q) => q.slice(1))} /> : null
}

function Toast({ text, more, onDone }: { text: string; more: number; onDone: () => void }) {
  const done = useRef(onDone)
  done.current = onDone
  useEffect(() => {
    if (!reducedMotion()) {
      try { navigator.vibrate?.([30, 60, 30]) } catch { /* not supported */ }
    }
    const t = window.setTimeout(() => done.current(), 4500)
    return () => window.clearTimeout(t)
  }, [])
  return (
    <div className="celebrate" role="status" aria-live="polite" id="celebration">
      <svg className="celebrate-art" viewBox="0 0 48 48" aria-hidden="true">
        <circle cx="24" cy="24" r="22" fill="#eef9f0" />
        <path className="cl-stem" d="M24 38V22" stroke="#3f9a7a" strokeWidth="3" strokeLinecap="round" />
        <path className="cl-leaf l" d="M24 26c-6 0-10-4-10-9 6 0 10 3 10 9z" fill="#62b896" />
        <path className="cl-leaf r" d="M24 22c0-6 4-10 10-10 0 6-4 10-10 10z" fill="#3f9a7a" />
        <circle className="cl-spark a" cx="12" cy="12" r="2" fill="#ffc83d" />
        <circle className="cl-spark b" cx="37" cy="30" r="1.6" fill="#ffc83d" />
        <circle className="cl-spark c" cx="34" cy="9" r="1.3" fill="#ffc83d" />
      </svg>
      <span className="celebrate-text"><b>{text}</b>{more > 0 && <span className="lbl">+{more} more</span>}</span>
      <button type="button" className="btn ghost sm" onClick={onDone} aria-label="Close">✕</button>
    </div>
  )
}
