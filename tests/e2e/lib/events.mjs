// Stage 11 test helper: real garden events in a private demo copy, made through the same
// database functions the app uses (never the shared demo family, never a real family).
import fs from 'node:fs'
import { env, rpcAs } from './session.mjs'

// v6 content: each question is [prompt, correct, wrong, wrong]
const html = fs.readFileSync(new URL('../../../reference/prototype-v6.html', import.meta.url), 'utf8')
const { MODS } = new Function(`${html.slice(html.indexOf('const LC=['), html.indexOf('Object.values(MODS).forEach(m=>{m.v=3'))}; return { LC, MODS }`)()

/** REST call as a signed-in user (PostgREST). */
export async function restAs(session, method, path, body) {
  const { url, key } = env()
  const r = await fetch(`${url}/rest/v1/${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${session.access_token}`, Prefer: 'return=representation' },
    body: body ? JSON.stringify(body) : undefined,
  })
  const t = await r.text()
  if (!r.ok) throw new Error(`${method} ${path} ${r.status}: ${t}`)
  return t ? JSON.parse(t) : null
}

const key = () => `e2e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

export function driver(parent, teen) {
  let teenId = ''
  const id = async () => (teenId ||= (await rpcAs(parent, 'family_snapshot')).teens[0].id)
  const inv = () => rpcAs(parent, 'invest_snapshot')
  return {
    id,
    /** The teen sends a shout-out and the parent gives credits: seeds fly into the jar. */
    async credits(n = 5) {
      const [s] = await restAs(teen, 'POST', 'shoutouts', { text: `Helped out (${key()})` })
      await rpcAs(parent, 'decide_shoutout', { p_id: s.id, p_decision: 'approve', p_credits: n })
      return `+${n} credits`
    },
    /** Stage 13: the parent adds a task, the teen marks it done and the parent approves it. */
    async task(credits = 4) {
      const title = `Water the plants ${key().slice(-4)}`
      const [t] = await restAs(parent, 'POST', 'tasks', { teen_id: await id(), title, category: 'Home', credits, repeats: 'none', proof_type: 'none' })
      const [sub] = await restAs(teen, 'POST', 'task_submissions', { task_id: t.id, note: null })
      await rpcAs(parent, 'decide_submission', { p_id: sub.id, p_decision: 'approve' })
      return title
    },
    /** A note from the parent: the wooden sign. */
    async note() {
      try { await rpcAs(parent, 'post_garden_note', { p_teen: await id(), p_body: `Nice work ${key().slice(-4)}` }) } catch (e) {
        if (/notes today/.test(e.message)) return 'note limit reached (10 a day)'
        throw e
      }
      return 'note'
    },
    /** Invest now outside market hours: a pot waits in the tray. Returns the order id (or '' if it filled at once). */
    async order(amount = 50) {
      const s = await inv()
      // A copy's milestone plan can have an empty split (no plan saved yet); fall back to a listed fund.
      const etf = Object.keys(s?.plans?.find((p) => p.kind === 'milestone')?.etf_split ?? {})[0] ?? 'EX07'
      await rpcAs(parent, 'request_deposit', { p_teen: await id(), p_amount: amount, p_method: 'payto', p_idempotency_key: key() })
      const r = await rpcAs(parent, 'invest_now', { p_teen: await id(), p_lines: [{ etf_code: etf, amount }], p_idempotency_key: key() })
      return r?.order_id ?? r?.id ?? r?.order?.id ?? ''
    },
    /** Cancel waiting orders (the pot leaves the tray). */
    async cancelWaiting() {
      const s = await inv()
      const w = s.orders.filter((o) => o.status === 'waiting' && o.kind === 'now')
      for (const o of w) await rpcAs(parent, 'cancel_order', { p_order: o.id })
      return `${w.length} cancelled`
    },
    /** Credits up to the next level, then the parent approves: seeds fly from the jar and plant. */
    async levelUp() {
      const s = await inv()
      const amount = Number(s.plans.find((p) => p.kind === 'milestone' && p.active)?.amount ?? 100)
      await rpcAs(parent, 'request_deposit', { p_teen: await id(), p_amount: amount, p_method: 'payto', p_idempotency_key: key() })
      for (let i = 0; i < 12; i++) {
        try { await rpcAs(parent, 'approve_milestone', { p_teen: await id(), p_level: null }); return `level approved after ${i} top-ups` } catch { await this.credits(25) }
      }
      throw new Error('could not reach the next level')
    },
    /** Get the next level ready without approving it: enough credits (one shout-out) and wallet cash. */
    async prepareLevel() {
      const s = await inv()
      const amount = Number(s.plans.find((p) => p.kind === 'milestone' && p.active)?.amount ?? 100)
      await rpcAs(parent, 'request_deposit', { p_teen: await id(), p_amount: amount, p_method: 'payto', p_idempotency_key: key() })
      await this.credits(amount)
      return amount
    },
    /** The parent approves the level that is ready: seeds fly from the jar and plant. */
    async approveLevel() {
      await rpcAs(parent, 'approve_milestone', { p_teen: await id(), p_level: null })
      return 'level approved'
    },
    /** Pass the next lesson the teen hasn't passed (10 out of 10): "Lesson passed". */
    async lesson() {
      const ref = await rpcAs(teen, 'reference_data')
      const f = await rpcAs(parent, 'family_snapshot')
      const passed = new Set(f.progress.filter((p) => p.passed_at).map((p) => p.module_id))
      for (const m of [...ref.modules].sort((a, b) => String(a.topic_id).localeCompare(String(b.topic_id)) || (a.sort_order - b.sort_order))) {
        if (passed.has(m.id)) continue
        let q
        try { q = await rpcAs(teen, 'start_quiz', { p_module: m.id }) } catch { continue }
        const answers = {}
        // The right answers come from the v6 reference (the server never sends them, and the
        // first answer checked for a question is final).
        const key = new Map((MODS[m.id]?.qs ?? []).map(([prompt, right]) => [prompt, right]))
        for (const qq of q.questions) {
          const right = key.get(qq.prompt ?? qq.text ?? qq.q)
          const o = qq.options.find((x) => x.text === right) ?? qq.options[0]
          answers[qq.id] = (await rpcAs(teen, 'check_answer', { p_module: m.id, p_question: qq.id, p_option: o.i })).answer
        }
        const r = await rpcAs(teen, 'submit_quiz', { p_module: m.id, p_answers: answers })
        return `${r.passed ? 'passed' : 'not passed'} ${m.id} (${r.score}/${r.out_of})`
      }
      return 'no lesson left'
    },
  }
}
