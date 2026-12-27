// Stage 14 server test against the real Supabase project (no browser): invite-only sign-up
// (signup-code function: one message for every wrong code, the per-device limit, the code used up
// by the sign-up), account opening with the authenticator code, the identity stub, deposits by
// PayTo and bank transfer, a withdrawal, statements, and what a teen can't see.
//
// Needs one confirmed, never-used made-up parent (@example.com) and:
//   VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY (from .env), E2E_PASSWORD, E2E_PARENT_A,
//   S14_CODE (an open invite code for 1 family), S14_CODE_EXPIRED (an expired one)
// QUICK=1 skips waiting for the payments job (bank transfer and withdrawal reaching their end state).
// Never prints PINs, tokens, passwords or codes.
import './lib/guard.mjs'
import { createClient } from '@supabase/supabase-js'
import { createHmac, randomUUID } from 'node:crypto'
import { env } from './lib/session.mjs'

const { url: URL, key: KEY } = env()
const PW = process.env.E2E_PASSWORD
const A = process.env.E2E_PARENT_A
const CODE = process.env.S14_CODE
const CODE_EXPIRED = process.env.S14_CODE_EXPIRED
if (!URL || !KEY || !PW || !A || !CODE || !CODE_EXPIRED) throw new Error('Missing env vars, see the header of this file')
const QUICK = process.env.QUICK === '1'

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
async function rpc(token, name, args = {}) {
  const r = await fetch(`${URL}/rest/v1/rpc/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: `Bearer ${token}` }, body: JSON.stringify(args) })
  const t = await r.text()
  let body = null
  try { body = t ? JSON.parse(t) : null } catch { body = t }
  return { status: r.status, body }
}
async function rows(token, path) {
  const r = await fetch(`${URL}/rest/v1/${path}`, { headers: { apikey: KEY, Authorization: `Bearer ${token}` } })
  return { status: r.status, body: await r.json().catch(() => null) }
}
const key = () => `e2e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

// ------------------------------------------------------------------ 1. invite-only sign-up
{
  const dev = randomUUID()
  const SAME = "That invite code didn't work. Check it and try again."
  const wrong = await fn('signup-code', { code: 'ZZZZZZZZ' }, null, dev)
  const short = await fn('signup-code', { code: 'abc' }, null, dev)
  const expired = await fn('signup-code', { code: CODE_EXPIRED }, null, dev)
  check([wrong, short, expired].every((r) => r.status === 400 && r.body.error === 'bad_code' && r.body.message === SAME),
    'unknown, badly typed and expired codes all get the same answer', JSON.stringify([wrong.body, short.body, expired.body]))
  await fn('signup-code', { code: 'YYYYYYYY' }, null, dev)
  await fn('signup-code', { code: 'XXXXXXXX' }, null, dev)
  const sixth = await fn('signup-code', { code: CODE }, null, dev)
  check(sixth.status === 429 && sixth.body.error === 'signup_blocked', 'after 5 wrong codes the device is blocked for 15 minutes, even for a good code', JSON.stringify(sixth.body))
  const ok = await fn('signup-code', { code: CODE.toLowerCase() }, null, randomUUID())
  check(ok.status === 200 && /^[0-9a-f]{64}$/.test(ok.body.ticket ?? ''), 'a good code (typed in lower case) on another device gives a sign-up ticket', String(ok.body.error ?? ok.status))
  // The sign-up itself (the database using up the code with the ticket) is checked in
  // supabase/tests/rls_stage14.sql: the login service refuses made-up @example.com addresses.
}

// ------------------------------------------------------------------ 2. account opening
const c = client()
{
  const { error } = await c.auth.signInWithPassword({ email: A, password: PW })
  if (error) throw new Error(`sign in: ${error.message}`)
}
const { data: en } = await c.auth.mfa.enroll({ factorType: 'totp', friendlyName: `e2e-${Date.now()}` })
await c.auth.mfa.challengeAndVerify({ factorId: en.id, code: totp(en.totp.secret) })
const pa = (await c.auth.getSession()).data.session.access_token
check(!!pa, 'made-up parent logs in with two-step verification')
const ct = await fn('create-teen', { nickname: 'Jamie', age_band: 14, avatar: 'owl', consent: true }, pa)
const teenId = ct.body.teen?.id
const jn = await fn('teen-join', { code: ct.body.invite?.code, username: `e2e_s14_${Date.now().toString(36).slice(-6)}`, pin: '480916' }, null, randomUUID())
const tTok = jn.body.session?.access_token
check(!!teenId && !!tTok, 'a teen is added and joins', JSON.stringify(jn.body.error ?? ct.body.error ?? ''))

let st = await rpc(pa, 'account_state')
check(st.status === 200 && st.body.complete === false && st.body.missing.includes('you'), 'account state: not complete, your details missing', JSON.stringify(st.body))
const p1 = await rpc(pa, 'save_parent_legal', { p: { legal_first_name: 'Alex', legal_last_name: 'Smith', date_of_birth: '1984-02-03', address_line1: '1 Test Street', suburb: 'Sydney', state: 'NSW', postcode: '2000', mobile: '0412 345 678', tax_resident_au: true } })
check(p1.status === 200 && p1.body.parent?.legal_last_name === 'Smith', 'parent details saved straight after logging in with the authenticator', JSON.stringify(p1.body))
const tdob = new Date(Date.now() - 14.5 * 365.25 * 864e5).toISOString().slice(0, 10)
const t1 = await rpc(pa, 'save_teen_legal', { p_teen: teenId, p: { legal_first_name: 'Jamie', legal_last_name: 'Smith', date_of_birth: tdob, relationship: 'parent' } })
check(t1.body?.teens?.[0]?.account_name === 'Alex Smith ATF Jamie Smith', 'teen details saved: "Alex Smith ATF Jamie Smith"', JSON.stringify(t1.body))
await rpc(pa, 'save_tfn_choice', { p_teen: teenId, p_choice: 'not_provided' })
const docs = await rows(pa, 'legal_documents?select=id,kind,version&needs_acceptance=eq.true&kind=neq.fsg&order=version.desc')
const latest = Object.values(Object.fromEntries((docs.body ?? []).reverse().map((d) => [d.kind, d.id])))
const acc = await rpc(pa, 'accept_documents', { p_ids: latest })
check(acc.status === 200 && JSON.stringify(acc.body.missing) === '["submit"]', 'three documents accepted; only Submit left', JSON.stringify(acc.body?.missing ?? acc.body))
const sub = await rpc(pa, 'submit_account_opening')
check(sub.status === 200 && sub.body.identity === 'verified' && sub.body.complete === true, 'submitted: the made-up family is verified by the stub and complete', JSON.stringify(sub.body))

// ------------------------------------------------------------------ 3. teen sees none of it
{
  const as = await rpc(tTok, 'account_state')
  check(as.status >= 400, 'a teen can\'t open the account details', String(as.status))
  const tables = ['parent_legal', 'teen_legal', 'identity_checks', 'nominated_accounts', 'deposits', 'withdrawals', 'document_acceptances']
  const seen = await Promise.all(tables.map((t) => rows(tTok, `${t}?select=*`)))
  check(seen.every((r) => r.status >= 400 || (Array.isArray(r.body) && r.body.length === 0)), 'a teen reads no legal, tax, bank or payment rows', seen.map((r, i) => `${tables[i]}:${r.status}:${Array.isArray(r.body) ? r.body.length : '-'}`).join(' '))
  const ms = await rpc(tTok, 'monthly_statement', { p_teen: teenId, p_month: new Date().toISOString().slice(0, 10) })
  check(ms.status >= 400, 'a teen can\'t open statements', String(ms.status))
  const signedOut = await rows(KEY, 'parent_legal?select=*')
  check(signedOut.status >= 400 || signedOut.body?.length === 0, 'signed out: no legal details')
  const legalOut = await rows(KEY, 'legal_documents?select=kind')
  check(legalOut.status === 200 && legalOut.body.length >= 5, 'signed out: the legal documents can be read')
}

// ------------------------------------------------------------------ 4. money in and out
const nb = await rpc(pa, 'request_deposit', { p_teen: teenId, p_amount: 100, p_method: 'payto', p_idempotency_key: key() })
check(nb.status === 400 && nb.body?.hint === 'need_bank', 'PayTo before a bank account: asks for the bank account', JSON.stringify(nb.body))
const bank = await rpc(pa, 'save_nominated_account', { p_name: 'Alex Smith', p_bsb: '062-000', p_last3: '678' })
check(bank.status === 200 && bank.body.bank?.account_last3 === '678', 'bank account saved (name, BSB, last 3 digits)')
const pt = await rpc(pa, 'request_deposit', { p_teen: teenId, p_amount: 300, p_method: 'payto', p_idempotency_key: key() })
check(pt.status === 200 && pt.body.status === 'cleared' && Number(pt.body.free_cash) === 300, 'PayTo $300: cleared, cash account $300', JSON.stringify(pt.body))
const fail = await rpc(pa, 'request_deposit', { p_teen: teenId, p_amount: 20.13, p_method: 'payto', p_idempotency_key: key() })
check(fail.body?.status === 'failed' && Number(fail.body.free_cash) === 300, 'a declined PayTo (test amount ending .13) adds nothing')
const bt = await rpc(pa, 'request_deposit', { p_teen: teenId, p_amount: 75, p_method: 'bank_transfer', p_idempotency_key: key() })
check(bt.body?.status === 'requested' && /^TI/.test(bt.body.reference ?? ''), 'bank transfer $75: requested, with a reference')
const wd = await rpc(pa, 'request_withdrawal', { p_teen: teenId, p_amount: 40, p_idempotency_key: key(), p_purpose: 'school' })
check(wd.status === 200 && wd.body.status === 'requested' && wd.body.account_last3 === '678', 'withdraw $40: requested to the account ending 678', JSON.stringify(wd.body))
const over = await rpc(pa, 'request_withdrawal', { p_teen: teenId, p_amount: 1e6, p_idempotency_key: key(), p_purpose: 'school' })
check(over.status === 400 && /cash account has/i.test(over.body?.message ?? ''), 'withdrawing more than the free cash is refused')
if (!QUICK) {
  let dep, w
  for (let i = 0; i < 24; i++) {
    await sleep(10_000)
    dep = (await rows(pa, `deposits?select=status&id=eq.${bt.body.id}`)).body?.[0]?.status
    w = (await rows(pa, `withdrawals?select=status&id=eq.${wd.body.id}`)).body?.[0]?.status
    if (dep === 'cleared' && w === 'paid') break
  }
  check(dep === 'cleared', `bank transfer moves requested → pending → cleared on the payments job (${dep})`)
  check(w === 'paid', `withdrawal moves requested → pending → paid on the payments job (${w})`)
  const wal = (await rows(pa, `wallets?select=free_cash&teen_id=eq.${teenId}`)).body?.[0]
  check(Number(wal?.free_cash) === 335, `cash account: 300 + 75 − 40 = ${wal?.free_cash}`)
} else console.log('  note: QUICK=1, payments-job checks skipped')

// ------------------------------------------------------------------ 5. statements
{
  const now = new Date()
  const m = await rpc(pa, 'monthly_statement', { p_teen: teenId, p_month: now.toISOString().slice(0, 10) })
  check(m.status === 200 && m.body.account_name === 'Alex Smith ATF Jamie Smith' && m.body.deposits.length >= 3, 'monthly statement: account name and this month\'s payments', JSON.stringify(m.body).slice(0, 200))
  const fy = now.getMonth() >= 6 ? now.getFullYear() + 1 : now.getFullYear()
  const t = await rpc(pa, 'tax_summary', { p_teen: teenId, p_fy: fy })
  check(t.status === 200 && t.body.fy === fy && Array.isArray(t.body.distributions), 'tax summary for this financial year')
  const fee = await rows(pa, 'fee_settings?select=flat,percent&key=eq.order')
  check(fee.status === 200 && Number(fee.body?.[0]?.flat) === 0 && Number(fee.body?.[0]?.percent) === 0, 'fee settings: $0 per order')
}

const failed = results.filter((x) => !x).length
console.log(`\n${results.length - failed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
