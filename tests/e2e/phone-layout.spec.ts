import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true })

const start = async (page: Page, template = 'shop-promo') => {
  await page.goto('/')
  await page.getByTestId(`template-${template}`).tap()
  await expect(page.getByTestId('welcome-dialog')).toHaveCount(0)
  while (await page.getByTestId('tips-next').count()) await page.getByTestId('tips-next').tap()
  // The notice about example photos lies over the top bar.
  while (await page.getByRole('button', { name: 'Dismiss' }).count()) await page.getByRole('button', { name: 'Dismiss' }).first().tap()
}
const focused = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.getAttribute('aria-label'))

test('says so when a project cannot be saved, until it is', async ({ page }) => {
  await start(page)
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    Object.assign(window, { repair: () => (IDBObjectStore.prototype.put = put) })
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('Full', 'QuotaExceededError')
    }
  })
  await page.getByTestId('layer-bar').first().tap()
  await page.getByTestId('selection-duplicate').tap()
  const warning = page.getByTestId('save-warning')
  await expect(warning).toContainText('Your changes aren’t saved.')
  await expect(warning).toBeInViewport({ ratio: 1 })
  await page.getByTestId('save-retry').tap()
  await expect(page.getByTestId('save-retry')).toBeEnabled()
  // That try fails too.
  await expect(page.getByTestId('save-retry')).toHaveText('Try again')
  // Projects, where people can delete some to make room, isn't covered.
  await page.getByTestId('project-menu').tap()
  await page.getByTestId('project-menu').tap()
  await page.evaluate(() => (window as unknown as { repair: () => void }).repair())
  await page.getByTestId('save-retry').tap()
  await expect(warning).toHaveCount(0)
})

test('the picture stays in view above the Adjust sheet', async ({ page }) => {
  await start(page)
  await page.getByTestId('layer-bar').first().tap()
  await page.getByTestId('selection-adjust').tap()
  const bottomOfPicture = () =>
    page.getByTestId('canvas-container').evaluate((element) => element.getBoundingClientRect().top + Number(element.dataset.originY) + 1920 * Number(element.dataset.scale))
  await page.waitForTimeout(300)
  const sheet = (await page.getByTestId('adjust-done').boundingBox())!
  await expect.poll(bottomOfPicture).toBeLessThanOrEqual(sheet.y)
  // The floating buttons stand beside it.
  const covering = await page.getByTestId('canvas-container').evaluate((element) => {
    const left = element.getBoundingClientRect().left + Number(element.dataset.originX)
    const right = left + 1080 * Number(element.dataset.scale)
    return [...document.querySelectorAll('[aria-label=View], [aria-label=History]')].filter((bar) => bar.getBoundingClientRect().right > left && bar.getBoundingClientRect().left < right).length
  })
  expect(covering).toBe(0)
  await page.getByTestId('adjust-done').tap()
  await expect(page.getByTestId('selection-bar')).toBeVisible()
  await expect(page.getByTestId('timeline-ruler')).toBeVisible()
})

test('sheets take the focus and give it back, and Escape closes them', async ({ page }) => {
  await start(page)
  for (const [opener, sheet] of [
    ['tool-more', 'More'],
    ['tool-library', 'library-panel'],
    ['tool-adjust', 'Inspector'],
  ]) {
    await page.getByTestId(opener).focus()
    await page.keyboard.press('Enter')
    await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[role=dialog], aside') !== null)).toBe(true)
    // However often Tab is pressed, nothing behind a sheet gets the focus. The More tools cover nothing.
    for (let press = 0; press < (opener === 'tool-more' ? 0 : 40); press++) {
      await page.keyboard.press('Tab')
      const covered = await page.evaluate(() => {
        const element = document.activeElement as HTMLElement
        const { x, y, width, height } = element.getBoundingClientRect()
        const top = document.elementFromPoint(x + width / 2, y + height / 2)
        return element !== document.body && y >= 0 && y + height <= innerHeight && !!top && !element.contains(top) && !top.contains(element)
      })
      expect(covered, `${sheet}: ${await focused(page)}`).toBe(false)
    }
    await page.getByTestId(opener === 'tool-more' ? 'more-done' : opener === 'tool-library' ? 'library-close' : 'adjust-done').focus()
    await page.keyboard.press('Escape')
    await expect.poll(() => focused(page)).toBe(opener)
  }
})

test('the export button is in reach at once, and its progress comes into view', async ({ page }) => {
  await start(page)
  await page.getByTestId('export-open').tap()
  await expect(page.getByTestId('export-start')).toBeInViewport({ ratio: 1 })
  await page.getByTestId('export-start').tap()
  await expect(page.getByTestId('export-progress')).toBeInViewport()
  await page.getByTestId('export-cancel').tap()
})

test('keyframes under one fingertip are offered by their time', async ({ page }) => {
  await start(page)
  const keys = page.getByTestId('keyframe')
  const boxes = await keys.evaluateAll((elements) => elements.slice(0, 3).map((element) => element.getBoundingClientRect().x))
  expect(boxes.some((x, index) => boxes.some((other, at) => at !== index && Math.abs(other - x) < 24))).toBe(true)
  // By position, because the keyframes lie partly over each other.
  const box = (await keys.nth(1).boundingBox())!
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
  const choices = page.getByTestId('crowded-keyframe')
  await expect(choices.first()).toBeVisible()
  expect(await choices.count(), 'keyframes to choose from').toBeGreaterThan(1)
  await page.waitForTimeout(300)
  await choices.last().tap()
  await expect(choices).toHaveCount(0)
  await expect(page.locator('[data-testid=keyframe][data-selected]')).toHaveCount(1)
})

test('the account has a dedicated control and the project name remains readable', async ({ page }) => {
  await start(page)
  const name = page.getByTestId('project-name')
  expect(await name.evaluate((field: HTMLInputElement) => field.scrollWidth - field.clientWidth)).toBeLessThanOrEqual(0)
  await page.getByTestId('project-menu').tap()
  // Only there, not in the menu as well.
  await expect(page.getByRole('menu', { name: 'Projects' }).getByRole('group').last()).toHaveAccessibleName('Help and settings')
  await expect(page.getByRole('menu', { name: 'Projects' }).getByRole('group', { name: 'Recent projects' })).not.toContainText(/Sign in|Delete account|Report a problem/)
  await page.getByTestId('project-menu').tap()
  await page.getByTestId('sign-in').tap()
  await expect(page.getByTestId('auth-submit')).toBeVisible()
})

test.describe('a small phone', () => {
  test.use({ viewport: { width: 320, height: 568 } })
  test('nothing overlaps in the playback row or the selection bar', async ({ page }) => {
    await start(page)
    await expect(page.getByText('0:06.0')).toBeHidden()
    await page.getByTestId('layer-bar').first().tap()
    const ends = await page.getByTestId('selection-bar').locator('button').evaluateAll((buttons) => {
      const range = document.createRange()
      return buttons.map((button) => {
        range.selectNodeContents(button)
        const { left, right } = range.getBoundingClientRect()
        return [left, right]
      })
    })
    ends.forEach(([left, right], index) => {
      expect(left).toBeGreaterThanOrEqual(index ? ends[index - 1][1] + 3 : 0)
      expect(right).toBeLessThanOrEqual(320)
    })
  })
})

test.describe('a phone on its side', () => {
  test.use({ viewport: { width: 844, height: 390 } })
  test('shows a whole track in the timeline', async ({ page }) => {
    await start(page)
    await expect(page.getByTestId('layer-bar').first()).toBeInViewport({ ratio: 1 })
    await page.getByTestId('layer-bar').first().tap()
    // Undo stays clear of the selection's buttons.
    await page.getByTestId('selection-duplicate').tap()
    await page.getByTestId('canvas-undo').tap({ timeout: 3000 })
  })
})
