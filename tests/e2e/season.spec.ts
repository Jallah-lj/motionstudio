import { expect, test } from '@playwright/test'
import { FakeCloud } from './fake-cloud'
import { clickCanvas, createObject, openEditor, openLibrary, unfoldLayers } from './helpers'

test.beforeEach(({ page }) => unfoldLayers(page))

const PHONE = { width: 390, height: 844 }

test('one tap adds snow as a single row that can be opened, hidden and deleted', async ({ page }) => {
  await openEditor(page)
  await createObject(page, 'rectangle', 640, 360)
  await openLibrary(page, 'decor')
  await page.getByTestId('effect-snow').click()
  const fold = page.getByTestId('layer-fold')
  await expect(fold).toContainText('Snow (38)')
  await expect(page.getByTestId('timeline-fold')).toHaveText('Snow (38)')
  await expect(page.getByTestId('layer-item')).toHaveCount(1)

  // The rectangle passes all the snow in one step, and back.
  await page.getByTestId('layer-item').hover()
  await page.getByTestId('layer-item').getByRole('button', { name: 'Move up' }).click()
  await expect(page.getByTestId('layer-list').locator('> li').first()).toHaveAttribute('data-testid', 'layer-item')
  await page.getByTestId('layer-item').hover()
  await page.getByTestId('layer-item').getByRole('button', { name: 'Move down' }).click()
  await expect(page.getByTestId('layer-list').locator('> li').first()).toHaveAttribute('data-testid', 'layer-fold')

  await page.getByTestId('layer-fold-toggle').click()
  await expect(page.getByTestId('layer-item')).toHaveCount(39)
  await page.getByTestId('layer-fold-toggle').click()
  await page.getByTestId('layer-fold-visibility').click()
  await expect(fold).toHaveAttribute('data-hidden', 'true')
  await page.getByTestId('layer-fold-delete').click()
  await expect(page.getByTestId('layer-count')).toHaveText('1')
})

test('effects work on a phone and the picture under them can still be selected', async ({ browser }) => {
  const context = await browser.newContext({ viewport: PHONE, hasTouch: true, isMobile: true })
  const page = await context.newPage()
  await openEditor(page)
  await page.getByTestId('tool-shapes').click()
  await page.getByTestId('shape-square').click()
  await page.getByTestId('selection-done').click()
  for (const id of ['lights', 'fireworks', 'confetti', 'goldFrame']) {
    await openLibrary(page, 'decor')
    const box = await page.getByTestId(`effect-${id}`).boundingBox()
    expect(box!.x + box!.width).toBeLessThanOrEqual(PHONE.width)
    await page.getByTestId(`effect-${id}`).click()
    await expect(page.getByTestId('library-panel')).toHaveCount(0)
    await page.getByTestId('selection-done').click()
  }
  await expect(page.getByTestId('timeline-fold')).toHaveCount(4)
  await expect(page.getByTestId('notification')).toHaveCount(0)
  await clickCanvas(page, 640, 360)
  await expect(page.getByTestId('selection-bar')).toBeVisible()
  await page.getByTestId('selection-delete').click()
  await expect(page.getByTestId('timeline-row')).toHaveCount(0)
  await expect(page.getByTestId('timeline-fold')).toHaveCount(4)
  await page.getByTestId('timeline-fold').first().click()
  await page.getByTestId('selection-delete').click()
  await expect(page.getByTestId('timeline-fold')).toHaveCount(3)
  await context.close()
})

test('starts the New Year template', async ({ page }) => {
  await openEditor(page)
  await page.getByTestId('new-project').click()
  await page.getByTestId('template-new-year').click()
  await expect(page.getByTestId('project-name')).toHaveValue('New Year')
})

test('sends a problem report without an account, showing exactly what is sent', async ({ page, context }) => {
  const cloud = new FakeCloud()
  await cloud.attach(context)
  await page.setViewportSize(PHONE)
  await openEditor(page)
  await page.evaluate(() => setTimeout(() => Promise.reject(new Error('Test failure in “Mary’s party”')), 0))
  await page.getByTestId('project-menu').click()
  await page.getByTestId('projects-report').click()
  await page.getByTestId('report-category').selectOption('Exporting a video')
  await page.getByTestId('report-message').fill('Export stopped')
  await page.getByTestId('report-steps').fill('Pressed Export')
  await expect(page.getByTestId('report-contents')).toContainText('Error: Test failure in [name]')
  await page.getByTestId('report-send').click()
  await expect(page.getByTestId('notification')).toContainText('Your report was sent')
  const reports = [...cloud.documents].filter(([name]) => /\/reports\/\d{6}-\d{1,2}$/.test(name))
  expect(reports).toHaveLength(1)
  const { fields } = reports[0][1]
  expect(Object.keys(fields).sort()).toEqual(['device', 'error', 'message', 'screen', 'sentAt', 'version'])
  expect(fields.message).toEqual({ stringValue: '[Exporting a video] Export stopped\n\nSteps: Pressed Export' })
  expect(fields.error).toEqual({ stringValue: 'Test failure in [name]' })
})

test('keeps the report open when it cannot be sent', async ({ page, context }) => {
  await context.route('https://firestore.googleapis.com/**', (route) => route.fulfill({ status: 403, json: { error: { code: 403, status: 'PERMISSION_DENIED', message: 'no' } } }))
  await openEditor(page)
  await page.getByTestId('editor-help').click()
  await page.getByTestId('help-report').click()
  await expect(page.getByTestId('report-send')).toBeDisabled()
  await page.getByTestId('report-message').fill('Something')
  await page.getByTestId('report-send').click()
  await expect(page.getByText('Choose what it is about.')).toBeVisible()
  await expect(page.getByTestId('report-category')).toBeFocused()
  await page.getByTestId('report-category').selectOption('Something else')
  await page.getByTestId('report-send').click()
  await expect(page.getByTestId('report-failure')).toContainText('Try again')
  await expect(page.getByTestId('report-message')).toHaveValue('Something')
})
