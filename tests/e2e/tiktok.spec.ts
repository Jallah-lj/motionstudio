import { expect, test } from '@playwright/test'
import type { BrowserContext, Page } from '@playwright/test'

test.use({ serviceWorkers: 'block' })

/** Stands in for the website's server and TikTok. */
async function fakeServer(context: BrowserContext, { testing = true, refusal = '', signIn = '', upload = '' } = {}) {
  const seen = { name: null as string | null, bytes: 0, size: 0, checks: 0 }
  await context.route('**/api/tiktok/*', async (route) => {
    const request = route.request()
    const action = new URL(request.url()).pathname.split('/').pop()
    if (action === 'status') return route.fulfill({ json: { available: true, testing, name: seen.name } })
    if (action === 'login') {
      if (!signIn) seen.name = 'Ama Studio'
      return route.fulfill({ contentType: 'text/html', body: `<script>new BroadcastChannel('motionstudio-tiktok').postMessage(${signIn ? JSON.stringify(signIn) : 'true'});close()</script>` })
    }
    if (action === 'start') {
      seen.size = (request.postDataJSON() as { size: number }).size
      return refusal ? route.fulfill({ status: 502, json: { reason: refusal } }) : route.fulfill({ json: { id: 'p1', to: 'https://open-upload.tiktokapis.com/x', piece: seen.size, pieces: 1 } })
    }
    if (action === 'piece') {
      if (upload) return route.fulfill({ status: 502, json: { reason: upload } })
      expect(request.headers()['content-range']).toBe(`bytes 0-${seen.size - 1}/${seen.size}`)
      seen.bytes += seen.size
      return route.fulfill({ json: {} })
    }
    if (action === 'check') return route.fulfill({ json: { status: ++seen.checks < 2 ? 'PROCESSING_UPLOAD' : 'SEND_TO_USER_INBOX' } })
    return route.fulfill({ json: {} })
  })
  return seen
}

async function exportForTikTok(page: Page, address = '/?tiktok=test') {
  await page.goto(address)
  await page.getByTestId('template-shop-promo').click()
  await page.getByTestId('export-open').click()
  await page.getByTestId('export-scale').selectOption('0.25')
  await page.getByTestId('export-tiktok').click()
  await expect(page.getByTestId('tiktok-panel')).toBeVisible({ timeout: 45_000 })
}

test('connects TikTok and sends the finished video as a draft', async ({ page, context }) => {
  const seen = await fakeServer(context)
  await exportForTikTok(page)
  await page.getByTestId('tiktok-connect').click()
  await expect(page.getByTestId('tiktok-account')).toContainText('Ama Studio')
  expect(seen.bytes).toBe(0)
  await page.getByTestId('tiktok-send').click()
  await expect(page.getByTestId('tiktok-sent')).toContainText('in your TikTok inbox', { timeout: 15_000 })
  expect(seen.bytes).toBeGreaterThan(5000)
  await page.getByTestId('tiktok-done').click()
  await expect(page.getByTestId('export-dialog')).toHaveCount(0)
})

test('does not blame the permissions when connecting fails for another reason', async ({ page, context }) => {
  await fakeServer(context, { signIn: 'invalid_client' })
  await exportForTikTok(page)
  await page.getByTestId('tiktok-connect').click()
  await expect(page.getByTestId('tiktok-problem')).toContainText('invalid_client')
  await expect(page.getByTestId('tiktok-connect')).toBeVisible()
})

test('does not blame the internet when TikTok turns the video away', async ({ page, context }) => {
  const seen = await fakeServer(context, { upload: 'upload_403' })
  seen.name = 'Ama Studio'
  await exportForTikTok(page)
  await page.getByTestId('tiktok-send').click()
  await expect(page.getByTestId('tiktok-problem')).toContainText('upload_403', { timeout: 15_000 })
})

test('says why TikTok refused and keeps the video', async ({ page, context }) => {
  const seen = await fakeServer(context, { refusal: 'spam_risk_too_many_pending_share' })
  seen.name = 'Ama Studio'
  await exportForTikTok(page)
  await page.getByTestId('tiktok-send').click()
  await expect(page.getByTestId('tiktok-problem')).toContainText('Five drafts are already waiting')
  const download = page.waitForEvent('download')
  await page.getByTestId('tiktok-save').click()
  expect((await download).suggestedFilename()).toBe('shop-promo.mp4')
})

test('is not offered to others while TikTok has not approved it', async ({ page, context }) => {
  await fakeServer(context)
  const asked = page.waitForResponse('**/api/tiktok/status')
  await page.goto('/')
  await page.getByTestId('template-shop-promo').click()
  await page.getByTestId('export-open').click()
  await asked
  await expect(page.getByTestId('export-start')).toBeEnabled()
  await expect(page.getByTestId('export-tiktok')).toHaveCount(0)
})

// TikTok only approves websites that show these without opening a menu.
for (const [name, size] of [['a computer', { width: 1366, height: 768 }], ['a phone', { width: 390, height: 844 }]] as const) {
  test(`the first screen shows the privacy policy and terms on ${name}`, async ({ page }) => {
    await page.setViewportSize(size)
    await page.goto('/')
    const legal = page.getByTestId('home-legal')
    for (const [label, path] of [['Privacy policy', '/privacy.html'], ['Terms of service', '/terms.html']]) {
      const link = legal.getByRole('link', { name: label })
      await expect(link).toBeInViewport({ ratio: 1 })
      expect(new URL((await link.getAttribute('href'))!).pathname).toBe(path)
      expect((await page.request.get(path)).ok()).toBe(true)
    }
  })
}
