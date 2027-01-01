import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openEditor, openLibrary, showPart } from './helpers'

const picture = async (page: Page, width: number, height: number) => ({
  name: 'shoe.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    await page.evaluate(
      ([w, h]) => {
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const context = canvas.getContext('2d')!
        context.fillStyle = '#2040a0'
        context.fillRect(0, 0, w, h)
        return canvas.toDataURL('image/png').split(',')[1]
      },
      [width, height] as const,
    ),
    'base64',
  ),
})

// A pretend microphone that beeps.
test.use({ permissions: ['microphone'], launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } })

/** The colour in the middle of the painting area, as r,g,b,a. */
const painted = (page: Page, x: number, y: number) =>
  page.getByTestId('brush-canvas').evaluate((element, at) => {
    const canvas = element as HTMLCanvasElement
    return [...canvas.getContext('2d')!.getImageData(canvas.width * at[0], canvas.height * at[1], 1, 1).data]
  }, [x, y] as const)

test('cuts out anything by hand, undoes a stroke and can fix it again', async ({ page }) => {
  await openEditor(page)
  await page.getByTestId('image-input').setInputFiles(await picture(page, 600, 400))
  await showPart(page, 'cutout')
  await page.getByTestId('open-brush').click()
  await expect(page.getByTestId('brush-save')).toBeDisabled()
  await expect.poll(async () => (await painted(page, 0.5, 0.5))[3]).toBe(255)
  const box = (await page.getByTestId('brush-canvas').boundingBox())!
  await page.getByTestId('brush-erase').click()
  const stroke = async (y: number) => {
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * y)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * y, { steps: 6 })
    await page.mouse.up()
  }
  await stroke(0.5)
  await expect.poll(async () => (await painted(page, 0.5, 0.5))[3]).toBeLessThan(90)
  await stroke(0.2)
  await expect.poll(async () => (await painted(page, 0.5, 0.2))[3]).toBeLessThan(90)
  await page.getByTestId('brush-undo').click()
  await expect.poll(async () => (await painted(page, 0.5, 0.2))[3]).toBe(255)
  expect((await painted(page, 0.5, 0.5))[3]).toBeLessThan(90)
  await page.getByTestId('brush-save').click()
  await expect(page.getByTestId('restore-background')).toBeVisible()

  // The erased part can be painted back in from the original photo.
  await page.getByTestId('open-brush').click()
  await expect.poll(async () => (await painted(page, 0.5, 0.5))[3]).toBeLessThan(90)
  await page.getByTestId('brush-keep').click()
  await stroke(0.5)
  await expect.poll(async () => await painted(page, 0.5, 0.5)).toEqual([32, 64, 160, 255])
  await page.getByTestId('brush-save').click()
  await page.getByTestId('restore-background').click()
  await expect(page.getByTestId('remove-background')).toBeVisible()
})

test('a brand is remembered and goes on the video', async ({ page }) => {
  await openEditor(page)
  await openLibrary(page, 'brand')
  await expect(page.getByTestId('brand-add-logo')).toBeDisabled()
  await page.getByTestId('brand-name').fill('Kigali Cakes')
  await page.getByTestId('brand-logo-input').setInputFiles(await picture(page, 1500, 900))
  await page.getByTestId('brand-add-color').click()
  await page.getByTestId('brand-titleFont').selectOption({ label: 'Georgia' })
  await expect(page.getByTestId('brand-add-logo')).toBeEnabled()
  await page.reload()
  await openLibrary(page, 'brand')
  await expect(page.getByTestId('brand-name')).toHaveValue('Kigali Cakes')
  await page.getByTestId('brand-add-logo').click()
  await page.getByTestId('brand-add-title').click()
  await expect(page.getByTestId('layer-count')).toHaveText('2')
  await showPart(page, 'text')
  await expect(page.getByTestId('text-font')).toHaveValue(/Georgia/)
  await showPart(page, 'basic')
  await expect(page.getByTestId('brand-swatch').first()).toHaveAttribute('aria-pressed', 'true')
})

test('an occasion shows songs that can be added with their credit', async ({ page }) => {
  await page.route('https://archive.org/download/**', (route) => route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' } }))
  await openEditor(page)
  await openLibrary(page, 'music')
  await page.getByRole('button', { name: 'For videos' }).click()
  await page.getByTestId('songs-wedding').click()
  await expect(page.getByTestId('song-collection')).toContainText('Canon in D Major')
  await expect(page.getByTestId('music-add')).toHaveCount(6)
  await page.getByTestId('music-add').first().click()
  await expect(page.getByText(/could not be downloaded/)).toBeVisible()
  await page.getByTestId('songs-wedding').click()
  await expect(page.getByTestId('song-collection')).toHaveCount(0)
})

test.describe('with a microphone', () => {
  test('records a voice at the playhead', async ({ page }) => {
    await openEditor(page)
    await openLibrary(page, 'music')
    await page.getByTestId('record-voice').click()
    await expect(page.getByTestId('voice-recording')).toContainText('0:02', { timeout: 10_000 })
    await page.getByTestId('voice-stop').click()
    await expect(page.getByTestId('audio-clip')).toHaveCount(1)
    await expect(page.getByTestId('audio-row')).toHaveText('Voice 1')
    await page.getByTestId('record-voice').click()
    await expect(page.getByTestId('voice-recording')).toBeVisible()
    await page.getByTestId('voice-cancel').click()
    await expect(page.getByTestId('record-voice')).toBeVisible()
    await expect(page.getByTestId('audio-clip')).toHaveCount(1)
  })
})

test('says what to do when the microphone is refused', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError'))
  })
  await openEditor(page)
  await openLibrary(page, 'music')
  await page.getByTestId('record-voice').click()
  await expect(page.getByText(/may not use the microphone/)).toBeVisible()
})

test('the library fills the width of a phone in every section', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openEditor(page)
  await openLibrary(page, 'media')
  for (const tab of ['effects', 'text', 'decor', 'transitions', 'stickers', 'brand'] as const) {
    await openLibrary(page, tab)
    expect((await page.getByTestId('library-panel').boundingBox())!.width).toBe(390)
  }
})

test('the brush fits a small phone with Save in sight', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await openEditor(page)
  await page.getByTestId('image-input').setInputFiles(await picture(page, 400, 600))
  await page.getByTestId('selection-adjust').click()
  await showPart(page, 'cutout')
  await page.getByTestId('open-brush').click()
  await expect(page.getByTestId('brush-save')).toBeInViewport({ ratio: 1 })
  expect((await page.getByTestId('brush-canvas').boundingBox())!.height).toBeGreaterThan(140)
})
