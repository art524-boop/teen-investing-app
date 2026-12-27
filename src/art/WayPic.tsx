// The three ways to invest, one small picture each: a watering can filling a bucket (steady plan), the
// credit jar (milestones) and a planted tree (invest now). Decoration: the words beside each say the same.
import { useMemo } from 'react'
import { CAN_SVG, bedSVG, jarSVG, plantSVG } from '../garden/art'

export type WayKey = 'steady' | 'milestones' | 'now'
const HILL = '<rect width="100" height="100" fill="#cfe8f3"/><path d="M0 34Q30 18 62 24T100 30V100H0Z" fill="#acdaa2"/><path d="M0 62Q40 46 100 60V100H0Z" fill="#82c674"/>'
const ART: Record<WayKey, () => string> = {
  steady: () => `${HILL}<g transform="translate(24 34) rotate(38) scale(1.25)">${CAN_SVG}</g><path d="M57 41q5 7 5 10a5 5 0 0 1-10 0q0-3 5-10Z" fill="#6cc3e6"/><path d="M46 58h36l-5 32H51Z" fill="#eef7f9" stroke="#8fb3bd" stroke-width="2"/><path d="M48 67h32l-4 22H52Z" fill="#7cc3e0"/><path d="M70 68h7M69 75h6M68 82h6" stroke="#8fb3bd" stroke-width="1.6" stroke-linecap="round"/>`,
  milestones: () => `${HILL}<g transform="translate(20 9) scale(.86)">${jarSVG(0.76, false)}</g>`,
  now: () => `${HILL}<g transform="translate(50 86)">${bedSVG(74, true)}</g><g transform="translate(50 84) scale(.5)">${plantSVG('gl', 3)}</g>`,
}
let made = 0
export function WayPic({ way, size = 56 }: { way: WayKey; size?: number }) {
  // Pictures on one page can't share clip ids.
  const html = useMemo(() => { const n = ++made; return ART[way]().replace(/jarclip/g, `jarclip-w${n}`) }, [way])
  return <svg className="way-pic" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: html }} />
}
