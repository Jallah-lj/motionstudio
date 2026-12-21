import { expect, test } from '@playwright/test'
import { canvasScale, clickCanvas, createObject, dragCanvas, canvasPoint, numberValue, openEditor, setField } from './helpers'

test.describe('editor shell', () => {
  test('renders the full desktop layout', async ({ page }) => {
    await openEditor(page)
    await expect(page.getByLabel('Project name')).toHaveValue('Untitled Project')
    for (const tool of ['select', 'rectangle', 'circle', 'text']) await expect(page.getByTestId(`tool-${tool}`)).toBeEnabled()
    await expect(page.getByTestId('tool-image')).toBeDisabled()
    await expect(page.getByTestId('canvas-container').locator('canvas').first()).toBeVisible()
    await expect(page.getByTestId('properties-panel')).toContainText('Resolution')
    await expect(page.getByTestId('timeline-ruler')).toBeVisible()
    await expect(page.getByTestId('current-frame')).toContainText('Frame0')
    await expect(page.getByTestId('undo')).toBeDisabled()
  })

  test('zoom controls change and reset the zoom level', async ({ page }) => {
    await openEditor(page)
    const fitted = await canvasScale(page)
    await page.getByLabel('Zoom in').click()
    expect(await canvasScale(page)).toBeCloseTo(fitted * 1.25, 3)
    await page.getByTestId('zoom-value').click()
    await expect(page.getByTestId('zoom-value')).toHaveText('100%')
    await page.getByLabel('Fit to screen').click()
    expect(await canvasScale(page)).toBeCloseTo(fitted, 3)
  })
})

test.describe('canvas objects', () => {
  test('creates rectangles, circles and text', async ({ page }) => {
    await openEditor(page)
    await createObject(page, 'rectangle', 300, 200)
    await expect(page.getByTestId('tool-select')).toHaveAttribute('aria-checked', 'true')
    await createObject(page, 'circle', 700, 300)
    await createObject(page, 'text', 640, 600)

    await expect(page.getByTestId('layer-count')).toHaveText('3')
    await expect(page.getByTestId('layer-name')).toHaveText(['Text 1', 'Circle 1', 'Rectangle 1'])
    // The new text object is selected and its content field is focused for typing.
    await expect(page.getByTestId('prop-text')).toBeFocused()
    await page.getByTestId('prop-text').fill('Hello MotionStudio')
    await expect(page.getByTestId('prop-text')).toHaveValue('Hello MotionStudio')
  })

  test('text boxes grow to fit wrapped content', async ({ page }) => {
    await openEditor(page)
    await createObject(page, 'text', 640, 360)
    const singleLine = await numberValue(page, 'prop-height')
    await page.getByTestId('prop-text').fill('A much longer headline that has to wrap across several lines')
    await expect.poll(() => numberValue(page, 'prop-height')).toBeGreaterThan(singleLine * 2)
    await expect(page.getByTestId('prop-height')).toBeDisabled()
  })

  test('draws a rectangle by dragging', async ({ page }) => {
    await openEditor(page)
    await page.getByTestId('tool-rectangle').click()
    await dragCanvas(page, { x: 100, y: 100 }, { x: 500, y: 300 })
    expect(await numberValue(page, 'prop-width')).toBeCloseTo(400, -1)
    expect(await numberValue(page, 'prop-height')).toBeCloseTo(200, -1)
    expect(await numberValue(page, 'prop-x')).toBeCloseTo(100, -1)
  })

  test('selects objects on the canvas and deselects on empty space', async ({ page }) => {
    await openEditor(page)
    await createObject(page, 'rectangle', 300, 200)
    await createObject(page, 'circle', 900, 400)
    await clickCanvas(page, 300, 200)
    await expect(page.locator('[data-testid=layer-item][aria-selected=true]')).toHaveText(/Rectangle 1/)
    await clickCanvas(page, 1200, 680)
    await expect(page.locator('[data-testid=layer-item][aria-selected=true]')).toHaveCount(0)
    await expect(page.getByTestId('properties-panel')).toContainText('Nothing selected')
    // Selecting from the layer panel
    await page.getByTestId('layer-item').filter({ hasText: 'Circle 1' }).click()
    await expect(page.getByTestId('properties-panel')).toContainText('Circle')
  })

  test('moves an object by dragging', async ({ page }) => {
    await openEditor(page)
    await createObject(page, 'rectangle', 300, 200)
    const startX = await numberValue(page, 'prop-x')
    const startY = await numberValue(page, 'prop-y')
    await dragCanvas(page, { x: 300, y: 200 }, { x: 500, y: 350 })
    await expect.poll(() => numberValue(page, 'prop-x')).toBeCloseTo(startX + 200, -1)
    expect(await numberValue(page, 'prop-y')).toBeCloseTo(startY + 150, -1)
  })

  test('resizes an object with the transformer handle', async ({ page }) => {
    await openEditor(page)
    await createObject(page, 'rectangle', 400, 300) // 240x140 centred → box 280..520, 230..370
    const width = await numberValue(page, 'prop-width')
    const height = await numberValue(page, 'prop-height')
    await dragCanvas(page, { x: 520, y: 370 }, { x: 620, y: 420 })
    await expect.poll(() => numberValue(page, 'prop-width')).toBeCloseTo(width + 100, -1)
    expect(await numberValue(page, 'prop-height')).toBeCloseTo(height + 50, -1)
  })

  test('updates position, size, rotation, opacity and colour from the properties panel', async ({ page }) => {
    await openEditor(page)
    await createObject(page, 'circle', 640, 360)
    await setField(page, 'prop-x', '100')
    await setField(page, 'prop-y', '50')
    await setField(page, 'prop-width', '300')
    await setField(page, 'prop-height', '200')
    await setField(page, 'prop-rotation', '30')
    await setField(page, 'prop-opacity', '40')
    await setField(page, 'prop-fill', '#00aa55')
    expect(await numberValue(page, 'prop-x')).toBe(100)
    expect(await numberValue(page, 'prop-y')).toBe(50)
    expect(await numberValue(page, 'prop-width')).toBe(300)
    expect(await numberValue(page, 'prop-height')).toBe(200)
    expect(await numberValue(page, 'prop-rotation')).toBe(30)
    expect(await numberValue(page, 'prop-opacity')).toBe(40)
    await expect(page.getByTestId('prop-fill')).toHaveValue('#00AA55')
    // The object is now at its new position: clicking there selects it.
    await clickCanvas(page, 1200, 700)
    await clickCanvas(page, 250, 150)
    await expect(page.getByTestId('properties-panel')).toContainText('Circle')
  })

  test('deletes the selection with the Delete key and supports undo/redo', async ({ page }) => {
    await openEditor(page)
    await createObject(page, 'rectangle', 300, 200)
    await createObject(page, 'circle', 900, 400)
    await page.keyboard.press('Delete')
    await expect(page.getByTestId('layer-count')).toHaveText('1')
    await page.getByTestId('undo').click()
    await expect(page.getByTestId('layer-count')).toHaveText('2')
    await page.keyboard.press('Control+Shift+Z')
    await expect(page.getByTestId('layer-count')).toHaveText('1')
    await page.keyboard.press('Control+Z')
    await expect(page.getByTestId('layer-count')).toHaveText('2')
  })
})

test.describe('layer management', () => {
  test('hides and shows a layer', async ({ page }) => {
    await openEditor(page)
    await createObject(page, 'rectangle', 300, 200)
    const item = page.getByTestId('layer-item').first()
    await item.hover()
    await item.getByTestId('layer-visibility-toggle').click()
    await expect(item).toHaveAttribute('data-hidden', 'true')
    // Hidden objects can't be picked on the canvas.
    await clickCanvas(page, 1200, 700)
    await clickCanvas(page, 300, 200)
    await expect(page.locator('[data-testid=layer-item][aria-selected=true]')).toHaveCount(0)
    await item.getByTestId('layer-visibility-toggle').click()
    await expect(item).not.toHaveAttribute('data-hidden', 'true')
  })

  test('locks a layer so it cannot be moved on the canvas', async ({ page }) => {
    await openEditor(page)
    await createObject(page, 'rectangle', 300, 200)
    const x = await numberValue(page, 'prop-x')
    await page.getByTestId('prop-locked').check()
    await expect(page.getByTestId('layer-item').first().getByTestId('layer-lock-toggle')).toHaveAttribute('aria-pressed', 'true')
    await dragCanvas(page, { x: 300, y: 200 }, { x: 600, y: 400 })
    await page.getByTestId('layer-item').first().click()
    expect(await numberValue(page, 'prop-x')).toBe(x)
    // Unlock from the layer panel and the object can move again.
    await page.getByTestId('layer-item').first().getByTestId('layer-lock-toggle').click()
    await dragCanvas(page, { x: 300, y: 200 }, { x: 400, y: 200 })
    await expect.poll(() => numberValue(page, 'prop-x')).toBeCloseTo(x + 100, -1)
  })

  test('renames, reorders and deletes layers', async ({ page }) => {
    await openEditor(page)
    await createObject(page, 'rectangle', 300, 200)
    await createObject(page, 'circle', 900, 400)
    await page.getByTestId('layer-name').filter({ hasText: 'Rectangle 1' }).dblclick()
    await page.getByTestId('layer-name-input').fill('Background')
    await page.getByTestId('layer-name-input').press('Enter')
    await expect(page.getByTestId('layer-name')).toHaveText(['Circle 1', 'Background'])

    const background = page.getByTestId('layer-item').filter({ hasText: 'Background' })
    await background.hover()
    await background.getByLabel('Move up').click()
    await expect(page.getByTestId('layer-name')).toHaveText(['Background', 'Circle 1'])

    await background.hover()
    await background.getByLabel('Delete layer').click()
    await expect(page.getByTestId('layer-name')).toHaveText(['Circle 1'])
  })
})

test.describe('persistence', () => {
  test('restores the project after a page refresh', async ({ page }) => {
    await openEditor(page)
    await page.getByLabel('Project name').fill('Launch Teaser')
    await page.getByLabel('Project name').press('Enter')
    await createObject(page, 'rectangle', 300, 200)
    await createObject(page, 'text', 640, 500)
    await setField(page, 'prop-x', '123')
    await expect(page.getByTestId('save-status')).toHaveText('Saved')

    await page.reload()
    await expect(page.getByTestId('editor')).toBeVisible()
    await expect(page.getByLabel('Project name')).toHaveValue('Launch Teaser')
    await expect(page.getByTestId('layer-name')).toHaveText(['Text 1', 'Rectangle 1'])
    await page.getByTestId('layer-item').filter({ hasText: 'Text 1' }).click()
    expect(await numberValue(page, 'prop-x')).toBe(123)
  })

  test('manual save persists immediately', async ({ page }) => {
    await openEditor(page)
    await createObject(page, 'circle', 640, 360)
    await page.getByTestId('save-project').click()
    await expect(page.getByTestId('save-status')).toHaveText('Saved')
    const stored = await page.evaluate(() => {
      const id = localStorage.getItem('motionstudio.v1.last')
      return id ? localStorage.getItem(`motionstudio.v1.project.${id}`) : null
    })
    expect(stored).toContain('Circle 1')
  })

  test('recovers safely from corrupted saved data', async ({ page }) => {
    await page.addInitScript(() => {
      if (sessionStorage.getItem('seeded')) return
      sessionStorage.setItem('seeded', '1')
      localStorage.setItem('motionstudio.v1.last', 'broken')
      localStorage.setItem('motionstudio.v1.project.broken', '{"schemaVersion":1,"name":"<img src=x onerror=alert(1)>"')
    })
    await page.goto('/')
    await expect(page.getByTestId('notification')).toContainText('could not be read')
    await expect(page.getByTestId('layer-count')).toHaveText('0')
    const recovery = await page.evaluate(() => localStorage.getItem('motionstudio.v1.recovery.broken'))
    expect(recovery).toContain('schemaVersion')
    // The editor remains fully usable.
    await createObject(page, 'rectangle', 300, 200)
    await expect(page.getByTestId('layer-count')).toHaveText('1')
  })

  test('new project starts empty and the previous one stays in recent projects', async ({ page }) => {
    await openEditor(page)
    await page.getByLabel('Project name').fill('First Project')
    await page.getByLabel('Project name').press('Enter')
    await createObject(page, 'rectangle', 300, 200)
    page.once('dialog', (dialog) => void dialog.accept())
    await page.getByTestId('new-project').click()
    await expect(page.getByLabel('Project name')).toHaveValue('Untitled Project')
    await expect(page.getByTestId('layer-count')).toHaveText('0')

    await page.getByTestId('project-menu').click()
    await page.getByRole('menuitem', { name: 'First Project' }).click()
    await expect(page.getByLabel('Project name')).toHaveValue('First Project')
    await expect(page.getByTestId('layer-count')).toHaveText('1')
  })

  test('rejects an invalid imported file', async ({ page }) => {
    await openEditor(page)
    await page.getByTestId('import-input').setInputFiles({
      name: 'bad.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"schemaVersion":1,"scenes":"nope"}'),
    })
    await expect(page.getByTestId('notification')).toContainText('Import failed')
  })
})

test.describe('playback and routing', () => {
  test('preview plays the timeline and can be stopped', async ({ page }) => {
    await openEditor(page)
    await page.getByTestId('preview-toggle').click()
    await expect(page.getByTestId('tool-rectangle')).toBeDisabled()
    await expect.poll(async () => Number(await page.getByTestId('timeline-ruler').getAttribute('aria-valuenow'))).toBeGreaterThan(0)
    await page.getByTestId('preview-toggle').click()
    await expect(page.getByTestId('tool-rectangle')).toBeEnabled()
  })

  test('scrubbing the ruler moves the playhead', async ({ page }) => {
    await openEditor(page)
    const ruler = page.getByTestId('timeline-ruler')
    const box = await ruler.boundingBox()
    if (!box) throw new Error('ruler missing')
    await page.mouse.click(box.x + 8 * 20 + 2, box.y + box.height / 2)
    await expect(ruler).toHaveAttribute('aria-valuenow', '20')
  })

  test('unknown routes show a not-found page', async ({ page }) => {
    await page.goto('/does-not-exist')
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
    await page.goto('/editor')
    await expect(page.getByTestId('editor')).toBeVisible()
  })
})

test('works on a small screen with the inspector toggle', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 600 })
  await openEditor(page)
  await createObject(page, 'rectangle', 640, 360)
  const toggle = page.getByLabel(/side panel/)
  await toggle.click()
  await expect(page.getByTestId('properties-panel')).toBeInViewport()
  const point = await canvasPoint(page, 0, 0)
  expect(point.x).toBeGreaterThan(0)
})
