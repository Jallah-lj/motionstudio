import { expect, test } from '@playwright/test'
import { openEditor } from './helpers'

// These tests exercise the account UI only. They never submit credentials,
// so nothing is sent to the real Firebase project.
test.describe('account UI', () => {
  test('opens the sign-in dialog, switches modes and closes', async ({ page }) => {
    await openEditor(page)
    await page.getByTestId('sign-in').click()
    const dialog = page.getByTestId('auth-dialog')
    await expect(dialog).toBeVisible()
    await expect(page.getByTestId('auth-email')).toBeFocused()
    await expect(dialog.getByRole('heading')).toHaveText('Sign in to MotionStudio')

    await page.getByTestId('auth-mode-sign-up').click()
    await expect(dialog.getByRole('heading')).toHaveText('Create your account')
    await expect(page.getByTestId('auth-password')).toHaveAttribute('autocomplete', 'new-password')
    await dialog.getByRole('button', { name: 'Back to sign in' }).click()
    await dialog.getByRole('button', { name: 'Forgot password?' }).click()
    await expect(page.getByTestId('auth-password')).toHaveCount(0)

    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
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
