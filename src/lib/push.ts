// Stage 13 Part E: web push on this phone. The server keeps the subscriptions (one per phone),
// the person's settings (which kinds are off, amounts on the lock screen) and sends the pushes.
import { callFn } from './api'
import { supabase } from './supabase'

export type PushKind = 'statement' | 'distribution' | 'support' | 'birthday' | 'task_done' | 'idea' | 'shoutout' | 'milestone' | 'weekly' | 'approved' | 'not_yet' | 'milestone_approved' | 'planted'

export const PARENT_KINDS: { kind: PushKind; label: string; hint: string }[] = [
  { kind: 'task_done', label: 'Task marked done', hint: 'When your teen marks a task as done.' },
  { kind: 'idea', label: 'Task ideas', hint: 'When your teen suggests a task.' },
  { kind: 'shoutout', label: 'Shout-outs', hint: 'When your teen sends a shout-out to approve.' },
  { kind: 'milestone', label: 'Milestone reached', hint: 'When your teen has the credits for one.' },
  { kind: 'weekly', label: 'Weekly summary', hint: 'Sunday at 6 pm: the week in short.' },
]
/** Money and security: these always appear in Alerts and by email. */
export const ALWAYS = 'Money in and out, orders, sales, PayTo agreements, bank account changes, sign-ins, PIN changes and closing an account.'
export const MONEY_KINDS: { kind: PushKind; label: string; hint: string }[] = [
  { kind: 'statement', label: 'Statements', hint: 'When a monthly statement or tax summary is ready.' },
  { kind: 'distribution', label: 'Payments from funds', hint: 'When a fund pays money into the account.' },
]
export const TEEN_KINDS: { kind: PushKind; label: string; hint: string }[] = [
  { kind: 'approved', label: 'Task approved', hint: 'When a task you did is approved.' },
  { kind: 'not_yet', label: '"Not yet"', hint: 'When a task needs another go, with the reason.' },
  { kind: 'milestone_approved', label: 'Milestone approved', hint: 'When your parent says yes and the money is invested.' },
  { kind: 'planted', label: 'Money planted', hint: 'When money is planted in your garden.' },
]

export type PushSupport = 'ok' | 'ios-home-screen' | 'unsupported' | 'denied'

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true

/** Can this phone get notifications from the app right now? */
export function pushSupport(): PushSupport {
  if (isIos() && !standalone()) return 'ios-home-screen' // iPhone: web push needs the Home Screen app
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  return 'ok'
}

function keyBytes(b64: string): Uint8Array {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}
const b64 = (buf: ArrayBuffer | null) => (buf ? btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : '')

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null
  const reg = await Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), 8000))])
  return reg
}

/** Is this phone subscribed (for whoever is signed in)? */
export async function currentSubscription(): Promise<PushSubscription | null> {
  try { return (await (await registration())?.pushManager.getSubscription()) ?? null } catch { return null }
}

/** Ask permission (only after a tap), subscribe and save it on the server. */
export async function turnOnPush(): Promise<void> {
  const support = pushSupport()
  if (support !== 'ok') throw new Error(support === 'denied' ? 'Notifications are blocked for this app in your browser settings.' : 'This phone can’t get notifications from the app.')
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') throw new Error('Notifications weren’t allowed. You can allow them in your browser or phone settings.')
  const reg = await registration()
  if (!reg) throw new Error('The app isn’t ready for notifications yet. Reload and try again.')
  const { publicKey } = await callFn<{ publicKey: string }>('push-dispatch', { action: 'public_key' })
  let sub = await reg.pushManager.getSubscription()
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) as BufferSource })
  const { error } = await supabase.rpc('save_push_subscription', {
    p_endpoint: sub.endpoint, p_p256dh: b64(sub.getKey('p256dh')), p_auth: b64(sub.getKey('auth')),
    p_platform: isIos() ? 'ios' : /Android/.test(navigator.userAgent) ? 'android' : 'desktop',
  })
  if (error) throw new Error(error.message)
}

export async function turnOffPush(): Promise<void> {
  const sub = await currentSubscription()
  if (!sub) return
  await supabase.rpc('remove_push_subscription', { p_endpoint: sub.endpoint })
  try { await sub.unsubscribe() } catch { /* already gone */ }
}

export interface Prefs { off: PushKind[]; show_amounts: boolean; quiet_from: number | null; quiet_to: number | null; news: boolean }
/** Quiet hours are on for a teen (9 pm to 7 am) until they choose otherwise. */
export async function loadPrefs(teen: boolean): Promise<Prefs> {
  const { data } = await supabase.from('notification_prefs').select('off, show_amounts, quiet_from, quiet_to, quiet_off, news').maybeSingle()
  if (teen && data?.quiet_from == null && !data?.quiet_off) return { ...prefsFrom(data), quiet_from: 21, quiet_to: 7 }
  return prefsFrom(data)
}
type PrefRow = { off?: unknown; show_amounts?: boolean; quiet_from?: number | null; quiet_to?: number | null; news?: boolean } | null
function prefsFrom(data: PrefRow): Prefs {
  return { off: ((data?.off as PushKind[] | undefined) ?? []), show_amounts: !!data?.show_amounts, quiet_from: data?.quiet_from ?? null, quiet_to: data?.quiet_to ?? null, news: !!data?.news }
}
export async function savePrefs(p: Prefs): Promise<void> {
  const uid = (await supabase.auth.getSession()).data.session?.user.id
  // family_id is filled in by the server from the sign-in; this placeholder is replaced.
  const { error } = await supabase.from('notification_prefs').upsert({ user_id: uid, family_id: '00000000-0000-0000-0000-000000000000', off: p.off, show_amounts: p.show_amounts, quiet_from: p.quiet_from, quiet_to: p.quiet_to, quiet_off: p.quiet_from == null, news: p.news }, { onConflict: 'user_id' })
  if (error) throw new Error(error.message)
}
