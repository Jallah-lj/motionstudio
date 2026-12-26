import { expect, test } from '@playwright/test'
import { createObject, openEditor, unfoldLayers } from './helpers'

test.beforeEach(({ page }) => unfoldLayers(page))

test('runs under the production Content-Security-Policy without violations', async ({ page }) => {
  const violations: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error' && /Content Security Policy/i.test(message.text())) violations.push(message.text())
  })
  const response = await page.goto('/')
  expect(response?.headers()['content-security-policy']).toContain("script-src 'self'")
  await openEditor(page)
  await createObject(page, 'rectangle', 300, 200)
  await createObject(page, 'text', 640, 500)
  await expect(page.getByTestId('layer-count')).toHaveText('2')
  expect(violations).toEqual([])
})

test('renders imported text as plain text, never as HTML', async ({ page }) => {
  await openEditor(page)
  let dialogOpened = false
  page.on('dialog', (dialog) => {
    dialogOpened = true
    void dialog.dismiss()
  })
  const payload = '<img src=x onerror="window.__pwned=1">'
  await createObject(page, 'rectangle', 300, 200)
  await page.getByTestId('layer-name').first().dblclick()
  await page.getByTestId('layer-name-input').fill(payload)
  await page.getByTestId('layer-name-input').press('Enter')
  await expect(page.getByTestId('layer-name').first()).toHaveText(payload)
  expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined()
  expect(dialogOpened).toBe(false)
})
