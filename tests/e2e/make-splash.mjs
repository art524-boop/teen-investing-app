// Makes the iPhone launch (splash) screens in public/splash from the app icon. Run: node tests/e2e/make-splash.mjs
import './lib/guard.mjs'
import { chromium } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
const svg = readFileSync(new URL('../../public/favicon.svg', import.meta.url), 'utf8')
// [css width, css height, pixel ratio]
const SIZES = [[430, 932, 3], [393, 852, 3], [390, 844, 3], [428, 926, 3], [414, 896, 2], [375, 812, 3], [414, 736, 3], [375, 667, 2]]
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined })
const links = []
for (const [w, h, r] of SIZES) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: r })
  await p.setContent(`<html><body style="margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#fffdf5;font-family:system-ui,sans-serif">
    <div style="width:120px;height:120px">${svg.replace('<svg', '<svg width="120" height="120"')}</div>
    <div style="margin-top:18px;font-size:20px;font-weight:600;color:#1d4a3b">Teen Invest</div>
    <div style="margin-top:6px;font-size:14px;color:#5b6b64">A family investing app</div></body></html>`)
  const name = `splash-${w * r}x${h * r}.png`
  await p.screenshot({ path: `public/splash/${name}` })
  links.push(`    <link rel="apple-touch-startup-image" href="/splash/${name}" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)" />`)
  await p.close()
}
await b.close()
writeFileSync('public/splash/links.html', links.join('\n') + '\n')
console.log(links.length, 'splash screens')
