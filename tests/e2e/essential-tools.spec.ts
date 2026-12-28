import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { encodeWav } from '../../src/audio/audio-data'
import { canvasPoint, clickCanvas, createObject, goToFrame, numberValue, openEditor, openLibrary, recordClip, setField, showPart } from './helpers'

async function addVideo(page: Page) {
  const buffer = await recordClip(page)
  await page.getByTestId('image-input').setInputFiles({ name: 'clip.mp4', mimeType: 'video/mp4', buffer })
  await expect(page.getByTestId('layer-count')).toHaveText('1')
}

/** A sound that is loud, silent for `pause` seconds and loud again. */
function speech(pause: number): Buffer {
  const rate = 48_000
  return Buffer.from(encodeWav(Float32Array.from({ length: rate * (2 + pause) }, (_, i) => (i < rate || i >= rate * (1 + pause) ? 0.1 * Math.sin((i * 2 * Math.PI * 300) / rate) : 0)), rate))
}

async function addSound(page: Page, pause = 1) {
  await openLibrary(page, 'effects')
  await page.getByTestId('sound-input').setInputFiles({ name: 'voice.wav', mimeType: 'audio/wav', buffer: speech(pause) })
  await expect(page.getByTestId('audio-clip')).toHaveCount(1)
  await page.getByTestId('audio-clip').click()
}

/** Counts the canvas pixels that are clearly of one colour. */
const count = (page: Page, colour: 'red' | 'yellow') =>
  page.evaluate((colour) => {
    const canvas = document.querySelector<HTMLCanvasElement>('[data-testid=canvas-container] canvas')!
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
    let found = 0
    for (let i = 0; i < data.length; i += 4) if (data[i] > 200 && data[i + 2] < 110 && (colour === 'red' ? data[i + 1] < 60 : data[i + 1] > 180)) found += 1
    return found
  }, colour)

test('freezes, reverses and ramps a video', async ({ page }) => {
  await openEditor(page)
  await addVideo(page)
  await goToFrame(page, 10)
  await showPart(page, 'speed')
  await page.getByTestId('freeze-frame').click()
  await expect(page.getByTestId('layer-count')).toHaveText('3')
  await page.keyboard.press('Control+z')
  await expect(page.getByTestId('layer-count')).toHaveText('1')

  // Red comes first; backwards, it comes last.
  await page.locator('[data-testid^=layer-bar]').first().click()
  await goToFrame(page, 4)
  await expect.poll(() => count(page, 'red')).toBeGreaterThan(1000)
  await showPart(page, 'speed')
  await page.getByTestId('reverse-video').click()
  await expect(page.getByTestId('reverse-video')).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => count(page, 'red')).toBeLessThan(100)
  await page.getByTestId('speed-ramp').click()
  await expect(page.getByTestId('ramp-length')).toBeVisible()
})

async function exported(page: Page): Promise<string> {
  await page.getByTestId('export-open').click()
  await page.getByTestId('export-scale').selectOption('0.25')
  const download = page.waitForEvent('download', { timeout: 60_000 })
  await page.getByTestId('export-start').click()
  return (await readFile(await (await download).path())).toString('base64')
}

test('exports a reversed video backwards', async ({ page }) => {
  test.setTimeout(90_000)
  await openEditor(page)
  await setField(page, 'scene-duration', '30')
  await addVideo(page)
  await showPart(page, 'speed')
  await page.getByTestId('reverse-video').click()
  const colours = await page.evaluate(async (data) => {
    const video = document.createElement('video')
    video.muted = true
    video.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), (char) => char.charCodeAt(0))], { type: 'video/mp4' }))
    await new Promise((resolve, reject) => ((video.onloadeddata = resolve), (video.onerror = reject)))
    const canvas = Object.assign(document.createElement('canvas'), { width: 32, height: 18 })
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    const at = async (seconds: number) => {
      const sought = new Promise((resolve) => (video.onseeked = resolve))
      video.currentTime = seconds
      await sought
      context.drawImage(video, 0, 0, 32, 18)
      const [red, , blue] = context.getImageData(16, 9, 1, 1).data
      return red > blue ? 'red' : 'blue'
    }
    return [await at(0.15), await at(0.9)]
  }, await exported(page))
  expect(colours).toEqual(['blue', 'red'])
})

test('lowers the music under a voice, also in the exported video', async ({ page }) => {
  test.setTimeout(90_000)
  await openEditor(page)
  await addSound(page, 2)
  const rate = 48_000
  const music = Buffer.from(encodeWav(Float32Array.from({ length: rate * 4 }, (_, i) => 0.3 * Math.sin((i * 2 * Math.PI * 1000) / rate)), rate))
  await page.getByTestId('sound-input').setInputFiles({ name: 'music.wav', mimeType: 'audio/wav', buffer: music })
  await expect(page.getByTestId('audio-clip')).toHaveCount(2)
  await page.getByTestId('audio-row').filter({ hasText: 'music' }).click()
  await setField(page, 'audio-start', '0')
  await page.getByTestId('duck').click()
  await expect(page.getByTestId('clear-levels')).toBeVisible()
  await page.keyboard.press('Escape')
  const [under, alone] = await page.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0))
    const samples = (await new OfflineAudioContext(1, 1, 48_000).decodeAudioData(bytes.buffer)).getChannelData(0)
    // How much of the music's own note there is around a moment.
    const note = (seconds: number) => {
      let [real, imaginary] = [0, 0]
      for (let i = 0; i < 4800; i += 1) {
        const value = samples[Math.round(seconds * 48_000) + i]
        real += value * Math.cos((i * 2 * Math.PI * 1000) / 48_000)
        imaginary += value * Math.sin((i * 2 * Math.PI * 1000) / 48_000)
      }
      return Math.hypot(real, imaginary) / 2400
    }
    return [note(0.5), note(2)]
  }, await exported(page))
  expect(alone).toBeGreaterThan(0.2)
  expect(under).toBeLessThan(alone * 0.6)
})

test('closes the gap after a deleted clip', async ({ page }) => {
  await openEditor(page)
  await addVideo(page)
  await goToFrame(page, 15)
  await page.keyboard.press('s')
  await expect(page.getByTestId('layer-count')).toHaveText('2')
  const bars = page.locator('[data-testid^=layer-bar]')
  const lefts = async () => (await Promise.all((await bars.all()).map(async (bar) => (await bar.boundingBox())!.x))).sort((a, b) => a - b)
  const [start] = await lefts()
  const boxes = await Promise.all((await bars.all()).map(async (bar) => (await bar.boundingBox())!.x))
  await bars.nth(boxes.indexOf(start)).click()
  await page.keyboard.press('Shift+Delete')
  await expect(page.getByTestId('layer-count')).toHaveText('1')
  await expect.poll(async () => Math.abs((await lefts())[0] - start)).toBeLessThan(2)
})

test('formats single words, bends text and moves its letters', async ({ page }) => {
  await openEditor(page)
  await createObject(page, 'text', 640, 360)
  await page.keyboard.press('Escape')
  await clickCanvas(page, 640, 360)
  await page.getByRole('button', { name: 'Curve and background', exact: true }).click()
  await showPart(page, 'text')
  await page.getByTestId('text-box').check()
  await page.getByTestId('text-bend').fill('60')
  await page.getByTestId('text-bend').blur()
  await showPart(page, 'motion')
  await page.getByTestId('text-motion-rise').click()
  await expect(page.getByTestId('text-motion-by-letter')).toBeVisible()
  await expect(page.getByTestId('text-motion-rise')).toHaveAttribute('aria-pressed', 'true')
  await page.getByTestId('text-motion-marker').click()
  await goToFrame(page, 60)
  await expect.poll(() => count(page, 'yellow')).toBeGreaterThan(100)
})

test('evens out a sound, cuts its pauses and changes the volume along the way', async ({ page }) => {
  await openEditor(page)
  await addSound(page)
  await page.getByTestId('even-level').click()
  await expect(page.getByTestId('enhance-level')).toBeVisible()
  expect(await numberValue(page, 'enhance-level')).toBeGreaterThan(0)

  const line = (await page.getByTestId('volume-line').boundingBox())!
  // Normal volume is drawn a third of the way down.
  const middle = [line.x + line.width / 2, line.y + line.height * 0.34] as const
  // Long enough after the click that selected the sound not to count as a double-click with it.
  await page.waitForTimeout(500)
  await page.mouse.click(...middle)
  await page.waitForTimeout(500)
  await expect(page.getByTestId('volume-point')).toHaveCount(0)
  await page.mouse.dblclick(...middle)
  await expect(page.getByTestId('volume-point')).toHaveCount(1)
  await page.getByTestId('volume-point').press('ArrowDown')
  await expect(page.getByTestId('volume-point')).toHaveAccessibleName('Volume point: 95 percent')
  await page.getByTestId('volume-point').dblclick()
  await expect(page.getByTestId('volume-point')).toHaveCount(0)

  await page.getByTestId('cut-pauses').click()
  await expect(page.getByTestId('audio-clip')).toHaveCount(2)
})

test('shows safe zones and guides, and snaps to a line', async ({ page }) => {
  await openEditor(page)
  await page.getByTestId('guides-menu').click()
  await expect(page.getByTestId('safe-zone-tiktok')).toBeDisabled()
  await page.getByTestId('toggle-rulers').check()
  await page.keyboard.press('Escape')
  const ruler = (await page.getByTestId('ruler-y').boundingBox())!
  const target = await canvasPoint(page, 300, 300)
  await page.mouse.move(ruler.x + 10, target.y)
  await page.mouse.down()
  await page.mouse.move(target.x, target.y, { steps: 6 })
  await page.mouse.up()
  await expect(page.getByTestId('canvas-guide')).toHaveCount(1)
  await page.keyboard.press('Control+z')
  await expect(page.getByTestId('canvas-guide')).toHaveCount(0)
})

test('pastes the look of one object onto another', async ({ page }) => {
  await openEditor(page)
  await createObject(page, 'rectangle', 300, 360)
  await showPart(page, 'basic')
  await page.getByTestId('prop-opacity').fill('40')
  await page.getByTestId('prop-opacity').press('Enter')
  await page.getByTestId('copy-look').click()
  await createObject(page, 'circle', 900, 360)
  await page.locator('body').press('Control+Alt+v')
  await expect(page.getByTestId('paste-look')).toBeVisible()
  await page.getByTestId('paste-look-confirm').click()
  await expect(page.getByTestId('paste-look')).toHaveCount(0)
  await showPart(page, 'basic')
  await expect(page.getByTestId('prop-opacity')).toHaveValue('40')
})
