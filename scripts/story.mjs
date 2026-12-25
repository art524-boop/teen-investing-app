// The five-minute story on the local copy, filmed at phone size: one recording for the parent, one for the teen.
//   node scripts/story.mjs <out folder> [parent|teen]     (after "source /tmp/stage15-local/env.sh" and "npm run build")
// Every run makes its own new made-up family, so there is nothing to reset. Prices and money are examples.
// It stops with an error if any step doesn't work, so it is also the rehearsal.
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
process.env.LOCAL_ONLY = '1'
await import('../tests/e2e/lib/guard.mjs')
const { chromium } = await import('playwright').catch(() => import('@playwright/test'))
const { signedIn } = await import('../tests/e2e/lib/session.mjs')
const { moneyFamily, sql } = await import('../tests/e2e/lib/family.mjs')
const [out, only] = process.argv.slice(2)
if (!out) throw new Error('Give an out folder')
fs.mkdirSync(out, { recursive: true })
const PORT = Number(process.env.PORT ?? 4196), APP = `http://localhost:${PORT}`
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--bypass-lock'], { stdio: 'ignore', detached: true })
process.on('exit', () => { try { process.kill(-server.pid) } catch { /* gone */ } })
for (let i = 0; i < 100 && !(await fetch(APP).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 200))

const f = await moneyFamily()
// Two finished tasks waiting for the parent, so the story has something to say yes to.
sql(`with t as (select id, teen_id, family_id from public.tasks where family_id = '${f.id}' and teen_id = '${f.teens[0].id}' and status = 'open' order by created_at limit 2)
  insert into public.task_submissions (task_id, teen_id, family_id, note) select id, teen_id, family_id, 'All done' from t`)
const STORY = {
  parent: [
    ['/parent', 'Home: what each teen has, and what needs you'],
    ['/parent/tasks', 'Tasks your teen has finished, waiting for a yes'],
    ['/parent/family', 'You decide what a lesson is worth'],
    ['/parent/invest', 'Invest: three ways, in dollars'],
    ['/parent/invest/holdings', 'What Mia owns, fund by fund'],
    ['/parent/invest/orders', 'Every order, with its price, units and settlement day'],
    ['/parent/invest/sell/EX15', 'Selling: only a parent can, and the cost is shown first', async (p) => {
      await p.fill('#sell-amount', '60'); await p.waitForTimeout(900); await p.click('#sell-next'); await p.waitForSelector('#sell-review'); await p.waitForTimeout(2200)
    }],
    ['/parent/invest/money', 'Money in and out of the cash account'],
    ['/parent/statements', 'A statement every month, and a tax summary each year'],
    ['/parent/account/security', 'Every signed-in phone, and a way back in if one is lost'],
    ['/parent/alerts', 'Anything that needs a look is kept here'],
  ],
  teen: [
    ['/teen', 'The garden grows with effort and time. It never shrinks'],
    ['/teen/tasks', 'Tasks earn credits'],
    ['/teen/learn', 'Short lessons earn credits too'],
    ['/teen/learn/m/m1', 'One idea at a time'],
    ['/teen/learn/quiz/m1', 'Ten questions, and each answer explains itself', async (p) => { await p.locator('.qopt').nth(1).click(); await p.waitForSelector('#quiz-feedback'); await p.waitForTimeout(3500) }],
    ['/teen/me/garden-name', 'Their own goal on the garden sign', async (p) => { await p.locator('#ggoal').pressSequentially('My first car', { delay: 90 }); await p.waitForTimeout(700); await p.getByRole('button', { name: 'Save' }).click(); await p.waitForTimeout(1500) }],
    ['/teen/money', 'Everything they own, in dollars. They can look, not trade'],
    ['/teen/money/activity', 'Every order, with the parent’s reason'],
    ['/teen/me/levels', 'What each level takes'],
    ['/teen/me', 'Their own page'],
  ],
}
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined })
await Promise.all(Object.entries(STORY).filter(([who]) => !only || who === only).map(async ([who, steps]) => {
  const size = { width: 390, height: 844 }, dir = `${out}/raw-${who}`
  const ctx = await signedIn(b, who === 'parent' ? await f.parentSession() : await f.teenSession(), { viewport: size, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  const p = await ctx.newPage(), frames = []
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true })
  // The browser hands over a frame each time the picture changes; ffmpeg joins them with their real timing.
  const film = await ctx.newCDPSession(p)
  film.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    const name = `${String(frames.length).padStart(5, '0')}.jpg`
    fs.writeFileSync(`${dir}/${name}`, Buffer.from(data, 'base64')); frames.push([name, metadata.timestamp])
    film.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
  })
  let on = false
  for (const [path, words, act] of steps) {
    // Moves the way a tap does, so the film has no blank page between screens.
    if (!on) await p.goto(APP + path); else await p.evaluate((x) => { document.querySelectorAll('[data-cap]').forEach((c) => c.remove()); history.pushState({}, '', x); dispatchEvent(new PopStateEvent('popstate')) }, path)
    await p.waitForTimeout(250)
    await p.waitForFunction(() => document.querySelector('h1, .gl-stage') && !document.querySelector('.skel, [aria-busy=true], .loading'), null, { timeout: 10000 })
    if (!on) { on = true; await film.send('Page.startScreencast', { format: 'jpeg', quality: 82, maxWidth: size.width * 2, maxHeight: size.height * 2 }) }
    await p.evaluate((t) => {
      const c = document.createElement('div'); c.textContent = t; c.setAttribute('aria-hidden', 'true'); c.dataset.cap = ''
      Object.assign(c.style, { position: 'fixed', left: '12px', right: '12px', bottom: '92px', zIndex: '9999', padding: '10px 14px', borderRadius: '12px', background: '#10231c', color: '#fff', font: '600 15px/1.35 system-ui', textAlign: 'center', pointerEvents: 'none' })
      document.documentElement.append(c)
    }, words)
    await p.waitForTimeout(5200)
    if (act) await act(p)
    await p.evaluate(async () => {
      const far = Math.min(document.documentElement.scrollHeight - innerHeight, 900)
      for (let y = 0; y < far; y += 5) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 16)) }
    })
    await p.waitForTimeout(3200)
  }
  await film.send('Page.stopScreencast'); await ctx.close()
  fs.writeFileSync(`${dir}/list.txt`, frames.map(([n, t], i) => `file '${n}'\nduration ${Math.max(0.001, (frames[i + 1]?.[1] ?? t + 1) - t).toFixed(4)}`).join('\n'))
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-i', `${dir}/list.txt`, '-vf', 'fps=30,scale=390:844', '-c:v', 'libx264', '-preset', 'fast', '-crf', '24', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${out}/${who}.mp4`])
  fs.rmSync(dir, { recursive: true, force: true })
  console.log(who, `${steps.length} screens`, `${out}/${who}.mp4`)
}))
await b.close()
process.exit(0)
