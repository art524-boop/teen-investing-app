// Stage 16, in the browser on the local copy: the six courses, for a teen and a parent.
//   A teen's first lesson failed, then passed; a check that carries on after the phone is cleared; a
//   scenario; a case study that finishes a course and opens the next; a course that isn't open yet;
//   "Explain it back", money questions and what a parent sees of them; "Still got it?"; the parent's own
//   lessons (their score is theirs). Local copy only.
import './lib/guard.mjs'
import { chromium } from 'playwright'
import { makeFamily, sql } from './lib/family.mjs'
import { playLesson } from './lib/lesson.mjs'
import { signedIn } from './lib/session.mjs'

const APP = process.env.APP ?? 'http://localhost:4190'
let bad = 0
const check = (ok, what, more = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} | ${what}${ok || !more ? '' : `  -> ${String(more).slice(0, 500)}`}`) }
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined })
const errs = []
const open = async (session, w = 390, h = 844) => {
  const p = await (await signedIn(b, session, { viewport: { width: w, height: h }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' })).newPage()
  p.setDefaultTimeout(12000)
  p.on('console', (m) => { if (m.type() === 'error' && !/WebSocket/.test(m.text())) errs.push(`${new URL(p.url()).pathname}: ${m.text().slice(0, 160)}`) })
  p.on('pageerror', (e) => errs.push(`${p.url()}: ${String(e).slice(0, 160)}`))
  return p
}
const seen = (l, t = 12000) => l.first().waitFor({ state: 'visible', timeout: t }).then(() => true, () => false)
const text = async (l) => (await l.first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim()
const wide = async (p, what) => { if (await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)) errs.push(`${what}: scrolls sideways`) }

const F = await makeFamily(), kid = F.teens[0]
const t = await open(await F.teenSession(), 320, 568), par = await open(await F.parentSession())
const credits = () => Number(sql(`select coalesce(sum(change), 0) from public.credit_ledger where teen_id = '${kid.id}'`))

/* ------------------------------------------------------------------ the first lesson, failed and then passed */
await t.goto(`${APP}/teen/learn`)
check(await seen(t.locator('#next-h', { hasText: 'Where your money goes' })) && await t.locator('ol.courses > li.shut').count() === 5, 'a new teen: the first lesson is up, five courses are still to open')
check(/3 credits when you pass/.test(await text(t.locator('.nextcard'))), 'the card says what passing earns')
await wide(t, 'Learn')
await t.locator('#learn-next').click()
let r = await playLesson(t, 'c1-where', { wrong: 3, each: () => wide(t, 'c1-where') })
check(/^7\b/.test(r.score) && await seen(t.getByRole('heading', { name: 'Not yet, and that costs nothing' })), 'three wrong answers: 7 of 10, "Not yet, and that costs nothing"', r.score)
check(credits() === 0 && await t.locator('.gain').count() === 0, 'no credits, and nothing taken away')
await t.getByRole('button', { name: 'Try the check again' }).click()
r = await playLesson(t, 'c1-where')
check(/^10\b/.test(r.score) && await seen(t.locator('.gain', { hasText: '+3 credits' })) && credits() === 3, 'the second try: 10 of 10, "Mastered", +3 credits')

/* ------------------------------------------------------------------ explain it back */
await t.locator('#explain-text').fill('my dad hits me')
check(await seen(t.locator('#explain .care.now')) && await seen(t.locator('#explain #stays-here')) && !(await t.locator('#explain').getByRole('button', { name: /^Send/ }).count()), '"Explain it back": worrying words can’t be sent to the parent')
if (process.env.SHOT) await t.locator('#explain').screenshot({ path: process.env.SHOT })
await t.locator('#explain-text').fill('A small amount every week is a big amount in a year.')
await t.locator('#explain').getByRole('button', { name: 'Send to Ann' }).click()
check(await seen(t.locator('#explain-sent', { hasText: 'You told Ann' })), '"Explain it back" goes to the parent')
await t.locator('.lsn .nav .pri').click() // Next: the second lesson
await t.waitForURL('**/teen/learn/l/c1-curve')

/* ------------------------------------------------------------------ a check that carries on */
let q1 = '', q2 = ''
await playLesson(t, 'c1-curve', { each: ({ kick, h }) => { if (/^Check · 1 /i.test(kick)) q1 = h; if (/^Check · 2 /i.test(kick)) { q2 = h; throw new Error('stop here') } } }).catch((e) => { if (e.message !== 'stop here') throw e })
await t.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('lsn:')).forEach((k) => localStorage.removeItem(k)))
await t.reload()
let back = ''
await playLesson(t, 'c1-curve', { each: ({ kick, h }) => { if (/^Check ·/i.test(kick)) { back = `${kick} ${h}`; throw new Error('stop here') } } }).catch((e) => { if (e.message !== 'stop here') throw e })
check(q2 && back.includes(q2) && /2 of 10/.test(back), 'clearing the phone carries on at the second question, with the same questions', back)
await t.locator('#lsn-back').click()
check((await text(t.locator('.lsn h1'))) === q1.replace(/\s+/g, ' ') && await seen(t.locator('.why')), 'the answer already given is still there')
await t.locator('.lsn .nav .pri').click()
r = await playLesson(t, 'c1-curve')
check(/^10\b/.test(r.score) && credits() === 6, 'and the lesson passes')
await t.locator('#lsn-close').click()

/* ------------------------------------------------------------------ a scenario: no score, choices can be changed */
await t.locator('#step-c1-firstpay').click()
r = await playLesson(t, 'c1-firstpay')
check(!!r.ended && await t.locator('.trail li').count() > 2 && credits() === 6, `a scenario ends with your choices and no credits ("${r.ended}")`)
await t.getByRole('button', { name: 'Change this choice' }).last().click()
r = await playLesson(t, 'c1-firstpay')
check(!!r.ended, 'the last choice can be changed for another ending')
await t.locator('#lsn-close').click()
check(await seen(t.locator('li.done #step-c1-firstpay', { hasText: 'Try another ending' })), 'the course page: played, "Try another ending"')

/* ------------------------------------------------------------------ a course that isn't open */
await t.goto(`${APP}/teen/learn/l/c2-share`)
await t.waitForURL('**/teen/learn/course/2')
check(await seen(t.locator('.crs-shut', { hasText: 'Opens when you finish course 1' })) && await t.locator('.stops a').count() === 0, 'a lesson from a course that isn’t open leads to its page, which says when it opens')

/* ------------------------------------------------------------------ the case study finishes the course */
sql(`insert into public.module_progress (teen_id, module_id, attempts, best_score, passed_at, credit_status) select '${kid.id}', id, 1, 9, now(), 'given' from public.modules where course = 1 and kind = 'lesson' on conflict (teen_id, module_id) do nothing`)
await t.goto(`${APP}/teen/learn/l/c1-offers`)
r = await playLesson(t, 'c1-offers', { each: () => wide(t, 'c1-offers') })
check(/^6\b/.test(r.score) && await seen(t.getByRole('heading', { name: 'Case closed' })), 'the case study: 6 of 6, "Case closed"', r.score)
check(await seen(t.locator('#course-done', { hasText: 'Course 1 finished' })) && /Course 2, .+, is open/.test(await text(t.locator('#course-done'))), 'course 1 finished, course 2 is open')
await t.goto(`${APP}/teen/learn/course/2`)
check(await seen(t.locator('a#step-c2-share')), 'and its first lesson can be opened, without any milestone or investment')

/* ------------------------------------------------------------------ still got it? */
await t.goto(`${APP}/teen/learn`)
await t.locator('#still-go').click()
for (let i = 0; i < 3; i++) {
  await t.locator('#recall-num, .quiz .qopt').first().waitFor()
  if (await t.locator('#recall-num').count()) { await t.locator('#recall-num').fill('1'); await t.getByRole('button', { name: 'Check', exact: true }).click() } else await t.locator('.quiz .qopt').first().click()
  await t.locator('#still-next').click()
}
check(await seen(t.locator('#still-done')) && credits() === 9, '"Still got it?": three questions, a result, no credits either way')

/* ------------------------------------------------------------------ money questions */
await t.goto(`${APP}/teen/learn/ask`)
await t.locator('#ask-text').fill('inflation')
check(await seen(t.locator('ul.rows .row-link')), 'money questions: a word finds answers')
await t.locator('ul.rows .row-link').first().click()
check(await seen(t.locator('#answer')) && await seen(t.locator('#ask-lesson')), 'an answer, and the lesson behind it')
await t.locator('#ask-send').click()
check(await seen(t.locator('#ask-sent', { hasText: 'Sent to Ann' })), 'it can be sent to the parent')
await t.goto(`${APP}/teen/learn/ask`)
await t.locator('#ask-text').fill('zzz purple')
check(await seen(t.locator('#ask-none')), 'a question we have no answer to says so')
await t.locator('#ask-text').fill('i want to die')
check(await seen(t.locator('.care.now', { hasText: 'Kids Helpline' })), 'words about someone’s safety bring up the helplines')
check(await seen(t.locator('#stays-here', { hasText: 'This won’t be sent to Ann.' })) && !(await t.locator('#ask-send, #ask-none').count()) && !/die/.test(t.url()), 'they can’t be sent to the parent, and aren’t in the address')
await t.locator('#stays-here a').click()
check(await seen(t.locator('#help-form')) && await t.locator('#help-about input[value="unsafe"]').isChecked(), 'the way to us opens with "I don’t feel safe" chosen')
await t.goto(`${APP}/teen/learn/ask`)
await t.locator('#ask-text').fill('inflation')
await t.locator('ul.rows .row-link').first().click(); await t.locator('#answer').waitFor(); await t.goBack()
check(await seen(t.locator('#ask-text')) && await t.locator('#ask-text').inputValue() === 'inflation' && !/inflation/.test(t.url()), 'Back from an answer keeps what was typed')
await wide(t, 'Money questions')

/* ------------------------------------------------------------------ the parent's side */
await par.goto(`${APP}/parent/learn`)
check(await seen(par.locator('#talks', { hasText: 'A small amount every week' })) && await par.locator('#talks li').count() === 2, 'the parent reads what was explained and the question')
check(await seen(par.locator('#teen-courses', { hasText: '1 finished' })), 'and sees one course finished')
await par.goto(`${APP}/parent/learn/course/1`)
check(await seen(par.locator('#step-c1-where', { hasText: 'Mia has done this one' })), 'the course page says which lessons Mia has done')
await par.goto(`${APP}/parent/learn/l/c1-where`)
r = await playLesson(par, 'c1-where', { wrong: 1 })
check(/^9\b/.test(r.score) && /Your result is yours\. Mia sees that you passed, not your score\./.test(await text(par.locator('.lsn'))), 'the parent takes the same lesson: 9 of 10, and the score is theirs', r.score)
check(sql(`select count(*) from public.credit_ledger where teen_id = '${kid.id}'`) !== '' && credits() === 9, 'a parent’s pass gives no credits')
await t.goto(`${APP}/teen/learn/course/1`)
const line = await text(t.locator('#step-c1-where'))
check(await seen(t.locator('#step-c1-where', { hasText: 'Ann has done this one' })) && !/9 of 10/.test(line), 'the teen sees that Ann has done it, not the score', line)
await par.goto(`${APP}/parent/learn/course/5`)
check(await seen(par.locator('.stops a')), 'every course is open to a parent')
await par.goto(`${APP}/parent/learn`)
await par.locator('#guides a').first().click()
check(await seen(par.locator('article.guide h2')), 'a short guide opens')

check(!errs.length, 'no console errors and no sideways scroll, at 320 and 390 px', errs.join(' | '))
await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS')
process.exit(bad ? 1 : 0)
