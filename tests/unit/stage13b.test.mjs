// Stage 13b item 1: the Edge Functions' parent PIN check fails closed for a parent who has a PIN.
// Run: npm run test:unit
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pinDecision } from '../../supabase/functions/_shared/pinDecision.ts'

test('no PIN: never blocked, even when the check itself fails', () => {
  assert.equal(pinDecision({ any_pin: false, unlocked: true }), 'ok')
  assert.equal(pinDecision({ any_pin: false, unlocked: true, check_failed: false }), 'ok')
  assert.equal(pinDecision(null, false), 'ok')
  assert.equal(pinDecision(null, null), 'ok') // can't tell if there is a PIN: same rule as the database
})

test('PIN set: unlocked goes ahead, locked asks for the PIN', () => {
  assert.equal(pinDecision({ any_pin: true, unlocked: true }), 'ok')
  assert.equal(pinDecision({ any_pin: true, unlocked: false }), 'pin_required')
})

test('PIN set and the check errors: refused (fail closed)', () => {
  assert.equal(pinDecision({ any_pin: true, unlocked: false, check_failed: true }), 'pin_check_failed')
  assert.equal(pinDecision(null, true), 'pin_check_failed') // parent_pin_state failed, but we know there is a PIN
})

test('0.9.0 database answer (no check_failed key) is read as before', () => {
  assert.equal(pinDecision({ any_pin: true, unlocked: false }), 'pin_required')
  assert.equal(pinDecision({ any_pin: true, unlocked: true }), 'ok')
})
