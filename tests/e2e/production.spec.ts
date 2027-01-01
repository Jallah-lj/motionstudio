import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { openEditor, openLibrary, setField } from './helpers'

const photo = { name: 'mine.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') }

test('a commercial is laid out, filled, framed, credited and mixed', async ({ page }) => {
  test.setTimeout(150_000)
  await page.goto('/')
  await page.getByTestId('welcome-production').click()
  await page.getByTestId('production-commercial').click()
  await expect(page.getByTestId('production-summary')).toContainText('5 parts')
  await page.getByTestId('production-title').fill('Fresh bread')
  await page.getByTestId('production-by').fill('Ama Bakery')
  await page.getByTestId('production-length').selectOption('0.6')
  await page.getByTestId('production-start').click()
  await expect(page.getByTestId('production-dialog')).toHaveCount(0, { timeout: 90_000 })
  await expect(page.getByTestId('project-name')).toHaveValue('Fresh bread')
  await expect(page.getByTestId('timeline-chapter')).toHaveCount(6)
  await expect(page.getByTestId('audio-clip')).toHaveCount(1)
  const shots = await page.getByTestId('shot').count()
  await expect(page.getByTestId('shots-progress')).toHaveText(`0 of ${shots} shots are yours`)

  await page.getByTestId('shots-fill').click()
  await page.getByTestId('shot-file').setInputFiles([photo, photo])
  await expect(page.getByTestId('shots-progress')).toHaveText(`2 of ${shots} shots are yours`)

  const download = page.waitForEvent('download')
  await page.getByTestId('shots-save').click()
  expect(await readFile((await (await download).path())!, 'utf8')).toContain('A surprising face or sound')

  await openLibrary(page, 'finish')
  await expect(page.getByTestId('check-credits')).toHaveAttribute('data-done')
  await expect(page.getByTestId('check-pictures')).not.toHaveAttribute('data-done')
  await page.getByTestId('frame-2.39').click()
  await expect(page.getByTestId('frame-2.39')).toHaveAttribute('aria-checked', 'true')
  await page.getByTestId('credits-text').fill('Fresh bread\nBaker: Ama\nThank you')
  await page.getByTestId('credits-put').click()
  await expect(page.getByTestId('credits-text')).toHaveValue('Fresh bread\nBaker: Ama\nThank you')
  await page.getByTestId('master-mix').click()
  await expect(page.getByTestId('loudness')).toContainText('−1', { timeout: 60_000 })

  await page.reload()
  await expect(page.getByTestId('timeline-chapter')).toHaveCount(6)
})

test('subtitle files come in and go out', async ({ page }) => {
  await openEditor(page)
  await openLibrary(page, 'finish')
  await page.getByTestId('subtitles-file').setInputFiles({ name: 'film.srt', mimeType: 'text/plain', buffer: Buffer.from('1\n00:00:01,000 --> 00:00:02,000\nGood morning\n') })
  await expect(page.getByTestId('check-subtitles')).toHaveAttribute('data-done')
  const download = page.waitForEvent('download')
  await page.getByTestId('subtitles-vtt').click()
  expect(await readFile((await (await download).path())!, 'utf8')).toContain('00:00:01.000 --> 00:00:02.000\nGood morning')
})

test('titles, motion graphics and emoji go on the video', async ({ page }) => {
  await openEditor(page)
  await openLibrary(page, 'titles')
  await page.getByTestId('set-name-line').click()
  await expect(page.getByTestId('layer-count')).toHaveText('3')
  await openLibrary(page, 'graphics')
  await page.getByTestId('set-arrow-bob').click()
  await expect(page.getByTestId('layer-count')).toHaveText('4')
  await openLibrary(page, 'stickers')
  await page.getByTestId('emoji-query').fill('bread')
  await page.getByRole('button', { name: 'Add 🍞' }).click()
  await expect(page.getByTestId('layer-count')).toHaveText('5')
  await page.keyboard.press('Control+z')
  await expect(page.getByTestId('layer-count')).toHaveText('4')
})

test('a master keeps more of the picture, at the frame rate that is asked for', async ({ page }) => {
  test.setTimeout(120_000)
  await openEditor(page)
  await setField(page, 'scene-duration', '30')
  // Noise, which hardly any compression can keep.
  const noise = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 360 })
    const context = canvas.getContext('2d')!
    const image = context.createImageData(640, 360)
    for (let i = 0; i < image.data.length; i += 1) image.data[i] = i % 4 === 3 ? 255 : Math.random() * 256
    context.putImageData(image, 0, 0)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await page.getByTestId('image-input').setInputFiles({ name: 'noise.png', mimeType: 'image/png', buffer: Buffer.from(noise, 'base64') })
  await expect(page.getByTestId('layer-count')).toHaveText('1')
  // Grain that is different in every picture.
  await openLibrary(page, 'pro-effects')
  await page.getByTestId('effect-search').fill('16mm')
  await page.getByTestId('pro-effect-film16').click()
  await setField(page, 'effect-strength', '100')
  const sizes: number[] = []
  for (const master of [false, true]) {
    await page.getByTestId('export-open').click()
    await page.getByTestId('export-video-fps').selectOption('24')
    await page.getByTestId('export-master').setChecked(master)
    await expect(page.getByTestId('export-summary')).toContainText('24 fps')
    const download = page.waitForEvent('download')
    await page.getByTestId('export-start').click()
    sizes.push((await readFile((await (await download).path())!)).length)
    await expect(page.getByTestId('export-dialog')).toHaveCount(0)
  }
  expect(sizes[0]).toBeGreaterThan(1000)
  expect(sizes[1]).toBeGreaterThan(sizes[0] * 1.3)
})
