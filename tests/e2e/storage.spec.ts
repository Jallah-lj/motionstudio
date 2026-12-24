import { expect, test } from '@playwright/test'
import { createObject, openEditor, readStored } from './helpers'

test('projects saved by the previous version are moved to IndexedDB', async ({ page }) => {
  await openEditor(page)
  await createObject(page, 'circle', 640, 360)
  await page.getByTestId('save-project').click()
  await expect(page.getByTestId('save-status')).toHaveText('Saved')
  const project = JSON.parse((await readStored(page, 'projects'))!) as { id: string; name: string; updatedAt: string }

  // Recreate what an earlier version left behind: localStorage only, no database.
  await page.goto('/does-not-exist')
  await page.evaluate(async (old) => {
    await new Promise((resolve) => (indexedDB.deleteDatabase('motionstudio').onsuccess = resolve))
    localStorage.setItem(`motionstudio.v1.project.${old.id}`, JSON.stringify(old))
    localStorage.setItem('motionstudio.v1.index', JSON.stringify([{ id: old.id, name: old.name, updatedAt: old.updatedAt }]))
    localStorage.setItem('motionstudio.v1.last', old.id)
  }, { ...project, name: 'From the old version' })

  await page.goto('/')
  await expect(page.getByTestId('project-name')).toHaveValue('From the old version')
  await expect(page.getByTestId('layer-count')).toHaveText('1')
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.includes('.project.')))).toEqual([])
  await page.reload()
  await expect(page.getByTestId('project-name')).toHaveValue('From the old version')
})

test('a project larger than the old 5 MB limit can be imported, saved and restored', async ({ page }) => {
  await openEditor(page)
  const project = JSON.parse((await readStored(page, 'projects'))!) as Record<string, unknown>
  // Random bytes appended after the pixels keep each image decodable but large.
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 900
    const context = canvas.getContext('2d')!
    const pixels = context.createImageData(900, 900)
    for (let start = 0; start < pixels.data.length; start += 65_536) crypto.getRandomValues(pixels.data.subarray(start, start + 65_536))
    context.putImageData(pixels, 0, 0)
    return canvas.toDataURL('image/jpeg', 0.95)
  })
  const count = Math.ceil(12_000_000 / dataUrl.length)
  project.name = 'Many photos'
  project.assets = Array.from({ length: count }, (_, index) => ({ id: `asset-${index}`, name: `Photo ${index}`, mimeType: 'image/jpeg', width: 900, height: 900, dataUrl }))
  const content = JSON.stringify(project)
  expect(content.length).toBeGreaterThan(12_000_000)

  await page.getByTestId('import-input').setInputFiles({ name: 'photos.json', mimeType: 'application/json', buffer: Buffer.from(content) })
  await expect(page.getByTestId('project-name')).toHaveValue('Many photos')
  await expect(page.getByTestId('save-status')).toHaveText('Saved')
  await page.reload()
  await expect(page.getByTestId('project-name')).toHaveValue('Many photos')
  expect((await readStored(page, 'projects'))!.length).toBeGreaterThan(12_000_000)
})

test('an edit made right before closing the tab is not lost', async ({ context }) => {
  const page = await context.newPage()
  await openEditor(page)
  await page.getByTestId('project-name').fill('Last second')
  await page.getByTestId('project-name').press('Enter')
  await page.close({ runBeforeUnload: true })
  const next = await context.newPage()
  await next.goto('/')
  await expect(next.getByTestId('project-name')).toHaveValue('Last second')
})
