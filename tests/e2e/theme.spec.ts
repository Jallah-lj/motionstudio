import { expect, test } from '@playwright/test'

const background = "getComputedStyle(document.documentElement).getPropertyValue('--color-bg').trim()"
const DARK = '#0b0a08'
const LIGHT = '#f7f3eb'

test('one press switches themes on Home and in the editor and survives reload', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  const home = page.getByTestId('welcome-dialog')
  await home.getByRole('button', { name: 'Switch to dark mode' }).click()
  await expect.poll(() => page.evaluate(background)).toBe(DARK)
  await expect(page.locator('meta[name=theme-color]')).toHaveAttribute('content', DARK)
  await home.getByTestId('template-blank').click()
  await expect(home).toHaveCount(0)
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByTestId('theme-toggle').press('Enter')
  await expect.poll(() => page.evaluate(background)).toBe(LIGHT)
  await expect(page.locator('meta[name=theme-color]')).toHaveAttribute('content', LIGHT)
  await expect(page.getByRole('radiogroup', { name: 'Appearance' })).toHaveCount(0)
})

test('System follows the device and can be restored in Settings', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/editor')
  await page.getByTestId('template-blank').click()
  await expect.poll(() => page.evaluate(background)).toBe(LIGHT)
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect.poll(() => page.evaluate(background)).toBe(DARK)
  await page.getByTestId('theme-toggle').click()
  await expect.poll(() => page.evaluate(background)).toBe(LIGHT)
  await page.emulateMedia({ colorScheme: 'light' })
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect.poll(() => page.evaluate(background)).toBe(LIGHT)
  await page.getByRole('button', { name: 'Start screen' }).click()
  await page.getByTestId('home-settings').click()
  await page.getByTestId('theme-system').click()
  await expect.poll(() => page.evaluate(background)).toBe(DARK)
  await expect(page.getByTestId('theme-system')).toHaveAttribute('aria-checked', 'true')
})

test('the saved theme and glowing mark appear before the bundle and leave when ready', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'no-preference' })
  await page.addInitScript(() => localStorage.setItem('motionstudio:theme', 'light'))
  let resume!: () => void
  const gate = new Promise<void>(resolve => { resume = resolve })
  await page.route(/\/(assets\/[^/]+\.js|src\/main\.tsx)$/, async route => {
    await gate
    await route.continue()
  })
  await page.goto('/', { waitUntil: 'commit' })
  const launch = page.getByTestId('launch')
  try {
    await expect(launch).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    await expect(page.locator('meta[name=theme-color]')).toHaveAttribute('content', LIGHT)
    await expect.poll(() => launch.locator('img').evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    const animation = () => launch.locator('.launch-mark').evaluate(el => getComputedStyle(el, '::before').animationName)
    await expect.poll(animation).not.toBe('none')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect.poll(animation).toBe('none')
  } finally {
    resume()
  }
  await expect(page.getByTestId('welcome-dialog')).toBeVisible()
  await expect(launch).toBeHidden()
})

test.describe('phone header', () => {
  test.use({ viewport: { width: 320, height: 600 }, hasTouch: true, isMobile: true })
  test('switches in Settings and keeps the editor controls on screen', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await page.goto('/')
    await page.getByTestId('template-shop-promo').tap()
    await expect(page.getByTestId('welcome-dialog')).toHaveCount(0)
    await page.getByTestId('project-menu').tap()
    await page.getByTestId('projects-settings').tap()
    await page.getByTestId('theme-dark').tap()
    await expect.poll(() => page.evaluate(background)).toBe(DARK)
    await page.keyboard.press('Escape')
    for (const name of ['motion-toggle', 'project-name', 'project-menu', 'export-open']) {
      await expect(page.getByTestId(name)).toBeInViewport({ ratio: 1 })
    }
  })
})
