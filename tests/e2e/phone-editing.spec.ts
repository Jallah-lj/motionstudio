import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { ALL_FORMATS, BufferSource, EncodedPacketSink, Input } from 'mediabunny'
import { recordClip } from './helpers'

test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true })

/** A phone project with a clip that is red first and blue after. */
async function openClip(page: Page): Promise<void> {
  await page.goto('/')
  await page.getByTestId('template-blank-portrait').tap()
  await expect(page.getByTestId('welcome-dialog')).toHaveCount(0)
  await page.getByTestId('image-input').setInputFiles({ name: 'clip.mp4', mimeType: 'video/mp4', buffer: await recordClip(page) })
  await expect(page.getByTestId('layer-bar')).toHaveCount(1)
}

async function goTo(page: Page, frame: number): Promise<void> {
  const ruler = page.getByTestId('timeline-ruler')
  for (let now = Number(await ruler.getAttribute('aria-valuenow')); now !== frame; now = Number(await ruler.getAttribute('aria-valuenow'))) {
    const far = Math.abs(frame - now) >= 10
    await ruler.press(`${far ? 'Shift+' : ''}${frame > now ? 'ArrowRight' : 'ArrowLeft'}`)
  }
}

/** Red, green and blue in the middle of the canvas, or near its left edge. */
const colourAt = (page: Page, across: number) =>
  page.getByTestId('canvas-container').evaluate((container, share) => {
    const box = container.getBoundingClientRect()
    const scale = Number(container.getAttribute('data-scale'))
    const x = Number(container.getAttribute('data-origin-x')) + share * 1080 * scale
    const y = Number(container.getAttribute('data-origin-y')) + 960 * scale
    const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 })
    const context = canvas.getContext('2d')!
    // The first canvas has the pictures; the ones above it hold the handles.
    const source = container.querySelector('canvas')!
    const ratio = source.width / box.width
    context.drawImage(source, x * ratio, y * ratio, 1, 1, 0, 0, 1, 1)
    return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)]
  }, across)
const isRed = async (page: Page) => ((colour) => colour[0] > 150 && colour[2] < 100)(await colourAt(page, 0.5))
const isBlue = async (page: Page) => ((colour) => colour[2] > 150 && colour[0] < 100)(await colourAt(page, 0.5))

const openCrop = async (page: Page) => {
  await page.getByTestId('selection-adjust').tap()
  await page.getByRole('button', { name: 'Crop & size' }).click()
}

const setLeftCrop = async (page: Page, percent: number) => {
  await page.getByTestId('crop-left').fill(String(percent))
  await page.getByTestId('crop-left').press('Enter')
}

test('the canvas shows the picture at the cut while a clip is trimmed', async ({ page }) => {
  await openClip(page)
  await expect.poll(() => isRed(page)).toBe(true)
  const end = (await page.getByTestId('layer-trim-end').boundingBox())!
  await page.mouse.move(end.x + 3, end.y + 9)
  await page.mouse.down()
  await page.mouse.move(end.x - 5, end.y + 9, { steps: 3 })
  // Not released yet.
  await expect.poll(() => isBlue(page)).toBe(true)
  await page.mouse.up()
  await expect.poll(() => isBlue(page)).toBe(true)
})

test('a part can be cut out of a split clip, and the rest closes up', async ({ page }) => {
  await openClip(page)
  await goTo(page, 10)
  await page.getByTestId('split').tap()
  await goTo(page, 20)
  await page.getByTestId('split').tap()
  const bars = page.getByTestId('layer-bar')
  await expect(bars).toHaveCount(3)
  const starts = () => bars.evaluateAll((items) => items.map((item) => Number(item.getAttribute('data-in'))).sort((a, b) => a - b))
  expect(await starts()).toEqual([0, 10, 20])
  await page.locator('[data-testid="layer-bar"][data-in="10"]').click()
  await page.getByTestId('selection-ripple-delete').tap()
  await expect(bars).toHaveCount(2)
  await expect.poll(starts).toEqual([0, 10])
})

test('a clip in many pieces keeps few videos open and still shows each piece', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, serviceWorkers: 'block',
    userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Mobile Safari/537.36',
  })
  const page = await context.newPage()
  await page.addInitScript(() => {
    const videos = new Set<HTMLVideoElement>()
    Object.assign(window, { openVideos: () => [...videos].filter((video) => video.hasAttribute('src')).length })
    const create = document.createElement
    document.createElement = function (this: Document, ...args: unknown[]) {
      const element = Reflect.apply(create, this, args)
      if (element instanceof HTMLVideoElement) videos.add(element)
      return element
    } as typeof create
  })
  await openClip(page)
  for (const frame of [5, 10, 15, 20, 25, 30]) {
    await goTo(page, frame)
    await page.getByTestId('split').tap()
  }
  await expect(page.getByTestId('layer-bar')).toHaveCount(7)
  await goTo(page, 2)
  await expect.poll(() => isRed(page)).toBe(true)
  await goTo(page, 32)
  await expect.poll(() => isBlue(page)).toBe(true)
  expect(await page.evaluate(() => (window as unknown as { openVideos: () => number }).openVideos())).toBeLessThanOrEqual(3)
  await context.close()
})

test('cropping a side keeps the canvas filled, unless that is turned off', async ({ page }) => {
  await openClip(page)
  await openCrop(page)
  await setLeftCrop(page, 80)
  await expect.poll(async () => (await colourAt(page, 0.02))[1]).toBeLessThan(100)
  await expect.poll(async () => (await colourAt(page, 0.98))[1]).toBeLessThan(100)
  await setLeftCrop(page, 0)
  await page.getByTestId('crop-keep-filled').uncheck()
  await setLeftCrop(page, 80)
  await expect.poll(async () => (await colourAt(page, 0.02))[1]).toBeGreaterThan(200)
})

test('the export points out a canvas that shows around a crop, and fills it', async ({ page }) => {
  await openClip(page)
  await openCrop(page)
  await page.getByTestId('crop-keep-filled').uncheck()
  await setLeftCrop(page, 80)
  await page.getByTestId('export-open').click()
  await expect(page.getByTestId('export-check')).toContainText('The canvas shows around clip')
  await page.getByTestId('export-fill-canvas').click()
  await expect(page.getByTestId('export-fill-canvas')).toHaveCount(0)
})

test('messages show one at a time and repeat without piling up', async ({ page }) => {
  await openClip(page)
  await goTo(page, 0)
  await page.getByTestId('split').tap()
  await page.getByTestId('split').tap()
  const message = page.getByTestId('notification')
  await expect(message).toHaveCount(1)
  await expect(message).toContainText('Move the playhead over the clip')
  // It stays clear of the canvas.
  const [note, canvas] = [(await message.boundingBox())!, (await page.getByTestId('canvas-container').boundingBox())!]
  expect(note.y + note.height).toBeLessThanOrEqual(canvas.y + 1)
  await expect(message).toHaveCount(0, { timeout: 10_000 })
})

/** Lets the test take the encoder away the way a sleeping phone does: by an error, or by never answering. */
async function makeSleepy(page: Page): Promise<void> {
  await page.route('**/encoder.worker*.js', async (route) => {
    const response = await route.fetch()
    const code = `
let asleep = null
new BroadcastChannel('sleep').onmessage = (event) => { asleep = event.data }
const encode = VideoEncoder.prototype.encode
VideoEncoder.prototype.encode = function (...args) {
  if (asleep === 'error') throw new DOMException('Codec reclaimed due to inactivity.', 'QuotaExceededError')
  return encode.apply(this, args)
}
const post = self.postMessage.bind(self)
self.postMessage = (...args) => { if (asleep !== 'silent') post(...args) }`
    await route.fulfill({ response, body: `${code}\n${await response.text()}` })
  })
}
const setHidden = (page: Page, hidden: boolean) =>
  page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { value, configurable: true })
    Object.defineProperty(document, 'visibilityState', { value: value ? 'hidden' : 'visible', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)

for (const way of ['error', 'silent'] as const) {
  test(`an export survives the screen turning off (${way})`, async ({ page }) => {
    test.setTimeout(90_000)
    await makeSleepy(page)
    await page.goto('/')
    await page.getByTestId('template-shop-promo').tap()
    await page.getByTestId('export-open').tap()
    await page.getByTestId('export-scale').selectOption('0.25')
    const download = page.waitForEvent('download', { timeout: 80_000 })
    await page.getByTestId('export-start').tap()
    const bar = page.getByTestId('export-dialog').getByRole('progressbar')
    const done = async () => Number(await bar.getAttribute('aria-valuenow'))
    await expect.poll(done, { intervals: [20] }).toBeGreaterThan(170)
    const total = Number(await bar.getAttribute('aria-valuemax'))
    await setHidden(page, true)
    await page.evaluate((message) => new BroadcastChannel('sleep').postMessage(message), way)
    await page.waitForTimeout(500)
    await setHidden(page, false)

    const input = new Input({ source: new BufferSource(await readFile((await (await download).path())!)), formats: ALL_FORMATS })
    const track = (await input.getPrimaryVideoTrack())!
    const times: number[] = []
    for await (const packet of new EncodedPacketSink(track).packets()) times.push(packet.timestamp)
    times.sort((a, b) => a - b)
    // Every picture is there once, evenly spaced across the joins.
    expect(times).toHaveLength(total)
    const gap = times[1] - times[0]
    expect(Math.max(...times.slice(1).map((time, index) => Math.abs(time - times[index] - gap)))).toBeLessThan(0.002)
  })
}
