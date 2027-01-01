import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { ALL_FORMATS, BufferSource, Input } from 'mediabunny'
import { encodeWav } from '../../src/audio/audio-data'
import { createObject, frameWidth, goToFrame, openEditor, openLibrary, readStored, setField, showPart } from './helpers'

async function addSound(page: Page, id: string, tab: 'music' | 'effects'): Promise<void> {
  await openLibrary(page, tab)
  if (tab === 'effects') await page.getByTestId(`add-sound-${id}`).click()
  else {
    await page.getByTestId('song-loops').click()
    await page.locator(`[data-song$="${id}"]`).getByTestId('song-add').click()
  }
  await expect(page.getByTestId('audio-properties')).toBeVisible()
  await page.getByTestId('library-close').click()
}

async function dragBy(page: Page, target: Locator, dx: number, at?: { x: number; y: number }): Promise<void> {
  const box = (await target.boundingBox())!
  const [x, y] = [box.x + (at?.x ?? box.width / 2), box.y + (at?.y ?? box.height / 2)]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y, { steps: 5 })
  await page.mouse.up()
}

/** Records every sound the page starts: [seconds until it plays, position in the sound]. */
async function recordSounds(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const started: [number, number][] = []
    ;(window as unknown as { started: typeof started }).started = started
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (when = 0, offset = 0, duration?: number) {
      if (this.context instanceof AudioContext) started.push([when - this.context.currentTime, offset])
      return start.call(this, when, offset, duration)
    }
  })
}
const startedSounds = (page: Page) => page.evaluate(() => (window as unknown as { started: [number, number][] }).started)

async function exportMp4(page: Page): Promise<Input> {
  const downloadPromise = page.waitForEvent('download', { timeout: 100_000 })
  await page.getByTestId('export-start').click()
  const bytes = await readFile((await (await downloadPromise).path())!)
  return new Input({ source: new BufferSource(bytes), formats: ALL_FORMATS })
}

test.describe('sounds', () => {
  test('adds, moves, trims, saves and deletes a sound', async ({ page }) => {
    await openEditor(page)
    await addSound(page, 'success', 'effects')
    const clip = page.getByTestId('audio-clip')
    await expect(clip).toHaveAttribute('data-start', '0')
    await expect(clip.locator('canvas')).toHaveCount(1)
    await dragBy(page, clip, 10 * (await frameWidth(page)))
    await expect(clip).toHaveAttribute('data-start', '10')
    await dragBy(page, page.getByTestId('audio-trim-start'), 5 * (await frameWidth(page)))
    await expect(clip).toHaveAttribute('data-start', '15')
    await expect(clip).toHaveAttribute('data-duration', '1.033')
    await setField(page, 'audio-fade-out', '0.5')
    await setField(page, 'audio-volume', '60')
    await expect(page.getByTestId('save-status')).toHaveText('Saved')
    const saved = JSON.parse((await readStored(page, 'projects'))!)
    expect(saved.scenes[0].audio[0]).toMatchObject({ startFrame: 15, volume: 0.6, fadeOut: 0.5 })
    await page.reload()
    await expect(clip).toHaveAttribute('data-start', '15')
    await page.getByTestId('audio-row').click()
    await page.keyboard.press('Delete')
    await expect(clip).toHaveCount(0)
    await page.keyboard.press('Control+z')
    await expect(clip).toHaveCount(1)
  })

  test('plays in time with the playhead and again on each loop', async ({ page }) => {
    await recordSounds(page)
    await openEditor(page)
    await setField(page, 'scene-duration', '30')
    await addSound(page, 'pop', 'effects')
    await setField(page, 'audio-start', '15')
    await page.getByTestId('timeline-play').click()
    await expect.poll(async () => (await startedSounds(page)).length, { timeout: 6000 }).toBeGreaterThanOrEqual(3)
    await page.getByTestId('timeline-play').click()
    const count = (await startedSounds(page)).length
    // The sound sits half a second into a one-second scene.
    for (const [delay, offset] of (await startedSounds(page)).slice(1)) {
      expect(delay).toBeGreaterThan(0.35)
      expect(delay).toBeLessThanOrEqual(0.51)
      expect(offset).toBe(0)
    }
    await page.waitForTimeout(1200)
    expect(await startedSounds(page)).toHaveLength(count)
  })

  test('imports a sound file and refuses other files', async ({ page }) => {
    await openEditor(page)
    await openLibrary(page, 'music')
    await page.getByTestId('music-tab-mine').click()
    await page.getByTestId('sound-input').setInputFiles({ name: 'song.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('<script>alert(1)</script>') })
    await expect(page.getByText('Unsupported sound type')).toBeVisible()
    const tone = Float32Array.from({ length: 48_000 * 8 }, (_, i) => Math.sin(i / 20) * 0.5)
    await page.getByTestId('sound-input').setInputFiles({ name: 'my tone.wav', mimeType: 'audio/wav', buffer: Buffer.from(encodeWav(tone, 48_000)) })
    await expect(page.getByTestId('audio-row')).toHaveText('my tone')
    await expect(page.getByTestId('audio-clip')).toHaveAttribute('data-duration', '8.000')
    await page.getByTestId('fit-scene-to-sound').click()
    await expect(page.getByTestId('current-frame')).toContainText('/ 239')
  })

  test('exports an MP4 with the sound in the right place', async ({ page }) => {
    await openEditor(page)
    await setField(page, 'scene-duration', '30')
    await createObject(page, 'circle', 640, 360)
    await page.keyboard.press('Escape')
    await addSound(page, 'error', 'effects')
    await setField(page, 'audio-start', '15')
    await page.getByTestId('export-open').click()
    await page.getByTestId('export-scale').selectOption('0.25')
    const input = await exportMp4(page)
    const audio = (await input.getPrimaryAudioTrack())!
    expect(audio).not.toBeNull()
    expect(await input.computeDuration()).toBeCloseTo(1, 0)
    expect(await audio.computeDuration()).toBeGreaterThan(0.95)
    // Decode it again in the browser and compare the silent and sounding halves.
    const loudness = await page.evaluate(async (data) => {
      const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0))
      const samples = (await new OfflineAudioContext(1, 1, 48_000).decodeAudioData(bytes.buffer)).getChannelData(0)
      const peak = (from: number, to: number) => samples.slice(from * 48_000, to * 48_000).reduce((max, value) => Math.max(max, Math.abs(value)), 0)
      return [peak(0, 0.4), peak(0.55, 0.65)]
    }, await inputBase64(input))
    expect(loudness[0]).toBeLessThan(0.02)
    expect(loudness[1]).toBeGreaterThan(0.4)
  })
})

async function inputBase64(input: Input): Promise<string> {
  const source = input.source as BufferSource & { _bytes?: Uint8Array }
  if (!source._bytes) throw new Error('No bytes')
  return Buffer.from(source._bytes).toString('base64')
}

test.describe('CapCut-style tools', () => {
  test('8K export makes a real 7680 × 4320 video', async ({ page }) => {
    test.setTimeout(120_000)
    await openEditor(page)
    await setField(page, 'scene-duration', '3')
    await createObject(page, 'circle', 640, 360)
    await page.getByTestId('export-open').click()
    await page.getByTestId('export-scale').selectOption({ label: '8K · 7680 × 4320' })
    await expect(page.getByTestId('export-summary')).toContainText('7680 × 4320 px')
    await expect(page.getByTestId('export-summary')).toContainText(/H\.26[45]|VP9|AV1/, { timeout: 20_000 })
    const input = await exportMp4(page)
    const video = (await input.getPrimaryVideoTrack())!
    expect([video.codedWidth, video.codedHeight].map((size, i) => size >= [7680, 4320][i])).toEqual([true, true])
    expect((await video.computePacketStats()).packetCount).toBe(3)
  })

  test('typewriter, text styles, transitions and splitting', async ({ page }) => {
    await openEditor(page)
    await page.keyboard.press('l')
    await expect(page.getByTestId('library-panel')).toBeVisible()
    await openLibrary(page, 'text')
    await page.getByTestId('text-style-neonPink').click()
    await showPart(page, 'look')
    await expect(page.getByTestId('prop-shadow')).toBeChecked()
    await showPart(page, 'motion')
    await page.getByTestId('preset-typewriter').click()
    await page.getByTestId('timeline-expand').click()
    await expect(page.locator('[data-testid=keyframe][data-property=reveal]')).toHaveCount(2)

    await goToFrame(page, 60)
    await page.keyboard.press('s')
    await expect(page.getByTestId('layer-bar')).toHaveCount(2)
    await expect(page.getByTestId('layer-bar').first()).toHaveAttribute('data-in', '60')
    await dragBy(page, page.getByTestId('layer-trim-end').first(), -5 * (await frameWidth(page)))
    await expect(page.getByTestId('layer-bar').first()).toHaveAttribute('data-out', /^14\d$/)

    await openLibrary(page, 'transitions')
    await page.getByTestId('transition-group-screen').click()
    await page.getByTestId('transition-curtain').click()
    await expect(page.getByTestId('timeline-row')).toHaveCount(4)
  })

  test('resizing a scaled object keeps its scale', async ({ page }) => {
    await openEditor(page)
    await createObject(page, 'rectangle', 640, 360)
    await setField(page, 'prop-scale', '200')
    const canvas = page.getByTestId('canvas-container')
    const scale = Number(await canvas.getAttribute('data-scale'))
    const box = (await canvas.boundingBox())!
    const origin = { x: box.x + Number(await canvas.getAttribute('data-origin-x')), y: box.y + Number(await canvas.getAttribute('data-origin-y')) }
    // Right edge of a 240-wide box at 200%, dragged outwards by 100 canvas pixels.
    await page.mouse.move(origin.x + (640 + 240) * scale, origin.y + 360 * scale)
    await page.mouse.down()
    await page.mouse.move(origin.x + (640 + 340) * scale, origin.y + 360 * scale, { steps: 6 })
    await page.mouse.up()
    await expect(page.getByTestId('prop-scale')).toHaveValue('200')
    expect(Number(await page.getByTestId('prop-width').inputValue())).toBeCloseTo(290, -1)
  })
})
