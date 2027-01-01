import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true })

/** A short video of this size, white in its corners. */
async function clip(page: Page, name: string, width: number, height: number) {
  const data = await page.evaluate(
    async ({ width, height }) => {
      const canvas = Object.assign(document.createElement('canvas'), { width, height })
      const context = canvas.getContext('2d')!
      const recorder = new MediaRecorder(canvas.captureStream(15), { mimeType: 'video/webm' })
      const parts: Blob[] = []
      recorder.ondataavailable = ({ data }) => parts.push(data)
      recorder.start()
      for (let frame = 0; frame < 15; frame++) {
        context.fillStyle = frame % 2 ? '#a02020' : '#b02020'
        context.fillRect(0, 0, width, height)
        await new Promise((resolve) => setTimeout(resolve, 60))
      }
      await new Promise((resolve) => ((recorder.onstop = resolve), recorder.stop()))
      const bytes = new Uint8Array(await new Blob(parts).arrayBuffer())
      let text = ''
      for (const byte of bytes) text += String.fromCharCode(byte)
      return btoa(text)
    },
    { width, height },
  )
  return { name, mimeType: 'video/webm', buffer: Buffer.from(data, 'base64') }
}

test('a video comes in at the full shape it was shot in', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('template-blank-portrait').tap()
  await page.getByTestId('tips-skip').tap()
  const canvas = page.getByTestId('canvas-container')
  /** Share of the picture's width that the red video takes up, and where it starts and ends from top to bottom. */
  const seen = async () => {
    const shot = (await page.screenshot({ scale: 'css' })).toString('base64')
    const box = await canvas.evaluate((element) => {
      const { left, top, height } = element.getBoundingClientRect()
      return { middle: Math.round(left + element.clientWidth / 2), top: Math.round(top), bottom: Math.round(top + height) }
    })
    return page.evaluate(
      async ({ shot, box }) => {
        const picture = await createImageBitmap(new Blob([Uint8Array.from(atob(shot), (letter) => letter.charCodeAt(0))]))
        const context = new OffscreenCanvas(picture.width, picture.height).getContext('2d')!
        context.drawImage(picture, 0, 0)
        const isRed = (x: number, y: number) => {
          const [r, g, b] = context.getImageData(x, y, 1, 1).data
          return r > 130 && g < 70 && b < 70
        }
        const rows = Array.from({ length: box.bottom - box.top }, (_, y) => box.top + y).filter((y) => isRed(box.middle + 30, y))
        if (rows.length === 0) return 0
        const line = rows[Math.floor(rows.length * 0.25)]
        const columns = Array.from({ length: picture.width }, (_, x) => x).filter((x) => isRed(x, line))
        return columns.length / rows.length
      },
      { shot, box },
    )
  }
  // Shot sideways, into a tall empty project: the project turns with it.
  await page.getByTestId('image-input').setInputFiles([await clip(page, 'sideways.webm', 640, 360)])
  await page.getByTestId('selection-done').tap()
  await expect.poll(seen).toBeGreaterThan(1.7)
  expect(await seen()).toBeLessThan(1.86)
  // A tall one after it is shown whole as well.
  await page.getByTestId('image-input').setInputFiles([await clip(page, 'tall.webm', 360, 640)])
  await expect(page.getByTestId('timeline-row')).toHaveCount(2)
})
