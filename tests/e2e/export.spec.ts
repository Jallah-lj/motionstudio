import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { createObject, goToFrame, openEditor, openLibrary, readStored, setField, showPart } from './helpers'

/** A short animated scene: a rectangle moving right over 10 frames. */
async function buildAnimation(page: Page): Promise<void> {
  await openEditor(page)
  await setField(page, 'scene-duration', '10')
  await createObject(page, 'rectangle', 300, 300)
  await showPart(page, 'basic')
  await page.getByTestId('prop-x-keyframe').click()
  await goToFrame(page, 9)
  await setField(page, 'prop-x', '900')
  await page.getByTestId('export-open').click()
}

async function exportAndRead(page: Page): Promise<Buffer> {
  const downloadPromise = page.waitForEvent('download', { timeout: 60_000 })
  await page.getByTestId('export-start').click()
  const download = await downloadPromise
  return readFile((await download.path())!)
}

test.describe('export', () => {
  test('exports a GIF', async ({ page }) => {
    await buildAnimation(page)
    await page.getByTestId('export-format-gif').click()
    await page.getByTestId('export-scale').selectOption('0.25')
    await page.getByTestId('export-fps').selectOption('10')
    await expect(page.getByTestId('export-summary')).toContainText('320 × 180 px · 10 fps · 0.33 s · 3 frames')
    const bytes = await exportAndRead(page)
    expect(bytes.subarray(0, 6).toString('ascii')).toBe('GIF89a')
    expect(bytes.readUInt16LE(6)).toBe(320)
    expect(bytes.readUInt16LE(8)).toBe(180)
    await expect(page.getByTestId('export-dialog')).toHaveCount(0)
  })

  test('exports an MP4', async ({ page }) => {
    await buildAnimation(page)
    await page.getByTestId('export-scale').selectOption('0.5')
    const supported = await page.evaluate(async () => {
      if (typeof VideoEncoder === 'undefined') return false
      const result = await VideoEncoder.isConfigSupported({ codec: 'avc1.42001f', width: 640, height: 360 })
      return Boolean(result.supported)
    })
    const bytes = await exportAndRead(page)
    expect(bytes.subarray(4, 8).toString('ascii')).toBe('ftyp')
    // Without H.264 the app falls back to another codec and says so.
    expect(bytes.includes(Buffer.from('avc1'))).toBe(supported)
  })

  test('shows the video in every shape and on a strip of film', async ({ page }) => {
    await buildAnimation(page)
    await expect(page.getByTestId('export-format-mp4')).toHaveAttribute('aria-checked', 'true')
    const pictured = (within: string) => page.getByTestId('export-dialog').locator(within).evaluateAll((places) => places.filter((place) => getComputedStyle(place).backgroundImage.startsWith('url(')).length)
    await expect.poll(() => pictured('[data-testid^=export-place-] > i'), { timeout: 20_000 }).toBe(4)
    await expect.poll(() => pictured('div:has(> [data-testid=export-scrub]) > i'), { timeout: 20_000 }).toBe(8)
    await page.getByTestId('export-scrub').fill('4')
    await expect(page.getByTestId('export-preview')).toHaveAttribute('data-frame', '4')
    await page.getByTestId('export-place-reel').click()
    await expect(page.getByTestId('export-summary')).toContainText('1080 × 1920 px')
    await page.getByTestId('export-quality-quick').click()
    await expect(page.getByTestId('export-summary')).toContainText('720 × 1280 px')
    await page.getByTestId('export-dialog').getByRole('button', { name: 'Close', exact: true }).click()
    // The shape is for the file only.
    expect(JSON.parse((await readStored(page, 'projects'))!)).toMatchObject({ width: 1280, height: 720 })
  })

  test('exports Lottie JSON', async ({ page }) => {
    await buildAnimation(page)
    await page.getByTestId('export-format-lottie').click()
    const bytes = await exportAndRead(page)
    const json = JSON.parse(bytes.toString('utf8'))
    expect(json).toMatchObject({ v: '5.7.4', fr: 30, op: 10, w: 1280, h: 720 })
    expect(json.layers).toHaveLength(2)
    expect(json.layers[0].ks.p.x.k.map((key: { t: number }) => key.t)).toEqual([0, 9])
  })
})

test.describe('share UI', () => {
  test('asks to sign in before sharing', async ({ page }) => {
    await openEditor(page)
    await page.getByTestId('share-open').click()
    await expect(page.getByTestId('share-dialog')).toContainText('Sign in to create a link')
    await page.getByTestId('share-sign-in').click()
    await expect(page.getByTestId('auth-dialog')).toBeVisible()
  })

  test('shows a clear message for a link that does not exist', async ({ page }) => {
    await page.goto('/share/DoesNotExist0000000000')
    await expect(page.getByTestId('share-error')).toContainText('does not exist or was revoked', { timeout: 20_000 })
  })
})

test.describe('share viewer', () => {
  test('plays a shared animation read-only', async ({ page }) => {
    // Build a project in the editor, then serve it as a share through a mocked Firestore.
    await openEditor(page)
    await createObject(page, 'circle', 640, 360)
    await openLibrary(page, 'effects')
    await page.getByTestId('add-sound-whoosh').click()
    await page.getByTestId('project-name').fill('Shared demo')
    await page.getByTestId('project-name').press('Enter')
    await expect(page.getByTestId('save-status')).toHaveText('Saved')
    const serialized = (await readStored(page, 'projects'))!
    const shareId = 'MockedShare00000000000'
    await page.route('https://firestore.googleapis.com/**', async (route) => {
      const body = route.request().postDataJSON() as { documents?: string[] } | null
      const found = (body?.documents ?? []).map((name) => {
        const fields = name.endsWith(`/shares/${shareId}`)
          ? { name: { stringValue: 'Shared demo' }, chunkCount: { integerValue: '1' }, ownerUid: { stringValue: 'owner' } }
          : name.endsWith(`/shares/${shareId}/chunks/0`)
            ? { data: { stringValue: serialized } }
            : null
        const time = '2026-12-21T00:00:00Z'
        return fields ? { found: { name, fields, createTime: time, updateTime: time }, readTime: time } : { missing: name, readTime: time }
      })
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(found) })
    })
    await page.addInitScript(() => {
      const counter = window as unknown as { soundsStarted: number }
      counter.soundsStarted = 0
      const start = AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start = function (...args) {
        counter.soundsStarted += 1
        return start.apply(this, args)
      }
    })
    const soundsStarted = () => page.evaluate(() => (window as unknown as { soundsStarted: number }).soundsStarted)
    await page.goto(`/share/${shareId}`)
    await expect(page.getByTestId('share-title')).toHaveText('Shared demo', { timeout: 20_000 })
    await expect(page.locator('[data-testid=share-stage] canvas')).toHaveCount(1)
    // Plays by default, pauses on click.
    await expect.poll(async () => Number(await page.getByTestId('share-stage').getAttribute('data-frame'))).toBeGreaterThan(3)
    // Silent until the viewer asks for sound.
    expect(await soundsStarted()).toBe(0)
    await page.getByTestId('share-sound').click()
    await expect.poll(soundsStarted).toBe(1)
    await page.getByTestId('share-play').click()
    const paused = await page.getByTestId('share-stage').getAttribute('data-frame')
    await page.waitForTimeout(300)
    await expect(page.getByTestId('share-stage')).toHaveAttribute('data-frame', paused!)
    // No editing UI on the viewer.
    await expect(page.getByTestId('tool-rectangle')).toHaveCount(0)
    await expect(page.getByTestId('export-open')).toHaveCount(0)
  })
})
