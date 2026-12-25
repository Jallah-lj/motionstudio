import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1'
test.use({ userAgent: IPHONE, viewport: { width: 390, height: 720 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' })

/** Stands in for the phone's save screen and remembers what was handed to it. */
const fakeShareSheet = (page: Page) =>
  page.addInitScript(() => {
    const shared: { name: string; size: number }[] = []
    Object.assign(window, { shared })
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true })
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async ({ files }: { files: File[] }) => {
        if (!navigator.userActivation.isActive) throw new DOMException('Needs a tap', 'NotAllowedError')
        shared.push(...files.map(({ name, size }) => ({ name, size })))
      },
    })
  })
const sharedFiles = (page: Page) => page.evaluate(() => (window as unknown as { shared: { name: string; size: number }[] }).shared)

/** Runs `code` in the encoder worker before the app's own. */
async function breakEncoder(page: Page, code: string): Promise<void> {
  await page.route('**/encoder.worker*.js', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, body: `${code}\n${await response.text()}` })
  })
}
const failAbove = (pixels: number) => `
const encode = VideoEncoder.prototype.encode
VideoEncoder.prototype.encode = function (frame, options) {
  if (Math.max(frame.codedWidth, frame.codedHeight) > ${pixels}) throw new Error('Pretend phone encoder failure')
  return encode.call(this, frame, options)
}`

async function openTemplate(page: Page): Promise<void> {
  await page.goto('/')
  await page.getByTestId('template-shop-promo').tap()
  await expect(page.getByTestId('welcome-dialog')).toHaveCount(0)
}

test('a finished video goes to the save screen of the phone', async ({ page }) => {
  await fakeShareSheet(page)
  await openTemplate(page)
  await page.getByTestId('export-open').tap()
  await page.getByTestId('export-scale').selectOption('0.25')
  await page.getByTestId('export-start').tap()
  await expect(page.getByTestId('export-ready')).toBeVisible({ timeout: 45_000 })
  await page.getByTestId('export-save').tap()
  await expect(page.getByTestId('export-dialog')).toHaveCount(0)
  const files = await sharedFiles(page)
  expect(files.map(({ name }) => name)).toEqual(['shop-promo.mp4'])
  expect(files[0].size).toBeGreaterThan(5000)
})

test('makes a smaller video when the encoder cannot manage the full size', async ({ page }) => {
  await breakEncoder(page, failAbove(1300))
  await openTemplate(page)
  await page.getByTestId('export-open').tap()
  const download = page.waitForEvent('download', { timeout: 50_000 })
  await page.getByTestId('export-start').tap()
  const bytes = await readFile((await (await download).path())!)
  expect(bytes.subarray(4, 8).toString('ascii')).toBe('ftyp')
  await expect(page.getByTestId('export-warnings')).toContainText('so the video is 720 × 1280')
})

test('says why when no size works, and keeps the project', async ({ page }) => {
  await breakEncoder(page, failAbove(1))
  await openTemplate(page)
  await page.getByTestId('export-open').tap()
  await page.getByTestId('export-start').tap()
  await expect(page.getByTestId('export-error')).toContainText('Pretend phone encoder failure', { timeout: 45_000 })
  await expect(page.getByTestId('export-error')).toContainText('Your project is safe')
  await expect(page.getByTestId('export-start')).toBeEnabled()
})

test('unfinished projects are listed first and open again', async ({ page }) => {
  await openTemplate(page)
  await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'saved')
  const start = page.getByRole('button', { name: 'Start screen' })
  await start.tap()
  const projects = page.getByTestId('recent-project')
  await expect(projects.filter({ hasText: 'Shop promo' })).toContainText('Open now')
  await expect(page.getByTestId('welcome-dialog')).toContainText('Saved on this phone')
  await page.getByTestId('template-birthday').tap()
  await expect(page.getByTestId('project-name')).toHaveValue('Birthday')
  await start.tap()
  await projects.filter({ hasText: 'Shop promo' }).tap()
  await expect(page.getByTestId('project-name')).toHaveValue('Shop promo')
})

test('a project can be saved to the phone as a file and opened again', async ({ page }) => {
  await fakeShareSheet(page)
  await openTemplate(page)
  await page.getByTestId('project-menu').tap()
  await page.getByTestId('export-project').tap()
  await expect.poll(() => sharedFiles(page)).toHaveLength(1)
  expect((await sharedFiles(page))[0].name).toMatch(/^shop-promo\.motionstudio/)
  // iPhones can't pick files with an unknown ending when a list of endings is given.
  await expect(page.getByTestId('import-input')).not.toHaveAttribute('accept')
})

test('exports even when the browser loads the encoder a second time', async ({ page }) => {
  // Safari can run a worker's file again when something it loads refers back to it.
  await page.route('**/encoder.worker*.js*', async (route) => {
    if (route.request().url().endsWith('?again')) return route.continue()
    const response = await route.fetch()
    const again = `\nself.addEventListener('message', () => import(${JSON.stringify(route.request().url() + '?again')}), { once: true })`
    await route.fulfill({ response, body: (await response.text()) + again })
  })
  await openTemplate(page)
  await page.getByTestId('export-open').tap()
  await page.getByTestId('export-scale').selectOption('0.25')
  const download = page.waitForEvent('download')
  await page.getByTestId('export-start').tap()
  const outcome = await Promise.race([download.then(() => 'saved'), page.getByTestId('export-error').innerText({ timeout: 30_000 })])
  expect(outcome).toBe('saved')
})

test('the encoder is a single file, so nothing it loads can refer back to it', async ({ page }) => {
  const scripts: string[] = []
  await openTemplate(page)
  page.on('request', (request) => {
    if (request.url().endsWith('.js')) scripts.push(new URL(request.url()).pathname)
  })
  await page.context().route('**/*.js', (route) => {
    scripts.push(new URL(route.request().url()).pathname)
    return route.continue()
  })
  await page.getByTestId('export-open').tap()
  await page.getByTestId('export-format-gif').tap()
  await page.getByTestId('export-scale').selectOption('0.25')
  const download = page.waitForEvent('download')
  await page.getByTestId('export-start').tap()
  await download
  expect([...new Set(scripts)].filter((path) => !path.includes('encoder.worker'))).toEqual([])
})
