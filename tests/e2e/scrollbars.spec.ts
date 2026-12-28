import { expect, test } from '@playwright/test'
import { createObject, openEditor, openLibrary } from './helpers'

// Test browsers hide scrollbars. On Windows they are there and take room.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] }, viewport: { width: 1280, height: 624 } })

test('on a low laptop screen the settings of a transition stay in sight, and nothing scrolls sideways', async ({ page }) => {
  await openEditor(page)
  await createObject(page, 'rectangle', 640, 360)
  await openLibrary(page, 'transitions')
  await page.getByTestId('transition-group-depth').click()
  await page.getByTestId('layer-transition-cube').click()
  for (const id of ['transition-seconds', 'transition-direction-up', 'play-transition']) await expect(page.getByTestId(id)).toBeInViewport({ ratio: 1 })
  const sideways = await page.getByTestId('transition-gallery').evaluate((gallery) => {
    let box: HTMLElement | null = gallery as HTMLElement
    while (box && getComputedStyle(box).overflowY !== 'auto') box = box.parentElement
    return box && box.scrollWidth - box.clientWidth
  })
  expect(sideways).toBe(0)
})
