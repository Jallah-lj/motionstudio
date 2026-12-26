import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { canvasPoint, openEditor, readStored, setField, unfoldLayers } from './helpers'

test.beforeEach(({ page }) => unfoldLayers(page))

test('adds a star from the Shapes tab, resizes it and keeps it after a reload', async ({ page }) => {
  await openEditor(page)
  await page.getByTestId('tool-library-shapes').click()
  await page.getByTestId('shape-star').click()
  await expect(page.getByTestId('layer-item')).toContainText('Star')
  await setField(page, 'prop-width', '500')
  await setField(page, 'prop-height', '400')

  // The middle is filled, the corner of its box is not.
  await setField(page, 'prop-x', '300')
  await setField(page, 'prop-y', '100')
  await page.keyboard.press('Escape')
  await page.mouse.move(5, 5)
  const colour = async (x: number, y: number) => {
    const point = await canvasPoint(page, x, y)
    const picture = await page.screenshot({ clip: { x: point.x, y: point.y, width: 1, height: 1 } })
    return page.evaluate(async (bytes) => {
      const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/png' }))
      const context = new OffscreenCanvas(1, 1).getContext('2d')!
      context.drawImage(bitmap, 0, 0)
      return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)]
    }, [...picture])
  }
  expect(await colour(550, 300)).toEqual([0xd9, 0xb9, 0x5b])
  expect(await colour(330, 480)).toEqual([255, 255, 255])

  await page.getByTestId('save-project').click()
  await expect(page.getByTestId('save-status')).toHaveText('Saved')
  const saved = JSON.parse((await readStored(page, 'projects'))!)
  expect((saved.project ?? saved).scenes[0].layers[0]).toMatchObject({ type: 'shape', shape: 'star', width: 500, height: 400 })
})

test('a phone offers all shapes with their names', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const page = await context.newPage()
  await openEditor(page)
  await page.getByTestId('tool-shapes').tap()
  await expect(page.getByTestId('shape-heart')).toHaveText('Heart')
  await page.getByTestId('shape-speech').tap()
  await expect(page.getByTestId('timeline-row')).toHaveCount(1)
  await context.close()
})

test('exports in the shape a place wants and leaves the project alone', async ({ page }) => {
  await openEditor(page)
  await setField(page, 'scene-duration', '5')
  await page.getByTestId('tool-library-shapes').click()
  await page.getByTestId('shape-heart').click()
  await page.getByTestId('export-open').click()
  await expect(page.getByTestId('export-place-wide')).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByTestId('export-preview')).toHaveAttribute('data-ready', 'true')
  await page.getByTestId('export-place-reel').click()
  await expect(page.getByTestId('export-summary')).toContainText('1080 × 1920 px')
  await page.getByTestId('export-quality-quick').click()
  await expect(page.getByTestId('export-summary')).toContainText('720 × 1280 px')
  const waiting = page.waitForEvent('download', { timeout: 60_000 })
  await page.getByTestId('export-start').click()
  const bytes = await readFile((await (await waiting).path())!)
  expect(bytes.subarray(4, 8).toString('ascii')).toBe('ftyp')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('project-width')).toHaveValue('1280')
})

test('a template opens with its whole timeline in view', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('template-christmas').click()
  await expect(page.getByTestId('welcome-dialog')).toHaveCount(0)
  const ruler = (await page.getByTestId('timeline-ruler').boundingBox())!
  expect(ruler.x + ruler.width).toBeLessThanOrEqual(page.viewportSize()!.width)
})
