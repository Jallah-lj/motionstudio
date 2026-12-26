import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { FakeCloud } from './fake-cloud'
import { createObject, openEditor } from './helpers'

async function signIn(page: Page, cloud: FakeCloud) {
  await openEditor(page)
  await page.getByTestId('sign-in').click()
  await page.getByTestId('auth-email').fill(cloud.email)
  await page.getByTestId('auth-password').fill(cloud.password)
  await page.getByTestId('auth-submit').click()
  await expect(page.getByTestId('account-menu')).toHaveAttribute('data-sync', 'synced', { timeout: 15_000 })
}

async function rename(page: Page, name: string) {
  await page.getByTestId('project-name').fill(name)
  await page.getByTestId('project-name').press('Enter')
}

test('two devices editing the same project never overwrite each other silently', async ({ browser }) => {
  const cloud = new FakeCloud()
  const [first, second] = await Promise.all([browser.newContext(), browser.newContext()])
  await Promise.all([cloud.attach(first), cloud.attach(second)])
  const laptop = await first.newPage()
  const desktop = await second.newPage()

  await signIn(laptop, cloud)
  await rename(laptop, 'Launch video')
  await expect.poll(() => cloud.projectNames()).toContain('Launch video')

  await signIn(desktop, cloud)
  await desktop.getByTestId('project-menu').click()
  await desktop.getByRole('menuitem', { name: 'Launch video' }).click()
  await expect(desktop.getByTestId('project-name')).toHaveValue('Launch video')
  await rename(desktop, 'Desktop version')
  await expect.poll(() => cloud.projectNames()).toContain('Desktop version')

  // The laptop still has the older version open.
  await rename(laptop, 'Laptop version')
  const dialog = laptop.getByTestId('conflict-dialog')
  await expect(dialog).toContainText('Desktop version')
  expect(cloud.projectNames()).not.toContain('Laptop version')

  await laptop.getByTestId('conflict-both').click()
  await expect(dialog).toHaveCount(0)
  await expect(laptop.getByTestId('project-name')).toHaveValue('Laptop version (this device)')
  await expect.poll(() => cloud.projectNames()).toEqual(expect.arrayContaining(['Desktop version', 'Laptop version (this device)']))
  await Promise.all([first.close(), second.close()])
})

test('deleting a project removes it from the browser and the cloud', async ({ page, context }) => {
  const cloud = new FakeCloud()
  await cloud.attach(context)
  await signIn(page, cloud)
  await createObject(page, 'circle', 640, 360)
  await rename(page, 'Throwaway')
  await expect.poll(() => cloud.projectNames()).toContain('Throwaway')
  await page.getByTestId('project-menu').click()
  await page.getByRole('button', { name: 'Delete Throwaway' }).click()
  await expect(page.getByTestId('delete-project-dialog')).toContainText('Throwaway')
  await page.getByTestId('confirm-delete-project').click()
  await expect(page.getByTestId('project-name')).toHaveValue('Untitled Project')
  await expect(page.getByTestId('layer-count')).toHaveText('0')
  expect(cloud.projectNames()).not.toContain('Throwaway')
  await page.reload()
  await page.getByTestId('project-menu').click()
  await expect(page.getByRole('menuitem', { name: 'Throwaway' })).toHaveCount(0)
})

test('verifies the email and deletes the account after confirming the password', async ({ page, context }) => {
  const cloud = new FakeCloud()
  await cloud.attach(context)
  await signIn(page, cloud)
  await page.getByTestId('account-menu').click()
  await expect(page.getByTestId('verify-email')).toBeVisible()
  cloud.emailVerified = true
  await page.getByRole('button', { name: 'I’ve verified' }).click()
  await expect(page.getByTestId('verify-email')).toHaveCount(0)

  await page.getByTestId('delete-account').click()
  await expect(page.getByTestId('confirm-delete-account')).toBeDisabled()
  await page.getByTestId('delete-account-understood').check()
  await page.getByTestId('delete-account-password').fill('wrong-password')
  await page.getByTestId('confirm-delete-account').click()
  await expect(page.getByTestId('delete-account-error')).toContainText('incorrect')
  expect(cloud.accountExists).toBe(true)
  await page.getByTestId('delete-account-password').fill(cloud.password)
  await page.getByTestId('confirm-delete-account').click()
  await expect(page.getByTestId('sign-in')).toBeVisible()
  expect(cloud.accountExists).toBe(false)
  expect(cloud.documents.size).toBe(0)
  await expect(page.getByTestId('layer-list').or(page.getByText('Nothing here yet'))).toBeVisible()
})
