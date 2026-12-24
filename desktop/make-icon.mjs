// Renders public/favicon.svg to build/icon.png (run after changing the logo): node desktop/make-icon.mjs
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const svg = readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8')
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 512, height: 512 } })
await page.setContent(`<style>body{margin:0}svg{display:block;width:512px;height:512px}</style>${svg}`)
await page.screenshot({ path: fileURLToPath(new URL('./build/icon.png', import.meta.url)), omitBackground: true })
await browser.close()
