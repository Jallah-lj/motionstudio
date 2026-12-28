import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { exportedColours, openEditor, openLibrary, readStored, recordClip, setField, unfoldLayers } from './helpers'

type Saved = { name: string; type: string; effects?: { kind: string; strength: number }[] }
const layers = async (page: Page) => (JSON.parse((await readStored(page, 'projects')) ?? '{"scenes":[{"layers":[]}]}') as { scenes: { layers: Saved[] }[] }).scenes[0].layers
const kinds = async (page: Page) => (await layers(page)).map(({ effects }) => effects?.map(({ kind }) => kind) ?? [])

/** One video, red and then blue, that fills the canvas and is selected. */
async function clip(page: Page): Promise<void> {
  await openEditor(page)
  await page.getByTestId('image-input').setInputFiles({ name: 'clip.mp4', mimeType: 'video/mp4', buffer: await recordClip(page) })
  await expect(page.getByTestId('prop-video-info')).toContainText('320 × 180')
  await page.getByTestId('open-crop').click()
  await page.getByTestId('canvas-fill').click()
}

test('an effect on a video is in the exported video', async ({ page }) => {
  test.setTimeout(90_000)
  await clip(page)
  await openLibrary(page, 'pro-effects')
  await page.getByTestId('effect-search').fill('thermal')
  await page.getByTestId('pro-effect-thermal').click()
  await setField(page, 'effect-strength', '100')
  await expect.poll(() => layers(page)).toMatchObject([{ effects: [{ kind: 'thermal', strength: 100 }] }])
  // Pure red is seen as warmth, so it is no longer red alone.
  const [colour] = await exportedColours(page, 0.2, [[0.5, 0.5]])
  expect(colour[1] + colour[2]).toBeGreaterThan(60)
})

test('up to three effects on one layer, changed, taken away and undone', async ({ page }) => {
  await clip(page)
  await openLibrary(page, 'pro-effects')
  await page.getByTestId('pro-effect-vhs').click()
  await page.getByTestId('pro-effect-crt').click()
  await expect.poll(() => kinds(page)).toEqual([['crt']])
  await page.getByTestId('effect-add').click()
  await page.getByTestId('effect-group-light').click()
  await page.getByTestId('pro-effect-lightLeak').click()
  await page.getByTestId('effect-add').click()
  await page.getByTestId('effect-group-film').click()
  await page.getByTestId('pro-effect-dust').click()
  await expect.poll(() => kinds(page)).toEqual([['crt', 'lightLeak', 'dust']])
  await expect(page.getByTestId('effect-add')).toHaveCount(0)
  await page.getByTestId('effect-slot-1').click()
  await page.getByTestId('effect-remove').click()
  await expect.poll(() => kinds(page)).toEqual([['crt', 'dust']])
  await page.getByTestId('undo').click()
  await expect.poll(() => kinds(page)).toEqual([['crt', 'lightLeak', 'dust']])
})

test('an effect for the whole video covers everything, and goes away completely', async ({ page }) => {
  await clip(page)
  await openLibrary(page, 'pro-effects')
  await page.getByTestId('effect-whole-video').click()
  await expect(page.getByTestId('effect-target')).toContainText('Whole video')
  await page.getByTestId('pro-effect-super8').click()
  await expect.poll(async () => (await layers(page)).map(({ name, effects }) => [name, effects?.[0].kind])).toEqual([['clip', undefined], ['Super 8', 'super8']])
  await page.getByTestId('effect-remove').click()
  await expect.poll(() => kinds(page)).toEqual([[]])
})

test('an effect for the whole video is named after the effect in use, unless it was renamed', async ({ page }) => {
  await unfoldLayers(page)
  await openEditor(page)
  await openLibrary(page, 'pro-effects')
  const names = async () => (await layers(page)).map(({ name }) => name)
  await page.getByTestId('pro-effect-super8').click()
  await expect.poll(names).toEqual(['Super 8'])
  await page.getByTestId('pro-effect-vhs').click()
  await expect.poll(() => kinds(page)).toEqual([['vhs']])
  await expect.poll(names).toEqual(['VHS tape'])

  // One undo takes back the effect and its name together.
  await page.keyboard.press('Control+z')
  await expect.poll(async () => [await names(), await kinds(page)]).toEqual([['Super 8'], [['super8']]])

  // The second effect does not change the name; taking the first away does.
  await page.getByTestId('effect-add').click()
  await page.getByTestId('pro-effect-crt').click()
  await expect.poll(() => kinds(page)).toEqual([['super8', 'crt']])
  await expect.poll(names).toEqual(['Super 8'])
  await page.getByTestId('effect-slot-0').click()
  await page.getByTestId('effect-remove').click()
  await expect.poll(() => kinds(page)).toEqual([['crt']])
  await expect.poll(names).toEqual(['Tube TV'])

  await page.getByTestId('layer-name').dblclick()
  await page.getByTestId('layer-name-input').fill('My look')
  await page.getByTestId('layer-name-input').press('Enter')
  await expect.poll(names).toEqual(['My look'])
  await page.getByTestId('pro-effect-vhs').click()
  await expect.poll(() => kinds(page)).toEqual([['vhs']])
  await expect.poll(names).toEqual(['My look'])
})

test('on a phone the picture stays in sight while effects are chosen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openEditor(page)
  await openLibrary(page, 'pro-effects')
  await page.getByTestId('pro-effect-prism').click()
  await expect(page.getByTestId('effect-settings')).toBeInViewport({ ratio: 1 })
  const library = await page.getByTestId('library-panel').boundingBox()
  expect(library!.y).toBeGreaterThan(200)
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})

test('the privacy policy and the terms open as pages of their own', async ({ page }) => {
  await page.goto('/privacy.html')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy policy')
  await page.goto('/terms.html')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Terms of service')
})
