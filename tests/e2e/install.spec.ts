import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { createObject, openEditor } from './helpers'

test.describe('offline', () => {
  test.use({ serviceWorkers: 'allow' })

  const ready = (page: Page) => page.evaluate(async () => void (await navigator.serviceWorker.ready))

  test('opens, edits and keeps projects without internet', async ({ page, context }) => {
    await openEditor(page)
    await ready(page)
    await context.setOffline(true)
    await page.reload()
    await createObject(page, 'rectangle', 640, 360)
    await expect(page.getByTestId('save-status')).toHaveText('Saved')
    // Also parts that were never opened before.
    await page.getByTestId('export-open').click()
    await expect(page.getByTestId('export-start')).toBeVisible()
    await page.reload()
    await expect(page.getByTestId('layer-count')).toHaveText('1')
  })

  test('never keeps the page in place of a missing file', async ({ page }) => {
    await openEditor(page)
    await ready(page)
    await page.reload()
    await expect(page.getByTestId('editor')).toBeVisible()
    const kept = await page.evaluate(async () => {
      await fetch('/assets/gone-12345678.js')
      await new Promise((resolve) => setTimeout(resolve, 300))
      return (await caches.match('/assets/gone-12345678.js')) !== undefined
    })
    expect(kept).toBe(false)
  })
})

test('describes itself so that phones can install it', async ({ page, request }) => {
  await page.goto('/')
  const manifest = await (await request.get((await page.locator('link[rel=manifest]').getAttribute('href'))!)).json()
  expect(manifest).toMatchObject({ name: 'MotionStudio', display: 'standalone', start_url: '/' })
  for (const { src, sizes } of manifest.icons as { src: string; sizes: string }[]) {
    const size = await page.evaluate(async (src) => {
      const image = new Image()
      image.src = src
      await image.decode()
      return `${image.naturalWidth}x${image.naturalHeight}`
    }, src)
    expect(size).toBe(sizes)
  }
})

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1'

test.describe('on an iPhone', () => {
  test.use({ userAgent: IPHONE, viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true })
  test('explains how to add it to the home screen', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByTestId('install-offer')).toBeInViewport({ ratio: 1 })
    await page.getByTestId('install-offer').tap()
    await expect(page.getByTestId('install-dialog')).toContainText('Add to Home Screen')
    // Every step has its picture.
    await expect(page.getByTestId('install-dialog').locator('li > svg')).toHaveCount(3)
    // Closing them leads back to where they were opened.
    await page.getByTestId('install-dialog').getByRole('button', { name: 'Close' }).tap()
    await expect(page.getByTestId('welcome-dialog')).toBeVisible()
  })

  test('offers it in the editor until it is closed', async ({ page }) => {
    await page.goto('/')
    await page.getByTestId('template-blank').tap()
    // The first-time tips come first.
    await page.getByTestId('tips-skip').tap()
    await page.getByTestId('install-banner-button').tap()
    await expect(page.getByTestId('install-dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await page.getByTestId('install-banner-close').tap()
    await expect(page.getByTestId('install-banner')).toHaveCount(0)
    await page.reload()
    await expect(page.getByTestId('editor')).toBeVisible()
    await expect(page.getByTestId('install-banner')).toHaveCount(0)
  })
})

test.describe('inside the Facebook app', () => {
  test.use({ userAgent: `${IPHONE} [FBAN/FBIOS;FBAV/500.0]`, viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true })
  test('sends people to their own browser first', async ({ page }) => {
    await page.goto('/')
    await page.getByTestId('install-offer').tap()
    await expect(page.getByTestId('install-dialog')).toContainText('Open in Safari')
    await expect(page.getByTestId('install-copy')).toBeVisible()
  })
})

test.describe('on Android', () => {
  test.use({ userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0 Mobile Safari/537.36' })
  test('shows the browser’s own question', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByTestId('install-offer')).toBeVisible()
    await page.evaluate(() => {
      const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: async () => void (document.title = 'asked') })
      window.dispatchEvent(event)
    })
    await page.getByTestId('install-offer').click()
    await expect(page).toHaveTitle('asked')
    await expect(page.getByTestId('install-dialog')).toHaveCount(0)
  })

  test('turns the steps into a button once the browser can ask', async ({ page }) => {
    await page.goto('/')
    await page.getByTestId('install-offer').click()
    await expect(page.getByTestId('install-dialog')).toContainText('Install app')
    await page.evaluate(() => window.dispatchEvent(Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: async () => void (document.title = 'asked') })))
    await page.getByTestId('install-now').click()
    await expect(page).toHaveTitle('asked')
  })
})
