import { appendFile, readFile, rm, stat, truncate, writeFile } from 'node:fs/promises'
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
  await page.getByTestId('template-burning-title').click()
  // Shortcuts are off while the start screen is open.
  await expect(page.getByTestId('project-name')).toHaveValue('Burning title')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await choose(app, file)
  await page.keyboard.press('Control+Shift+S')
  await expect(page.getByText('Saved to My film.motionstudio.')).toBeVisible()
  expect(await nameIn(file)).toBe('Burning title')

  await rename(page, 'Second cut')
  await page.keyboard.press('Control+S')
  await expect.poll(() => nameIn(file)).toBe('Second cut')

  // Autosaved in the app, but not yet written to the file.
  await rename(page, 'Third cut')
  await expect(page.getByTestId('save-status')).toHaveText('Saved')
  await page.keyboard.press('Control+N')
  await page.getByTestId('template-blank').click()
  await expect(page.getByTestId('project-name')).toHaveValue('Untitled Project')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.press('Control+O')
  await expect(page.getByTestId('project-name')).toHaveValue('Third cut')
  await expect(page.getByText('Opened with your latest edits')).toBeVisible()
  expect(await nameIn(file)).toBe('Second cut')
  await expect(page.getByTestId('layer-count')).toHaveText('39')
  await page.getByTestId('project-menu').click()
  await expect(page.getByRole('menuitem', { name: 'Third cut' })).toHaveCount(1)
})

test('opens the file it is started with and reports damaged files', async ({ launch }, testInfo) => {
  const file = testInfo.outputPath('film.motionstudio')
  const first = await launch()
  await first.page.getByTestId('template-neon-sign').click()
  await expect(first.page.getByTestId('project-name')).toHaveValue('Neon sign')
  await expect(first.page.getByRole('dialog')).toHaveCount(0)
  await choose(first.app, file)
  await first.page.keyboard.press('Control+Shift+S')
  await expect.poll(() => nameIn(file).catch(() => '')).toBe('Neon sign')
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
  test.slow()
  const { app, page } = await launch()
  await page.getByTestId('template-burning-title').click()
  const target = testInfo.outputPath('fire.mp4')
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
  await expect(page.getByTestId('windows-store')).toHaveCount(0)
  await expect(page.getByTestId('download-windows')).toHaveCount(0)
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle())).toBe('MotionStudio')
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

/** Megabytes. Above 512, the project no longer fits in one JavaScript string, which used to be the limit. */
const HUGE_MB = Number(process.env.HUGE_MB ?? 600)

test('saves, closes and reopens a project far larger than the cloud allows', async ({ launch }, testInfo) => {
  test.setTimeout(240_000)
  const first = await launch()
  await first.page.getByTestId('template-blank').click()
  await expect(first.page.getByRole('dialog')).toHaveCount(0)
  // A real, playable clip, made huge with an empty block at the end, which players skip.
  const record = () => first.page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const context = canvas.getContext('2d')!
    const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: 'video/mp4' })
    const parts: Blob[] = []
    recorder.ondataavailable = (event) => parts.push(event.data)
    const stopped = new Promise((done) => (recorder.onstop = done))
    recorder.start()
    const begin = performance.now()
    while (performance.now() - begin < 1500) {
      context.fillStyle = `hsl(${performance.now() / 5}, 90%, 50%)`
      context.fillRect(0, 0, 320, 180)
      await new Promise(requestAnimationFrame)
    }
    recorder.stop()
    await stopped
    return [...new Uint8Array(await new Blob(parts).arrayBuffer())]
  })
  // A window hidden behind another one may record nothing.
  let clip: number[] = []
  await expect.poll(async () => (clip = await record()).length, { timeout: 30_000 }).toBeGreaterThan(1000)
  const source = testInfo.outputPath('huge.mp4')
  await writeFile(source, Buffer.from(clip))
  const padding = Buffer.alloc(16)
  const free = HUGE_MB * 1024 * 1024
  padding.writeUInt32BE(1, 0)
  padding.write('free', 4)
  padding.writeBigUInt64BE(BigInt(free), 8)
  await appendFile(source, padding)
  await truncate(source, clip.length + free)

  const file = testInfo.outputPath('Huge film.motionstudio')
  await first.page.getByTestId('image-input').setInputFiles(source)
  await expect(first.page.getByTestId('prop-video-info')).toContainText('320 × 180', { timeout: 90_000 })
  await expect(first.page.getByTestId('save-status')).toHaveText('Saved', { timeout: 30_000 })
  await choose(first.app, file)
  await first.page.keyboard.press('Control+Shift+S')
  await expect(first.page.getByText('Saved to Huge film.motionstudio.')).toBeVisible({ timeout: 90_000 })
  expect((await stat(file)).size).toBeGreaterThan(free)
  // Never read into memory as a whole.
  const memory = await first.app.evaluate(({ app }) => Math.max(...app.getAppMetrics().map((process: { memory: { workingSetSize: number } }) => process.memory.workingSetSize)))
  expect(memory / 1024).toBeLessThan(1500)
  await first.app.close()

  // As on another computer: nothing but the file.
  await rm(testInfo.outputPath('profile'), { recursive: true, maxRetries: 10, retryDelay: 300 })
  const second = await launch(file)
  await expect(second.page.getByTestId('layer-bar')).toHaveCount(1, { timeout: 90_000 })
  const middle = `(() => { const c = document.querySelector('[data-testid=canvas-container] canvas'); const x = c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data; return Math.max(x[0], x[1], x[2]) - Math.min(x[0], x[1], x[2]) })()`
  await expect.poll(() => second.page.evaluate(middle), { timeout: 20_000 }).toBeGreaterThan(80)
  await second.app.close()
  await Promise.all([rm(source), rm(file), rm(testInfo.outputPath('profile'), { recursive: true, maxRetries: 10, retryDelay: 300 })])
})

test('Motion AI edits without signing in, and undoes it', async ({ launch }, testInfo) => {
  const { page } = await launch()
  await page.getByTestId('template-blank').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByTestId('motion-toggle').click()
  const panel = page.getByTestId('motion-panel')
  const box = page.getByLabel('Ask Motion AI')
  await box.fill('add a title saying Karibu')
  await box.press('Enter')
  await expect(panel).toContainText('Add the title “Karibu”')
  await page.screenshot({ path: testInfo.outputPath('motion-ai.png') })
  await page.getByTestId('motion-apply').click()
  await expect(panel).toContainText('it’s in your project')
  await box.fill('make the title bigger')
  await box.press('Enter')
  await expect(panel).toContainText('Make the text larger')
  await panel.getByRole('button', { name: 'Discard' }).click()
  // The panel stands where the layers are listed.
  await panel.getByRole('button', { name: 'Close Motion AI' }).click()
  await expect(page.getByTestId('layer-count')).toHaveText('1')
  await page.getByTestId('undo').click()
  await expect(page.getByTestId('layer-count')).toHaveText('0')
})

test('makes a pro edit from photos without the internet', async ({ launch }, testInfo) => {
  const { app, page } = await launch()
  await app.evaluate(({ session }) => session.defaultSession.enableNetworkEmulation({ offline: true }))
  await expect(page.getByTestId('pro-edits-all')).toHaveText('See all 73')
  await page.getByTestId('pro-edit-up-in-flames').click()
  await expect(page.getByTestId('auto-edit-style-up-in-flames').locator('canvas').first()).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('styles.png') })
  await page.getByTestId('auto-edit-files').setInputFiles(['perfume-noir', 'serum-emerald', 'collection'].map((name) => resolve(`src/assets/samples/${name}.webp`)))
  await expect(page.getByTestId('auto-edit-item')).toHaveCount(3)
  await page.getByTestId('auto-edit-title').fill('New scent')
  await page.getByTestId('auto-edit-make').click()
  await expect(page.getByTestId('auto-edit-dialog')).toHaveCount(0, { timeout: 15_000 })
  await expect(page.getByTestId('project-name')).toHaveValue('New scent')
  await page.waitForTimeout(1000)
  await page.screenshot({ path: testInfo.outputPath('made.png') })
})
