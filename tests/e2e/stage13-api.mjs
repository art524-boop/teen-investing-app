// Stage 13 server test against the real Supabase project (no browser): approve all, trusted tasks,
// push subscriptions and settings, push-dispatch, weekly summary, slow-open log, and the parent PIN
// (Edge Function + the database refusing money and approval calls without a recent unlock).
//
// Needs two confirmed, never-used made-up parents (@example.com) and:
//   VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY (from .env), E2E_PASSWORD, E2E_PARENT_A, E2E_PARENT_B
// QUICK=1 skips the 5-minute wait (the "PIN needed after 5 minutes" checks).
// Never prints PINs, tokens or secrets.
import './lib/guard.mjs'
import { createClient } from '@supabase/supabase-js'
import { createHmac, randomUUID, randomBytes } from 'node:crypto'
import { env } from './lib/session.mjs'

const { url: URL, key: KEY } = env()
const PW = process.env.E2E_PASSWORD
const A = process.env.E2E_PARENT_A
const B = process.env.E2E_PARENT_B
if (!URL || !KEY || !PW || !A || !B) throw new Error('Missing env vars, see the header of this file')

const results = []
const check = (ok, name, info = '') => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${!ok && info ? `  -> ${String(info).slice(0, 300)}` : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function base32(s) {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = ''
  for (const c of s.replace(/=+$/, '').toUpperCase()) bits += abc.indexOf(c).toString(2).padStart(5, '0')
  const out = []
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2))
  return Buffer.from(out)
}
function totp(secret, t = Date.now()) {
  const buf = Buffer.alloc(8)
  buf.writeBigUInt64BE(BigInt(Math.floor(t / 30000)))
  const h = createHmac('sha1', base32(secret)).update(buf).digest()
  const o = h[h.length - 1] & 15
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, '0')
}
const client = () => createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } })

async function fn(name, body, token, device) {
  const headers = { 'Content-Type': 'application/json', apikey: KEY, Authorization: `Bearer ${token ?? KEY}` }
  if (device) headers['x-device-id'] = device
  const r = await fetch(`${URL}/functions/v1/${name}`, { method: 'POST', headers, body: JSON.stringify(body) })
  return { status: r.status, body: await r.json().catch(() => ({})) }
}
/** PostgREST call; returns { status, body } (never throws). */
async function rpc(token, name, args = {}) {
  const r = await fetch(`${URL}/rest/v1/rpc/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: `Bearer ${token}` }, body: JSON.stringify(args) })
  const t = await r.text()
  let body = null
  try { body = t ? JSON.parse(t) : null } catch { body = t }
  return { status: r.status, body }
}
const pinRefused = (r) => r.status === 403 && r.body?.hint === 'pin_required'

async function parentWithTwoStep(email) {
  const c = client()
  const { error } = await c.auth.signInWithPassword({ email, password: PW })
  if (error) throw new Error(`sign in: ${error.message}`)
  const { data: en, error: enErr } = await c.auth.mfa.enroll({ factorType: 'totp', friendlyName: `e2e-${Date.now()}` })
  if (enErr) throw new Error(`enroll: ${enErr.message}`)
  const { error: vErr } = await c.auth.mfa.challengeAndVerify({ factorId: en.id, code: totp(en.totp.secret) })
  if (vErr) throw new Error(`verify: ${vErr.message}`)
  const s = (await c.auth.getSession()).data.session
  return { c, token: s.access_token, secret: en.totp.secret, factorId: en.id, id: s.user.id, loginAt: Date.now() }
}
/** A full log-in again (password + authenticator code) — a new sign-in session. */
async function fullLogin(p, email) {
  const c = client()
  const { error } = await c.auth.signInWithPassword({ email, password: PW })
  if (error) throw new Error(`sign in: ${error.message}`)
  for (let i = 0; i < 3; i++) {
    const { error: vErr } = await c.auth.mfa.challengeAndVerify({ factorId: p.factorId, code: totp(p.secret) })
    if (!vErr) break
    if (i === 2) throw new Error(`verify: ${vErr.message}`)
    await sleep(31_000) // the same code can't be used twice: wait for the next one
  }
  const s = (await c.auth.getSession()).data.session
  return { ...p, c, token: s.access_token, loginAt: Date.now() }
}
const key = () => `e2e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

const pa = await parentWithTwoStep(A)
const pb = await parentWithTwoStep(B)
check(true, 'two made-up parents log in with two-step verification')

// ---- a teen for parent A
const ct = await fn('create-teen', { nickname: 'Robin', age_band: 14, avatar: 'owl', consent: true }, pa.token)
check(ct.status === 200, 'parent A adds a teen', JSON.stringify(ct.body))
const teenId = ct.body.teen.id
const j = await fn('teen-join', { code: ct.body.invite.code, username: `e2e_r13_${Date.now().toString(36).slice(-6)}`, pin: '480916' }, null, randomUUID())
check(j.status === 200 && j.body.session?.access_token, 'teen joins', JSON.stringify(j.body.error ?? ''))
const teen = client()
await teen.auth.setSession(j.body.session)
const tTok = j.body.session.access_token

async function newTask(title, credits) {
  const { data, error } = await pa.c.from('tasks').insert({ teen_id: teenId, title, category: 'home', credits, repeats: 'none', proof_type: 'none' }).select('id').single()
  if (error) throw new Error(`task: ${error.message}`)
  return data.id
}
async function submit(taskId) {
  const { data, error } = await teen.from('task_submissions').insert({ task_id: taskId, note: null }).select('id').single()
  if (error) throw new Error(`submit: ${error.message}`)
  return data.id
}

// ---- approve all
{
  const t1 = await newTask('E2E dishes', 3), t2 = await newTask('E2E bins', 2)
  const s1 = await submit(t1), s2 = await submit(t2)
  const rb = await rpc(pb.token, 'approve_all', { p_ids: [s1, s2] })
  const { data: still } = await pa.c.from('task_submissions').select('decision').in('id', [s1, s2])
  check(rb.status >= 400 || rb.body?.approved === 0, 'a parent from another family cannot approve family A\'s tasks', JSON.stringify(rb))
  check(still.every((x) => x.decision === 'pending'), 'family A\'s tasks are still waiting after family B tried')
  const rt = await rpc(tTok, 'approve_all', { p_ids: [s1, s2] })
  check(rt.status >= 400, 'a teen cannot call approve all', JSON.stringify(rt))
  const r = await rpc(pa.token, 'approve_all', { p_ids: [s1, s2] })
  check(r.status === 200 && r.body.approved === 2 && r.body.credits === 5, 'approve all approves both and reports 5 credits', JSON.stringify(r.body))
  const again = await rpc(pa.token, 'approve_all', { p_ids: [s1, s2] })
  check(again.status === 200 && again.body.approved === 0 && again.body.credits === 0, 'approve all again pays nothing twice', JSON.stringify(again.body))
  const { data: led } = await teen.from('credit_ledger').select('change').eq('teen_id', teenId)
  check(led.reduce((a, x) => a + x.change, 0) === 5, 'the teen has exactly 5 credits', JSON.stringify(led))
  const { data: aud } = await pa.c.from('audit_log').select('action, amount').eq('action', 'task_approved')
  check(aud.length === 2, 'each approval is in the audit log', JSON.stringify(aud))
  const none = await rpc(pa.token, 'approve_all', { p_ids: [] })
  check(none.status === 200 && none.body.approved === 0, 'approve all with nothing selected does nothing')
}

// ---- trusted tasks
{
  const t3 = await newTask('E2E feed the cat', 4)
  const { error: tErr } = await teen.from('tasks').update({ trusted: true }).eq('id', t3)
  const { data: t3row } = await pa.c.from('tasks').select('trusted').eq('id', t3).single()
  check(t3row.trusted === false, 'a teen cannot mark a task as trusted', tErr?.message)
  await pa.c.from('tasks').update({ trusted: true, trusted_by: pa.id }).eq('id', t3)
  const { data: t3b } = await pa.c.from('tasks').select('trusted').eq('id', t3).single()
  check(t3b.trusted === false, 'a direct table update cannot mark a task trusted (only the server function)')
  const rt = await rpc(tTok, 'set_task_trusted', { p_task: t3, p_trusted: true })
  check(rt.status >= 400, 'a teen cannot call set_task_trusted')
  const rb = await rpc(pb.token, 'set_task_trusted', { p_task: t3, p_trusted: true })
  check(rb.status >= 400, 'family B cannot trust family A\'s task')
  const r = await rpc(pa.token, 'set_task_trusted', { p_task: t3, p_trusted: true })
  check(r.status === 200 && r.body.trusted === true, 'parent marks the task as trusted', JSON.stringify(r.body))
  const s3 = await submit(t3)
  await sleep(500)
  const { data: sub } = await teen.from('task_submissions').select('decision, credits_given, decided_by').eq('id', s3).single()
  check(sub.decision === 'approved' && sub.credits_given === 4 && sub.decided_by === pa.id, 'a trusted task approves itself when the teen marks it done (approver = the parent who trusted it)', JSON.stringify(sub))
  const { data: t3c } = await pa.c.from('tasks').select('status').eq('id', t3).single()
  check(t3c.status === 'done', 'the trusted task shows as done', t3c.status)
  const { data: led } = await teen.from('credit_ledger').select('change').eq('teen_id', teenId)
  check(led.reduce((a, x) => a + x.change, 0) === 9, 'the teen now has 9 credits')
  const { data: aud } = await pa.c.from('audit_log').select('action, details').in('action', ['task_trusted', 'task_approved'])
  check(aud.some((x) => x.action === 'task_trusted') && aud.some((x) => x.action === 'task_approved' && x.details?.trusted === true), 'trusting and the automatic approval are both in the audit log')
  const off = await rpc(pa.token, 'set_task_trusted', { p_task: t3, p_trusted: false })
  check(off.status === 200 && off.body.trusted === false, 'parent can switch trusted off again')
}

// ---- push subscriptions and settings
{
  const fakeKey = randomBytes(65).toString('base64url'), fakeAuth = randomBytes(16).toString('base64url')
  const endpoint = `https://push.example.com/e2e/${key()}`
  const r = await rpc(tTok, 'save_push_subscription', { p_endpoint: endpoint, p_p256dh: fakeKey, p_auth: fakeAuth, p_platform: 'e2e' })
  check(r.status === 200 || r.status === 204, 'teen saves a push subscription for this phone', JSON.stringify(r.body))
  const bad = await rpc(tTok, 'save_push_subscription', { p_endpoint: 'http://not-https.example.com/x', p_p256dh: fakeKey, p_auth: fakeAuth })
  check(bad.status >= 400, 'a non-https push address is refused')
  const { data: mine } = await teen.from('push_subscriptions').select('endpoint')
  check(mine.length === 1, 'teen sees only their own subscription')
  const { data: theirs } = await pb.c.from('push_subscriptions').select('id')
  check(theirs.length === 0, 'family B sees no subscriptions from family A')
  const { data: pa0 } = await pa.c.from('push_subscriptions').select('id')
  check(pa0.length === 0, 'parent A cannot read the teen\'s subscription either')
  const { error: insErr } = await teen.from('push_outbox').select('id')
  const { data: ob } = await teen.from('push_outbox').select('id')
  check(insErr || (ob ?? []).length === 0, 'nobody can read the push outbox from the app')

  const { error: pErr } = await teen.from('notification_prefs').upsert({ user_id: j.body.session.user?.id ?? undefined, family_id: '00000000-0000-0000-0000-000000000000', off: ['planted'], show_amounts: false })
  check(!pErr, 'teen saves notification settings (family filled in by the server)', pErr?.message)
  const { data: pr } = await teen.from('notification_prefs').select('off, family_id')
  check(pr?.[0]?.off?.includes('planted') && pr[0].family_id !== '00000000-0000-0000-0000-000000000000', 'settings saved with the real family', JSON.stringify(pr))
  const { data: prB } = await pb.c.from('notification_prefs').select('user_id')
  check(prB.length === 0, 'family B cannot read family A\'s notification settings')

  const pk1 = await fn('push-dispatch', { action: 'public_key' })
  const pk2 = await fn('push-dispatch', { action: 'public_key' })
  check(pk1.status === 200 && /^[A-Za-z0-9_-]{80,90}$/.test(pk1.body.publicKey ?? '') && pk1.body.publicKey === pk2.body.publicKey, 'push-dispatch hands out one stable public key (the private key stays in Vault)', pk1.status)
  check(!JSON.stringify(pk1.body).includes('privateKey'), 'push-dispatch never returns the private key')

  // A decision for the teen queues a push (sent to the made-up address, which fails harmlessly).
  const t4 = await newTask('E2E water plants', 1)
  const s4 = await submit(t4)
  const d = await rpc(pa.token, 'decide_submission', { p_id: s4, p_decision: 'approve', p_reason: null })
  check(d.status === 200, 'approving still works with a push subscription in place', JSON.stringify(d.body))
  const run = await fn('push-dispatch', {})
  check(run.status === 200 && run.body.ok === true, 'push-dispatch sends what is waiting', JSON.stringify(run.body))
  const rm = await rpc(tTok, 'remove_push_subscription', { p_endpoint: endpoint })
  check(rm.status < 300, 'teen turns notifications off on this phone')
}

// ---- weekly summary and slow-open log
{
  const w = await rpc(pa.token, 'weekly_summary')
  check(w.status === 200, 'parent reads the weekly summary', JSON.stringify(w.body))
  const wt = await rpc(tTok, 'weekly_summary')
  check(wt.status >= 400, 'a teen cannot read the parent weekly summary')
  const { data: ws } = await pb.c.from('weekly_summaries').select('family_id')
  check(ws.every((x) => x.family_id !== ct.body.teen.family_id), 'family B reads no weekly summaries of family A')
  const l = await rpc(tTok, 'log_slow_open', { p_ms: 12000, p_screen: 'garden', p_version: '0.9.0', p_timeline: [{ t: 0, e: 'garden loading' }, { t: 120, e: 'POST rpc/family_snapshot start' }, { t: 11000, e: 'POST rpc/family_snapshot 200' }] })
  check(l.status < 300, 'a slow garden start is logged with its timeline', JSON.stringify(l.body))
  const { data: errs } = await teen.from('app_errors').select('id')
  check((errs ?? []).length === 0, 'teens cannot read the error log')
}

// ---- parent PIN
const device = randomBytes(16).toString('hex')
const st = await fn('parent-pin', { action: 'status', device_id: device }, pa.token)
check(st.status === 200, 'parent-pin status answers', JSON.stringify(st.body))
const PIN = '730946', PIN2 = '582047'
if (!st.body.enabled) {
  console.log('NOTE | PARENT_PIN_SECRET is not set: the PIN feature is switched off')
  const s = await fn('parent-pin', { action: 'set', device_id: device, pin: PIN }, pa.token)
  check(s.status === 503 && s.body.error === 'pin_off', 'without the secret, setting a PIN is refused (feature off)')
} else {
  check(st.body.has_pin === false, 'no PIN on this phone yet')
  const tt = await fn('parent-pin', { action: 'status', device_id: device }, tTok)
  check(tt.status === 403, 'a teen cannot use the parent PIN function')
  const bd = await fn('parent-pin', { action: 'set', device_id: 'short', pin: PIN }, pa.token)
  check(bd.status === 400 && bd.body.error === 'bad_device', 'a bad device id is refused')
  for (const [weak, kind] of [['123456', 'run up'], ['987654', 'run down'], ['111111', 'same digit'], ['121212', 'pairs'], ['123123', 'triples'], ['150385', 'DDMMYY'], ['031585', 'MMDDYY'], ['850315', 'YYMMDD']]) {
    const r = await fn('parent-pin', { action: 'set', device_id: device, pin: weak }, pa.token)
    check(r.status === 400 && r.body.error === 'weak_pin', `easy PIN refused (${kind})`, JSON.stringify(r.body))
  }
  const short = await fn('parent-pin', { action: 'set', device_id: device, pin: '12345' }, pa.token)
  check(short.status === 400 && short.body.error === 'bad_pin', 'a 5-digit PIN is refused')
  const set = await fn('parent-pin', { action: 'set', device_id: device, pin: PIN }, pa.token)
  check(set.status === 200, 'parent sets a PIN on this phone (just logged in)', JSON.stringify(set.body))
  const st2 = await fn('parent-pin', { action: 'status', device_id: device }, pa.token)
  check(st2.body.has_pin === true, 'status shows a PIN on this phone')
  const other = await fn('parent-pin', { action: 'status', device_id: randomBytes(16).toString('hex') }, pa.token)
  check(other.body.has_pin === false, 'the PIN belongs to this phone only')
  const bTry = await fn('parent-pin', { action: 'unlock', device_id: device, pin: PIN }, pb.token)
  check(bTry.status === 404, 'family B cannot use family A\'s PIN', bTry.status)
  const wrong = await fn('parent-pin', { action: 'unlock', device_id: device, pin: '604913' }, pa.token)
  check(wrong.status === 401 && wrong.body.left === 4, 'a wrong PIN says 4 tries left', JSON.stringify(wrong.body))
  const right = await fn('parent-pin', { action: 'unlock', device_id: device, pin: PIN }, pa.token)
  const unlockAt = Date.now()
  check(right.status === 200, 'the right PIN unlocks', JSON.stringify(right.body))
  const { data: hashes, error: hErr } = await pa.c.from('parent_pins').select('pin_hash')
  check(hErr || (hashes ?? []).length === 0, 'the app cannot read stored PIN hashes')
  const ps = await rpc(pa.token, 'parent_pin_state')
  check(ps.status === 200 && ps.body.any_pin === true && ps.body.unlocked === true, 'parent_pin_state: PIN set, unlocked', JSON.stringify(ps.body))

  if (process.env.QUICK) {
    console.log('NOTE | QUICK=1: skipped the 5-minute wait')
  } else {
    const waitMs = Math.max(0, Math.max(pa.loginAt, unlockAt) + 312_000 - Date.now())
    console.log(`.... waiting ${Math.round(waitMs / 1000)} s so the log-in and the unlock are both more than 5 minutes old`)
    await sleep(waitMs)
    // refresh the token (same sign-in session, same log-in time)
    const { data: ref } = await pa.c.auth.refreshSession()
    pa.token = ref.session.access_token
    const { data: refB } = await pb.c.auth.refreshSession()
    pb.token = refB.session.access_token
    const tid = teenId
    const m1 = await rpc(pa.token, 'request_deposit', { p_teen: tid, p_amount: 50, p_method: 'bank_transfer', p_idempotency_key: key() })
    check(pinRefused(m1), 'after 5 minutes, the database refuses Add money until the PIN is entered', JSON.stringify(m1))
    const t5 = await newTask('E2E tidy desk', 2)
    const s5 = await submit(t5)
    const d1 = await rpc(pa.token, 'decide_submission', { p_id: s5, p_decision: 'approve', p_reason: null })
    check(pinRefused(d1), 'approving is refused too', JSON.stringify(d1))
    const aa = await rpc(pa.token, 'approve_all', { p_ids: [s5] })
    check(pinRefused(aa), 'approve all is refused too')
    const snap = await rpc(pa.token, 'family_snapshot')
    check(snap.status === 200, 'looking around (family snapshot) still works without the PIN')
    // Parent B has no PIN. Renaming the family is PIN-guarded for a parent with a PIN, so it proves B is never asked.
    const famB = await fetch(`${URL}/rest/v1/families?id=not.is.null`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: `Bearer ${pb.token}`, Prefer: 'return=representation' }, body: JSON.stringify({ name: 'E2E Family B13' }) })
    const famBBody = await famB.json().catch(() => null)
    check(famB.status === 200 && Array.isArray(famBBody) && famBBody.length === 1, 'a parent without a PIN is never asked (same as the live app)', `${famB.status} ${JSON.stringify(famBBody)}`)
    const u = await fn('parent-pin', { action: 'unlock', device_id: device, pin: PIN }, pa.token)
    check(u.status === 200, 'parent enters the PIN')
    const m2 = await rpc(pa.token, 'request_deposit', { p_teen: tid, p_amount: 50, p_method: 'bank_transfer', p_idempotency_key: key() })
    check(m2.status === 200, 'Add money works right after the PIN', JSON.stringify(m2.body))
    const lk = await rpc(pa.token, 'lock_parent_side')
    check(lk.status < 300, '"Lock parent side" works')
    const m3 = await rpc(pa.token, 'request_deposit', { p_teen: tid, p_amount: 50, p_method: 'bank_transfer', p_idempotency_key: key() })
    check(pinRefused(m3), 'after locking, Add money needs the PIN again')
    // Stage 13b item 2: a trusted task approves itself, so trusting a task and changing its credits need the PIN.
    const t6 = await newTask('E2E water plants', 3)
    const tr = await rpc(pa.token, 'set_task_trusted', { p_task: t6, p_trusted: true })
    check(pinRefused(tr), '13b: "Trust this task" needs the PIN (server)', JSON.stringify(tr))
    const patchTask = (body) => fetch(`${URL}/rest/v1/tasks?id=eq.${t6}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: `Bearer ${pa.token}`, Prefer: 'return=representation' }, body: JSON.stringify(body) })
    const cr = await patchTask({ credits: 40 })
    const crBody = await cr.json().catch(() => ({}))
    check(cr.status === 403 && crBody.hint === 'pin_required', "13b: changing a task's credits needs the PIN (server)", JSON.stringify(crBody))
    const nm = await patchTask({ title: 'E2E water plants (renamed)' })
    check(nm.status === 200, '13b: renaming a task still works without the PIN', String(nm.status))
    const ps1 = await rpc(pa.token, 'parent_pin_state')
    check(ps1.body.any_pin === true && ps1.body.unlocked === false && ps1.body.check_failed === false, '13b: parent_pin_state says locked, check working', JSON.stringify(ps1.body))
    // Settings ask for the PIN too (brief F3): family/parent/teen changes and the teen-login Edge Functions.
    const inv = await fn('new-invite', { teen_id: tid }, pa.token)
    check(inv.status === 403 && inv.body.error === 'pin_required', 'a new invite code (settings) needs the PIN', JSON.stringify(inv.body))
    const rp = await fn('reset-teen-pin', { teen_id: tid, pin: '604917' }, pa.token)
    check(rp.status === 403 && rp.body.error === 'pin_required', "resetting the teen's PIN needs the parent PIN", JSON.stringify(rp.body))
    const fam = await fetch(`${URL}/rest/v1/families?id=not.is.null`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: `Bearer ${pa.token}`, Prefer: 'return=minimal' }, body: JSON.stringify({ name: 'E2E Family N13' }) })
    const famBody = await fam.json().catch(() => ({}))
    check(fam.status === 403 && famBody.hint === 'pin_required', 'renaming the family needs the PIN', JSON.stringify(famBody))
    const famRead = await fetch(`${URL}/rest/v1/families?select=id`, { headers: { apikey: KEY, Authorization: `Bearer ${pa.token}` } })
    check(famRead.status === 200, 'reading family settings still works without the PIN')
    const bTeen = (await rpc(pb.token, 'family_snapshot')).body?.teens?.[0]?.id
    if (bTeen) {
      const invB = await fn('new-invite', { teen_id: bTeen }, pb.token)
      check(invB.status === 200, 'a parent without a PIN makes a new invite code as before', JSON.stringify(invB.body))
    } else console.log('  note: parent B has no teen, so the invite-code check for a parent without a PIN is not run here')
    // The server lets a parent change the PIN within 10 minutes of a full log-in, or 5 minutes after an unlock.
    const loginFresh = Date.now() - pa.loginAt < 590_000
    const setOld = await fn('parent-pin', { action: 'set', device_id: device, pin: PIN }, pa.token)
    check(loginFresh ? setOld.status === 200 : (setOld.status === 403 && setOld.body.error === 'needs_login'),
      loginFresh ? 'changing the PIN is allowed within 10 minutes of the log-in' : 'changing the PIN needs a recent log-in or unlock', JSON.stringify(setOld.body))
    await rpc(pa.token, 'lock_parent_side')
    let last
    for (let i = 0; i < 5; i++) last = await fn('parent-pin', { action: 'unlock', device_id: device, pin: `60491${i}` }, pa.token)
    check(last.status === 423 && last.body.error === 'pin_disabled', 'after 5 wrong PINs the PIN switches off', JSON.stringify(last.body))
    const rightNow = await fn('parent-pin', { action: 'unlock', device_id: device, pin: PIN }, pa.token)
    check(rightNow.status === 423, 'even the right PIN no longer unlocks')
    const m4 = await rpc(pa.token, 'request_deposit', { p_teen: tid, p_amount: 50, p_method: 'bank_transfer', p_idempotency_key: key() })
    check(pinRefused(m4), 'a switched-off PIN does not open the parent side (full log-in needed)', JSON.stringify(m4))
    const st3 = await fn('parent-pin', { action: 'status', device_id: device }, pa.token)
    check(st3.body.disabled === true && st3.body.has_pin === false, 'status says the PIN is switched off')

    const fresh = await fullLogin(pa, A)
    const m5 = await rpc(fresh.token, 'request_deposit', { p_teen: tid, p_amount: 50, p_method: 'bank_transfer', p_idempotency_key: key() })
    check(m5.status === 200, 'after a full log-in (password + authenticator), Add money works', JSON.stringify(m5.body))
    const reset = await fn('parent-pin', { action: 'set', device_id: device, pin: PIN2 }, fresh.token)
    check(reset.status === 200, 'after a full log-in, the parent sets a new PIN')
    const st4 = await fn('parent-pin', { action: 'status', device_id: device }, fresh.token)
    check(st4.body.has_pin === true && st4.body.disabled === false, 'the new PIN is on')
    const rmv = await fn('parent-pin', { action: 'remove', device_id: device }, fresh.token)
    check(rmv.status === 200, 'parent turns the PIN off')
    const ps2 = await rpc(fresh.token, 'parent_pin_state')
    check(ps2.body.any_pin === false, 'no PIN left: nothing extra is asked')
    const { data: aud } = await fresh.c.from('audit_log').select('action').like('action', 'parent_pin_%')
    const acts = aud.map((x) => x.action)
    check(acts.includes('parent_pin_set') && acts.includes('parent_pin_disabled') && acts.includes('parent_pin_removed'), 'PIN set, switched off and removed are all in the audit log', JSON.stringify(acts))
  }
  const tm = await rpc(tTok, 'family_snapshot')
  check(tm.status === 200, 'teens are never asked for the parent PIN')
}

const failed = results.filter((x) => !x).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
