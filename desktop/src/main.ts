import { existsSync } from 'node:fs'
import { join, normalize } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, protocol, session, shell } from 'electron'
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron'
import type { DesktopCommand, OpenResult, StartSaveResult } from './bridge.js'
import { isProjectPath, PROJECT_EXTENSION, ProjectFiles } from './project-files.js'
import { FROM_STORE, Updates } from './updates.js'
import { createWebContentHandler } from './web-content.js'

const ORIGIN = 'app://motionstudio'
const WEBSITE = 'https://motionstudioapp.com'
const FLUSH_TIMEOUT_MS = 4000
const WEB_ROOT = normalize(join(import.meta.dirname, app.isPackaged ? '../web' : '../../dist'))
/** Files the user opened are readable by the page under this path, by token. */
const OPENED_FILES = '/opened-files/'
const FILE_FILTERS = [
  { name: 'MotionStudio project', extensions: [PROJECT_EXTENSION] },
  { name: 'Exported project (JSON)', extensions: ['json'] },
]

// "standard" and "secure" give the page a real origin, so storage, workers and the CSP work as on the website.
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }])

const updates = new Updates()
let window: BrowserWindow | null = null
/** Set once the page has saved (or can't), so closing no longer needs to wait. */
let readyToClose = false
let pendingPath: string | null = findProjectArgument(process.argv)

function findProjectArgument(argv: string[]): string | null {
  return argv.slice(1).find((argument) => !argument.startsWith('-') && isProjectPath(argument) && existsSync(argument)) ?? null
}

function send(command: DesktopCommand): void {
  window?.webContents.send('app:command', command)
}

/** Only the app's own top-level page may use the bridge. */
function isTrusted(event: IpcMainEvent | IpcMainInvokeEvent): boolean {
  const frame = event.senderFrame
  return window !== null && event.sender === window.webContents && frame === window.webContents.mainFrame && frame.url.startsWith(`${ORIGIN}/`)
}

/** Lets the page finish saving; gives up after a few seconds so a stuck page can't block closing. */
function flushPage(): Promise<void> {
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer)
      ipcMain.off('app:flushed', handleFlushed)
      resolve()
    }
    const handleFlushed = (event: IpcMainEvent) => {
      if (isTrusted(event)) finish()
    }
    const timer = setTimeout(finish, FLUSH_TIMEOUT_MS)
    ipcMain.on('app:flushed', handleFlushed)
    send('flush')
  })
}

async function restartToUpdate(): Promise<void> {
  if (!updates.readyVersion()) return
  await flushPage()
  readyToClose = true
  updates.install()
}

/** Help > Check for updates: unlike the background check, always answers. */
async function checkForUpdates(): Promise<void> {
  const result = await updates.check()
  if (!window) return
  if (result.status === 'ready') {
    const { response } = await dialog.showMessageBox(window, {
      message: `MotionStudio ${result.version} is ready to install`,
      detail: 'Your work is saved first. The app then closes and reopens by itself, which can take a minute. Please don’t open it yourself in the meantime.',
      buttons: ['Restart now', 'Later'],
      cancelId: 1,
    })
    if (response === 0) await restartToUpdate()
    return
  }
  const messages = {
    latest: { message: `You have the latest version (${app.getVersion()})`, detail: '' },
    downloading: { message: 'A new version is downloading', detail: 'Keep working. A “Restart to update” button appears when it is ready.' },
    unavailable: { message: 'Could not check for updates', detail: 'Check your internet connection and try again.' },
  }
  await dialog.showMessageBox(window, messages[result.status])
}

function registerIpc(files: ProjectFiles): void {
  const handle = (channel: string, handler: (...args: unknown[]) => Promise<unknown>) =>
    ipcMain.handle(channel, (event, ...args: unknown[]) => {
      if (!isTrusted(event)) throw new Error('Not allowed')
      return handler(...args)
    })

  handle('file:open', async (): Promise<OpenResult> => {
    if (!window) return { status: 'none' }
    const { canceled, filePaths } = await dialog.showOpenDialog(window, { title: 'Open project', properties: ['openFile'], filters: FILE_FILTERS })
    return canceled || !filePaths[0] ? { status: 'none' } : files.open(filePaths[0])
  })
  handle('file:take-pending', async (): Promise<OpenResult> => {
    const path = pendingPath
    pendingPath = null
    return path ? files.open(path) : { status: 'none' }
  })
  handle('file:link', (token, projectId) => files.link(token, projectId))
  handle('update:ready', async () => updates.readyVersion())
  ipcMain.on('update:restart', (event) => {
    if (isTrusted(event)) void restartToUpdate()
  })
  handle('file:write-chunk', (token, data) => files.writeChunk(token, data))
  handle('file:finish-save', (token) => files.finishSave(token))
  handle('file:cancel-save', (token) => files.cancelSave(token))
  handle('file:start-save', async (projectId, suggestedName, saveAs): Promise<StartSaveResult> => {
    if (!window) return { status: 'none' }
    let path = typeof projectId === 'string' ? await files.pathOf(projectId) : null
    if (saveAs === true) {
      const name = String(suggestedName).replace(/[<>:"/\\|?*]/g, '-').slice(0, 100) || 'Project'
      const result = await dialog.showSaveDialog(window, {
        title: 'Save project as',
        defaultPath: path ?? join(app.getPath('documents'), `${name}.${PROJECT_EXTENSION}`),
        filters: FILE_FILTERS,
      })
      if (result.canceled || !result.filePath) return { status: 'none' }
      path = isProjectPath(result.filePath) ? result.filePath : `${result.filePath}.${PROJECT_EXTENSION}`
    }
    return path ? files.startSave(projectId, path) : { status: 'none' }
  })
}

function buildMenu(): Menu {
  // The page handles these shortcuts itself (they depend on focus), so the menu only displays them.
  const command = (label: string, accelerator: string, name: DesktopCommand) => ({ label, accelerator, registerAccelerator: false, click: () => send(name) })
  return Menu.buildFromTemplate([
    {
      label: '&File',
      submenu: [
        command('&New project…', 'Ctrl+N', 'new'),
        command('&Open…', 'Ctrl+O', 'open'),
        { type: 'separator' },
        command('&Save', 'Ctrl+S', 'save'),
        command('Save &as…', 'Ctrl+Shift+S', 'saveAs'),
        { type: 'separator' },
        { role: 'quit', label: 'E&xit' },
      ],
    },
    { label: '&View', submenu: [{ role: 'togglefullscreen', label: '&Full screen' }] },
    {
      label: '&Help',
      submenu: [
        { label: 'MotionStudio &website', click: () => void shell.openExternal(WEBSITE) },
        ...(FROM_STORE ? [] : [{ label: '&Check for updates…', click: () => void checkForUpdates() }]),
        { role: 'about', label: '&About MotionStudio' },
      ],
    },
  ])
}

function createWindow(): BrowserWindow {
  const created = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 480,
    minHeight: 480,
    show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0a0a0a' : '#f5f5f5',
    title: 'MotionStudio',
    webPreferences: { preload: join(import.meta.dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  })
  created.once('ready-to-show', () => {
    created.maximize()
    created.show()
  })

  // The page's own title is written for search engines.
  created.on('page-title-updated', (event) => event.preventDefault())

  // The window only ever shows the bundled app. Links to websites open in the default browser.
  created.webContents.on('will-navigate', (event) => {
    if (!event.url.startsWith(`${ORIGIN}/`)) event.preventDefault()
  })
  created.webContents.setWindowOpenHandler(({ url }) => {
    if (URL.canParse(url) && new URL(url).protocol === 'https:') void shell.openExternal(url)
    return { action: 'deny' }
  })

  created.webContents.on('render-process-gone', () => {
    readyToClose = true
  })
  created.on('close', (event) => {
    if (readyToClose) return
    event.preventDefault()
    void flushPage().then(() => {
      readyToClose = true
      if (!created.isDestroyed()) created.close()
    })
  })
  created.on('closed', () => {
    window = null
  })
  return created
}

async function start(): Promise<void> {
  await app.whenReady()
  const files = new ProjectFiles(join(app.getPath('userData'), 'project-files.json'), `${ORIGIN}${OPENED_FILES}`)
  const serveWebContent = createWebContentHandler(WEB_ROOT)
  protocol.handle('app', (request) => {
    const { pathname } = new URL(request.url)
    return pathname.startsWith(OPENED_FILES) ? files.serve(pathname.slice(OPENED_FILES.length)) : serveWebContent(request)
  })
  const allowed = new Set(['clipboard-sanitized-write'])
  // The microphone and the camera are for recordings people start themselves, in our own pages only.
  session.defaultSession.setPermissionRequestHandler((_contents, permission, callback, details) => {
    const voice = permission === 'media' && 'mediaTypes' in details && details.mediaTypes !== undefined && details.mediaTypes.length > 0
    callback(allowed.has(permission) || (voice && details.requestingUrl.startsWith(`${ORIGIN}/`)))
  })
  session.defaultSession.setPermissionCheckHandler((_contents, permission, origin, details) => allowed.has(permission) || (permission === 'media' && (details.mediaType === 'audio' || details.mediaType === 'video') && origin.replace(/\/$/, '') === ORIGIN))
  registerIpc(files)
  Menu.setApplicationMenu(buildMenu())
  window = createWindow()
  await window.loadURL(`${ORIGIN}/`)
  updates.start(() => send('updateReady'))
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', (_event, argv) => {
    if (!window) return
    if (window.isMinimized()) window.restore()
    window.focus()
    pendingPath = findProjectArgument(argv) ?? pendingPath
    if (pendingPath) send('openPending')
  })
  app.on('window-all-closed', () => app.quit())
  // Not awaited: Electron only becomes ready after this module has finished loading.
  start().catch((error: unknown) => {
    console.error('MotionStudio could not start', error)
    dialog.showErrorBox('MotionStudio could not start', 'Please reinstall the app and try again.')
    app.exit(1)
  })
}
