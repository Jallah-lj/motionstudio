import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openEditor, setField, showPart } from './helpers'

/** A white disc on green, 480 × 320. */
const disc = async (page: Page) =>
  Buffer.from(
    await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 480
      canvas.height = 320
      const context = canvas.getContext('2d')!
      context.fillStyle = '#1c7a34'
      context.fillRect(0, 0, 480, 320)
      context.fillStyle = '#ffffff'
      context.beginPath()
      context.arc(240, 160, 90, 0, Math.PI * 2)
      context.fill()
      return canvas.toDataURL('image/png').split(',')[1]
    }),
    'base64',
  )

/** The same disc, smaller, moving to the right for a second. */
const movingDisc = async (page: Page) =>
  Buffer.from(
    await page.evaluate(async () => {
      const canvas = document.createElement('canvas')
      canvas.width = 480
      canvas.height = 320
      const context = canvas.getContext('2d')!
      const draw = (x: number) => {
        context.fillStyle = '#1c7a34'
        context.fillRect(0, 0, 480, 320)
        context.fillStyle = '#ffffff'
        context.beginPath()
        context.arc(x, 160, 60, 0, Math.PI * 2)
        context.fill()
      }
      draw(140)
      const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: 'video/webm' })
      const parts: Blob[] = []
      recorder.ondataavailable = ({ data }) => parts.push(data)
      const stopped = new Promise((resolve) => (recorder.onstop = resolve))
      recorder.start()
      for (let i = 0; i <= 30; i += 1) {
        draw(140 + i * 5)
        await new Promise((resolve) => setTimeout(resolve, 33))
      }
      recorder.stop()
      await stopped
      const bytes = new Uint8Array(await new Blob(parts).arrayBuffer())
      return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))
    }),
    'base64',
  )

/** How well what is kept covers the white disc, 0..1. */
const kept = (page: Page) =>
  page.getByTestId('brush-canvas').evaluate((element) => {
    const canvas = element as HTMLCanvasElement
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
    let both = 0
    let either = 0
    for (let i = 0; i < data.length; i += 4) {
      const there = data[i + 3] > 200
      const white = data[i + 3] > 0 && data[i] > 150
      if (there && white) both += 1
      if (there || white) either += 1
    }
    return both / either
  })

/** Draws a wobbly circle and comes back to its beginning. */
async function drawAround(page: Page, x: number, y: number, radius: number) {
  const box = (await page.getByTestId('brush-canvas').boundingBox())!
  const unit = box.width / 480
  for (let i = 0; i <= 40; i += 1) {
    const angle = (i / 40) * Math.PI * 2
    const away = radius + (i % 40 === 0 ? 0 : Math.sin(i * 1.7) * 3)
    await page.mouse.move(box.x + (x + Math.cos(angle) * away) * unit, box.y + (y + Math.sin(angle) * away) * unit)
    if (i === 0) await page.mouse.down()
  }
  await page.mouse.up()
}

test('a rough pencil line cuts a photo out exactly', async ({ page }) => {
  await openEditor(page)
  await page.getByTestId('image-input').setInputFiles({ name: 'disc.png', mimeType: 'image/png', buffer: await disc(page) })
  await showPart(page, 'cutout')
  await page.getByTestId('open-brush').click()
  await expect(page.getByTestId('brush-save')).toBeDisabled()
  await drawAround(page, 240, 160, 93)
  await page.getByTestId('cut-only').click()
  await expect.poll(() => kept(page)).toBeGreaterThan(0.97)
  await page.getByTestId('brush-undo').click()
  // The line is there again, to be corrected.
  await expect(page.getByTestId('cut-only')).toBeVisible()
  await expect.poll(() => kept(page)).toBeLessThan(0.5)
  await page.getByTestId('cut-only').click()
  await page.getByTestId('brush-save').click()
  await expect(page.getByTestId('restore-background')).toBeVisible()
})

test('a pencil line follows a video and cuts it out', async ({ page }) => {
  test.setTimeout(60_000)
  await openEditor(page)
  await page.getByTestId('image-input').setInputFiles({ name: 'disc.webm', mimeType: 'video/webm', buffer: await movingDisc(page) })
  await showPart(page, 'cutout')
  await page.getByTestId('open-brush').click()
  await expect(page.getByText('Opening the video')).toHaveCount(0)
  await expect(page.getByTestId('cut-follow')).toBeDisabled()
  await drawAround(page, 140, 160, 63)
  await page.getByTestId('cut-follow').click()
  await expect(page.getByTestId('cut-save')).toBeVisible({ timeout: 30_000 })
  for (const time of ['0.3', '0.6', '0.9']) {
    await page.getByTestId('cut-time').fill(time)
    await expect.poll(() => kept(page)).toBeGreaterThan(0.9)
  }
  // A change has to be followed again before it can be saved.
  await page.getByTestId('line-action').selectOption('remove')
  await expect(page.getByTestId('cut-save')).toHaveCount(0)
  await page.getByTestId('brush-undo').click()
  await expect(page.getByTestId('cut-save')).toBeVisible()
  await page.getByTestId('cut-save').click()
  await expect(page.getByTestId('video-cut-dialog')).toHaveCount(0, { timeout: 30_000 })
  await expect(page.getByTestId('restore-background')).toBeVisible()
})

test('both pencil screens fit a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await openEditor(page)
  await page.getByTestId('image-input').setInputFiles({ name: 'disc.webm', mimeType: 'video/webm', buffer: await movingDisc(page) })
  await page.getByTestId('selection-adjust').click()
  await showPart(page, 'cutout')
  await page.getByTestId('open-brush').click()
  await expect(page.getByText('Opening the video')).toHaveCount(0)
  await drawAround(page, 140, 160, 63)
  await expect(page.getByTestId('line-add')).toBeVisible()
  await expect(page.getByTestId('cut-follow')).toBeInViewport({ ratio: 1 })
  expect((await page.getByTestId('brush-canvas').boundingBox())!.height).toBeGreaterThan(120)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})

test('a picture fades into and takes on the colours of what is behind', async ({ page }) => {
  await openEditor(page)
  await page.getByTestId('image-input').setInputFiles({ name: 'disc.png', mimeType: 'image/png', buffer: await disc(page) })
  for (const [id, value] of [['prop-x', '0'], ['prop-y', '0'], ['prop-width', '1280'], ['prop-height', '720']]) await setField(page, id, value)
  const pixel = (x: number, y: number) =>
    page.evaluate(
      ([x, y]) => {
        const container = document.querySelector<HTMLElement>('[data-testid=canvas-container]')!
        const canvas = container.querySelector('canvas')!
        const ratio = canvas.width / canvas.clientWidth
        const at = (origin: string, value: number) => Math.round((Number(origin) + value * Number(container.dataset.scale)) * ratio)
        return [...canvas.getContext('2d')!.getImageData(at(container.dataset.originX!, x), at(container.dataset.originY!, y), 1, 1).data.slice(0, 3)]
      },
      [x, y] as const,
    )
  // Colours may come out a step off after scaling.
  const green = async (x: number) => Math.max(...(await pixel(x, 100)).map((value, i) => Math.abs(value - [28, 122, 52][i])))
  await expect.poll(() => green(1250)).toBeLessThan(4)
  await showPart(page, 'look')
  await page.getByTestId('fade-right').click()
  // White canvas shows through on the right only.
  await expect.poll(async () => (await pixel(1250, 100))[0]).toBeGreaterThan(230)
  expect(await green(200)).toBeLessThan(4)
  await page.getByTestId('fade-into').selectOption('color')
  await expect.poll(async () => (await pixel(1250, 100))[1]).toBeLessThan(20)
  await page.getByTestId('fade-off').click()
  await page.getByTestId('mix-multiply').click()
  await expect(page.getByTestId('mix-multiply')).toHaveAttribute('aria-pressed', 'true')
  await page.getByTestId('match-colors').click()
  await expect(page.getByText('Matched to the canvas colour')).toBeVisible()
})
