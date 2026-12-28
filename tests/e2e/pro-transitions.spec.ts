import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { exportedColours, goToFrame, openEditor, openLibrary, readStored, recordClip, setField } from './helpers'

type Saved = { inFrame: number; outFrame: number | null; enter: { kind: string; under?: boolean; direction?: string } | null; exit: { kind: string; under?: boolean } | null }
const layers = async (page: Page) => (JSON.parse((await readStored(page, 'projects')) ?? '{"scenes":[{"layers":[]}]}') as { scenes: { layers: Saved[] }[] }).scenes[0].layers

/** One video, red and then blue, cut in two where the colour changes, with nothing selected. */
async function twoClips(page: Page): Promise<void> {
  await openEditor(page)
  await page.getByTestId('image-input').setInputFiles({ name: 'clip.mp4', mimeType: 'video/mp4', buffer: await recordClip(page) })
  await expect(page.getByTestId('prop-video-info')).toContainText('320 × 180')
  await page.getByTestId('open-crop').click()
  await page.getByTestId('canvas-fill').click()
  await goToFrame(page, 18)
  await page.keyboard.press('s')
  await expect(page.getByTestId('layer-bar')).toHaveCount(2)
  await page.keyboard.press('Escape')
}

test('a pro transition goes on the cut closest to the playhead, and is in the exported video', async ({ page }) => {
  test.setTimeout(90_000)
  await twoClips(page)
  await openLibrary(page, 'transitions')
  await expect(page.getByTestId('transition-target')).toContainText('Cut at')
  await page.getByTestId('transition-search').fill('wipe')
  await expect(page.getByTestId('transition-gallery').locator('[data-testid^=layer-transition-]').first()).toBeVisible()
  await page.getByTestId('transition-search').fill('dip to white')
  await expect(page.getByTestId('layer-transition-dipWhite')).toBeVisible()
  await page.getByTestId('layer-transition-dipWhite').click()
  await setField(page, 'transition-seconds', '0.4')
  await expect(page.getByTestId('transition-joined')).toHaveCount(1)
  await expect.poll(async () => (await layers(page)).map(({ enter, exit }) => [enter?.kind, exit?.kind, exit?.under])).toEqual([[undefined, 'dipWhite', true], ['dipWhite', undefined, undefined]])
  // White halfway, though both clips are pure colours.
  const [middle] = await exportedColours(page, 0.8, [[0.5, 0.5]])
  expect(Math.min(...middle)).toBeGreaterThan(200)
})

test('direction, one transition on every cut, and taking it away', async ({ page }) => {
  await twoClips(page)
  await goToFrame(page, 28)
  await page.locator('[data-testid=layer-bar][data-in="18"]').click()
  await page.keyboard.press('s')
  await expect(page.getByTestId('layer-bar')).toHaveCount(3)
  await page.keyboard.press('Escape')
  await openLibrary(page, 'transitions')
  await page.getByTestId('layer-transition-cube').click()
  await page.getByTestId('transition-direction-up').click()
  await setField(page, 'transition-seconds', '0.2')
  await page.getByTestId('transition-everywhere').click()
  await expect(page.getByText('On all 2 cuts now.')).toBeVisible()
  await expect.poll(async () => (await layers(page)).filter(({ enter }) => enter?.kind === 'cube' && enter.direction === 'up').length).toBe(2)
  await page.getByTestId('layer-transition-none').click()
  await expect.poll(async () => (await layers(page)).filter(({ enter }) => enter).length).toBe(1)
})
