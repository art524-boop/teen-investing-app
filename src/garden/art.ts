// Stage 11 garden artwork: hand-built SVG strings, no libraries. Every piece is drawn in its own
// local units with (0, 0) at the point where it touches the ground, so the scene can place, scale
// and animate each one as a separate element (separate elements = the browser animates them on
// the graphics card, which keeps the garden at 60 fps on mid-range phones).
//
// Style: flat illustration with two-tone shading (darker underside, lighter top), soft ground
// shadows, native Australian plants and animals, the same greens as the start screen and intro.

export type Cat = 'gl' | 'di' | 'em' | 'se' | 'au' | 'pr' | 'et' | 'sm' | 'ca' | 'bo'
type Kind = 'tree' | 'fern' | 'bush' | 'strap' | 'grass' | 'mound'

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return h >>> 0 }
export const rng = (seed: string) => {
  let a = hash(seed)
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const f1 = (n: number) => (Math.round(n * 10) / 10).toString()

/** Species: kind of shape, leaf colours (dark, mid, light), bloom colours, trunk colours, mature height. */
export const SPECIES: Record<Cat, { name: string; kind: Kind; leaf: [string, string, string]; bloom: [string, string]; trunk: [string, string]; h: number }> = {
  gl: { name: 'Gum tree', kind: 'tree', leaf: ['#3f7d63', '#5c9c7c', '#86bd9c'], bloom: ['#fff4c8', '#f3dc8a'], trunk: ['#cdbca2', '#e9dfcb'], h: 168 },
  di: { name: 'Paperbark', kind: 'tree', leaf: ['#5d7a43', '#7b9a59', '#a2bd7e'], bloom: ['#fbf6e4', '#e9e0bd'], trunk: ['#d9d0c0', '#f6f1e6'], h: 150 },
  em: { name: 'Banksia', kind: 'tree', leaf: ['#3a6436', '#4f7f45', '#73a05f'], bloom: ['#e98b35', '#c9661f'], trunk: ['#6d4f37', '#8d6a4c'], h: 132 },
  se: { name: 'Tree fern', kind: 'fern', leaf: ['#2f7058', '#43936f', '#6db98f'], bloom: ['#9fd39a', '#6db98f'], trunk: ['#5a3f2c', '#7a5a40'], h: 126 },
  au: { name: 'Wattle', kind: 'bush', leaf: ['#5f8d3e', '#7aa84f', '#9cc46d'], bloom: ['#ffd23f', '#f2b705'], trunk: ['#7a5a3e', '#9a7656'], h: 98 },
  pr: { name: 'Bottlebrush', kind: 'bush', leaf: ['#456f3a', '#5e8a4b', '#82ab66'], bloom: ['#d8344a', '#a82034'], trunk: ['#6e5038', '#8e6c50'], h: 96 },
  et: { name: 'Lilly pilly', kind: 'bush', leaf: ['#2f6a3d', '#3f824c', '#62a36a'], bloom: ['#c23a7a', '#e889b0'], trunk: ['#6e5038', '#8e6c50'], h: 90 },
  sm: { name: 'Kangaroo paw', kind: 'strap', leaf: ['#4c7f3a', '#5f9447', '#86b464'], bloom: ['#d9412f', '#7fb04a'], trunk: ['#8a3a2a', '#b2503a'], h: 92 },
  ca: { name: 'Tussock grass', kind: 'grass', leaf: ['#8e9e52', '#adba6d', '#cfd690'], bloom: ['#efe3b4', '#dccd92'], trunk: ['#8e9e52', '#adba6d'], h: 64 },
  bo: { name: 'Saltbush', kind: 'mound', leaf: ['#7f9d93', '#9fb9ae', '#c3d6cd'], bloom: ['#cf6a5a', '#e59a84'], trunk: ['#7f9d93', '#9fb9ae'], h: 58 },
}
export const STAGE_NAMES = ['Seedling', 'Sprout', 'Young', 'Mature', 'Flourishing'] as const

const shadow = (rx: number) => `<ellipse cx="0" cy="1" rx="${f1(rx)}" ry="${f1(Math.max(3, rx * 0.16))}" fill="#173a1c" opacity=".2"/>`
const mound = (w = 16) => `<path d="M${-w} 2Q0 ${-w * 0.45} ${w} 2Z" fill="#7b5737"/><path d="M${-w * 0.6} 0Q0 ${-w * 0.42} ${w * 0.5} -1" stroke="#9a7350" stroke-width="2" fill="none" stroke-linecap="round"/>`
/** A pointed leaf from (x, y), length l, half-width w, turned a degrees (0 = straight up). */
const leaf = (x: number, y: number, l: number, w: number, a: number, fill: string, op = '') =>
  `<path transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(a)})" d="M0 0Q${f1(w)} ${f1(-l * 0.45)} 0 ${f1(-l)}Q${f1(-w)} ${f1(-l * 0.45)} 0 0Z" fill="${fill}"${op}/>`
/** A soft three-tone clump of foliage. */
const clump = (x: number, y: number, rx: number, ry: number, c: [string, string, string]) =>
  `<ellipse cx="${f1(x)}" cy="${f1(y + ry * 0.18)}" rx="${f1(rx)}" ry="${f1(ry)}" fill="${c[0]}"/>` +
  `<ellipse cx="${f1(x - rx * 0.08)}" cy="${f1(y - ry * 0.08)}" rx="${f1(rx * 0.86)}" ry="${f1(ry * 0.8)}" fill="${c[1]}"/>` +
  `<ellipse cx="${f1(x - rx * 0.28)}" cy="${f1(y - ry * 0.38)}" rx="${f1(rx * 0.42)}" ry="${f1(ry * 0.32)}" fill="${c[2]}" opacity=".9"/>`

/** Saltbush when small: thin woody stems with small oval leaves, each outlined so the silvery
 *  green reads against the lawn (a plain grey-green clump read as a stone). */
const SALT = { stem: '#7a6248', edge: '#3d5f4c', leaf: ['#5e8f6c', '#7fa98a', '#a7c9ae'] as const }
const oval = (x: number, y: number, rx: number, ry: number, a: number, fill: string) =>
  `<ellipse transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(a)})" rx="${f1(rx)}" ry="${f1(ry)}" fill="${fill}" stroke="${SALT.edge}" stroke-width=".55"/>`
function saltStems(n: number, len: number, leaves: number, r: () => number, spread = 116): { svg: string; tips: [number, number][] } {
  let svg = ''
  const tips: [number, number][] = []
  for (let i = 0; i < n; i++) {
    const a = (n === 1 ? 0 : -spread / 2 + (spread * i) / (n - 1)) + (r() - 0.5) * 8
    const rad = (a * Math.PI) / 180, L = len * (0.82 + r() * 0.3)
    const ex = Math.sin(rad) * L, ey = -Math.cos(rad) * L, cx = ex * 0.35, cy = ey * 0.62
    svg += `<path d="M0 0Q${f1(cx)} ${f1(cy)} ${f1(ex)} ${f1(ey)}" stroke="${SALT.stem}" stroke-width="1.7" fill="none" stroke-linecap="round"/>`
    for (let k = 1; k <= leaves; k++) {
      const t = k / (leaves + 0.4), side = k % 2 ? 1 : -1
      const px = 2 * (1 - t) * t * cx + t * t * ex, py = 2 * (1 - t) * t * cy + t * t * ey
      svg += oval(px + side * 2.6 * Math.cos(rad), py + side * 2.6 * Math.sin(rad), 3.2, 1.8, a + side * 55, SALT.leaf[(i + k) % 3])
    }
    svg += oval(ex, ey - 0.8, 2.6, 1.7, a, SALT.leaf[2])
    tips.push([ex, ey])
  }
  return { svg, tips }
}

function seedling(c: Cat): string {
  const S = SPECIES[c], L = S.leaf
  let s = shadow(14) + mound(15)
  if (S.kind === 'mound') return s + saltStems(3, 13, 2, rng(c + 'sd'), 80).svg
  if (S.kind === 'strap' || S.kind === 'grass') s += [-18, 0, 16].map((a, i) => leaf(0, -1, 13 + i * 2, 1.6, a, L[i])).join('')
  else if (S.kind === 'fern') s += '<path d="M0 0Q-1-9 2-14Q6-18 6-13Q6-10 3-11" stroke="' + L[1] + '" stroke-width="2.4" fill="none" stroke-linecap="round"/>'
  else s += `<path d="M0 0Q1-7 0-12" stroke="${L[0]}" stroke-width="2" fill="none"/>` + leaf(0, -11, 10, 4.5, -62, L[1]) + leaf(0, -11, 10, 4.5, 62, L[2])
  return s
}

function sprout(c: Cat): string {
  const S = SPECIES[c], L = S.leaf, r = rng(c + 'sp')
  let s = shadow(16) + mound(16)
  switch (S.kind) {
    case 'strap': for (let i = 0; i < 6; i++) s += leaf((i - 2.5) * 1.5, 0, 22 + r() * 8, 2.2, (i - 2.5) * 11, L[i % 3]); break
    case 'grass': for (let i = 0; i < 11; i++) s += leaf((i - 5) * 1.2, 0, 16 + r() * 8, 1.4, (i - 5) * 9, L[i % 3]); break
    case 'mound': {
      const { svg, tips } = saltStems(5, 22, 3, r)
      s += svg + [tips[1], tips[3]].map(([x, y]) => `<circle cx="${f1(x + 1.5)}" cy="${f1(y + 3)}" r="1.7" fill="${S.bloom[0]}"/>`).join('')
      break
    }
    case 'fern':
      s += [-42, -12, 18, 44].map((a, i) => `<g transform="rotate(${a})"><path d="M0 0Q4-12 2-24" stroke="${L[i % 2]}" stroke-width="2.2" fill="none" stroke-linecap="round"/>${[6, 11, 16, 20].map((y) => `<path d="M${f1(3 - y * 0.05)} ${-y}l5-3M${f1(3 - y * 0.05)} ${-y}l-5-3" stroke="${L[(i + 1) % 3]}" stroke-width="1.6" stroke-linecap="round"/>`).join('')}</g>`).join('')
      s += `<path d="M0 0Q-1-18 3-26Q8-31 8-25Q8-21 4-22" stroke="${L[2]}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`
      break
    default: {
      s += `<path d="M0 0Q2-14 0-28" stroke="${S.trunk[0]}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`
      const lw = c === 'et' ? 5.5 : c === 'au' ? 2.6 : 3.8
      for (let i = 0; i < 3; i++) { const y = -9 - i * 8; s += leaf(0, y, 11 - i, lw, -55 + i * 4, L[i % 3]) + leaf(0, y - 3, 11 - i, lw, 55 - i * 4, L[(i + 1) % 3]) }
      s += leaf(0, -27, 9, lw, 0, L[2])
    }
  }
  return s
}

/** Young (k ≈ .55), mature (1) and flourishing (1.1, with flowers or fruit). */
/** Size of a grown plant against its species height: young, mature, flourishing (each bigger than the last). */
const growK = (vs: number) => (vs === 2 ? 0.85 : vs === 3 ? 1 : 1.15)
function grown(c: Cat, vs: 2 | 3 | 4): string {
  const S = SPECIES[c], L = S.leaf, T = S.trunk, B = S.bloom, r = rng(`${c}-${vs}`)
  const k = growK(vs), h = S.h * k, bloom = vs === 4
  let s = ''
  if (S.kind === 'tree') {
    const tw = (c === 'em' ? 7 : 6) * (0.6 + k * 0.4), top = -h * 0.62, lean = c === 'em' ? 6 : c === 'di' ? -3 : 2
    s += shadow(h * 0.3)
    s += `<path d="M${f1(-tw)} 0C${f1(-tw * 0.6)} ${f1(-h * 0.25)} ${f1(lean - 2.5)} ${f1(top * 0.6)} ${f1(lean - 2)} ${f1(top)}L${f1(lean + 2)} ${f1(top)}C${f1(lean + 2.5)} ${f1(top * 0.6)} ${f1(tw * 0.7)} ${f1(-h * 0.25)} ${f1(tw)} 0Z" fill="${T[0]}"/>`
    s += `<path d="M${f1(tw * 0.15)} 0C${f1(tw * 0.25)} ${f1(-h * 0.25)} ${f1(lean + 0.6)} ${f1(top * 0.6)} ${f1(lean + 1)} ${f1(top)}L${f1(lean + 2)} ${f1(top)}C${f1(lean + 2.5)} ${f1(top * 0.6)} ${f1(tw * 0.7)} ${f1(-h * 0.25)} ${f1(tw)} 0Z" fill="${T[1]}"/>`
    if (c === 'gl') for (let i = 0; i < 3 + vs; i++) s += `<ellipse cx="${f1((r() - 0.5) * tw)}" cy="${f1(-h * 0.08 - r() * h * 0.45)}" rx="${f1(1.4 + r() * 1.5)}" ry="${f1(3 + r() * 4)}" fill="#b4a387" opacity=".8"/>`
    if (c === 'di') for (let i = 0; i < 4 + vs; i++) { const y = -h * 0.05 - r() * h * 0.5; s += `<path d="M${f1(-tw * 0.8)} ${f1(y)}q${f1(tw * 0.8)} -3 ${f1(tw * 1.6)} 0" stroke="#c4b9a5" stroke-width="1.2" fill="none"/>` }
    const br = c === 'em' ? '#5a412d' : T[0]
    s += `<path d="M${f1(lean)} ${f1(top * 0.8)}Q${f1(lean - h * 0.12)} ${f1(top * 0.95)} ${f1(lean - h * 0.2)} ${f1(top * 1.12)}M${f1(lean)} ${f1(top * 0.9)}Q${f1(lean + h * 0.12)} ${f1(top * 1.02)} ${f1(lean + h * 0.19)} ${f1(top * 1.18)}" stroke="${br}" stroke-width="${f1(2 + k * 1.5)}" fill="none" stroke-linecap="round"/>`
    const cy = top * 1.18, cw = h * (c === 'em' ? 0.36 : 0.38), ch = h * (c === 'di' ? 0.3 : 0.24)
    const n = vs === 2 ? 4 : vs === 3 ? 7 : 9
    const pts: [number, number, number][] = []
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r() * 0.5
      pts.push([lean + Math.cos(a) * cw * (0.45 + r() * 0.35), cy + Math.sin(a) * ch * (0.5 + r() * 0.3) - (c === 'di' ? 0 : 4), Math.sin(a)])
    }
    pts.sort((a, b) => a[2] - b[2])
    const crx = h * (c === 'em' ? 0.17 : 0.16), cry = h * (c === 'di' ? 0.15 : 0.12)
    for (const [x, y] of pts) s += c === 'di' ? clump(x, y + cry * 0.4, crx * 0.75, cry * 1.25, L) : clump(x, y, crx, cry, L)
    s += clump(lean, cy - ch * 0.55, crx * 1.05, cry * 1.05, L)
    if (c === 'em') for (let i = 0; i < 10 + vs * 4; i++) { const x = lean + (r() - 0.5) * cw * 1.8, y = cy + (r() - 0.6) * ch * 1.6; s += `<path d="M${f1(x)} ${f1(y)}l3-2l1 2l3-2l1 2l3-2" stroke="${L[2]}" stroke-width="1.3" fill="none" opacity=".8"/>` }
    if (bloom) {
      if (c === 'gl') for (let i = 0; i < 16; i++) { const x = lean + (r() - 0.5) * cw * 1.9, y = cy + (r() - 0.6) * ch * 1.7; s += `<g transform="translate(${f1(x)} ${f1(y)})"><circle r="3.2" fill="${B[0]}"/><circle cx="2" cy="-1.5" r="2.2" fill="${B[1]}"/><circle cx="-2.4" cy="1" r="1.8" fill="#fffbe8"/></g>` }
      if (c === 'di') for (let i = 0; i < 12; i++) { const x = lean + (r() - 0.5) * cw * 1.8, y = cy + (r() - 0.4) * ch * 1.6; s += `<rect x="${f1(x - 2.5)}" y="${f1(y - 7)}" width="5" height="11" rx="2.5" fill="${B[r() > 0.5 ? 0 : 1]}"/>` }
      if (c === 'em') for (let i = 0; i < 9; i++) { const x = lean + (r() - 0.5) * cw * 1.7, y = cy + (r() - 0.7) * ch * 1.5; s += `<g transform="translate(${f1(x)} ${f1(y)})"><rect x="-3.6" y="-12" width="7.2" height="14" rx="3.6" fill="${B[0]}"/><path d="M-3.4-8h6.8M-3.6-4h7.2M-3.4 0h6.8" stroke="${B[1]}" stroke-width="1.2"/></g>` }
    }
  } else if (S.kind === 'fern') {
    const th = vs === 2 ? 4 : h * 0.42
    s += shadow(h * 0.3)
    if (vs > 2) {
      s += `<path d="M-6 0Q-5 ${f1(-th / 2)} -4.5 ${f1(-th)}H4.5Q5 ${f1(-th / 2)} 6 0Z" fill="${T[0]}"/>`
      for (let y = -6; y > -th; y -= 7) s += `<path d="M-5 ${y}l4 3l2-3l3 3l2-3" stroke="${T[1]}" stroke-width="1.5" fill="none"/>`
    }
    const n = vs === 2 ? 6 : vs === 3 ? 9 : 12, fl = h * (vs === 2 ? 0.9 : 0.58)
    const fronds: string[] = []
    for (let i = 0; i < n; i++) {
      const a = -150 + (i / (n - 1)) * 120 + (r() - 0.5) * 8, rad = (a * Math.PI) / 180
      const ex = Math.cos(rad) * fl, ey = Math.sin(rad) * fl * 0.6 + fl * 0.12
      const mx = Math.cos(rad) * fl * 0.5, my = Math.sin(rad) * fl * 0.75 - fl * 0.12
      let f = `<path d="M0 0Q${f1(mx)} ${f1(my)} ${f1(ex)} ${f1(ey)}" stroke="${L[0]}" stroke-width="2" fill="none" stroke-linecap="round"/>`
      for (let t = 0.15; t < 0.95; t += 0.09) {
        const x = 2 * (1 - t) * t * mx + t * t * ex, y = 2 * (1 - t) * t * my + t * t * ey
        const dx = 2 * (1 - t) * mx + 2 * t * (ex - mx), dy = 2 * (1 - t) * my + 2 * t * (ey - my), d = Math.hypot(dx, dy) || 1
        const nx = (-dy / d) * (9 - t * 6), ny = (dx / d) * (9 - t * 6)
        f += `<path d="M${f1(x - nx)} ${f1(y - ny)}L${f1(x)} ${f1(y)}L${f1(x + nx)} ${f1(y + ny)}" stroke="${L[1 + (i % 2)]}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`
      }
      fronds.push(f)
    }
    s += `<g transform="translate(0 ${f1(-th)})">${fronds.join('')}`
    s += `<ellipse cx="0" cy="0" rx="7" ry="4" fill="${T[0]}"/>`
    if (bloom) s += [[-8, -4], [6, -6], [0, -9]].map(([x, y]) => `<path d="M${x} ${y}q-2-10 4-12q6 0 4 6q-2 3-5 1" stroke="${B[0]}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`).join('')
    s += '</g>'
  } else if (S.kind === 'bush') {
    const w = h * (c === 'pr' ? 0.5 : 0.52), cy = -h * 0.55
    s += shadow(w * 0.95)
    s += `<path d="M0 0Q-3 ${f1(-h * 0.3)} ${f1(-w * 0.4)} ${f1(-h * 0.5)}M0 0Q1 ${f1(-h * 0.35)} ${f1(w * 0.3)} ${f1(-h * 0.55)}M0 0V${f1(-h * 0.5)}" stroke="${T[0]}" stroke-width="${f1(2 + k * 1.6)}" fill="none" stroke-linecap="round"/>`
    const n = vs === 2 ? 5 : vs === 3 ? 9 : 11
    const pts: [number, number][] = []
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + r(); pts.push([Math.cos(a) * w * 0.55 * (0.6 + r() * 0.4), cy + Math.sin(a) * h * 0.26 * (0.6 + r() * 0.4)]) }
    pts.sort((a, b) => a[1] - b[1])
    const rx = w * (c === 'au' ? 0.42 : 0.46), ry = h * (c === 'et' ? 0.26 : 0.22)
    for (const [x, y] of pts) s += clump(x, y, rx, ry, L)
    s += clump(0, cy - h * 0.12, rx * 1.1, ry * 1.1, L)
    if (c === 'au') for (let i = 0; i < 26 + vs * 6; i++) { const x = (r() - 0.5) * w * 1.7, y = cy + (r() - 0.5) * h * 0.65; s += `<path d="M${f1(x - 4)} ${f1(y)}h8" stroke="${L[r() > 0.5 ? 2 : 0]}" stroke-width="1.2" opacity=".75" transform="rotate(${Math.round((r() - 0.5) * 70)} ${f1(x)} ${f1(y)})"/>` }
    if (c === 'pr') for (let i = 0; i < 10 + vs * 3; i++) s += leaf((r() - 0.5) * w * 1.5, cy + (r() - 0.3) * h * 0.5, 12, 2.4, (r() - 0.5) * 120, L[2], ' opacity=".85"')
    if (c === 'et') for (let i = 0; i < 9; i++) s += leaf((r() - 0.5) * w * 1.4, cy - h * 0.2 + (r() - 0.5) * h * 0.3, 8, 3.4, (r() - 0.5) * 70, '#d9708f')
    if (bloom) {
      if (c === 'au') for (let i = 0; i < 46; i++) { const a = r() * Math.PI * 2, d = Math.sqrt(r()); const x = Math.cos(a) * d * w * 0.95, y = cy + Math.sin(a) * d * h * 0.36; s += `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(2.6 + r() * 1.6)}" fill="${B[r() > 0.35 ? 0 : 1]}"/>` }
      if (c === 'pr') for (let i = 0; i < 13; i++) { const a = -Math.PI * (0.05 + r() * 0.9), x = Math.cos(a) * w * 0.85, y = cy + Math.sin(a) * h * 0.36; s += `<g transform="translate(${f1(x)} ${f1(y)}) rotate(${f1((a * 180) / Math.PI + 90)})"><rect x="-4.5" y="-14" width="9" height="16" rx="4.5" fill="${B[0]}"/><path d="M-4-11h8M-4.5-7h9M-4.5-3h9" stroke="${B[1]}" stroke-width="1"/><circle cx="-3" cy="-13" r="1" fill="#ffe27a"/><circle cx="3" cy="-9" r="1" fill="#ffe27a"/></g>` }
      if (c === 'et') for (let i = 0; i < 9; i++) { const x = (r() - 0.5) * w * 1.5, y = cy + (r() - 0.2) * h * 0.4; s += `<g transform="translate(${f1(x)} ${f1(y)})"><circle r="3.4" fill="${B[0]}"/><circle cx="4" cy="2" r="3" fill="${B[0]}"/><circle cx="-3" cy="3" r="2.8" fill="${B[1]}"/><circle cx="-1" cy="-1" r="1" fill="#fff" opacity=".7"/></g>` }
    }
  } else if (S.kind === 'strap') {
    s += shadow(h * 0.32)
    const n = vs === 2 ? 9 : 14
    for (let i = 0; i < n; i++) { const t = i / (n - 1) - 0.5; s += leaf(t * 8, 0, h * (0.42 + r() * 0.2), 2.8, t * 95, L[i % 3]) }
    if (vs > 2) {
      const stems = vs === 3 ? 3 : 6
      for (let i = 0; i < stems; i++) {
        const x = (i / (stems - 1) - 0.5) * h * 0.4, top = -h * (0.78 + r() * 0.22), bend = (r() - 0.5) * 10
        s += `<path d="M${f1(x * 0.2)} 0Q${f1(x + bend)} ${f1(top * 0.5)} ${f1(x)} ${f1(top)}" stroke="${T[0]}" stroke-width="2.2" fill="none"/>`
        const paws = vs === 3 ? 2 : 4
        for (let p = 0; p < paws; p++) {
          const px = x + (p % 2 ? 4 : -4), py = top + p * 7
          s += `<g transform="translate(${f1(px)} ${f1(py)}) rotate(${p % 2 ? 28 : -28})"><path d="M0 0q-3-5-2-12q4-2 4 0q2 6-2 12Z" fill="${B[0]}"/><path d="M-1.5-12q2-4 4-1" stroke="${B[1]}" stroke-width="1.8" fill="none" stroke-linecap="round"/></g>`
        }
      }
    }
  } else if (S.kind === 'grass') {
    s += shadow(h * 0.55)
    const n = vs === 2 ? 16 : vs === 3 ? 26 : 32
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1) - 0.5, len = h * (0.7 + r() * 0.35), ex = t * h * 1.5, ey = -len * (1 - Math.abs(t) * 0.7)
      s += `<path d="M${f1(t * 10)} 0Q${f1(t * 14)} ${f1(-len * 0.8)} ${f1(ex)} ${f1(ey)}" stroke="${L[i % 3]}" stroke-width="${f1(1.6 + r())}" fill="none" stroke-linecap="round"/>`
      if (bloom && i % 3 === 0) s += `<ellipse cx="${f1(ex)}" cy="${f1(ey - 4)}" rx="2.6" ry="6.5" fill="${B[i % 2]}" transform="rotate(${f1(t * 60)} ${f1(ex)} ${f1(ey)})"/>`
    }
  } else {
    // mound (saltbush): the same woody stems and outlined oval leaves as the seedling and sprout,
    // grown into a low, wide shrub with red berries: a few when young, more as it matures and flourishes.
    s += shadow(h * 0.72)
    const n = vs === 2 ? 8 : vs === 3 ? 11 : 14, sw = vs === 2 ? 2.4 : 3
    const lx = 4 + vs * 0.4, ly = 2.3 + vs * 0.15
    const stems: string[] = [], leaves: string[] = [], tips: [number, number][] = []
    for (let i = 0; i < n; i++) {
      const a = -78 + (156 * i) / (n - 1) + (r() - 0.5) * 9, rad = (a * Math.PI) / 180
      const L = h * (0.98 - Math.abs(a) / 300) * (0.86 + r() * 0.16)
      const ex = Math.sin(rad) * L * 0.95, ey = -Math.cos(rad) * L * 0.9 - h * 0.08, cx = ex * 0.3, cy = ey * 0.68
      stems.push(`<path d="M${f1(ex * 0.04)} 0Q${f1(cx)} ${f1(cy)} ${f1(ex)} ${f1(ey)}" stroke="${SALT.stem}" stroke-width="${f1(sw * (0.75 + r() * 0.35))}" fill="none" stroke-linecap="round"/>`)
      const m = 3 + vs
      for (let k2 = 1; k2 <= m; k2++) {
        const t = 0.18 + (0.82 * k2) / m, side = k2 % 2 ? 1 : -1
        const px = 2 * (1 - t) * t * cx + t * t * ex, py = 2 * (1 - t) * t * cy + t * t * ey
        const off = lx * 0.75
        leaves.push(`<ellipse transform="translate(${f1(px + side * off * Math.cos(rad))} ${f1(py + side * off * Math.sin(rad))}) rotate(${f1(a + side * (50 + r() * 20))})" rx="${f1(lx * (0.85 + r() * 0.3))}" ry="${f1(ly)}" fill="${SALT.leaf[(i + k2) % 3]}" stroke="${SALT.edge}" stroke-width=".6"/>`)
      }
      leaves.push(`<ellipse transform="translate(${f1(ex)} ${f1(ey - 1)}) rotate(${f1(a)})" rx="${f1(lx * 0.8)}" ry="${f1(ly)}" fill="${SALT.leaf[2]}" stroke="${SALT.edge}" stroke-width=".6"/>`)
      tips.push([ex, ey])
    }
    s += stems.join('') + leaves.join('')
    {
      const nb = bloom ? 14 : vs === 3 ? 7 : 4
      for (let i = 0; i < nb; i++) {
        const [tx, ty] = tips[Math.floor(r() * tips.length)], t = 0.55 + r() * 0.4
        const x = tx * t + (r() - 0.5) * 6, y = ty * t + (r() - 0.5) * 6
        s += `<g transform="translate(${f1(x)} ${f1(y)})"><circle r="2.4" fill="${B[0]}" stroke="#8a3b2f" stroke-width=".5"/><circle cx="3" cy="1.6" r="2" fill="${B[1]}" stroke="#8a3b2f" stroke-width=".5"/>${bloom ? '<circle cx="-1.8" cy="2.6" r="1.8" fill="' + B[0] + '" stroke="#8a3b2f" stroke-width=".5"/>' : ''}<circle cx="-.7" cy="-.8" r=".6" fill="#fff" opacity=".7"/></g>`
      }
    }
  }
  return s
}

/** Plant artwork at a visual stage (0 seedling … 4 flourishing). Height in units: SPECIES[c].h × 1.1 at most. */
export function plantSVG(c: Cat, vs: number): string {
  if (!SPECIES[c]) return ''
  // Seedlings and sprouts are drawn 2.4× so a new bed looks planted, not empty, on any phone.
  return vs <= 0 ? `<g transform="scale(2.4)">${seedling(c)}</g>` : vs === 1 ? `<g transform="scale(2.4)">${sprout(c)}</g>` : grown(c, Math.min(4, vs) as 2 | 3 | 4)
}
/** Width and height of the box that holds a plant at a stage (local units, base at bottom centre). */
export function plantBox(c: Cat, vs: number): { w: number; h: number } {
  const S = SPECIES[c]
  if (vs <= 1) return { w: 112, h: 104 }
  const k = growK(vs)
  const wide = S.kind === 'grass' ? 1.7 : S.kind === 'mound' ? 1.6 : S.kind === 'fern' ? 1.25 : S.kind === 'tree' ? 1.05 : 1.2
  return { w: Math.round(S.h * k * wide + 20), h: Math.round(S.h * k * 1.12 + 14) }
}

/* ------------------------------------------------------------------ creatures */

export const CREATURE_SVG: Record<string, { svg: string; w: number; h: number }> = {
  rosella: { w: 34, h: 40, svg: '<ellipse cx="0" cy="0" rx="9" ry="2" fill="#173a1c" opacity=".18"/><path d="M-2-14L-10 2L-6 3Z" fill="#2b6fd0"/><ellipse cx="2" cy="-20" rx="8" ry="11" fill="#d7262e"/><path d="M-4-22q6 10 10 2q-2 8-8 6Z" fill="#2b6fd0"/><path d="M-3-17l-4-3 8 0Z" fill="#163e8f"/><circle cx="4" cy="-31" r="6.5" fill="#d7262e"/><path d="M6-30q4 2 2 6q-4 0-4-4Z" fill="#7cc6f2"/><circle cx="5" cy="-33" r="1.4" fill="#1a1a1a"/><path d="M9.5-33q3 1 1.6 4l-2-1Z" fill="#f2e3c2"/><path d="M-2-9v8M4-9v8" stroke="#5a4636" stroke-width="1.6"/>' },
  kookaburra: { w: 44, h: 46, svg: '<ellipse cx="0" cy="0" rx="12" ry="2.5" fill="#173a1c" opacity=".18"/><path d="M-8-16L-17 4L-11 4Z" fill="#7a5638"/><path d="M-9-12l-5 13" stroke="#5a3e2a" stroke-width="1.4"/><ellipse cx="0" cy="-20" rx="11" ry="13" fill="#efe6d4"/><path d="M-10-24q2 14 10 14q-8-2-8-16Z" fill="#8a6342"/><path d="M-9-18q3 6 7 6" stroke="#5aa0d6" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="2" cy="-35" r="9" fill="#f4ecdc"/><path d="M-6-38q8-6 14 0q-6-3-14 2Z" fill="#7a5638"/><path d="M-2-35q5-1 9 1" stroke="#6b4a30" stroke-width="2.4" stroke-linecap="round"/><circle cx="3" cy="-36" r="1.6" fill="#1a1a1a"/><path d="M8-34l12 3-12 2Z" fill="#3b3b3b"/><path d="M8-34l12 3-11-1Z" fill="#d9cdb0"/><path d="M-2-8v8M4-8v8" stroke="#5a4636" stroke-width="1.8"/>' },
  bee: { w: 20, h: 16, svg: '<ellipse cx="-2" cy="-10" rx="4" ry="5" fill="#ffffffcc" transform="rotate(-25 -2 -10)"/><ellipse cx="3" cy="-10" rx="4" ry="5" fill="#ffffffaa" transform="rotate(20 3 -10)"/><ellipse cx="0" cy="-5" rx="6.5" ry="4.5" fill="#ffc83d"/><path d="M-2-9v8M2-9v8" stroke="#2a2418" stroke-width="1.8"/><circle cx="6" cy="-6" r="2.4" fill="#2a2418"/>' },
  butterfly: { w: 26, h: 22, svg: '<g class="wing"><path d="M0-10Q-12-22-14-12Q-14-4 0-8Z" fill="#f08a2c"/><path d="M0-8Q-10-2-9 4Q-4 6 0-6Z" fill="#e2662a"/><circle cx="-10" cy="-14" r="1.6" fill="#fff"/><path d="M0-10Q12-22 14-12Q14-4 0-8Z" fill="#f08a2c"/><path d="M0-8Q10-2 9 4Q4 6 0-6Z" fill="#e2662a"/><circle cx="10" cy="-14" r="1.6" fill="#fff"/></g><path d="M0-14V2" stroke="#2a2418" stroke-width="1.8" stroke-linecap="round"/><path d="M0-14q-2-4-4-5M0-14q2-4 4-5" stroke="#2a2418" stroke-width=".8" fill="none"/>' },
  possum: { w: 40, h: 42, svg: '<path d="M-8-6q-16 4-12 18q4 6 9 1q-6 0-5-5q0-6 10-8Z" fill="#3b3734"/><ellipse cx="2" cy="-14" rx="12" ry="13" fill="#8c8680"/><ellipse cx="4" cy="-10" rx="6" ry="8" fill="#d8d2c8"/><circle cx="2" cy="-30" r="9" fill="#9a948e"/><ellipse cx="-5" cy="-38" rx="3.4" ry="5" fill="#9a948e"/><ellipse cx="9" cy="-38" rx="3.4" ry="5" fill="#9a948e"/><ellipse cx="-5" cy="-37" rx="1.8" ry="3" fill="#e8b7b0"/><ellipse cx="9" cy="-37" rx="1.8" ry="3" fill="#e8b7b0"/><circle cx="-1" cy="-31" r="2.6" fill="#fff9d6"/><circle cx="6" cy="-31" r="2.6" fill="#fff9d6"/><circle cx="-1" cy="-31" r="1.3" fill="#1a1a1a"/><circle cx="6" cy="-31" r="1.3" fill="#1a1a1a"/><ellipse cx="2.5" cy="-25.5" rx="2" ry="1.4" fill="#e59a9a"/>' },
  lizard: { w: 58, h: 18, svg: '<ellipse cx="0" cy="0" rx="22" ry="2.5" fill="#173a1c" opacity=".18"/><path d="M-26-4q8-6 22-6q16 0 22 4q-8 4-22 4q-14 0-22-2Z" fill="#9a8466"/><path d="M-16-7h4M-8-9h4M0-9h4M8-8h4" stroke="#5e4c39" stroke-width="2.6" stroke-linecap="round"/><ellipse cx="20" cy="-6" rx="7" ry="4.5" fill="#a89276"/><circle cx="22" cy="-8" r="1.1" fill="#1a1a1a"/><path class="tongue" d="M27-6l6-1-4 2 4 2-6-1Z" fill="#3b5bd8"/><path d="M-10-2l-3 4M6-2l3 4" stroke="#7d6a52" stroke-width="2" stroke-linecap="round"/>' },
  echidna: { w: 50, h: 30, svg: '<ellipse cx="0" cy="0" rx="18" ry="2.5" fill="#173a1c" opacity=".18"/><path d="M-18-1q0-18 18-20q18 2 18 18Z" fill="#5d4532"/>' + Array.from({ length: 18 }, (_, i) => { const a = Math.PI * (0.08 + (i / 17) * 0.84); return `<path d="M${f1(-Math.cos(a) * 14)} ${f1(-Math.sin(a) * 14)}l${f1(-Math.cos(a) * 7)} ${f1(-Math.sin(a) * 7)}" stroke="${i % 2 ? '#efe2c6' : '#3e2c1e'}" stroke-width="2.2" stroke-linecap="round"/>` }).join('') + '<path d="M16-6q8 1 14 4l-1 2q-7-2-13-3Z" fill="#4a3627"/><circle cx="15" cy="-8" r="1.2" fill="#1a1a1a"/>' },
  galah: { w: 40, h: 26, svg: '<g class="wing"><path d="M-4-12Q-14-30 4-24Z" fill="#a7a9ad"/></g><ellipse cx="0" cy="-10" rx="12" ry="6" fill="#e8869f"/><path d="M-12-10l-8-2 2 4Z" fill="#9a9ca0"/><circle cx="10" cy="-13" r="5" fill="#f3b8c6"/><path d="M14-13l4 1-4 1Z" fill="#e8dcc8"/><circle cx="11" cy="-14" r="1" fill="#1a1a1a"/>' },
}

/* ------------------------------------------------------------------ Stage 13: level visitors and reaction animals */
// Each is drawn with its base at y = 0 (like the creatures above). Parts that move have a class:
// .wing (flaps), .head (turns or laughs), .jaw (opens), .lid (blinks), .tail (wags). They move with
// transform only, so the phone's graphics chip does the work.
const sh = (rx: number) => `<ellipse cx="0" cy="0" rx="${rx}" ry="${f1(Math.max(1.6, rx * 0.18))}" fill="#173a1c" opacity=".18"/>`
export const VISITOR_SVG: Record<string, { svg: string; w: number; h: number }> = {
  wren: { w: 34, h: 38, svg: sh(8) +
    '<path class="tail" d="M-5-11L-14-29Q-11-31-8-29L-1-13Z" fill="#26457f"/>' +
    '<ellipse cx="0" cy="-11" rx="8.5" ry="6.6" fill="#d9cfbf"/><path d="M-7-12q5-7 13-4l-1 6q-6-3-12-2Z" fill="#6e5844"/>' +
    '<path d="M-1-15q5-4 11-1l-2 3q-4-2-8 0Z" fill="#1b2236"/>' +
    '<g class="head"><circle cx="5" cy="-20" r="5.6" fill="#2ea6ea"/><path d="M1.5-21.5h8" stroke="#1b2236" stroke-width="2.2" stroke-linecap="round"/><circle cx="6.4" cy="-21.4" r="1.2" fill="#0f0f0f"/><path d="M10.4-20.6l3.4 1-3.4 1Z" fill="#1b1b1b"/><path d="M2-25q3-2 6 0" stroke="#7fd0ff" stroke-width="1.4" fill="none"/></g>' +
    '<path d="M-1-5v5M2-5v5" stroke="#4a3a2c" stroke-width="1.3"/>' },
  lorikeet: { w: 34, h: 42, svg: sh(9) +
    '<path class="tail" d="M-3-12L-10 6L-4 6L1-10Z" fill="#3f9b3a"/>' +
    '<ellipse cx="1" cy="-17" rx="8.5" ry="11" fill="#43ad3e"/><path d="M-6-24q7-5 14 0q0 8-7 10q-7-2-7-10Z" fill="#f0741f"/><path d="M-4-22q5 3 10 0" stroke="#ffd23f" stroke-width="2.2" fill="none"/>' +
    '<path d="M-5-12q6 4 12 0q-1 5-6 6q-5-1-6-6Z" fill="#2f5fbf"/>' +
    '<g class="head"><circle cx="3" cy="-31" r="6.8" fill="#2f5fd0"/><circle cx="5" cy="-32.5" r="1.5" fill="#0f0f0f"/><circle cx="5" cy="-32.5" r="2.4" fill="none" stroke="#e8441f" stroke-width=".9"/><path d="M8.5-31q4.5 0 3.4 4.2l-3.6-1.4Z" fill="#e8441f"/><path d="M-1-37q4-2 7 0" stroke="#7fa6ff" stroke-width="1.4" fill="none"/></g>' +
    '<path d="M-1-6v6M3-6v6" stroke="#5a4636" stroke-width="1.6"/>' },
  wombat: { w: 64, h: 34, svg: sh(22) +
    '<path d="M-24 0Q-27-26 2-27Q24-27 26-8Q26 0 18 0Z" fill="#7b6650"/><path d="M-18-18q14-8 30-4" stroke="#8f7a63" stroke-width="3" fill="none" stroke-linecap="round"/>' +
    '<g class="head"><ellipse cx="18" cy="-14" rx="10" ry="9" fill="#86705a"/><ellipse cx="13" cy="-23" rx="3.2" ry="4.2" fill="#6c5843"/><ellipse cx="13" cy="-22.5" rx="1.6" ry="2.4" fill="#b89a82"/><ellipse cx="26" cy="-13" rx="4.2" ry="3.4" fill="#2e2620"/><circle cx="19" cy="-17" r="1.5" fill="#111"/></g>' +
    '<path d="M-16 0v-5M-6 0v-4M8 0v-4" stroke="#5c4a39" stroke-width="5" stroke-linecap="round"/>' },
  koala: { w: 44, h: 50, svg: sh(13) +
    '<ellipse cx="0" cy="-14" rx="13" ry="14" fill="#9aa1a8"/><ellipse cx="0" cy="-11" rx="8" ry="9" fill="#e9e6e1"/>' +
    '<path d="M-12-6q-2 6 4 6h4M12-6q2 6-4 6h-4" fill="#8b9299"/>' +
    '<g class="head"><circle cx="-11" cy="-37" r="7" fill="#9aa1a8"/><circle cx="11" cy="-37" r="7" fill="#9aa1a8"/><circle cx="-11" cy="-37" r="4.4" fill="#f1eeea"/><circle cx="11" cy="-37" r="4.4" fill="#f1eeea"/>' +
    '<circle cx="0" cy="-32" r="11" fill="#a3aab1"/><ellipse cx="0" cy="-30" rx="4" ry="5.4" fill="#2e2b2a"/><circle cx="-5.4" cy="-35" r="1.5" fill="#111"/><circle cx="5.4" cy="-35" r="1.5" fill="#111"/><g class="lid" style="transform:scaleY(0)"><rect x="-7.2" y="-37" width="3.6" height="3.6" rx="1.8" fill="#a3aab1"/><rect x="3.6" y="-37" width="3.6" height="3.6" rx="1.8" fill="#a3aab1"/></g></g>' },
  glider: { w: 48, h: 42, svg: sh(10) +
    '<path class="tail" d="M-6-8Q-22-6-20 6Q-17 3-15 4Q-16-2-4-4Z" fill="#6f6f78"/>' +
    '<ellipse cx="2" cy="-11" rx="10" ry="9" fill="#a9a8b2"/><ellipse cx="4" cy="-8" rx="5.6" ry="6" fill="#f0ece4"/><path d="M-6-17q6-6 14-2" stroke="#3a3a44" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
    '<g class="head"><path d="M3-30l-3-7 5 4ZM12-30l3-7-5 4Z" fill="#a9a8b2"/><circle cx="7.5" cy="-24" r="8" fill="#b5b4be"/><path d="M7.5-32v8" stroke="#3a3a44" stroke-width="2.2"/><circle cx="4" cy="-24.5" r="2.6" fill="#111"/><circle cx="11" cy="-24.5" r="2.6" fill="#111"/><circle cx="4.8" cy="-25.4" r=".8" fill="#fff"/><circle cx="11.8" cy="-25.4" r=".8" fill="#fff"/><circle cx="7.5" cy="-19.5" r="1.3" fill="#e5a0a8"/></g>' },
  platypus: { w: 66, h: 24, svg: '<ellipse cx="0" cy="-2" rx="31" ry="5.5" fill="#4ea8cf" opacity=".85"/><ellipse class="ripple" cx="-4" cy="-2" rx="22" ry="3.4" fill="#8fd0ea"/>' +
    '<path class="tail" d="M-14-7Q-28-10-30-3Q-24 0-14-3Z" fill="#5a3f2c"/>' +
    '<path d="M-16-4Q-16-15 2-15Q18-15 18-5Q10-2 0-2Q-12-2-16-4Z" fill="#7a573d"/><path d="M-10-12q10-4 22 0" stroke="#8d6a4f" stroke-width="2" fill="none" stroke-linecap="round"/>' +
    '<g class="head"><path d="M16-10q8-2 15 1q1 4-5 4q-6 0-10-1Z" fill="#3b3330"/><circle cx="14" cy="-10.5" r="1.3" fill="#111"/></g>' },
  frogmouth: { w: 32, h: 54, svg: sh(8) +
    '<path class="tail" d="M-3-6L-6 6L2 6L3-6Z" fill="#7c7468"/>' +
    '<path d="M-9-6Q-12-30 0-38Q11-30 9-6Q0-2-9-6Z" fill="#9b948a"/>' + [[-4, -26], [3, -22], [-5, -16], [4, -13], [-1, -9], [5, -30]].map(([x, y]) => `<path d="M${x}${y}l1.5 5" stroke="#5d564d" stroke-width="1.3" stroke-linecap="round"/>`).join('') +
    '<g class="head"><path d="M-9-36Q-10-46 0-46Q10-46 9-36Q0-32-9-36Z" fill="#a8a196"/><path d="M-7-36q7 3 14 0q-2 4-7 4q-5 0-7-4Z" fill="#6b645a"/><circle cx="-4.4" cy="-40" r="2.6" fill="#f2b632"/><circle cx="4.4" cy="-40" r="2.6" fill="#f2b632"/><circle cx="-4.4" cy="-40" r="1.1" fill="#111"/><circle cx="4.4" cy="-40" r="1.1" fill="#111"/><g class="lid" style="transform:scaleY(0)"><rect x="-7.2" y="-42.8" width="5.6" height="5.6" rx="2.8" fill="#a8a196"/><rect x="1.6" y="-42.8" width="5.6" height="5.6" rx="2.8" fill="#a8a196"/></g></g>' },
  wallaby: { w: 48, h: 58, svg: sh(15) +
    '<path class="tail" d="M-6-6Q-22-2-24 0L-24-3Q-16-8-8-12Z" fill="#8a6b4f"/>' +
    '<path d="M-10 0Q-14-20-4-30Q8-36 10-24Q12-10 6 0Z" fill="#a6835f"/><path d="M-2-24q8-2 9 10q-2 8-7 8Q-4-14-2-24Z" fill="#e6d3b8"/>' +
    '<path d="M-2 0h14q2-2 0-4h-10Z" fill="#7d6047"/><path d="M4-22q4 4 2 8" stroke="#7d6047" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
    '<g class="head"><path d="M0-42l-3-12 6 8ZM6-42l2-12 3 10Z" fill="#9b7957"/><ellipse cx="5" cy="-39" rx="7" ry="6.5" fill="#a6835f"/><path d="M8-40q8 0 10 4q-4 3-10 1Z" fill="#a6835f"/><circle cx="17.6" cy="-37.6" r="1.4" fill="#2a2018"/><circle cx="6" cy="-41" r="1.3" fill="#111"/></g>' },
}

/** Reaction animals (they visit and leave). */
export const REACT_SVG: Record<string, { svg: string; w: number; h: number; vb: string }> = {
  // A red-browed finch in flight, carrying a seed in its beak.
  finch: { w: 34, h: 24, vb: '-17 -20 34 24', svg:
    '<path d="M-6-8l-9-2 2 5Z" fill="#4a4a3c"/><path d="M-10-7l-3-1v3Z" fill="#d8342c"/>' +
    '<ellipse cx="0" cy="-8" rx="8" ry="5" fill="#9aa06a"/><ellipse cx="1" cy="-6" rx="6" ry="3" fill="#d9d6c6"/>' +
    '<circle cx="7" cy="-11" r="4.2" fill="#8b9160"/><path d="M4.4-12.6q3-1.6 6 .4" stroke="#d8342c" stroke-width="1.6" fill="none"/><circle cx="8" cy="-11.6" r=".9" fill="#111"/><path d="M10.8-11.2l3 1-3 1Z" fill="#d8342c"/>' +
    '<ellipse cx="15" cy="-9" rx="2.4" ry="1.7" fill="#c98f3c" transform="rotate(-20 15 -9)"/>' +
    '<g class="wing"><path d="M-3-10Q0-22 6-12Z" fill="#7d8355"/></g>' },
  // A southern boobook (a small owl), flying in with its wings spread, then perched.
  owl: { w: 40, h: 44, vb: '-20 -42 40 44', svg: sh(9) +
    '<g class="wing"><path d="M-8-24Q-20-28-19-14Q-12-14-7-16Z" fill="#7a5a3c"/><path d="M8-24Q20-28 19-14Q12-14 7-16Z" fill="#7a5a3c"/></g>' +
    '<ellipse cx="0" cy="-16" rx="10" ry="13" fill="#8b6845"/><path d="M-6-20q6 3 12 0q-1 12-6 13q-5-1-6-13Z" fill="#e3d2b6"/>' + [[-3, -16], [2, -14], [-1, -11], [3, -9]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="1.4" ry="2" fill="#a07a52"/>`).join('') +
    '<g class="head"><ellipse cx="0" cy="-32" rx="10" ry="9" fill="#8b6845"/><circle cx="-4" cy="-32" r="4" fill="#efe3cc"/><circle cx="4" cy="-32" r="4" fill="#efe3cc"/><circle cx="-4" cy="-32" r="2.6" fill="#f2c02e"/><circle cx="4" cy="-32" r="2.6" fill="#f2c02e"/><circle cx="-4" cy="-32" r="1.2" fill="#111"/><circle cx="4" cy="-32" r="1.2" fill="#111"/><path d="M-1.4-29h2.8l-1.4 3Z" fill="#3d3022"/><g class="lid" style="transform:scaleY(0)"><rect x="-6.8" y="-35" width="5.6" height="5.6" rx="2.8" fill="#8b6845"/><rect x="1.2" y="-35" width="5.6" height="5.6" rx="2.8" fill="#8b6845"/></g></g>' +
    '<path d="M-3-3v3M3-3v3" stroke="#d9b46a" stroke-width="1.8" stroke-linecap="round"/>' },
  // The kookaburra again, with a head and a lower beak that move when it laughs.
  kooka: { w: 48, h: 50, vb: '-24 -48 48 50', svg: '<ellipse cx="0" cy="0" rx="12" ry="2.5" fill="#173a1c" opacity=".18"/><path d="M-8-16L-17 4L-11 4Z" fill="#7a5638"/><path d="M-9-12l-5 13" stroke="#5a3e2a" stroke-width="1.4"/><ellipse cx="0" cy="-20" rx="11" ry="13" fill="#efe6d4"/><path d="M-10-24q2 14 10 14q-8-2-8-16Z" fill="#8a6342"/><path d="M-9-18q3 6 7 6" stroke="#5aa0d6" stroke-width="3" fill="none" stroke-linecap="round"/>' +
    '<g class="head"><circle cx="2" cy="-35" r="9" fill="#f4ecdc"/><path d="M-6-38q8-6 14 0q-6-3-14 2Z" fill="#7a5638"/><path d="M-2-35q5-1 9 1" stroke="#6b4a30" stroke-width="2.4" stroke-linecap="round"/><circle cx="3" cy="-36" r="1.6" fill="#1a1a1a"/><path class="jaw" d="M8-32l11 1-11 2Z" fill="#d9cdb0"/><path d="M8-34l12 3-12 0Z" fill="#3b3b3b"/></g>' +
    '<path d="M-2-8v8M4-8v8" stroke="#5a4636" stroke-width="1.8"/>' },
}

/* ------------------------------------------------------------------ decorations */

const wood = '#a8714a', woodDk = '#7c5034', woodLt = '#c98f62'
export const DECOR_SVG: Record<string, { svg: string; w: number; h: number }> = {
  birdbath: { w: 46, h: 44, svg: shadow(18) + '<path d="M-5 0H5L3-26H-3Z" fill="#cdc6b8"/><path d="M-3-26h6l1 4h-8Z" fill="#b9b1a2"/><path d="M-20-28H20Q18-18 0-17Q-18-18-20-28Z" fill="#dcd5c7"/><ellipse cx="0" cy="-28" rx="20" ry="4.6" fill="#bfb6a5"/><ellipse cx="0" cy="-28" rx="17" ry="3.4" fill="#7cc6e6"/><ellipse cx="-5" cy="-28.5" rx="6" ry="1" fill="#d4f0fa"/>' },
  bench: { w: 70, h: 40, svg: shadow(30) + `<rect x="-28" y="-16" width="56" height="5" rx="2" fill="${wood}"/><rect x="-28" y="-30" width="56" height="5" rx="2" fill="${wood}"/><rect x="-28" y="-23" width="56" height="4" rx="2" fill="${woodLt}"/><rect x="-25" y="-30" width="4" height="30" fill="${woodDk}"/><rect x="21" y="-30" width="4" height="30" fill="${woodDk}"/><rect x="-28" y="-16" width="56" height="2" fill="${woodLt}"/>` },
  pond: { w: 110, h: 34, svg: '<ellipse cx="0" cy="-10" rx="52" ry="14" fill="#5d9a4f"/>' + [[-46, -12], [-34, -20], [-14, -23], [10, -23], [32, -20], [46, -12], [36, -3], [12, 1], [-14, 1], [-38, -3]].map(([x, y], i) => `<ellipse cx="${x}" cy="${y}" rx="${7 + (i % 3)}" ry="4" fill="${i % 2 ? '#c9c2b4' : '#b3ab9b'}"/>`).join('') + '<ellipse cx="0" cy="-11" rx="42" ry="9.5" fill="#4ea8cf"/><ellipse cx="-8" cy="-13" rx="22" ry="3.5" fill="#8fd0ea" class="ripple"/><ellipse cx="18" cy="-9" rx="7" ry="3" fill="#4f9a4c"/><path d="M18-9l7-2" stroke="#4ea8cf" stroke-width="1.4"/><circle cx="16" cy="-11" r="2.2" fill="#f7c6d9"/><ellipse cx="-22" cy="-8" rx="5" ry="2.2" fill="#5fae5a"/>' },
  birdhouse: { w: 36, h: 70, svg: shadow(10) + `<rect x="-2.5" y="-40" width="5" height="40" fill="${woodDk}"/><rect x="-13" y="-62" width="26" height="24" rx="2" fill="#e07a52"/><path d="M-16-61L0-74L16-61Z" fill="#a9452f"/><circle cx="0" cy="-51" r="4.5" fill="#4a2416"/><rect x="-1" y="-44" width="2" height="5" fill="${woodDk}"/>` },
  flowers: { w: 120, h: 26, svg: '<path d="M-58 0Q0-12 58 0Z" fill="#6e4a2e"/>' + Array.from({ length: 14 }, (_, i) => { const x = -52 + i * 8, y = -8 - (i % 3) * 3; return `<path d="M${x} -2V${y}" stroke="#4f8f3a" stroke-width="1.6"/><circle cx="${x}" cy="${y}" r="3.8" fill="${['#ff8a8a', '#ffc83d', '#f6f1ff', '#ff9fd0', '#b08cf0'][i % 5]}"/><circle cx="${x}" cy="${y}" r="1.3" fill="#fff3b0"/>` }).join('') },
  letterbox: { w: 34, h: 54, svg: shadow(9) + `<rect x="-2.5" y="-30" width="5" height="30" fill="${woodDk}"/><rect x="-13" y="-48" width="26" height="18" rx="9" fill="#d8443a"/><rect x="-13" y="-39" width="26" height="9" fill="#d8443a"/><rect x="-9" y="-42" width="12" height="2" rx="1" fill="#8e2a22"/><path d="M11-46v-8h6v4h-6" fill="#ffc83d" stroke="#8a6a00" stroke-width=".8"/>` },
  hammock: { w: 108, h: 62, svg: shadow(44) + `<rect x="-50" y="-58" width="6" height="58" fill="${woodDk}"/><rect x="44" y="-58" width="6" height="58" fill="${woodDk}"/><path d="M-44-48Q0-6 44-48" stroke="#e6d3b0" stroke-width="2" fill="none"/><path d="M-40-46Q0-10 40-46Q0-20-40-46Z" fill="#f0a35e"/><path d="M-36-42Q0-14 36-42" stroke="#ffd59a" stroke-width="2.5" fill="none"/><path d="M-30-38Q0-18 30-38" stroke="#4fa3c7" stroke-width="2" fill="none"/>` },
  veggies: { w: 96, h: 40, svg: shadow(42) + `<rect x="-44" y="-16" width="88" height="16" rx="2" fill="${wood}"/><rect x="-44" y="-16" width="88" height="4" fill="${woodLt}"/><rect x="-41" y="-19" width="82" height="5" rx="2" fill="#6e4a2e"/>` + [-32, -16, 0, 16, 32].map((x, i) => i % 2 ? `<path d="M${x}-19l-5-11M${x}-19l0-13M${x}-19l5-11" stroke="#5aa84a" stroke-width="2.4" stroke-linecap="round"/><path d="M${x - 2}-19h4l-2 5Z" fill="#f08a2c"/>` : `<circle cx="${x}" cy="-24" r="7" fill="#7cc35c"/><circle cx="${x - 3}" cy="-26" r="4" fill="#a3d97f"/>`).join('') },
  stones: { w: 0, h: 0, svg: '' },
}

/** The garden-name sign at the gate. `minFont` (units) keeps the name at least 12 px on screen;
 *  the board grows to fit and never reaches past the garden's left edge (the gate is 78 units in). */
export function gateArt(name: string, style: Fence, minFont = 0, board = true): { svg: string; w: number; h: number; vb: string } {
  const post = style === 'picket' ? '#f4f1ea' : style === 'hedge' ? '#7c5034' : woodDk
  const esc = name.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!)
  const size = Math.max(minFont, name.length > 18 ? 9 : name.length > 13 ? 10.5 : 12)
  const bw = Math.max(96, Math.round(name.length * size * 0.58 + 18)), bh = Math.round(size + 12)
  const bx = Math.max(-bw / 2, -74), cx = bx + bw / 2, top = -72 - bh
  const half = Math.ceil(Math.max(55, -bx, bx + bw)) + 2, h = Math.ceil(-top + 4)
  const svg = shadow(40) + `<rect x="-40" y="-70" width="7" height="70" fill="${post}"/><rect x="33" y="-70" width="7" height="70" fill="${post}"/>` +
    `<path d="M-33-44h66M-33-20h66" stroke="${style === 'picket' ? '#e2ddd2' : wood}" stroke-width="5"/><path d="M-33-44L33-20" stroke="${style === 'picket' ? '#e2ddd2' : wood}" stroke-width="4"/>` +
    `<path d="M-30-72v-8M30-72v-8" stroke="#6e4a2e" stroke-width="1.6"/>` + (board ? `<rect x="${f1(bx)}" y="${top}" width="${bw}" height="${bh}" rx="5" fill="#f6e7c4" stroke="#b9925c" stroke-width="2"/>` +
    `<text x="${f1(cx)}" y="${f1(top + bh / 2 + size * 0.36)}" text-anchor="middle" font-family="Lexend, system-ui, sans-serif" font-weight="700" font-size="${f1(size)}" fill="#5a3a1e">${esc}</text>` : '')
  return { svg, w: half * 2, h, vb: `${-half} ${-h + 4} ${half * 2} ${h}` }
}
export const gateSVG = (name: string, style: Fence) => gateArt(name, style).svg

export type Fence = 'rustic' | 'picket' | 'hedge'
/** The back fence across the whole garden width, with a gap for the gate. */
export function fenceSVG(style: Fence, W: number, y: number, gapFrom: number, gapTo: number, x0 = 0): string {
  let s = ''
  if (style === 'hedge') {
    s += `<path d="M${x0} ${y + 4}V${y - 22}` + Array.from({ length: Math.ceil(W / 26) + 1 }, (_, i) => `Q${x0 + i * 26 + 13} ${y - 34} ${x0 + i * 26 + 26} ${y - 22}`).join('') + `V${y + 4}Z" fill="#4f8a45"/>`
    s += Array.from({ length: Math.ceil(W / 26) }, (_, i) => `<ellipse cx="${x0 + i * 26 + 10}" cy="${y - 22}" rx="8" ry="4" fill="#6aa35a"/>`).join('')
    s += `<rect x="${gapFrom}" y="${y - 40}" width="${gapTo - gapFrom}" height="48" fill="url(#gx-lawn)"/>`
    return s
  }
  const segs: [number, number][] = [[x0, gapFrom], [gapTo, x0 + W]]
  for (const [a, b] of segs) {
    if (style === 'picket') {
      for (let x = a + 4; x < b - 2; x += 11) s += `<path d="M${x} ${y + 2}V${y - 24}l3.5-4 3.5 4V${y + 2}Z" fill="#f4f1ea" stroke="#d8d1c2" stroke-width=".8"/>`
      s += `<rect x="${a}" y="${y - 18}" width="${b - a}" height="3" fill="#e2ddd2"/><rect x="${a}" y="${y - 7}" width="${b - a}" height="3" fill="#e2ddd2"/>`
    } else {
      for (let x = a + 6; x < b; x += 34) s += `<rect x="${x - 2.5}" y="${y - 30}" width="5" height="32" fill="${woodDk}"/>`
      s += `<rect x="${a}" y="${y - 25}" width="${b - a}" height="4" rx="2" fill="${wood}"/><rect x="${a}" y="${y - 13}" width="${b - a}" height="4" rx="2" fill="${wood}"/>`
    }
  }
  return s
}

/** Fairy lights strung along the fence top; `glow` draws only the lit bulbs (the night layer). */
export function lightsSVG(W: number, y: number, glow: boolean, x0 = 0): string {
  let s = glow ? '' : `<path d="M${x0} ${y}` + Array.from({ length: Math.ceil(W / 40) }, (_, i) => `Q${x0 + i * 40 + 20} ${y + 9} ${x0 + i * 40 + 40} ${y}`).join('') + '" stroke="#5a4a3a" stroke-width="1" fill="none"/>'
  const cols = ['#ffe58a', '#ffb3c7', '#bfe6ff', '#c9f5b5']
  for (let i = 0; i < W / 20; i++) {
    const x = x0 + i * 20 + 10, t = ((x - x0) % 40) / 40, yy = y + 4 * 9 * t * (1 - t) * 0.9 + 3
    s += glow ? `<circle cx="${x}" cy="${f1(yy)}" r="7" fill="${cols[i % 4]}" opacity=".35"/><circle cx="${x}" cy="${f1(yy)}" r="2.6" fill="${cols[i % 4]}"/>` : `<circle cx="${x}" cy="${f1(yy)}" r="2.4" fill="${cols[i % 4]}" opacity=".9"/>`
  }
  return s
}

/** The seedling tray at the garden edge (waiting orders); one pot per waiting order (up to 4). */
export function traySVG(n: number): string {
  let s = shadow(30) + `<rect x="-30" y="-34" width="60" height="6" rx="2" fill="${wood}"/><rect x="-27" y="-28" width="4" height="28" fill="${woodDk}"/><rect x="23" y="-28" width="4" height="28" fill="${woodDk}"/><rect x="-27" y="-10" width="54" height="3" fill="${woodDk}"/>`
  for (let i = 0; i < Math.min(4, Math.max(1, n)); i++) {
    const x = -20 + i * 13
    s += `<path d="M${x - 5}-34h10l-1.5 -9h-7Z" transform="translate(0 0)" fill="#c46a3c"/><rect x="${x - 6}" y="-45" width="12" height="3" rx="1" fill="#d98252"/><path d="M${x}-45q-1-6 0-9" stroke="#4f8f3a" stroke-width="1.6" fill="none"/><ellipse cx="${x - 3}" cy="-53" rx="3.6" ry="1.8" fill="#6cbf5a" transform="rotate(-30 ${x - 3} -53)"/><ellipse cx="${x + 3}" cy="-54" rx="3.6" ry="1.8" fill="#8fd174" transform="rotate(30 ${x + 3} -54)"/>`
  }
  return s
}
/** One seedling in a pot (carried from the tray to its spot when an order fills). */
export const POT_SVG = '<path d="M-6 0h12l-2-11h-8Z" fill="#c46a3c"/><rect x="-7.5" y="-13" width="15" height="3.5" rx="1" fill="#d98252"/><path d="M0-13q-1-7 0-11" stroke="#4f8f3a" stroke-width="1.8" fill="none"/><ellipse cx="-4" cy="-23" rx="4.5" ry="2.2" fill="#6cbf5a" transform="rotate(-30 -4 -23)"/><ellipse cx="4" cy="-24" rx="4.5" ry="2.2" fill="#8fd174" transform="rotate(30 4 -24)"/>'

export const CAN_SVG = '<g><path d="M-14-6h26v-18h-26Z" fill="#3f9fa8"/><path d="M-14-24h26v4h-26Z" fill="#6cc3c9"/><path d="M12-18l16-12" stroke="#3f9fa8" stroke-width="4" stroke-linecap="round"/><ellipse cx="29" cy="-31" rx="3" ry="4" fill="#2d8189" transform="rotate(40 29 -31)"/><path d="M-14-20q-10 2-8 10" stroke="#2d8189" stroke-width="3" fill="none"/><path d="M-10-26q12-10 20 0" stroke="#2d8189" stroke-width="3" fill="none"/></g>'

/** The parent's note: a small wooden sign on a stake. */
export const NOTE_SVG = shadow(12) + `<rect x="-2" y="-30" width="4" height="30" fill="${woodDk}"/><rect x="-20" y="-50" width="40" height="24" rx="3" fill="#f6e7c4" stroke="#b9925c" stroke-width="1.6"/><path d="M-12-42h24M-12-36h18" stroke="#b9925c" stroke-width="1.6" stroke-linecap="round"/><path d="M12-33c0-2 3-2 3 0c0-2 3-2 3 0c0 2-3 4-3 4s-3-2-3-4Z" fill="#e0556a"/>`

/** The seed jar: a glass jar filled to `p` (0–1) with seeds; `full` shows a soft glow. */
export function jarSVG(p: number, full: boolean): string {
  const top = 18, bot = 86, h = (bot - top) * Math.max(0, Math.min(1, p)), r = rng('jar')
  let seeds = ''
  const rows = Math.ceil(h / 6)
  for (let i = 0; i < rows; i++) {
    const y = bot - 4 - i * 6
    for (let x = 12; x < 58; x += 7) seeds += `<ellipse cx="${f1(x + (i % 2) * 3 + (r() - 0.5) * 2)}" cy="${f1(y + (r() - 0.5) * 2)}" rx="3.3" ry="2.3" fill="${['#c98f3c', '#a8712e', '#e0a94e', '#8a5a26'][Math.floor(r() * 4)]}" transform="rotate(${Math.round((r() - 0.5) * 60)} ${f1(x)} ${f1(y)})"/>`
  }
  return (full ? '<ellipse cx="35" cy="54" rx="40" ry="46" fill="#ffe486" opacity=".55"/>' : '') +
    '<defs><clipPath id="jarclip"><path d="M10 16h50v62q0 10-10 10H20q-10 0-10-10Z"/></clipPath></defs>' +
    '<path d="M10 16h50v62q0 10-10 10H20q-10 0-10-10Z" fill="#eaf6f8" opacity=".75"/>' +
    `<g clip-path="url(#jarclip)">${seeds}</g>` +
    '<path d="M10 16h50v62q0 10-10 10H20q-10 0-10-10Z" fill="none" stroke="#a9c9cf" stroke-width="2.4"/>' +
    '<path d="M16 24v50" stroke="#fff" stroke-width="3" opacity=".7" stroke-linecap="round"/>' +
    '<rect x="7" y="7" width="56" height="11" rx="3" fill="#c98f3c"/><rect x="7" y="7" width="56" height="4" rx="2" fill="#e0a94e"/>' +
    '<rect x="20" y="40" width="30" height="18" rx="3" fill="#fffdf5" stroke="#d6c4a0"/><path d="M27 51q4-8 8 0q4-8 8 0" stroke="#5aa84a" stroke-width="2" fill="none" stroke-linecap="round"/>'
}

export const SEED_SVG = '<ellipse cx="0" cy="0" rx="3.6" ry="2.5" fill="#c98f3c" transform="rotate(-25)"/><ellipse cx="-1" cy="-.8" rx="1.4" ry=".7" fill="#f2cf8a"/>'

/* ------------------------------------------------------------------ scenery */

/** Far hills with distant gum trees (the slowest parallax layer). */
export function farHillsSVG(W: number): string {
  let s = `<path d="M0 300Q${W * 0.18} 236 ${W * 0.38} 270T${W * 0.78} 262T${W} 250V420H0Z" fill="url(#gx-far)"/>`
  const r = rng('far')
  for (let i = 0; i < 14; i++) { const x = r() * W, y = 268 + r() * 24, k = 0.5 + r() * 0.4; s += `<g transform="translate(${f1(x)} ${f1(y)}) scale(${f1(k)})" opacity=".55"><rect x="-1.5" y="-18" width="3" height="18" fill="#7f9a8c"/><ellipse cx="0" cy="-24" rx="11" ry="9" fill="#8fb3a0"/><ellipse cx="-5" cy="-21" rx="7" ry="6" fill="#86ab97"/></g>` }
  return s
}
export function midHillsSVG(W: number): string {
  let s = `<path d="M0 330Q${W * 0.25} 290 ${W * 0.52} 318T${W} 300V430H0Z" fill="url(#gx-mid)"/>`
  const r = rng('mid')
  for (let i = 0; i < 9; i++) { const x = r() * W, y = 318 + r() * 14; s += `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(10 + r() * 10)}" ry="${f1(6 + r() * 4)}" fill="#7fbf74" opacity=".8"/>` }
  return s
}
/** Lawn, the winding path from the gate, grass texture and the soft speckles. */
export function lawnSVG(W: number, H: number, y0: number, x0 = 0): string {
  let s = `<path d="M${x0} ${y0}Q${x0 + W * 0.5} ${y0 - 14} ${x0 + W} ${y0}V${H}H${x0}Z" fill="url(#gx-lawn)"/>`
  s += `<rect x="${x0}" y="${y0 - 6}" width="${W}" height="${H - y0 + 6}" fill="url(#gx-tex)" opacity=".55"/>`
  const r = rng('lawn')
  for (let i = 0; i < Math.round(16 * W / 600); i++) s += `<ellipse cx="${f1(x0 + r() * W)}" cy="${f1(y0 + 20 + r() * (H - y0 - 30))}" rx="${f1(18 + r() * 30)}" ry="${f1(5 + r() * 6)}" fill="#9bd48a" opacity=".35"/>`
  s += `<path d="M58 ${y0 + 4}C80 ${y0 + 60} 220 ${y0 + 80} 250 ${y0 + 140}S300 ${H - 40} 320 ${H}H380C360 ${H - 40} 330 ${y0 + 130} 290 ${y0 + 120}S110 ${y0 + 50} 98 ${y0 + 4}Z" fill="#e8d6ad"/>`
  s += `<path d="M66 ${y0 + 8}C90 ${y0 + 58} 224 ${y0 + 82} 256 ${y0 + 140}" stroke="#d6bf8f" stroke-width="3" fill="none" opacity=".6"/>`
  return s
}
/** A garden bed (soil plot with a timber edge). Open beds are soil; locked beds are a dashed outline. */
export function bedSVG(w: number, open: boolean): string {
  if (!open) return `<ellipse cx="0" cy="0" rx="${w / 2}" ry="${w * 0.14}" fill="#6fb864" stroke="#4f8f3a" stroke-width="2" stroke-dasharray="6 5" opacity=".9"/>`
  const r = rng('bed' + w)
  let s = `<ellipse cx="0" cy="3" rx="${w / 2 + 4}" ry="${f1(w * 0.14 + 4)}" fill="${woodDk}"/><ellipse cx="0" cy="0" rx="${w / 2 + 4}" ry="${f1(w * 0.14 + 4)}" fill="${wood}"/><ellipse cx="0" cy="0" rx="${w / 2}" ry="${f1(w * 0.14)}" fill="#6e4a2e"/>`
  for (let i = 0; i < w / 10; i++) s += `<ellipse cx="${f1((r() - 0.5) * w * 0.85)}" cy="${f1((r() - 0.5) * w * 0.2)}" rx="2.2" ry="1.3" fill="#8a6342"/>`
  // Ground cover (creeping native groundcover with tiny flowers) so a bed never looks bare.
  const g = ['#5c9a4c', '#74b05e', '#8fc673'], fl = ['#fff6f0', '#ffd23f', '#c9a4f0', '#ff9fb8']
  const n = Math.round(w / 9)
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + r() * 0.3, d = 0.62 + r() * 0.33
    const x = Math.cos(a) * (w / 2) * d, y = Math.sin(a) * w * 0.14 * d
    s += `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(5 + r() * 4)}" ry="${f1(3 + r() * 1.6)}" fill="${g[i % 3]}"/><ellipse cx="${f1(x - 1.5)}" cy="${f1(y - 1.2)}" rx="${f1(2.6 + r() * 1.6)}" ry="1.6" fill="${g[(i + 1) % 3]}"/>`
    if (i % 3 === 0) s += `<circle cx="${f1(x + 2)}" cy="${f1(y - 2.4)}" r="1.7" fill="${fl[(i / 3) % 4]}"/>`
  }
  return s
}
/** A bed's sign post; the live garden shows its "Level n" board as a 12 px+ overlay label. */
export const LOCK_POST_SVG = `<rect x="-2" y="-30" width="4" height="30" fill="${woodDk}"/><ellipse cx="0" cy="0" rx="6" ry="2" fill="#173a1c" opacity=".2"/>`
export const lockSignSVG = (lvl: number) => `<rect x="-1.5" y="-26" width="3" height="26" fill="${woodDk}"/><rect x="-22" y="-44" width="44" height="20" rx="3" fill="#fffdf5" stroke="#b9925c" stroke-width="1.5"/><text x="0" y="-30" text-anchor="middle" font-family="Lexend, system-ui, sans-serif" font-size="10.5" font-weight="700" fill="#5a3a1e">Milestone ${lvl}</text>`
export const STONES = (pts: [number, number][]) => pts.map(([x, y], i) => `<ellipse cx="${x}" cy="${y + 2}" rx="13" ry="5.5" fill="#9e968a"/><ellipse cx="${x}" cy="${y}" rx="13" ry="5.5" fill="${i % 2 ? '#d2cbbf' : '#c6bfb2'}"/>`).join('')

/** Foreground grass tufts and wildflowers (the fastest parallax layer). */
export function tuftSVG(i: number): string {
  const r = rng('tuft' + i), c = ['#3f8a3c', '#4f9a4c', '#5fae5a']
  let s = ''
  for (let k = 0; k < 9; k++) { const t = k / 8 - 0.5; s += `<path d="M${f1(t * 10)} 0Q${f1(t * 16)} -14 ${f1(t * 30 + (r() - 0.5) * 6)} ${f1(-18 - r() * 12)}" stroke="${c[k % 3]}" stroke-width="2.4" fill="none" stroke-linecap="round"/>` }
  if (i % 2 === 0) s += `<path d="M2 0V-26" stroke="#4f8f3a" stroke-width="1.6"/><circle cx="2" cy="-27" r="4" fill="${['#fff6f0', '#ffc83d', '#ff9fd0', '#b08cf0'][i % 4]}"/><circle cx="2" cy="-27" r="1.4" fill="#ffb020"/>`
  return s
}

/* ------------------------------------------------------------------ sky */

export type TimeOfDay = 'morning' | 'day' | 'golden' | 'evening' | 'night'
export type GWeather = 'sun' | 'part' | 'cloud' | 'rain' | 'rainbow'
const SKIES: Record<TimeOfDay, [string, string]> = {
  morning: ['#8fcbf0', '#ffe4c8'], day: ['#62b9ea', '#d6f0fb'], golden: ['#7aa9d6', '#ffcf8f'],
  evening: ['#3f4f8e', '#f2a17c'], night: ['#0d1836', '#283d6c'],
}
const GREY: Record<TimeOfDay, [string, string]> = {
  morning: ['#a9bccb', '#e7e3dc'], day: ['#a2b6c6', '#e3eaee'], golden: ['#a7aebd', '#ecd6bc'],
  evening: ['#4c5578', '#b99a92'], night: ['#121a30', '#2c3753'],
}
export function skyColours(t: TimeOfDay, w: GWeather): [string, string] { return w === 'cloud' || w === 'rain' ? GREY[t] : SKIES[t] }
/** Where the sun (or moon) sits for each time of day, as a fraction of the sky box. */
export const SUN_AT: Record<TimeOfDay, [number, number]> = { morning: [0.14, 0.46], day: [0.74, 0.16], golden: [0.86, 0.5], evening: [0.8, 0.3], night: [0.78, 0.16] }
/** World tint over the garden (night is darker, golden hour warmer). */
export const TINT: Record<TimeOfDay, string> = { morning: 'rgba(255,200,150,.08)', day: 'rgba(0,0,0,0)', golden: 'rgba(255,160,70,.13)', evening: 'rgba(60,50,130,.24)', night: 'rgba(8,16,52,.5)' }

export const CLOUD_SVG = (c: string) => `<svg viewBox="0 0 120 50" width="100%" height="100%" aria-hidden="true"><g fill="${c}"><ellipse cx="60" cy="34" rx="56" ry="15"/><ellipse cx="42" cy="26" rx="26" ry="18"/><ellipse cx="72" cy="20" rx="24" ry="19"/></g><ellipse cx="66" cy="14" rx="12" ry="5" fill="#fff" opacity=".35"/></svg>`
export const RAINBOW_SVG = '<svg viewBox="0 0 400 200" width="100%" height="100%" aria-hidden="true"><g fill="none" stroke-width="9" opacity=".55">' + ['#ff7a7a', '#ffb347', '#ffe066', '#8fd18a', '#7cc3e0', '#9b8cf0'].map((c, i) => `<path d="M${20 + i * 9} 200A${180 - i * 9} ${180 - i * 9} 0 0 1 ${380 - i * 9} 200" stroke="${c}"/>`).join('') + '</g></svg>'
export const WX_ICON: Record<GWeather, string> = {
  sun: '<circle cx="16" cy="16" r="12" fill="#ffe486" opacity=".6"/><circle cx="16" cy="16" r="8" fill="#ffc83d"/>',
  part: '<circle cx="13" cy="13" r="7" fill="#ffc83d"/><g fill="#dfe7ec"><ellipse cx="18" cy="22" rx="10" ry="6"/><ellipse cx="24" cy="18" rx="7" ry="6"/></g>',
  cloud: '<g fill="#c3ccd3"><ellipse cx="12" cy="14" rx="10" ry="6"/><ellipse cx="18" cy="10" rx="7" ry="6"/></g><g fill="#a7b4be"><ellipse cx="17" cy="21" rx="10" ry="6"/><ellipse cx="23" cy="17" rx="7" ry="6"/></g>',
  rain: '<g fill="#a7b4be"><ellipse cx="15" cy="13" rx="11" ry="7"/><ellipse cx="21" cy="9" rx="8" ry="7"/></g><path d="M10 22l-2 5M16 22l-2 5M22 22l-2 5" stroke="#4ea8cf" stroke-width="2.2" stroke-linecap="round"/>',
  rainbow: '<g fill="none" stroke-width="3"><path d="M4 26a12 12 0 0 1 24 0" stroke="#ff7a7a"/><path d="M7 26a9 9 0 0 1 18 0" stroke="#ffe066"/><path d="M10 26a6 6 0 0 1 12 0" stroke="#7cc3e0"/></g>',
}
