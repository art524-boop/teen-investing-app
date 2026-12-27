// "Credits earned each week" on a parent's page about their teen.
// Run: npm run test:unit
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { creditWeeks, lastWeek, sydWeek } from '../../src/lib/stats.ts'

const at = (iso) => Date.parse(iso)

test('six weeks, Monday to Sunday, each with what was earned in it', () => {
  const total = [{ date: '2026-11-20', added: 100 }, { date: '2026-11-29', added: 105 }, { date: '2026-11-30', added: 110 }, { date: '2026-12-28', added: 125 }]
  assert.deepEqual(creditWeeks(total, '2026-09-01T00:00:00Z', at('2026-12-28T02:00:00Z')), [
    { from: '2026-11-23', n: 5 }, { from: '2026-11-30', n: 5 }, { from: '2026-12-07', n: 0 }, { from: '2026-12-14', n: 0 }, { from: '2026-12-21', n: 0 }, { from: '2026-12-28', n: 15 }])
})

test('it starts in the week the teen was added, and an empty history is all zeros', () => {
  assert.deepEqual(creditWeeks([], '2026-12-27T01:00:00Z', at('2026-12-28T02:00:00Z')), [{ from: '2026-12-21', n: 0 }, { from: '2026-12-28', n: 0 }])
})

test('no week is lost or shown twice when the clocks change', () => {
  // Just after midnight on a Monday in Sydney, with the end of daylight saving (4 April 2027) in between.
  const weeks = creditWeeks([], '2026-01-01T00:00:00Z', at('2027-04-25T14:30:00Z')).map((w) => w.from)
  assert.deepEqual(weeks, ['2027-03-22', '2027-03-29', '2027-04-05', '2027-04-12', '2027-04-19', '2027-04-26'])
})

test('last week is the week before this one, also when the clocks change', () => {
  assert.equal(sydWeek(lastWeek(at('2026-12-27T17:30:00Z'))).from, '2026-12-21') // Monday 4:30 am in Sydney
  assert.equal(sydWeek(lastWeek(at('2026-12-27T12:30:00Z'))).from, '2026-12-14') // Sunday 11:30 pm
  assert.equal(sydWeek(lastWeek(at('2027-04-04T14:30:00Z'))).from, '2027-03-29') // just after daylight saving ends
  assert.equal(sydWeek(lastWeek(at('2026-10-04T13:30:00Z'))).from, '2026-09-28') // and just after it starts
})
