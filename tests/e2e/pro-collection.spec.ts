import { resolve } from 'node:path'
import { expect, test } from '@playwright/test'
import { openEditor, readStored, recordClip } from './helpers'

const sample = (name: string) => resolve(`src/assets/samples/${name}.webp`)

test('templates are sorted by kind and take a photo or a video', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('templates-all')).toHaveText('All 84')
  await expect(page.getByTestId('template-boarding-pass')).toHaveCount(0)
  await page.getByTestId('templates-print').click()
  await expect(page.getByTestId('template-boarding-pass')).toBeVisible()
  await expect(page.getByTestId('template-newspaper').locator('canvas').first()).toBeVisible()
  await page.getByTestId('template-newspaper').click()
  await expect(page.getByTestId('project-name')).toHaveValue('Newspaper')
  await expect(page.getByTestId('save-status')).toHaveText('Saved')
  // The paper itself is saved inside the project, so it opens anywhere.
  expect(await readStored(page, 'projects')).toContain('prop-newsprint')
  expect(await readStored(page, 'projects')).not.toMatch(/"dataUrl":"\/assets/)

  const files = page.getByTestId('fill-photos-files')
  await files.setInputFiles({ name: 'clip.mp4', mimeType: 'video/mp4', buffer: await recordClip(page) })
  await expect(page.getByTestId('fill-photos')).toHaveCount(0)
  await expect.poll(() => readStored(page, 'projects')).toContain('"type":"video"')
})

test('a video from the project media fills a photo spot', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('template-retro-tv').click()
  await expect(page.getByTestId('project-name')).toHaveValue('Retro TV')
  const before = await page.getByTestId('layer-count').innerText()
  await page.getByTestId('tool-library').click()
  await page.getByTestId('library-tab-media').click()
  await page.getByTestId('media-input').setInputFiles({ name: 'clip.mp4', mimeType: 'video/mp4', buffer: await recordClip(page) })
  await page.getByTestId('media-item').filter({ hasText: 'clip' }).getByText('Fill slot').click()
  await expect(page.getByTestId('fill-photos')).toHaveCount(0)
  await expect(page.getByTestId('layer-count')).toHaveText(before)
})

test('a pro animation is applied to a photo, can be undone, and plays', async ({ page }) => {
  await openEditor(page)
  await page.getByTestId('image-input').setInputFiles(sample('ocean'))
  await expect(page.getByTestId('layer-count')).toHaveText('1')
  await page.getByTestId('animations-depth').click()
  await page.locator('[data-testid^="animation-"]:not([disabled])').first().click()
  // It is played at once, to show what was chosen.
  await expect.poll(async () => Number(await page.getByTestId('timeline-ruler').getAttribute('aria-valuenow'))).toBeGreaterThan(5)
  await expect.poll(() => readStored(page, 'projects')).toMatch(/"tilt[XY]":[[{]/)
  await page.keyboard.press('Control+z')
  await expect.poll(() => readStored(page, 'projects')).not.toMatch(/"tilt[XY]":[[{]/)
})

test('an auto edit on a television brings the television with it', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('pro-edits-all')).toHaveText('See all 69')
  await page.getByTestId('pro-edit-retro-tv').click()
  await page.getByTestId('auto-edit-files').setInputFiles([sample('ocean'), sample('villa'), sample('collection')])
  await expect(page.getByTestId('auto-edit-item')).toHaveCount(3)
  await page.getByTestId('auto-edit-title').fill('Tonight')
  await page.getByTestId('auto-edit-make').click()
  await expect(page.getByTestId('auto-edit-dialog')).toHaveCount(0, { timeout: 20_000 })
  await expect(page.getByTestId('project-name')).toHaveValue('Tonight')
  await expect.poll(() => readStored(page, 'projects')).toContain('prop-tv')
  expect(await readStored(page, 'projects')).not.toMatch(/"dataUrl":"\/assets/)
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })
  test('the gallery fits the screen', async ({ page }) => {
    await page.goto('/')
    await page.getByTestId('templates-fire').click()
    await expect(page.getByTestId('template-hot-sale')).toBeVisible()
    expect(await page.getByTestId('welcome-dialog').evaluate((home) => home.scrollWidth - home.clientWidth)).toBeLessThanOrEqual(0)
  })
})
