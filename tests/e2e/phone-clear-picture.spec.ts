import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: 'dark' })

/** The darkest of some points down the middle of the white picture, as people see it. 255 is white. */
async function darkest(page: Page, top: number, bottom: number): Promise<number> {
  const shot = (await page.screenshot({ scale: 'css' })).toString('base64')
  return page.evaluate(
    async ({ shot, top, bottom }) => {
      const picture = await createImageBitmap(new Blob([Uint8Array.from(atob(shot), (letter) => letter.charCodeAt(0))]))
      const context = new OffscreenCanvas(picture.width, picture.height).getContext('2d')!
      context.drawImage(picture, 0, 0)
      const { data } = context.getImageData(195, top, 1, bottom - top)
      return Math.min(...data.filter((_, index) => index % 4 === 0))
    },
    { shot, top, bottom },
  )
}

test('no panel and no guide darkens the picture on a phone', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('template-blank-portrait').tap()
  await page.getByTestId('tips-skip').tap()
  await page.getByTestId('tool-shapes').tap()
  await page.waitForTimeout(600)
  const sheet = (await page.getByTestId('library-panel').boundingBox())!
  const end = await page.getByTestId('canvas-container').evaluate((element) => element.getBoundingClientRect().top + Number(element.dataset.originY) + 1920 * Number(element.dataset.scale))
  // All of the picture is above the sheet, and its lower end is as bright as the rest.
  expect(end).toBeLessThanOrEqual(sheet.y)
  expect(await darkest(page, Math.round(end) - 50, Math.round(end) - 4)).toBeGreaterThan(250)
  await page.getByTestId('library-close').tap()
  await page.getByTestId('tool-more').tap()
  await page.getByTestId('more-tab-safe').tap()
  await page.getByTestId('more-safe-tiktok').tap()
  await page.getByTestId('more-done').tap()
  await expect(page.getByTestId('safe-zone')).toBeVisible()
  const picture = (await page.getByTestId('safe-zone').boundingBox())!
  const bottom = picture.y + picture.height
  expect(await darkest(page, Math.round(bottom) - 12, Math.round(bottom) - 5)).toBeGreaterThan(225)
})

test('the picture is not covered where browsers turn backwards rectangles round, as on iPhones', async ({ page }) => {
  await page.addInitScript(() => {
    for (const kind of [CanvasRenderingContext2D, Path2D]) {
      const rect = kind.prototype.rect
      kind.prototype.rect = function (x, y, width, height) {
        rect.call(this, Math.min(x, x + width), Math.min(y, y + height), Math.abs(width), Math.abs(height))
      }
    }
  })
  await page.goto('/')
  await page.getByTestId('template-blank-portrait').tap()
  await page.getByTestId('tips-skip').tap()
  await page.waitForTimeout(600)
  const canvas = (await page.getByTestId('canvas-container').boundingBox())!
  const middle = Math.round(canvas.y + canvas.height / 2)
  expect(await darkest(page, middle - 60, middle + 60)).toBe(255)
})
