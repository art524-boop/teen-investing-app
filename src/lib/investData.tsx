import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { firstScreenDone, liveChannel, supabase } from './supabase'
import { useAuth } from './auth'
import { useFamily } from './familyData'
import { errorText } from './api'
import { loadReference } from './cache'
import type { Etf, EtfCategory, Holding, Market, Milestone, Order, OrderLine, Plan, Quote, Wallet } from './invest'

/** One ETF line the parent is putting together before confirming. */
export interface BasketLine { etf_code: string; amount: string }

interface InvestData {
  loading: boolean
  error: string
  etfs: Etf[]
  cats: EtfCategory[]
  /** Latest price per ETF with its rolling 1-month change and a sparkline (one row per ETF). */
  quotes: Record<string, Quote>
  minPerEtf: number
  market: Market
  wallets: Record<string, Wallet>
  plans: Plan[]
  orders: Order[]
  milestones: Milestone[]
  holdings: Holding[]
  reload: () => Promise<void>
  /** Parent: which teen the Invest tab is working on, and their order basket. */
  teenId: string
  setTeenId: (id: string) => void
  basket: BasketLine[]
  setBasket: (b: BasketLine[] | ((b: BasketLine[]) => BasketLine[])) => void
}

const Ctx = createContext<InvestData | null>(null)
const TABLES = ['wallets', 'plans', 'orders', 'order_lines', 'milestones'] as const
const num = (v: unknown) => (v == null ? 0 : Number(v))


function readText(k: string) {
  try { return sessionStorage.getItem(k) ?? '' } catch { return '' }
}
function readBasket(k: string): BasketLine[] {
  try { const v = JSON.parse(sessionStorage.getItem(k) ?? '[]'); return Array.isArray(v) ? v : [] } catch { return [] }
}
function writeBasket(k: string, v: BasketLine[]) {
  try { if (v.length) sessionStorage.setItem(k, JSON.stringify(v)); else sessionStorage.removeItem(k) } catch { /* private mode */ }
}

/** Investing data for the signed-in family (parent: everything; teen: what RLS allows), kept live. */
export function InvestProvider({ children }: { children: ReactNode }) {
  const { session, role, familyId } = useAuth()
  const userId = session?.user.id ?? ''
  const [state, setState] = useState<Omit<InvestData, 'reload' | 'teenId' | 'setTeenId' | 'basket' | 'setBasket'>>({
    loading: true, error: '', etfs: [], cats: [], quotes: {}, minPerEtf: 50,
    market: { open: false, nextOpen: Date.now(), closesAt: null, offset: 0 },
    wallets: {}, plans: [], orders: [], milestones: [], holdings: [],
  })
  const load = useCallback(async () => {
    const t0 = Date.now()
    // One call for the family's investing data (invest_snapshot) plus the reference data,
    // which is fetched once per app start and shared with the family provider.
    const [ref, snap] = await Promise.all([
      loadReference().then((r) => ({ r, e: null }), (e: unknown) => ({ r: null, e })),
      supabase.rpc('invest_snapshot'),
    ])
    const err = snap.error ?? (ref.e as { message?: string } | null)
    if (err || !ref.r || !snap.data) { setState((s) => ({ ...s, loading: false, error: errorText(err ?? { message: 'Could not load.' }) })); return }
    const d = snap.data as {
      market: { now: string; open: boolean; next_open: string; closes_at: string | null }
      quotes: { etf_code: string; date: string; price: unknown; m1_pct: unknown; y1_pct: unknown; spark: unknown[] | null }[]
      wallets: { teen_id: string; free_cash: unknown; steady_cash: unknown }[]
      plans: (Omit<Plan, 'amount' | 'auto_amount'> & { amount: unknown; auto_amount: unknown })[]
      orders: (Omit<Order, 'amount' | 'lines'> & { amount: unknown; lines: { order_id: string; etf_code: string; amount: unknown; units: unknown; price: unknown }[] })[]
      milestones: (Omit<Milestone, 'amount'> & { amount: unknown })[]
      holdings: { teen_id: string; etf_code: string; units: unknown; invested: unknown; price: unknown; value: unknown }[]
    }
    const m = d.market
    const serverNow = new Date(m.now).getTime()
    const offset = serverNow - (t0 + Date.now()) / 2

    const quotes: Record<string, Quote> = {}
    for (const q of d.quotes) {
      quotes[q.etf_code] = { etf_code: q.etf_code, date: q.date, price: num(q.price), m1Pct: q.m1_pct == null ? null : num(q.m1_pct), y1Pct: q.y1_pct == null ? null : num(q.y1_pct), spark: (q.spark ?? []).map(num) }
    }
    const r = ref.r
    setState({
      loading: false,
      error: '',
      etfs: r.etfs,
      cats: r.cats,
      minPerEtf: r.minPerEtf,
      quotes,
      market: { open: m.open, nextOpen: new Date(m.next_open).getTime(), closesAt: m.closes_at ? new Date(m.closes_at).getTime() : null, offset },
      wallets: Object.fromEntries(d.wallets.map((w) => [w.teen_id, { teen_id: w.teen_id, free_cash: num(w.free_cash), steady_cash: num(w.steady_cash) }])),
      plans: d.plans.map((p) => ({ ...p, amount: num(p.amount), auto_amount: p.auto_amount == null ? null : num(p.auto_amount) })) as Plan[],
      orders: d.orders.map((o) => ({
        ...o, amount: num(o.amount),
        lines: o.lines.map((l): OrderLine => ({ ...l, amount: num(l.amount), units: l.units == null ? null : num(l.units), price: l.price == null ? null : num(l.price) })),
      })) as Order[],
      milestones: d.milestones.map((x) => ({ ...x, amount: num(x.amount) })) as Milestone[],
      holdings: d.holdings.map((h) => ({ teen_id: h.teen_id, etf_code: h.etf_code, units: num(h.units), invested: num(h.invested), price: num(h.price), value: num(h.value) })),
    })
  }, [])

  // Live sync: a change to the family's investing rows refetches the snapshot once (debounced),
  // because holdings and values are worked out on the server.
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (!familyId || !role || !userId) return
    void load().finally(firstScreenDone)
    const schedule = () => {
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(load, 150)
    }
    // Catch up once each time the live connection is ready, the first time included: a change
    // made after the first load read the data but before the connection was listening would
    // otherwise never arrive.
    const stop = liveChannel(`invest:${familyId}:${userId}`, (channel) => {
      for (const table of TABLES) {
        channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `family_id=eq.${familyId}` }, schedule)
      }
      channel.subscribe((status) => { if (status === 'SUBSCRIBED') schedule() })
    })
    let hiddenAt = 0
    const onVisible = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now()
      else if (hiddenAt && Date.now() - hiddenAt > 30000) schedule()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', schedule)
    return () => {
      window.clearTimeout(timer.current)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', schedule)
      stop()
    }
  }, [familyId, role, userId, load])

  const { teens } = useFamily()

  // When the market opens or closes, refresh so waiting orders show as filled.
  useEffect(() => {
    const edge = state.market.open ? state.market.closesAt : state.market.nextOpen
    if (!edge) return
    const wait = edge - (Date.now() + state.market.offset) + 20000 // the job runs each minute
    if (wait < 0 || wait > 7 * 86400000) return
    const t = window.setTimeout(load, wait)
    return () => window.clearTimeout(t)
  }, [state.market, load])

  // The Invest tab's teen: the one chosen (kept for this tab, so a reload keeps it), else the first
  // teen (so a page opened directly still works).
  const chosenKey = `investTeen:${userId}`
  const [chosen, setChosen] = useState<{ key: string; id: string }>({ key: '', id: '' })
  const chosenTeen = chosen.key === chosenKey ? chosen.id : readText(chosenKey)
  const setTeenId = useCallback((id: string) => {
    setChosen({ key: chosenKey, id })
    try { sessionStorage.setItem(chosenKey, id) } catch { /* private mode */ }
  }, [chosenKey])
  const teenId = chosenTeen && teens.some((t) => t.id === chosenTeen) ? chosenTeen : teens[0]?.id ?? ''

  // The order basket, kept per teen for this tab. Until the family has loaded the teen isn't known:
  // then the basket is held as it is (a fund picked meanwhile is kept and given to the teen once
  // known), never swapped for another teen's or emptied.
  const basketKey = userId && teens.length ? `basket:${userId}:${teenId}` : ''
  const pendingKey = `basket:${userId}:pending`
  const [held, setHeld] = useState<{ key: string; lines: BasketLine[] }>({ key: '', lines: [] })
  const resolve = (k: string) => { const p = readBasket(pendingKey); return p.length ? p : readBasket(k) }
  const basket = !basketKey
    ? (held.lines.length || held.key ? held.lines : readBasket(pendingKey))
    : held.key === basketKey ? held.lines : resolve(basketKey)
  const now = useRef({ basket, basketKey, pendingKey })
  now.current = { basket, basketKey, pendingKey }
  useLayoutEffect(() => {
    if (!basketKey || held.key === basketKey) return
    const lines = resolve(basketKey)
    writeBasket(basketKey, lines)
    writeBasket(pendingKey, [])
    setHeld({ key: basketKey, lines })
  }, [basketKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const setBasket = useCallback((b: BasketLine[] | ((b: BasketLine[]) => BasketLine[])) => {
    const { basket: cur, basketKey: k, pendingKey: pk } = now.current
    const next = typeof b === 'function' ? b(cur) : b
    writeBasket(k || pk, next)
    now.current = { ...now.current, basket: next }
    setHeld({ key: k, lines: next })
  }, [])

  return (
    <Ctx.Provider value={{ ...state, reload: load, teenId, setTeenId, basket, setBasket }}>
      {children}
    </Ctx.Provider>
  )
}

export function useInvest(): InvestData {
  const v = useContext(Ctx)
  if (!v) throw new Error('useInvest needs InvestProvider')
  return v
}

/** Re-render every second (countdowns). */
export function useTick(ms = 1000) {
  const [, set] = useState(0)
  useEffect(() => {
    const t = window.setInterval(() => set((x) => x + 1), ms)
    return () => window.clearInterval(t)
  }, [ms])
}
