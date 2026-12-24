import test from 'node:test'
import assert from 'node:assert/strict'
import { networkAddress, originAllowed, resetRedirect } from '../../supabase/functions/_shared/network.ts'

const h = (o) => (n) => o[n] ?? null
const live = { site: 'https://teeninvest8.netlify.app' }

test('a made-up forwarded-for entry never becomes the address', () => {
  assert.equal(networkAddress(h({ 'x-forwarded-for': '6.6.6.6, 203.0.113.9' })), '203.0.113.9')
  assert.equal(networkAddress(h({ 'x-forwarded-for': '6.6.6.6', 'cf-connecting-ip': '203.0.113.9' })), '203.0.113.9')
  assert.equal(networkAddress(h({ 'x-forwarded-for': ' , ' })), 'unknown')
  assert.equal(networkAddress(h({})), 'unknown')
  assert.equal(networkAddress(h({ 'x-real-ip': '203.0.113.9' })), '203.0.113.9')
})
test('only the live site, its previews and named addresses may call', () => {
  for (const o of [null, 'https://teeninvest8.netlify.app', 'https://deploy-preview-31--teeninvest8.netlify.app']) assert.ok(originAllowed(o, live), String(o))
  for (const o of ['https://evil.example', 'https://teeninvest8.netlify.app.evil.example', 'https://xteeninvest8.netlify.app', 'http://teeninvest8.netlify.app', 'https://deploy-preview-1--other.netlify.app', 'https://branch--teeninvest8.netlify.app', 'http://localhost:4190', 'null']) assert.ok(!originAllowed(o, live), o)
  assert.ok(originAllowed('https://app.example.au', { ...live, extra: 'https://app.example.au/, https://b.example' }))
  assert.ok(originAllowed('http://localhost:4190', { ...live, local: true }))
})
test('a reset link leads to the page that asked, never from live to a preview', () => {
  const L = 'https://teeninvest8.netlify.app', P = 'https://deploy-preview-31--teeninvest8.netlify.app'
  assert.equal(resetRedirect(`${L}/parent/reset`, L, live), `${L}/parent/reset`)
  assert.equal(resetRedirect(`${P}/parent/reset`, L, live), `${L}/parent/reset`)
  assert.equal(resetRedirect(`${P}/parent/reset`, P, live), `${P}/parent/reset`)
  assert.equal(resetRedirect('https://evil.example/parent/reset', 'https://evil.example', live), `${L}/parent/reset`)
  assert.equal(resetRedirect(undefined, null, live), `${L}/parent/reset`)
})
