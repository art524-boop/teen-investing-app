// Stage 16, in the browser on the local copy: learning, for a teen, and what a parent sees of it.
//   A teen's first lesson failed, then passed; a check that carries on after the phone is cleared; a
//   scenario; a case study that opens a new topic; a lesson that isn't open yet; "Explain it back",
//   money questions; "Still got it?"; nothing on Learn counts lessons or says how many are left, not even
//   when everything is learned. A parent has no lessons: they see how their teen is going. Local copy only.
import './lib/guard.mjs'
import { chromium } from 'playwright'
import { makeFamily, sql } from './lib/family.mjs'
import { playLesson } from './lib/lesson.mjs'
import { rpcAs, signedIn } from './lib/session.mjs'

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
check(await seen(t.locator('#next-h', { hasText: 'Where your money goes' })) && await t.locator('.shelf').count() === 1, 'a new teen: the first lesson is up, with one topic to look around in')
/** Learning is open-ended: no courses, totals, percentages or what is left. */
const COUNTS = /\bcourses?\b|\d+ (of|out of|\/) \d+|\d+%|\d+ (lessons?|topics?)\b|\b(left|to go|locked|finished|complete[d]?)\b/i
const counting = async (p) => (COUNTS.exec(await text(p.locator('main'))) ?? [''])[0]
let said = await counting(t)
check(!said, 'Learn counts nothing: no courses, totals or lessons left', said)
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
await t.waitForURL('**/teen/learn')

/* ------------------------------------------------------------------ a scenario: no score, choices can be changed */
check(await seen(t.locator('.nextcard', { hasText: 'no score' })), 'a scenario comes up next, and says it has no score')
await t.locator('#learn-next').click()
await t.waitForURL('**/teen/learn/l/c1-firstpay')
r = await playLesson(t, 'c1-firstpay')
check(!!r.ended && await t.locator('.trail li').count() > 2 && credits() === 6, `a scenario ends with your choices and no credits ("${r.ended}")`)
await t.getByRole('button', { name: 'Change this choice' }).last().click()
r = await playLesson(t, 'c1-firstpay')
check(!!r.ended, 'the last choice can be changed for another ending')
await t.locator('#lsn-close').click()
check(await seen(t.locator('.lcard.done#step-c1-firstpay', { hasText: 'Try another ending' })), 'on Learn: played, "Try another ending"')

/* ------------------------------------------------------------------ a lesson that isn't open yet */
await t.goto(`${APP}/teen/learn/l/c2-share`)
await t.waitForURL('**/teen/learn')
check(await seen(t.locator('.nextcard')) && await seen(t.getByText('New topics open as you learn.')), 'a lesson that isn’t open yet leads to Learn, which says how new topics open')

/* ------------------------------------------------------------------ the case study opens a new topic */
sql(`insert into public.module_progress (teen_id, module_id, attempts, best_score, passed_at, credit_status) select '${kid.id}', id, 1, 9, now(), 'given' from public.modules where course = 1 and kind = 'lesson' on conflict (teen_id, module_id) do nothing`)
await t.goto(`${APP}/teen/learn/l/c1-offers`)
r = await playLesson(t, 'c1-offers', { each: () => wide(t, 'c1-offers') })
check(/^6\b/.test(r.score) && await seen(t.getByRole('heading', { name: 'Case closed' })), 'the case study: 6 of 6, "Case closed"', r.score)
check(await seen(t.locator('#topic-learned', { hasText: 'You can now work out what any saving or debt becomes' })) && /A new topic is open: Owning things that grow\./.test(await text(t.locator('#topic-learned'))), 'it says what Mia can do now, and that a new topic is open', await text(t.locator('#topic-learned')))
await t.goto(`${APP}/teen/learn`)
check(await seen(t.locator('#next-h', { hasText: 'What a share really is' })) && await t.locator('.shelf').count() === 2 && /^Owning things that grow/.test(await text(t.locator('.shelf'))), 'the new topic comes first, without any milestone or investment')
said = await counting(t)
check(!said, 'and Learn still counts nothing', said)
await wide(t, 'Learn with two topics')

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

/* ------------------------------------------------------------------ everything learned: still no finishing line */
sql(`insert into public.module_progress (teen_id, module_id, attempts, best_score, passed_at, credit_status) select '${kid.id}', id, 1, case kind when 'case' then 6 when 'lesson' then 9 else 0 end, now() - interval '9 days', 'given' from public.modules where course is not null on conflict (teen_id, module_id) do nothing`)
await t.goto(`${APP}/teen/learn`)
check(await seen(t.locator('.nextcard', { hasText: 'Worth another look' })) && await seen(t.locator('#learn-next', { hasText: 'Take it again' })), 'with every lesson passed, Learn offers one worth another look')
said = await counting(t)
check(!said && !(await t.getByText('New topics open').count()), 'and never says that it is finished', said)

/* ------------------------------------------------------------------ the parent's side: how Mia is going, and no lessons */
await par.goto(`${APP}/parent`)
check(await seen(par.locator('#going', { hasText: 'Learned last:' })), 'the parent’s Home says what Mia learned last')
const tabs = (await par.locator('.rd-tabs a').allInnerTexts()).map((x) => x.trim())
check(tabs.join() === 'Home,Tasks,Invest', `the parent’s tabs: ${tabs.join(', ')}`)
await par.locator('#see-going').click()
await par.waitForURL('**/parent/progress')
check(await seen(par.locator('#talks', { hasText: 'A small amount every week' })) && await par.locator('#talks li').count() === 2, 'they read what was explained and the question')
const totals = await text(par.locator('#going-totals'))
check(/credits earned 9 .*tasks approved 0 .*lessons passed 36 /.test(`${totals} `) || /9 credits earned .*36 lessons passed/.test(totals), 'the totals: credits, tasks, lessons and shout-outs', totals)
const weeks = (await par.locator('.weeks li b').allInnerTexts()).map((x) => Number(/\d+/.exec(x)?.[0]))
check(weeks.length > 0 && weeks.at(-1) === 9 && weeks.reduce((a, n) => a + n, 0) === 9, 'credits week by week add up to the total', weeks.join())
check(await par.locator('#going-can li').count() === 6 && await seen(par.locator('#going-lessons', { hasText: /\d+ of (10|6)/ })), 'what Mia can do now, and each lesson with its score')
await wide(par, 'How Mia is going')
const asks = await par.evaluate(() => [...document.querySelectorAll('main a, main button')].map((x) => x.textContent.trim()).filter((x) => !/Mia|more/i.test(x)))
check(!asks.length, 'nothing on it asks the parent to do anything', asks.join(' | '))
await par.goto(`${APP}/help`)
await par.locator('#guides a').first().click()
check(await seen(par.locator('article.guide h2')), 'the short guides for parents are under Help')
await par.goto(`${APP}/help`)
await par.locator('#help-ask-money').click()
await par.waitForURL('**/parent/help/ask')
await par.locator('#ask-text').fill('inflation')
await par.locator('ul.rows .row-link').first().click()
check(await seen(par.locator('#answer')) && !(await par.locator('#ask-lesson, #ask-send').count()), 'and so are money questions: an answer, no lesson to take')

/* ------------------------------------------------------------------ two teens, and a week that has just begun */
const G = await makeFamily({ teens: [{ nickname: 'Mia', age: 14, avatar: 'koala' }, { nickname: 'Leo', age: 15, avatar: 'fox' }] }), leo = G.teens[1]
sql(`insert into public.module_progress (teen_id, module_id, attempts, best_score, passed_at, credit_status) values ('${leo.id}', 'c1-where', 1, 9, now() - interval '7 days', 'given')`)
await rpcAs(await G.teenSession(1), 'send_talk', { p_kind: 'explain', p_ref: 'c1-where', p_body: 'Small things add up over a year.' })
const two = await open(await G.parentSession(), 320, 568)
await two.goto(`${APP}/parent`)
check(await seen(two.locator('#going', { hasText: 'How Mia is going' })) && /finished this week or last/.test(await text(two.locator('#going'))), 'two teens: Home opens on Mia, who has done nothing in two weeks')
await two.goto(`${APP}/parent/alerts`)
await two.getByText('Leo explained a lesson to you').first().click()
check(await seen(two.getByRole('heading', { name: 'How Leo is going' })) && await seen(two.locator('#talks', { hasText: 'Small things add up' })), 'the alert about Leo opens Leo’s page, not Mia’s')
await two.goto(`${APP}/parent`)
check(await seen(two.locator('#going', { hasText: 'How Leo is going' })) && /Last week\. Nothing finished yet this week\..*1 lesson passed/.test(await text(two.locator('#going'))), 'while this week is empty, last week’s numbers stay up', await text(two.locator('#going')))
await wide(two, 'Home with two teens')

/* ------------------------------------------------------------------ a slow connection: no numbers until they are the real ones */
let slow = 'held'
const faults = () => errs.filter((e) => !/status of 500/.test(e)) // the one lost answer below is on purpose
await two.context().route('**/rest/v1/rpc/family_snapshot', async (route) => {
  if (slow === 'lost') return route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"no answer"}' })
  try { const res = await route.fetch(); if (slow === 'held') await new Promise((d) => setTimeout(d, 2500)); await route.fulfill({ response: res }) } catch { /* the page moved on */ }
})
await two.addInitScript(() => { window.__early = []; new MutationObserver(() => { const m = /Nothing yet|Up next for|\d+ of 100|Since \d/.exec(document.querySelector('main')?.innerText ?? ''); if (m && !document.querySelector('#going-lessons')) window.__early.push(m[0]) }).observe(document, { subtree: true, childList: true, characterData: true }) })
await two.goto(`${APP}/parent/progress?teen=${leo.id}`)
check(await seen(two.getByRole('heading', { name: 'How Leo is going' })) && await seen(two.locator('main [aria-busy=true]'), 2000), 'the family’s data is slow: the page is there, still loading')
const real = await seen(two.locator('#going-lessons', { hasText: '9 of 10' })), early = await two.evaluate(() => window.__early)
check(real && !early.length, 'and nothing is said before the real numbers arrive', early.join(', '))
slow = 'lost'
await two.reload()
check(await seen(two.locator('#load-problem')) && !/Nothing yet/.test(await text(two.locator('main'))), 'the family’s data never comes: the page says so')
slow = ''
await two.locator('#load-problem button').click()
check(await seen(two.locator('#going-lessons', { hasText: '9 of 10' })), '"Try again" brings the real numbers')
let noMoney = true
await two.context().route('**/rest/v1/rpc/family_investments', (route) => noMoney ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"no answer"}' }) : route.continue())
await two.reload()
check(await seen(two.locator('#load-problem')) && !/Starting out|to Milestone|of 100/.test(await text(two.locator('main'))), 'the investing numbers never come: the page says so, and guesses no milestone')
noMoney = false
await two.locator('#load-problem button').click()
check(await seen(two.locator('#going-lessons', { hasText: '9 of 10' })) && await two.locator('#load-problem').count() === 0, '"Try again" brings those too')

check(!faults().length, 'no console errors and no sideways scroll, at 320 and 390 px', faults().join(' | '))
await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS')
process.exit(bad ? 1 : 0)
