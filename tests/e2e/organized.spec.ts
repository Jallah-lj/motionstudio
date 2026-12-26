import { expect, test } from '@playwright/test'
import { createObject, goToFrame, openEditor, readStored, recordClip } from './helpers'

const ends = async (page: Parameters<typeof readStored>[0]) =>
  (JSON.parse((await readStored(page, 'projects')) ?? '{"scenes":[{"layers":[]}]}') as { scenes: { layers: { inFrame: number; outFrame: number | null }[] }[] }).scenes[0].layers.map(({ inFrame, outFrame }) => [inFrame, outFrame])

test('transitions are one click away, and the tabs show where you are', async ({ page }) => {
  await openEditor(page)
  await expect(page.getByTestId('timeline-transitions')).toHaveCount(0)
  await createObject(page, 'text', 640, 360)
  await page.getByTestId('timeline-transitions').click()
  await expect(page.getByTestId('layer-transition-slideUp')).toBeInViewport({ ratio: 1 })
  const tab = (name: string) => page.getByRole('navigation', { name: 'Parts of the properties' }).getByRole('button', { name, exact: true })
  await expect(tab('Motion')).toHaveAttribute('aria-current', 'true')
  await tab('Text').click()
  await expect(page.getByTestId('prop-text')).toBeInViewport({ ratio: 1 })
  await expect(tab('Text')).toHaveAttribute('aria-current', 'true')

  // From the library as well, also when the section was folded away.
  await page.getByTestId('section-transitions').click()
  await expect(page.getByTestId('layer-transition-slideUp')).toHaveCount(0)
  await page.getByTestId('tool-library').click()
  await page.getByTestId('library-tab-transitions').click()
  await page.getByTestId('library-layer-transitions').click()
  await expect(page.getByTestId('layer-transition-slideUp')).toBeInViewport({ ratio: 1 })
})

test('Escape leaves the text box, so that shortcuts work again', async ({ page }) => {
  await openEditor(page)
  await createObject(page, 'rectangle', 300, 300)
  await createObject(page, 'text', 640, 500)
  await page.getByTestId('prop-text').click()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+a')
  await expect(page.getByText('2 layers selected')).toBeVisible()
})

test('deleting a blended clip does not bring back what was cut from the one before', async ({ page }) => {
  await openEditor(page)
  await page.getByTestId('image-input').setInputFiles({ name: 'clip.mp4', mimeType: 'video/mp4', buffer: await recordClip(page) })
  await expect(page.getByTestId('prop-video-info')).toContainText('320 × 180')
  await goToFrame(page, 18)
  await page.keyboard.press('s')
  await page.locator('[data-testid=layer-bar][data-in="18"]').click()
  await page.getByTestId('timeline-transitions').click()
  await page.getByTestId('layer-transition-crossfade').click()
  await expect.poll(async () => (await ends(page))[0]?.[1]).toBeGreaterThan(18)
  await page.keyboard.press('Delete')
  await expect.poll(() => ends(page)).toEqual([[0, 18]])
  await page.keyboard.press('Control+z')
  await expect.poll(async () => (await ends(page)).length).toBe(2)
})

test('phone: tips move on by themselves, and Transitions opens the right place', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const page = await context.newPage()
  await page.goto('/')
  await page.getByTestId('template-blank').tap()
  await expect(page.getByTestId('phone-tips')).toContainText('Tip 1 of 3')
  await page.getByTestId('image-input').setInputFiles('public/icons/icon-512.png')
  await expect(page.getByTestId('phone-tips')).toContainText('Tip 2 of 3')
  await page.getByTestId('selection-transitions').tap()
  await expect(page.getByTestId('layer-transition-slideUp')).toBeInViewport({ ratio: 1 })
  await page.getByTestId('adjust-done').tap()
  await page.getByTestId('selection-done').tap()
  await page.getByTestId('tool-more').tap()
  await page.getByTestId('more-auto-edit').tap()
  await expect(page.getByTestId('auto-edit-dialog')).toBeVisible()
  await context.close()
})
