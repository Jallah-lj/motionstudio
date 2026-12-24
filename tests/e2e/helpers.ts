import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

/** Converts a logical canvas coordinate (e.g. 640,360 on a 1280x720 canvas) into a page coordinate. */
export async function canvasPoint(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  const container = page.getByTestId('canvas-container')
  const box = await container.boundingBox()
  if (!box) throw new Error('Canvas container not visible')
  const scale = Number(await container.getAttribute('data-scale'))
  const originX = Number(await container.getAttribute('data-origin-x'))
  const originY = Number(await container.getAttribute('data-origin-y'))
  return { x: box.x + originX + x * scale, y: box.y + originY + y * scale }
}

export async function canvasScale(page: Page): Promise<number> {
  return Number(await page.getByTestId('canvas-container').getAttribute('data-scale'))
}

export async function clickCanvas(page: Page, x: number, y: number): Promise<void> {
  const point = await canvasPoint(page, x, y)
  await page.mouse.click(point.x, point.y)
}

export async function dragCanvas(page: Page, from: { x: number; y: number }, to: { x: number; y: number }): Promise<void> {
  const start = await canvasPoint(page, from.x, from.y)
  const end = await canvasPoint(page, to.x, to.y)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move((start.x + end.x) / 2, (start.y + end.y) / 2, { steps: 4 })
  await page.mouse.move(end.x, end.y, { steps: 4 })
  await page.mouse.up()
}

/** Creates an object with a creation tool by clicking at a logical point (default size, centred on the point). */
export async function createObject(page: Page, tool: 'rectangle' | 'circle' | 'text', x: number, y: number): Promise<void> {
  await page.getByTestId(`tool-${tool}`).click()
  await clickCanvas(page, x, y)
}

/** Reads a value straight from the app's IndexedDB; `id` defaults to the last opened project. */
export async function readStored(page: Page, store: 'projects' | 'recovery', id?: string): Promise<string | undefined> {
  return page.evaluate(
    async ({ store, id }) => {
      const result = <T>(request: IDBRequest<T>) =>
        new Promise<T>((resolve, reject) => {
          request.onsuccess = () => resolve(request.result)
          request.onerror = () => reject(request.error)
        })
      const database = await result(indexedDB.open('motionstudio'))
      const transaction = database.transaction([store, 'meta'])
      const key = id ?? ((await result(transaction.objectStore('meta').get('last'))) as string)
      const value = (await result(transaction.objectStore(store).get(key))) as string | undefined
      database.close()
      return value
    },
    { store, id },
  )
}

export async function openEditor(page: Page): Promise<void> {
  await page.goto('/')
  await expect(page.getByTestId('editor')).toBeVisible()
  await page.getByTestId('template-blank').click()
  await expect(page.getByTestId('welcome-dialog')).toHaveCount(0)
  await expect(page.getByTestId('save-status')).toHaveText('Saved')
}

export async function numberValue(page: Page, testId: string): Promise<number> {
  return Number(await page.getByTestId(testId).inputValue())
}

export async function setField(page: Page, testId: string, value: string): Promise<void> {
  const field = page.getByTestId(testId)
  await field.fill(value)
  await field.press('Enter')
}
