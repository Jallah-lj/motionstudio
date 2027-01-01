import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { createObject, goToFrame, openEditor, openLibrary, readStored, recordClip, setField, showPart } from './helpers'

const readout = (page: Page) => page.getByTestId('timeline-ruler').getAttribute('aria-valuenow').then(Number)

const project = async (page: Page) => JSON.parse((await readStored(page, 'projects')) ?? 'null') as { scenes: { layers: Record<string, unknown>[] }[] }

async function openTransitions(page: Page) {
  await page.getByTestId('timeline-transitions').click()
  await page.getByTestId('transition-group-basic').click()
  await expect(page.getByTestId('layer-transition-fade')).toBeVisible()
}

test('adds, adjusts and removes a transition without touching keyframes', async ({ page }) => {
  await openEditor(page)
  await setField(page, 'scene-duration', '60')
  await createObject(page, 'rectangle', 300, 300)
  await showPart(page, 'basic')
  await page.getByTestId('prop-x-keyframe').click()
  await expect(page.getByTestId('save-status')).toHaveText('Saved')
  const stored = async () => (await project(page)).scenes[0].layers[0]
  await expect.poll(async () => JSON.stringify((await stored())?.animation ?? '')).toContain('"frame":0')
  const before = await stored()

  await openTransitions(page)
  await page.getByTestId('layer-transition-slideUp').click()
  // It plays once and leaves the playhead where the rectangle is in place.
  await expect(page.getByTestId('layer-transition-slideUp')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: /^Play/ }).first()).toBeVisible({ timeout: 5000 })
  await expect.poll(() => readout(page)).toBe(18)

  await setField(page, 'transition-seconds', '1')
  await page.getByTestId('transition-more').click()
  await setField(page, 'transition-distance', '250')
  await page.getByTestId('transition-curve-gentle').click()
  await expect.poll(async () => (await stored()).enter).toMatchObject({ kind: 'slideUp', frames: 30, curve: 'gentle', state: { y: 250 } })
  await expect(page.getByTestId('transition-mark-enter')).toBeVisible()

  // Typing a position in the middle of the transition sets the position, not where the transition had it.
  await goToFrame(page, 6)
  await expect(page.getByTestId('prop-x')).toHaveValue(String(before.x))

  await openTransitions(page)
  await page.getByTestId('layer-transition-none').click()
  await expect.poll(async () => (await stored()).enter).toBeNull()
  expect({ ...(await stored()) }).toEqual(before)
})

test('slow motion takes longer, keeps the playhead in step and leaves the project alone', async ({ page }) => {
  await openEditor(page)
  await setField(page, 'scene-duration', '600')
  await createObject(page, 'rectangle', 300, 300)
  await expect.poll(async () => (await project(page)).scenes[0].layers.length).toBe(1)
  const before = await project(page)

  const framesPerSecond = async () => {
    await goToFrame(page, 0)
    return page.evaluate(async () => {
      const ruler = document.querySelector('[data-testid=timeline-ruler]')!
      const playhead = document.querySelector<HTMLElement>('[data-testid=playhead]')!
      const frame = () => Number(ruler.getAttribute('aria-valuenow'))
      ;(document.querySelector('[aria-label^="Play ("]') as HTMLElement).click()
      const next = () => new Promise(requestAnimationFrame)
      while (frame() < 2) await next()
      const [at, start] = [performance.now(), frame()]
      const places = new Set<string>()
      while (performance.now() - at < 1500) {
        places.add(playhead.style.left)
        await next()
      }
      const result = { rate: ((frame() - start) / (performance.now() - at)) * 1000, places: places.size }
      ;(document.querySelector('[aria-label^="Pause ("]') as HTMLElement).click()
      return result
    })
  }
  expect((await framesPerSecond()).rate).toBeCloseTo(30, -0.6)
  for (const speed of [0.5, 0.25]) {
    await page.getByTestId('playback-speed').click()
    await page.getByTestId(`playback-speed-${speed}`).click()
    await page.keyboard.press('Escape')
    const { rate, places } = await framesPerSecond()
    expect(Math.abs(rate - 30 * speed)).toBeLessThan(2)
    // Pictures between the frames, not the same one held longer.
    expect(places).toBeGreaterThan(1.5 * 30 * speed * 1.3)
  }
  await page.getByTestId('playback-speed').click()
  await setField(page, 'playback-speed-custom', '0.4')
  await expect(page.getByTestId('playback-speed-note')).toContainText('20.0 s plays in 50.0 s')
  await page.getByTestId('playback-speed-1').click()
  await expect(page.getByTestId('playback-speed')).toContainText('1×')
  expect(await project(page)).toEqual(before)
})

test('exports the transition in slow motion exactly as the editor draws it', async ({ page }) => {
  test.setTimeout(60_000)
  await openEditor(page)
  await setField(page, 'scene-duration', '30')
  await createObject(page, 'rectangle', 640, 360)
  await openTransitions(page)
  await page.getByTestId('layer-transition-slideRight').click()
  await setField(page, 'transition-seconds', '0.8')
  await page.getByTestId('playback-speed').click()
  await page.getByTestId('playback-speed-0.5').click()
  await page.keyboard.press('Escape')

  /** Left edge of the rectangle, in canvas units, on the picture drawn at a frame. */
  const editorEdge = async (frame: number) => {
    await goToFrame(page, frame)
    await page.waitForTimeout(80)
    return page.evaluate(edgeOf)
  }
  // Before frame 6 it is still too faint to measure.
  const edges = [await editorEdge(6), await editorEdge(10), await editorEdge(28)]
  expect(edges[0]).toBeLessThan(edges[1])

  await page.getByTestId('export-open').click()
  await expect(page.getByTestId('export-speed')).toHaveValue('0.5')
  await page.getByTestId('export-format-gif').click()
  await page.getByTestId('export-fps').selectOption('10')
  await page.getByTestId('export-scale').selectOption('0.5')
  await expect(page.getByTestId('export-summary')).toContainText('2.00 s · 20 frames')
  const download = page.waitForEvent('download')
  await page.getByTestId('export-start').click()
  const gif = await readFile((await (await download).path())!)
  // Ten pictures a second at half speed: picture n shows frame 1.5 n.
  const drawn = await page.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))
    const decoder = new ImageDecoder({ data: bytes, type: 'image/gif' })
    const at: number[] = []
    for (const [index, frame] of [[4, 6], [8, 12], [16, 24]]) {
      const { image } = await decoder.decode({ frameIndex: index })
      const canvas = new OffscreenCanvas(image.displayWidth, image.displayHeight)
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      const row = context.getImageData(0, canvas.height / 2, canvas.width, 1).data
      let x = 0
      while (x < canvas.width && row[x * 4] > 215) x += 1
      at.push((x / canvas.width) * 1280, frame)
    }
    return at
  }, gif.toString('base64'))
  await expect(page.getByTestId('export-dialog')).toHaveCount(0)
  for (let index = 0; index < drawn.length; index += 2) expect(Math.abs(drawn[index] - (await editorEdge(drawn[index + 1])))).toBeLessThan(6)
})

test('blends two clips without a gap, and slow motion stretches picture and sound alike', async ({ page }) => {
  test.setTimeout(60_000)
  await openEditor(page)
  await page.getByTestId('image-input').setInputFiles({ name: 'clip.mp4', mimeType: 'video/mp4', buffer: await recordClip(page) })
  await showPart(page, 'basic')
  await expect(page.getByTestId('prop-video-info')).toContainText('320 × 180')
  await goToFrame(page, 18)
  await page.keyboard.press('s')
  await expect(page.getByTestId('layer-bar')).toHaveCount(2)
  await page.locator('[data-testid=layer-bar][data-in="18"]').click()
  await openTransitions(page)
  await expect(page.getByTestId('layer-transition-crossfade')).toBeEnabled()
  await page.getByTestId('layer-transition-crossfade').click()
  await setField(page, 'transition-seconds', '0.4')
  await expect(page.getByTestId('transition-joined')).toHaveCount(1)
  // The first clip now stays under the second one while it appears.
  await expect(page.locator('[data-testid=layer-bar][data-in="0"]')).toHaveAttribute('data-out', '30')

  await openLibrary(page, 'music')
  await page.getByTestId('song-loops').click()
  await page.getByTestId('song-add').first().click()
  await expect(page.getByTestId('audio-clip')).toHaveCount(1)
  await page.getByTestId('library-close').click()
  const frames = Number(await page.getByTestId('timeline-ruler').getAttribute('aria-valuemax')) + 1
  const wanted = (frames * 2) / 30
  await page.getByTestId('playback-speed').click()
  await page.getByTestId('playback-speed-0.5').click()
  await page.keyboard.press('Escape')
  await page.getByTestId('export-open').click()
  await expect(page.getByTestId('export-summary')).toContainText(`${wanted.toFixed(2)} s · ${frames * 2} frames`)
  const download = page.waitForEvent('download')
  await page.getByTestId('export-start').click()
  const file = await readFile((await (await download).path())!)
  const { seconds, sound, darkest, seen } = await page.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))
    const video = document.createElement('video')
    video.muted = true
    video.src = URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }))
    await new Promise((resolve) => (video.onloadeddata = resolve))
    const context = new OffscreenCanvas(32, 18).getContext('2d')!
    let brightest = 255
    const seen: number[][] = []
    for (let at = 1.02; at < 2.3; at += 0.1) {
      let clip = 0
      // A busy player can say it has moved before it has the picture. A gap in the file is there every time.
      for (let look = 0; look < 4 && clip <= 110; look++) {
        await new Promise((resolve) => {
          video.onseeked = resolve
          video.currentTime = look === 0 ? at : at + 0.001 * look
        })
        if (look > 0) await new Promise((resolve) => setTimeout(resolve, 150))
        context.drawImage(video, 0, 0, 32, 18)
        const [red, green, blue] = context.getImageData(16, 9, 1, 1).data
        // Only the white canvas has green in it; the clips are pure red and pure blue.
        clip = Math.min(255 - green, Math.max(red, blue))
        seen.push([Math.round(at * 100) / 100, red, green, blue])
      }
      brightest = Math.min(brightest, clip)
    }
    const audio = await new AudioContext().decodeAudioData(bytes.buffer)
    return { seconds: video.duration, sound: audio.duration, darkest: brightest, seen }
  }, file.toString('base64'))
  expect(Math.abs(seconds - wanted)).toBeLessThan(0.1)
  expect(Math.abs(sound - wanted)).toBeLessThan(0.15)
  expect(darkest, `Colours by second: ${JSON.stringify(seen)}`).toBeGreaterThan(110)
})

/** Runs in the page: reads the first canvas (the scene) along its middle, between the edges of the white stage. */
function edgeOf(): number {
  const canvas = document.querySelector<HTMLCanvasElement>('[data-testid=canvas-container] canvas, canvas')!
  const context = canvas.getContext('2d')!
  const y = Math.round(canvas.height / 2)
  const row = context.getImageData(0, y, canvas.width, 1).data
  const white = (x: number) => row[x * 4] > 250 && row[x * 4 + 1] > 250 && row[x * 4 + 2] > 250 && row[x * 4 + 3] === 255
  let left = 0
  while (left < canvas.width && !white(left)) left += 1
  let right = canvas.width - 1
  while (right > left && !white(right)) right -= 1
  let x = left
  while (x < right && row[x * 4] > 215) x += 1
  return ((x - left) / (right - left + 1)) * 1280
}

test('moving the playhead while a transition is shown ends the show and stays there', async ({ page }) => {
  await openEditor(page)
  await setField(page, 'scene-duration', '90')
  await createObject(page, 'rectangle', 640, 360)
  await openTransitions(page)
  await page.getByTestId('layer-transition-fade').click()
  await setField(page, 'transition-seconds', '2')
  // Choosing it showed it once already.
  await expect(page.getByTestId('play-transition')).toHaveText('Play')
  await page.getByTestId('play-transition').click()
  await expect(page.getByTestId('play-transition')).toHaveText('Stop')
  await goToFrame(page, 40)
  await expect(page.getByTestId('play-transition')).toHaveText('Play')
  await page.waitForTimeout(2500)
  await expect(page.getByTestId('timeline-ruler')).toHaveAttribute('aria-valuenow', '40')
})
