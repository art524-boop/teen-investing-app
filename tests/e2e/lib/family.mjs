// A made-up family with real history, on the local copy only: every step goes through the same
// server functions the app calls, each at its own moment (app.now), so all the records it leaves
// are ones the app could have made. Returns signed-in sessions for the parent and the teens.
import './guard.mjs'
import { execFileSync } from 'node:child_process'
import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { env } from './session.mjs'

const DB = process.env.DB
export const sql = (q) => {
  try { return execFileSync('psql', [DB, '-qAt', '-v', 'ON_ERROR_STOP=1'], { encoding: 'utf8', input: q, stdio: ['pipe', 'pipe', 'pipe'] }).trim() } catch (e) { throw new Error(String(e.stderr).split('\n').slice(0, 2).join(' ')) }
}
const lit = (v) => (v == null ? 'null' : typeof v === 'object' ? `'${JSON.stringify(v).replace(/'/g, "''")}'` : typeof v === 'string' ? `'${v.replace(/'/g, "''")}'` : String(v))

export function totp(secret, t = Date.now()) {
  const bits = [...secret.replace(/=+$/, '').toUpperCase()].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('')
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)))
  const buf = Buffer.alloc(8); buf.writeBigUInt64BE(BigInt(Math.floor(t / 30000)))
  const h = createHmac('sha1', key).update(buf).digest(), o = h[h.length - 1] & 15
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0')
}
const client = () => { const { url, key } = env(); return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) }

/** teens: [{ nickname, age, avatar }]. since: the day the family joined (yyyy-mm-dd). */
export async function makeFamily({ teens = [{ nickname: 'Mia', age: 14, avatar: 'koala' }], since = '2026-09-01', parent = 'Ann', name = 'The Test family', domain = 'example.com' } = {}) {
  const tag = randomUUID().slice(0, 8), pw = `T1-${randomBytes(12).toString('hex')}`, email = `e2e-fam-${tag}@${domain}`, pid = randomUUID()
  const list = teens.map((t) => ({ ...t, id: randomUUID(), username: `${t.nickname.toLowerCase()}_${tag.slice(0, 5)}` }))
  const at = `('${since} 09:00'::timestamp at time zone 'Australia/Sydney')`
  const user = (id, mail, app, meta) => `insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
    values ('${id}', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '${mail}', extensions.crypt('${pw}', extensions.gen_salt('bf', 6)), now(), ${app}, ${lit(meta)}, ${at}, now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at) values (gen_random_uuid(), '${id}', '${id}', 'email', jsonb_build_object('sub', '${id}', 'email', '${mail}'), now(), now(), now());`
  sql(`begin; select set_config('app.now', ${at}::text, true);
    ${user(pid, email, `'{"provider":"email","test_account":true}'::jsonb`, { family_name: name, display_name: parent, consent: 'true' })}
    update public.families set created_at = ${at} where id = (select family_id from public.parents where id = '${pid}');
    update public.parents set created_at = ${at} where id = '${pid}';
    ${list.map((t, i) => `${user(t.id, `${t.id}@teens.invalid`, `jsonb_build_object('provider','email','role','teen','family_id',(select family_id from public.parents where id = '${pid}'))`, {})}
    insert into public.teens (id, family_id, nickname, age_band, avatar, username, consent_at, created_at) select '${t.id}', family_id, '${t.nickname}', ${t.age ?? 14}, '${t.avatar ?? 'koala'}', '${t.username}', ${at}, ${at} + interval '${i} minutes' from public.parents where id = '${pid}';`).join('\n')}
    update public.plans set updated_at = ${at} where family_id = (select family_id from public.parents where id = '${pid}');
    insert into public.tour_progress (user_id, tour, step, status) values ('${pid}', 'parent', 6, 'finished')${list.map((t) => `, ('${t.id}', 'teen', 8, 'finished')`).join('')} on conflict (user_id) do update set status = 'finished';
    insert into public.identity_checks (parent_id, family_id, status, method, decided_at) select id, family_id, 'verified', 'stub_auto', ${at} from public.parents where id = '${pid}' on conflict do nothing;
    insert into public.parent_legal (parent_id, family_id, legal_first_name, legal_last_name, date_of_birth, address_line1, suburb, state, postcode, mobile, tax_resident_au, public_role, account_purpose, money_from) select id, family_id, '${parent}', 'Test', '1982-04-05', '1 Test Street', 'Sydney', 'NSW', '2000', '0400000000', true, false, 'education', 'salary' from public.parents where id = '${pid}';
    insert into public.teen_legal (teen_id, family_id, legal_first_name, legal_last_name, date_of_birth, relationship, tfn_choice) select id, family_id, nickname, 'Test', current_date - (age_band * 365 + 120), 'parent', 'not_provided' from public.teens where family_id = (select family_id from public.parents where id = '${pid}');
    insert into public.document_acceptances (parent_id, family_id, document_id) select p.id, p.family_id, d.id from public.parents p, (select distinct on (kind) id from public.legal_documents where needs_acceptance order by kind, version desc) d where p.id = '${pid}' on conflict do nothing;
    update public.parents set general_info_ack_at = ${at} where id = '${pid}';
    commit;`)
  const fam = sql(`select family_id from public.parents where id = '${pid}'`)
  const claims = { sub: pid, role: 'authenticated', aal: 'aal2', session_id: randomUUID(), app_metadata: { role: 'parent', family_id: fam } }
  const real = new Date().toISOString()
  /** Run server functions as the parent at a Sydney moment: act('2026-09-03 11:00', [['invest_now', [teen, lines, key]]]). Returns their answers. */
  const act = (when, calls, who = claims) => {
    const amr = [{ method: 'totp', timestamp: Math.floor(Date.now() / 1000) }]
    const out = sql(`begin;
      select set_config('app.now', ('${when}'::timestamp at time zone 'Australia/Sydney')::text, true), set_config('role', 'authenticated', true), set_config('request.jwt.claims', ${lit(JSON.stringify({ ...who, amr }))}, true);
      ${calls.map(([fn, args]) => `select 'R' || coalesce(to_jsonb(x)::text, 'null') from public.${fn}(${args.map(lit).join(', ')}) x;`).join('\n')}
      select set_config('role', 'postgres', true);
      ${stamp(when)} commit;`)
    return out.split('\n').filter((l) => l.startsWith('R')).map((l) => JSON.parse(l.slice(1)))
  }
  // Payments are stamped with the real clock; move the ones this step made to the step's moment.
  const stamp = (when) => `update public.deposits set requested_at = m, cleared_at = case when cleared_at is null then null else m end from (select ('${when}'::timestamp at time zone 'Australia/Sydney') m) z where family_id = '${fam}' and requested_at >= '${real}';
    update public.withdrawals set requested_at = m, paid_at = case when paid_at is null then null else m end from (select ('${when}'::timestamp at time zone 'Australia/Sydney') m) z where family_id = '${fam}' and requested_at >= '${real}';
    update public.notifications set created_at = ('${when}'::timestamp at time zone 'Australia/Sydney') where family_id = '${fam}' and created_at >= '${real}';
    update public.milestones set approved_at = ('${when}'::timestamp at time zone 'Australia/Sydney') where family_id = '${fam}' and approved_at >= '${real}';
    update public.credit_ledger set created_at = ('${when}'::timestamp at time zone 'Australia/Sydney') where teen_id in (select id from public.teens where family_id = '${fam}') and created_at >= '${real}';
    update public.settlements set created_at = ('${when}'::timestamp at time zone 'Australia/Sydney') where family_id = '${fam}' and created_at >= '${real}';
    update public.milestones set reached_at = ('${when}'::timestamp at time zone 'Australia/Sydney') where family_id = '${fam}' and reached_at >= '${real}';
    set local session_replication_role = replica; -- the audit log refuses edits; this is only the test copy's clock
    update public.audit_log set created_at = ('${when}'::timestamp at time zone 'Australia/Sydney') where family_id = '${fam}' and created_at >= '${real}';
    set local session_replication_role = origin;`
  /** The server's jobs at a moment, for the whole local copy (they skip what isn't due). */
  const tick = (when, jobs = ['settle_tick', 'steady_tick', 'distribution_tick', 'fill_waiting_orders', 'payments_tick']) => sql(`begin; select set_config('app.now', ('${when}'::timestamp at time zone 'Australia/Sydney')::text, true); ${jobs.map((j) => `select private.${j}();`).join(' ')} ${stamp(when)} commit;`)
  const credits = (teen, n, reason, when) => sql(`insert into public.credit_ledger (teen_id, change, reason, source_type, created_at) values ('${teen}', ${n}, ${lit(reason)}, 'task', '${when}'::timestamp at time zone 'Australia/Sydney')`)
  const signIn = async (mail) => { const c = client(); const { data, error } = await c.auth.signInWithPassword({ email: mail, password: pw }); if (error) throw error; return { c, session: data.session } }
  let secret = ''
  /** A parent session with a fresh authenticator code. */
  const parentSession = async () => {
    const { c } = await signIn(email)
    if (!secret) {
      const { data, error } = await c.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'test' }); if (error) throw error
      secret = data.totp.secret
    }
    const { data: f } = await c.auth.mfa.listFactors()
    const id = f.all[0].id
    const { error } = await c.auth.mfa.challengeAndVerify({ factorId: id, code: totp(secret) }); if (error) throw error
    return (await c.auth.getSession()).data.session
  }
  const teenSession = async (i = 0) => (await signIn(`${list[i].id}@teens.invalid`)).session
  return { id: fam, parentId: pid, email, teens: list, act, tick, credits, parentSession, teenSession, code: () => totp(secret), password: pw }
}

/** The family used for pictures, recordings and the "every screen agrees" check: four months of
 *  tasks, a milestone, a steady plan, extras, a distribution, a sale, and one of each problem. */
export async function moneyFamily() {
  const f = await makeFamily({ teens: [{ nickname: 'Mia', age: 14, avatar: 'koala' }, { nickname: 'Leo', age: 16, avatar: 'owl' }], name: 'The Test family' })
  const [mia, leo] = f.teens.map((t) => t.id), k = () => randomUUID()
  f.act('2026-09-01 10:30', [['save_nominated_account', ['Ann Test', '062-000', '123']], ['request_deposit', [mia, 900, 'payto', k()]],
    ['invest_now', [mia, [{ etf_code: 'EX07', amount: 300 }, { etf_code: 'EX01', amount: 150 }], k()]], ['save_steady_plan', [mia, 50, 'fortnightly', { EX07: 50, EX21: 50 }, 100, true]], ['save_milestone_plan', [mia, 100, { EX07: 50, EX15: 50 }, 'Movie night']]])
  sql(`insert into public.distributions (etf_code, ex_date, pay_date, per_unit) values ('EX07', '2026-10-01', '2026-10-16', 0.62) on conflict do nothing`)
  for (const d of ['2026-09-02', '2026-09-16', '2026-09-30', '2026-10-14', '2026-10-28', '2026-11-11', '2026-11-25', '2026-12-09', '2026-12-23']) { f.tick(`${d} 09:01`); f.tick(`${d} 10:01`) }
  for (const [n, why, d] of [[20, 'Clean your room', '2026-09-06'], [30, 'Mow the lawn', '2026-09-19'], [25, 'Cook dinner', '2026-10-02'], [30, 'Passed: What is a share?', '2026-10-11']]) f.credits(mia, n, why, `${d} 16:00`)
  f.act('2026-10-12 11:00', [['approve_milestone', [mia]]])
  for (const [n, why, d] of [[20, 'Clean your room', '2026-11-01'], [25, 'Help with the shopping', '2026-11-22'], [12, 'Water the plants', '2026-12-12']]) f.credits(mia, n, why, `${d} 16:00`)
  f.act('2026-11-18 11:30', [['request_deposit', [mia, 400, 'bank_transfer', k()]]])
  f.tick('2026-11-18 15:00', ['payments_tick', 'payments_tick'])
  f.act('2026-11-19 11:30', [['invest_now', [mia, [{ etf_code: 'EX15', amount: 200 }], k()]]])
  f.act('2026-11-26 12:15', [['sell_units', [mia, 'EX01', 80, false, k(), 'For your school camp.']]])
  sql(`update public.distributions set status = 'announced' where etf_code = 'EX07' and ex_date = '2026-10-01'`) // paid once already for another made-up family
  f.tick('2026-10-16 09:05', ['distribution_tick'])
  f.tick('2026-11-30 09:05')
  f.act('2026-12-16 11:20', [['invest_now', [mia, [{ etf_code: 'EX13', amount: 60.17 }], k()]], ['request_withdrawal', [mia, 60, k(), 'School camp']]])
  f.tick('2026-12-16 15:00', ['payments_tick', 'payments_tick'])
  for (const d of ['2026-10-01', '2026-11-01', '2026-12-01']) f.tick(`${d} 07:30`, ['statement_tick'])
  f.act('2026-12-21 11:05', [['request_deposit', [leo, 70.13, 'payto', k()]], ['request_deposit', [leo, 250, 'payto', k()]], ['invest_now', [leo, [{ etf_code: 'EX08', amount: 120 }], k()]]])
  // Alerts are listed by number, so number them in the order of the story.
  sql(`begin; create temp table moved on commit drop as select * from public.notifications where family_id = '${f.id}';
    delete from public.notifications where family_id = '${f.id}';
    update moved m set id = z.new from (select a.id, b.id as new from (select id, row_number() over (order by created_at, id) n from moved) a join (select id, row_number() over (order by id) n from moved) b using (n)) z where z.id = m.id;
    insert into public.notifications overriding system value select * from moved; commit;`)
  return f
}

/** The right answer to a question of a lesson, by its words. */
export const rightAnswer = (module, prompt) => sql(`select q.options[a.correct_index + 1] from public.questions q join public.question_answers a on a.question_id = q.id where q.module_id = '${module}' and q.prompt = $q$${prompt}$q$`)
