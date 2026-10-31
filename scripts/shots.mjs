import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
// Visual walkthrough: plays a whole match through the real UI and saves screenshots.
// Usage: pnpm build && pnpm preview, then: pnpm shots  (URL, OUT and CHROME override the defaults)
const url = process.env.URL ?? 'http://localhost:4173/'
const out = process.env.OUT ?? 'shots'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const errors = []
async function open(viewport, opts = {}) {
  const ctx = await browser.newContext({ viewport, locale: 'sr-RS', ...opts })
  const page = await ctx.newPage()
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(url)
  await page.waitForFunction(() => window.__game?.ui?.screen === 'title', null, { timeout: 60000 })
  return page
}
const stage = page => page.evaluate(() => window.__game.game.stage)
/** Wait for the next decision point and return it. */
async function next(page) {
  await page.waitForFunction(() => ['choose', 'problem', 'over'].includes(window.__game.game.stage) && window.__game.game.mode !== 'paused', null, { timeout: 30000 })
  return stage(page)
}
async function answer(page, correct) {
  const p = await page.evaluate(() => window.__game.game.problem)
  const value = correct ? p.answer : p.choices.find(c => c !== p.answer)
  const before = await page.evaluate(() => window.__game.game.match.answered)
  await page.keyboard.press(String(p.choices.indexOf(value) + 1))
  await page.waitForFunction(n => window.__game.game.match.answered > n, before, { timeout: 5000 })
}
const page = await open({ width: 1280, height: 720 })
await page.waitForTimeout(1200)
await page.screenshot({ path: `${out}/1-title.png` })
await page.click('[data-act="toLevel"]')
// First Play with the default name opens "My team".
await page.waitForFunction(() => window.__game.ui.screen === 'team')
await page.fill('.team-name', 'Luka')
await page.click('[data-kit="green"]')
for (let i = 0; i < 9; i += 1) await page.click('[data-num="-1"]')
await page.waitForTimeout(500)
await page.screenshot({ path: `${out}/1b-team.png` })
await page.click('[data-act="teamDone"]')
await page.click('[data-level="medium"]')
await page.waitForTimeout(400)
await page.screenshot({ path: `${out}/2-level.png` })
await page.click('[data-act="start"]')
await next(page)
await page.waitForTimeout(300)
await page.screenshot({ path: `${out}/3-choose.png` })
let shots = 0
let flagged = 0
for (let i = 0; i < 80; i += 1) {
  const s = await next(page)
  if (s === 'over') break
  if (s === 'choose') {
    const hasShot = await page.evaluate(() => !!window.__game.game.plan?.shot)
    const passes = await page.evaluate(() => window.__game.game.plan.passes.map(p => p.offside))
    const off = passes.indexOf(true)
    if (off >= 0 && flagged++ === 0) {
      // Play the first offside pass on purpose to capture the line and the flag.
      await page.screenshot({ path: `${out}/3b-offside-line.png` })
      await page.keyboard.press(String(off + 1))
      await page.waitForFunction(() => window.__game.game.match.offsides > 0, null, { timeout: 5000 })
      await page.waitForTimeout(300)
      await page.screenshot({ path: `${out}/3c-offside-flag.png` })
      continue
    }
    // Otherwise the most forward pass that is onside.
    const n = passes.lastIndexOf(false) + 1
    await page.keyboard.press(hasShot ? 's' : String(n))
    await page.waitForFunction(() => window.__game.game.stage === 'problem', null, { timeout: 5000 })
    await page.waitForTimeout(250)
    if (i < 3) await page.screenshot({ path: `${out}/4-problem-${i}.png` })
    if (hasShot && shots++ === 0) await page.screenshot({ path: `${out}/5-shot-problem.png` })
  }
  const kind = await page.evaluate(() => window.__game.game.context.kind)
  if (kind === 'defense' && i < 30) await page.screenshot({ path: `${out}/6-defense-problem-${i}.png` })
  const correct = i % 4 !== 2
  await answer(page, correct)
  await page.waitForTimeout(300)
  if (!correct && i < 20) await page.screenshot({ path: `${out}/7-wrong-${i}.png` })
  if (kind === 'shot' && correct && shots === 1) {
    await page.waitForTimeout(900)
    await page.screenshot({ path: `${out}/8-goal.png` })
  }
}
await page.waitForFunction(() => window.__game.ui.screen === 'results', null, { timeout: 30000 })
await page.waitForTimeout(600)
await page.screenshot({ path: `${out}/9-results.png` })
await page.click('[data-act="review"]')
await page.waitForTimeout(200)
await page.screenshot({ path: `${out}/10-review.png` })
await page.click('.results [data-act="shop"]')
await page.waitForTimeout(300)
await page.screenshot({ path: `${out}/11-shop.png` })
await page.click('.shop [data-tab="ball"]')
await page.click('.shop [data-item="1"]')
await page.waitForTimeout(300)
await page.screenshot({ path: `${out}/12-shop-balls.png` })
await page.click('.shop [data-act="back"]')
await page.click('.results [data-act="menu"]')
await page.waitForFunction(() => window.__game.ui.screen === 'title')
await page.waitForTimeout(1000)
await page.screenshot({ path: `${out}/13-title-wallet.png` })
await page.click('[data-act="career"]')
await page.waitForTimeout(1000)
await page.screenshot({ path: `${out}/14-career.png` })
console.log('career', JSON.stringify(await page.evaluate(() => { const d = window.__game.save.data; return { coins: d.coins, league: d.league, record: d.record, trophies: d.trophies, balls: d.ownedBalls } })))
console.log('coach', JSON.stringify(await page.evaluate(() => window.__game.game.coach)))
console.log(JSON.stringify(await page.evaluate(() => window.__game.game.match)))
await page.context().close()
// Typing mode on a phone in landscape.
const phone = await open({ width: 844, height: 390 }, { deviceScaleFactor: 2, isMobile: true, hasTouch: true })
await phone.evaluate(() => window.__game.save.update({ answerMode: 'type', tutorialDone: true, playerName: 'Luka' }))
await phone.screenshot({ path: `${out}/p1-title.png` })
await phone.tap('[data-act="toLevel"]')
await phone.waitForTimeout(400)
await phone.screenshot({ path: `${out}/p2-level.png` })
await phone.tap('[data-act="start"]')
await next(phone)
await phone.waitForTimeout(300)
await phone.screenshot({ path: `${out}/p3-choose.png` })
await phone.tap('[data-card="0"]')
await phone.waitForFunction(() => window.__game.game.stage === 'problem')
const ans = await phone.evaluate(() => window.__game.game.problem.answer)
for (const d of String(ans)) await phone.tap(`[data-key="${d}"]`)
await phone.waitForTimeout(200)
await phone.screenshot({ path: `${out}/p4-type.png` })
await phone.tap('[data-key="ok"]')
await phone.waitForFunction(() => window.__game.game.match.answered > 0, null, { timeout: 10000 })
console.log('phone answered', await phone.evaluate(() => window.__game.game.match.correct))
await phone.context().close()
// Portrait phone.
const tall = await open({ width: 390, height: 844 }, { deviceScaleFactor: 2, isMobile: true, hasTouch: true })
await tall.screenshot({ path: `${out}/q1-title.png` })
await tall.tap('[data-act="toLevel"]')
await tall.waitForTimeout(300)
await tall.screenshot({ path: `${out}/q1b-team.png` })
await tall.tap('[data-act="teamDone"]')
await tall.tap('[data-act="start"]')
await next(tall)
await tall.waitForTimeout(300)
await tall.screenshot({ path: `${out}/q2-choose.png` })
await tall.tap('[data-card="0"]')
await tall.waitForFunction(() => window.__game.game.stage === 'problem')
await tall.waitForTimeout(300)
await tall.screenshot({ path: `${out}/q3-problem.png` })
console.log('errors', errors)
await browser.close()
