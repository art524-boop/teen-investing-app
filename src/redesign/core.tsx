// Stage 10 Step 0: a clickable preview of the redesign. Fixed sample data (a copy of the demo
// family), kept in memory only. Nothing here talks to Supabase, so it cannot change the real app.
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import raw from './demo.json'
import { gardenSVG, plantArt, FLORA, type GardenState, type MonthWeather } from '../lib/garden'

/* ------------------------------------------------------------------ data */

export interface Etf { code: string; name: string; short_name: string; category: string; fee: number; risk: string; description: string }
export interface Cat { code: string; title: string; purpose: string; moves: string; sort_order: number }
export interface Quote { etf_code: string; date: string; price: number; spark: number[]; m1_pct: number | null; y1_pct: number | null }
export interface Task { id: string; title: string; status: string; credits: number; repeats: string; category: string; due_date: string | null; proof_type: string; created_at: string }
export interface Sub { id: string; task_id: string; title: string; credits: number; note: string | null; at: string; status: 'pending' | 'approved' | 'not_yet'; reason?: string }
export interface Idea { id: string; title: string; credits: number; at: string; status: 'pending' | 'accepted' | 'not_yet' }
export interface Shout { id: string; text: string; at: string; status: 'pending' | 'given' | 'not_yet'; credits?: number }
export interface Line { code: string; amount: number; price: number | null; units: number | null }
export interface Order { id: string; kind: 'now' | 'steady' | 'milestone'; amount: number; status: 'waiting' | 'filled' | 'cancelled'; placed_at: string; filled_at: string | null; level: number | null; lines: Line[] }
export interface Holding { code: string; units: number; invested: number }
export interface Module { id: string; title: string; credits: number; minutes: number; topic_id: number; key_points: string[]; sort_order: number }
export interface Topic { id: number; title: string; sort_order: number; unlock_level: number }
export interface Question { id: string; module_id: string; prompt: string; options: string[]; answer: number; why: string }
export interface ActRow { at: string; id: string; sub: string | null; who: string; icon: string; kind: string; teen: string | null; title: string; amount: string | null; status: string | null; details: Record<string, unknown> }

/* eslint-disable @typescript-eslint/no-explicit-any */
const R = raw as any
export const ETFS: Etf[] = R.reference.etfs
export const CATS: Cat[] = R.reference.cats
export const TOPICS: Topic[] = R.reference.topics
export const MODULES: Module[] = R.reference.modules
export const QUESTIONS: Question[] = R.questions
export const QUOTES: Record<string, Quote> = Object.fromEntries((R.invest.quotes as Quote[]).map((q) => [q.etf_code, q]))
export const PRICES: Record<string, { date: string; price: number }[]> = R.prices
export const HISTORY: { date: string; value: number; put_in: number }[] = R.history
export const CREDIT_HISTORY: { date: string; added: number; balance: number }[] = R.journey.credits
export const ACTIVITY: ActRow[] = R.activity.rows
export const GARDEN: GardenState = R.garden
export const WEATHER: MonthWeather = R.weather
export const TEEN = { name: 'Jamie', avatar: '🦊', avatarBg: '#fde9dc', age: 14, username: 'jamie_fox' }
export const PARENT = { name: 'Alex', family: 'Demo family' }
export const etf = (code: string) => ETFS.find((e) => e.code === code)!
export const cat = (code: string) => CATS.find((c) => c.code === code)!
export const price = (code: string) => QUOTES[code]?.price ?? 0
export const MIN_PER_ETF = 50

/* ------------------------------------------------------------------ clock (fixed: Sat 12 Dec, 2:45 pm Sydney) */

const T0 = Date.parse(R.market.now)
const LOADED = Date.now()
export const nowMs = () => T0 + (Date.now() - LOADED)
const NEXT_OPEN = Date.parse(R.market.next_open)
const SYD = 'Australia/Sydney'
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-AU', { timeZone: SYD, ...o })
const F_DAYTIME = fmt({ weekday: 'short', hour: 'numeric', minute: '2-digit' })
const F_DATE = fmt({ day: 'numeric', month: 'short' })
const F_DATEY = fmt({ day: 'numeric', month: 'short', year: 'numeric' })
const F_WHEN = fmt({ weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
export const dayTime = (ms: number) => F_DAYTIME.format(ms).replace(',', '').replace(/\s?([ap]m)/, ' $1')
export const shortDate = (iso: string) => F_DATE.format(new Date(iso.length === 10 ? `${iso}T12:00:00+10:00` : iso))
export const longDate = (iso: string) => F_DATEY.format(new Date(iso.length === 10 ? `${iso}T12:00:00+10:00` : iso))
export const when = (iso: string) => F_WHEN.format(new Date(iso)).replace(/,/g, '').replace(/\s?([ap]m)/, ' $1')
export function ago(iso: string) {
  const m = Math.round((nowMs() - Date.parse(iso)) / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} h ago`
  const d = Math.round(h / 24)
  return d === 1 ? 'yesterday' : d < 7 ? `${d} days ago` : shortDate(iso)
}
export function countdown(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000))
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60)
  return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`
}
export const openText = () => dayTime(NEXT_OPEN)

/* ------------------------------------------------------------------ money */

const AUD = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', minimumFractionDigits: 2 })
const AUD0 = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 })
export const money = (n: number) => AUD.format(n).replace('A$', '$')
export const whole = (n: number) => AUD0.format(n).replace('A$', '$')
export const signed = (n: number) => `${n >= 0 ? '+' : '−'}${money(Math.abs(n))}`
export const pctTxt = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(1)}%`
export const r2 = (n: number) => Math.round(n * 100) / 100
/** Stage 9 accuracy: "held for" rounds to the nearest, so 2.8 months reads "almost 3 months". */
export function heldFor(fromIso: string) {
  const days = (nowMs() - Date.parse(`${fromIso}T12:00:00+10:00`)) / 86400000
  if (days < 7) return 'less than a week'
  if (days < 70) { const w = Math.round(days / 7); return `${w} week${w === 1 ? '' : 's'}` }
  const m = days / 30.44, n = Math.round(m)
  return `${m < n - 0.1 ? 'almost ' : ''}${n} month${n === 1 ? '' : 's'}`
}

/* ------------------------------------------------------------------ in-memory store */

export interface Reward { kind: 'credits' | 'order' | 'filled' | 'module' | 'milestone' | 'badge' | 'plant'; title: string; sub?: string; credits?: number; from?: number; to?: number; cat?: string; badge?: string }
interface State {
  credits: number; level: number; perk: string; nextPerk: string; milestoneAmount: number
  tasks: Task[]; subs: Sub[]; ideas: Idea[]; shouts: Shout[]
  orders: Order[]; holdings: Holding[]; free: number; steadyCash: number
  passed: string[]; badges: Record<string, string>; ack: boolean
  marketOpen: boolean; reduced: boolean; fresh: boolean; checklist: string[]
  teenInbox: Reward[]; basket: { code: string; amount: string }[]; lastOrder: string | null
  steady: { amount: number; frequency: string; split: Record<string, number>; auto: number; next: string }
}

const ord = (o: any): Order => ({ id: o.id, kind: o.kind, amount: o.amount, status: o.status, placed_at: o.placed_at, filled_at: o.filled_at, level: o.milestone_level, lines: o.lines.map((l: any) => ({ code: l.etf_code, amount: l.amount, price: l.price, units: l.units })) })
const iso = (msAgo: number) => new Date(T0 - msAgo).toISOString()
function initial(): State {
  const tasks: Task[] = R.family.tasks.filter((t: any) => t.status !== 'archived')
  tasks.push({ id: 'walk-dog', title: 'Walk the dog', status: 'open', credits: 10, repeats: 'weekly', category: 'Home', due_date: null, proof_type: 'check-in', created_at: iso(9e8) })
  tasks.push({ id: 'tidy-room', title: 'Tidy your room', status: 'open', credits: 5, repeats: 'weekly', category: 'Home', due_date: '2026-12-13', proof_type: 'check-in', created_at: iso(9e8) })
  const title = (id: string) => tasks.find((t) => t.id === id)?.title ?? 'Task'
  const subs: Sub[] = (R.family.submissions as any[]).map((s) => ({ id: s.id, task_id: s.task_id, title: title(s.task_id), credits: s.credits_given ?? 0, note: s.note, at: s.submitted_at, status: s.decision === 'approved' ? 'approved' as const : 'not_yet' as const, reason: s.reason ?? undefined }))
  const wash = tasks.find((t) => t.title === 'Wash the car')!
  subs.unshift(
    { id: 'p-wash', task_id: wash.id, title: wash.title, credits: 10, note: 'Washed it and dried the windows too.', at: iso(2.4e6 * 2), status: 'pending' },
    { id: 'p-dog', task_id: 'walk-dog', title: 'Walk the dog', credits: 10, note: null, at: iso(5.2e6), status: 'pending' },
  )
  wash.status = 'waiting'
  tasks.find((t) => t.id === 'walk-dog')!.status = 'waiting'
  return {
    credits: R.family.balances[R.family.teens[0].id], level: 1, perk: 'Movie night', nextPerk: 'Pizza night', milestoneAmount: 100,
    tasks, subs,
    ideas: [{ id: 'i1', title: 'Plan and cook Sunday lunch', credits: 10, at: iso(8.6e7), status: 'pending' }],
    shouts: [{ id: 's1', text: 'Helped Mrs Lee next door carry her shopping up the stairs.', at: iso(4.1e7), status: 'pending' }],
    orders: (R.invest.orders as any[]).map(ord),
    holdings: (R.invest.holdings as any[]).map((h) => ({ code: h.etf_code, units: h.units, invested: h.invested })),
    free: R.invest.wallets[0]?.free_cash ?? 900, steadyCash: R.invest.wallets[0]?.steady_cash ?? 50,
    passed: (R.family.progress as any[]).filter((p) => p.passed_at).map((p) => p.module_id),
    badges: { ...GARDEN.badges } as Record<string, string>, ack: false,
    marketOpen: false, reduced: false, fresh: false, checklist: [],
    teenInbox: [], basket: [], lastOrder: null,
    steady: { amount: 50, frequency: 'fortnightly', split: { EX07: 50, EX21: 50 }, auto: 100, next: '2026-12-19' },
  }
}

export function holdingsValue(h: Holding[]) { return r2(h.reduce((a, x) => a + x.units * price(x.code), 0)) }
export function putIn(h: Holding[]) { return r2(h.reduce((a, x) => a + x.invested, 0)) }

type Ctx = ReturnType<typeof useStoreValue>
const StoreCtx = createContext<Ctx | null>(null)
export const useStore = () => useContext(StoreCtx)!

function useStoreValue() {
  const [s, setS] = useState<State>(initial)
  const [toast, setToast] = useState<string | null>(null)
  const [reward, setReward] = useState<Reward | null>(null)
  const [announce, setAnnounce] = useState('')
  const t = useRef<number | undefined>(undefined)
  const up = useCallback((fn: (n: State) => void) => setS((p) => { const n = structuredClone(p); fn(n); return n }), [])
  const say = useCallback((msg: string) => {
    setToast(msg); setAnnounce(msg)
    clearTimeout(t.current); t.current = window.setTimeout(() => setToast(null), 3200)
  }, [])
  const celebrate = useCallback((r: Reward) => {
    setReward(r); setAnnounce(`${r.title}${r.sub ? `${/[.!?]$/.test(r.title) ? '' : '.'} ${r.sub}` : ''}`)
    try { if (!document.documentElement.classList.contains('rm')) navigator.vibrate?.([30, 40, 30]) } catch { /* not supported */ }
  }, [])

  const milestoneDue = s.credits >= s.milestoneAmount
  const a = {
    approve(id: string) {
      const sub = s.subs.find((x) => x.id === id)!
      const before = s.credits
      up((n) => {
        const x = n.subs.find((y) => y.id === id)!; x.status = 'approved'
        n.credits += x.credits
        const task = n.tasks.find((y) => y.id === x.task_id)
        if (task) task.status = task.repeats === 'weekly' ? 'done' : 'done'
        n.teenInbox.push({ kind: 'credits', title: `+${x.credits} credits`, sub: `${x.title} approved by ${PARENT.name}`, credits: x.credits, from: before, to: before + x.credits })
      })
      say(`+${sub.credits} credits sent to ${TEEN.name}`)
    },
    notYet(id: string, reason: string) {
      up((n) => { const x = n.subs.find((y) => y.id === id)!; x.status = 'not_yet'; x.reason = reason; const task = n.tasks.find((y) => y.id === x.task_id); if (task) task.status = 'open' })
      say(`Sent back kindly. ${TEEN.name} can try again.`)
    },
    shout(id: string, credits: number) {
      const before = s.credits
      up((n) => {
        const x = n.shouts.find((y) => y.id === id)!; x.status = credits ? 'given' : 'not_yet'; x.credits = credits; n.credits += credits
        if (credits) n.teenInbox.push({ kind: 'credits', title: `+${credits} credits`, sub: 'For your shout-out', credits, from: before, to: before + credits })
      })
      say(credits ? `+${credits} credits sent to ${TEEN.name}` : `Thanks sent to ${TEEN.name}`)
    },
    idea(id: string, accept: boolean) {
      up((n) => {
        const x = n.ideas.find((y) => y.id === id)!; x.status = accept ? 'accepted' : 'not_yet'
        if (accept) n.tasks.unshift({ id: `t-${id}`, title: x.title, status: 'open', credits: x.credits, repeats: 'none', category: 'Home', due_date: null, proof_type: 'check-in', created_at: new Date(nowMs()).toISOString() })
      })
      say(accept ? `Added to ${TEEN.name}'s tasks` : 'Sent back kindly')
    },
    addTask(task: Omit<Task, 'id' | 'status' | 'created_at'>) {
      up((n) => { n.tasks.unshift({ ...task, id: `t-${Date.now()}`, status: 'open', created_at: new Date(nowMs()).toISOString() }); if (!n.checklist.includes('tasks')) n.checklist.push('tasks') })
      say(`Task added — ${TEEN.name} can see it now`)
    },
    editTask(id: string, patch: Partial<Task>) { up((n) => Object.assign(n.tasks.find((x) => x.id === id)!, patch)); say('Task saved') },
    archiveTask(id: string) { up((n) => { n.tasks = n.tasks.filter((x) => x.id !== id) }); say('Task archived') },
    setBasket(b: { code: string; amount: string }[]) { up((n) => { n.basket = b }) },
    acknowledge() { up((n) => { n.ack = true }) },
    placeOrder(): Order {
      const lines = s.basket.map((b) => ({ code: b.code, amount: r2(Number(b.amount)) }))
      const total = r2(lines.reduce((x, l) => x + l.amount, 0))
      const open = s.marketOpen
      const o: Order = {
        id: `o-${Date.now()}`, kind: 'now', amount: total, status: open ? 'filled' : 'waiting', placed_at: new Date(nowMs()).toISOString(), filled_at: open ? new Date(nowMs()).toISOString() : null, level: null,
        lines: lines.map((l) => ({ code: l.code, amount: l.amount, price: open ? price(l.code) : null, units: open ? l.amount / price(l.code) : null })),
      }
      const cats = new Set(s.holdings.map((h) => etf(h.code).category))
      const newCat = lines.map((l) => etf(l.code).category).find((c) => !cats.has(c))
      up((n) => {
        n.free = r2(n.free - total); n.orders.unshift(o); n.lastOrder = o.id; n.basket = []
        if (!n.checklist.includes('invest')) n.checklist.push('invest')
        if (open) {
          for (const l of o.lines) { const h = n.holdings.find((x) => x.code === l.code); if (h) { h.units += l.units!; h.invested += l.amount } else n.holdings.push({ code: l.code, units: l.units!, invested: l.amount }) }
          n.teenInbox.push(newCat ? { kind: 'plant', title: `A new ${FLORA[newCat].plant.toLowerCase()}!`, sub: `${money(total)} invested in ${cat(newCat).title.toLowerCase()} for you`, cat: newCat } : { kind: 'filled', title: `${money(total)} planted`, sub: `Bought at ${money(o.lines[0].price!)}`, cat: etf(o.lines[0].code).category })
        } else n.teenInbox.push({ kind: 'order', title: `${PARENT.name} planted a seed`, sub: `${money(total)} · arrives ${openText()}`, cat: etf(o.lines[0].code).category })
      })
      return o
    },
    cancelOrder(id: string) {
      up((n) => { const o = n.orders.find((x) => x.id === id)!; o.status = 'cancelled'; n.free = r2(n.free + o.amount) })
      say('Order cancelled · money back in the wallet')
    },
    addMoney(amount: number) { up((n) => { n.free = r2(n.free + amount); if (!n.checklist.includes('money')) n.checklist.push('money') }); say(`${money(amount)} practice money added`) },
    approveMilestone() {
      const lvl = s.level + 1
      const split = { EX07: 50, EX21: 50 }
      const lines = Object.entries(split).map(([code, p]) => ({ code, amount: (s.milestoneAmount * p) / 100 }))
      const open = s.marketOpen
      up((n) => {
        n.credits -= n.milestoneAmount; n.level = lvl; n.free = r2(n.free - n.milestoneAmount); n.perk = n.nextPerk; n.nextPerk = 'Choose the weekend outing'
        n.orders.unshift({ id: `m-${Date.now()}`, kind: 'milestone', amount: n.milestoneAmount, status: open ? 'filled' : 'waiting', placed_at: new Date(nowMs()).toISOString(), filled_at: open ? new Date(nowMs()).toISOString() : null, level: lvl, lines: lines.map((l) => ({ ...l, price: open ? price(l.code) : null, units: open ? l.amount / price(l.code) : null })) })
        if (open) for (const l of lines) { const h = n.holdings.find((x) => x.code === l.code)!; h.units += l.amount / price(l.code); h.invested += l.amount }
        n.teenInbox.push({ kind: 'milestone', title: `Level ${lvl} reached!`, sub: `${money(n.milestoneAmount)} invested for you · ${n.perk} unlocked · New topic: Earning and banking` })
      })
    },
    // teen side
    markDone(taskId: string, note: string) {
      const task = s.tasks.find((x) => x.id === taskId)!
      up((n) => { n.tasks.find((x) => x.id === taskId)!.status = 'waiting'; n.subs.unshift({ id: `p-${Date.now()}`, task_id: taskId, title: task.title, credits: task.credits, note: note || null, at: new Date(nowMs()).toISOString(), status: 'pending' }) })
      say(`Sent to ${PARENT.name} — you'll hear back soon`)
    },
    suggest(title: string, credits: number) { up((n) => { n.ideas.unshift({ id: `i-${Date.now()}`, title, credits, at: new Date(nowMs()).toISOString(), status: 'pending' }) }); say(`Idea sent to ${PARENT.name}`) },
    sendShout(text: string) { up((n) => { n.shouts.unshift({ id: `s-${Date.now()}`, text, at: new Date(nowMs()).toISOString(), status: 'pending' }) }); say(`Shout-out sent to ${PARENT.name}`) },
    passModule(id: string, score: number) {
      const first = !s.passed.includes(id)
      const m = MODULES.find((x) => x.id === id)!
      const before = s.credits
      const topicDone = first && MODULES.filter((x) => x.topic_id === m.topic_id).every((x) => x.id === id || s.passed.includes(x.id))
      up((n) => { if (first) { n.passed.push(id); n.credits += m.credits } })
      return { first, before, after: before + (first ? m.credits : 0), score, topicDone }
    },
    takeInbox(): Reward | null {
      if (!s.teenInbox.length) return null
      const [r] = s.teenInbox
      up((n) => { n.teenInbox.shift() })
      return r
    },
    set(patch: Partial<State>) { up((n) => Object.assign(n, patch)) },
    reset() { setS(initial()); say('Preview data reset') },
  }
  /** Screen readers hear it; nothing is shown (the screen itself is the celebration). */
  const speak = useCallback((msg: string) => {
    setAnnounce(msg)
    try { if (!document.documentElement.classList.contains('rm')) navigator.vibrate?.([30, 40, 30]) } catch { /* not supported */ }
  }, [])
  return { s, a, milestoneDue, toast, say, speak, reward, celebrate, closeReward: () => setReward(null), announce }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const v = useStoreValue()
  useLayoutEffect(() => {
    const rm = v.s.reduced || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    document.documentElement.classList.toggle('rm', !!rm)
  }, [v.s.reduced])
  return <StoreCtx.Provider value={v}>{children}</StoreCtx.Provider>
}

/* ------------------------------------------------------------------ hash router */

export function useRoute() {
  const [h, setH] = useState(() => location.hash.slice(1) || '/')
  useEffect(() => {
    const on = () => { setH(location.hash.slice(1) || '/'); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  const [path, qs] = h.split('?')
  return { path, q: new URLSearchParams(qs ?? '') }
}
export const go = (to: string) => { location.hash = to }
export const back = (fallback: string) => { if (history.length > 1 && document.referrer !== 'x') history.back(); else go(fallback) }

/* ------------------------------------------------------------------ icons */

const P: Record<string, string> = {
  home: 'M3 11.5 12 4l9 7.5M5.5 10v9.5h13V10',
  tasks: 'M4 6.5h3l1.5 1.5L11 5.5M4 12.5h3l1.5 1.5 2.5-2.5M4 18.5h3M14 7h6M14 13h6M14 19h6',
  invest: 'M4 19h16M6 15l4-4 3 3 5-6M15 8h3v3',
  activity: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  garden: 'M12 21v-8M12 13c0-4 3-6 7-6 0 4-3 6-7 6ZM12 15c0-3-2-5-6-5 0 3 2 5 6 5Z',
  learn: 'M3 6.5 12 3l9 3.5-9 3.5-9-3.5ZM7 8.5V14c3 2 7 2 10 0V8.5M21 6.5v6',
  money: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM14.5 9c-.4-1-1.3-1.5-2.5-1.5-1.5 0-2.5.8-2.5 2 0 2.8 5 1.6 5 4.3 0 1.2-1.1 2-2.5 2-1.3 0-2.2-.6-2.6-1.6M12 6v1.5M12 16v1.5',
  back: 'M15 5l-7 7 7 7',
  close: 'M6 6l12 12M18 6 6 18',
  chev: 'M9 5l7 7-7 7',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM20 20l-4-4',
  plus: 'M12 5v14M5 12h14',
  check: 'M5 12.5 10 17l9-10',
  wallet: 'M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7Zm0 0V6a2 2 0 0 1 2-2h10M16 13.5h.01',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z',
  approve: 'M20 6 9 17l-5-5',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16ZM10 20.5a2 2 0 0 0 4 0',
  repeat: 'M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z',
  info: 'M12 8h.01M11 11h1v6h1',
  clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
}
export function Icon({ n, size = 22 }: { n: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[n]} />{n === 'info' && <circle cx="12" cy="12" r="9" />}</svg>
}

/* ------------------------------------------------------------------ shells */

export function Banner() {
  return <div className="rd-banner"><b>Practice money</b> · not real money</div>
}

export function Shell({ side, title, avatar, children, tabs, sub }: { side: 'parent' | 'teen'; title: string; avatar?: ReactNode; children: ReactNode; tabs?: boolean; sub?: ReactNode }) {
  return (
    <div className={`rd-app ${side}`}>
      <Banner />
      <header className="rd-top">
        <div>
          <h1>{title}</h1>
          {sub && <div className="rd-sub">{sub}</div>}
        </div>
        {avatar}
      </header>
      <main className="rd-main">{children}</main>
      {tabs !== false && <TabBar side={side} />}
      <Toasts />
    </div>
  )
}

const PARENT_TABS = [['/p', 'Home', 'home'], ['/p/tasks', 'Tasks', 'tasks'], ['/p/invest', 'Invest', 'invest'], ['/p/activity', 'Activity', 'activity']]
const TEEN_TABS = [['/t', 'Garden', 'garden'], ['/t/tasks', 'Tasks', 'tasks'], ['/t/learn', 'Learn', 'learn'], ['/t/money', 'Money', 'money']]
export function TabBar({ side }: { side: 'parent' | 'teen' }) {
  const { path } = useRoute()
  const { s } = useStore()
  const tabs = side === 'parent' ? PARENT_TABS : TEEN_TABS
  const pending = s.subs.filter((x) => x.status === 'pending').length + s.ideas.filter((x) => x.status === 'pending').length + s.shouts.filter((x) => x.status === 'pending').length
  const active = (to: string) => (to === '/p' || to === '/t' ? path === to : path.startsWith(to))
  return (
    <nav className="rd-tabs" aria-label="Main">
      {tabs.map(([to, label, icon]) => (
        <a key={to} href={`#${to}`} className={active(to) ? 'on' : ''} aria-current={active(to) ? 'page' : undefined}>
          <span className="ic"><Icon n={icon} />{side === 'parent' && label === 'Tasks' && pending > 0 && <span className="dot" aria-label={`${pending} to approve`}>{pending}</span>}</span>
          {label}
        </a>
      ))}
    </nav>
  )
}

/** Full-screen flow step: Back, a progress bar ("Step 2 of 3") and a close button. No tabs. */
export function Flow({ side, title, step, of, onBack, onClose, children, footer, unit = 'Step' }: { side: 'parent' | 'teen'; title: string; step?: number; of?: number; onBack: () => void; onClose?: () => void; children: ReactNode; footer?: ReactNode; unit?: string }) {
  const h = useRef<HTMLHeadingElement>(null)
  useEffect(() => { h.current?.focus() }, [title])
  return (
    <div className={`rd-app ${side} flow`}>
      <Banner />
      <header className="rd-flowtop">
        <button type="button" className="icon-btn" onClick={onBack} aria-label="Back"><Icon n="back" /></button>
        <div className="grow">
          {step != null && of != null && (
            <div className="progress" role="progressbar" aria-valuemin={1} aria-valuemax={of} aria-valuenow={step} aria-label={`${unit} ${step} of ${of}`}>
              {Array.from({ length: of }, (_, i) => <span key={i} className={i < step ? 'on' : ''} />)}
            </div>
          )}
          {step != null && <div className="steplbl">{unit} {step} of {of}</div>}
        </div>
        {onClose ? <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><Icon n="close" /></button> : <span style={{ width: 44 }} />}
      </header>
      <main className="rd-main flowmain">
        <h1 className="flowh" tabIndex={-1} ref={h}>{title}</h1>
        {children}
      </main>
      {footer && <div className="rd-footer">{footer}</div>}
      <Toasts />
    </div>
  )
}

export function Toasts() {
  const { toast } = useStore()
  return toast ? <div className="rd-toast" role="status">{toast}</div> : null
}

export function Announcer() {
  const { announce } = useStore()
  return <div className="sr-only" aria-live="polite" role="status">{announce}</div>
}

/* ------------------------------------------------------------------ small parts */

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useLayoutEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog ref={ref} className="rd-sheet" aria-labelledby={id} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose() }}>
      <div className="grab" aria-hidden="true" />
      <div className="sheethead"><h2 id={id}>{title}</h2><button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><Icon n="close" /></button></div>
      {open && children}
    </dialog>
  )
}

/** ⓘ: a longer explanation lives in a sheet, not on the screen. */
export function Info({ title, children, label }: { title: string; children: ReactNode; label?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="info-btn" onClick={() => setOpen(true)} aria-label={label ?? `About: ${title}`}><span aria-hidden="true">i</span></button>
      <Sheet open={open} onClose={() => setOpen(false)} title={title}>{children}</Sheet>
    </>
  )
}

export function Segments<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: { v: T; label: string; badge?: number }[]; label: string }) {
  return (
    <div className="rd-seg" role="tablist" aria-label={label} style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map((it) => (
        <button key={it.v} type="button" role="tab" aria-selected={value === it.v} onClick={() => onChange(it.v)}>
          {it.label}{!!it.badge && <span className="segdot" aria-label={`, ${it.badge} waiting`}>{it.badge}</span>}
        </button>
      ))}
    </div>
  )
}

/** Short lists: show `n`, then "Show more" adds `step` at a time. */
export function useMore<T>(list: T[], n = 5, step = n) {
  const [k, setK] = useState(n)
  const more = list.length > k ? <button type="button" className="more-btn" onClick={() => setK(k + step)}>Show more <span className="muted">({list.length - k} more)</span></button> : null
  return [list.slice(0, k), more] as const
}

export function Disclaimer() {
  return <p className="rd-disc">General information, not advice. Prices are made up for practice.</p>
}

export function Avatar({ size = 40, onClick, label }: { size?: number; onClick?: () => void; label?: string }) {
  const inner = <span className="rd-av" style={{ width: size, height: size, fontSize: size * 0.55, background: TEEN.avatarBg }} aria-hidden="true">{TEEN.avatar}</span>
  return onClick ? <button type="button" className="av-btn" onClick={onClick} aria-label={label}>{inner}</button> : inner
}
export function ParentAvatar({ onClick }: { onClick: () => void }) {
  return <button type="button" className="av-btn" onClick={onClick} aria-label="Account menu"><span className="rd-av parent" aria-hidden="true">A</span></button>
}

export function Ring({ value, max, size = 64, stroke = 7, label, children }: { value: number; max: number; size?: number; stroke?: number; label?: string; children?: ReactNode }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r
  const p = Math.max(0, Math.min(1, value / max))
  return (
    <div className="ring" style={{ width: size, height: size }} role="img" aria-label={label ?? `${value} of ${max}`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--ring-bg)" strokeWidth={stroke} />
        <circle className="ring-fill" cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--ring)" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - p)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <div className="ring-in" aria-hidden="true">{children}</div>
    </div>
  )
}

export function Coin({ n }: { n: number }) {
  return <span className="coin" role="img" aria-label={`${n} credits`}><span aria-hidden="true">{n}</span></span>
}

export function Garden({ progress, small, label }: { progress: number; small?: boolean; label: string }) {
  const svg = useMemo(() => gardenSVG(GARDEN, WEATHER.weather, progress, new Set(), small ? 'gs' : 'gl', { live: !small }), [progress, small])
  return <svg className={`garden ${small ? 'small' : ''}`} viewBox={small ? '0 110 400 190' : '0 0 400 300'} role="img" aria-label={label} dangerouslySetInnerHTML={{ __html: svg }} />
}
export function PlantArt({ c, st = 6, size = 56 }: { c: string; st?: number; size?: number }) {
  return <svg width={size} height={size} viewBox="-42 -114 84 122" aria-hidden="true" dangerouslySetInnerHTML={{ __html: plantArt(c, st) }} />
}

export function Spark({ values, up }: { values: number[]; up?: boolean }) {
  if (values.length < 2) return null
  const lo = Math.min(...values), hi = Math.max(...values), w = 64, h = 24
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${((i * w) / (values.length - 1)).toFixed(1)} ${(h - 2 - ((v - lo) / (hi - lo || 1)) * (h - 4)).toFixed(1)}`).join('')
  const isUp = up ?? values[values.length - 1] >= values[0]
  return <svg className="spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true"><path d={d} fill="none" stroke={isUp ? 'var(--up)' : 'var(--down)'} strokeWidth="2" strokeLinejoin="round" /></svg>
}

export function MixBar({ parts }: { parts: { cat: string; value: number }[] }) {
  const total = parts.reduce((a, p) => a + p.value, 0) || 1
  return (
    <div>
      <div className="mixbar" role="img" aria-label={`Mix: ${parts.map((p) => `${cat(p.cat).title} ${Math.round((p.value / total) * 100)}%`).join(', ')}`}>
        {parts.map((p) => <span key={p.cat} style={{ width: `${(p.value / total) * 100}%`, background: FLORA[p.cat].col }} />)}
      </div>
      <ul className="mixkey" aria-hidden="true">
        {parts.map((p) => <li key={p.cat}><i style={{ background: FLORA[p.cat].col }} />{cat(p.cat).title} {Math.round((p.value / total) * 100)}%</li>)}
      </ul>
    </div>
  )
}

/* ------------------------------------------------------------------ time-scaled chart (Stage 9 accuracy) */

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dms = (d: string) => Date.parse(`${d}T00:00:00Z`)
/**
 * x is placed by date (a real time scale), so a quiet month takes as much room as a busy one.
 * Month labels sit on the 1st of each month, evenly spaced, and are written left to right in the
 * DOM so a screen reader reads "Oct, Nov, Dec".
 */
export function TimeChart({ data, series, summary, height = 160, unit = '$' }: {
  data: ({ date: string } & Record<string, number | string>)[]; series: { key: string; colour: string; fill?: string; dash?: boolean; step?: boolean }[]; summary: string; height?: number; unit?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(340)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    setW(el.clientWidth || 340)
    const ro = new ResizeObserver(() => setW(el.clientWidth || 340))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  if (data.length === 0) return null
  const H = height, L = 40, Rr = 10, T = 10, B = 22
  const t0 = dms(data[0].date), t1 = Math.max(dms(data[data.length - 1].date), t0 + 86400000)
  const vals = data.flatMap((d) => series.map((s) => Number(d[s.key]) || 0))
  const lo0 = Math.min(...vals), hi0 = Math.max(...vals)
  const zeroBase = series.some((s) => s.step)
  // Round axis numbers: lo, lo + step, lo + 2 steps, with step 1, 2, 2.5 or 5 × 10^k, covering every point.
  const top0 = hi0 * 1.02, span = Math.max((zeroBase ? top0 : top0 - lo0) / 2, 0.5)
  const mag = 10 ** Math.floor(Math.log10(span))
  let step = 0, lo = 0
  for (let k = 0; k < 12 && !step; k++) {
    const m = [1, 2, 2.5, 5][k % 4] * mag * 10 ** Math.floor(k / 4)
    const l = zeroBase ? 0 : Math.floor(lo0 / m) * m
    if (m >= span * 0.9 && l + 2 * m >= top0) { step = m; lo = l }
  }
  if (!step) { step = span; lo = 0 }
  const hi = lo + 2 * step
  const x = (d: string) => L + ((dms(d) - t0) / (t1 - t0)) * (w - L - Rr)
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B)
  // month ticks on the 1st, thinned evenly if crowded
  const ticks: { d: string; t: string }[] = []
  const s0 = new Date(t0)
  for (let m = new Date(Date.UTC(s0.getUTCFullYear(), s0.getUTCMonth() + 1, 1)); m.getTime() <= t1; m = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1))) {
    ticks.push({ d: m.toISOString().slice(0, 10), t: m.getUTCMonth() === 0 ? `${MON[0]} ’${String(m.getUTCFullYear()).slice(2)}` : MON[m.getUTCMonth()] })
  }
  const every = Math.max(1, Math.ceil(ticks.length / Math.floor((w - L) / 52)))
  const shown = ticks.filter((_, i) => i % every === 0)
  const fmtAx = (v: number) => `${unit}${v >= 1000 ? `${(v / 1000).toFixed(v % 1000 ? 1 : 0)}k` : Math.round(v)}`
  return (
    <div className="tchart" ref={ref} style={{ height: H }}>
      <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} role="img" aria-label={summary}>
        <g fontSize="12" fill="#5b6b64">
          {[lo, (lo + hi) / 2, hi].map((v, k) => <g key={k}><line x1={L} x2={w - Rr} y1={y(v)} y2={y(v)} stroke="#e8eeea" /><text x={L - 6} y={y(v) + 4} textAnchor="end">{fmtAx(v)}</text></g>)}
          {shown.map((t) => <text key={t.d} x={Math.min(Math.max(x(t.d), L + 12), w - Rr - 14)} y={H - 5} textAnchor="middle">{t.t}</text>)}
        </g>
        {series.map((s) => {
          let p: string
          if (s.step) { p = `M${x(data[0].date)} ${y(Number(data[0][s.key]))}`; data.forEach((d, i) => { if (i) p += `H${x(d.date).toFixed(1)}V${y(Number(d[s.key])).toFixed(1)}` }) }
          else p = data.map((d, i) => `${i ? 'L' : 'M'}${x(d.date).toFixed(1)} ${y(Number(d[s.key])).toFixed(1)}`).join('')
          const last = data[data.length - 1]
          return (
            <g key={s.key}>
              {s.fill && <path d={`${p}L${x(last.date)} ${y(lo)}L${x(data[0].date)} ${y(lo)}Z`} fill={s.fill} />}
              <path d={p} fill="none" stroke={s.colour} strokeWidth={s.dash ? 1.6 : 2.4} strokeDasharray={s.dash ? '4 3' : undefined} strokeLinejoin="round" />
              {!s.dash && <circle cx={x(last.date)} cy={y(Number(last[s.key]))} r="3.5" fill={s.colour} />}
            </g>
          )
        })}
      </svg>
    </div>
  )
}

export function RangeChips({ value, onChange, items }: { value: string; onChange: (v: string) => void; items: string[] }) {
  return (
    <div className="range" role="group" aria-label="Chart range">
      {items.map((r) => <button key={r} type="button" aria-pressed={value === r} onClick={() => onChange(r)}>{r}</button>)}
    </div>
  )
}
export function sliceRange<T extends { date: string }>(d: T[], r: string): T[] {
  const days = r === '1M' ? 31 : r === '3M' ? 92 : r === '6M' ? 183 : r === '1Y' ? 366 : 1e5
  const end = dms(d[d.length - 1].date)
  return d.filter((p) => dms(p.date) >= end - days * 86400000)
}
