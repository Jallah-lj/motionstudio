import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { canvasPoint, clickCanvas, createObject, dragCanvas, numberValue, openEditor, setField } from './helpers'

test.beforeEach(async ({ page }) => openEditor(page))

test.describe('editing tools', () => {
  test('dragging a box selects the objects it touches', async ({ page }) => {
    await createObject(page, 'rectangle', 300, 200)
    await createObject(page, 'circle', 600, 200)
    await createObject(page, 'rectangle', 1000, 560)
    await dragCanvas(page, { x: 60, y: 60 }, { x: 640, y: 320 })
    await expect(page.getByTestId('properties-panel')).toContainText('2 layers selected')
    await clickCanvas(page, 60, 660)
    await expect(page.getByTestId('properties-panel')).toContainText('Nothing selected')
  })

  test('grouped objects are selected and moved together', async ({ page }) => {
    await createObject(page, 'rectangle', 300, 200)
    await createObject(page, 'rectangle', 700, 200)
    await page.keyboard.press('Control+a')
    await page.keyboard.press('Control+g')
    await expect(page.getByTestId('layer-group-badge')).toHaveCount(2)
    await clickCanvas(page, 60, 660)
    await page.keyboard.down('Alt') // no snapping
    await dragCanvas(page, { x: 300, y: 200 }, { x: 340, y: 300 })
    await page.keyboard.up('Alt')
    await expect(page.getByTestId('properties-panel')).toContainText('Group of 2 layers')
    const positions: number[] = []
    for (const index of [0, 1]) {
      await page.getByTestId('layer-item').nth(index).click()
      positions.push(await numberValue(page, 'prop-y'))
    }
    expect(positions[0]).toBeCloseTo(230, -1)
    expect(positions[1]).toBeCloseTo(positions[0], 1)
    await page.keyboard.press('Control+a')
    await page.keyboard.press('Control+Shift+g')
    await expect(page.getByTestId('layer-group-badge')).toHaveCount(0)
  })

  test('rotation turns around the centre and keeps X and Y', async ({ page }) => {
    await createObject(page, 'rectangle', 640, 360)
    const x = await numberValue(page, 'prop-x')
    await setField(page, 'prop-rotation', '90')
    expect(await numberValue(page, 'prop-x')).toBe(x)
    await clickCanvas(page, 60, 660)
    // 240x140 turned upright: 100 px above the centre is now inside it, 100 px to the side is not.
    await clickCanvas(page, 640, 260)
    await expect(page.getByTestId('prop-rotation')).toHaveValue('90')
    await clickCanvas(page, 740, 360)
    await expect(page.getByTestId('properties-panel')).toContainText('Nothing selected')
  })

  test('resizing from a corner keeps the opposite corner in place', async ({ page }) => {
    await createObject(page, 'rectangle', 640, 360)
    // The mouse lands on whole pixels, so the start is near 520, 290 rather than exactly there.
    const x = await numberValue(page, 'prop-x')
    const y = await numberValue(page, 'prop-y')
    await dragCanvas(page, { x: 760, y: 430 }, { x: 860, y: 488 })
    expect(await numberValue(page, 'prop-x')).toBeCloseTo(x, 0)
    expect(await numberValue(page, 'prop-y')).toBeCloseTo(y, 0)
    expect(await numberValue(page, 'prop-width')).toBeGreaterThan(300)
  })
})

test.describe('animation features', () => {
  const swatch = async (page: Page, x: number, y: number) => {
    const point = await canvasPoint(page, x, y)
    const shot = await page.screenshot({ clip: { x: point.x, y: point.y, width: 2, height: 2 } })
    return page.evaluate(async (data) => {
      const image = new Image()
      image.src = `data:image/png;base64,${data}`
      await image.decode()
      const canvas = document.createElement('canvas')
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)]
    }, shot.toString('base64'))
  }

  test('a colour animates on the canvas', async ({ page }) => {
    await createObject(page, 'rectangle', 640, 360)
    await setField(page, 'prop-fill', '#000000')
    await page.getByTestId('prop-fill-keyframe').click()
    const ruler = (await page.getByTestId('timeline-ruler').boundingBox())!
    await page.mouse.click(ruler.x + 20 * 8 + 4, ruler.y + 10)
    await setField(page, 'prop-fill', '#ffffff')
    await page.mouse.click(ruler.x + 10 * 8 + 4, ruler.y + 10)
    await expect(page.getByTestId('prop-fill')).toHaveValue('#808080')
    expect((await swatch(page, 600, 330)).every((channel) => Math.abs(channel - 128) < 4)).toBe(true)
  })

  test('presets add keyframes, and a custom curve can be shaped', async ({ page }) => {
    await createObject(page, 'circle', 640, 360)
    await page.getByTestId('preset-fadeIn').click()
    await expect(page.getByTestId('keyframe')).toHaveCount(2)
    await expect(page.getByTestId('prop-opacity')).toHaveValue('0')
    await page.getByTestId('keyframe').first().click()
    await page.getByTestId('keyframe-easing').selectOption('custom')
    const handle = page.getByTestId('bezier-handle-1')
    const before = await handle.getAttribute('aria-valuetext')
    const box = (await handle.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + 40, box.y - 50, { steps: 4 })
    await page.mouse.up()
    expect(await handle.getAttribute('aria-valuetext')).not.toBe(before)
    // The curve is saved with the project.
    const shaped = await handle.getAttribute('aria-valuetext')
    await expect(page.getByTestId('save-status')).toHaveText('Saved')
    await page.reload()
    await page.getByTestId('keyframe').first().click()
    await page.getByTestId('edit-curve').click()
    await expect(handle).toHaveAttribute('aria-valuetext', shaped!)
  })

  test('ghost frames appear around the playhead only when switched on', async ({ page }) => {
    await createObject(page, 'rectangle', 640, 360)
    await page.getByTestId('preset-slideLeft').click()
    const ruler = (await page.getByTestId('timeline-ruler').boundingBox())!
    await page.mouse.click(ruler.x + 5 * 8 + 4, ruler.y + 10)
    const canvas = page.getByTestId('canvas-container')
    const before = await canvas.screenshot()
    await page.getByTestId('onion-toggle').click()
    await expect(page.getByTestId('onion-toggle')).toHaveAttribute('aria-pressed', 'true')
    await page.mouse.move(0, 0)
    await expect.poll(async () => (await canvas.screenshot()).equals(before)).toBe(false)
  })
})
