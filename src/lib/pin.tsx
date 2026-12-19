// Stage 13 Part F: the parent PIN on this phone.
// - After a full log-in (email, password, authenticator code) the parent sets a 6-digit PIN here.
// - Opening the parent side after the app was closed, or after 5 minutes idle, asks for the PIN.
// - Money, approvals and settings ask for it again if it wasn't entered in the last 5 minutes: the
//   server refuses those calls without a recent unlock (hint "pin_required"); the request is sent
//   again once the PIN is entered (see onPinRequired in supabase.ts).
// The feature is off (nothing shown) until the server has PARENT_PIN_SECRET, and in the demo.
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { callFn, ApiError, errorText } from './api'
import { onPinRequired, supabase } from './supabase'
import { useAuth } from './auth'
import { useFamily } from './familyData'
import { PinInput } from '../components/ui'
import { useTour } from '../tour/store'
import { Sheet } from '../components/rd'
import { APP_NAME } from './app'

const IDLE_MS = 5 * 60_000
const DISMISS_MS = 7 * 24 * 3600_000

export function pinDevice(): string {
  try {
    let id = localStorage.getItem('parentPinDevice')
    if (!id || !/^[A-Za-z0-9_-]{16,64}$/.test(id)) {
      id = crypto.randomUUID().replace(/-/g, '')
      localStorage.setItem('parentPinDevice', id)
    }
    return id
  } catch { return '' }
}

const ss = {
  get: (k: string) => { try { return sessionStorage.getItem(k) } catch { return null } },
  set: (k: string, v: string) => { try { sessionStorage.setItem(k, v) } catch { /* private mode */ } },
  del: (k: string) => { try { sessionStorage.removeItem(k) } catch { /* private mode */ } },
}
const ls = {
  get: (k: string) => { try { return localStorage.getItem(k) } catch { return null } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } },
}

/** Same rules as the server: one digit, straight runs, repeated pairs/triples, or a date. */
export function easyPin(pin: string): boolean {
  if (/^(\d)\1{5}$/.test(pin)) return true
  if ('01234567890123'.includes(pin) || '98765432109876'.includes(pin)) return true
  if (/^(\d\d)\1\1$/.test(pin) || /^(\d\d\d)\1$/.test(pin)) return true
  const n = (a: number, b: number) => Number(pin.slice(a, b))
  const day = (d: number) => d >= 1 && d <= 31, mon = (m: number) => m >= 1 && m <= 12
  return (day(n(0, 2)) && mon(n(2, 4))) || (mon(n(0, 2)) && day(n(2, 4))) || (mon(n(2, 4)) && day(n(4, 6)))
}

/** Authenticator code entered in the last 10 minutes (from the sign-in token). */
function freshLogin(token: string | undefined): boolean {
  try {
    const p = JSON.parse(atob(token!.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { amr?: { method: string; timestamp: number }[] }
    const t = Math.max(0, ...(p.amr ?? []).filter((a) => a.method === 'totp' || a.method === 'mfa/totp').map((a) => a.timestamp))
    return Date.now() / 1000 - t < 600
  } catch { return false }
}

interface Status { enabled: boolean; has_pin: boolean; disabled: boolean }
interface PinCtx {
  status: Status | null
  lock: () => Promise<void>
  refresh: () => Promise<void>
  /** Ask for the PIN now (true = unlocked). Resolves true at once if no PIN is in use. */
  ask: () => Promise<boolean>
}
const Ctx = createContext<PinCtx>({ status: null, lock: async () => {}, refresh: async () => {}, ask: async () => true })
export const usePin = () => useContext(Ctx)

/** Wraps the parent area. */
export function PinGate({ children }: { children: ReactNode }) {
  const { session } = useAuth()
  const fam = useFamily()
  const uid = session?.user.id ?? ''
  const okKey = `pin-ok:${uid}`
  const [status, setStatus] = useState<Status | null>(null)
  const [locked, setLocked] = useState(false)
  const [setup, setSetup] = useState(false)
  const [asking, setAsking] = useState<((ok: boolean) => void) | null>(null)
  const lastActive = useRef(Number(ss.get(`pin-active:${uid}`) ?? 0) || Date.now())
  const tour = useTour(uid)
  const offered = useRef<string | null>(null)

  const refresh = useCallback(async () => {
    const dev = pinDevice()
    if (!dev) { setStatus({ enabled: false, has_pin: false, disabled: false }); return }
    try { setStatus(await callFn<Status>('parent-pin', { action: 'status', device_id: dev })) }
    catch { setStatus((s) => s ?? { enabled: false, has_pin: false, disabled: false }) }
  }, [])
  useEffect(() => { if (uid) void refresh() }, [uid, refresh])

  const active = !!status?.enabled && !fam.isDemo && !fam.loading
  // Lock on open (this app session has not been unlocked) and offer to set a PIN after a full log-in.
  useEffect(() => {
    if (!active || !status) return
    const fresh = freshLogin(session?.access_token)
    if (status.has_pin) {
      if (!ss.get(okKey) && !fresh) setLocked(true)
      else ss.set(okKey, '1')
    } else if (status.disabled && !fresh) {
      setLocked(true) // switched off after 5 wrong tries: only a full log-in opens the parent side
    } else if (status.disabled) {
      if (fresh) setSetup(true)
    } else if (fresh && Date.now() - Number(ls.get(`pin-later:${uid}`) ?? 0) > DISMISS_MS) {
      // Decided once per log-in, so it never appears in the middle of something. A brand-new family
      // (no teen yet) meets the guided tour instead; they're offered the PIN at their next full log-in,
      // and can set it any time from Account → Parent PIN.
      const signIn = `${uid}:${session?.access_token ? (() => { try { return JSON.parse(atob(session.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).session_id } catch { return '' } })() : ''}`
      // Kept for the tab (not just this mount), so reloading the page doesn't bring the offer back mid-task.
      if (offered.current === signIn || ss.get('pin-offer') === signIn) return
      offered.current = signIn
      ss.set('pin-offer', signIn)
      if (fam.teens.length > 0 && tour?.status !== 'active') setSetup(true)
    }
  }, [active, status, okKey, uid, session?.access_token, fam.teens.length, tour?.status])

  // 5 minutes idle (or away from the app) locks it.
  useEffect(() => {
    if (!active || !status?.has_pin) return
    const touch = () => { lastActive.current = Date.now(); ss.set(`pin-active:${uid}`, String(lastActive.current)) }
    const check = () => { if (Date.now() - lastActive.current > IDLE_MS) { ss.del(okKey); setLocked(true) } }
    const vis = () => { if (document.visibilityState === 'visible') check(); else touch() }
    touch()
    const evs = ['pointerdown', 'keydown', 'scroll'] as const
    evs.forEach((e) => window.addEventListener(e, touch, { passive: true, capture: true }))
    document.addEventListener('visibilitychange', vis)
    const t = window.setInterval(check, 15_000)
    return () => { evs.forEach((e) => window.removeEventListener(e, touch, { capture: true })); document.removeEventListener('visibilitychange', vis); window.clearInterval(t) }
  }, [active, status?.has_pin, okKey, uid])

  const ask = useCallback(() => {
    if (!active || !status?.has_pin) return Promise.resolve(true)
    return new Promise<boolean>((resolve) => setAsking(() => resolve))
  }, [active, status?.has_pin])
  useEffect(() => {
    if (!active) { onPinRequired(null); return }
    // The server asks for a PIN: no PIN on this phone (it's set on another) → set one; else enter it.
    onPinRequired(() => (status?.has_pin ? ask() : new Promise<boolean>((resolve) => { setSetup(true); setAsking(() => resolve) })))
    return () => onPinRequired(null)
  }, [active, status?.has_pin, ask])

  const lock = useCallback(async () => {
    await supabase.rpc('lock_parent_side')
    ss.del(okKey)
    setLocked(true)
  }, [okKey])

  const unlocked = () => { ss.set(okKey, '1'); lastActive.current = Date.now(); setLocked(false) }
  const finishAsk = (ok: boolean) => { asking?.(ok); setAsking(null) }

  const value: PinCtx = { status: active ? status : status && { ...status, enabled: false }, lock, refresh, ask }
  if (active && locked) return <Ctx.Provider value={value}><PinLock onUnlocked={unlocked} off={!!status?.disabled && !status.has_pin} /></Ctx.Provider>
  if (active && setup) {
    return (
      <Ctx.Provider value={value}>
        <SetPinScreen
          onDone={() => { setSetup(false); ss.set(okKey, '1'); void refresh(); finishAsk(true) }}
          onLater={() => { ls.set(`pin-later:${uid}`, String(Date.now())); setSetup(false); finishAsk(false) }}
        />
      </Ctx.Provider>
    )
  }
  return (
    <Ctx.Provider value={value}>
      {children}
      <PinSheet open={!!asking && !setup} onDone={(ok) => { if (ok) unlocked(); finishAsk(ok) }} />
    </Ctx.Provider>
  )
}

/* ------------------------------------------------------------------ screens */

function usePinEntry(onOk: () => void, startOff = false) {
  const { signOut } = useAuth()
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [off, setOff] = useState(startOff)
  const submit = async (p = pin) => {
    if (p.length !== 6 || busy) return
    setBusy(true); setErr('')
    try {
      await callFn('parent-pin', { action: 'unlock', device_id: pinDevice(), pin: p })
      onOk()
    } catch (e) {
      setPin('')
      if (e instanceof ApiError && (e.code === 'pin_disabled' || e.code === 'no_pin')) setOff(true)
      setErr(errorText(e))
    } finally { setBusy(false) }
  }
  const forgot = () => void signOut('/parent/login?pin=forgot')
  return { pin, setPin: (v: string) => { setPin(v); setErr(''); if (v.length === 6) void submit(v) }, busy, err, off, submit, forgot, signOut }
}

/** Full-screen lock: shown when the parent side opens or after 5 minutes idle. */
export function PinLock({ onUnlocked, off = false }: { onUnlocked: () => void; off?: boolean }) {
  const e = usePinEntry(onUnlocked, off)
  const id = useId()
  const fam = useFamily()
  const h = useRef<HTMLHeadingElement>(null)
  useEffect(() => { h.current?.focus(); document.title = `Enter your PIN · ${APP_NAME}` }, [])
  return (
    <div className="rd-app parent flow pin-lock">
      <main className="rd-main flowmain" id="main">
        <div className="pin-lock-in">
          <span className="rd-av parent big" aria-hidden="true">{(fam.parentName || '?').slice(0, 1).toUpperCase()}</span>
          <h1 className="flowh" tabIndex={-1} ref={h}>Enter your PIN</h1>
          <p className="muted">The parent side is locked on this phone.</p>
          {e.off ? (
            <>
              <p className="err" role="alert" id="pin-off-msg">{e.err || 'The PIN was switched off after 5 wrong tries. Log in again with your password and authenticator code, then set a new PIN.'}</p>
              <button type="button" className="b pri wide" onClick={e.forgot}>Log in again</button>
            </>
          ) : (
            <form onSubmit={(ev) => { ev.preventDefault(); void e.submit() }}>
              <label className="fld" htmlFor={id}><span>Parent PIN (6 digits)</span></label>
              <PinInput id={id} value={e.pin} onChange={e.setPin} autoComplete="current-password" autoFocus describedBy={e.err ? `${id}-err` : undefined} invalid={!!e.err} />
              {e.err && <p className="err" id={`${id}-err`} role="alert">{e.err}</p>}
              <button type="submit" className="b pri wide" disabled={e.busy || e.pin.length !== 6}>{e.busy ? 'Checking…' : 'Unlock'}</button>
            </form>
          )}
          <button type="button" className="b link" onClick={e.forgot}>Forgot PIN? Log in again</button>
          <button type="button" className="b link" onClick={() => void e.signOut('/')}>Log out</button>
        </div>
      </main>
    </div>
  )
}

/** "Enter your PIN" before a money move or approval, when it wasn't entered in the last 5 minutes. */
function PinSheet({ open, onDone }: { open: boolean; onDone: (ok: boolean) => void }) {
  const e = usePinEntry(() => onDone(true))
  const id = useId()
  return (
    <Sheet open={open} onClose={() => onDone(false)} title="Enter your PIN">
      <p className="muted" style={{ marginTop: 0 }}>For money moves and approvals, we check it's you if the PIN wasn't entered in the last 5 minutes.</p>
      {e.off ? (
        <>
          <p className="err" role="alert">{e.err}</p>
          <button type="button" className="b pri wide" onClick={e.forgot}>Log in again</button>
        </>
      ) : (
        <form onSubmit={(ev) => { ev.preventDefault(); void e.submit() }}>
          <label className="fld" htmlFor={id}><span>Parent PIN (6 digits)</span></label>
          <PinInput id={id} value={e.pin} onChange={e.setPin} autoComplete="current-password" autoFocus describedBy={e.err ? `${id}-err` : undefined} invalid={!!e.err} />
          {e.err && <p className="err" id={`${id}-err`} role="alert">{e.err}</p>}
          <button type="submit" className="b pri wide" disabled={e.busy || e.pin.length !== 6}>{e.busy ? 'Checking…' : 'Continue'}</button>
          <button type="button" className="b link" onClick={e.forgot}>Forgot PIN? Log in again</button>
        </form>
      )}
    </Sheet>
  )
}

/** Choose a PIN (twice). Used after a full log-in and from Account → Parent PIN. */
export function SetPinForm({ onDone, onLater, laterLabel = 'Not now' }: { onDone: () => void; onLater?: () => void; laterLabel?: string }) {
  const [first, setFirst] = useState('')
  const [pin, setPin] = useState('')
  const [step, setStep] = useState<1 | 2>(1)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const id = useId()
  const next = () => {
    if (pin.length !== 6) return
    if (easyPin(pin)) { setErr('That PIN is too easy to guess (like 123456, 111111 or a date). Try a less obvious one.'); setPin(''); return }
    setFirst(pin); setPin(''); setErr(''); setStep(2)
  }
  const save = async () => {
    if (pin !== first) { setErr('Those PINs don’t match. Let’s start again.'); setPin(''); setFirst(''); setStep(1); return }
    setBusy(true); setErr('')
    try { await callFn('parent-pin', { action: 'set', device_id: pinDevice(), pin }); onDone() }
    catch (e) { setErr(errorText(e)); setPin(''); setFirst(''); setStep(1) }
    finally { setBusy(false) }
  }
  return (
    <form onSubmit={(ev) => { ev.preventDefault(); if (step === 1) next(); else void save() }}>
      <label className="fld" htmlFor={id}><span>{step === 1 ? 'New PIN (6 digits)' : 'Type it again'}</span></label>
      <PinInput key={step} id={id} value={pin} onChange={(v) => { setPin(v); setErr('') }} autoComplete="new-password" autoFocus describedBy={`${id}-tip${err ? ` ${id}-err` : ''}`} invalid={!!err} />
      <p className="hint" id={`${id}-tip`}>Don’t use the same PIN as your teen. Avoid dates and easy runs like 123456.</p>
      {err && <p className="err" id={`${id}-err`} role="alert">{err}</p>}
      <button type="submit" className="b pri wide" disabled={busy || pin.length !== 6}>{busy ? 'Saving…' : step === 1 ? 'Next' : 'Save PIN'}</button>
      {onLater && <button type="button" className="b link" onClick={onLater}>{laterLabel}</button>}
    </form>
  )
}

function SetPinScreen({ onDone, onLater }: { onDone: () => void; onLater: () => void }) {
  const h = useRef<HTMLHeadingElement>(null)
  useEffect(() => { h.current?.focus(); document.title = `Set a PIN · ${APP_NAME}` }, [])
  return (
    <div className="rd-app parent flow pin-lock">
      <main className="rd-main flowmain" id="main">
        <div className="pin-lock-in">
          <h1 className="flowh" tabIndex={-1} ref={h}>Set a PIN for this phone</h1>
          <p className="muted">Next time, open the parent side with a 6-digit PIN instead of your password and authenticator code. We’ll also ask for it before money moves and approvals.</p>
          <SetPinForm onDone={onDone} onLater={onLater} />
        </div>
      </main>
    </div>
  )
}
