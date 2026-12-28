import { expect, test } from '@playwright/test'
import { openLibrary } from './helpers'

/** One second of a quiet tone; the app checks the bytes, not the file name. */
function tone(): Buffer {
  const rate = 8000
  const data = Buffer.alloc(44 + rate * 2)
  data.write('RIFF', 0)
  data.writeUInt32LE(36 + rate * 2, 4)
  data.write('WAVEfmt ', 8)
  data.writeUInt32LE(16, 16)
  data.writeUInt16LE(1, 20)
  data.writeUInt16LE(1, 22)
  data.writeUInt32LE(rate, 24)
  data.writeUInt32LE(rate * 2, 28)
  data.writeUInt16LE(2, 32)
  data.writeUInt16LE(16, 34)
  data.write('data', 36)
  data.writeUInt32LE(rate * 2, 40)
  for (let i = 0; i < rate; i++) data.writeInt16LE(Math.round(Math.sin(i / 3) * 4000), 44 + i * 2)
  return data
}

test('a song found by search is added with its credit', async ({ page }) => {
  const headers = { 'access-control-allow-origin': '*' }
  await page.route('https://archive.org/advancedsearch.php*', (route) =>
    route.fulfill({ headers, json: { response: { numFound: 1, docs: [{ identifier: 'sun-1', title: 'Sunrise EP', creator: 'Ama', licenseurl: 'http://creativecommons.org/licenses/by/3.0/' }] } } }),
  )
  await page.route('https://archive.org/metadata/sun-1', (route) => route.fulfill({ headers, json: { files: [{ name: 'one.mp3', title: 'Sunrise', length: '1', size: '16044' }] } }))
  await page.route('https://archive.org/download/sun-1/one.mp3', (route) => route.fulfill({ headers, contentType: 'audio/mpeg', body: tone() }))
  const problems: string[] = []
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()))

  await page.goto('/editor')
  await page.getByTestId('welcome-dialog').or(page.getByRole('dialog')).first().waitFor()
  await page.keyboard.press('Escape')
  await openLibrary(page, 'music')
  await page.getByTestId('music-query').fill('sunrise')
  await page.keyboard.press('Enter')
  await page.getByTestId('music-release').click()
  await page.getByTestId('music-play').click()
  await page.getByTestId('music-add').click()

  await expect(page.getByTestId('audio-clip')).toHaveCount(1)
  await expect(page.getByTestId('audio-properties')).toBeVisible()
  await expect(page.getByTestId('music-credits')).toContainText('Sunrise by Ama, CC BY 3.0')
  await page.getByTestId('export-open').click()
  await expect(page.getByTestId('export-dialog').getByTestId('music-credits')).toContainText('Sunrise by Ama')
  await page.keyboard.press('Escape')

  // The credit is saved with the project.
  await expect(page.getByTestId('save-status')).toContainText('Saved')
  await page.reload()
  await page.getByTestId('export-open').click()
  await expect(page.getByTestId('music-credits')).toContainText('Sunrise by Ama')
  expect(problems).toEqual([])
})

test('says so when nothing is found or the archive is down', async ({ page }) => {
  await page.route('https://archive.org/advancedsearch.php*', (route) => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { response: { numFound: 0, docs: [] } } }))
  await page.goto('/editor')
  await page.getByRole('dialog').first().waitFor()
  await page.keyboard.press('Escape')
  await openLibrary(page, 'music')
  await page.getByTestId('music-query').fill('zzz')
  await page.getByTestId('music-search').click()
  await expect(page.getByText('Nothing found for “zzz”')).toBeVisible()
  await page.unroute('https://archive.org/advancedsearch.php*')
  await page.route('https://archive.org/advancedsearch.php*', (route) => route.abort())
  await page.getByTestId('music-search').click()
  await expect(page.getByText('The music archive didn’t answer')).toBeVisible()
})
