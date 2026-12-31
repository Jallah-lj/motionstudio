import { expect, test } from '@playwright/test'

test('a search page leads to a template that can be used', async ({ page }) => {
  await page.goto('/make/birthday-video')
  await expect(page).toHaveTitle(/^Birthday video maker/)
  await page.getByRole('link', { name: 'Start with Birthday' }).click()
  await expect(page).toHaveURL(/\/template\/birthday$/)
  await expect(page.getByTestId('share-title')).toHaveText('Birthday')
  await expect(page).toHaveTitle(/^Birthday: free .* · MotionStudio$/)
  expect(await page.locator('link[rel=canonical]').getAttribute('href')).toBe('https://motionstudioapp.com/template/birthday')
  await page.getByRole('link', { name: 'All templates' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('video templates')
})

test('the list of templates fits a phone and shows its pictures', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/templates')
  const first = page.locator('.card img').first()
  await first.scrollIntoViewIfNeeded()
  await expect.poll(() => first.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('an address that does not exist asks not to be listed', async ({ page }) => {
  await page.goto('/nothing-here')
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', 'noindex')
})
