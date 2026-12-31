// Draws the picture of every template that has none yet, for /templates and shared links.
// Build first, run `npx vite preview --port 4188`, then: node scripts/make-posters.mjs [http://localhost:4188] [id ...]
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const [site = 'http://localhost:4188', ...chosen] = process.argv.slice(2)
const file = (id) => new URL(`../public/posters/${id}.jpg`, import.meta.url)
const frames = JSON.parse(readFileSync(new URL('../dist/template/frames.json', import.meta.url), 'utf8'))
const waiting = Object.entries(frames).filter(([id]) => (chosen.length ? chosen.includes(id) : !existsSync(file(id))))
const browser = await chromium.launch()
const work = async () => {
  const page = await browser.newPage({ viewport: { width: 1300, height: 850 }, serviceWorkers: 'block' })
  for (let next = waiting.shift(); next; next = waiting.shift()) {
    const [id, frame] = next
    await page.goto(`${site}/template/${id}`)
    // Moving the slider also pauses.
    await page.locator('input[type=range]').fill(String(frame))
    await page.locator(`[data-testid=share-stage][data-frame="${frame}"]`).waitFor()
    // Pictures and 3D may still be on their way.
    await page.waitForTimeout(900)
    const picture = await page.getByTestId('share-stage').evaluate((stage) => {
      const layers = [...stage.querySelectorAll('canvas')]
      const scale = 480 / Math.min(stage.offsetWidth, stage.offsetHeight)
      const out = Object.assign(document.createElement('canvas'), { width: Math.round(stage.offsetWidth * scale), height: Math.round(stage.offsetHeight * scale) })
      const context = out.getContext('2d')
      context.imageSmoothingQuality = 'high'
      for (const layer of layers) context.drawImage(layer, 0, 0, out.width, out.height)
      return out.toDataURL('image/jpeg', 0.8)
    })
    writeFileSync(file(id), Buffer.from(picture.split(',')[1], 'base64'))
    console.log(id)
  }
}
await Promise.all([work(), work(), work()])
await browser.close()
