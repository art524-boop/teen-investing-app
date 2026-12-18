// Stage 13 loop fix: browser and extension errors (seen in app_errors from Firefox on iPhone and
// Dark Reader) are not logged; the app's own errors still are.
// Run: npm run test:unit
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isBrowserNoise } from '../../src/lib/errorNoise.ts'

const O = 'https://teeninvest8.netlify.app'
test('browser and extension errors are skipped', () => {
  assert.equal(isBrowserNoise("TypeError: undefined is not an object (evaluating 'window.__firefox__.reader')"), true)
  assert.equal(isBrowserNoise("ReferenceError: Can't find variable: DarkReader"), true)
  assert.equal(isBrowserNoise('ResizeObserver loop completed with undelivered notifications.'), true)
  assert.equal(isBrowserNoise('Script error', 'chrome-extension://abc/content.js', O), true)
  assert.equal(isBrowserNoise('x is not defined', 'https://other.example.com/inject.js', O), true)
})
test("the app's own errors are still logged", () => {
  assert.equal(isBrowserNoise("TypeError: Cannot read properties of undefined (reading 'amount')", `${O}/assets/index-abc.js`, O), false)
  assert.equal(isBrowserNoise('Screen crashed: Maximum update depth exceeded'), false)
})
