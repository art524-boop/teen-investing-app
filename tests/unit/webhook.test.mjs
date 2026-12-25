import test from 'node:test'
import assert from 'node:assert/strict'
import { readEvent, same, sign, signatureOk } from '../../supabase/functions/_shared/webhook.ts'

const secret = 'x'.repeat(40), other = 'y'.repeat(40), body = '{"id":"evt-1","type":"deposit.cleared"}'
const now = 1_800_000_000_000, t = now / 1000
const head = async (s, at = t, b = body) => `t=${at},v1=${await sign(s, at, b)}`

test('a provider message: only a fresh signature by the right secret passes', async () => {
  assert.equal(await signatureOk(await head(secret), body, [secret], now), true)
  assert.equal(await signatureOk(await head(other), body, [secret], now), false)
  assert.equal(await signatureOk(await head(secret), body.replace('cleared', 'failed'), [secret], now), false, 'changed on the way')
  assert.equal(await signatureOk(await head(secret, t - 301), body, [secret], now), false, 'sent again later')
  assert.equal(await signatureOk(await head(secret, t + 301), body, [secret], now), false, 'from the future')
  for (const h of [null, '', 'v1=abc', `t=${t}`, 't=abc,v1=00']) assert.equal(await signatureOk(h, body, [secret], now), false)
})
test('no secret, or a short one, lets nothing in; the old secret works during a change', async () => {
  assert.equal(await signatureOk(await head(''.padEnd(1, 'a')), body, ['', 'a'], now), false)
  assert.equal(await signatureOk(await head(secret), body, [other, secret], now), true)
})
test('only the agreed shape is read', () => {
  assert.ok(readEvent('{"id":"evt-1","type":"order.filled","subject":"6c266db8-b8c4-4c35-b5cc-fa03625640de","data":{}}'))
  for (const b of ['x', '[]', '{}', '{"id":"evt-1","type":"DROP"}', '{"id":"evt-1","type":"a.b","subject":"1"}', '{"id":"e","type":"a.b"}', '{"id":"evt-1","type":"a.b","data":[]}']) assert.equal(readEvent(b), null, b)
  assert.equal(same('abc', 'abd'), false)
})
