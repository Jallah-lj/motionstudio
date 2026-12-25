import { expect, test } from '@playwright/test'

const background = "getComputedStyle(document.documentElement).getPropertyValue('--color-bg').trim()"
const DARK = '#0b0a08'
const LIGHT = '#f7f3eb'

test.beforeEach(async ({ page }) => {
  await page.goto('/editor')
  const welcome = page.getByRole('dialog')
  if (await welcome.waitFor({ timeout: 3000 }).then(() => true, () => false)) await page.keyboard.press('Escape')
})

test('the choice applies at once and is remembered', async ({ page }) => {
  await page.getByTestId('theme-menu').click()
  await page.getByTestId('theme-light').click()
  await expect.poll(() => page.evaluate(background)).toBe(LIGHT)
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.getByTestId('theme-menu').click()
  await expect(page.getByTestId('theme-light')).toHaveAttribute('aria-checked', 'true')
  await page.getByTestId('theme-dark').click()
  await expect.poll(() => page.evaluate(background)).toBe(DARK)
})

test('System follows the computer while the page is open', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await expect.poll(() => page.evaluate(background)).toBe(LIGHT)
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect.poll(() => page.evaluate(background)).toBe(DARK)
  // A fixed choice ignores the computer.
  await page.getByTestId('theme-menu').click()
  await page.getByTestId('theme-dark').click()
  await page.emulateMedia({ colorScheme: 'light' })
  await expect.poll(() => page.evaluate(background)).toBe(DARK)
})

test('the saved theme is set before the app starts, so nothing flashes', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.evaluate(() => localStorage.setItem('motionstudio:theme', 'light'))
  // Without the app's own code, only the early script can set the theme.
  await page.route('**/assets/*.js', (route) => route.abort())
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
})
