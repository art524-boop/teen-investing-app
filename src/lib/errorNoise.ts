/**
 * Errors that come from the browser or an extension, not from our app: Firefox on iPhone injects
 * `__firefox__` scripts, Dark Reader adds its own, and extensions run from their own URLs. Logging
 * them hides the app's real errors, so they are skipped.
 */
const NOISE = /__firefox__|DarkReader|ResizeObserver loop|webkit-masked-url|(chrome|moz|safari(-web)?)-extension:/

export function isBrowserNoise(message: string, file?: string, origin?: string): boolean {
  if (NOISE.test(message) || (file && NOISE.test(file))) return true
  // A script error from another site's file (not our own) is not ours to fix.
  if (file && origin && /^https?:/.test(file) && !file.startsWith(origin)) return true
  return false
}
