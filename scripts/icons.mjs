import { mkdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
// Renders assets/icon.svg to the PNG icons the web app manifest and iOS need.
// Usage: pnpm icons   (CHROME overrides the browser path)
const root = new URL('..', import.meta.url)
const svg = readFileSync(new URL('assets/icon.svg', root), 'utf8')
const font = readFileSync(new URL('node_modules/@fontsource-variable/nunito/files/nunito-latin-wght-italic.woff2', root)).toString('base64')
const out = fileURLToPath(new URL('public/icons/', root))
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' })
const sizes = [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180], ['favicon-32.png', 32]]
for (const [name, size] of sizes) {
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  await page.setContent(`<style>@font-face{font-family:'Nunito Variable';src:url(data:font/woff2;base64,${font}) format('woff2');font-style:italic;font-weight:200 1000}
    html,body{margin:0;background:#0b1530}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(100)
  await page.screenshot({ path: out + name })
  await page.close()
}
await browser.close()
console.log('icons written to', out)
