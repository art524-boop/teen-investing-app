// Stage 15a: the server functions' answers. Same words and same time whether an account exists or
// not; only known websites may call; an invented network address doesn't get around a limit.
// Needs E2E_PARENT_A (a made-up parent). Local copy only: it reads the local mail catcher.
import './lib/guard.mjs'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'

const URL_ = process.env.VITE_SUPABASE_URL, KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY, DB = process.env.DB
const MAIL = process.env.MAIL_URL ?? 'http://127.0.0.1:54324'
const ORIGIN = 'http://localhost:4190'
let bad = 0
const check = (ok, what, more = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} | ${what}${ok || !more ? '' : `  -> ${more}`}`) }
const sql = (q) => execFileSync('psql', [DB, '-qAt', '-v', 'ON_ERROR_STOP=1', '-c', q], { encoding: 'utf8' }).trim()
const call = async (fn, body, headers = {}, method = 'POST') => {
  const t0 = performance.now()
  const r = await fetch(`${URL_}/functions/v1/${fn}`, { method, headers: { apikey: KEY, 'content-type': 'application/json', origin: ORIGIN, ...headers }, body: method === 'POST' ? JSON.stringify(body) : undefined })
  const text = await r.text()
  return { status: r.status, body: (() => { try { return JSON.parse(text) } catch { return text } })(), ms: performance.now() - t0, h: r.headers }
}
// The local gateway puts its own "*" on every answer, so the origin headers are read from the functions
// themselves, past the gateway.
const FN = `http://${execFileSync('docker', ['inspect', process.env.FN_CONTAINER ?? 'supabase_edge_runtime_teen-investing-app', '--format', '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}'], { encoding: 'utf8' }).trim()}:8081`
const allowed = async (origin, method = 'POST') => (await fetch(`${FN}/teen-login`, { method, headers: { origin, 'content-type': 'application/json', apikey: KEY }, body: method === 'POST' ? '{}' : undefined })).headers.get('access-control-allow-origin')
const mid = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]

// ---- who may call
{
  const evil = await call('teen-login', { username: 'nobody_here', pin: '580274' }, { origin: 'https://evil.example' })
  check(evil.status === 403, 'another website is refused', JSON.stringify(evil.body))
  const pre = await allowed('https://evil.example', 'OPTIONS')
  check(pre === 'https://teeninvest8.netlify.app', '…and its browser is told so before it asks', String(pre))
  const ours = await call('teen-login', { username: 'nobody_here', pin: '580274' })
  const mine = await allowed(ORIGIN)
  check(ours.status === 401 && mine === ORIGIN, 'the app itself is answered', `${ours.status} ${mine}`)
}

// ---- teen login: same words, same time
const teen = `t15a_${randomUUID().slice(0, 6)}`
sql(`do $$ declare t uuid := gen_random_uuid(); f uuid; begin
  select p.family_id into f from public.parents p join auth.users u on u.id = p.id where u.email = '${process.env.E2E_PARENT_A}';
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
  values (t, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', t || '@teens.invalid', extensions.crypt('x', extensions.gen_salt('bf', 10)), now(), jsonb_build_object('provider','email','role','teen','family_id',f), '{}', now(), now(), '', '', '', '');
  insert into public.teens (id, family_id, nickname, age_band, avatar, username, consent_at) values (t, f, 'Kim', 14, 'fox', '${teen}', now()); end $$`)
{
  const one = async (username) => { sql('delete from private.login_tries'); return call('teen-login', { username, pin: '580274' }, { 'x-device-id': randomUUID() }) }
  const real = [], none = [], lock = []
  let r, u
  for (let i = 0; i < 12; i++) {
    sql(`update public.teens set failed_pin_count = 0, locked_until = null where username = '${teen}'`)
    r = await one(teen); real.push(r.ms)
    u = await one(`no_${randomUUID().slice(0, 8)}`); none.push(u.ms)
  }
  sql(`update public.teens set failed_pin_count = 5, locked_until = now() + interval '10 minutes' where username = '${teen}'`)
  let l
  for (let i = 0; i < 6; i++) { l = await one(teen); lock.push(l.ms) }
  check(r.status === 401 && JSON.stringify(r.body) === JSON.stringify(u.body) && JSON.stringify(l.body) === JSON.stringify(u.body), 'wrong PIN, unknown username and resting login: the same answer', JSON.stringify([r, u, l]))
  const [a, b, c] = [mid(real), mid(none), mid(lock)]
  check(Math.max(a, b, c) - Math.min(a, b, c) < 100, `…after the same time (middle values ${a.toFixed(0)}, ${b.toFixed(0)}, ${c.toFixed(0)} ms)`)
}

// ---- an invented address doesn't get around the network limit
{
  sql('delete from private.login_tries')
  sql(`insert into public.app_settings (key, value, note) values ('teen_login_tries_network', 3, 'x') on conflict (key) do update set value = 3`)
  for (let i = 0; i < 4; i++) await call('teen-login', { username: `no_${i}_abc`, pin: '580274' }, { 'x-forwarded-for': `9.9.9.${i}` })
  const keys = Number(sql('select count(distinct key) from private.login_tries'))
  const rows = Number(sql('select count(*) from private.login_tries'))
  check(keys === 1 && rows === 3, `four tries with four invented addresses count as one network (${keys} network, ${rows} counted, then it waits)`)
  sql(`update public.app_settings set value = 40 where key = 'teen_login_tries_network'`)
  sql('delete from private.login_tries')
}

// ---- password reset: same words, same time, and the email still goes
{
  // @example.com addresses never get an email, so this made-up parent gets one that the local mail
  // catcher (and only it) receives.
  const EMAIL = `reset-${randomUUID().slice(0, 8)}@mail-catcher.dev`
  sql(`update auth.users set email = '${EMAIL}' where email = '${process.env.E2E_PARENT_A}'`)
  const has = [], not = []
  let r, u
  for (let i = 0; i < 12; i++) {
    sql('delete from private.password_resets') // the local copy only: the limit isn't what this checks
    r = await call('parent-reset', { action: 'request', email: EMAIL, redirect: `${ORIGIN}/parent/reset` }); has.push(r.ms)
    u = await call('parent-reset', { action: 'request', email: `nobody-${i}@example.com`, redirect: `${ORIGIN}/parent/reset` }); not.push(u.ms)
  }
  check(r.status === 200 && JSON.stringify(r.body) === JSON.stringify(u.body), 'password reset: the same answer for a known and an unknown address')
  check(Math.abs(mid(has) - mid(not)) < 60, `…after the same time (middle values ${mid(has).toFixed(0)} and ${mid(not).toFixed(0)} ms)`)
  let mail = []
  for (let i = 0; i < 20 && !mail.length; i++) {
    await new Promise((ok) => setTimeout(ok, 500))
    mail = (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:${EMAIL}`)}`).then((x) => x.json(), () => ({}))).messages ?? []
  }
  check(mail.length > 0, 'the reset email arrives (local mail catcher)')
  if (mail.length) {
    const m = await fetch(`${MAIL}/api/v1/message/${mail[0].ID}`).then((x) => x.json())
    check(decodeURIComponent(`${m.HTML}${m.Text}`).includes(`${ORIGIN}/parent/reset`), '…and leads back to the page that asked')
  }
}
console.log(bad ? `${bad} FAILED` : 'ALL PASSED')
process.exit(bad ? 1 : 0)
