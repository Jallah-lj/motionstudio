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
      // The logo, the curve of Motion AI, the account, the large play button and the marks inside the timeline.
      .filter((name) => !/^Start screen|^Motion AI|^Sign in|^Play|^Pause|^Expand|^Dismiss|keyframe at frame/.test(name)),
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

test('the name of the project opens everything about projects, and is changed there', async ({ page }) => {
  await start(page)
  const title = page.getByTestId('project-menu')
  await expect(title).toHaveText('Untitled Project')
  await title.tap()
  await expect(page.getByRole('menu', { name: 'Projects' })).toBeVisible()
  await page.getByTestId('project-name').fill('A day in Musanze')
  await page.getByTestId('project-name').press('Enter')
  await expect(title).toHaveText('A day in Musanze')
  // Closing the menu right after typing keeps what was typed.
  await page.getByTestId('project-name').fill('A very long name for a film about one day in the hills of Musanze')
  await page.mouse.click(3, 400)
  await expect(page.getByRole('menu', { name: 'Projects' })).toHaveCount(0)
  await expect(title).toContainText('A very long name')
  // A long name makes room for the buttons, not the other way round.
  for (const id of ['motion-toggle', 'export-open']) await expect(page.getByTestId(id)).toBeInViewport({ ratio: 1 })
  for (const id of ['project-menu', 'motion-toggle', 'export-open']) expect((await page.getByTestId(id).boundingBox())!.height, id).toBeGreaterThanOrEqual(40)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
})

/** Where the picture ends on the screen. */
const bottomOfPicture = (page: Page) =>
  page.getByTestId('canvas-container').evaluate((element) => element.getBoundingClientRect().top + Number(element.dataset.originY) + 1920 * Number(element.dataset.scale))

test('the bar has no Help and no theme button; Projects and Settings have them', async ({ page }) => {
  await start(page)
  await expect(page.getByRole('navigation', { name: 'Tools' }).getByRole('button')).toHaveText(['Photos', 'Text', 'Library', 'Elements', 'Adjust', 'More'])
  await expect(page.getByTestId('theme-toggle')).toHaveCount(0)
  await page.getByTestId('project-menu').tap()
  await expect(page.getByTestId('projects-help')).toHaveCount(1)
  await page.getByTestId('projects-settings').tap()
  await page.getByTestId('theme-dark').tap()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('Text leads to everything about words, with the picture in view', async ({ page }) => {
  await start(page)
  await page.getByTestId('tool-text').tap()
  const panel = page.getByTestId('library-panel')
  await expect(panel.getByRole('heading', { name: 'Text', exact: true })).toBeVisible()
  await expect(panel.getByRole('tab')).toHaveText(['Styles', 'Titles', 'Captions'])
  await expect(page.getByTestId('library-group-audio')).toHaveCount(0)
  await expect.poll(async () => bottomOfPicture(page)).toBeLessThanOrEqual((await panel.boundingBox())!.y)
  await page.getByTestId('text-speech').tap()
  await expect(page.getByTestId('voice-text')).toBeVisible()
  await page.getByTestId('library-close').tap()
  await page.getByTestId('tool-text').tap()
  await page.getByTestId('text-script').tap()
  await expect(panel).toHaveCount(0)
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByTestId('tool-text').tap()
  await page.locator('[data-testid^=text-style-]').first().tap()
  await expect(panel).toHaveCount(0)
  await expect(page.getByTestId('selection-edit-text')).toBeVisible()
})

test('every part of the library is in one place only', async ({ page }) => {
  await start(page)
  await page.getByTestId('tool-library').tap()
  await expect(page.getByRole('navigation', { name: 'Library categories' }).getByRole('button')).toHaveText(['Media', 'Audio', 'Effects', 'Transitions', 'Production', 'Brand'])
  await page.getByTestId('library-close').tap()
  await page.getByTestId('tool-shapes').tap()
  await expect(page.getByTestId('library-panel').getByRole('tab')).toHaveText(['Shapes', 'Motion', 'Emoji'])
  await page.getByTestId('library-close').tap()
  // Not where it was left: that part has a button of its own.
  await page.getByTestId('tool-library').tap()
  await expect(page.getByTestId('library-group-media')).toHaveAttribute('aria-current', 'true')
})

test('the More tools do what their names say, with the picture and the timeline in view', async ({ page }) => {
  await start(page)
  const canvas = page.getByTestId('canvas-container')
  const fitted = Number(await canvas.getAttribute('data-scale'))
  await page.getByTestId('tool-more').tap()
  const tray = page.getByTestId('more-tray')
  await page.waitForTimeout(300)
  const top = (await tray.boundingBox())!.y
  for (const id of ['canvas-container', 'timeline-ruler']) {
    const box = (await page.getByTestId(id).boundingBox())!
    expect(box.y + box.height, id).toBeLessThanOrEqual(top + 1)
  }
  await expect.poll(() => bottomOfPicture(page)).toBeLessThan(top)
  await page.getByTestId('more-tab-view').tap()
  await expect(page.getByTestId('more-snapping')).toContainText('On')
  await page.getByTestId('more-snapping').tap()
  await expect(page.getByTestId('more-snapping')).toContainText('Off')
  const before = Number(await canvas.getAttribute('data-scale'))
  await page.getByTestId('more-zoom-in').tap()
  await expect.poll(async () => Number(await canvas.getAttribute('data-scale'))).toBeGreaterThan(before)
  await page.getByTestId('more-tab-timeline').tap()
  await page.getByTestId('more-marker').tap()
  await expect(page.getByTestId('more-marker')).toContainText('Remove marker')
  const ruler = page.getByTestId('timeline-ruler')
  const width = async () => (await ruler.boundingBox())!.width
  const narrow = await width()
  await page.getByTestId('more-timeline-in').tap()
  await expect.poll(width).toBeGreaterThan(narrow)
  await page.getByTestId('more-tab-create').tap()
  await page.getByTestId('more-preview').tap()
  await expect(tray).toHaveCount(0)
  await expect(page.getByTestId('preview-toggle')).toHaveText('Stop')
  await page.getByTestId('preview-toggle').tap()
  await expect(page.getByTestId('preview-toggle')).toBeHidden()
  await page.getByRole('button', { name: 'Fit to screen' }).tap()
  await expect.poll(async () => Number(await canvas.getAttribute('data-scale'))).toBeCloseTo(fitted, 3)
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
