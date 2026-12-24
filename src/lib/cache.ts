// Stage 8: a small in-memory cache so moving between screens doesn't fetch the same thing again.
//
// - reference data (topics, modules, ETFs, categories, settings) is fetched once per app start;
// - screen data (charts, journey, a fund's prices…) is kept by a key that already contains what it
//   depends on (teen, range, the orders or ledger it was built from). When that data changes,
//   the key changes and the screen fetches once; going back to a screen shows it straight away.
// The cache lives in memory only and is cleared when the signed-in user changes.
import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { errorText } from './api'
import type { Etf, EtfCategory } from './invest'
import type { Module, Topic } from './familyData'

const MAX = 120
const store = new Map<string, unknown>()
const inflight = new Map<string, Promise<unknown>>()
// Goes up whenever the cache is emptied. A fetch that started before then may carry data from
// before a save, so its answer is not kept and the screen fetches again.
let gen = 0

export function clearCache() {
  gen++
  store.clear()
  inflight.clear()
}

function remember(key: string, v: unknown) {
  store.delete(key)
  store.set(key, v)
  while (store.size > MAX) store.delete(store.keys().next().value as string)
}

/** The app came back after a while or went back online: screens fetch again when next shown. */
export function bumpLive() {
  gen++
  store.clear()
  inflight.clear()
  retryFailed()
}

/** Screens whose fetch failed: "Try again" and coming back online run them again. */
const failed = new Set<() => void>()
export function retryFailed() {
  for (const again of [...failed]) again()
}

/** Fetch once per key (shared between screens and in-flight calls). */
export function cached<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  if (store.has(key)) return Promise.resolve(store.get(key) as T)
  const running = inflight.get(key)
  if (running) return running as Promise<T>
  const started = gen
  const p: Promise<T> = fetcher()
    .then((v) => { if (started === gen) remember(key, v); return v })
    .finally(() => { if (inflight.get(key) === p) inflight.delete(key) })
  inflight.set(key, p)
  return p
}

/**
 * Data for a screen, by key. `data` is the newest value we have: for the current key once it has
 * loaded (`fresh`), otherwise the last key's value (so a chart doesn't blink while a range loads).
 */
export function useCached<T>(key: string | null, fetcher: () => Promise<T>): { data: T | undefined; fresh: boolean; error: string } {
  const [, force] = useState(0)
  const [retry, setRetry] = useState(0)
  const [error, setError] = useState('')
  const last = useRef<T | undefined>(undefined)
  const f = useRef(fetcher)
  f.current = fetcher
  const hit = key != null && store.has(key)
  useEffect(() => {
    if (key == null || store.has(key)) return
    let live = true
    const again = () => { failed.delete(again); setError(''); setRetry((x) => x + 1) }
    const started = gen
    cached(key, () => f.current()).then(
      () => {
        if (!live) return
        // The cache was emptied while this was loading (e.g. right after a save): fetch again.
        if (!store.has(key) && started !== gen) { setRetry((x) => x + 1); return }
        setError(''); force((x) => x + 1)
      },
      (e: unknown) => {
        if (!live) return
        setError(errorText(e as { message?: string }))
        failed.add(again)
      },
    )
    return () => { live = false; failed.delete(again) }
  }, [key, retry])
  if (hit) last.current = store.get(key!) as T
  return { data: hit ? (store.get(key!) as T) : last.current, fresh: hit, error }
}

/** Throw Supabase errors so `cached` doesn't keep a failed result. */
export async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw error
  return data as T
}

export interface Reference { topics: Topic[]; modules: Module[]; etfs: Etf[]; cats: EtfCategory[]; minPerEtf: number }

let ref: Promise<Reference> | null = null
/** Topics, modules, the ETF list, categories and settings: once per app start. */
export function loadReference(): Promise<Reference> {
  ref ??= rpc<{ topics: Topic[]; modules: Module[]; etfs: Etf[]; cats: EtfCategory[]; settings: Record<string, unknown> }>('reference_data')
    .then((r) => ({
      topics: r.topics,
      modules: r.modules,
      etfs: r.etfs.map((e) => ({ ...e, fee: Number(e.fee) })),
      cats: r.cats,
      minPerEtf: Number(r.settings.min_per_etf ?? 50),
    }))
    .catch((e) => { ref = null; throw e })
  return ref
}

/** One ETF's whole price history (for charts), oldest first. Up to 1000 trading days per call. */
export async function priceHistory(code: string): Promise<{ date: string; price: number }[]> {
  const { data, error } = await supabase.from('prices').select('date, price').eq('etf_code', code).order('date', { ascending: false }).limit(1000)
  if (error) throw error
  return (data ?? []).reverse().map((p) => ({ date: p.date as string, price: Number(p.price) }))
}
