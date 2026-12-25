import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { readStored } from './helpers'

test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true })

const middle = async (page: Page) => {
  const box = (await page.getByTestId('canvas-container').boundingBox())!
  return [box.x + box.width / 2, box.y + box.height / 2] as const
}
const layers = async (page: Page) => {
  await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'saved').catch(() => undefined)
  return JSON.parse((await readStored(page, 'projects'))!).scenes[0].layers as { text: string; fontSize: number }[]
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('template-blank-portrait').tap()
  await expect(page.getByTestId('welcome-dialog')).toHaveCount(0)
})

async function addText(page: Page, text: string) {
  await page.getByTestId('tool-text').tap()
  await page.touchscreen.tap(...(await middle(page)))
  // Ready to type at once, without another tap.
  await expect(page.getByTestId('text-sheet-field')).toBeFocused()
  await page.keyboard.type(text)
}

test('writes, changes and deletes text with taps only', async ({ page }) => {
  await addText(page, 'Happy birthday')
  await expect(page.getByTestId('text-sheet')).toBeInViewport({ ratio: 1 })
  await page.getByTestId('text-sheet-done').tap()
  await expect.poll(async () => (await layers(page))[0]?.text).toBe('Happy birthday')
  // Large enough to read although the canvas is shown small.
  expect((await layers(page))[0].fontSize).toBeGreaterThan(80)

  // It stays selected, and every action fits the screen.
  for (const id of ['selection-done', 'selection-edit-text', 'selection-adjust', 'selection-duplicate', 'selection-delete']) await expect(page.getByTestId(id)).toBeInViewport({ ratio: 1 })
  await page.getByTestId('selection-edit-text').tap()
  await page.getByTestId('text-sheet-field').fill('Happy birthday Ama')
  await page.getByTestId('text-sheet-done').tap()
  await expect.poll(async () => (await layers(page))[0]?.text).toBe('Happy birthday Ama')

  await page.getByTestId('selection-delete').tap()
  await expect(page.getByTestId('selection-bar')).toHaveCount(0)
  await expect(page.getByTestId('tool-text')).toBeInViewport({ ratio: 1 })
  await expect.poll(async () => (await layers(page)).length).toBe(0)
})

test('opens the text with a double tap and drops it when left empty', async ({ page }) => {
  await addText(page, 'Hello')
  await page.getByTestId('text-sheet-done').tap()
  await page.getByTestId('selection-done').tap()
  await expect(page.getByTestId('selection-bar')).toHaveCount(0)
  const at = await middle(page)
  await page.touchscreen.tap(...at)
  await page.touchscreen.tap(...at)
  await expect(page.getByTestId('text-sheet-field')).toHaveValue('Hello')
  await page.getByTestId('text-sheet-field').fill('')
  await page.getByTestId('text-sheet-done').tap()
  await expect.poll(async () => (await layers(page)).length).toBe(0)
})
