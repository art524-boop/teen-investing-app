// Stage 16: nobody is put into a tour. A new teen is offered a one-minute look around in the garden
// ("Not now" is remembered); a new parent is offered nothing and starts it from Home or Help.

const X = 'Pause the tour (resume it from Help)'

/** The teen's offer: shown once, and "Not now" puts it away for good. */
export async function declineTour(page, who, check, timeout = 15000) {
  const no = page.locator('#tour-no')
  const shown = await no.waitFor({ state: 'visible', timeout }).then(() => true, () => false)
  check(shown, `${who}: the first visit offers a look around, and doesn't start one`)
  if (!shown) return false
  await no.click()
  const gone = await page.locator('.tour-offer, .tour-bubble').first().waitFor({ state: 'hidden', timeout: 5000 }).then(() => true, () => false)
  check(gone, `${who}: "Not now" puts it away`)
  return gone
}

/** No tour, no offer of one. */
export async function noTour(page, who, check, wait = 2500) {
  await page.waitForTimeout(wait)
  check((await page.getByRole('button', { name: X }).count()) + (await page.locator('.tour-offer').count()) === 0, `${who}: no tour opens by itself`)
}
