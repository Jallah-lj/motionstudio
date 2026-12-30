import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { createObject, showPart, unfoldLayers } from './helpers'

test.beforeEach(({ page }) => unfoldLayers(page))

const HANDLES = { width: 'resize-inspectorWidth', height: 'resize-timelineHeight', split: 'resize-propertiesShare' }

/** Size of the panel a handle belongs to. */
const panel = async (page: Page, id: string) => (await page.getByTestId(id).locator('..').boundingBox())!

async function drag(page: Page, id: string, dx: number, dy: number) {
  const box = (await page.getByTestId(id).boundingBox())!
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 3 })
  await page.mouse.move(x + dx, y + dy, { steps: 3 })
  await page.mouse.up()
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/editor')
  await page.getByTestId('template-blank').click()
})

test('panels follow the drag, keep their size after a reload, and reset', async ({ page }) => {
  const before = { width: (await panel(page, HANDLES.width)).width, height: (await panel(page, HANDLES.height)).height, split: (await panel(page, HANDLES.split)).height }
  expect(before.width).toBe(300)
  await drag(page, HANDLES.width, -120, 0)
  await drag(page, HANDLES.height, 0, -100)
  const taller = (await panel(page, HANDLES.split)).height
  await drag(page, HANDLES.split, 0, -80)

  const check = async () => {
    expect((await panel(page, HANDLES.width)).width).toBeCloseTo(before.width + 120, 0)
    expect((await panel(page, HANDLES.height)).height).toBeCloseTo(before.height + 100, 0)
    expect((await panel(page, HANDLES.split)).height).toBeCloseTo(taller - 80, 0)
  }
  await check()
  await page.reload()
  await page.getByTestId('project-name').waitFor()
  await check()

  for (const id of Object.values(HANDLES)) await page.getByTestId(id).dblclick()
  expect((await panel(page, HANDLES.width)).width).toBe(before.width)
  expect((await panel(page, HANDLES.height)).height).toBeCloseTo(before.height, 0)
  expect((await panel(page, HANDLES.split)).height).toBeCloseTo(before.split, 0)
})

test('dragging too far stops at a limit and leaves room for the canvas', async ({ page }) => {
  await page.keyboard.press('l')
  await drag(page, HANDLES.width, -1300, 0)
  await drag(page, HANDLES.height, 0, -800)
  const canvas = (await page.getByTestId('canvas-container').boundingBox())!
  expect(canvas.width).toBeGreaterThan(250)
  expect(canvas.height).toBeGreaterThan(150)
  const widest = (await panel(page, HANDLES.width)).width
  // The next drag responds at once instead of first undoing the overshoot.
  await drag(page, HANDLES.width, 50, 0)
  expect((await panel(page, HANDLES.width)).width).toBeCloseTo(widest - 50, 0)
  await drag(page, HANDLES.width, 1000, 0)
  await drag(page, HANDLES.height, 0, 800)
  expect((await panel(page, HANDLES.width)).width).toBe(280)
  expect((await panel(page, HANDLES.height)).height).toBe(110)
  // A smaller window keeps every panel on screen.
  await page.setViewportSize({ width: 920, height: 620 })
  expect((await page.getByTestId('canvas-container').boundingBox())!.width).toBeGreaterThan(250)
})

test('arrow keys resize without moving the selected layer', async ({ page }) => {
  await createObject(page, 'rectangle', 400, 300)
  await showPart(page, 'basic')
  const x = await page.getByTestId('prop-x').inputValue()
  const { width } = await panel(page, HANDLES.width)
  await page.getByTestId(HANDLES.width).focus()
  await page.keyboard.press('ArrowLeft')
  await expect.poll(async () => (await panel(page, HANDLES.width)).width).toBe(width + 16)
  await page.keyboard.press('Home')
  await expect.poll(async () => (await panel(page, HANDLES.width)).width).toBe(width)
  await expect(page.getByTestId('prop-x')).toHaveValue(x)
})

test('on a phone the timeline can be resized and the sheet keeps the full width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  // A phone starts with the inspector closed.
  await page.reload()
  await page.getByTestId('project-name').waitFor()
  await expect(page.getByRole('complementary', { name: 'Inspector' })).toBeHidden()
  const { height } = await panel(page, HANDLES.height)
  await drag(page, HANDLES.height, 0, -90)
  expect((await panel(page, HANDLES.height)).height).toBeCloseTo(height + 90, 0)
  await expect(page.getByTestId(HANDLES.width)).toBeHidden()
})

test('tools keep their names on a laptop with enlarged text', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 624 })
  for (const [id, name] of [
    ['tool-image', 'Import'],
    ['tool-library-media', 'Media'],
    ['tool-library-transitions', 'Transitions'],
    ['tool-library-brand', 'Brand'],
  ])
    await expect(page.getByTestId(id).getByText(name, { exact: true })).toBeInViewport({ ratio: 1 })
})

test('the layers fold away to a slim bar, and the choice is remembered', async ({ page }) => {
  await createObject(page, 'rectangle', 400, 300)
  const toggle = page.getByTestId('layers-toggle')
  const properties = async () => (await page.getByTestId('properties-panel').boundingBox())!.height
  // Also with a division the user made.
  await drag(page, HANDLES.split, 0, -80)
  const before = await properties()
  await toggle.click()
  await expect(page.getByTestId('layer-list')).toHaveCount(0)
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(toggle).toContainText('Rectangle 1')
  await expect(page.getByTestId(HANDLES.split)).toBeHidden()
  expect(await properties()).toBeGreaterThan(before + 80)
  expect((await toggle.boundingBox())!.height).toBeLessThan(50)
  await expect(page.getByTestId('save-status')).toHaveText('Saved')
  await page.reload()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByTestId('layer-count')).toHaveText('1')
  await toggle.click()
  await expect(page.getByTestId('layer-item')).toHaveCount(1)
})

test('while a layer is dragged, the line shows the side it lands on', async ({ page }) => {
  await createObject(page, 'rectangle', 300, 200)
  await createObject(page, 'circle', 640, 360)
  const rows = page.getByTestId('layer-item')
  const line = (row: Locator) => row.evaluate((element) => ({ top: getComputedStyle(element, '::after').top, bottom: getComputedStyle(element, '::after').bottom }))
  for (const [from, to, side] of [[0, 1, 'bottom'], [1, 0, 'top']] as const) {
    const moved = await rows.nth(from).getByTestId('layer-name').textContent()
    await rows.nth(from).hover()
    await page.mouse.down()
    await rows.nth(to).hover()
    await rows.nth(to).hover()
    await expect(rows.nth(to)).toHaveAttribute('data-drag-over', 'true')
    expect((await line(rows.nth(to)))[side]).toBe('-2px')
    await page.mouse.up()
    await expect(rows.nth(to).getByTestId('layer-name')).toHaveText(moved!)
    await expect(page.locator('[data-dragging], [data-drag-over]')).toHaveCount(0)
  }
})
