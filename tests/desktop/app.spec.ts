import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { _electron, expect, test as base } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import { createObject } from '../e2e/helpers'

const ELECTRON = resolve('desktop/node_modules/electron/dist/electron.exe')

type Launch = (...args: string[]) => Promise<{ app: ElectronApplication; page: Page }>

/** Each test gets its own profile folder, so it never sees or changes the real app's projects. */
const test = base.extend<{ launch: Launch }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright requires a destructured first argument
  launch: async ({}, provide, testInfo) => {
    const running: ElectronApplication[] = []
    await provide(async (...args) => {
      const app = await _electron.launch({ executablePath: ELECTRON, args: ['desktop', `--user-data-dir=${testInfo.outputPath('profile')}`, ...args] })
      running.push(app)
      const page = await app.firstWindow()
      await expect(page.getByTestId('editor')).toBeVisible({ timeout: 20_000 })
      return { app, page }
    })
    await Promise.all(running.map((app) => app.close().catch(() => undefined)))
  },
})

const choose = (app: ElectronApplication, filePath: string) =>
  app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
  }, filePath)

async function rename(page: Page, name: string) {
  await page.getByTestId('project-name').fill(name)
  await page.getByTestId('project-name').press('Enter')
}
const nameIn = async (path: string) => (JSON.parse(await readFile(path, 'utf8')) as { name: string }).name

test('saves to a chosen file, keeps writing it, and reopens it without duplicates', async ({ launch }, testInfo) => {
  const file = testInfo.outputPath('My film.motionstudio')
  const { app, page } = await launch()
  await page.getByTestId('template-title-reveal').click()
  await choose(app, file)
  await page.keyboard.press('Control+Shift+S')
  await expect(page.getByText('Saved to My film.motionstudio.')).toBeVisible()
  expect(await nameIn(file)).toBe('Title reveal')

  await rename(page, 'Second cut')
  await page.keyboard.press('Control+S')
  await expect.poll(() => nameIn(file)).toBe('Second cut')

  // Autosaved in the app, but not yet written to the file.
  await rename(page, 'Third cut')
  await expect(page.getByTestId('save-status')).toHaveText('Saved')
  await page.keyboard.press('Control+N')
  await page.getByTestId('template-blank').click()
  await expect(page.getByTestId('project-name')).toHaveValue('Untitled Project')
  await page.keyboard.press('Control+O')
  await expect(page.getByTestId('project-name')).toHaveValue('Third cut')
  await expect(page.getByText('Opened with your latest edits')).toBeVisible()
  expect(await nameIn(file)).toBe('Second cut')
  await expect(page.getByTestId('layer-count')).toHaveText('3')
  await page.getByTestId('project-menu').click()
  await expect(page.getByRole('menuitem', { name: 'Third cut' })).toHaveCount(1)
})

test('opens the file it is started with and reports damaged files', async ({ launch }, testInfo) => {
  const file = testInfo.outputPath('film.motionstudio')
  const first = await launch()
  await first.page.getByTestId('template-logo-intro').click()
  await choose(first.app, file)
  await first.page.keyboard.press('Control+Shift+S')
  await expect.poll(() => nameIn(file).catch(() => '')).toBe('Logo intro')
  const changed = { ...(JSON.parse(await readFile(file, 'utf8')) as object), name: 'Edited elsewhere', updatedAt: new Date(Date.now() + 60_000).toISOString() }
  await first.app.close()
  await writeFile(file, JSON.stringify(changed))

  const second = await launch(file)
  await expect(second.page.getByTestId('project-name')).toHaveValue('Edited elsewhere')
  const damaged = testInfo.outputPath('damaged.motionstudio')
  await writeFile(damaged, '{"name":')
  await choose(second.app, damaged)
  await second.page.keyboard.press('Control+O')
  await expect(second.page.getByText('Project data is not valid JSON.')).toBeVisible()
  await expect(second.page.getByTestId('project-name')).toHaveValue('Edited elsewhere')
})

test('keeps an edit made right before the window is closed', async ({ launch }) => {
  const first = await launch()
  await first.page.getByTestId('template-blank').click()
  await rename(first.page, 'Last second')
  const exited = new Promise<void>((done) => first.app.once('close', () => done()))
  await first.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
  await exited
  const second = await launch()
  await expect(second.page.getByTestId('project-name')).toHaveValue('Last second')
})

test('exports an MP4 with the built-in encoder', async ({ launch }, testInfo) => {
  const { app, page } = await launch()
  await page.getByTestId('template-bouncing-dots').click()
  const target = testInfo.outputPath('dots.mp4')
  await app.evaluate(({ session }, path) => session.defaultSession.on('will-download', (_event: unknown, item: { setSavePath: (path: string) => void }) => item.setSavePath(path)), target)
  await page.getByTestId('export-open').click()
  await page.getByTestId('export-start').click()
  await expect.poll(async () => (await readFile(target).catch(() => Buffer.alloc(0))).subarray(4, 8).toString(), { timeout: 40_000 }).toBe('ftyp')
})

test('offers a downloaded update and restarts only after confirming', async ({ launch }) => {
  const { app, page } = await launch()
  await page.getByTestId('template-blank').click()
  await expect(page.getByTestId('restart-to-update')).toHaveCount(0)
  // Stand in for the updater, which only runs in an installed app.
  await app.evaluate(({ ipcMain, BrowserWindow }) => {
    ipcMain.removeHandler('update:ready')
    ipcMain.handle('update:ready', () => '9.9.9')
    BrowserWindow.getAllWindows()[0].webContents.send('app:command', 'updateReady')
  })
  await expect(page.getByTestId('restart-to-update')).toHaveAttribute('title', /MotionStudio 9\.9\.9/)
  const asked = app.evaluate(({ ipcMain }) => new Promise<boolean>((done) => ipcMain.once('update:restart', () => done(true))))
  await page.getByTestId('restart-to-update').click()
  await expect(page.getByTestId('update-dialog')).toContainText('reopens by itself')
  await page.getByTestId('confirm-update').click()
  expect(await asked).toBe(true)
})

test('keeps the page isolated from the computer', async ({ launch }) => {
  const { app, page } = await launch()
  await expect(page.getByTestId('download-windows')).toHaveCount(0)
  await page.getByTestId('template-blank').click()
  await createObject(page, 'rectangle', 640, 360)
  await expect(page.getByTestId('layer-count')).toHaveText('1')
  const result = await page.evaluate(async () => {
    const status = async (path: string) => (await fetch(path).catch(() => null))?.status ?? 'blocked'
    return {
      node: typeof (window as unknown as Record<string, unknown>).require + typeof (window as unknown as Record<string, unknown>).process,
      csp: (await fetch('/')).headers.get('content-security-policy'),
      traversal: await Promise.all(['/..%2f..%2fpackage.json', '/%2e%2e%5cpackage.json', '/missing.js'].map(status)),
      popup: window.open('file:///C:/Windows/win.ini') === null,
    }
  })
  expect(result.node).toBe('undefinedundefined')
  expect(result.csp).toContain("script-src 'self'")
  expect(result.traversal).toEqual([404, 404, 404])
  expect(result.popup).toBe(true)
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1)
  await page.getByTestId('sign-in').click()
  await expect(page.getByTestId('auth-google')).toHaveCount(0)
  await expect(page.getByTestId('auth-dialog')).toContainText('Signed up with Google?')
})
