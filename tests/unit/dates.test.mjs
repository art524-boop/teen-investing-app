// A date shows its year when it is half a year away or more: "27 Dec" on an old order doesn't say which one.
import test from 'node:test'
import assert from 'node:assert/strict'
import { farOff } from '../../src/lib/dates.ts'

const days = (n) => new Date(Date.now() + n * 864e5)
test('the year shows only on dates that are far off', () => {
  for (const n of [0, -30, 30, -170, 170]) assert.equal(farOff(days(n)), false, `${n} days`)
  for (const n of [-190, 190, -800]) assert.equal(farOff(days(n)), true, `${n} days`)
})
