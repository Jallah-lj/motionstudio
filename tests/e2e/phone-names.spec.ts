import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true })

const start = async (page: Page, template = 'blank-portrait') => {
  await page.goto('/')
  await page.getByTestId(`template-${template}`).tap()
  await expect(page.getByTestId('welcome-dialog')).toHaveCount(0)
}

test('the buttons of the editor have a visible name', async ({ page }) => {
  await start(page, 'shop-promo')
  const nameless = await page.evaluate(() =>
    [...document.querySelectorAll('button')]
      .filter((button) => button.checkVisibility({ visibilityProperty: true }) && !button.innerText.trim())
      .map((button) => button.getAttribute('aria-label') ?? button.title)
      // The logo, the account picture, the large play button and the marks inside the timeline.
      .filter((name) => !/^Start screen|^Sign in|^Play|^Pause|^Expand|^Dismiss|keyframe at frame/.test(name)),
  )
  expect(nameless).toEqual([])
})

test('tips lead through the first video once', async ({ page }) => {
  await start(page)
  const tips = page.getByTestId('phone-tips')
  await expect(tips).toContainText('Tap Photos')
  await page.getByTestId('tips-next').tap()
  await expect(tips).toContainText('Double-tap words')
  await page.getByTestId('tips-next').tap()
  await expect(tips).toContainText('Tap Export')
  await page.getByTestId('tips-next').tap()
  await expect(tips).toHaveCount(0)
  await page.reload()
  await expect(page.getByTestId('tool-text')).toBeVisible()
  await expect(tips).toHaveCount(0)
})

test('adds a shape, and a second tap puts the tool away', async ({ page }) => {
  await start(page)
  await page.getByTestId('tool-shapes').tap()
  await page.getByTestId('tool-circle').tap()
  await expect(page.getByTestId('tool-sheet')).toHaveCount(0)
  await expect(page.getByText('Tap the picture where you want it')).toBeInViewport({ ratio: 1 })
  const box = (await page.getByTestId('canvas-container').boundingBox())!
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
  await expect(page.getByTestId('selection-bar')).toBeVisible()
  await page.getByTestId('selection-done').tap()
  await page.getByTestId('tool-text').tap()
  await page.getByTestId('tool-text').tap()
  await expect(page.getByText('Tap the picture where you want it')).toHaveCount(0)
})

test('the More sheet does what its names say', async ({ page }) => {
  await start(page)
  const canvas = page.getByTestId('canvas-container')
  await page.getByTestId('tool-more').tap()
  await expect(page.getByTestId('more-snapping')).toContainText('On')
  await page.getByTestId('more-snapping').tap()
  await expect(page.getByTestId('more-snapping')).toContainText('Off')
  const before = Number(await canvas.getAttribute('data-scale'))
  await page.getByTestId('more-zoom-in').tap()
  await expect.poll(async () => Number(await canvas.getAttribute('data-scale'))).toBeGreaterThan(before)
  await page.getByTestId('more-marker').tap()
  await expect(page.getByTestId('more-marker')).toContainText('Remove marker')
  const ruler = page.getByTestId('timeline-ruler')
  const width = async () => (await ruler.boundingBox())!.width
  const narrow = await width()
  await page.getByTestId('more-timeline-in').tap()
  await expect.poll(width).toBeGreaterThan(narrow)
  await page.getByTestId('more-preview').tap()
  await expect(page.getByTestId('tool-sheet')).toHaveCount(0)
  await expect(page.getByTestId('preview-toggle')).toHaveText('Stop')
  await page.getByTestId('preview-toggle').tap()
  await expect(page.getByTestId('preview-toggle')).toBeHidden()
  await page.getByRole('button', { name: 'Fit to screen' }).tap()
  await expect.poll(async () => Number(await canvas.getAttribute('data-scale'))).toBeCloseTo(before, 3)
})

test('Photos fills the frames of a template before adding anything else', async ({ page }) => {
  await start(page, 'shop-promo')
  const layers = async () => Number(await page.getByTestId('layer-count').textContent())
  const picture = async (name: string, color: string) => ({
    name,
    mimeType: 'image/png',
    buffer: Buffer.from(
      await page.evaluate((fill) => {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 200
        const context = canvas.getContext('2d')!
        context.fillStyle = fill
        context.fillRect(0, 0, 200, 200)
        return canvas.toDataURL('image/png').split(',')[1]
      }, color),
      'base64',
    ),
  })
  const before = await layers()
  await page.getByTestId('image-input').setInputFiles([await picture('bag.png', '#a02020'), await picture('shoe.png', '#2020a0')])
  await expect(page.getByTestId('fill-photos')).toHaveCount(0)
  expect(await layers()).toBe(before)
  await page.getByTestId('image-input').setInputFiles([await picture('hat.png', '#20a020')])
  await expect.poll(layers).toBe(before + 1)
})
