import { useEffect, useRef, useState } from 'react'
import { useNavigate } from '../lib/router'
import { Banner, Icon, useTitle } from '../components/rd'
import { plantArt } from '../lib/garden'
import { markIntroSeen } from '../lib/intro'

/** Simple illustrations in the garden style: the same sky, hills, coins and plants as the garden. */
type Art = 'tasks' | 'credits' | 'milestone' | 'learn' | 'garden'
const plant = (c: string, st: number, x: number, y: number, k: number) => `<g transform="translate(${x} ${y}) scale(${k})">${plantArt(c, st)}</g>`
const coin = (x: number, y: number, r = 15, n = '') => `<g transform="translate(${x} ${y})"><circle r="${r}" fill="#ffc83d"/><circle r="${r - 4}" fill="none" stroke="#c99400" stroke-width="2"/>${n ? `<text y="5" text-anchor="middle" font-size="${r * 0.8}" font-weight="700" fill="#6e5100">${n}</text>` : ''}</g>`
function artSVG(a: Art) {
  let s = '<defs><linearGradient id="ob-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9cd3ec"/><stop offset="1" stop-color="#e6f3f7"/></linearGradient></defs><rect width="240" height="170" rx="22" fill="url(#ob-sky)"/>'
  s += '<circle cx="200" cy="34" r="16" fill="#ffc83d"/><g fill="#fff"><ellipse cx="54" cy="36" rx="24" ry="8"/><ellipse cx="66" cy="30" rx="14" ry="9"/></g>'
  s += '<path d="M0 112Q60 86 124 106T240 100V170H0Z" fill="#acdaa2"/><path d="M0 130Q80 116 160 128T240 124V170H0Z" fill="#82c674"/>'
  if (a === 'tasks') {
    s += '<g transform="translate(48 50)"><rect width="96" height="78" rx="12" fill="#fff" stroke="#e3e9e5"/>'
    s += [0, 1, 2].map((i) => `<rect x="12" y="${14 + i * 21}" width="13" height="13" rx="4" fill="${i < 2 ? '#2f9a4f' : '#fff'}" stroke="#2f9a4f" stroke-width="2"/>${i < 2 ? `<path d="M15 ${20 + i * 21}l3 3 5-6" stroke="#fff" stroke-width="2" fill="none"/>` : ''}<rect x="32" y="${17 + i * 21}" width="${48 - i * 8}" height="7" rx="3.5" fill="#dfe8e2"/>`).join('')
    s += '</g>' + coin(170, 84, 20, '+10') + coin(186, 120, 12)
  }
  if (a === 'credits') s += coin(84, 96, 22, '10') + coin(124, 80, 18, '5') + coin(160, 100, 22, '10') + plant('gl', 2, 200, 140, 0.5)
  if (a === 'milestone') {
    s += [[40, 140], [80, 126], [120, 114], [160, 104]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="14" ry="5" fill="#c9c4b8"/>`).join('')
    s += '<g transform="translate(190 100)"><path d="M0 0V-58" stroke="#8a6a4f" stroke-width="4" stroke-linecap="round"/><path d="M2-58h34l-8 11 8 11H2Z" fill="#ffc83d"/><text x="17" y="-41" text-anchor="middle" font-size="12" font-weight="700" fill="#6e5100">2</text></g>' + coin(60, 70, 13) + coin(100, 58, 13)
  }
  if (a === 'learn') {
    s += '<g transform="translate(56 54)"><path d="M0 8Q30 -2 60 8V72Q30 62 0 72Z" fill="#fff" stroke="#c8d6cf"/><path d="M60 8Q90 -2 120 8V72Q90 62 60 72Z" fill="#fffdf5" stroke="#c8d6cf"/>'
    s += [0, 1, 2, 3].map((i) => `<rect x="10" y="${20 + i * 11}" width="40" height="4" rx="2" fill="#dfe8e2"/><rect x="70" y="${20 + i * 11}" width="${40 - (i % 2) * 12}" height="4" rx="2" fill="#efe4c4"/>`).join('') + '</g>'
    s += '<g transform="translate(196 54)"><circle r="20" fill="#fff"/><circle r="15" fill="none" stroke="#f1e9cd" stroke-width="6"/><path d="M0-15A15 15 0 0 1 14 5" fill="none" stroke="#2f9a4f" stroke-width="6" stroke-linecap="round"/></g>'
  }
  if (a === 'garden') s += plant('gl', 7, 64, 142, 0.85) + plant('au', 4, 124, 146, 0.8) + plant('bd', 3, 178, 144, 0.75) + '<g transform="translate(212 150)"><path d="M-14 0H14L12 12H-12Z" fill="#a86a43"/></g>'
  return s
}
function IntroArt({ a }: { a: Art }) {
  return <svg className="ob-svg" viewBox="0 0 240 170" width="100%" aria-hidden="true" dangerouslySetInnerHTML={{ __html: artSVG(a) }} />
}

const CARDS: Record<'parent' | 'teen', [Art, string, string][]> = {
  parent: [
    ['tasks', 'Your teen earns credits', 'You approve their tasks, and they pass lessons. 1 credit stands for $1 of the milestone amount you choose.'],
    ['milestone', 'Credits reach a milestone', 'When there are enough, you approve it and that amount is invested from the cash account.'],
    ['garden', 'They see where it goes', 'Each fund becomes a plant in their garden. The garden never shrinks, even when prices fall.'],
  ],
  teen: [
    ['learn', 'Learn how money works', 'Six courses that get harder as you go. Pass a lesson to earn credits. A miss never costs you anything.'],
    ['tasks', 'Do tasks, earn credits', 'Mark a task done and your parent approves it. “Not yet” never costs you anything.'],
    ['garden', 'See what credits do', 'At a milestone, your parent invests an amount for you. Each fund is a plant in your garden.'],
  ],
}

/** The 3-card intro, per role. Skippable; shown once on first sign-in, and again from Help or Me. */
export default function Intro({ role }: { role: 'parent' | 'teen' }) {
  const navigate = useNavigate()
  const [i, setI] = useState(0)
  const cards = CARDS[role]
  const [art, title, text] = cards[i]
  useTitle(`Intro: ${title}`)
  const h = useRef<HTMLHeadingElement>(null)
  useEffect(() => { h.current?.focus() }, [i])
  const home = role === 'parent' ? '/parent' : '/teen'
  const done = () => { markIntroSeen(role); navigate(home, { replace: true }) }
  return (
    <div className={`rd-app ${role} onboard`}>
      <Banner />
      <header className="rd-flowtop">
        {i > 0 ? <button type="button" className="icon-btn" onClick={() => setI(i - 1)} aria-label="Back"><Icon n="back" /></button> : <span style={{ width: 44 }} />}
        <div className="grow" />
        <button type="button" className="b sm ghost" onClick={done}>Skip</button>
      </header>
      <main className="rd-main ob" id="main">
        <div className="ob-art"><IntroArt a={art} /></div>
        <h1 className="ob-h" tabIndex={-1} ref={h}>{title}</h1>
        <p className="ob-p">{text}</p>
        <div className="dots" role="img" aria-label={`Card ${i + 1} of 3`}>{cards.map((_, j) => <i key={j} className={j === i ? 'on' : ''} />)}</div>
      </main>
      <div className="rd-footer"><button type="button" className="b pri wide" onClick={() => (i < 2 ? setI(i + 1) : done())}>{i < 2 ? 'Next' : role === 'parent' ? 'Get started' : 'Let’s go'}</button></div>
    </div>
  )
}
export const ParentIntro = () => <Intro role="parent" />
export const TeenIntro = () => <Intro role="teen" />
