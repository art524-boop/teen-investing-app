import { useSyncExternalStore } from 'react'
import { registerSW } from 'virtual:pwa-register'

/**
 * Keeps the installed app up to date.
 *
 * The service worker uses skipWaiting + clientsClaim, so a new version takes over as soon as it
 * has downloaded. This file decides when the page reloads onto it:
 *  - right away if the app was just opened or brought back to the front and nobody is busy;
 *  - otherwise on the next screen change, unless the person is mid-form or mid-quiz;
 *  - or when they tap "Update" on the banner.
 * Checks happen on launch, whenever the app comes back to the foreground, and every 30 minutes.
 */

const CHECK_EVERY_MS = 30 * 60 * 1000
const FRESH_MS = 15 * 1000 // "just opened / just came back" window
const RELOADED_KEY = 'pwa-reloaded-at'

let ready = false
let reloading = false
let freshUntil = Date.now() + FRESH_MS
let reg: ServiceWorkerRegistration | undefined
const listeners = new Set<() => void>()

function emit() { listeners.forEach((l) => l()) }

/** Someone is typing, has a sheet open, or is in the middle of a quiz. */
export function isBusy(): boolean {
  const a = document.activeElement as HTMLElement | null
  if (a && a.matches('textarea, select, input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit])')) return true
  if (document.querySelector('[data-busy="true"], dialog[open]')) return true
  return false
}

/** Reload onto the new version (only once per version). */
export function applyUpdate() {
  if (reloading) return
  reloading = true
  try { sessionStorage.setItem(RELOADED_KEY, String(Date.now())) } catch { /* private mode */ }
  window.location.reload()
}

/** Called on every screen change: reload now if a new version is waiting and nobody is busy. */
export function onScreenChange() {
  if (ready && !isBusy()) applyUpdate()
}

function check() {
  if (!reg || !navigator.onLine) return
  reg.update().catch(() => { /* offline or server hiccup: try again later */ })
}

export function startPwa() {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return
  registerSW({
    immediate: true,
    // The new service worker has taken control of this page.
    onNeedReload() {
      ready = true
      emit()
      if (Date.now() < freshUntil && !isBusy()) applyUpdate()
    },
    onRegisteredSW(_url, r) {
      reg = r
      check() // on launch
      setInterval(check, CHECK_EVERY_MS)
    },
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return
    freshUntil = Date.now() + FRESH_MS
    if (ready && !isBusy()) return applyUpdate()
    check()
  })
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => { listeners.delete(l) }
}

/** True when a new version has arrived and the page should reload onto it. */
export function useUpdateReady() {
  return useSyncExternalStore(subscribe, () => ready, () => false)
}
