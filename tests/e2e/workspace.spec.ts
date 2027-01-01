import { expect, test } from '@playwright/test'
import { canvasScale, createObject, openEditor, openLibrary, readStored, setField, showPart } from './helpers'

const photo = 'public/icons/icon-512.png'

test('desktop imports fill the template and undo restores the warning', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('template-shop-promo').click()
  await expect(page.getByTestId('welcome-dialog')).toHaveCount(0)
  const layers = page.getByTestId('layer-bar')
  const count = await layers.count()
  await page.getByTestId('export-open').click()
  await expect(page.getByTestId('export-check')).toContainText('places still need your own photos')
  await page.keyboard.press('Escape')
  await page.getByTestId('image-input').setInputFiles([photo, photo])
  await expect(page.getByTestId('fill-photos')).toHaveCount(0)
  await expect(layers).toHaveCount(count)
  await page.getByTestId('export-open').click()
  await expect(page.getByTestId('export-check')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+z')
  await expect(page.getByTestId('fill-photos')).toBeVisible()
})

test('focus modes restore the layout and off-canvas layers can be recovered', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 585 })
  await openEditor(page)
  const timeline = page.getByRole('region', { name: 'Timeline' })
  const height = (await timeline.boundingBox())!.height
  await page.getByTestId('focus-timeline').click()
  expect((await timeline.boundingBox())!.height).toBeGreaterThan(height)
  await page.getByTestId('focus-timeline').click()
  expect((await timeline.boundingBox())!.height).toBe(height)
  const scale = await canvasScale(page)
  await page.getByTestId('focus-canvas').click()
  await expect.poll(() => canvasScale(page)).toBeGreaterThan(scale)
  await page.keyboard.press('Escape')
  await expect.poll(() => canvasScale(page)).toEqual(scale)
  await createObject(page, 'rectangle', 400, 300)
  await setField(page, 'prop-x', '-2000')
  await page.getByTestId('export-open').click()
  await expect(page.getByTestId('export-check')).toContainText('Outside the canvas')
  await page.keyboard.press('Escape')
  await page.getByTestId('center-layer').click()
  await expect(page.getByTestId('center-layer')).toHaveCount(0)
  await page.getByTestId('zoom-selection').click()
  await expect.poll(() => canvasScale(page)).toBeGreaterThan(scale)
})

test('project media persists independently of clips and can be released', async ({ page }) => {
  await openEditor(page)
  const media = async () => {
    await openLibrary(page, 'media')
  }
  await media()
  await page.getByTestId('media-input').setInputFiles(photo)
  const item = page.getByTestId('media-item')
  await expect(item).toHaveCount(1)
  await expect(page.getByTestId('layer-bar')).toHaveCount(0)
  await item.getByText('Add', { exact: true }).click()
  await expect(page.getByTestId('layer-bar')).toHaveCount(1)
  await page.keyboard.press('Delete')
  await expect(page.getByTestId('layer-bar')).toHaveCount(0)
  await expect.poll(() => readStored(page, 'projects')).toContain('mediaIds')
  await page.reload()
  await media()
  await expect(item).toHaveCount(1)
  await item.getByText('Unpin').click()
  await expect(item).toHaveCount(0)
})

test('phone focus can be closed and restores the toolbar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openEditor(page)
  await page.getByTestId('focus-canvas').click()
  await expect(page.getByTestId('focus-timeline')).toBeHidden()
  await page.getByTestId('focus-canvas').click()
  await expect(page.getByTestId('focus-timeline')).toBeVisible()
})

test('a photo dropped beside the canvas is recoverable and the sizing controls preserve its aspect', async ({ page }) => {
  await openEditor(page)
  const surface = page.getByTestId('canvas-container')
  const dataTransfer = await page.evaluateHandle(async () => {
    const transfer = new DataTransfer()
    const blob = await (await fetch('/icons/icon-512.png')).blob()
    transfer.items.add(new File([blob], 'square.png', { type: 'image/png' }))
    return transfer
  })
  const box = (await surface.boundingBox())!
  await surface.dispatchEvent('drop', { dataTransfer, clientX: box.x + 1, clientY: box.y + 1 })
  await expect(page.getByTestId('replace-photo')).toBeVisible()
  await expect(page.getByTestId('center-layer')).toHaveCount(0)
  await page.getByRole('button', { name: 'Crop & size' }).click()
  await page.getByTestId('canvas-fit').click()
  await expect(page.getByTestId('prop-width')).toHaveValue('720')
  await page.getByTestId('canvas-fill').click()
  await expect(page.getByTestId('prop-width')).toHaveValue('1280')
  await expect(page.getByTestId('prop-height')).toHaveValue('1280')
  await page.keyboard.press('Control+z')
  await showPart(page, 'basic')
  await expect(page.getByTestId('prop-width')).toHaveValue('720')
})
