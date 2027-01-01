import { expect, test } from '@playwright/test'
import type { BrowserContext, Page } from '@playwright/test'

test.use({ serviceWorkers: 'block' })

/** Stands in for the website's server and TikTok. */
async function fakeServer(context: BrowserContext, { testing = true, refusal = '', refusePosts = '', signIn = '', upload = '', posting = false, direct = false, creator = {} as object, checkFails = false } = {}) {
  const seen = { post: undefined as object | undefined, direct, name: null as string | null, bytes: 0, size: 0, checks: 0 }
  await context.route('**/api/tiktok/*', async (route) => {
    const request = route.request()
    const action = new URL(request.url()).pathname.split('/').pop()
    if (action === 'status') return route.fulfill({ json: { available: true, testing, name: seen.name, posting, direct: seen.direct } })
    if (action === 'creator') return route.fulfill({ json: { nickname: 'Ama Studio', username: 'ama.studio', audiences: ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'SELF_ONLY'], comment: true, duet: false, stitch: true, longest: 600, ...creator } })
    if (action === 'login') {
      if (!signIn) seen.name = 'Ama Studio'
      if (!signIn && posting) seen.direct = true
      return route.fulfill({ contentType: 'text/html', body: `<script>new BroadcastChannel('motionstudio-tiktok').postMessage(${signIn ? JSON.stringify(signIn) : 'true'});close()</script>` })
    }
    if (action === 'start') {
      const body = request.postDataJSON() as { size: number; post?: object }
      seen.size = body.size
      seen.post = body.post
      if (refusePosts && body.post) return route.fulfill({ status: 424, json: { reason: refusePosts } })
      return refusal ? route.fulfill({ status: 424, json: { reason: refusal } }) : route.fulfill({ json: { id: 'p1', to: 'https://open-upload.tiktokapis.com/x', piece: seen.size, pieces: 1 } })
    }
    if (action === 'piece') {
      if (upload) return route.fulfill({ status: 424, json: { reason: upload } })
      expect(request.headers()['content-range']).toBe(`bytes 0-${seen.size - 1}/${seen.size}`)
      seen.bytes += seen.size
      return route.fulfill({ json: {} })
    }
    if (action === 'check' && checkFails) return route.fulfill({ status: 424, json: { reason: 'network' } })
    if (action === 'check' && seen.post) return route.fulfill({ json: { status: 'PUBLISH_COMPLETE' } })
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
  await expect(page.getByLabel('Preview your TikTok video with sound')).toHaveAttribute('src', /^blob:/)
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
  await expect(page.getByTestId('design-link').getByRole('link')).toHaveAttribute('href', /\/template\/shop-promo$/)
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

test('posts straight to TikTok with only what the user chose', async ({ page, context }) => {
  const seen = await fakeServer(context, { testing: false, posting: true })
  seen.name = 'Ama Studio'
  await exportForTikTok(page, '/')
  // Connected before posting was possible: a draft still works, posting needs one more yes.
  await expect(page.getByTestId('tiktok-send')).toHaveText('Send as a draft')
  await page.getByTestId('tiktok-allow').click()
  await expect(page.getByTestId('tiktok-account')).toContainText('Ama Studio @ama.studio')

  // TikTok's rules: nothing is chosen in advance.
  const send = page.getByTestId('tiktok-post')
  await expect(page.getByTestId('tiktok-audience')).toHaveValue('')
  await expect(send).toBeDisabled()
  for (const id of ['comment', 'duet', 'stitch', 'promotes']) await expect(page.getByTestId(`tiktok-${id}`)).not.toBeChecked()
  await expect(page.getByTestId('tiktok-duet')).toBeDisabled()
  await expect(page.getByTestId('tiktok-consent')).toHaveText('By posting, you agree to TikTok’s Music Usage Confirmation.')

  // The size is settled by now, and can be changed by going back.
  await expect(page.getByTestId('export-quality')).toHaveCount(0)
  await expect(page.getByTestId('export-scale')).toHaveCount(0)

  await page.getByTestId('tiktok-title').fill('My new shop #handmade')
  await page.getByTestId('tiktok-audience').selectOption('SELF_ONLY')
  await expect(send).toBeEnabled()
  await page.getByTestId('tiktok-promotes').check()
  await expect(send).toBeDisabled()
  await expect(page.getByTestId('tiktok-paid')).toBeDisabled()
  await page.getByTestId('tiktok-audience').selectOption('PUBLIC_TO_EVERYONE')
  await page.getByTestId('tiktok-paid').check()
  await expect(page.getByTestId('tiktok-label')).toContainText('Paid partnership')
  await expect(page.getByTestId('tiktok-consent')).toContainText('Branded Content Policy and Music Usage Confirmation')
  await expect(page.getByTestId('tiktok-audience').locator('option[value=SELF_ONLY]')).toBeDisabled()
  await page.getByTestId('tiktok-paid').uncheck()
  await page.getByTestId('tiktok-own-brand').check()
  await expect(page.getByTestId('tiktok-label')).toContainText('Promotional content')
  await page.getByTestId('tiktok-comment').check()
  expect(seen.bytes).toBe(0)
  await send.click()
  await expect(page.getByTestId('tiktok-sent')).toContainText('posted on TikTok', { timeout: 15_000 })
  await expect(page.getByTestId('design-link').getByRole('link')).toHaveAttribute('href', /\/template\/shop-promo$/)
  expect(seen.post).toEqual({ title: 'My new shop #handmade', audience: 'PUBLIC_TO_EVERYONE', comment: true, duet: false, stitch: false, ownBrand: true, paid: false })
})

test('a video that is too long for the account cannot be posted, but can be a draft', async ({ page, context }) => {
  const seen = await fakeServer(context, { testing: false, posting: true, direct: true, creator: { longest: 3 } })
  seen.name = 'Ama Studio'
  await exportForTikTok(page, '/')
  await expect(page.getByTestId('tiktok-too-long')).toContainText('up to 3 seconds')
  await page.getByTestId('tiktok-audience').selectOption('SELF_ONLY')
  await expect(page.getByTestId('tiktok-post')).toBeDisabled()
  await page.getByTestId('tiktok-send').click()
  await expect(page.getByTestId('tiktok-sent')).toContainText('in your TikTok inbox', { timeout: 15_000 })
  expect(seen.post).toBeUndefined()
})

test('going back from the post screen offers the video choices again', async ({ page, context }) => {
  const seen = await fakeServer(context, { testing: false, posting: true, direct: true })
  seen.name = 'Ama Studio'
  await exportForTikTok(page, '/')
  await page.getByTestId('tiktok-back').click()
  await expect(page.getByTestId('export-scale')).toHaveValue('0.25')
  await expect(page.getByTestId('export-tiktok')).toHaveText('Post to TikTok')
  expect(seen.bytes).toBe(0)
})

test('does not call a post failed once TikTok has the whole video', async ({ page, context }) => {
  test.slow()
  const seen = await fakeServer(context, { testing: false, posting: true, direct: true, checkFails: true })
  seen.name = 'Ama Studio'
  await page.clock.install()
  await exportForTikTok(page, '/')
  await page.getByTestId('tiktok-audience').selectOption('SELF_ONLY')
  await page.getByTestId('tiktok-post').click()
  await expect(async () => {
    await page.clock.runFor(3000)
    await expect(page.getByTestId('tiktok-sent')).toContainText('Do not post it again', { timeout: 300 })
  }).toPass({ timeout: 45_000 })
  await expect(page.getByTestId('tiktok-problem')).toHaveCount(0)
})

test('the post screen fits a phone, with its button in reach', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const seen = await fakeServer(context, { testing: false, posting: true, direct: true })
  seen.name = 'Ama Studio'
  await exportForTikTok(page, '/')
  await expect(page.getByTestId('tiktok-post')).toBeInViewport({ ratio: 1 })
  await expect(page.getByTestId('tiktok-consent')).toBeInViewport({ ratio: 1 })
  const uncovered = await page.getByTestId('tiktok-post').evaluate((button) => {
    const { left, bottom, width } = button.getBoundingClientRect()
    return document.elementFromPoint(left + width / 2, bottom - 3) === button
  })
  expect(uncovered).toBe(true)
  // The button bar reaches the edges on purpose, so the whole window is measured.
  expect(await page.getByTestId('export-dialog').evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth)).toBe(true)
  await page.getByTestId('tiktok-promotes').check()
  await expect(page.getByTestId('tiktok-missing')).toBeInViewport({ ratio: 1 })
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
      await expect(link).toBeInViewport({ ratio: 0.99 })
      await expect(link).toHaveAttribute('href', 'https://motionstudioapp.com' + path)
      expect((await page.request.get(path)).ok()).toBe(true)
    }
  })
}

test('says why TikTok refuses instead of blaming the internet', async ({ page, context }) => {
  const seen = await fakeServer(context, { refusal: 'unaudited_client_can_only_post_to_private_accounts' })
  seen.name = 'Ama Studio'
  await exportForTikTok(page)
  await page.getByTestId('tiktok-send').click()
  await expect(page.getByTestId('tiktok-problem')).toContainText('still checking MotionStudio')
})

test('gives the code when TikTok refuses for a reason we do not know', async ({ page, context }) => {
  const seen = await fakeServer(context, { refusal: 'something_new' })
  seen.name = 'Ama Studio'
  await exportForTikTok(page)
  await page.getByTestId('tiktok-send').click()
  await expect(page.getByTestId('tiktok-problem')).toContainText('something_new')
})

for (const [name, size] of [['a computer', { width: 1280, height: 800 }], ['a phone', { width: 375, height: 720 }]] as const) {
  test(`a refused public post becomes a draft in one press on ${name}`, async ({ page, context }, info) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    const seen = await fakeServer(context, { testing: false, posting: true, direct: true, refusePosts: 'unaudited_client_can_only_post_to_private_accounts' })
    seen.name = 'Ama Studio'
    await exportForTikTok(page, '/')
    await page.setViewportSize(size)
    await page.getByTestId('tiktok-title').fill('My new shop #handmade')
    await page.getByTestId('tiktok-audience').selectOption('PUBLIC_TO_EVERYONE')
    await page.getByTestId('tiktok-post').click()

    await expect(page.getByTestId('tiktok-draft-only')).toContainText('Nothing was posted')
    await expect(page.getByTestId('tiktok-problem')).toHaveCount(0)
    await expect(page.getByTestId('tiktok-post-form')).toHaveCount(0)
    await page.getByTestId('tiktok-copy-caption').click()
    await expect(page.getByTestId('tiktok-copy-caption')).toHaveText('Copied')
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('My new shop #handmade')
    const send = page.getByTestId('tiktok-send')
    await expect(send).toHaveCount(1)
    await expect(send).toBeInViewport({ ratio: 1 })
    await page.screenshot({ path: info.outputPath('draft-only.png') })

    await send.click()
    await expect(page.getByTestId('tiktok-sent')).toContainText('in your TikTok inbox', { timeout: 15_000 })
    expect(seen.post).toBeUndefined()
    expect(seen.bytes).toBeGreaterThan(5000)
  })
}
