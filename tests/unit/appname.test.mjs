import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const app = JSON.parse(read('app.config.json'))

test('the web address in app.config.json is the one the server functions trust', () => {
  assert.ok(read('supabase/functions/_shared/common.ts').includes(`?? '${app.site}'`), app.site)
  assert.ok(read('supabase/functions/_shared/email.ts').includes(`?? '${app.name}'`), 'the name on emails')
})

test('screens take the name from app.config.json, never typed in', () => {
  const typed = []
  const walk = (dir) => {
    for (const f of fs.readdirSync(new URL(`../../${dir}`, import.meta.url), { withFileTypes: true })) {
      if (f.isDirectory()) walk(`${dir}/${f.name}`)
      else if (/\.tsx?$/.test(f.name) && read(`${dir}/${f.name}`).includes(app.name)) typed.push(`${dir}/${f.name}`)
    }
  }
  walk('src')
  assert.deepEqual(typed, [])
})
