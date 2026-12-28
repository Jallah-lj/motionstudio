import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { createObject, dragCanvas, frameWidth, goToFrame, numberValue, openEditor, setField, showPart, unfoldLayers } from './helpers'

test.beforeEach(({ page }) => unfoldLayers(page))

const summaryKeys = (page: Page) => page.locator('[data-testid=keyframe][data-property=summary]')

async function seek(page: Page, frame: number): Promise<void> {
  await goToFrame(page, frame)
  await expect(page.getByTestId('timeline-ruler')).toHaveAttribute('aria-valuenow', String(frame))
}

/** Builds a 200x100 PNG inside the browser so the test needs no binary fixture. */
async function pngBuffer(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 200
    canvas.height = 100
    const context = canvas.getContext('2d')!
    context.fillStyle = '#e4572e'
    context.fillRect(0, 0, 200, 100)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  return Buffer.from(base64, 'base64')
}

test.describe('keyframe animation', () => {
  test('animates position with auto-key, interpolates, eases and deletes keyframes', async ({ page }) => {
    await openEditor(page)
    await createObject(page, 'rectangle', 300, 200)
    const startX = await numberValue(page, 'prop-x')

    await page.getByTestId('prop-x-keyframe').click()
    await expect(page.getByTestId('prop-x-keyframe')).toHaveAttribute('aria-pressed', 'true')
    await expect(summaryKeys(page)).toHaveCount(1)

    await seek(page, 30)
    await expect(page.getByTestId('prop-x-keyframe')).toHaveAttribute('aria-pressed', 'false')
    await setField(page, 'prop-x', String(startX + 300))
    await expect(summaryKeys(page)).toHaveCount(2)

    await seek(page, 15)
    expect(await numberValue(page, 'prop-x')).toBeCloseTo(startX + 150, 0)

    // Select the first keyframe and give it a "hold" easing.
    await summaryKeys(page).first().click()
    await expect(page.getByTestId('keyframe-tools')).toContainText('1 keyframe')
    await page.getByTestId('keyframe-easing').selectOption('hold')
    await seek(page, 15)
    expect(await numberValue(page, 'prop-x')).toBeCloseTo(startX, 0)

    // Delete the keyframe at frame 30 with the keyboard.
    await page.locator('[data-testid=keyframe][data-frame="30"]').click()
    await page.keyboard.press('Delete')
    await expect(summaryKeys(page)).toHaveCount(1)
  })

  test('drags keyframes in time and shows per-property tracks', async ({ page }) => {
    await openEditor(page)
    await createObject(page, 'circle', 640, 360)
    await showPart(page, 'basic')
    await page.getByTestId('prop-opacity-keyframe').click()
    await seek(page, 20)
    await setField(page, 'prop-opacity', '10')
    await page.getByTestId('timeline-expand').click()
    await expect(page.locator('[data-testid=keyframe][data-property=opacity]')).toHaveCount(2)

    const key = page.locator('[data-testid=keyframe][data-property=summary][data-frame="20"]')
    const box = await key.boundingBox()
    if (!box) throw new Error('keyframe missing')
    const width = await frameWidth(page)
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + 5 * width, box.y + box.height / 2, { steps: 5 })
    await page.mouse.move(box.x + box.width / 2 + 10 * width, box.y + box.height / 2, { steps: 5 })
    await page.mouse.up()
    await expect(page.locator('[data-testid=keyframe][data-property=summary][data-frame="30"]')).toHaveCount(1)
    await expect(page.getByTestId('timeline-ruler')).toHaveAttribute('aria-valuenow', '30')
    expect(await numberValue(page, 'prop-opacity')).toBe(10)
  })

  test('keyframes persist across reload and play back in preview', async ({ page }) => {
    await openEditor(page)
    await createObject(page, 'rectangle', 300, 200)
    await showPart(page, 'basic')
    await page.getByTestId('prop-rotation-keyframe').click()
    await seek(page, 40)
    await setField(page, 'prop-rotation', '90')
    await expect(page.getByTestId('save-status')).toHaveText('Saved')
    await page.reload()
    await expect(summaryKeys(page)).toHaveCount(2)
    await page.getByTestId('preview-toggle').click()
    await expect.poll(async () => Number(await page.getByTestId('timeline-ruler').getAttribute('aria-valuenow'))).toBeGreaterThan(5)
    await page.getByTestId('preview-toggle').click()
  })
})

test.describe('editing', () => {
  test('duplicates, copies and pastes layers', async ({ page }) => {
    await openEditor(page)
    await createObject(page, 'rectangle', 300, 200)
    const x = await numberValue(page, 'prop-x')
    await page.keyboard.press('Control+d')
    await expect(page.getByTestId('layer-count')).toHaveText('2')
    expect(await numberValue(page, 'prop-x')).toBe(x + 20)

    await page.keyboard.press('Control+c')
    await page.keyboard.press('Control+v')
    await expect(page.getByTestId('layer-count')).toHaveText('3')
    await showPart(page, 'basic')
    await page.getByTestId('duplicate-layer').click()
    await expect(page.getByTestId('layer-count')).toHaveText('4')
    await page.keyboard.press('Control+z')
    await expect(page.getByTestId('layer-count')).toHaveText('3')
  })

  test('snaps a dragged object to the canvas centre, and not when snapping is off', async ({ page }) => {
    await openEditor(page)
    await createObject(page, 'rectangle', 300, 200) // 240x140
    await dragCanvas(page, { x: 300, y: 200 }, { x: 643, y: 362 })
    await expect.poll(() => numberValue(page, 'prop-x')).toBe(520)
    expect(await numberValue(page, 'prop-y')).toBe(290)

    await page.getByTestId('snap-toggle').click()
    await expect(page.getByTestId('snap-toggle')).toHaveAttribute('aria-pressed', 'false')
    await dragCanvas(page, { x: 640, y: 360 }, { x: 900, y: 500 })
    await dragCanvas(page, { x: 900, y: 500 }, { x: 643, y: 362 })
    await expect.poll(() => numberValue(page, 'prop-x')).not.toBe(520)
  })
})

test.describe('image layers', () => {
  test('imports an image, persists it, and rejects unsupported files', async ({ page }) => {
    await openEditor(page)
    const buffer = await pngBuffer(page)
    await page.getByTestId('image-input').setInputFiles({ name: 'brand-logo.png', mimeType: 'image/png', buffer })
    await expect(page.getByTestId('layer-name')).toHaveText(['brand-logo'])
    await showPart(page, 'basic')
    await expect(page.getByTestId('prop-image-info')).toHaveText('200 × 100 px')
    expect(await numberValue(page, 'prop-width')).toBe(200)
    await expect(page.getByTestId('save-status')).toHaveText('Saved')

    await page.reload()
    await expect(page.getByTestId('layer-name')).toHaveText(['brand-logo'])

    await page.getByTestId('image-input').setInputFiles({
      name: 'vector.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
    })
    await expect(page.getByTestId('notification')).toContainText('Unsupported image type')
    await expect(page.getByTestId('layer-count')).toHaveText('1')
  })
})
