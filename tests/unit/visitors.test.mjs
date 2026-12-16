// Garden visitors and money facts (Stage 13): one native animal per level, earned never bought;
// tapping an animal cycles through every fact before any repeats.
// Run: npm run test:unit
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { VISITORS, visitorsAt, visitorForLevel, MONEY_FACTS, nextFact } from '../../src/garden/visitors.ts'

test('one visitor per level, Levels 1 to 8, all different', () => {
  assert.deepEqual(VISITORS.map((v) => v.level), [1, 2, 3, 4, 5, 6, 7, 8])
  assert.equal(new Set(VISITORS.map((v) => v.id)).size, VISITORS.length)
  assert.equal(visitorsAt(0).length, 0)
  assert.equal(visitorsAt(3).length, 3)
  assert.equal(visitorsAt(99).length, VISITORS.length)
  assert.equal(visitorForLevel(4)?.id, 'koala')
})

test('about 30 short facts, no advice or product words', () => {
  assert.ok(MONEY_FACTS.length >= 30)
  for (const f of MONEY_FACTS) {
    assert.ok(f.length <= 140, f)
    assert.doesNotMatch(f, /\b(should|must|buy|sell|best|recommend|you need|guarantee)\b/i, f)
  }
})

test('no repeats until every fact is seen, and a new round never starts with the last one', () => {
  const who = `t-${Math.random()}`
  for (let round = 0; round < 4; round++) {
    const seen = MONEY_FACTS.map(() => nextFact(who))
    assert.equal(new Set(seen).size, MONEY_FACTS.length)
    const first = nextFact(who)
    assert.notEqual(first, seen[seen.length - 1])
    // put the extra one back into the count by finishing this round
    for (let i = 1; i < MONEY_FACTS.length; i++) nextFact(who)
  }
})

test('each teen has their own place in the facts', () => {
  const a = `a-${Math.random()}`, b = `b-${Math.random()}`
  const fromA = [nextFact(a), nextFact(a)]
  const fromB = nextFact(b)
  assert.ok(MONEY_FACTS.includes(fromB))
  assert.notEqual(fromA[0], fromA[1])
})
