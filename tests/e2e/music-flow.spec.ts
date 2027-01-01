import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { createObject, openEditor, openLibrary, recordClip, setField, showPart } from './helpers'

test('listen, choose the part, use it, and change it for another song', async ({ page }) => {
  test.setTimeout(120_000)
  await openEditor(page)
  await createObject(page, 'rectangle', 640, 360)
  await page.keyboard.press('Escape')
  await page.getByTestId('timeline-add-music').click()
  await page.getByTestId('song-kind-lofi').click()
  const row = page.getByTestId('song-row').nth(1)
  const name = (await row.locator('b').textContent())!
  await row.getByTestId('song-play').click()
  await expect(page.getByTestId('now-toggle')).toHaveAttribute('aria-label', 'Pause', { timeout: 60_000 })
  await expect(page.locator('[data-testid=song-start] svg')).toBeVisible()
  // The keyboard moves the beginning too.
  await page.getByTestId('song-start').press('PageUp')
  await expect(page.getByTestId('song-start')).toHaveAttribute('aria-valuetext', 'Begins at 0:10')
  await row.getByTestId('song-save').click()
  await page.getByTestId('now-use').click()
  const clip = page.getByTestId('audio-clip')
  await expect(clip).toHaveCount(1)
  await expect(page.getByTestId('audio-row')).toHaveText(name)
  // Under the whole video and no longer, ending softly.
  await expect(clip).toHaveAttribute('data-start', '0')
  await expect(clip).toHaveAttribute('data-duration', '5.000')
  await expect(page.getByTestId('audio-fade-out')).toHaveValue('1.5')
  await expect(page.getByTestId('now-playing')).toHaveCount(0)

  await setField(page, 'audio-volume', '40')
  await page.getByTestId('change-sound').click()
  await expect(page.getByTestId('changing-song')).toContainText(name)
  await page.getByTestId('shelf-back').click().catch(() => undefined)
  await page.getByTestId('music-tab-discover').click()
  await page.getByTestId('song-query').fill('piano')
  await page.getByTestId('song-add').nth(2).click()
  await expect(page.getByTestId('changing-song')).toHaveCount(0, { timeout: 60_000 })
  await expect(clip).toHaveCount(1)
  await expect(page.getByTestId('audio-row')).not.toHaveText(name)
  await expect(page.getByTestId('audio-volume')).toHaveValue('40')
  await page.keyboard.press('Control+z')
  await expect(page.getByTestId('audio-row')).toHaveText(name)

  // Saved and recent songs are there next time.
  await expect(page.getByTestId('save-status')).toHaveText('Saved')
  await page.reload()
  await openLibrary(page, 'music')
  await page.getByTestId('shelf-saved').click()
  await expect(page.getByTestId('song-row')).toHaveCount(1)
  await expect(page.getByTestId('song-row')).toContainText(name)
  await page.getByTestId('shelf-back').click()
  await page.getByTestId('shelf-recent').click()
  await expect(page.getByTestId('song-row')).toHaveCount(2)
})

/** A video of two seconds with a tone. */
async function talkingClip(page: Page): Promise<Buffer> {
  return Buffer.from(
    await page.evaluate(async () => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 180 })
      const context = canvas.getContext('2d')!
      const audio = new AudioContext()
      const tone = audio.createOscillator()
      const out = audio.createMediaStreamDestination()
      tone.connect(out)
      tone.start()
      const stream = canvas.captureStream(30)
      stream.addTrack(out.stream.getAudioTracks()[0])
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' })
      const parts: Blob[] = []
      recorder.ondataavailable = (event) => parts.push(event.data)
      const stopped = new Promise((resolve) => (recorder.onstop = resolve))
      recorder.start()
      const begin = performance.now()
      while (performance.now() - begin < 2000) {
        context.fillStyle = `hsl(${performance.now() / 10} 80% 50%)`
        context.fillRect(0, 0, 320, 180)
        await new Promise(requestAnimationFrame)
      }
      recorder.stop()
      await stopped
      await audio.close()
      return [...new Uint8Array(await new Blob(parts).arrayBuffer())]
    }),
  )
}

test('the sound of a video can be taken out of a file, or given a row of its own', async ({ page }) => {
  test.setTimeout(90_000)
  await openEditor(page)
  const silent = { name: 'silent.mp4', mimeType: 'video/mp4', buffer: await recordClip(page) }
  const video = { name: 'talk.webm', mimeType: 'video/webm', buffer: await talkingClip(page) }
  await openLibrary(page, 'music')
  await page.getByTestId('music-tab-mine').click()
  await page.getByTestId('extract-input').setInputFiles(silent)
  await expect(page.getByText('This video has no sound.')).toBeVisible()
  await page.getByTestId('extract-input').setInputFiles(video)
  await expect(page.getByTestId('audio-row')).toHaveText('talk')
  expect(Number(await page.getByTestId('audio-clip').getAttribute('data-duration'))).toBeGreaterThan(1.5)
  await page.getByTestId('audio-delete').click()

  await page.getByTestId('image-input').setInputFiles(video)
  await showPart(page, 'audio')
  await expect(page.getByTestId('video-muted')).not.toBeChecked()
  await page.getByTestId('separate-sound').click()
  await expect(page.getByTestId('audio-clip')).toHaveCount(1)
  await expect(page.getByTestId('audio-row')).toContainText('Sound of')
  await page.getByTestId('layer-bar').first().click()
  await showPart(page, 'audio')
  await expect(page.getByTestId('video-muted')).toBeChecked()
  // One step back: the video has its sound again.
  await page.keyboard.press('Control+z')
  await expect(page.getByTestId('audio-clip')).toHaveCount(0)
  await expect(page.getByTestId('video-muted')).not.toBeChecked()
})
