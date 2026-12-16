// Stage 12: a new parent (no teens yet) and a new teen see the guided tour on first sign-in.
// Tests that are not about the tour pause it with × ("resume it from Help") and carry on.

const X = 'Pause the tour (resume it from Help)'

/** Waits for the tour, pauses it with ×, and checks that nothing of it is left on screen. */
export async function pauseTour(page, who, check, timeout = 15000) {
  const x = page.getByRole('button', { name: X }).first()
  const shown = await x.waitFor({ state: 'visible', timeout }).then(() => true, () => false)
  check(shown, `${who}: the guided tour starts on first sign-in`)
  if (!shown) return false
  await x.click()
  const gone = await page.locator('.tour-bubble, .tour-pill, .tour-hole').first().waitFor({ state: 'hidden', timeout: 5000 }).then(() => true, () => false)
  check(gone, `${who}: × pauses the tour (no tip or spotlight left)`)
  return gone
}

/** After a pause the tour must not start again by itself (e.g. on the next sign-in). */
export async function noTour(page, who, check, wait = 2500) {
  await page.waitForTimeout(wait)
  check((await page.getByRole('button', { name: X }).count()) === 0, `${who}: a paused tour stays paused after signing in again`)
}
