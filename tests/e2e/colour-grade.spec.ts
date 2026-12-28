import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { gradeColour, parseCube } from '../../src/engine/colour-grade'
import type { ColourGrade } from '../../src/engine/colour-grade'
import { clickCanvas, createObject, exportedColours, openEditor, openLibrary, setField, showPart } from './helpers'

const COLOUR = [0x40, 0x90, 0xc8]
/** A LUT that swaps red and blue. */
const SWAP = `LUT_3D_SIZE 2\n${[0, 1].flatMap((b) => [0, 1].flatMap((g) => [0, 1].map((r) => `${b} ${g} ${r}`))).join('\n')}\n`

async function addPhoto(page: Page) {
  const png = await page.evaluate(([r, g, b]) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 })
    const context = canvas.getContext('2d')!
    context.fillStyle = `rgb(${r}, ${g}, ${b})`
    context.fillRect(0, 0, 1280, 720)
    return canvas.toDataURL('image/png').split(',')[1]
  }, COLOUR)
  await page.getByTestId('image-input').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await expect(page.getByTestId('layer-count')).toHaveText('1')
}

async function open(page: Page, section: string) {
  await showPart(page, 'look')
  const toggle = page.getByTestId(`section-${section}`)
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click()
}

/** The middle of the drawing area as it is on screen. */
function pixel(page: Page): Promise<number[]> {
  return page.evaluate(() => {
    const layers = [...document.querySelectorAll<HTMLCanvasElement>('.konvajs-content canvas')]
    const canvas = layers.find((one) => one.getContext('2d')!.getImageData(one.width / 2, one.height / 2, 1, 1).data[3] === 255)!
    return [...canvas.getContext('2d')!.getImageData(canvas.width / 2 + 30, canvas.height / 2 + 20, 1, 1).data].slice(0, 3)
  })
}
const apart = (one: number[], other: number[]) => Math.max(...one.map((value, index) => Math.abs(value - other[index])))
const expected = (grade: ColourGrade) => gradeColour(grade, COLOUR.map((value) => value / 255) as [number, number, number]).map((value) => value * 255)

test('grades with curves, single colours, wheels and a LUT, the same as the sums say', async ({ page }) => {
  await openEditor(page)
  await addPhoto(page)
  await expect.poll(async () => apart(await pixel(page), COLOUR)).toBeLessThan(4)

  await open(page, 'curves')
  await showPart(page, 'look')
  await page.getByTestId('curve-ready-punch').click()
  const curves: ColourGrade['curves'] = { all: [[0, 0], [0.28, 0.13], [0.72, 0.87], [1, 1]] }
  await expect.poll(async () => apart(await pixel(page), expected({ curves }))).toBeLessThan(5)

  await open(page, 'colour-mix')
  await page.getByTestId('band-blue').click()
  await setField(page, 'band-hue', '60')
  await setField(page, 'band-saturation', '-50')
  const mix: ColourGrade['mix'] = { blue: { hue: 60, saturation: -50, lightness: 0 } }
  await expect.poll(async () => apart(await pixel(page), expected({ curves, mix }))).toBeLessThan(5)

  await open(page, 'lut')
  await page.getByTestId('lut-file').setInputFiles({ name: 'Swap.cube', mimeType: 'text/plain', buffer: Buffer.from(SWAP) })
  await showPart(page, 'look')
  await expect(page.getByTestId('lut-name')).toContainText('Swap')
  await setField(page, 'lut-strength', '70')
  const lut = { ...parseCube(SWAP, 'Swap.cube'), strength: 70 }
  await expect.poll(async () => apart(await pixel(page), expected({ curves, mix, lut }))).toBeLessThan(6)

  // It is still there after a reload.
  await expect(page.getByTestId('save-status')).toHaveText('Saved')
  await page.reload()
  await expect(page.getByTestId('layer-count')).toHaveText('1')
  await expect.poll(async () => apart(await pixel(page), expected({ curves, mix, lut }))).toBeLessThan(6)
})

test('adds, drags and removes points of a curve, and turns a wheel', async ({ page }) => {
  await openEditor(page)
  await addPhoto(page)
  await open(page, 'curves')
  await showPart(page, 'look')
  const area = page.getByTestId('curve-area')
  await area.scrollIntoViewIfNeeded()
  const box = (await area.boundingBox())!
  const at = (x: number, y: number) => [box.x + x * box.width, box.y + (1 - y) * box.height] as const
  await page.mouse.move(...at(0.4, 0.4))
  await page.mouse.down()
  await page.mouse.move(...at(0.45, 0.7), { steps: 5 })
  await page.mouse.up()
  const points = page.locator('[data-testid^=curve-point-][style]')
  await expect(points).toHaveCount(3)
  await expect(page.getByTestId('curve-point-2')).toHaveAccessibleName(/100 percent becomes 100/)
  await expect(page.getByTestId('curve-point-1')).toHaveAccessibleName(/45 percent becomes 70/)
  await page.keyboard.press('Control+z')
  await expect(points).toHaveCount(2)
  await page.keyboard.press('Control+Shift+z')
  await expect(points).toHaveCount(3)
  await showPart(page, 'look')
  await page.getByTestId('curve-point-1').focus()
  await page.keyboard.press('ArrowUp')
  await expect(page.getByTestId('curve-point-1')).toHaveAccessibleName(/becomes 71/)
  await page.keyboard.press('Delete')
  await expect(points).toHaveCount(2)
  await expect(page.getByTestId('layer-count')).toHaveText('1')

  await open(page, 'wheels')
  const wheel = page.getByTestId('wheel-midtones')
  await wheel.scrollIntoViewIfNeeded()
  const disc = (await wheel.boundingBox())!
  await page.mouse.click(disc.x + disc.width * 0.9, disc.y + disc.height / 2)
  await expect.poll(async () => (await pixel(page))[0]).toBeGreaterThan(COLOUR[0] + 20)
  await page.getByTestId('wheels-reset').click()
  await expect.poll(async () => apart(await pixel(page), COLOUR)).toBeLessThan(4)
})

test('keeps a look, compares with the picture before, and says when a LUT is broken', async ({ page }) => {
  await openEditor(page)
  await addPhoto(page)
  await showPart(page, 'look')
  await expect(page.getByTestId('look-save')).toBeDisabled()
  await setField(page, 'adjust-saturation', '-100')
  await page.getByTestId('look-save').click()
  await page.getByTestId('look-name').fill('Quiet')
  await page.getByTestId('look-save-confirm').click()
  await expect(page.getByTestId('saved-look')).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(async () => new Set(await pixel(page)).size).toBe(1)

  const compare = page.getByTestId('colour-compare')
  await compare.hover()
  await page.mouse.down()
  await expect.poll(async () => apart(await pixel(page), COLOUR)).toBeLessThan(4)
  await page.mouse.up()
  await expect.poll(async () => new Set(await pixel(page)).size).toBe(1)

  await page.getByTestId('look-none').click()
  await expect(compare).toBeDisabled()
  await page.getByTestId('saved-look').click()
  await expect.poll(async () => new Set(await pixel(page)).size).toBe(1)
  await page.reload()
  await expect(page.getByTestId('layer-count')).toHaveText('1')
  await clickCanvas(page, 640, 360)
  await showPart(page, 'look')
  await expect(page.getByTestId('saved-look')).toHaveText('Quiet')
  await page.getByTestId('saved-look').hover()
  await page.getByTestId('saved-look-delete').click()
  await expect(page.getByTestId('saved-look')).toHaveCount(0)

  await open(page, 'lut')
  await page.getByTestId('lut-file').setInputFiles({ name: 'broken.cube', mimeType: 'text/plain', buffer: Buffer.from('LUT_3D_SIZE 9\n0 0 0\n') })
  await expect(page.getByText('damaged or incomplete')).toBeVisible()
})

test('exports the grade of an adjustment layer as it looks', async ({ page }) => {
  test.setTimeout(90_000)
  await openEditor(page)
  await setField(page, 'scene-duration', '20')
  await createObject(page, 'rectangle', 640, 360)
  for (const [field, value] of [['prop-x', '0'], ['prop-y', '0'], ['prop-width', '1280'], ['prop-height', '720'], ['prop-fill', '#4090c8']]) await setField(page, field, value)
  await page.keyboard.press('Escape')
  await openLibrary(page, 'decor')
  await page.getByTestId('add-adjustment').click()
  await expect(page.getByTestId('layer-count')).toHaveText('2')
  await showPart(page, 'look')
  await page.getByTestId('look-none').click()
  await open(page, 'lut')
  await page.getByTestId('lut-file').setInputFiles({ name: 'Swap.cube', mimeType: 'text/plain', buffer: Buffer.from(SWAP) })
  await showPart(page, 'look')
  await expect(page.getByTestId('lut-name')).toBeVisible()
  const [colour] = await exportedColours(page, 0.2, [[0.5, 0.5]])
  expect(apart(colour, [COLOUR[2], COLOUR[1], COLOUR[0]])).toBeLessThan(14)
})
