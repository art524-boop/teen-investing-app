// Growth stage rule (Stage 11): the first deposit plants a seedling, then each later deposit and
// each two whole months held moves the plant up one of the 5 stages.
// The server (garden_state) sends v6's step count: 2 per later deposit + 1 per two months, max 12.
// Run: npm run test:unit
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { growthStage, nextStage, growText } from '../../src/garden/model.ts'

const NAMES = ['Seedling', 'Sprout', 'Young', 'Mature', 'Flourishing']
/** What garden_state sends: least(12, (deposits - 1) * 2 + whole months / 2). */
const serverSteps = (deposits, months) => Math.min(12, (deposits - 1) * 2 + Math.floor(months / 2))
/** The rule in plain words. */
const byRule = (deposits, months) => Math.min(4, deposits - 1 + Math.floor(months / 2))

test('demo gum tree: planted 23 Sep, 2 deposits, about 2.7 months → Young, 3 of 5', () => {
  const vs = growthStage(serverSteps(2, 2), 2)
  assert.equal(NAMES[vs], 'Young')
  assert.equal(vs + 1, 3)
})

test('one deposit, just planted → Seedling', () => assert.equal(growthStage(serverSteps(1, 0), 1), 0))
test('one deposit, two months → Sprout', () => assert.equal(growthStage(serverSteps(1, 2), 1), 1))
test('three deposits, no time → Young', () => assert.equal(growthStage(serverSteps(3, 1), 3), 2))
test('five deposits → Flourishing', () => assert.equal(growthStage(serverSteps(5, 0), 5), 4))

test('matches the rule for every deposits × months up to 20 × 30, including the server cap at 12', () => {
  for (let d = 1; d <= 20; d++) for (let m = 0; m <= 30; m++) {
    assert.equal(growthStage(serverSteps(d, m), d), byRule(d, m), `${d} deposits, ${m} months`)
  }
})

test('never shrinks: another deposit or another month never lowers the stage', () => {
  for (let d = 1; d <= 20; d++) for (let m = 0; m <= 30; m++) {
    const s = growthStage(serverSteps(d, m), d)
    assert.ok(growthStage(serverSteps(d + 1, m), d + 1) >= s)
    assert.ok(growthStage(serverSteps(d, m + 1), d) >= s)
  }
})

test('next stage: the next deposit, or the next two-month mark (counted in Sydney dates)', () => {
  const now = Date.parse('2026-12-12T02:00:00Z') // 12 Dec, 1 pm in Sydney
  const gum = { category: 'gl', title: 'Global shares', steps: serverSteps(2, 2), since: '2026-09-23', deposits: 2, etfs: ['EX07'] }
  const n = nextStage(gum, now)
  assert.equal(n.vs, 2)
  // Two-month marks from 23 Sep: 23 Nov (passed), 23 Jan → 42 days away.
  assert.equal(n.days, 42)
  assert.ok(n.frac > 0.3 && n.frac < 0.35, `progress ${n.frac}`)
  assert.match(growText(gum, now), /next deposit, or in about 6 weeks/)
})

test('a flourishing plant has nothing left to grow', () => {
  const p = { category: 'gl', title: '', steps: 12, since: '2025-01-01', deposits: 9, etfs: [] }
  assert.equal(nextStage(p, Date.now()).vs, 4)
  assert.match(growText(p, Date.now()), /Flourishing/)
})
