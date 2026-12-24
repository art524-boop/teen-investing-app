// Stage 15: the hand-drawn picture family (animals, small pictures, the mark). Always decoration:
// the words beside each picture carry the meaning, so screen readers skip them.
import { ANIMAL_SVG } from './animals'
import { PIC_SVG } from './pics'

export type PicName = 'task' | 'lesson' | 'level' | 'sprig' | 'topic' | 'tree' | 'gift' | 'orders' | 'idea' | 'shout' | 'clock' | 'search' | 'notes' | 'party' | 'seed' | 'bank' | 'shield' | 'help'

function Svg({ html, size, className }: { html: string; size: number | string; className?: string }) {
  return <svg className={className} width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: html }} />
}
export function Animal({ k, size = 40 }: { k: string; size?: number | string }) {
  return <Svg className="art-animal" html={ANIMAL_SVG[k] ?? ANIMAL_SVG.koala} size={size} />
}
export function Pic({ n, size = 64 }: { n: PicName; size?: number }) {
  return <Svg className="art-pic" html={PIC_SVG[n]} size={size} />
}
/** The app's mark (the same drawing as public/favicon.svg). It carries no name. */
export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg className="art-logo" width={size} height={size} viewBox="0 0 512 512" aria-hidden="true" focusable="false">
      <rect width="512" height="512" rx="112" fill="#1d4a3b" />
      <circle cx="372" cy="140" r="56" fill="#ffc83d" />
      <path d="M0 380 Q128 344 256 372 T512 364 V400 Q512 512 400 512 H112 Q0 512 0 400Z" fill="#2f9a4f" />
      <path d="M256 384 V250" stroke="#e6f6ea" strokeWidth="22" strokeLinecap="round" />
      <path d="M256 300 C200 278 168 232 174 186 C230 196 262 240 256 300Z" fill="#7fd48f" />
      <path d="M256 268 C312 246 346 200 340 150 C284 162 250 208 256 268Z" fill="#a8e6b2" />
    </svg>
  )
}
