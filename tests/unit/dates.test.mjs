// A date shows its year when it's in another year and half a year away or more: "27 Dec" on an old order
// doesn't say which one.
import test from 'node:test'
import assert from 'node:assert/strict'
import { farOff } from '../../src/lib/dates.ts'

const at = (s) => new Date(`${s}T12:00:00`)
test('the year shows only on dates that are far off, in another year', () => {
  for (const [d, now] of [['2026-12-27', '2026-12-27'], ['2026-06-10', '2026-12-27'], ['2027-01-04', '2026-12-27'], ['2026-12-27', '2027-02-01']]) assert.equal(farOff(at(d), at(now)), false, `${d} seen on ${now}`)
  for (const [d, now] of [['2026-06-10', '2027-01-04'], ['2024-12-27', '2026-12-27'], ['2028-02-01', '2027-01-04']]) assert.equal(farOff(at(d), at(now)), true, `${d} seen on ${now}`)
})
