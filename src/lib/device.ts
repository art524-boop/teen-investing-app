// Stage 15 (S8): what stays on this phone after logging out. Only things that hold no personal
// information: a random number for this phone, the mark that lets the parent PIN work here, and
// which tips were already read. Names, lesson answers and everything else goes.
const KEEP = /^(deviceId|parentPinDevice|track-in-tests|demoVisit|(tip|pin-later|intro-seen|checklist-done|weekly-seen):.*)$/

export function clearPhone(everything = false) {
  for (const s of ['localStorage', 'sessionStorage'] as const) {
    try {
      const store = window[s]
      for (const k of Object.keys(store)) if (everything || !(s === 'localStorage' && KEEP.test(k))) store.removeItem(k)
    } catch { /* private mode */ }
  }
}

/** Nobody is logged in here, but a family's data is: the page was closed or reloaded half way through being logged out
 *  from another phone. Finish it. (A log-out someone chose has already cleared everything.) */
export function clearLeftBehind() {
  try {
    if (localStorage.getItem('last-data') === null) return
    clearPhone()
    sessionStorage.setItem('logged-out', '1')
  } catch { /* private mode */ }
}

/** Was this phone logged out from somewhere else? Remembered until someone logs in or this tab closes. */
export const loggedOutElsewhere = () => {
  try { return /[?&]out=1\b/.test(window.location.search) || sessionStorage.getItem('logged-out') === '1' } catch { return false }
}

/** "Safari on iPhone": which phone or browser this is, in words a person recognises. */
export function phoneName(agent: string | null): string {
  const a = agent ?? ''
  const on = /iPhone/.test(a) ? 'iPhone' : /iPad/.test(a) ? 'iPad' : /Android/.test(a) ? (/Mobile/.test(a) ? 'Android phone' : 'Android tablet') : /Windows/.test(a) ? 'Windows computer' : /Macintosh|Mac OS/.test(a) ? 'Mac' : /CrOS/.test(a) ? 'Chromebook' : /Linux/.test(a) ? 'Linux computer' : ''
  const by = /Edg/.test(a) ? 'Edge' : /SamsungBrowser/.test(a) ? 'Samsung Internet' : /Firefox|FxiOS/.test(a) ? 'Firefox' : /Chrome|CriOS/.test(a) ? 'Chrome' : /Safari/.test(a) ? 'Safari' : ''
  return on && by ? `${by} on ${on}` : on || by || 'Phone or browser'
}
