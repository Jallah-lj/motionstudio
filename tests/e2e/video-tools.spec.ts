import { LOOKS } from '../../src/engine/layer-looks'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { encodeWav } from '../../src/audio/audio-data'
import { readFile } from 'node:fs/promises'
import { createObject, goToFrame, openEditor, openLibrary, readStored, recordClip, showPart } from './helpers'

/** The canvas colour at a fraction of the stage's width and height. */
const pixel = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([x, y]) => {
      const box = document.querySelector('[data-testid=canvas-container]')! as HTMLElement
      const canvas = box.querySelector('canvas')!
      const ratio = canvas.width / canvas.clientWidth
      const { originX, originY, scale } = box.dataset
      const at = (origin: string, size: number) => Math.round((Number(origin) + size * Number(scale)) * ratio)
      return [...canvas.getContext('2d')!.getImageData(at(originX!, x), at(originY!, y), 1, 1).data.slice(0, 3)]
    },
    [x, y],
  )

/** Graphics hardware rounds colours a little differently. */
const near = (a: number[], b: number[]) => a.every((value, index) => Math.abs(value - b[index]) <= 2)

/** Adds a 1280 × 720 photo of one colour, filling the canvas. */
async function addPhoto(page: Page, colour: string) {
  const data = await page.evaluate((colour) => {
    const canvas = document.createElement('canvas')
    canvas.width = 1280
    canvas.height = 720
    const context = canvas.getContext('2d')!
    context.fillStyle = colour
    context.fillRect(0, 0, 1280, 720)
    return canvas.toDataURL('image/png').split(',')[1]
  }, colour)
  await page.getByTestId('image-input').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') })
  await expect(page.getByTestId('layer-count')).toHaveText('1')
}

/** Drum hits at 120 bpm. */
function drums(seconds: number): Buffer {
  const rate = 48_000
  const samples = new Float32Array(rate * seconds)
  for (let beat = 0; beat < seconds * 2; beat += 1) {
    for (let i = 0; i < 5000; i += 1) samples[beat * (rate / 2) + i] = Math.sin((i * 2 * Math.PI * 70) / rate) * Math.exp(-i / 1500) * 0.8
  }
  return Buffer.from(encodeWav(samples, rate))
}

const addDrums = async (page: Page, seconds: number) => {
  await openLibrary(page, 'effects')
  await page.getByTestId('sound-input').setInputFiles({ name: 'drums.wav', mimeType: 'audio/wav', buffer: drums(seconds) })
  await expect(page.getByTestId('audio-clip')).toHaveCount(1)
}

async function open(page: Page, section: string) {
  await showPart(page, section === 'Crop and size' ? 'basic' : 'look')
  const heading = page.getByRole('button', { name: section, exact: true })
  if ((await heading.getAttribute('aria-expanded')) === 'false') await heading.click()
}

test('fixes the light and smooths only skin', async ({ page }) => {
  await openEditor(page)
  await addPhoto(page, '#26221e')
  await open(page, 'Light and colour')
  const dark = await pixel(page, 640, 360)
  await showPart(page, 'look')
  await page.getByTestId('fix-light').click()
  await expect.poll(async () => (await pixel(page, 640, 360))[0]).toBeGreaterThan(dark[0] + 8)
  await page.getByTestId('look-none').click()
  await expect.poll(() => pixel(page, 640, 360)).toEqual(dark)
  await page.getByTestId('adjust-shadows').fill('80')
  await page.getByTestId('adjust-shadows').press('Enter')
  await expect.poll(async () => (await pixel(page, 640, 360))[0]).toBeGreaterThan(dark[0] + 8)
  // Every look shows the photo itself.
  await expect(page.locator('[data-testid^=look-] canvas')).toHaveCount(LOOKS.length)

  const patches = await page.evaluate(async () => {
    const load = async (paint: (x: number, y: number) => string) => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 400, height: 400 })
      const context = canvas.getContext('2d')!
      for (let i = 0; i < 10_000; i += 1) {
        const [x, y] = [i % 100, Math.floor(i / 100)]
        context.fillStyle = paint(x, y)
        context.fillRect(x * 4, y * 4, 4, 4)
      }
      return canvas.toDataURL('image/png').split(',')[1]
    }
    const spots = (x: number, y: number) => (x + y) % 2 === 0
    return [await load((x, y) => (spots(x, y) ? '#8a5a3e' : '#7c4e34')), await load((x, y) => (spots(x, y) ? '#3e6a8a' : '#345c7c'))]
  })
  const contrast = () => page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('[data-testid=canvas-container] canvas')!
    const { data } = canvas.getContext('2d')!.getImageData(canvas.width / 2 - 20, canvas.height / 2 - 20, 40, 40)
    const reds = Array.from({ length: 1600 }, (_, index) => data[index * 4 + 1])
    return Math.max(...reds) - Math.min(...reds)
  })
  const change = async (patch: string) => {
    await page.getByTestId('image-input').setInputFiles({ name: 'patch.png', mimeType: 'image/png', buffer: Buffer.from(patch, 'base64') })
    await showPart(page, 'look')
    await expect(page.getByTestId('adjust-skin')).toBeVisible()
    await expect.poll(contrast).toBeGreaterThan(5)
    const before = await contrast()
    await page.getByTestId('adjust-skin').fill('100')
    await page.getByTestId('adjust-skin').press('Enter')
    await page.waitForTimeout(300)
    return (await contrast()) / before
  }
  expect(await change(patches[0])).toBeLessThan(0.7)
  expect(await change(patches[1])).toBeGreaterThan(0.9)
})

test('never stores a photo the browser hands back empty', async ({ page }) => {
  await page.addInitScript(() => {
    // Like a phone out of memory: the first large picture is not drawn, and nothing says so.
    const draw = CanvasRenderingContext2D.prototype.drawImage
    let failed = false
    CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...parts: unknown[]) {
      if (!failed && parts[0] instanceof ImageBitmap && this.canvas.width >= 600) return void (failed = true)
      return Reflect.apply(draw, this, parts)
    } as typeof draw
  })
  await openEditor(page)
  const jpeg = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 })
    const context = canvas.getContext('2d')!
    context.fillStyle = '#4060c0'
    context.fillRect(0, 0, 1280, 720)
    return canvas.toDataURL('image/jpeg', 1).split(',')[1]
  })
  await page.getByTestId('image-input').setInputFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg, 'base64') })
  await expect(page.getByTestId('layer-count')).toHaveText('1')
  await expect.poll(async () => (await pixel(page, 640, 360)).every((value, index) => Math.abs(value - [0x40, 0x60, 0xc0][index]) <= 4)).toBe(true)
})

test('colours and crops a photo, and undoes it', async ({ page }) => {
  await openEditor(page)
  await addPhoto(page, '#4060c0')
  await expect.poll(async () => near(await pixel(page, 640, 360), [0x40, 0x60, 0xc0])).toBe(true)
  await open(page, 'Light and colour')
  await showPart(page, 'look')
  await page.getByTestId('look-bw').click()
  await expect.poll(async () => new Set(await pixel(page, 640, 360)).size).toBe(1)
  await page.keyboard.press('Control+Z')
  await expect.poll(async () => near(await pixel(page, 640, 360), [0x40, 0x60, 0xc0])).toBe(true)

  await showPart(page, 'look')
  await page.getByTestId('adjust-brightness').fill('60')
  await page.getByTestId('adjust-brightness').press('Enter')
  await expect.poll(async () => (await pixel(page, 640, 360))[0]).toBeGreaterThan(0x55)

  await open(page, 'Crop and size')
  const before = await pixel(page, 640, 360)
  expect(await pixel(page, 820, 360)).toEqual(before)
  await showPart(page, 'basic')
  await page.getByTestId('crop-1:1').click()
  await expect.poll(() => pixel(page, 820, 360)).not.toEqual(before)
  expect(await pixel(page, 640, 360)).toEqual(before)
  await expect(page.getByTestId('save-status')).toHaveText('Saved')
  await page.reload()
  await expect(page.getByTestId('layer-count')).toHaveText('1')
  await expect.poll(() => pixel(page, 640, 360)).toEqual(before)
})

test('fills a shape with a gradient', async ({ page }) => {
  await openEditor(page)
  await createObject(page, 'rectangle', 640, 360)
  await showPart(page, 'basic')
  await page.getByTestId('prop-fill').first().waitFor()
  await page.getByTestId('prop-gradient').selectOption('linear')
  await page.getByTestId('gradient-color').first().waitFor()
  const top = await pixel(page, 640, 300)
  const bottom = await pixel(page, 640, 420)
  expect(bottom[0] + bottom[1] + bottom[2]).toBeGreaterThan(top[0] + top[1] + top[2] + 60)
  await page.getByTestId('prop-gradient').selectOption('none')
  await expect.poll(async () => JSON.stringify(await pixel(page, 640, 300)) === JSON.stringify(await pixel(page, 640, 420))).toBe(true)
})

test('marks the beats of music and snaps to them', async ({ page }) => {
  await openEditor(page)
  await addDrums(page, 6)
  await page.keyboard.press('l')
  await page.getByTestId('mark-beats').click()
  await expect(page.getByText(/Marked 1\d beats/)).toBeVisible()
  const project = JSON.parse((await expect(page.getByTestId('save-status')).toHaveText('Saved'), await readStored(page, 'projects'))!)
  const { markers } = project.scenes[0] as { markers: number[] }
  const gaps = markers.slice(1).map((frame, index) => frame - markers[index])
  for (const gap of gaps) expect(Math.abs(gap - project.fps / 2)).toBeLessThanOrEqual(1)

  // Clicking just beside a marker lands on it; with Alt it doesn't.
  const frame = page.getByTestId('timeline-ruler')
  await goToFrame(page, markers[2] + 1)
  await expect(frame).toHaveAttribute('aria-valuenow', String(markers[2]))
  await page.keyboard.down('Alt')
  await goToFrame(page, markers[2] + 1)
  await page.keyboard.up('Alt')
  await expect(frame).toHaveAttribute('aria-valuenow', String(markers[2] + 1))
  await page.getByTestId('clear-markers').click()
  await expect(page.getByTestId('timeline-marker')).toHaveCount(0)
  await page.keyboard.press('m')
  await expect(page.getByTestId('timeline-marker')).toHaveCount(1)
})

test('zooms the timeline, also for very long scenes', async ({ page }) => {
  await openEditor(page)
  await page.getByTestId('scene-duration').fill('900000')
  await page.getByTestId('scene-duration').press('Enter')
  await createObject(page, 'rectangle', 640, 360)
  const width = async () => (await page.getByTestId('layer-bar').boundingBox())!.width
  const start = await width()
  await page.getByTestId('timeline-fit').click()
  await expect.poll(width).toBeLessThan(1400)
  await page.getByTestId('timeline-zoom-in').click()
  await expect.poll(width).toBeGreaterThan(1000)
  const box = (await page.getByTestId('timeline-ruler').boundingBox())!
  await page.mouse.move(box.x + 200, box.y + 10)
  await page.keyboard.down('Control')
  for (let i = 0; i < 6; i += 1) await page.mouse.wheel(0, -400)
  await page.keyboard.up('Control')
  await expect.poll(width).toBeGreaterThan(50_000)
  expect(start).toBeGreaterThan(50_000)
  // The page itself must not have been zoomed.
  expect(await page.evaluate(() => window.visualViewport!.scale)).toBe(1)
})

test('explains when the speech model cannot be downloaded', async ({ page, context }) => {
  await context.route(/huggingface\.co|\.hf\.co/, (route) => route.abort())
  await openEditor(page)
  await openLibrary(page, 'captions')
  await expect(page.getByTestId('make-captions')).toBeDisabled()
  await addDrums(page, 2)
  await openLibrary(page, 'captions')
  await page.getByTestId('make-captions').click()
  await expect(page.getByText(/Captions could not be made/)).toBeVisible({ timeout: 20_000 })
  await expect(page.getByTestId('make-captions')).toBeEnabled()
})

test.describe('exported videos', () => {
  test.use({ actionTimeout: 10_000 })

  /** Exports and returns what the file shows and lasts, as a player sees it. */
  async function exportAndWatch(page: Page, times: number[]) {
    const download = page.waitForEvent('download', { timeout: 80_000 })
    await page.getByTestId('export-start').click()
    const bytes = await readFile((await (await download).path())!)
    expect(bytes.subarray(4, 8).toString()).toBe('ftyp')
    const file = await page.evaluateHandle(() => document.body.appendChild(Object.assign(document.createElement('input'), { type: 'file' })))
    await file.asElement()!.setInputFiles({ name: 'out.mp4', mimeType: 'video/mp4', buffer: bytes })
    return file.evaluate(async (input, times) => {
      const video = document.createElement('video')
      const ready = new Promise((resolve, reject) => ((video.onloadeddata = resolve), (video.onerror = () => reject(new Error(video.error?.message)))))
      video.src = URL.createObjectURL(input.files![0])
      await ready
      const canvas = document.createElement('canvas')
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      const context = canvas.getContext('2d')!
      const colours: number[][] = []
      for (const time of times) {
        await new Promise((resolve) => ((video.onseeked = resolve), (video.currentTime = time)))
        context.drawImage(video, 0, 0)
        colours.push([...context.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data.slice(0, 3)])
      }
      return { colours, duration: video.duration }
    }, times)
  }

  test('blend neighbouring pictures in smooth slow motion', async ({ page }) => {
    test.setTimeout(90_000)
    await openEditor(page)
    await page.getByTestId('image-input').setInputFiles({ name: 'clip.mp4', mimeType: 'video/mp4', buffer: await recordClip(page) })
    await showPart(page, 'basic')
    await expect(page.getByTestId('prop-video-info')).toContainText('320 × 180')
    await showPart(page, 'speed')
    await page.getByTestId('speed-0.25').click()
    await expect(page.getByTestId('prop-smooth')).toBeChecked()
    // Somewhere around 2.4 seconds red turns blue: with blending there are purple pictures in between.
    const times = Array.from({ length: 21 }, (_, index) => 2 + index / 30)
    const isPurple = ([red, , blue]: number[]) => red > 40 && blue > 40
    await page.getByTestId('export-open').click()
    expect((await exportAndWatch(page, times)).colours.some(isPurple)).toBe(true)
    await page.getByTestId('prop-smooth').uncheck()
    await page.getByTestId('export-open').click()
    expect((await exportAndWatch(page, times)).colours.some(isPurple)).toBe(false)
  })

  test('keep slow motion and colours', async ({ page }) => {
    test.setTimeout(90_000)
    await openEditor(page)
    await page.getByTestId('image-input').setInputFiles({ name: 'clip.mp4', mimeType: 'video/mp4', buffer: await recordClip(page) })
    await showPart(page, 'basic')
    await expect(page.getByTestId('prop-video-info')).toContainText('320 × 180')
    await expect(page.getByTestId('clip-thumbnails')).toBeVisible()
    await showPart(page, 'speed')
    await page.getByTestId('speed-0.5').click()
    await page.getByTestId('export-open').click()
    // Red lasts 0.6 seconds in the clip, so 1.2 at half speed.
    const slow = await exportAndWatch(page, [0.9, 1.6])
    expect(slow.colours[0][0]).toBeGreaterThan(200)
    expect(slow.colours[1][2]).toBeGreaterThan(200)
    await expect(page.getByTestId('export-start')).toHaveCount(0)
    await showPart(page, 'look')
    await page.getByTestId('look-bw').click()
    await page.getByTestId('export-open').click()
    const { colours } = await exportAndWatch(page, [0.9])
    expect(Math.max(...colours[0]) - Math.min(...colours[0])).toBeLessThan(12)
  })

  test('can be long', async ({ page }) => {
    test.setTimeout(110_000)
    await openEditor(page)
    await page.getByTestId('project-fps').fill('10')
    await page.getByTestId('project-fps').press('Enter')
    await page.getByTestId('scene-duration').fill('2100')
    await page.getByTestId('scene-duration').press('Enter')
    await createObject(page, 'rectangle', 640, 360)
    await addDrums(page, 6)
    await page.getByTestId('export-open').click()
    await page.getByTestId('export-scale').selectOption('0.25')
    const { duration, colours } = await exportAndWatch(page, [205])
    expect(duration).toBeGreaterThan(209)
    expect(duration).toBeLessThan(211)
    expect(Math.min(...colours[0])).toBeLessThan(240)
  })
})
