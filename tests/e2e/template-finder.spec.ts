import { expect, test } from '@playwright/test'
import { openEditor, readStored, showPart } from './helpers'

test('templates are found by search and by shape', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('template-search').fill('logo')
  await expect(page.getByTestId('template-chrome-logo')).toBeVisible()
  await expect(page.getByTestId('template-newspaper')).toHaveCount(0)
  await page.getByTestId('shape-tall').click()
  await expect(page.getByText('Nothing found for “logo”.')).toBeVisible()
  await page.getByRole('button', { name: 'See all templates' }).click()
  await expect(page.getByTestId('templates-all')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('template-newspaper')).toBeVisible()
})

test('a template can be watched large before it is used', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('templates-print').click()
  await page.getByTestId('template-newspaper').hover()
  await page.getByTestId('preview-newspaper').click()
  const details = page.getByTestId('template-details')
  await expect(details).toContainText('1080 × 1920')
  await expect(details.locator('canvas').first()).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(details).toHaveCount(0)
  await expect(page.getByTestId('welcome-dialog')).toBeVisible()
  await page.getByTestId('preview-newspaper').click()
  await page.getByTestId('template-use').click()
  await expect(page.getByTestId('project-name')).toHaveValue('Newspaper')
})

test('the word in the 3D showcase opens as an editable solid object', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('solid-word').fill('hello')
  await page.getByTestId('solid-look-chrome').click()
  await expect(page.getByTestId('solid-showcase').locator('canvas').first()).toBeVisible()
  await page.getByTestId('solid-open').click()
  await expect(page.getByTestId('project-name')).toHaveValue('HELLO')
  await expect.poll(() => readStored(page, 'projects')).toMatch(/"solid":\{[^}]*"material":"chrome"/)
})

test('any layer can be made solid, changed and undone', async ({ page }) => {
  await openEditor(page)
  await page.getByTestId('image-input').setInputFiles('src/assets/samples/ocean.webp')
  await expect(page.getByTestId('layer-count')).toHaveText('1')
  await showPart(page, 'look')
  await page.getByRole('button', { name: '3D object' }).click()
  await page.getByTestId('prop-solid').check()
  await page.getByTestId('solid-material').selectOption('metal')
  await expect.poll(() => readStored(page, 'projects')).toMatch(/"material":"metal"/)
  expect(await readStored(page, 'projects')).toMatch(/"tiltY":28/)
  await page.getByTestId('prop-solid').uncheck()
  await expect.poll(() => readStored(page, 'projects')).not.toMatch(/"solid"/)
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })
  test('cards keep their pictures and nothing is wider than the screen', async ({ page }) => {
    await page.goto('/')
    const card = page.getByTestId('template-retro-tv')
    await card.scrollIntoViewIfNeeded()
    expect((await card.boundingBox())!.width).toBeGreaterThan(150)
    expect(await page.getByTestId('welcome-dialog').evaluate((home) => home.scrollWidth - home.clientWidth)).toBeLessThanOrEqual(0)
    await page.getByTestId('preview-retro-tv').tap()
    await expect(page.getByTestId('template-use')).toBeInViewport()
  })
})

test('switching back to what the device uses follows the device again', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  await page.getByTestId('welcome-dialog').getByTestId('theme-toggle').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByTestId('welcome-dialog').getByTestId('theme-toggle').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})
