import { expect, test } from '@playwright/test'
import { openEditor } from './helpers'

// These tests exercise the account UI only. They never submit valid
// credentials, so nothing is sent to the real Firebase project.
test.describe('account UI', () => {
  test('opens the sign-in dialog, switches modes and closes', async ({ page }) => {
    await openEditor(page)
    await page.getByTestId('sign-in').click()
    const dialog = page.getByTestId('auth-dialog')
    const title = dialog.getByRole('heading', { level: 2 })
    await expect(dialog).toBeVisible()
    await expect(page.getByTestId('auth-email')).toBeFocused()
    await expect(title).toHaveText('Welcome back')

    await page.getByTestId('auth-mode-sign-up').click()
    await expect(title).toHaveText('Create your account')
    await expect(page.getByTestId('auth-password')).toHaveAttribute('autocomplete', 'new-password')
    await page.getByTestId('auth-mode-sign-in').click()
    await expect(page.getByTestId('auth-password')).toHaveAttribute('autocomplete', 'current-password')

    await dialog.getByRole('button', { name: 'Forgot password?' }).click()
    await expect(title).toHaveText('Reset your password')
    await expect(page.getByTestId('auth-password')).toHaveCount(0)
    await dialog.getByRole('button', { name: 'Back to sign in' }).click()
    await expect(page.getByTestId('auth-password')).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  })

  test('validates locally before sending anything', async ({ page }) => {
    await openEditor(page)
    const authRequests: string[] = []
    page.on('request', (request) => {
      if (request.url().includes('identitytoolkit')) authRequests.push(request.url())
    })
    await page.getByTestId('sign-in').click()

    await page.getByTestId('auth-email').fill('not-an-email')
    await page.getByTestId('auth-submit').click()
    await expect(page.getByTestId('auth-error')).toHaveText('Enter a valid email address.')

    await page.getByTestId('auth-mode-sign-up').click()
    await page.getByTestId('auth-email').fill('someone@example.com')
    await page.getByTestId('auth-password').fill('abc')
    await expect(page.getByTestId('auth-strength')).toContainText('At least 6 characters')
    await page.getByTestId('auth-submit').click()
    await expect(page.getByTestId('auth-error')).toContainText('at least 6 characters')

    await page.getByTestId('auth-password').fill('Motion-2026!')
    await expect(page.getByTestId('auth-strength')).toContainText('Strong')
    await page.getByTestId('auth-reveal').click()
    await expect(page.getByTestId('auth-password')).toHaveAttribute('type', 'text')

    await page.getByTestId('auth-guest').click()
    await expect(page.getByTestId('auth-dialog')).toHaveCount(0)
    expect(authRequests).toEqual([])
  })

  test('typing in the dialog does not trigger editor shortcuts', async ({ page }) => {
    await openEditor(page)
    await page.getByTestId('sign-in').click()
    await page.getByTestId('auth-email').fill('r')
    await page.getByTestId('auth-email').press('t')
    await expect(page.getByTestId('tool-select')).toHaveAttribute('aria-checked', 'true')
    await expect(page.getByTestId('auth-email')).toHaveValue('rt')
  })
})

test('Google sign-in opens the Google window under the production security policy', async ({ page, context }) => {
  const violations: string[] = []
  page.on('console', (message) => {
    if (/Content Security Policy/i.test(message.text())) violations.push(message.text())
  })
  // Stop at Google's door: no account is used and nothing is signed in.
  await context.route('https://accounts.google.com/**', (route) => route.fulfill({ contentType: 'text/html', body: '<title>Google</title>' }))
  await openEditor(page)
  await page.getByTestId('sign-in').click()
  const [popup] = await Promise.all([page.waitForEvent('popup'), page.getByTestId('auth-google').click()])
  await popup.waitForURL(/^https:\/\/accounts\.google\.com\//, { timeout: 20_000 })
  expect(violations).toEqual([])
  await popup.close()
  await expect(page.getByTestId('auth-error')).toContainText('closed before sign-in finished', { timeout: 20_000 })
})
