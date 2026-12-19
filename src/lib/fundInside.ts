// Stage 13 (Part A): "What's inside" each fund, in plain words, plus the small helpers the
// order flow uses (seed preview stage, "when it buys" words, about how many units).
//
// The database has no holdings data for the funds yet (until a data provider is chosen), so this
// table is a plausible general example per fund (kept on the phone, keyed by ETF code). It never
// names a real company: the biggest parts are described ("A large bank"), not named. Screens that
// show it say it is a general example, not the exact holdings, and general information only.

export interface Inside {
  /** About how many things the fund holds. */
  n: number
  /** What those things are: "companies", "loans", "property trusts"... */
  noun: string
  /** Where they are, in plain words. */
  where: string
  /** What kind, as shares of the fund (adds up to 100). */
  kinds: [string, number][]
  /** The three biggest single holdings, described not named, with their rough share (%). */
  top?: [string, number][]
  /** For screened funds: what is left out. */
  out?: string
}

const SHARES_AU: Inside['kinds'] = [['Banks and finance', 30], ['Mining and energy', 22], ['Shops and services', 12], ['Health', 10], ['Everything else', 26]]
const SHARES_WORLD: Inside['kinds'] = [['Technology', 25], ['Shops and services', 15], ['Banks and finance', 15], ['Health', 12], ['Everything else', 33]]
const TOP_WORLD: Inside['top'] = [['A phone and computer maker', 5], ['A software company', 4], ['A computer chip maker', 4]]
const SCREENED_OUT = 'Coal, oil and gas, weapons, gambling and tobacco companies.'

export const INSIDE: Record<string, Inside> = {
  EX01: { n: 200, noun: 'companies', where: 'Australia', kinds: SHARES_AU, top: [['A large bank', 9], ['A mining company', 7], ['A health company', 6]] },
  EX02: { n: 50, noun: 'companies', where: 'Australia', kinds: [['Banks and finance', 34], ['Mining and energy', 26], ['Health', 11], ['Shops and services', 10], ['Everything else', 19]], top: [['A large bank', 11], ['A mining company', 9], ['A health company', 7]] },
  EX03: { n: 50, noun: 'companies', where: 'Australia', kinds: [['Banks and finance', 40], ['Mining and energy', 22], ['Shops and services', 14], ['Phone and power', 10], ['Everything else', 14]], top: [['A large bank', 10], ['A mining company', 8], ['A supermarket group', 6]] },
  EX04: { n: 300, noun: 'companies', where: 'Australia', kinds: [['Banks and finance', 28], ['Mining and energy', 21], ['Shops and services', 12], ['Health', 10], ['Everything else', 29]], top: [['A large bank', 8], ['A mining company', 7], ['A health company', 5]] },
  EX05: { n: 200, noun: 'smaller companies', where: 'Australia', kinds: [['Mining and energy', 22], ['Shops and services', 18], ['Technology', 14], ['Property', 12], ['Everything else', 34]], top: [['A gold miner', 2], ['An online shop', 2], ['A software company', 2]] },
  EX06: { n: 100, noun: 'medium-sized companies', where: 'Australia', kinds: [['Shops and services', 20], ['Mining and energy', 20], ['Technology', 15], ['Health', 12], ['Everything else', 33]], top: [['A travel company', 3], ['A software company', 3], ['A building supplies company', 3]] },
  EX07: { n: 1500, noun: 'companies', where: 'About 23 developed countries, mostly the US, Europe and Japan', kinds: SHARES_WORLD, top: TOP_WORLD },
  EX08: { n: 500, noun: 'companies', where: 'The United States', kinds: [['Technology', 30], ['Shops and services', 15], ['Banks and finance', 13], ['Health', 12], ['Everything else', 30]], top: [['A phone and computer maker', 7], ['A software company', 6], ['A computer chip maker', 6]] },
  EX09: { n: 1500, noun: 'companies', where: 'Developed countries, with most currency moves removed', kinds: SHARES_WORLD, top: TOP_WORLD },
  EX10: { n: 3000, noun: 'companies', where: 'Developed and emerging countries', kinds: [['Technology', 24], ['Banks and finance', 16], ['Shops and services', 15], ['Health', 11], ['Everything else', 34]], top: [['A phone and computer maker', 4], ['A software company', 4], ['A computer chip maker', 3]] },
  EX11: { n: 400, noun: 'companies', where: 'Europe', kinds: [['Banks and finance', 18], ['Factories and industry', 16], ['Health', 15], ['Shops and services', 14], ['Everything else', 37]], top: [['A medicine maker', 3], ['A food company', 3], ['A fashion company', 2]] },
  EX12: { n: 50, noun: 'companies', where: 'Asia', kinds: [['Technology', 40], ['Banks and finance', 20], ['Shops and services', 18], ['Phone and power', 8], ['Everything else', 14]], top: [['A computer chip maker', 10], ['An online shopping company', 8], ['A games and messaging company', 8]] },
  EX13: { n: 1200, noun: 'companies', where: 'India, China, Brazil and other growing economies', kinds: [['Banks and finance', 23], ['Technology', 22], ['Shops and services', 14], ['Mining and energy', 12], ['Everything else', 29]], top: [['A computer chip maker', 7], ['A games and messaging company', 4], ['An online shopping company', 3]] },
  EX14: { n: 50, noun: 'companies', where: 'The largest emerging economies', kinds: [['Technology', 35], ['Banks and finance', 25], ['Shops and services', 15], ['Mining and energy', 10], ['Everything else', 15]], top: [['A computer chip maker', 12], ['A games and messaging company', 9], ['An online shopping company', 6]] },
  EX15: { n: 100, noun: 'companies', where: 'Around the world, mostly the US', kinds: [['Software', 35], ['Computer chips', 30], ['Phones and computers', 20], ['Online services', 15]], top: [['A phone and computer maker', 12], ['A software company', 11], ['A computer chip maker', 10]] },
  EX16: { n: 120, noun: 'companies', where: 'Around the world', kinds: [['Medicines', 45], ['Medical equipment', 25], ['Health insurance and care', 20], ['Everything else', 10]], top: [['A medicine maker', 7], ['A medical equipment maker', 5], ['A health insurer', 5]] },
  EX17: { n: 80, noun: 'companies', where: 'Around the world', kinds: [['Power and water', 40], ['Toll roads and airports', 25], ['Pipelines', 20], ['Phone towers', 15]], top: [['A toll road owner', 6], ['An airport owner', 5], ['A pipeline company', 5]] },
  EX18: { n: 60, noun: 'companies', where: 'Australia', kinds: [['Mining', 65], ['Oil and gas', 25], ['Everything else', 10]], top: [['A large mining company', 25], ['An iron ore miner', 12], ['A gas company', 9]] },
  EX19: { n: 30, noun: 'property trusts', where: 'Australia', kinds: [['Warehouses', 30], ['Shopping centres', 35], ['Offices', 20], ['Everything else', 15]], top: [['A warehouse owner', 30], ['A shopping centre owner', 12], ['An office owner', 8]] },
  EX20: { n: 300, noun: 'property companies', where: 'Around the world', kinds: [['Warehouses', 20], ['Homes for rent', 20], ['Shopping centres', 15], ['Offices', 15], ['Everything else', 30]], top: [['A warehouse owner', 7], ['A data centre owner', 5], ['A phone tower owner', 4]] },
  EX21: { n: 600, noun: 'loans', where: 'Australia', kinds: [['Federal government', 50], ['State governments', 30], ['Companies', 20]] },
  EX22: { n: 150, noun: 'loans', where: 'Australia', kinds: [['Federal government', 65], ['State governments', 35]] },
  EX23: { n: 10000, noun: 'loans', where: 'Around the world, with most currency moves removed', kinds: [['Governments', 60], ['Companies', 30], ['Everything else', 10]] },
  EX24: { n: 300, noun: 'loans', where: 'Mostly Australia', kinds: [['Banks', 45], ['Other companies', 45], ['Everything else', 10]] },
  EX25: { n: 10, noun: 'bank deposits', where: 'Australian banks', kinds: [['The four big banks', 70], ['Other banks', 30]] },
  EX26: { n: 200, noun: 'short loans', where: 'Australia, repaid within 1 to 5 years', kinds: [['Governments', 50], ['Banks', 30], ['Companies', 20]] },
  EX27: { n: 8000, noun: 'investments', where: 'A mix of about 7 funds', kinds: [['World shares', 30], ['Australian shares', 20], ['Bonds', 40], ['Cash', 10]] },
  EX28: { n: 8000, noun: 'investments', where: 'A mix of about 7 funds', kinds: [['World shares', 42], ['Australian shares', 28], ['Bonds', 22], ['Cash', 8]] },
  EX29: { n: 8000, noun: 'investments', where: 'A mix of about 7 funds', kinds: [['World shares', 54], ['Australian shares', 36], ['Bonds', 10]] },
  EX30: { n: 1000, noun: 'companies', where: 'Developed countries', kinds: [['Technology', 30], ['Banks and finance', 16], ['Health', 14], ['Shops and services', 14], ['Everything else', 26]], top: TOP_WORLD, out: SCREENED_OUT },
  EX31: { n: 150, noun: 'companies', where: 'Australia', kinds: [['Banks and finance', 32], ['Health', 14], ['Shops and services', 14], ['Technology', 8], ['Everything else', 32]], top: [['A large bank', 10], ['A health company', 7], ['A software company', 4]], out: SCREENED_OUT },
}

/** Colours for the "what kind" bar: calm, no red or green (those read as loss or gain). */
export const KIND_COLOURS = ['#2f6fb3', '#c99400', '#7b5cc4', '#2a8fa8', '#9aa3ad']

/** Squares per kind for a 50-square picture (each 2%), by largest remainder so they add up to 50. */
export function waffle(kinds: Inside['kinds'], cells = 50): number[] {
  const exact = kinds.map(([, p]) => (p / 100) * cells)
  const out = exact.map(Math.floor)
  let left = cells - out.reduce((a, b) => a + b, 0)
  const order = exact.map((e, i) => [e - Math.floor(e), i] as const).sort((a, b) => b[0] - a[0])
  for (let k = 0; left > 0 && k < order.length; k++, left--) out[order[k][1]]++
  return out
}

/** "About 1,500 companies" */
export const aboutCount = (x: Inside) => `About ${x.n.toLocaleString('en-AU')} ${x.noun}`

/* ------------------------------------------------------------------ the amount's seed preview */

/** What the seed preview shows for an amount: thresholds only (never prices). It stops at a sprout,
 *  so bigger amounts aren't made to look better: in the garden a plant grows with time held. */
export function seedStage(amount: number, min: number): { stage: -1 | 0 | 1 | 2; words: string } {
  if (!(amount >= min)) return { stage: -1, words: `Needs at least $${min}` }
  if (amount < 100) return { stage: 0, words: 'A small seed' }
  if (amount < 500) return { stage: 1, words: 'A seedling' }
  return { stage: 2, words: 'A sprout' }
}

/* ------------------------------------------------------------------ when it buys, in plain words */

const SYD_PARTS = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', weekday: 'long', year: 'numeric', month: '2-digit', day: '2-digit', hour: 'numeric', minute: '2-digit', hourCycle: 'h12' })
function sydParts(ms: number) {
  const p = Object.fromEntries(SYD_PARTS.formatToParts(new Date(ms)).map((x) => [x.type, x.value]))
  return { day: `${p.year}-${p.month}-${p.day}`, weekday: p.weekday, hour: Number(p.hour), minute: p.minute, pm: /pm/i.test(p.dayPeriod ?? '') }
}
/** "Monday 10am", "today 10am", "tomorrow 10am" (Sydney time) for the market's next open. */
export function openWords(nextOpen: number, now: number): string {
  const o = sydParts(nextOpen), n = sydParts(now), t = sydParts(now + 86400000)
  const time = `${o.hour}${o.minute === '00' ? '' : `:${o.minute}`}${o.pm ? 'pm' : 'am'}`
  const day = o.day === n.day ? 'today' : o.day === t.day ? 'tomorrow' : o.weekday
  return `${day} ${time}`
}
/** "Buys now" / "Buys when the market opens Monday 10am". */
export const buysWords = (open: boolean, nextOpen: number, now: number) => (open ? 'Buys now' : `Buys when the market opens ${openWords(nextOpen, now)}`)

/** About how many units an amount buys at a price: "about 1.20 units" / "about 34 units". */
export function aboutUnits(amount: number, price: number): string {
  if (!(price > 0) || !(amount > 0)) return ''
  const u = amount / price
  const s = u >= 100 ? Math.round(u).toLocaleString('en-AU') : u >= 10 ? u.toFixed(1) : u.toFixed(2)
  return `about ${s} unit${s === '1.00' ? '' : 's'}`
}
