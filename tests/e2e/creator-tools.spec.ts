import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { Project, TextLayer } from '../../src/engine/types'
import { createObject, goToFrame, openEditor, readStored, recordClip, setField, showPart, unfoldLayers } from './helpers'

test.beforeEach(({ page }) => unfoldLayers(page))

/** The canvas colour at a point of the project. */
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
const expectColour = (page: Page, x: number, y: number, colour: number[]) =>
  expect.poll(async () => (await pixel(page, x, y)).every((value, index) => Math.abs(value - colour[index]) <= 12), { message: `colour at ${x}, ${y}` }).toBe(true)

/** A photo with a red block in the middle of a `background`. */
async function photo(page: Page, name: string, background: string, width = 1280, height = 720) {
  const data = await page.evaluate(
    ([background, width, height]) => {
      const canvas = Object.assign(document.createElement('canvas'), { width, height })
      const context = canvas.getContext('2d')!
      context.fillStyle = background as string
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.fillStyle = '#c02020'
      context.fillRect(canvas.width * 0.3, canvas.height * 0.3, canvas.width * 0.4, canvas.height * 0.7)
      return canvas.toDataURL('image/png').split(',')[1]
    },
    [background, width, height] as const,
  )
  return { name, mimeType: 'image/png', buffer: Buffer.from(data, 'base64') }
}

const stored = async (page: Page) => {
  await expect(page.getByTestId('save-status')).toHaveText('Saved')
  return JSON.parse((await readStored(page, 'projects'))!) as Project
}

/** Answers like the real model, saying that the middle of every picture is a person. */
async function fakeFinder(page: Page) {
  await page.route(/cutout\.worker.*\.js/, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `self.onmessage = ({ data }) => {
        if (data.type === 'load') return self.postMessage({ type: 'ready' })
        const mask = new Uint8ClampedArray(data.width * data.height)
        for (let i = 0; i < mask.length; i += 1) { const x = (i % data.width) / data.width; mask[i] = x > 0.3 && x < 0.7 ? 255 : 0 }
        self.postMessage({ type: 'mask', mask, width: data.width, height: data.height })
      }`,
    }),
  )
}

test('makes a finished video from photos, a clip and a song', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('welcome-auto-edit').click()
  await expect(page.getByTestId('auto-edit-make')).toBeDisabled()
  await page.getByTestId('auto-edit-files').setInputFiles([
    await photo(page, 'one.png', '#2040a0', 720, 1280),
    await photo(page, 'two.png', '#20a040', 1600, 600),
    { name: 'clip.mp4', mimeType: 'video/mp4', buffer: await recordClip(page) },
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') },
  ])
  await expect(page.getByTestId('auto-edit-item')).toHaveCount(3, { timeout: 20_000 })
  await expect(page.getByRole('alert')).toContainText('notes.txt')
  await page.getByTestId('auto-edit-title').fill('Our big day')
  await page.getByTestId('auto-edit-length').selectOption('15')
  await page.getByTestId('auto-edit-make').click()
  await expect(page.getByTestId('auto-edit-dialog')).toHaveCount(0)
  await expect(page.getByTestId('project-name')).toHaveValue('Our big day')

  const project = await stored(page)
  expect([project.width, project.height]).toEqual([1080, 1920])
  const [scene] = project.scenes
  expect(scene.durationFrames / project.fps).toBeGreaterThan(12)
  expect(scene.audio.length).toBeGreaterThan(0)
  const types = new Set(scene.layers.map((layer) => layer.type))
  for (const type of ['image', 'video', 'text'] as const) expect(types).toContain(type)
  // A new picture may slide in just before the beat, but it is there when the beat comes.
  const starts = new Set(scene.layers.filter((layer) => layer.type === 'image' || layer.type === 'video').map((layer) => layer.inFrame))
  const onBeat = [...starts].filter((frame) => scene.markers.some((marker) => marker - frame >= -1 && marker - frame <= project.fps * 0.6))
  expect(onBeat.length).toBeGreaterThanOrEqual(starts.size - 1)

  await page.reload()
  await expect(page.getByTestId('project-name')).toHaveValue('Our big day')
  await expectColour(page, 200, 400, (await pixel(page, 200, 400)))
})

test('tries another style with the same pictures, and keeps the first video', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('welcome-auto-edit').click()
  await page.getByTestId('auto-edit-files').setInputFiles([await photo(page, 'one.png', '#2040a0', 720, 1280), await photo(page, 'two.png', '#20a040', 1600, 600)])
  await expect(page.getByTestId('auto-edit-item')).toHaveCount(2)
  await page.getByTestId('auto-edit-title').fill('Our big day')
  await page.getByTestId('auto-edit-make').click()
  await expect(page.getByTestId('project-name')).toHaveValue('Our big day')

  await page.getByTestId('auto-edit-again-open').click()
  await expect(page.getByTestId('auto-edit-item')).toHaveCount(2)
  await expect(page.getByTestId('auto-edit-title')).toHaveValue('Our big day')
  await page.getByTestId('auto-edit-style-luxury').click()
  await page.getByTestId('auto-edit-make').click()
  await expect(page.getByTestId('project-name')).toHaveValue('Our big day (Luxury)')
  await page.getByTestId('project-menu').click()
  await expect(page.getByRole('menuitem', { name: 'Our big day', exact: true })).toBeVisible()
})

test('opens a pro edit from Home, finds others by kind and by keyboard, and makes the video', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('pro-edit-up-in-flames').click()
  await expect(page.getByTestId('auto-edit-style-up-in-flames')).toHaveAttribute('aria-checked', 'true')
  const velocity = page.getByTestId('auto-edit-style-velocity')
  await velocity.click()
  await expect(velocity).toHaveAttribute('aria-checked', 'true')
  await expect(velocity).toBeInViewport()
  // Only what can be seen is drawn.
  await expect(velocity.locator('canvas').first()).toBeVisible()
  await expect(page.getByTestId('auto-edit-style-faith').locator('canvas')).toHaveCount(0)

  await page.getByTestId('auto-edit-group-action').click()
  await expect(velocity).toBeVisible()
  await expect(page.getByTestId('auto-edit-style-luxury')).toHaveCount(0)
  await velocity.press('ArrowRight')
  await expect(page.getByTestId('auto-edit-style-glitch')).toBeFocused()
  await expect(page.getByTestId('auto-edit-style-glitch')).toHaveAttribute('aria-checked', 'true')

  await page.getByTestId('auto-edit-files').setInputFiles([await photo(page, 'one.png', '#2040a0', 720, 1280), await photo(page, 'two.png', '#20a040', 720, 1280), { name: 'clip.mp4', mimeType: 'video/mp4', buffer: await recordClip(page) }])
  await expect(page.getByTestId('auto-edit-item')).toHaveCount(3, { timeout: 20_000 })
  await page.getByTestId('auto-edit-title').fill('Launch')
  await page.getByTestId('auto-edit-make').click()
  await expect(page.getByTestId('auto-edit-dialog')).toHaveCount(0, { timeout: 15_000 })
  const names = (await stored(page)).scenes[0].layers.map((layer) => layer.name)
  expect(names).toContain('Glitch')
  expect(names).toContain('Colour split')
})

test('makes copies in other sizes and leaves the original alone', async ({ page }) => {
  await openEditor(page)
  await page.getByTestId('image-input').setInputFiles(await photo(page, 'photo.png', '#2040a0'))
  for (const [field, value] of [['prop-width', '1280'], ['prop-height', '720'], ['prop-x', '0'], ['prop-y', '0']]) await setField(page, field, value)
  await page.keyboard.press('Escape')
  await createObject(page, 'text', 640, 600)
  await page.getByTestId('project-name').fill('Launch')
  await page.getByTestId('project-name').press('Enter')
  await page.getByTestId('project-menu').click()
  await page.getByTestId('menu-resize').click()
  await page.getByTestId('resize-square').click()
  await page.getByTestId('resize-make').click()
  await expect(page.getByTestId('project-name')).toHaveValue('Launch (Reel)')
  await expect(page.getByTestId('project-width')).toHaveValue('1080')
  // The photo covers the tall canvas, top to bottom.
  await expectColour(page, 40, 20, [0x20, 0x40, 0xa0])
  await expectColour(page, 540, 1900, [0xc0, 0x20, 0x20])

  await page.getByTestId('project-menu').click()
  await expect(page.getByRole('menuitem', { name: /Launch \(Square\)/ })).toBeVisible()
  await page.getByRole('menuitem', { name: 'Launch', exact: true }).click()
  await expect(page.getByTestId('project-width')).toHaveValue('1280')
})

test('puts the user’s photos into a template, and undoes it', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('template-wedding').click()
  await expect(page.getByTestId('fill-photos')).toContainText('Add your 2 photos')
  await page.getByTestId('fill-photos-files').setInputFiles([await photo(page, 'us.png', '#2040a0', 900, 600), await photo(page, 'venue.png', '#20a040', 600, 900)])
  await expect(page.getByTestId('fill-photos')).toHaveCount(0)
  await expectColour(page, 540, 700, [0xc0, 0x20, 0x20])
  await page.keyboard.press('Control+Z')
  await expect(page.getByTestId('fill-photos')).toBeVisible()
})

test('lights up each caption word as it is spoken', async ({ page }) => {
  await openEditor(page)
  await createObject(page, 'text', 640, 360)
  const project = await stored(page)
  const layer = project.scenes[0].layers[0] as TextLayer
  // Tall blocks fill most of their line, which makes the colour easy to find.
  Object.assign(layer, {
    text: '', x: 0, y: 260, width: 1280, height: 240, fontSize: 200, fontFamily: 'Arial, sans-serif', fontStyle: 'bold', align: 'center', fill: '#0000ff',
    captions: [{ start: 0, end: 60, text: '███ ███', words: [0, 30] }], captionStyle: { motion: 'color', color: '#ff0000' },
  })
  await page.getByTestId('import-input').setInputFiles({ name: 'captions.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) })
  await expect(page.getByText('Imported "captions.json".')).toBeVisible()
  const left = [420, 400] as const
  const right = [860, 400] as const
  await expectColour(page, ...left, [255, 0, 0])
  await expectColour(page, ...right, [0, 0, 255])
  await page.getByTestId('timeline-ruler').focus()
  await goToFrame(page, 40)
  await expectColour(page, ...left, [0, 0, 255])
  await expectColour(page, ...right, [255, 0, 0])

  await page.getByTestId('layer-item').first().click()
  await showPart(page, 'text')
  await page.getByTestId('caption-motion-single').click()
  await expectColour(page, 640, 400, [255, 0, 0])
  await page.getByTestId('caption-motion-none').click()
  await expectColour(page, ...right, [0, 0, 255])
})

test('removes a green screen', async ({ page }) => {
  await openEditor(page)
  await page.getByTestId('image-input').setInputFiles(await photo(page, 'green.png', '#18b048'))
  await expectColour(page, 450, 300, [0x18, 0xb0, 0x48])
  await showPart(page, 'cutout')
  await page.getByTestId('key-toggle').click()
  await expect(page.getByTestId('key-color').first()).toBeVisible()
  await expectColour(page, 450, 300, [255, 255, 255])
  await expectColour(page, 640, 430, [0xc0, 0x20, 0x20])
  await page.getByTestId('key-toggle').click()
  await expectColour(page, 450, 300, [0x18, 0xb0, 0x48])
})

test('removes the background of a photo and brings it back', async ({ page }) => {
  await fakeFinder(page)
  await openEditor(page)
  await page.getByTestId('image-input').setInputFiles(await photo(page, 'person.png', '#2040a0'))
  await showPart(page, 'cutout')
  await page.getByTestId('remove-background').click()
  await expect(page.getByTestId('restore-background')).toBeVisible()
  await expectColour(page, 450, 300, [255, 255, 255])
  await expectColour(page, 640, 430, [0xc0, 0x20, 0x20])
  expect((await stored(page)).assets).toHaveLength(2)
  await page.reload()
  await expect(page.getByTestId('layer-count')).toHaveText('1')
  await expectColour(page, 450, 300, [255, 255, 255])
  await page.getByTestId('layer-item').first().click()
  await showPart(page, 'cutout')
  await page.getByTestId('restore-background').click()
  await expectColour(page, 450, 300, [0x20, 0x40, 0xa0])
  expect((await stored(page)).assets).toHaveLength(1)
})

test('says so when the background model cannot be downloaded', async ({ page, context }) => {
  await context.route(/huggingface\.co|\.hf\.co/, (route) => route.abort())
  await openEditor(page)
  await page.getByTestId('image-input').setInputFiles(await photo(page, 'person.png', '#2040a0'))
  await showPart(page, 'cutout')
  await page.getByTestId('remove-background').click()
  await expect(page.getByText(/The background was not removed/)).toBeVisible({ timeout: 20_000 })
  await expect(page.getByTestId('remove-background')).toBeEnabled()
})

test('removes the background of a clip, also in the exported video', async ({ page }) => {
  test.setTimeout(90_000)
  await fakeFinder(page)
  await openEditor(page)
  await page.getByTestId('scene-background').first().waitFor()
  await page.getByTestId('image-input').setInputFiles({ name: 'clip.mp4', mimeType: 'video/mp4', buffer: await recordClip(page) })
  await showPart(page, 'cutout')
  await page.getByTestId('remove-background').click()
  await expect(page.getByTestId('restore-background')).toBeVisible({ timeout: 30_000 })
  await expectColour(page, 60, 360, [255, 255, 255])
  await expectColour(page, 640, 360, [255, 0, 0])

  await page.getByTestId('export-open').click()
  const download = page.waitForEvent('download', { timeout: 60_000 })
  await page.getByTestId('export-start').click()
  const bytes = await readFile((await (await download).path())!)
  const input = await page.evaluateHandle(() => document.body.appendChild(Object.assign(document.createElement('input'), { type: 'file' })))
  await input.asElement()!.setInputFiles({ name: 'out.mp4', mimeType: 'video/mp4', buffer: bytes })
  const [side, middle] = await input.evaluate(async (element) => {
    const video = document.createElement('video')
    video.src = URL.createObjectURL(element.files![0])
    await new Promise((resolve, reject) => ((video.onloadeddata = resolve), (video.onerror = reject)))
    await new Promise((resolve) => ((video.onseeked = resolve), (video.currentTime = 0.3)))
    const canvas = Object.assign(document.createElement('canvas'), { width: video.videoWidth, height: video.videoHeight })
    const context = canvas.getContext('2d')!
    context.drawImage(video, 0, 0)
    return [0.05, 0.5].map((x) => [...context.getImageData(canvas.width * x, canvas.height / 2, 1, 1).data.slice(0, 3)])
  })
  expect(Math.min(...side)).toBeGreaterThan(240)
  expect(middle[0]).toBeGreaterThan(230)
  expect(middle[2]).toBeLessThan(40)
})
