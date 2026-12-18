// Stage 12: a first-visit tip. The first time someone opens a screen, one small bubble points at
// the key control. "Got it" or Escape hides it for good (per signed-in person, on this phone).
// Screen readers hear it (a polite status), and it never moves focus. While a guided tour runs
// (<html data-tour>), tips stay hidden.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useAuth } from '../lib/auth'
import './firsttip.css'

const PREFIX = 'tip:'
const RESET = 'tips-reset'
const tipKey = (uid: string, id: string) => `${PREFIX}${uid}:${id}`
function seen(k: string) {
  try { return localStorage.getItem(k) === '1' } catch { return false }
}
function markSeen(k: string) {
  try { localStorage.setItem(k, '1') } catch { /* private mode: hidden until the next visit */ }
}
const tourOn = () => typeof document !== 'undefined' && !!document.documentElement.dataset.tour

/** Forget every dismissed tip on this phone (all people), so each shows again on its screen. */
export function resetTips() {
  try {
    const keys: string[] = []
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k?.startsWith(PREFIX)) keys.push(k) }
    keys.forEach((k) => localStorage.removeItem(k))
  } catch { /* storage blocked */ }
  try { window.dispatchEvent(new Event(RESET)) } catch { /* no window */ }
}

interface Pos { top: number; left: number; arrow: number; side: 'above' | 'below' }
const GAP = 12, EDGE = 8

/** Stage 13: what a tip must never cover — buttons, links, fields and list rows (bars excluded). */
const COVERABLE = 'a[href], button, input, select, textarea, summary, [role="button"], [role="link"], [role="tab"], [role="radio"], .rows > li, .card.order, .plantcard, .node'
type Box = { top: number; left: number; right: number; bottom: number }
function covers(box: Box, target: Element, tip: Element | null): boolean {
  const vh = window.innerHeight
  for (const el of document.querySelectorAll(COVERABLE)) {
    if (el === target || target.contains(el) || tip?.contains(el)) continue
    // A row or card that holds the target still counts: the bubble must not hide the rest of it.
    if (el.contains(target) && !el.matches('.rows > li, .card.order, .plantcard')) continue
    if (el.closest('.rd-tabs, .rd-footer, .rd-top, .rd-flowtop, .rd-banner, dialog, .ft')) continue
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height || r.bottom <= 0 || r.top >= vh) continue
    if (r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top) return true
  }
  return false
}

export function FirstTip({ id, target, text, inline = false }: {
  /** One name per screen, e.g. "invest". */
  id: string
  /** CSS selector of the control the bubble points at (the first match is used). */
  target: string
  /** At most 15 words. */
  text: string
  /** Stage 13: shown in the page where it is placed (never over anything), not as a bubble. Also
   *  used by itself when a bubble beside the target would cover a button or row. */
  inline?: boolean
}) {
  const { session } = useAuth()
  const uid = session?.user.id
  const k = uid ? tipKey(uid, id) : null
  const [done, setDone] = useState(() => (k ? seen(k) : true))
  const [tour, setTour] = useState(tourOn)
  const [pos, setPos] = useState<Pos | null>(null)
  /** Set once no bubble spot beside the target is clear: from then on the tip sits in the page. */
  const [flow, setFlow] = useState(inline)
  const ref = useRef<HTMLDivElement>(null)
  const checkAgain = useRef(true)
  /** The bubble's last measured size: its text only renders once placed, so check again when it grows. */
  const size = useRef({ w: 0, h: 0 })

  useEffect(() => {
    const read = () => setDone(k ? seen(k) : true)
    read()
    window.addEventListener(RESET, read)
    return () => window.removeEventListener(RESET, read)
  }, [k])
  useEffect(() => {
    const mo = new MutationObserver(() => setTour(tourOn()))
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tour'] })
    setTour(tourOn())
    return () => mo.disconnect()
  }, [])

  const active = !done && !tour
  const dismiss = useCallback(() => { if (k) markSeen(k); setDone(true) }, [k])

  // Place the bubble below the target (above when there's no room), inside the screen and clear
  // of the tab bar or a fixed footer.
  const place = useCallback(() => {
    const el = document.querySelector(target)
    const r = el?.getBoundingClientRect()
    if (!el || !r || (!r.width && !r.height)) { setPos((p) => (p ? null : p)); return }
    const vw = document.documentElement.clientWidth, vh = window.innerHeight
    const b = ref.current
    const bw = b?.offsetWidth || Math.min(280, vw - 2 * EDGE), bh = b?.offsetHeight || 96
    if (Math.abs(bw - size.current.w) > 1 || Math.abs(bh - size.current.h) > 1) { size.current = { w: bw, h: bh }; checkAgain.current = true }
    const bars = [...document.querySelectorAll('.rd-tabs, .rd-footer')].map((x) => x.getBoundingClientRect().top).filter((t) => t > 0)
    const floor = Math.min(vh, ...bars) - EDGE
    const room = { below: floor - (r.bottom + GAP), above: r.top - GAP - 40 }
    const cx = r.left + r.width / 2
    const left = Math.round(Math.max(EDGE, Math.min(vw - bw - EDGE, cx - bw / 2)))
    const arrow = Math.round(Math.max(18, Math.min(bw - 18, cx - left)))
    const at = (side: Pos['side']) => (side === 'below' ? r.bottom + GAP : r.top - GAP - bh)
    const fits = (side: Pos['side']) => room[side] >= bh
    // Stage 13: a side that fits on screen and covers no button or row; the roomier side first.
    // The choice is checked while the bubble is first placed (and on resize), not on every scroll.
    const order: Pos['side'][] = room.below >= room.above ? ['below', 'above'] : ['above', 'below']
    const clear = (side: Pos['side']) => { const t = at(side); return fits(side) && !covers({ top: t, left, right: left + bw, bottom: t + bh }, el, b) }
    let side = order[0]
    if (!pos || checkAgain.current) {
      checkAgain.current = false
      const ok = order.find(clear)
      if (!ok) { setFlow(true); setPos(null); return }
      side = ok
    } else side = pos.side
    const top = at(side)
    setPos((p) => (p && p.side === side && Math.abs(p.top - top) < 0.5 && p.left === left && p.arrow === arrow ? p : { top, left, arrow, side }))
  }, [target, pos])

  useEffect(() => {
    if (!active || flow) { setPos(null); return }
    let raf = 0
    const soon = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(place) }
    const resized = () => { checkAgain.current = true; soon() }
    soon()
    // The target can arrive late (data loading) or move (layout changes), so check every so often too.
    const every = window.setInterval(soon, 600)
    window.addEventListener('resize', resized)
    window.addEventListener('scroll', soon, { capture: true, passive: true })
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(soon) : null
    ro?.observe(document.body)
    return () => {
      cancelAnimationFrame(raf); clearInterval(every); ro?.disconnect()
      window.removeEventListener('resize', resized)
      window.removeEventListener('scroll', soon, { capture: true })
    }
  }, [active, place, flow])
  // The first placement guessed the bubble's size; measure it and place again before paint.
  useLayoutEffect(() => { if (pos && !flow) place() }, [pos, place, flow])

  // Attached before the tip is painted: an in-page tip shows at once, and Escape must work from then.
  useLayoutEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      // Escape closes an open sheet first; the tip only when nothing else is open.
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) dismiss()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [active, dismiss])

  if (!active) return null
  if (flow) return (
    <div ref={ref} className="ft ft-inline" data-tip={id}>
      <p className="ft-text" role="status" aria-live="polite"><span className="sr-only">Tip: </span>{text}</p>
      <button type="button" className="ft-ok" onClick={dismiss}>Got it</button>
    </div>
  )
  return (
    <div ref={ref} className={`ft ${pos ? `ft-${pos.side}` : 'ft-off'}`} data-tip={id}
      style={pos ? { top: pos.top, left: pos.left, ['--ft-arrow' as string]: `${pos.arrow}px` } : undefined}>
      <p className="ft-text" role="status" aria-live="polite">{pos && <><span className="sr-only">Tip: </span>{text}</>}</p>
      {pos && <button type="button" className="ft-ok" onClick={dismiss}>Got it</button>}
    </div>
  )
}
