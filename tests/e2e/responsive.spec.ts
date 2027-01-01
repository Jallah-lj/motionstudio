import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1'

/** Controls that stick out of the screen and can't be scrolled to, and pages wider than the screen. */
const outOfReach = (page: Page) =>
  page.evaluate(() => {
    const problems: string[] = []
    if (document.documentElement.scrollWidth > innerWidth) problems.push('page is wider than the screen')
    const scope = document.querySelector('[aria-modal=true]') ?? document
    for (const element of scope.querySelectorAll<HTMLElement>('button, a, input, select, textarea')) {
      if (!element.checkVisibility({ visibilityProperty: true })) continue
      const box = element.getBoundingClientRect()
      if (box.width === 0) continue
      let scrollsX = false
      let scrollsY = false
      for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
        const style = getComputedStyle(parent)
        if (/auto|scroll/.test(style.overflowX) && parent.scrollWidth > parent.clientWidth && parent.dataset.testid === undefined && (!parent.closest('[role=dialog]') || parent.closest('[data-section]'))) scrollsX = true
        if (/auto|scroll/.test(style.overflowY) && parent.scrollHeight > parent.clientHeight) scrollsY = true
      }
      const name = element.dataset.testid ?? element.getAttribute('aria-label') ?? element.innerText
      if (!scrollsX && (box.left < -1 || box.right > innerWidth + 1)) problems.push(`${name} is cut off at the side`)
      if (!scrollsY && (box.top < -1 || box.bottom > innerHeight + 1)) problems.push(`${name} is above or below the screen`)
    }
    return problems
  })

for (const [name, width, height] of [
  ['a small phone', 320, 568],
  ['a common phone', 360, 640],
  ['a phone on its side', 740, 360],
  ['a small phone on its side', 667, 375],
  ['a tablet', 768, 1024],
] as const) {
  test.describe(`on ${name}`, () => {
    test.use({ userAgent: IPHONE, viewport: { width, height }, hasTouch: true, isMobile: true })
    test('everything can be reached', async ({ page }) => {
      const check = async (screen: string) => expect(await outOfReach(page), screen).toEqual([])
      await page.goto('/')
      await expect(page.getByTestId('welcome-dialog')).toBeVisible()
      await check('start screen')
      await page.getByTestId('template-blank-portrait').tap()
      await expect(page.getByTestId('welcome-dialog')).toHaveCount(0)
      await check('editor')
      const canvas = (await page.getByTestId('canvas-container').boundingBox())!
      expect(canvas.height).toBeGreaterThan(130)
      await page.getByTestId('tool-text').tap()
      if (width <= 700) {
        await check('text')
        await page.getByTestId('text-write').tap()
      } else await page.touchscreen.tap(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2)
      await page.getByTestId('text-sheet-done').tap()
      await expect(page.getByTestId('selection-bar')).toBeVisible()
      await check('selection')
      await page.getByTestId('selection-delete').tap()
      await page.getByTestId('canvas-undo').tap()
      await expect(page.getByTestId('canvas-redo')).toBeEnabled()
      // Phones held upright have the rare tools in a sheet.
      if (width <= 700) {
        for (const [open, done, screen] of [['tool-more', 'more-done', 'more'], ['tool-shapes', 'library-close', 'elements'], ['tool-adjust', 'adjust-done', 'adjust']]) {
          await page.getByTestId(open).tap()
          await expect(page.getByTestId(done)).toBeInViewport({ ratio: 1 })
          await page.waitForTimeout(250)
          await check(screen)
          await page.getByTestId(done).tap()
          await page.waitForTimeout(250)
        }
      }
      await page.getByTestId('project-menu').tap()
      await check('menu')
      await page.getByTestId('project-menu').tap()
      await page.getByRole('button', { name: 'Start screen' }).tap()
      await page.getByTestId('home-settings').tap()
      await check('settings')
      await page.getByTestId('settings-install').tap()
      await expect(page.getByTestId('install-dialog').locator('li svg[aria-hidden]').first()).toBeVisible()
      await check('install steps')
      await page.keyboard.press('Escape')
      await page.getByTestId('welcome-dialog').getByRole('button', { name: 'Close', exact: true }).tap()
      await page.getByTestId('export-open').tap()
      await check('export')
      await page.keyboard.press('Escape')
      await page.getByTestId('sign-in').tap()
      await expect(page.getByTestId('auth-submit')).toBeVisible()
      await check('sign in')
      await page.getByTestId('auth-submit').scrollIntoViewIfNeeded()
      await expect(page.getByTestId('auth-submit')).toBeInViewport({ ratio: 1 })
    })
  })
}
