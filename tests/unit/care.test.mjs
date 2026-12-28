// Stage 16: the words that bring the helplines forward (src/lib/care.ts) and the words that make the
// server keep a message apart (private.sounds_unsafe) are the same list.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { UNSAFE, soundsUnsafe } from '../../src/lib/care.ts'
import { QUESTIONS } from '../../src/courses/questions.ts'

test('the app and the server use one list', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/20261228010000_077_stage16_safety_and_end_dates.sql', import.meta.url), 'utf8')
  const server = /'\\m(\(suicid.*\))'/.exec(sql)[1]
  assert.equal(server.replaceAll('\\M', '\\b'), UNSAFE)
})
test('worrying words are caught, everyday money words are not', () => {
  for (const t of ['i want to kill myself', 'I don’t feel safe at home', 'he hits me', 'someone asked for nudes', 'thinking about self-harm', "I don't want to be here anymore", 'I’m going to run away'])
    assert.ok(soundsUnsafe(t), t)
  for (const t of ['My task was not approved', 'The price dropped and I lost $4', 'I hit the wrong button', 'Is my money safe?', 'I can’t log in', 'my order is still waiting', 'the app keeps kicking out', 'when do i get my credits'])
    assert.ok(!soundsUnsafe(t), t)
})
test('our own money questions can always be sent to a parent', () => {
  for (const x of QUESTIONS) assert.ok(!soundsUnsafe(`${x.id} ${x.q}`), x.q)
})
