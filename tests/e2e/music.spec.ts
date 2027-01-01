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
  await page.getByRole('button', { name: 'For videos' }).click()
  await page.getByTestId('music-query').fill('sunrise')
  await page.keyboard.press('Enter')
  await page.getByTestId('music-release').click()
  await page.getByTestId('music-play').click()
  await page.getByTestId('music-add').click()

  await expect(page.getByTestId('audio-clip')).toHaveCount(1)
  await expect(page.getByTestId('audio-properties')).toBeVisible()
  await expect(page.getByTestId('music-credits')).toContainText('Sunrise by Ama, CC BY 3.0')
  await page.getByTestId('export-open').click()
  await expect(page.getByTestId('export-start')).toBeVisible()
  await expect(page.getByTestId('export-dialog').getByTestId('music-credits')).toHaveCount(0)
  await page.keyboard.press('Escape')

  // The credit is saved with the project.
  await expect(page.getByTestId('save-status')).toContainText('Saved')
  await page.reload()
  await page.getByTestId('audio-clip').click()
  await expect(page.getByTestId('music-credits')).toContainText('Sunrise by Ama')
  expect(problems).toEqual([])
})

test('says so when nothing is found or the archive is down', async ({ page }) => {
  await page.route('https://archive.org/advancedsearch.php*', (route) => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { response: { numFound: 0, docs: [] } } }))
  await page.goto('/editor')
  await page.getByRole('dialog').first().waitFor()
  await page.keyboard.press('Escape')
  await openLibrary(page, 'music')
  await page.getByRole('button', { name: 'For videos' }).click()
  await page.getByTestId('music-query').fill('zzz')
  await page.getByTestId('music-search').click()
  await expect(page.getByText('Nothing found for “zzz”')).toBeVisible()
  await page.unroute('https://archive.org/advancedsearch.php*')
  await page.route('https://archive.org/advancedsearch.php*', (route) => route.abort())
  await page.getByTestId('music-search').click()
  await expect(page.getByText('The music archive didn’t answer')).toBeVisible()
})

test('Liberia charts and artist discovery use only the audio file selected by the editor', async ({ page }) => {
  const headers = { 'access-control-allow-origin': '*' }
  const listing = { id: '22', name: 'First light', artistId: '12', artistName: 'Sample artist', url: 'https://music.apple.com/lr/album/test/22' }
  const song = { kind: 'song', trackId: 42, artistId: 12, trackName: 'Sky blue', artistName: listing.artistName, trackViewUrl: listing.url, previewUrl: 'https://invalid.example/audio.mp3' }
  await page.route('**/api/music-chart?*', route => route.fulfill({ json: [listing] }))
  await page.route('https://itunes.apple.com/search?*', route => {
    const params = new URL(route.request().url()).searchParams
    expect(params.get('country')).toBe('LR')
    expect(params.get('term')).toBe('JZyNO')
    return route.fulfill({ headers, json: { results: [song] } })
  })
  await page.route('https://itunes.apple.com/lookup?*', route => route.fulfill({ headers, json: { results: [{ ...song, trackName: 'Second light' }] } }))
  await page.goto('/')
  await page.getByTestId('template-blank').click()
  await openLibrary(page, 'music')
  await page.getByRole('button', { name: 'Worldwide' }).click()
  await page.getByRole('button', { name: 'Liberia' }).click()
  await expect(page.getByLabel('Music country')).toHaveValue('LR')
  await expect(page.getByText('First light')).toBeVisible()
  await page.getByRole('button', { name: 'JZyNO' }).click()
  await page.getByText('Sky blue').click()
  await page.getByText('Latest from Sample artist').click()
  await page.getByText('Second light').click()
  await expect(page.getByTestId('audio-clip')).toHaveCount(0)
  const picker = page.waitForEvent('filechooser')
  await expect(page.getByRole('region', { name: 'Worldwide music' }).getByRole('link')).toHaveCount(0)
  await page.getByRole('button', { name: 'Choose a file to play' }).click()
  await (await picker).setFiles({ name: 'my recording.wav', mimeType: 'audio/wav', buffer: tone() })
  const preview = page.getByLabel('Preview my recording.wav')
  await expect(preview).toBeVisible()
  await preview.evaluate((audio: HTMLAudioElement) => audio.play())
  await expect.poll(() => preview.evaluate((audio: HTMLAudioElement) => audio.currentTime)).toBeGreaterThan(0)
  await expect(page.getByTestId('audio-clip')).toHaveCount(0)
  await page.getByRole('button', { name: 'Add to video', exact: true }).click()
  await expect(page.getByTestId('audio-row')).toHaveText('my recording')
  await expect(page.getByTestId('music-credits')).toHaveCount(0)
})
