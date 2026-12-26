import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { canvasPoint, createObject, goToFrame, numberValue, openEditor, setField } from './helpers'

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 })
  await page.mouse.move(to.x, to.y, { steps: 4 })
  await page.mouse.up()
}

async function middle(page: Page, testId: string, index = 0) {
  const box = (await page.getByTestId(testId).nth(index).boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/** Colours of a few places, given as shares of the picture, in the exported video. */
async function exportedColours(page: Page, seconds: number, places: [number, number][]) {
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

test('sends an object along a path that can be bent and drawn', async ({ page }) => {
  await openEditor(page)
  await createObject(page, 'rectangle', 640, 360)
  await page.getByTestId('path-arc').click()
  await expect(page.getByTestId('motion-path')).toBeAttached()
  const line = page.getByTestId('motion-path-line')
  await goToFrame(page, 0)
  const before = await line.getAttribute('d')
  const start = await middle(page, 'path-point')
  await drag(page, start, { x: start.x + 40, y: start.y - 50 })
  await expect.poll(() => line.getAttribute('d')).not.toBe(before)
  await page.keyboard.press('Control+z')
  await expect.poll(() => line.getAttribute('d')).toBe(before)

  // A new point keeps the way it goes.
  await goToFrame(page, 40)
  const points = await page.getByTestId('path-point').count()
  if ((await page.getByTestId('path-point-add').count()) > 0) {
    await page.getByTestId('path-point-add').click()
    await expect(page.getByTestId('path-point')).toHaveCount(points + 1)
    await page.getByTestId('path-point-remove').click()
  } else throw new Error('No way to add a point')
  await expect(page.getByTestId('path-point')).toHaveCount(points)

  await page.getByTestId('draw-path').click()
  await drag(page, await canvasPoint(page, 200, 200), await canvasPoint(page, 1000, 500))
  await expect(page.getByTestId('draw-tool')).toHaveCount(0)
  await expect.poll(() => line.getAttribute('d')).not.toBe(before)
  await goToFrame(page, 0)
  const x = await numberValue(page, 'prop-x')
  await goToFrame(page, 149)
  expect(await numberValue(page, 'prop-x')).toBeGreaterThan(x + 300)
})

test('shapes movement in the graph editor', async ({ page }) => {
  await openEditor(page)
  await createObject(page, 'rectangle', 640, 360)
  await page.getByTestId('path-wave').click()
  await goToFrame(page, 0)
  await page.getByTestId('graph-editor').click()
  await expect(page.getByTestId('graph-area')).toBeVisible()
  // The curve in front is drawn last, so the order changes.
  const curves = () => page.locator('[data-testid^=graph-line-]').evaluateAll((lines) => lines.map((line) => line.getAttribute('d')).sort().join())
  const shape = await curves()
  const key = await middle(page, 'graph-key', 1)
  await drag(page, key, { x: key.x, y: key.y - 30 })
  await expect.poll(curves).not.toBe(shape)
  await expect(page.getByTestId('graph-handle-start').first()).toBeVisible()
  // Double-click on the curve adds a key there.
  const keys = await page.getByTestId('graph-key').count()
  const spot = await page.locator('[data-testid^=graph-line-]').last().evaluate((line) => {
    const path = line as SVGPathElement
    const at = path.getPointAtLength(path.getTotalLength() * 0.08).matrixTransform(path.getScreenCTM()!)
    return { x: at.x, y: at.y }
  })
  await page.mouse.dblclick(spot.x, spot.y)
  await expect(page.getByTestId('graph-key')).toHaveCount(keys + 1)
  await page.keyboard.press('Control+z')
  await page.getByTestId('graph-key').and(page.locator('[data-frame="0"]')).last().click()
  const bent = await curves()
  const handle = await middle(page, 'graph-handle-start')
  await drag(page, handle, { x: handle.x + 20, y: handle.y - 15 })
  await expect.poll(curves).not.toBe(bent)
})

test('exports masks and adjustment layers as they look', async ({ page }) => {
  test.setTimeout(90_000)
  await openEditor(page)
  await setField(page, 'scene-duration', '20')
  await createObject(page, 'rectangle', 640, 360)
  await setField(page, 'prop-x', '0')
  await setField(page, 'prop-y', '0')
  await setField(page, 'prop-width', '1280')
  await setField(page, 'prop-height', '720')
  await setField(page, 'prop-fill', '#e02020')
  if ((await page.getByTestId('mask-ellipse').count()) === 0) await page.getByTestId('section-mask').click()
  await page.getByTestId('mask-ellipse').click()
  await expect(page.getByTestId('mask-handles')).toBeAttached()
  await page.keyboard.press('Escape')
  const [middleBefore, corner] = await exportedColours(page, 0.2, [[0.5, 0.5], [0.05, 0.08]])
  expect(middleBefore[0] - middleBefore[2]).toBeGreaterThan(120)
  expect(corner[0] - corner[2]).toBeLessThan(40)
  await page.keyboard.press('Escape')

  await page.keyboard.press('l')
  await page.getByRole('tab', { name: 'Effects' }).click()
  await page.getByTestId('add-adjustment').click()
  await expect(page.getByTestId('layer-count')).toHaveText('2')
  await setField(page, 'adjust-saturation', '-100')
  const [grey] = await exportedColours(page, 0.2, [[0.5, 0.5]])
  expect(Math.max(...grey) - Math.min(...grey)).toBeLessThan(25)
})

test('follows something in a video', async ({ page }) => {
  test.setTimeout(90_000)
  await openEditor(page)
  const clip = Buffer.from(
    await page.evaluate(async () => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 360 })
      const context = canvas.getContext('2d')!
      const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: MediaRecorder.isTypeSupported('video/mp4') ? 'video/mp4' : 'video/webm', videoBitsPerSecond: 4_000_000 })
      const parts: Blob[] = []
      recorder.ondataavailable = (event) => parts.push(event.data)
      const stopped = new Promise((resolve) => (recorder.onstop = resolve))
      recorder.start()
      const begin = performance.now()
      for (let t = 0; t < 1; ) {
        t = Math.min(1, (performance.now() - begin) / 2000)
        context.fillStyle = '#506070'
        context.fillRect(0, 0, 640, 360)
        const x = 120 + t * 360
        for (let i = 0; i < 16; i += 1) {
          context.fillStyle = [3, 5, 6, 8, 13, 14].includes(i) ? '#ffffff' : i % 3 ? '#101010' : '#e0b030'
          context.fillRect(x - 40 + (i % 4) * 20, 140 + Math.floor(i / 4) * 20, 20, 20)
        }
        await new Promise(requestAnimationFrame)
      }
      recorder.stop()
      await stopped
      return [...new Uint8Array(await new Blob(parts).arrayBuffer())]
    }),
  )
  await page.getByTestId('image-input').setInputFiles({ name: 'clip.mp4', mimeType: 'video/mp4', buffer: clip })
  await expect(page.getByTestId('layer-count')).toHaveText('1')
  await goToFrame(page, 0)
  const film = { x: await numberValue(page, 'prop-x'), y: await numberValue(page, 'prop-y'), width: await numberValue(page, 'prop-width') }
  const scale = film.width / 640
  const target = { x: film.x + 120 * scale, y: film.y + 180 * scale }
  await createObject(page, 'circle', target.x, target.y)
  await goToFrame(page, 3)
  const before = await numberValue(page, 'prop-x')
  await page.getByTestId('follow-video').click()
  const from = await middle(page, 'track-target')
  await drag(page, from, await canvasPoint(page, target.x + 18 * scale, target.y))
  await page.getByTestId('track-start').click()
  await expect(page.getByTestId('track-tool')).toHaveCount(0, { timeout: 45_000 })
  await expect(page.getByTestId('motion-path')).toBeAttached()
  await goToFrame(page, 50)
  // The pattern moves 360 of its 640 pixels in two seconds.
  const moved = (await numberValue(page, 'prop-x')) - before
  expect(moved).toBeGreaterThan(200 * scale)
  expect(moved).toBeLessThan(360 * scale)
})

test('turns a text into kinetic typography', async ({ page }) => {
  await openEditor(page)
  await createObject(page, 'text', 400, 300)
  await page.getByTestId('prop-text').fill('Make every word count! Then watch it move across the screen.')
  await page.getByTestId('kinetic-punch').click()
  await expect.poll(async () => Number(await page.getByTestId('layer-count').textContent())).toBeGreaterThan(3)
  await page.keyboard.press('Control+z')
  await expect(page.getByTestId('layer-count')).toHaveText('1')
})

test('leaves near-copies out of an automatic edit', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('welcome-auto-edit').click()
  const photos = await page.evaluate(() =>
    [1, 1, 2, 3, 4].map((seed, index) => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 400, height: 300 })
      const context = canvas.getContext('2d')!
      for (let i = 0; i < 300; i += 1) {
        const at = (salt: number) => Math.abs(Math.sin(i * 12.9 * seed + salt * 78.2)) 
        context.fillStyle = `hsl(${seed * 80 + at(1) * 50} 70% ${20 + at(2) * 60}%)`
        context.fillRect(at(3) * 380, at(4) * 280, 60, 40)
      }
      context.fillRect(0, 0, index === 1 ? 4 : 2, 4)
      return canvas.toDataURL('image/png').split(',')[1]
    }),
  )
  await page.getByTestId('auto-edit-files').setInputFiles(photos.map((data, index) => ({ name: `photo ${index}.png`, mimeType: 'image/png', buffer: Buffer.from(data, 'base64') })))
  await expect(page.getByTestId('auto-edit-item')).toHaveCount(5, { timeout: 20_000 })
  await expect(page.getByTestId('auto-edit-smart')).toBeChecked()
  await page.getByTestId('auto-edit-make').click()
  await expect(page.getByTestId('auto-edit-dialog')).toHaveCount(0, { timeout: 30_000 })
  await expect(page.getByText(/Left out 1 near-copy/)).toBeVisible()
})
