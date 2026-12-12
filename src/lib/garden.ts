// The garden, copied from reference/prototype-v6.html: plantSVG, FEAT, SLOTS, garden(), wxIcon.
// The server decides WHAT grows (garden_state: plants per category, growth step, features,
// badges); this file only draws it. Growth never depends on price, so the garden never shrinks.

const HOUR = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', hour: '2-digit', hourCycle: 'h23' })
export type Weather = 'sun' | 'part' | 'cloud'
export interface Plant { category: string; title: string; stage: number; deposits: number; since: string; etfs: string[] }
export interface GardenState {
  at: string
  plants: Plant[]
  deposits: number
  first_fill: string | null
  started: string | null
  features: number[] // topic sort_order with all modules passed
  badges: Partial<Record<'task' | 'mod' | 'mile' | 'dip' | 'six' | 'cert', string>>
}
export interface MonthWeather {
  month: string
  weather: Weather
  line: string
  pct?: number
  categories: { category: string; title: string; weather: Weather; note: string; pct?: number }[]
}

// v6 FCAT artwork: plant, shape, palette, colour.
export const FLORA: Record<string, { plant: string; shape: 'tree' | 'bush' | 'shrub'; pal: string[]; col: string }> = {
  au: { plant: 'Wattle', shape: 'bush', pal: ['#ffc83d', '#eaa400'], col: '#c99400' },
  sm: { plant: 'Kangaroo paw', shape: 'bush', pal: ['#e0453a', '#b8322a'], col: '#7b5cc4' },
  gl: { plant: 'Gum tree', shape: 'tree', pal: ['#2c784b', '#379759', '#4bb067'], col: '#2f6fb3' },
  em: { plant: 'Banksia', shape: 'tree', pal: ['#9a5a1e', '#c46a2b', '#e08a3c'], col: '#d0782a' },
  se: { plant: 'Tree fern', shape: 'tree', pal: ['#2f6f66', '#3f9a7a', '#62b896'], col: '#2a8fa8' },
  pr: { plant: 'Bottlebrush', shape: 'bush', pal: ['#c2334d', '#9e2238'], col: '#b24a9b' },
  bo: { plant: 'Saltbush', shape: 'shrub', pal: ['#759d91', '#8bb4a6', '#a5c8bb'], col: '#5f7a96' },
  ca: { plant: 'Tussock grass', shape: 'shrub', pal: ['#9fb27a', '#b6c78f', '#cdd9a8'], col: '#8a6a3e' },
  di: { plant: 'Paperbark', shape: 'tree', pal: ['#6b7d55', '#84976a', '#a1b388'], col: '#4b55a3' },
  et: { plant: 'Lilly pilly', shape: 'bush', pal: ['#8e4a8a', '#6e2f6a'], col: '#6fb0de' },
}
// v6 LC[i].feat, one per learning topic (sort_order 1–6).
export const FEATURE_NAME: Record<number, string> = { 1: 'a bird bath', 2: 'a garden bench', 3: 'bees', 4: 'a pond', 5: 'a birdhouse', 6: 'a flower bed' }
export const WXN: Record<Weather, string> = { sun: 'sunny', part: 'mostly sunny', cloud: 'cloudy' }

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return h >>> 0 }
const mul = (a: number) => () => {
  a = (a + 0x6d2b79f5) | 0
  let t = Math.imul(a ^ (a >>> 15), 1 | a)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/** v6 plantSVG(c, st) */
function plantSVG(c: string, st: number): string {
  const C = FLORA[c], P = C.pal, r = mul(hash(c + 'plant'))
  let s = ''
  if (C.shape === 'tree') {
    const n = 3 + Math.floor(st / 3)
    s += '<ellipse cx="0" cy="2" rx="30" ry="5" fill="#00000022"/><path d="M-6 0Q-3-40-2-66L2-66Q3-40 6 0Z" fill="#8a6a4f"/><path d="M1 0Q2-40 2-66L4-64Q4-40 6 0Z" fill="#b39374"/><path d="M-1-48Q-12-56-20-60M1-56Q12-62 18-68" stroke="#8a6a4f" stroke-width="3" fill="none" stroke-linecap="round"/>'
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2, cx = Math.cos(a) * (12 + r() * 12), cy = -84 + Math.sin(a) * (9 + r() * 6)
      s += `<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${(16 + r() * 7).toFixed(1)}" ry="${(12 + r() * 5).toFixed(1)}" fill="${P[k % 3]}"/>`
    }
    s += `<ellipse cx="0" cy="-92" rx="18" ry="13" fill="${P[2]}"/><ellipse cx="6" cy="-98" rx="9" ry="5" fill="#ffffff" opacity=".3"/>`
  }
  if (C.shape === 'bush') {
    s += '<ellipse cx="0" cy="2" rx="24" ry="5" fill="#00000022"/><path d="M0 0Q-3-30-14-56M0 0Q3-34 12-62M0 0Q0-34 0-74" stroke="#5b8a3a" stroke-width="3" fill="none" stroke-linecap="round"/><g fill="#6e9e48">'
    for (let k = 0; k < 6 + st; k++) {
      const cx = (r() - 0.5) * 34, cy = -18 - r() * 44
      s += `<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="7" ry="2" transform="rotate(${Math.round((r() - 0.5) * 80)} ${cx.toFixed(1)} ${cy.toFixed(1)})"/>`
    }
    s += '</g>'
    for (let k = 0; k < 10 + st * 3; k++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r())
      s += `<circle cx="${(Math.cos(a) * d * 25).toFixed(1)}" cy="${(-62 + Math.sin(a) * d * 21).toFixed(1)}" r="${(2.8 + r() * 2.6).toFixed(1)}" fill="${r() > 0.4 ? P[0] : P[1]}"/>`
    }
  }
  if (C.shape === 'shrub') {
    const n = 3 + Math.floor(st / 3)
    s += '<ellipse cx="0" cy="2" rx="32" ry="5" fill="#00000022"/>'
    for (let k = 0; k < n; k++) {
      const cx = (k / (n - 1) - 0.5) * 32 + (r() - 0.5) * 4
      s += `<ellipse cx="${cx.toFixed(1)}" cy="${(-14 - r() * 8).toFixed(1)}" rx="${(13 + r() * 5).toFixed(1)}" ry="${(12 + r() * 5).toFixed(1)}" fill="${P[k % 3]}"/>`
    }
    s += `<ellipse cx="0" cy="-28" rx="14" ry="11" fill="${P[2]}"/><ellipse cx="4" cy="-33" rx="6" ry="3.5" fill="#ffffff" opacity=".45"/>`
  }
  return s
}

/** One plant on its own, for fund cards: the same artwork as the garden, at a growth step. */
export function plantArt(c: string, st = 6): string {
  return FLORA[c] ? plantSVG(c, Math.max(0, Math.min(12, st))) : ''
}

/** v6 FEAT: c1 bird bath, c2 bench, c3 bees, c4 pond, c5 birdhouse, c6 flower bed */
const FEAT: Record<number, string> = {
  1: '<g transform="translate(30 270)"><ellipse cx="0" cy="2" rx="16" ry="3" fill="#00000022"/><path d="M-4 0H4L3-22H-3Z" fill="#c9c4b8"/><path d="M-18-24H18Q16-16 0-15Q-16-16-18-24Z" fill="#d8d3c7"/><ellipse cx="0" cy="-24" rx="18" ry="4" fill="#7cc3e0"/></g>',
  2: '<g transform="translate(352 226)"><ellipse cx="0" cy="2" rx="24" ry="3" fill="#00000022"/><rect x="-20" y="-12" width="40" height="4" rx="1.5" fill="#a86a43"/><rect x="-20" y="-22" width="40" height="4" rx="1.5" fill="#a86a43"/><rect x="-17" y="-22" width="3" height="22" fill="#7a4a2e"/><rect x="14" y="-22" width="3" height="22" fill="#7a4a2e"/></g>',
  3: [[150, 150], [214, 140], [262, 168]].map(([x, y]) => `<g transform="translate(${x} ${y})"><ellipse rx="4.5" ry="3.2" fill="#ffc83d"/><path d="M-1-3V3M1.6-3V3" stroke="#1a1a12" stroke-width="1.3"/><ellipse cx="-1" cy="-4.2" rx="2.6" ry="1.7" fill="#fff" opacity=".9"/></g>`).join(''),
  4: '<ellipse cx="160" cy="288" rx="38" ry="9" fill="#4f9a4c"/><ellipse cx="160" cy="287" rx="34" ry="7.5" fill="#5fb3d6"/><ellipse cx="150" cy="286" rx="12" ry="2" fill="#a9dcef" opacity=".8"/><ellipse cx="175" cy="288" rx="6" ry="2.4" fill="#4fae5a"/>',
  5: '<g transform="translate(18 236)"><rect x="-2" y="-34" width="4" height="34" fill="#8a6a4f"/><rect x="-10" y="-52" width="20" height="18" fill="#e46a4f"/><path d="M-13-52L0-62L13-52Z" fill="#a8432f"/><circle cx="0" cy="-44" r="3.5" fill="#5a2a1a"/></g>',
  6: Array.from({ length: 18 }, (_, i) => { const x = 12 + i * 22; return `<path d="M${x} 300V292" stroke="#4f8f3a" stroke-width="2"/><circle cx="${x}" cy="291" r="3.6" fill="${['#ff8a8a', '#ffc83d', '#f6f1ff', '#ff9fd0'][i % 4]}"/>` }).join(''),
}
const SLOTS = [[118, 238], [174, 238], [230, 238], [286, 238], [62, 238], [90, 258], [146, 258], [202, 258], [258, 258], [314, 258]]
const SKY: Record<Weather, [string, string]> = { sun: ['#86cff1', '#e2f5fb'], part: ['#9cd3ec', '#e6f3f7'], cloud: ['#b3c3ce', '#e3e9ed'] }
// Evening (Sydney time): a soft dusk instead of the day sky.
const DUSK: Record<Weather, [string, string]> = { sun: ['#7d8fc9', '#f7c9a0'], part: ['#8794c4', '#f1cdb0'], cloud: ['#8e93a8', '#d9cfd2'] }

/** Evening in Sydney: 6 pm to 6 am. */
export function sydneyEvening(at = new Date()): boolean {
  const h = Number(HOUR.format(at))
  return h >= 18 || h < 6
}
export interface SceneOpts { evening?: boolean; live?: boolean; /** Stage 10: bigger plants (the live garden shows less sky). */ big?: boolean }

/**
 * v6 garden(at): sky by weather, hills, fence (6 months planted), features from finished topics,
 * one plant per category sized by growth step, stepping stones (first milestone), and the pot
 * that grows with credits toward the next milestone.
 * @param progress 0–1 toward the next milestone (now), or null for a past month (v6 uses .25)
 * @param grew categories whose growth step just went up (they get the v6 "grew" animation)
 */
export function gardenSVG(g: GardenState, w: Weather, progress: number | null, grew: Set<string> = new Set(), uid = 'g', opts: SceneOpts = {}): string {
  const sky = opts.evening ? DUSK[w] : SKY[w]
  const has = (k: keyof GardenState['badges']) => !!g.badges[k]
  const done = (t: number) => g.features.includes(t)
  const cats = g.plants
  const k = (cats.length > 7 ? 0.68 : cats.length > 4 ? 0.8 : 1) * (opts.big ? 1.2 : 1)
  const p = progress ?? 0.25
  let s = `<defs><linearGradient id="sky-${uid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient></defs><rect width="400" height="300" fill="url(#sky-${uid})"/>`
  if (w === 'sun' && has('dip')) s += '<g fill="none" stroke-width="7" opacity=".5">' + ['#ff8a8a', '#ffc83d', '#8fd18a', '#7cc3e0'].map((c, i) => `<path d="M${40 + i * 7} 230A${160 - i * 7} ${160 - i * 7} 0 0 1 ${360 - i * 7} 230" stroke="${c}"/>`).join('') + '</g>'
  if (opts.evening) s += '<circle cx="330" cy="62" r="30" fill="#fff6d8" opacity=".35"/><circle cx="330" cy="62" r="18" fill="#fdf3cf"/><circle cx="337" cy="57" r="16" fill="' + sky[0] + '" opacity=".55"/>' + [[60, 40], [150, 28], [250, 46], [380, 30], [205, 70]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.3" fill="#fff" opacity=".8"/>`).join('')
  else if (w === 'sun' || w === 'part') s += '<circle cx="330" cy="62" r="36" fill="#ffe486" opacity=".55"/><circle cx="330" cy="62" r="24" fill="#ffc83d"/>'
  if (w === 'sun') s += '<g fill="#fff" opacity=".9"><ellipse cx="86" cy="62" rx="36" ry="11"/><ellipse cx="104" cy="54" rx="22" ry="14"/></g>'
  if (w === 'part') s += '<g fill="#fff"><ellipse cx="300" cy="80" rx="40" ry="14"/><ellipse cx="322" cy="70" rx="26" ry="16"/><ellipse cx="100" cy="60" rx="44" ry="14"/><ellipse cx="124" cy="50" rx="26" ry="16"/><ellipse cx="210" cy="96" rx="30" ry="9"/></g>'
  if (w === 'cloud') s += '<g fill="#a7b4be"><ellipse cx="90" cy="62" rx="48" ry="16"/><ellipse cx="118" cy="50" rx="30" ry="18"/><ellipse cx="220" cy="74" rx="44" ry="15"/><ellipse cx="246" cy="62" rx="26" ry="16"/><ellipse cx="330" cy="58" rx="50" ry="17"/><ellipse cx="350" cy="46" rx="28" ry="16"/></g>'
  s += '<path d="M0 176Q90 128 190 166T400 156V300H0Z" fill="#acdaa2"/><path d="M0 204Q120 178 232 198T400 192V300H0Z" fill="#82c674"/>'
  if (has('six')) { s += '<g fill="#c9a77c">'; for (let x = 6; x < 400; x += 24) s += `<rect x="${x - 1.5}" y="196" width="3" height="20"/>`; s += '<rect x="0" y="201" width="400" height="2.5"/><rect x="0" y="209" width="400" height="2.5"/></g>' }
  s += '<path d="M0 226Q200 210 400 226V300H0Z" fill="#5daa58"/><path d="M0 262Q200 252 400 262V300H0Z" fill="#4f9a4c"/>'
  if (done(5)) s += FEAT[5]
  if (done(2)) s += FEAT[2]
  cats.forEach((pl, i) => {
    const sl = SLOTS[i % SLOTS.length], st = pl.stage
    const sway = opts.live ? ` class="sway" style="animation-delay:-${(i * 0.9).toFixed(1)}s"` : ''
    const tap = opts.live ? ` data-cat="${pl.category}" class="plant-tap"` : ''
    s += `<g transform="translate(${sl[0]} ${sl[1]}) scale(${((0.72 + st * 0.045) * k * (sl[1] < 250 ? 0.9 : 1)).toFixed(2)})"${tap}><g${sway}><g class="${grew.has(pl.category) ? 'grew' : ''}">${plantSVG(pl.category, st)}</g></g>${opts.live ? '<rect x="-36" y="-120" width="72" height="124" fill="transparent"/>' : ''}</g>`
  })
  if (!cats.length) s += '<ellipse cx="200" cy="250" rx="22" ry="5" fill="#7a5a3a" opacity=".55"/>'
  if (done(1)) s += FEAT[1]
  if (done(4)) s += FEAT[4]
  if (has('mile')) s += [[292, 296], [308, 288], [324, 282]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="8" ry="3" fill="#c9c4b8"/>`).join('')
  if (done(6)) s += FEAT[6]
  if (done(3)) s += FEAT[3]
  const h = 10 + p * 34
  s += `<g transform="translate(372 270)"><path d="M0 0V${(-h).toFixed(1)}" stroke="#4f8f3a" stroke-width="3" stroke-linecap="round"/><ellipse cx="-7" cy="${(-h + 4).toFixed(1)}" rx="${(4 + p * 6).toFixed(1)}" ry="3" fill="#6cbf5a" transform="rotate(-25 -7 ${(-h + 4).toFixed(1)})"/><ellipse cx="7" cy="${(-h + 8).toFixed(1)}" rx="${(4 + p * 6).toFixed(1)}" ry="3" fill="#6cbf5a" transform="rotate(25 7 ${(-h + 8).toFixed(1)})"/><path d="M-24 0H24L20 20H-20Z" fill="#a86a43"/><path d="M-24 0H24V5H-24Z" fill="#c4865a"/></g>`
  return s
}

/** v6 wxIcon (no rain: CLAUDE.md weather is sunny, partly cloudy or cloudy). */
export function wxIconSVG(w: Weather): string {
  const sun = '<circle cx="13" cy="13" r="7" fill="#ffc83d"/>'
  const cl = (x: number, y: number, c: string) => `<g fill="${c}"><ellipse cx="${x}" cy="${y}" rx="10" ry="6"/><ellipse cx="${x + 6}" cy="${y - 4}" rx="7" ry="6"/></g>`
  return w === 'sun' ? '<circle cx="16" cy="16" r="12" fill="#ffe486" opacity=".6"/><circle cx="16" cy="16" r="8" fill="#ffc83d"/>'
    : w === 'part' ? sun + cl(18, 22, '#dfe7ec') : cl(12, 14, '#c3ccd3') + cl(17, 21, '#a7b4be')
}

export const stageWord = (st: number) => (st <= 1 ? 'just planted' : st <= 4 ? 'young' : st <= 8 ? 'growing' : 'fully grown')

/** Screen-reader description, e.g. "1 gum tree, growing; 1 saltbush, young; a bird bath; sunny sky". */
export function describeGarden(g: GardenState, w: Weather, who: string, when: string): string {
  const parts = g.plants.map((p) => `1 ${FLORA[p.category].plant.toLowerCase()} (${p.title.toLowerCase()}), ${stageWord(p.stage)}`)
  const feats = g.features.map((t) => FEATURE_NAME[t]).filter(Boolean)
  const extra = [g.badges.six ? 'a fence (six months planted)' : '', g.badges.mile ? 'stepping stones (first milestone)' : ''].filter(Boolean)
  const body = [...(parts.length ? parts : ['nothing planted yet, just an empty patch of soil']), ...feats, ...extra].join('; ')
  return `${who} garden ${when}: ${body}; ${WXN[w]} sky.`
}

/** Garden total growth (v6 cmpText): sum of (stage + 1) over plants. */
export const growthSteps = (g: GardenState) => g.plants.reduce((a, p) => a + p.stage + 1, 0)
