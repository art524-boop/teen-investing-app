// Plays one lesson, scenario or case study the way a person would: a first guess, every question and
// slider, then the scored check. Reads the right answers from the local copy.
import { sql } from './family.mjs'

const q$ = (s) => `$q$${s}$q$`
export const lessonAnswer = (id, prompt) => sql(`select coalesce(a.num::text, q.options[a.correct_index + 1]) from public.questions q join public.question_answers a on a.question_id = q.id where q.module_id = ${q$(id)} and q.prompt = ${q$(prompt)} limit 1`)
const plain = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim()

/** wrong: how many check questions to miss on purpose. each: called on every screen.
 *  Ends on the result ({ score }), or on a scenario's ending ({ ended }). */
export async function playLesson(page, id, { wrong = 0, each = async () => {} } = {}) {
  let stuck = 0, missed = 0
  for (let i = 0; i < 90; i++) {
    await page.waitForTimeout(100)
    if (await page.locator('#lsn-score').count()) return { score: await page.locator('#lsn-score').innerText(), missed }
    const h = (await page.locator('.lsn h1').innerText({ timeout: 1000 }).catch(() => '')).trim()
    const kick = await page.locator('.lsn .kick').innerText({ timeout: 1000 }).catch(() => '')
    if (/How it ended/i.test(kick)) return { ended: h, missed }
    const next = page.locator('.lsn .nav .pri')
    if (!h || !(await next.count())) { if (++stuck > 60) throw new Error(`${id}: nothing to do at "${h}"`); continue }
    await each({ kick, h, i })
    if (await next.isEnabled()) { await next.click(); stuck = 0; continue }
    if (/^(Check|Case) ·/i.test(kick)) {
      const answer = lessonAnswer(id, h), miss = missed < wrong
      if (!answer) throw new Error(`${id}: no such question: ${h}`)
      if (await page.locator('#num').count()) {
        await page.locator('#num').fill(miss ? '1' : answer)
        await page.locator('.ans .pri').click()
      } else {
        const all = (await page.locator('.opts .opt').allInnerTexts()).map((s) => s.trim())
        const k = all.indexOf(plain(answer))
        if (k < 0) throw new Error(`${id}: "${answer}" isn't among ${all.join(' / ')}`)
        await page.locator('.opts .opt').nth(miss ? (k + 1) % all.length : k).click()
      }
      if (miss) missed++
      await page.locator('.why').first().waitFor({ timeout: 8000 })
      continue
    }
    for (const r of await page.locator('.body input[type=range]').all()) { await r.focus(); for (let k = 0; k < 3; k++) await r.press('ArrowRight') }
    if (await next.isEnabled()) continue
    if (await page.locator('#lsn-one-more').count()) { await page.locator('#lsn-one-more').click(); continue }
    const free = page.locator('.body .opt:not([disabled]), .body .txt button:not([disabled]), .stage .in button:not([disabled])')
    const n = await free.count()
    if (n) await free.nth(stuck % n).click().catch(() => {})
    if (++stuck > 60) throw new Error(`${id}: stuck at "${h}" (${kick})`)
  }
  throw new Error(`${id}: too many screens`)
}
