import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const { licensed } = JSON.parse(read('app.config.json'))

test('the app and the emails agree on whether a licence is in place', () => {
  assert.equal(typeof licensed, 'boolean')
  assert.ok(read('supabase/functions/_shared/licensed.ts').includes(`LICENSED = ${licensed}`))
})

test('while there is no licence, emails carry the example line', async () => {
  if (licensed) return
  const line = /EXAMPLE_LINE = '(.+)'/.exec(read('src/lib/app.ts'))[1]
  assert.ok(read('supabase/functions/_shared/email.ts').includes(line), line)
})
