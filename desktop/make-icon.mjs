// Renders public/favicon.svg to build/icon.png and the Microsoft Store's tiles in build/appx (run after changing the logo): node desktop/make-icon.mjs
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const svg = readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8')
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 512, height: 512 } })
await page.setContent(`<style>body{margin:0}svg{display:block;width:512px;height:512px}</style>${svg}`)
await page.screenshot({ path: fileURLToPath(new URL('./build/icon.png', import.meta.url)), omitBackground: true })

// Logos on a clear background, sized as Windows asks for them. The mark takes up part of a large tile only.
const tiles = [
  ['StoreLogo', 50, 50, 1],
  ['Square44x44Logo', 44, 44, 1],
  ['Square44x44Logo.targetsize-256_altform-unplated', 256, 256, 1],
  ['Square44x44Logo.targetsize-48_altform-unplated', 48, 48, 1],
  ['Square44x44Logo.targetsize-32_altform-unplated', 32, 32, 1],
  ['Square44x44Logo.targetsize-24_altform-unplated', 24, 24, 1],
  ['Square44x44Logo.targetsize-16_altform-unplated', 16, 16, 1],
  ['Square44x44Logo.scale-200', 88, 88, 1],
  ['Square150x150Logo', 150, 150, 0.6],
  ['Square150x150Logo.scale-200', 300, 300, 0.6],
  ['Wide310x150Logo', 310, 150, 0.6],
  ['Wide310x150Logo.scale-200', 620, 300, 0.6],
]
for (const [name, width, height, part] of tiles) {
  const size = Math.round(Math.min(width, height) * part)
  await page.setViewportSize({ width, height })
  await page.setContent(`<style>body{margin:0;display:grid;place-items:center;width:${width}px;height:${height}px}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`)
  await page.screenshot({ path: fileURLToPath(new URL(`./build/appx/${name}.png`, import.meta.url)), omitBackground: true })
}
await browser.close()
