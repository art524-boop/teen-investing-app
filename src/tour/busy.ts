// Is the person in the middle of something on this screen? The guided tour never starts, and never
// changes screens by itself, while they are: typing into a form that isn't saved yet, or using a sheet.

let typedOn: string | null = null

// Text the person typed (or a choice made inside a form) counts as unsaved until it is saved
// (the screen says so with a tour event) or they leave the screen.
const TEXTY = new Set(['', 'text', 'search', 'email', 'tel', 'url', 'password', 'number', 'date', 'time', 'datetime-local', 'month', 'week'])
function onInput(e: Event) {
  const el = e.target
  if (!(el instanceof HTMLElement) || el.closest('.tour')) return
  const counts = el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement
    || (el instanceof HTMLInputElement && (TEXTY.has(el.type) || !!el.closest('form')))
  if (counts) typedOn = location.pathname
}
if (typeof window !== 'undefined') {
  document.addEventListener('input', onInput, true)
  document.addEventListener('change', onInput, true)
  window.addEventListener('tour', (e) => {
    const name = ((e as CustomEvent).detail as { name?: string } | undefined)?.name
    if (name && name !== 'garden-pan') typedOn = null // a real screen saved something
  })
}

/** Unsaved input on the screen the person is on now. */
export function hasUnsavedInput() {
  if (typedOn !== null && typedOn !== location.pathname) typedOn = null // they left that screen
  return typedOn !== null
}

/** Unsaved input, or a sheet or reward card open (not the sheet the tour itself is using). */
export function screenBusy(tourSheet: Element | null = null) {
  return hasUnsavedInput() || !!document.querySelector('.reward[role=dialog]')
    || [...document.querySelectorAll('dialog[open]')].some((d) => d !== tourSheet)
}
