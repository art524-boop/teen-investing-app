// Stage 13: "What's inside" for every made-up fund, the seed preview thresholds, "when it buys" in
// plain words, about how many units, and the teen's money split by source.
// Run: npm run test:unit
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { INSIDE, aboutUnits, buysWords, openWords, seedStage, waffle } from '../../src/lib/fundInside.ts'
import { splitBySource } from '../../src/lib/sources.ts'

const seed = fs.readFileSync(new URL('../../supabase/migrations/20261129114422_008_stage4_seed.sql', import.meta.url), 'utf8')
const codes = [...seed.matchAll(/\('(EX\d\d)', 'Example/g)].map((m) => m[1])

test('every seeded fund has "What\'s inside", and its kinds add up to 100%', () => {
  assert.equal(codes.length, 31)
  for (const c of codes) {
    const x = INSIDE[c]
    assert.ok(x, `${c} has no entry`)
    assert.equal(x.kinds.reduce((a, [, p]) => a + p, 0), 100, `${c} kinds add up to 100`)
    assert.ok(x.n > 0 && x.noun && x.where)
    assert.equal(waffle(x.kinds).reduce((a, b) => a + b, 0), 50, `${c}: 50 squares`)
    for (const [k] of x.top ?? []) assert.ok(!/\b(BHP|CBA|Apple|Microsoft|Nvidia|Commonwealth|Westpac|Google|Amazon)\b/i.test(k), `${c}: no real company names`)
  }
  assert.deepEqual(Object.keys(INSIDE).sort(), [...codes].sort())
})

test('seed preview grows by fixed thresholds and stops at a sprout', () => {
  assert.equal(seedStage(30, 50).stage, -1)
  assert.equal(seedStage(Number.NaN, 50).stage, -1)
  assert.equal(seedStage(50, 50).stage, 0)
  assert.equal(seedStage(99.99, 50).stage, 0)
  assert.equal(seedStage(100, 50).stage, 1)
  assert.equal(seedStage(499, 50).stage, 1)
  assert.equal(seedStage(500, 50).stage, 2)
  assert.equal(seedStage(5_000_000, 50).stage, 2)
})

// Sydney is UTC+11 in December (daylight saving).
const syd = (iso) => Date.parse(iso)
test('"when it buys" in plain words (Sydney time)', () => {
  const fri5pm = syd('2026-12-18T17:00:00+11:00'), mon10 = syd('2026-12-21T10:00:00+11:00')
  assert.equal(openWords(mon10, fri5pm), 'Monday 10am')
  assert.equal(buysWords(false, mon10, fri5pm), 'Buys when the market opens Monday 10am')
  const sat = syd('2026-12-19T12:00:00+11:00')
  assert.equal(openWords(mon10, sat), 'Monday 10am')
  const sun = syd('2026-12-20T20:00:00+11:00')
  assert.equal(openWords(mon10, sun), 'tomorrow 10am')
  const thu3am = syd('2026-12-17T03:00:00+11:00'), thu10 = syd('2026-12-17T10:00:00+11:00')
  assert.equal(openWords(thu10, thu3am), 'today 10am')
  assert.equal(buysWords(true, thu10, thu10 + 3600e3), 'Buys now')
  // Winter (no daylight saving): still 10am Sydney.
  assert.equal(openWords(syd('2026-07-06T10:00:00+10:00'), syd('2026-07-03T18:00:00+10:00')), 'Monday 10am')
})

test('about how many units', () => {
  assert.equal(aboutUnits(100, 83.06), 'about 1.20 units')
  assert.equal(aboutUnits(1000, 23.11), 'about 43.3 units')
  assert.equal(aboutUnits(50000, 26.88), 'about 1,860 units')
  assert.equal(aboutUnits(100, 0), '')
})

test('money split by source adds up to the total', () => {
  // What the server says is still held, by source; another teen's units are left out.
  const orders = [
    { teen_id: 't', kind: 'milestone', etf_code: 'EX07', units: 0.6, cost: 50 }, { teen_id: 't', kind: 'milestone', etf_code: 'EX21', units: 0.55, cost: 50 },
    { teen_id: 't', kind: 'steady', etf_code: 'EX07', units: 1.2, cost: 100 }, { teen_id: 't', kind: 'now', etf_code: 'EX15', units: 9, cost: 200 },
    { teen_id: 'other', kind: 'now', etf_code: 'EX15', units: 5, cost: 100 },
  ]
  const px = { EX07: 84, EX21: 89.5, EX15: 23.11 }
  const parts = splitBySource(orders, 't', (c) => px[c], 'Alex')
  assert.deepEqual(parts.map((p) => p.label), ['Earned by you (milestones)', 'Steady plan', 'Extras from Alex'])
  assert.deepEqual(parts.map((p) => p.putIn), [100, 100, 200])
  assert.equal(parts[2].value, 207.99)
  const total = Math.round((0.6 * 84 + 0.55 * 89.5 + 1.2 * 84 + 9 * 23.11) * 100) / 100 + 0.01
  const fixed = splitBySource(orders, 't', (c) => px[c], 'Alex', { total })
  assert.equal(Math.round(fixed.reduce((a, p) => a + p.value, 0) * 100) / 100, total)
  // Reinvested distributions are a part of their own, shown only once there are any.
  const re = splitBySource([...orders, { teen_id: 't', kind: 'reinvest', etf_code: 'EX07', units: 0.1, cost: 8 }], 't', (c) => px[c], 'Alex')
  assert.deepEqual(re.map((p) => p.kind), ['milestone', 'steady', 'now', 'reinvest'])
  // One plant (World shares only).
  const gl = splitBySource(orders, 't', (c) => px[c], 'Alex', { only: (c) => c === 'EX07' })
  assert.deepEqual(gl.map((p) => p.putIn), [50, 100, 0])
})

// Loop 3: replaying the tour after every lesson is passed still opens a lesson (the first in learning order).
test('firstModule: a caught-up teen falls back to the first lesson in learning order', async () => {
  const { firstModule } = await import('../../src/lib/learnOrder.ts')
  const topics = [{ id: 't2', sort_order: 2, unlock_level: 1 }, { id: 't1', sort_order: 1, unlock_level: 0 }]
  const modules = [{ id: 'm3', topic_id: 't2', sort_order: 1 }, { id: 'm2', topic_id: 't1', sort_order: 2 }, { id: 'm1', topic_id: 't1', sort_order: 1 }]
  assert.equal(firstModule(topics, modules)?.id, 'm1')
  assert.equal(firstModule([], modules)?.id, 'm3') // unknown topics sort last, then by lesson order
  assert.equal(firstModule(topics, []), undefined)
})
