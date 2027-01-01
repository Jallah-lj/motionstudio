import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { FakeCloud } from './fake-cloud'

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

async function openAccount(page: Page): Promise<void> {
  await page.goto('/')
  await page.getByTestId('template-blank-portrait').tap()
  await page.getByTestId('tips-skip').tap()
  await page.getByTestId('sign-in').tap()
  await expect(page.getByTestId('auth-dialog')).toBeVisible()
}
const sideways = (page: Page) => page.getByTestId('auth-dialog').evaluate((page) => page.scrollWidth - page.clientWidth)

test('signing in on a phone fills the screen and works', async ({ page, context }) => {
  const cloud = new FakeCloud()
  await cloud.attach(context)
  await openAccount(page)
  const dialog = page.getByTestId('auth-dialog')
  await expect(dialog.getByRole('heading', { name: 'Sign in' })).toContainText('Pick up')
  expect(await dialog.boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 })
  // No keyboard over a page nobody has seen yet.
  await expect(page.getByTestId('auth-email')).not.toBeFocused()
  await page.getByTestId('auth-email').tap()
  await page.getByTestId('auth-email').fill(cloud.email)
  await page.getByTestId('auth-password').fill(cloud.password)
  // A keyboard leaves about half of the screen. The button has to be in it.
  await expect.poll(async () => { const box = (await page.getByTestId('auth-submit').boundingBox())!; return box.y + box.height }).toBeLessThan(400)
  await page.getByTestId('auth-reveal').tap()
  await expect(page.getByTestId('auth-password')).toHaveAttribute('type', 'text')
  await page.getByTestId('auth-submit').tap()
  await expect(dialog).toHaveCount(0, { timeout: 15_000 })
  await expect(page.getByTestId('account-menu')).toBeVisible()
})

test('a wrong password is explained, and the steps lead to each other', async ({ page, context }) => {
  const cloud = new FakeCloud()
  await cloud.attach(context)
  await openAccount(page)
  const dialog = page.getByTestId('auth-dialog')
  await page.getByTestId('auth-email').fill(cloud.email)
  await page.getByTestId('auth-password').fill('not-the-one')
  await page.getByTestId('auth-submit').tap()
  await expect(page.getByTestId('auth-error')).toBeVisible()
  await dialog.getByRole('button', { name: 'Forgot password?' }).tap()
  await expect(dialog.getByRole('heading', { name: 'Reset your password' })).toBeVisible()
  await expect(page.getByTestId('auth-password')).toHaveCount(0)
  await expect(page.getByTestId('auth-email')).toHaveValue(cloud.email)
  await page.getByTestId('auth-mode-sign-in').tap()
  await page.getByTestId('auth-mode-sign-up').tap()
  await expect(dialog.getByRole('heading', { name: 'Create your account' })).toContainText('first cut')
  await page.getByTestId('auth-password').fill('abc')
  await expect(page.getByTestId('auth-strength')).toContainText('At least 6 characters')
  await page.getByTestId('auth-email').fill('ama@light')
  await page.getByTestId('auth-password').tap()
  await page.getByTestId('auth-submit').tap()
  await expect(dialog).toContainText('doesn’t look like an email address')
  await expect(page.getByTestId('auth-error')).toHaveCount(0)
  expect(await sideways(page)).toBe(0)
  await page.getByTestId('auth-guest').tap()
  await expect(dialog).toHaveCount(0)
})

test.describe('a small phone', () => {
  test.use({ viewport: { width: 320, height: 568 } })
  test('everything can be reached and nothing sticks out', async ({ page }) => {
    await openAccount(page)
    for (const next of ['auth-mode-sign-up', 'auth-mode-sign-in']) {
      expect(await sideways(page)).toBe(0)
      await page.getByTestId(next).tap()
      expect(await page.getByTestId('auth-dialog').evaluate((page) => page.scrollTop)).toBe(0)
    }
    for (const id of ['auth-guest', 'auth-submit', 'auth-reveal', 'auth-mode-sign-up']) expect((await page.getByTestId(id).boundingBox())!.height, id).toBeGreaterThanOrEqual(44)
  })
})
