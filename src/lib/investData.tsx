import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { supabase } from './supabase'
import { useAuth } from './auth'
import { useFamily } from './familyData'
import { errorText } from './api'
import type { Etf, EtfCategory, Holding, Market, Milestone, Order, OrderLine, Plan, PricePoint, Wallet } from './invest'

/** One ETF line the parent is putting together before confirming. */
export interface BasketLine { etf_code: string; amount: string }

interface InvestData {
  loading: boolean
  error: string
  etfs: Etf[]
  cats: EtfCategory[]
  /** Last ~6 weeks of prices per ETF, oldest first (sparklines, "1M" change, current price). */
  recent: Record<string, PricePoint[]>
  minPerEtf: number
  walletMax: number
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

function isoDaysAgo(n: number) {
  const d = new Date(Date.now() - n * 86400000)
  return d.toISOString().slice(0, 10)
}

/** Investing data for the signed-in family (parent: everything; teen: what RLS allows), kept live. */
export function InvestProvider({ children }: { children: ReactNode }) {
  const { session, role, familyId } = useAuth()
  const userId = session?.user.id ?? ''
  const token = session?.access_token ?? ''
  const [state, setState] = useState<Omit<InvestData, 'reload' | 'teenId' | 'setTeenId' | 'basket' | 'setBasket'>>({
    loading: true, error: '', etfs: [], cats: [], recent: {}, minPerEtf: 50, walletMax: 5000,
    market: { open: false, nextOpen: Date.now(), closesAt: null, offset: 0 },
    wallets: {}, plans: [], orders: [], milestones: [], holdings: [],
  })
  const staticLoaded = useRef<{ etfs: Etf[]; cats: EtfCategory[]; min: number; max: number } | null>(null)

  const load = useCallback(async () => {
    const t0 = Date.now()
    if (!staticLoaded.current) {
      const [etfs, cats, settings] = await Promise.all([
        supabase.from('etfs').select('code, name, short_name, category, fee, risk, description').order('code'),
        supabase.from('etf_categories').select('code, title, purpose, moves, sort_order').order('sort_order'),
        supabase.from('app_settings').select('key, value'),
      ])
      const err = etfs.error ?? cats.error ?? settings.error
      if (err) { setState((s) => ({ ...s, loading: false, error: errorText(err) })); return }
      const set = Object.fromEntries((settings.data ?? []).map((r) => [r.key, Number(r.value)]))
      staticLoaded.current = {
        etfs: (etfs.data ?? []).map((e) => ({ ...e, fee: num(e.fee) })) as Etf[],
        cats: (cats.data ?? []) as EtfCategory[],
        min: set.min_per_etf ?? 50,
        max: set.practice_wallet_max ?? 5000,
      }
    }
    const [mkt, prices, wallets, plans, orders, lines, miles, holdings] = await Promise.all([
      supabase.rpc('market_status'),
      supabase.from('prices').select('etf_code, date, price').gte('date', isoDaysAgo(45)).order('date').limit(2000),
      supabase.from('wallets').select('teen_id, free_cash, steady_cash'),
      supabase.from('plans').select('teen_id, kind, etf_split, amount, frequency, auto_amount, next_due, perk, active'),
      supabase.from('orders').select('id, teen_id, kind, amount, status, placed_at, filled_at, cancelled_at, milestone_level').order('placed_at', { ascending: false }).limit(200),
      supabase.from('order_lines').select('order_id, etf_code, amount, units, price').limit(2000),
      supabase.from('milestones').select('id, teen_id, level, amount, credits_total, perk, reached_at, approved_at, order_id').order('level'),
      supabase.from('holdings').select('teen_id, etf_code, units, invested, price, value'),
    ])
    const err = mkt.error ?? prices.error ?? wallets.error ?? plans.error ?? orders.error ?? lines.error ?? miles.error ?? holdings.error
    if (err) { setState((s) => ({ ...s, loading: false, error: errorText(err) })); return }

    const m = mkt.data as { now: string; open: boolean; next_open: string; closes_at: string | null }
    const serverNow = new Date(m.now).getTime()
    const offset = serverNow - (t0 + Date.now()) / 2

    const recent: Record<string, PricePoint[]> = {}
    for (const p of prices.data ?? []) (recent[p.etf_code] ??= []).push({ date: p.date, price: num(p.price) })
    const byOrder: Record<string, OrderLine[]> = {}
    for (const l of lines.data ?? []) {
      (byOrder[l.order_id] ??= []).push({ ...l, amount: num(l.amount), units: l.units == null ? null : num(l.units), price: l.price == null ? null : num(l.price) })
    }
    const s = staticLoaded.current
    setState({
      loading: false,
      error: '',
      etfs: s.etfs,
      cats: s.cats,
      minPerEtf: s.min,
      walletMax: s.max,
      recent,
      market: { open: m.open, nextOpen: new Date(m.next_open).getTime(), closesAt: m.closes_at ? new Date(m.closes_at).getTime() : null, offset },
      wallets: Object.fromEntries((wallets.data ?? []).map((w) => [w.teen_id, { teen_id: w.teen_id, free_cash: num(w.free_cash), steady_cash: num(w.steady_cash) }])),
      plans: (plans.data ?? []).map((p) => ({ ...p, amount: num(p.amount), auto_amount: p.auto_amount == null ? null : num(p.auto_amount) })) as Plan[],
      orders: (orders.data ?? []).map((o) => ({ ...o, amount: num(o.amount), lines: (byOrder[o.id] ?? []).sort((a, b) => a.etf_code.localeCompare(b.etf_code)) })) as Order[],
      milestones: (miles.data ?? []).map((x) => ({ ...x, amount: num(x.amount) })) as Milestone[],
      holdings: (holdings.data ?? []).map((h) => ({ teen_id: h.teen_id, etf_code: h.etf_code, units: num(h.units), invested: num(h.invested), price: num(h.price), value: num(h.value) })),
    })
  }, [])

  const timer = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (!familyId || !role || !token) return
    load()
    supabase.realtime.setAuth(token)
    const schedule = () => {
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(load, 150)
    }
    let channel = supabase.channel(`invest:${familyId}:${userId}`)
    for (const table of TABLES) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `family_id=eq.${familyId}` }, schedule)
    }
    channel.subscribe()
    const onVisible = () => { if (document.visibilityState === 'visible') schedule() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', schedule)
    const safety = window.setInterval(schedule, 60000)
    return () => {
      window.clearTimeout(timer.current)
      window.clearInterval(safety)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', schedule)
      supabase.removeChannel(channel)
    }
  }, [familyId, role, userId, token, load])

  // A teen's "show real values" switch changes what RLS lets them read: fetch again.
  const { teens } = useFamily()
  const realKey = teens.map((t) => `${t.id}:${t.show_real_values}`).join('|')
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    void load()
  }, [realKey, load])

  // When the market opens or closes, refresh so waiting orders show as filled.
  useEffect(() => {
    const edge = state.market.open ? state.market.closesAt : state.market.nextOpen
    if (!edge) return
    const wait = edge - (Date.now() + state.market.offset) + 20000 // the job runs each minute
    if (wait < 0 || wait > 7 * 86400000) return
    const t = window.setTimeout(load, wait)
    return () => window.clearTimeout(t)
  }, [state.market, load])

  const [chosenTeen, setTeenId] = useState('')
  // The Invest tab's teen: the one chosen, else the first teen (so a page opened directly still works).
  const teenId = chosenTeen && teens.some((t) => t.id === chosenTeen) ? chosenTeen : teens[0]?.id ?? ''
  const basketKey = `basket:${userId}:${teenId}`
  const [basket, setBasketState] = useState<BasketLine[]>([])
  useEffect(() => {
    try { setBasketState(JSON.parse(sessionStorage.getItem(basketKey) ?? '[]')) } catch { setBasketState([]) }
  }, [basketKey])
  const setBasket = useCallback((b: BasketLine[] | ((b: BasketLine[]) => BasketLine[])) => {
    setBasketState((old) => {
      const next = typeof b === 'function' ? b(old) : b
      try { sessionStorage.setItem(basketKey, JSON.stringify(next)) } catch { /* private mode */ }
      return next
    })
  }, [basketKey])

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
