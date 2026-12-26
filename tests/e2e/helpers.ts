import { readFile } from 'node:fs/promises'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

/** Converts a logical canvas coordinate (e.g. 640,360 on a 1280x720 canvas) into a page coordinate. */
export async function canvasPoint(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  const container = page.getByTestId('canvas-container')
  const box = await container.boundingBox()
  if (!box) throw new Error('Canvas container not visible')
  const scale = Number(await container.getAttribute('data-scale'))
  const originX = Number(await container.getAttribute('data-origin-x'))
  const originY = Number(await container.getAttribute('data-origin-y'))
  return { x: box.x + originX + x * scale, y: box.y + originY + y * scale }
}

/** Width of one frame in the timeline, which depends on the zoom. */
export async function frameWidth(page: Page): Promise<number> {
  return Number(await page.getByTestId('timeline-ruler').getAttribute('data-scale'))
}

/** Clicks the middle of a frame in the ruler. */
export async function goToFrame(page: Page, frame: number): Promise<void> {
  const ruler = page.getByTestId('timeline-ruler')
  const box = await ruler.boundingBox()
  if (!box) throw new Error('ruler missing')
  await page.mouse.click(box.x + (frame + 0.5) * (await frameWidth(page)), box.y + 10)
}

export async function canvasScale(page: Page): Promise<number> {
  return Number(await page.getByTestId('canvas-container').getAttribute('data-scale'))
}

export async function clickCanvas(page: Page, x: number, y: number): Promise<void> {
  const point = await canvasPoint(page, x, y)
  await page.mouse.click(point.x, point.y)
}

export async function dragCanvas(page: Page, from: { x: number; y: number }, to: { x: number; y: number }): Promise<void> {
  const start = await canvasPoint(page, from.x, from.y)
  const end = await canvasPoint(page, to.x, to.y)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move((start.x + end.x) / 2, (start.y + end.y) / 2, { steps: 4 })
  await page.mouse.move(end.x, end.y, { steps: 4 })
  await page.mouse.up()
}

/** Creates an object with a creation tool by clicking at a logical point (default size, centred on the point). */
export async function createObject(page: Page, tool: 'rectangle' | 'circle' | 'text', x: number, y: number): Promise<void> {
  await page.getByTestId(`tool-${tool}`).click()
  await clickCanvas(page, x, y)
}

/** Reads a value straight from the app's IndexedDB, with its pictures and sounds put back in; `id` defaults to the last opened project. */
export async function readStored(page: Page, store: 'projects' | 'recovery', id?: string): Promise<string | undefined> {
  return page.evaluate(
    async ({ store, id }) => {
      const result = <T>(request: IDBRequest<T>) =>
        new Promise<T>((resolve, reject) => {
          request.onsuccess = () => resolve(request.result)
          request.onerror = () => reject(request.error)
        })
      const database = await result(indexedDB.open('motionstudio'))
      const transaction = database.transaction([store, 'meta', 'media'])
      const key = id ?? ((await result(transaction.objectStore('meta').get('last'))) as string)
      const value = (await result(transaction.objectStore(store).get(key))) as string | undefined
      const parts = new Map<string, string>()
      for (const [, part] of value?.matchAll(/"media:(inline-[^"]+)"/g) ?? []) {
        parts.set(part, ((await result(transaction.objectStore('media').get(part))) as { data: string }).data)
      }
      database.close()
      return value?.replace(/"media:(inline-[^"]+)"/g, (_, part: string) => JSON.stringify(parts.get(part)))
    },
    { store, id },
  )
}

export async function openEditor(page: Page): Promise<void> {
  await page.goto('/')
  await expect(page.getByTestId('editor')).toBeVisible()
  await page.getByTestId('template-blank').click()
  await expect(page.getByTestId('welcome-dialog')).toHaveCount(0)
  await expect(page.getByTestId('save-status')).toHaveText('Saved')
}

export async function numberValue(page: Page, testId: string): Promise<number> {
  return Number(await page.getByTestId(testId).inputValue())
}

export async function setField(page: Page, testId: string, value: string): Promise<void> {
  const field = page.getByTestId(testId)
  await field.fill(value)
  await field.press('Enter')
}

/** A real 320 × 180 video of 1.2 seconds: red for the first half, then blue. */
export async function recordClip(page: Page): Promise<Buffer> {
  return Buffer.from(
    await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const context = canvas.getContext('2d')!
    const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: MediaRecorder.isTypeSupported('video/mp4') ? 'video/mp4' : 'video/webm' })
    const parts: Blob[] = []
    recorder.ondataavailable = (event) => parts.push(event.data)
    const stopped = new Promise((resolve) => (recorder.onstop = resolve))
    recorder.start()
    const begin = performance.now()
    while (performance.now() - begin < 1200) {
      context.fillStyle = performance.now() - begin < 600 ? '#ff0000' : '#0000ff'
      context.fillRect(0, 0, 320, 180)
      await new Promise(requestAnimationFrame)
    }
    recorder.stop()
    await stopped
    return [...new Uint8Array(await new Blob(parts).arrayBuffer())]
  }),
  )
}

/** Colours of a few places, given as shares of the picture, in the exported video. */
export async function exportedColours(page: Page, seconds: number, places: [number, number][]) {
  await page.getByTestId('export-open').click()
  await page.getByTestId('export-scale').selectOption('0.25')
  const download = page.waitForEvent('download', { timeout: 60_000 })
  await page.getByTestId('export-start').click()
  const data = (await readFile(await (await download).path())).toString('base64')
  return page.evaluate(
    async ({ data, seconds, places }) => {
      const video = document.createElement('video')
      video.muted = true
      video.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), (char) => char.charCodeAt(0))], { type: 'video/mp4' }))
      await new Promise((resolve, reject) => ((video.onloadeddata = resolve), (video.onerror = reject)))
      const sought = new Promise((resolve) => (video.onseeked = resolve))
      video.currentTime = seconds
      await sought
      const canvas = Object.assign(document.createElement('canvas'), { width: video.videoWidth, height: video.videoHeight })
      const context = canvas.getContext('2d', { willReadFrequently: true })!
      context.drawImage(video, 0, 0)
      return places.map(([x, y]) => [...context.getImageData(Math.round(x * canvas.width), Math.round(y * canvas.height), 1, 1).data].slice(0, 3))
    },
    { data, seconds, places },
  )
}

/** The list of layers starts folded away; for tests that work in it. */
export async function unfoldLayers(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (window.localStorage.getItem('motionstudio:layers-open') === null) window.localStorage.setItem('motionstudio:layers-open', 'true')
  })
}
