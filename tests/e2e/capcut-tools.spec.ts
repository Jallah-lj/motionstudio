import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { createObject, goToFrame, openEditor, openLibrary, readStored, recordClip, showPart } from './helpers'

test.use({ launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--auto-select-desktop-capture-source=Entire screen'] }, permissions: ['camera', 'microphone'] })

/** The voices are 263 MB, so a tone of a tenth of a second for each letter speaks instead. */
async function fakeVoice(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const Real = window.Worker
    window.Worker = new Proxy(Real, {
      construct(target, [url, options]: [URL, WorkerOptions]) {
        if (!String(url).includes('voice.worker')) return new target(url, options)
        const fake = {
          onmessage: null as ((event: { data: unknown }) => void) | null,
          onerror: null,
          terminate() {},
          postMessage(message: { type: string; text?: string }) {
            const samples = Float32Array.from({ length: (message.text?.length ?? 0) * 4410 }, (_, index) => 0.4 * Math.sin(index / 20))
            setTimeout(() => fake.onmessage?.({ data: message.type === 'load' ? { type: 'ready' } : { type: 'spoken', samples, rate: 44_100 } }), 20)
          },
        }
        return fake
      },
    })
  })
}
const stored = async (page: Page) => {
  await expect(page.getByTestId('save-status')).toHaveText('Saved')
  return JSON.parse((await readStored(page, 'projects'))!)
}

test('a text is read aloud with its captions, and captions get a voice', async ({ page }) => {
  await fakeVoice(page)
  await openEditor(page)
  await createObject(page, 'rectangle', 640, 360)
  await page.keyboard.press('Escape')
  await openLibrary(page, 'voice')
  await expect(page.getByTestId('voice-read')).toBeDisabled()
  await page.getByTestId('voice-text').fill('Welcome to my little shop in Kigali. We bake the bread before the sun comes up.')
  await page.getByTestId('voice-choice').selectOption('M2')
  await page.getByTestId('voice-read').click()
  await expect(page.getByTestId('audio-clip')).toHaveCount(1, { timeout: 30_000 })
  await expect(page.getByTestId('layer-count')).toHaveText('2')
  let project = await stored(page)
  // The voice is longer than the five seconds of the video, which grew with it.
  expect(project.scenes[0].durationFrames).toBeGreaterThan(7 * project.fps)
  await openLibrary(page, 'voice')
  await page.getByTestId('voice-read-captions').click()
  await expect(page.getByTestId('audio-clip')).not.toHaveCount(1, { timeout: 30_000 })
  project = await stored(page)
  const ends = project.scenes[0].audio.slice(1).map((clip: { startFrame: number; duration: number }) => [clip.startFrame, clip.startFrame + clip.duration * project.fps])
  ends.slice(1).forEach(([start]: number[], index: number) => expect(start).toBeGreaterThanOrEqual(ends[index][1]))
})

test('a script becomes a video with a voice, pictures, captions and music', async ({ page }) => {
  test.setTimeout(120_000)
  await fakeVoice(page)
  await page.goto('/')
  await page.getByTestId('welcome-script').click()
  await expect(page.getByTestId('script-start')).toBeDisabled()
  await page.getByTestId('script-text').fill('Kigali wakes up early in the morning.\n\nAt six, the first coffee is on the table. Then the bread comes out of the oven.')
  await expect(page.getByTestId('script-count')).toContainText('3 shots')
  await page.getByTestId('script-title').fill('Morning')
  await page.getByTestId('script-start').click()
  await expect(page.getByTestId('script-dialog')).toHaveCount(0, { timeout: 90_000 })
  await expect(page.getByTestId('project-name')).toHaveValue('Morning')
  const project = await stored(page)
  expect([project.width, project.height]).toEqual([1080, 1920])
  const [scene] = project.scenes
  expect(scene.audio).toHaveLength(4)
  expect(scene.layers.filter((layer: { type: string }) => layer.type === 'image')).toHaveLength(3)
  expect(scene.layers.some((layer: { captions?: unknown }) => layer.captions)).toBe(true)
})

test('words are cut out of the video, and come back', async ({ page }) => {
  await fakeVoice(page)
  await openEditor(page)
  await createObject(page, 'rectangle', 640, 360)
  await page.keyboard.press('Escape')
  await openLibrary(page, 'voice')
  await page.getByTestId('voice-text').fill('Um I think uh this is good.')
  await page.getByTestId('voice-read').click()
  await expect(page.getByTestId('audio-clip')).toHaveCount(1, { timeout: 30_000 })
  await openLibrary(page, 'captions')
  await expect(page.getByTestId('word')).toHaveCount(7)
  await page.getByTestId('words-fillers').click()
  await expect(page.getByTestId('words-cut')).toHaveText(/Cut 2 words/)
  await page.getByTestId('words-cut').click()
  await expect(page.getByTestId('word')).toHaveText(['I', 'think', 'this', 'is', 'good.'])
  await expect(page.getByTestId('audio-clip')).toHaveCount(2)
  await page.keyboard.press('Control+z')
  await expect(page.getByTestId('word')).toHaveCount(7)
  await expect(page.getByTestId('audio-clip')).toHaveCount(1)
})

test('captions are translated by the browser', async ({ page }) => {
  await fakeVoice(page)
  await page.addInitScript(() => {
    Object.assign(window, { Translator: { availability: () => Promise.resolve('available'), create: () => Promise.resolve({ translate: (text: string) => Promise.resolve(`fr:${text}`) }) } })
  })
  await openEditor(page)
  await createObject(page, 'rectangle', 640, 360)
  await page.keyboard.press('Escape')
  await openLibrary(page, 'voice')
  await page.getByTestId('voice-text').fill('This is good.')
  await page.getByTestId('voice-read').click()
  await expect(page.getByTestId('layer-count')).toHaveText('2', { timeout: 30_000 })
  await openLibrary(page, 'captions')
  await page.getByTestId('translate-start').click()
  await expect(page.getByTestId('layer-count')).toHaveText('3')
  const captions = (await stored(page)).scenes[0].layers.filter((layer: { captions?: unknown }) => layer.captions)
  expect(captions.map((layer: { captions: { text: string }[] }) => layer.captions[0].text)).toEqual(['This is good.', 'fr:This is good.'])
})

test('says so where the browser cannot translate', async ({ page }) => {
  await fakeVoice(page)
  await page.addInitScript(() => Reflect.deleteProperty(window, 'Translator'))
  await openEditor(page)
  await openLibrary(page, 'voice')
  await page.getByTestId('voice-text').fill('This is good.')
  await page.getByTestId('voice-read').click()
  await expect(page.getByTestId('layer-count')).toHaveText('1', { timeout: 30_000 })
  await openLibrary(page, 'captions')
  await expect(page.getByTestId('translate-captions')).toContainText('current version of Chrome')
})

test('the camera is recorded while the text runs past', async ({ page }) => {
  test.setTimeout(90_000)
  await openEditor(page)
  await openLibrary(page, 'media')
  await page.getByTestId('open-recorder').click()
  await page.getByTestId('record-script').fill('Hello everybody and welcome.\n'.repeat(20))
  await page.getByTestId('record-open').click()
  await page.getByTestId('record-start').click()
  await expect(page.getByTestId('record-clock')).toContainText('0:02', { timeout: 20_000 })
  expect(await page.getByTestId('prompter').evaluate((element) => element.scrollTop)).toBeGreaterThan(20)
  await page.getByTestId('record-stop').click()
  await expect(page.getByTestId('record-dialog')).toHaveCount(0, { timeout: 40_000 })
  await expect(page.getByTestId('layer-count')).toHaveText('1')
  const [asset] = (await stored(page)).videoAssets
  expect(asset.hasSound).toBe(true)
  expect(asset.durationSeconds).toBeGreaterThan(1.5)
  expect(asset.durationSeconds).toBeLessThan(8)
})

test('the camera that is refused is explained', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError'))
  })
  await page.goto('/')
  await page.getByTestId('welcome-record').click()
  await page.getByTestId('record-open').click()
  await expect(page.getByRole('alert')).toContainText('was not allowed to use the camera')
  await expect(page.getByTestId('record-open')).toBeEnabled()
})

test('a clip is steadied, follows its subject and goes back', async ({ page }) => {
  test.setTimeout(120_000)
  await openEditor(page)
  await openLibrary(page, 'media')
  await page.getByTestId('media-input').setInputFiles({ name: 'clip.mp4', mimeType: 'video/mp4', buffer: await recordClip(page) })
  await page.getByTestId('media-item').getByRole('button', { name: 'Add' }).click()
  await showPart(page, 'speed')
  await page.getByTestId('steady-start').click()
  await expect(page.getByTestId('steer-off')).toBeVisible({ timeout: 60_000 })
  let [layer] = (await stored(page)).scenes[0].layers
  expect(layer.steer.kind).toBe('steady')
  expect(layer.steer.path.length).toBeGreaterThan(20)
  await page.getByTestId('steer-off').click()
  await expect(page.getByTestId('steer-off')).toHaveCount(0)
  ;[layer] = (await stored(page)).scenes[0].layers
  expect(layer.steer).toBeUndefined()
})

test('recording from the start screen begins a project of its own', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('/')
  await page.getByTestId('welcome-record').click()
  await page.getByTestId('record-open').click()
  await page.getByTestId('record-start').click()
  await expect(page.getByTestId('record-clock')).toContainText('0:02', { timeout: 20_000 })
  await page.getByTestId('record-stop').click()
  await expect(page.getByTestId('project-name')).toHaveValue('Recording', { timeout: 40_000 })
  await expect(page.getByTestId('welcome-dialog')).toHaveCount(0)
  await expect(page.getByTestId('layer-count')).toHaveText('1')
})

test('a shaking clip stands still after it is steadied', async ({ page }) => {
  test.setTimeout(180_000)
  await openEditor(page)
  const clip = await page.evaluate(async () => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 360 })
    const context = canvas.getContext('2d')!
    const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: 'video/mp4', videoBitsPerSecond: 6_000_000 })
    const parts: Blob[] = []
    recorder.ondataavailable = ({ data }) => parts.push(data)
    const stopped = new Promise((resolve) => (recorder.onstop = resolve))
    const draw = (x: number, y: number) => {
      context.fillStyle = '#335577'
      context.fillRect(0, 0, 640, 360)
      for (let row = -1; row < 9; row += 1)
        for (let column = -1; column < 15; column += 1) {
          context.fillStyle = `hsl(${(row * 47 + column * 83) % 360} 50% ${30 + ((row * 31 + column * 17) % 40)}%)`
          context.fillRect(column * 47 + x, row * 43 + y, 30, 26)
        }
      context.fillStyle = '#ff0000'
      context.fillRect(310 + x, 170 + y, 20, 20)
    }
    draw(0, 0)
    recorder.start()
    const began = performance.now()
    for (let time = 0; time < 2000; time = performance.now() - began) {
      draw(Math.sin(time / 90) * 9, Math.cos(time / 70) * 6)
      await new Promise(requestAnimationFrame)
    }
    recorder.stop()
    await stopped
    return [...new Uint8Array(await new Blob(parts).arrayBuffer())]
  })
  await openLibrary(page, 'media')
  await page.getByTestId('media-input').setInputFiles({ name: 'shake.mp4', mimeType: 'video/mp4', buffer: Buffer.from(clip) })
  await page.getByTestId('media-item').getByRole('button', { name: 'Add' }).click()
  /** How far the red square wanders over the canvas, in canvas pixels, as the exported pictures show it. */
  const wander = async () => {
    await page.keyboard.press('Escape')
    const places: number[] = []
    for (const at of [12, 15, 18, 21, 24, 27, 30, 33, 36, 39, 42]) {
      await goToFrame(page, at)
      await page.waitForTimeout(350)
      places.push(
        await page.getByTestId('canvas-container').evaluate((container) => {
          let [sum, count] = [0, 0]
          for (const canvas of container.querySelectorAll('canvas')) {
            const { data, width } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
            for (let index = 0; index < data.length; index += 4)
              if (data[index] > 190 && data[index + 1] < 60 && data[index + 2] < 60 && data[index + 3] > 200) [sum, count] = [sum + ((index / 4) % width), count + 1]
          }
          return sum / count / devicePixelRatio
        }),
      )
    }
    return Math.max(...places) - Math.min(...places)
  }
  const before = await wander()
  await page.getByText('shake', { exact: true }).first().click()
  await showPart(page, 'speed')
  await page.getByTestId('steady-strong').click()
  await page.getByTestId('steady-start').click()
  await expect(page.getByTestId('steer-off')).toBeVisible({ timeout: 90_000 })
  const after = await wander()
  expect(before).toBeGreaterThan(8)
  expect(after).toBeLessThan(before * 0.35)
})
