// The browser and API suites against the local copy, a few at a time.
//   node scripts/test-e2e.mjs [name-part ...]     (after "npm run build" and "source /tmp/stage15-local/env.sh")
// JOBS=3 at once, OUT=/tmp/test-e2e for logs. Each suite gets its own private demo copy or its own
// new made-up parents, so nothing is shared between suites that run together.
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'

process.env.LOCAL_ONLY = '1'
await import('../tests/e2e/lib/guard.mjs')
const DB = process.env.DB, PW = process.env.E2E_PASSWORD
if (!DB || !PW || !process.env.DEMO_CODE) { console.error('source /tmp/stage15-local/env.sh first'); process.exit(2) }
const OUT = process.env.OUT ?? '/tmp/test-e2e', JOBS = Number(process.env.JOBS ?? 3), PORT = 4190
fs.mkdirSync(OUT, { recursive: true })
const { demoCopy } = await import('../tests/e2e/lib/session.mjs')
const sql = (q) => execFileSync('psql', [DB, '-qAt', '-v', 'ON_ERROR_STOP=1', '-c', q], { encoding: 'utf8' }).trim()

const run = `${Date.now().toString(36)}`
let made = 0
const parent = (who = 'parent') => {
  const pre = `e2e-${who}-l${run}-${++made}`
  execFileSync('psql', [DB, '-qAt', '-v', `pw=${PW}`, '-v', `pre=${pre}`, '-v', 'n=1', '-f', 'scripts/local-stack/fresh-parents.sql'])
  return `${pre}-1@example.com`
}
const owner = () => {
  const e = `e2e-owner-l${run}-${++made}@example.com`
  execFileSync('psql', [DB, '-qAt', '-v', `pw=${PW}`, '-v', `email=${e}`, '-f', 'scripts/local-stack/fresh-owner.sql'])
  return e
}
const code = (expired) => {
  const c = sql('select private.new_signup_code()')
  sql(`insert into public.signup_codes (code_hash, hint, max_uses, expires_at) values (private.signup_code_hash('${c}'), right('${c}', 2), 1, now() + interval '${expired ? '-1' : '30'} days')`)
  return c
}

const VISIT = ['stage11-perf', 'stage10-demo', 'stage13-screens', 'stage12-help', 'stage12b', 'stage11-home', 'stage13-garden', 'stage13-order', 'stage13-three-ways', 'stage12-buy-wait', 'stage12-live-gap', 'stage12-tours', 'calls-per-session', 'fix-month-statement', 'fix-milestone-waiting', 'fix-milestone-date', 'fix-statement-total', 'fix-unit-price', 'demo-ui', 'stage11-taps']
const needs = {
  'stage1-ui': () => ({ E2E_PARENT_C: parent() }), 'stage10-ui': () => ({ E2E_PARENT_C: parent() }), 'stage12-tour-late': () => ({ E2E_PARENT_C: parent() }),
  'stage13-api': () => ({ E2E_PARENT_A: parent(), E2E_PARENT_B: parent() }), 'stage13-ui': () => ({ E2E_PARENT_A: parent() }),
  'stage14-api': () => ({ E2E_PARENT_A: parent(), S14_CODE: code(), S14_CODE_EXPIRED: code(true) }), 'stage14-ui': () => ({ E2E_PARENT_A: parent(), S14_CODE_UI: code() }),
  'stage15a-api': () => ({ E2E_PARENT_A: parent() }),
  'owner-ui': () => ({ E2E_OWNER: owner() }), 'stage15d-learn': () => ({ E2E_OWNER: owner() }), 'stage15e-public': () => ({ E2E_OWNER: owner() }), 'stage15c-accounts': () => ({ E2E_OWNER: owner() }),
  'stage1-api': () => ({ E2E_PARENT_A: parent(), E2E_PARENT_B: parent() }),
}
// One at a time, after everything else: they show a message to everyone, use up this machine's
// sign-ins, measure speed, or block joining from here.
const ALONE = ['stage15c-accounts', 'stage11-perf', 'stage15a-api', 'stage1-api']
const skip = new Set(['make-splash'])
const want = process.argv.slice(2)
const all = fs.readdirSync('tests/e2e').filter((f) => f.endsWith('.mjs')).map((f) => f.slice(0, -4)).filter((n) => !skip.has(n) && (!want.length || want.some((w) => n.includes(w))))

const base = { ...process.env, APP: `http://localhost:${PORT}`, APP_URL: `http://localhost:${PORT}` }
for (const k of ['HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy']) delete base[k]
Object.assign(base, Object.fromEntries(fs.readFileSync('.env', 'utf8').split('\n').filter((l) => /^\w+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])))
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', detached: true })
process.on('exit', () => { try { process.kill(-server.pid) } catch { /* already gone */ } })
for (let i = 0; i < 100 && !(await fetch(base.APP).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 200))

const results = []
async function one(name) {
  const env = { ...base, ...(needs[name]?.() ?? {}) }
  if (VISIT.includes(name)) {
    sql('update private.demo_visits set ip_key = null') // the daily limit per network isn't what these test
    env.VISIT = (await demoCopy('parent', { visit: undefined })).visit
  }
  const log = `${OUT}/${name}.log`, t0 = Date.now()
  const fd = fs.openSync(log, 'w')
  const exit = await new Promise((done) => {
    const p = spawn('node', [`tests/e2e/${name}.mjs`], { env, stdio: ['ignore', fd, fd] })
    const timer = setTimeout(() => p.kill('SIGKILL'), 900_000)
    p.on('exit', (c) => { clearTimeout(timer); done(c ?? 'killed') })
  })
  fs.closeSync(fd)
  let text = fs.readFileSync(log, 'utf8')
  for (const s of [PW, env.DEMO_CODE, env.VISIT, env.S14_CODE, env.S14_CODE_UI, env.S14_CODE_EXPIRED].filter(Boolean)) text = text.replaceAll(s, '***')
  fs.writeFileSync(log, text)
  const n = (re) => (text.match(re) ?? []).length
  const r = { name, exit, pass: n(/^\s*(PASS|✓|ok\b)/gm), fail: n(/^\s*(FAIL|✗|not ok)/gm), secs: Math.round((Date.now() - t0) / 1000) }
  results.push(r)
  console.log(`${r.name.padEnd(24)} exit ${r.exit}  pass ${String(r.pass).padStart(3)}  fail ${String(r.fail).padStart(2)}  ${r.secs}s`)
}
const queue = all.filter((n) => !ALONE.includes(n))
await Promise.all(Array.from({ length: JOBS }, async () => { while (queue.length) await one(queue.shift()) }))
for (const n of ALONE) if (all.includes(n)) await one(n)
sql('select private.clear_join_blocks()')
const bad = results.filter((r) => r.exit !== 0 || r.fail)
fs.writeFileSync(`${OUT}/summary.json`, JSON.stringify(results.sort((a, b) => a.name.localeCompare(b.name)), null, 1))
console.log(`${results.length} suites, ${results.reduce((a, r) => a + r.pass, 0)} checks passed, ${bad.length} suites with a problem${bad.length ? `: ${bad.map((r) => r.name).join(', ')}` : ''}`)
process.exit(bad.length ? 1 : 0)
