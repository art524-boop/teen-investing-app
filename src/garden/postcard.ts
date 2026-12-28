// Stage 11: the garden postcard (loaded only when asked for). Saved to the phone as a picture;
// no sharing links.
import * as A from './art'
import * as M from './model'
import { buildScene } from './scene'

const STILL = '0 150 600 320'
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

/** Everything in the garden, as it stands, without the paper around it. */
function drawing(m: M.GardenModel, time: A.TimeOfDay): string {
  const sky = A.skyColours(time, m.weather)
  const sc = buildScene(m, false, 1), placed = sc.plants, decor = sc.decor
  let g = `<defs><linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset=".55" stop-color="${sky[1]}"/></linearGradient>`
  g += `<linearGradient id="gx-far" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b9dcc0"/><stop offset="1" stop-color="#93c59a"/></linearGradient><linearGradient id="gx-mid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fd394"/><stop offset="1" stop-color="#7fbf74"/></linearGradient><linearGradient id="gx-lawn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7cc46c"/><stop offset="1" stop-color="#4b9a4a"/></linearGradient><pattern id="gx-tex" width="26" height="20" patternUnits="userSpaceOnUse"><path d="M3 15l1-5M7 17l1.5-6M15 9l1-4" stroke="#3f8a3c" stroke-width="1.2" opacity=".55"/></pattern></defs>`
  g += `<rect width="${M.W}" height="${M.H}" fill="url(#sk)"/>`
  if (m.weather === 'rainbow') g += `<g transform="translate(60 40) scale(1.2 1)">${A.RAINBOW_SVG.replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g>`
  g += A.farHillsSVG(M.W) + A.midHillsSVG(M.W) + A.lawnSVG(M.W, M.H, M.LAWN) + A.fenceSVG(m.fence ?? 'rustic', M.W, M.FENCE_Y, 40, 116)
  if (M.EXTRAS.lights.has(m)) g += A.lightsSVG(M.W, M.FENCE_Y - 30, false)
  if (M.EXTRAS.stones.has(m)) g += A.STONES(M.STONES_AT)
  for (const b of M.BEDS) g += `<g transform="translate(${b.x} ${b.y})">${A.bedSVG(b.w, m.level >= b.level)}</g>`
  const items: [number, string][] = []
  items.push([M.GATE[1], `<g transform="translate(${M.GATE[0]} ${M.GATE[1]})">${A.gateArt(m.name, m.fence ?? 'rustic').svg}</g>`])
  for (const { d, spot } of decor) items.push([spot.y, `<g transform="translate(${spot.x} ${spot.y})">${A.DECOR_SVG[d.id].svg}</g>`])
  for (const { p, x, y, vs } of placed) items.push([y, `<g transform="translate(${x} ${y})">${A.plantSVG(p.category, vs)}</g>`])
  for (const c of sc.creatures) if (c.id !== 'bee') items.push([c.y, `<g transform="translate(${c.x} ${c.y})">${A.CREATURE_SVG[c.id].svg}</g>`])
  items.sort((a, b) => a[0] - b[0]).forEach(([, s]) => { g += s })
  if (time === 'night' || time === 'evening') g += `<rect y="230" width="${M.W}" height="${M.H - 230}" fill="${A.TINT[time]}"/>`
  return g
}

/** The same garden as a still picture for the parent's Home: the fence, the first bed and what grows there. */
export function gardenStill(m: M.GardenModel, time: A.TimeOfDay): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${STILL}">${drawing(m, time)}</svg>`)}`
}

export async function postcard(m: M.GardenModel, time: A.TimeOfDay): Promise<string> {
  let g = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${M.W} ${M.H + 70}" width="1200" height="${(M.H + 70) * 2}">${drawing(m, time)}`
  const when = new Date().toLocaleDateString('en-AU', { month: 'long', year: 'numeric' })
  const esc = (t: string) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)
  g += `<rect y="${M.H}" width="${M.W}" height="70" fill="#fffdf5"/><text x="24" y="${M.H + 32}" font-family="system-ui, sans-serif" font-size="22" font-weight="700" fill="#13201b">${esc(m.name)}</text><text x="24" y="${M.H + 56}" font-family="system-ui, sans-serif" font-size="14" fill="#5b6b64">${when} · ${plural(m.plants.length, 'kind')} of plant · Milestone ${m.level}</text>`
  g += `<rect x="4" y="4" width="${M.W - 8}" height="${M.H + 62}" fill="none" stroke="#fff" stroke-width="8" rx="10"/></svg>`
  const img = new Image()
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(g)}`
  await img.decode()
  const c = document.createElement('canvas')
  c.width = 1200; c.height = (M.H + 70) * 2
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return c.toDataURL('image/png')
}
