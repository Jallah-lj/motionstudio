import { expect, test } from '@playwright/test'
import { frameWidth, openEditor, recordClip, showPart } from './helpers'

/** Reads the canvas pixel at the middle of the stage. */
const middle = `(() => { const c = document.querySelector('[data-testid=canvas-container] canvas, canvas'); const x = c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data; return [x[0], x[1], x[2]] })()`

test('imports a video, shows it in time, moves it and exports it', async ({ page }) => {
  test.setTimeout(90_000)
  await openEditor(page)
  // The app makes its own test video: red for half a second, then blue.
  const field = async (id: string, value: string) => {
    await page.getByTestId(id).fill(value)
    await page.getByTestId(id).press('Enter')
  }
  await field('scene-duration', '30')
  const input = page.getByTestId('image-input')
  await input.setInputFiles({ name: 'clip.mp4', mimeType: 'video/mp4', buffer: await recordClip(page) })
  await showPart(page, 'basic')
  await expect(page.getByTestId('prop-video-info')).toContainText('320 × 180')
  await expect.poll(() => page.evaluate(middle)).toEqual([expect.any(Number), expect.any(Number), expect.any(Number)])
  await expect.poll(async () => ((await page.evaluate(middle)) as number[])[0]).toBeGreaterThan(200)

  const ruler = page.getByTestId('timeline-ruler')
  await ruler.focus()
  for (let i = 0; i < 3; i += 1) await page.keyboard.press('Shift+ArrowRight')
  await expect.poll(async () => ((await page.evaluate(middle)) as number[])[2]).toBeGreaterThan(200)

  const bar = page.getByTestId('layer-bar')
  const box = (await bar.boundingBox())!
  await page.mouse.move(box.x + 60, box.y + 5)
  await page.mouse.down()
  await page.mouse.move(box.x + 60 + 10 * (await frameWidth(page)), box.y + 5, { steps: 4 })
  await page.mouse.up()
  await expect(bar).toHaveAttribute('data-in', '10')

  await page.getByTestId('export-open').click()
  const download = page.waitForEvent('download')
  await page.getByTestId('export-start').click()
  expect((await download).suggestedFilename()).toMatch(/\.mp4$/)
})

test('refuses files that are not really videos', async ({ page }) => {
  await openEditor(page)
  await page.getByTestId('image-input').setInputFiles({ name: 'fake.mp4', mimeType: 'video/mp4', buffer: Buffer.from('<script>alert(1)</script>') })
  await expect(page.getByText('Unsupported video type')).toBeVisible()
})
