import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { recordClip } from './helpers'

test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true })

const start = async (page: Page) => {
  await page.goto('/')
  await page.getByTestId('template-blank-portrait').tap()
  await expect(page.getByTestId('welcome-dialog')).toHaveCount(0)
}
const clip = async (page: Page, name = 'clip.mp4') => ({ name, mimeType: 'video/mp4', buffer: await recordClip(page) })
const layers = (page: Page) => page.getByTestId('layer-count')

/** Keeps videos from ever reporting these events, as phones do that save power or data. */
const silence = (page: Page, events: string[]) =>
  page.evaluate((names) => {
    const listen = HTMLVideoElement.prototype.addEventListener
    HTMLVideoElement.prototype.addEventListener = function (this: HTMLVideoElement, type: string, ...rest: unknown[]) {
      if (!names.includes(type)) Reflect.apply(listen, this, [type, ...rest])
    } as typeof listen
    for (const name of names) Object.defineProperty(HTMLVideoElement.prototype, `on${name}`, { set() {}, configurable: true })
  }, events)

test('Photos adds a video to the canvas', async ({ page }) => {
  await start(page)
  await page.getByTestId('image-input').setInputFiles(await clip(page))
  await expect(layers(page)).toHaveText('1')
})

test('a video is added when the phone holds back its first picture', async ({ page }) => {
  await start(page)
  const file = await clip(page)
  await silence(page, ['loadeddata'])
  await page.getByTestId('image-input').setInputFiles(file)
  await expect(layers(page)).toHaveText('1', { timeout: 10_000 })
})

test('says so when a video never opens', async ({ page }) => {
  test.setTimeout(60_000)
  await start(page)
  const file = await clip(page)
  await silence(page, ['loadedmetadata', 'loadeddata', 'seeked', 'canplay'])
  await page.getByTestId('image-input').setInputFiles(file)
  await expect(page.getByText('Adding “clip.mp4”')).toBeVisible()
  await expect(page.getByText('took too long to open')).toBeVisible({ timeout: 30_000 })
})

test('videos imported in the Library go on the canvas, one after another', async ({ page }) => {
  await start(page)
  await page.getByTestId('tool-library').tap()
  await page.getByTestId('library-tab-media').tap()
  await page.getByTestId('media-input').setInputFiles([await clip(page, 'one.mp4'), await clip(page, 'two.mp4')])
  await expect(layers(page)).toHaveText('2')
  await expect(page.getByTestId('media-input')).toHaveCount(0)
  const bars = page.getByTestId('layer-bar')
  const starts = await bars.evaluateAll((items) => items.map((item) => Number(item.getAttribute('data-in'))).sort((a, b) => a - b))
  expect(starts[0]).toBe(0)
  expect(starts[1]).toBeGreaterThan(20)
})
