// Stage 12: the teen's Done list stays right when live updates arrive at awkward times.
//   DEMO_CODE=<the demo code> [APP=http://localhost:4173] node tests/e2e/stage12-live-gap.mjs
// A. A full family load that read the database before an approval answers after it (held back on
//    purpose): it must not take the approved task off the Done list again.
// B. The live update for an approval is dropped on purpose (only the credits arrive): the app must
//    notice and catch up, so the task still shows on the Done list.
// C. The app opens and its first load has answered, but the live connection is still joining (held
//    back on purpose) when the parent approves: once it has joined, the app must catch up.
// Private demo copy only (never the shared demo family or a real one).
import './lib/guard.mjs'
import { chromium } from 'playwright'
import { demoCopy, env, rpcAs, signedIn } from './lib/session.mjs'

const APP = process.env.APP ?? 'http://localhost:4173'
let fails = 0
const check = (ok, name, info = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${info && !ok ? `\n       ${info}` : ''}`) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const { url, key } = env()

/** Insert one row through the REST API as the signed-in user; returns the row. */
async function insertAs(session, table, row) {
  const r = await fetch(`${url}/rest/v1/${table}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${session.access_token}`, Prefer: 'return=representation' }, body: JSON.stringify(row) })
  const j = await r.json()
  if (!r.ok) throw new Error(`${table} ${r.status}: ${JSON.stringify(j)}`)
  return j[0]
}

const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined
const b = await chromium.launch({ proxy, executablePath: process.env.PW_CHROMIUM || undefined })
try {
  const parent = await demoCopy('parent')
  const teen = await demoCopy('teen', { visit: parent.visit })
  const teenId = (await rpcAs(teen.session, 'family_snapshot')).teens[0].id
  const stamp = Date.now().toString(36)
  /** A new task for the teen, marked done by the teen: returns the submission id. */
  async function sentTask(title) {
    const task = await insertAs(parent.session, 'tasks', { teen_id: teenId, title, category: 'Home', credits: 5, repeats: 'none', proof_type: 'none' })
    const sub = await insertAs(teen.session, 'task_submissions', { task_id: task.id, note: null })
    return sub.id
  }

  const ctx = await signedIn(b, teen.session, { viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
  // Family loads can be held back: fetched straight away (so the answer is from before what
  // happens next), then handed to the app later.
  let hold = 0, fetched = false, answered = false, loads = 0
  await ctx.route('**/rest/v1/rpc/family_snapshot', async (route) => {
    loads++
    if (!hold) return route.continue()
    const ms = hold; hold = 0
    const res = await route.fetch()
    fetched = true
    await sleep(ms)
    await route.fulfill({ response: res })
    answered = true
  })
  // Live updates can be dropped: approvals of task submissions (credits still arrive).
  let drop = false, dropped = 0, ws = 0
  // Joining the family's live channel can be held back: the app's messages for it wait here.
  let holdJoin = false, joinsHeld = 0
  const waiting = []
  const topicOf = (m) => { try { const j = JSON.parse(typeof m === 'string' ? m : Buffer.from(m).toString('utf8')); return Array.isArray(j) ? j[2] : j?.topic } catch { return '' } }
  await ctx.routeWebSocket(/\/realtime\/v1\/websocket/, (page) => {
    ws++
    const server = page.connectToServer()
    page.onMessage((m) => {
      if (holdJoin && String(topicOf(m)).startsWith('realtime:family:')) { joinsHeld++; waiting.push(() => server.send(m)); return }
      server.send(m)
    })
    server.onMessage((m) => {
      if (drop) {
        try {
          const j = JSON.parse(typeof m === 'string' ? m : Buffer.from(m).toString('utf8'))
          const d = (Array.isArray(j) ? j[4] : j?.payload)?.data // [join_ref, ref, topic, event, payload] or {payload}
          if (d?.table === 'task_submissions' && d?.type === 'UPDATE') { dropped++; return }
        } catch { /* not JSON: pass it on */ }
      }
      page.send(m)
    })
  })

  const t = await ctx.newPage()
  const errors = []
  t.on('pageerror', (e) => errors.push(String(e)))
  const closeRewards = async () => {
    for (let i = 0; i < 6; i++) {
      if (!(await t.locator('.reward').isVisible().catch(() => false))) { await sleep(400); if (!(await t.locator('.reward').isVisible().catch(() => false))) return }
      await t.locator('.reward').getByRole('button').click().catch(() => {})
    }
  }
  const onDone = (title) => t.locator('#done-list', { hasText: title }).count().then((n) => n > 0)
  const doneWithin = async (title, ms) => {
    const t0 = Date.now()
    while (Date.now() - t0 < ms) { await closeRewards(); if (await onDone(title)) return true; await sleep(300) }
    return false
  }

  // A. A load from before the approval answers after it.
  const A = `E2E Slow load ${stamp}`
  const subA = await sentTask(A)
  await t.goto(`${APP}/teen/tasks?s=done`)
  await t.getByRole('tab', { name: 'Done' }).waitFor({ timeout: 20000 })
  await sleep(1500)
  check(ws > 0, 'the live connection is open', `websockets ${ws}`)
  check(!(await onDone(A)), 'A: the task is not on the Done list before it is approved')
  hold = 5000
  await t.evaluate(() => window.dispatchEvent(new Event('online'))) // the app catches up with a full load
  for (let i = 0; i < 40 && !fetched; i++) await sleep(100)
  check(fetched, 'A: a full family load has read the database and is held back')
  await rpcAs(parent.session, 'decide_submission', { p_id: subA, p_decision: 'approve' })
  check(await doneWithin(A, 4000), 'A: the approval arrives live while the old load is still held back')
  check(!answered, 'A: the old load had not answered yet')
  for (let i = 0; i < 80 && !answered; i++) await sleep(100)
  await sleep(1500)
  await closeRewards()
  check(answered && await onDone(A), 'A: after the old load answers, the approved task is still on the Done list')
  await sleep(2500)
  check(await onDone(A), 'A: …and it stays there')

  // B. The live approval is dropped; only the credits arrive.
  const B = `E2E Missed update ${stamp}`
  const subB = await sentTask(B)
  await sleep(1500)
  drop = true
  const before = loads
  const balance = async () => Number((await rpcAs(teen.session, 'family_snapshot'))?.balances?.[teenId] ?? 0)
  const credits0 = await balance()
  await rpcAs(parent.session, 'decide_submission', { p_id: subB, p_decision: 'approve' })
  check(await balance() === credits0 + 5, 'B: the approval paid 5 credits')
  const t0 = Date.now()
  const shown = await doneWithin(B, 12000)
  check(dropped >= 1, 'B: the live approval update was dropped on purpose', `dropped ${dropped}`)
  check(shown, `B: the task still shows on the Done list (caught up in ${((Date.now() - t0) / 1000).toFixed(1)} s)`)
  check(loads - before <= 2, 'B: it caught up with one family load, not a stream of them', `loads ${loads - before}`)
  drop = false

  // C. The first load answers before the live connection has joined; the approval lands in between.
  const C = `E2E Early approval ${stamp}`
  const subC = await sentTask(C)
  await t.close()
  holdJoin = true
  const loadsC = loads
  let snapC = 0
  const t2 = await ctx.newPage()
  t2.on('pageerror', (e) => errors.push(String(e)))
  t2.on('response', (r) => { if (r.url().includes('/rpc/family_snapshot')) snapC++ })
  await t2.goto(`${APP}/teen/tasks?s=done`)
  await t2.getByRole('tab', { name: 'Done' }).waitFor({ timeout: 20000 })
  for (let i = 0; i < 100 && !(snapC && joinsHeld); i++) await sleep(100)
  check(snapC >= 1 && joinsHeld >= 1, 'C: the first load has answered while joining the live channel is held back', `loads answered ${snapC}, join messages held ${joinsHeld}`)
  const onDone2 = () => t2.locator('#done-list', { hasText: C }).count().then((n) => n > 0)
  check(!(await onDone2()), 'C: the task is not on the Done list yet')
  await rpcAs(parent.session, 'decide_submission', { p_id: subC, p_decision: 'approve' })
  await sleep(1000)
  const loadsBefore = loads
  holdJoin = false
  waiting.splice(0).forEach((send) => send())
  const t1 = Date.now()
  let shownC = false
  while (Date.now() - t1 < 8000) {
    if (await t2.locator('.reward').isVisible().catch(() => false)) await t2.locator('.reward').getByRole('button').click().catch(() => {})
    if (await onDone2()) { shownC = true; break }
    await sleep(300)
  }
  check(shownC, `C: once the live channel joins, the approved task shows on the Done list${shownC ? ` (in ${((Date.now() - t1) / 1000).toFixed(1)} s)` : ''}`)
  check(loads - loadsBefore <= 1, 'C: it caught up with one family load', `loads ${loads - loadsBefore} (from page open ${loads - loadsC})`)

  check(errors.length === 0, 'no page errors', errors.join(' | '))
} catch (e) {
  fails++
  console.log('FAIL | test crashed:', e.message)
} finally {
  await b.close()
}
console.log(fails ? `\n${fails} check(s) FAILED` : '\nAll checks passed')
process.exit(fails ? 1 : 0)
