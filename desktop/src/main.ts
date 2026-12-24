import { existsSync } from 'node:fs'
import { join, normalize } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, session, shell } from 'electron'
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron'
import type { DesktopCommand, OpenResult, SaveResult } from './bridge.js'
import { isProjectPath, PROJECT_EXTENSION, ProjectFiles } from './project-files.js'
import { createWebContentHandler } from './web-content.js'

const ORIGIN = 'app://motionstudio'
const WEBSITE = 'https://motionstudio-9dz.pages.dev'
const FLUSH_TIMEOUT_MS = 4000
const WEB_ROOT = normalize(join(import.meta.dirname, app.isPackaged ? '../web' : '../../dist'))
const FILE_FILTERS = [
  { name: 'MotionStudio project', extensions: [PROJECT_EXTENSION] },
  { name: 'Exported project (JSON)', extensions: ['json'] },
]

// "standard" and "secure" give the page a real origin, so storage, workers and the CSP work as on the website.
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }])

let window: BrowserWindow | null = null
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
  handle('file:save', async (projectId, suggestedName, text, saveAs): Promise<SaveResult> => {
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
    return path ? files.save(projectId, path, text) : { status: 'none' }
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
    backgroundColor: '#13151b',
    title: 'MotionStudio',
    webPreferences: { preload: join(import.meta.dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  })
  created.once('ready-to-show', () => {
    created.maximize()
    created.show()
  })

  // The window only ever shows the bundled app. Links to websites open in the default browser.
  created.webContents.on('will-navigate', (event) => {
    if (!event.url.startsWith(`${ORIGIN}/`)) event.preventDefault()
  })
  created.webContents.setWindowOpenHandler(({ url }) => {
    if (URL.canParse(url) && new URL(url).protocol === 'https:') void shell.openExternal(url)
    return { action: 'deny' }
  })

  // Let the page finish saving before the window goes away.
  let readyToClose = false
  const finish = () => {
    if (readyToClose || created.isDestroyed()) return
    readyToClose = true
    created.close()
  }
  created.webContents.on('render-process-gone', () => {
    readyToClose = true
  })
  const handleFlushed = (event: IpcMainEvent) => {
    if (isTrusted(event)) finish()
  }
  ipcMain.on('app:flushed', handleFlushed)
  created.on('close', (event) => {
    if (readyToClose) return
    event.preventDefault()
    send('flush')
    setTimeout(finish, FLUSH_TIMEOUT_MS)
  })
  created.on('closed', () => {
    ipcMain.off('app:flushed', handleFlushed)
    window = null
  })
  return created
}

async function start(): Promise<void> {
  await app.whenReady()
  protocol.handle('app', createWebContentHandler(WEB_ROOT))
  const allowed = new Set(['clipboard-sanitized-write'])
  session.defaultSession.setPermissionRequestHandler((_contents, permission, callback) => callback(allowed.has(permission)))
  session.defaultSession.setPermissionCheckHandler((_contents, permission) => allowed.has(permission))
  registerIpc(new ProjectFiles(join(app.getPath('userData'), 'project-files.json')))
  Menu.setApplicationMenu(buildMenu())
  window = createWindow()
  await window.loadURL(`${ORIGIN}/`)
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
