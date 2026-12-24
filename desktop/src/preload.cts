import type { IpcRendererEvent } from 'electron'
import type { DesktopBridge, DesktopCommand } from './bridge.js' with { 'resolution-mode': 'import' }
import electron = require('electron')

const { contextBridge, ipcRenderer } = electron

// The page gets these few functions and nothing else: no Node.js, no raw IPC.
const bridge: DesktopBridge = {
  openFile: () => ipcRenderer.invoke('file:open'),
  takePendingFile: () => ipcRenderer.invoke('file:take-pending'),
  linkFile: (token, projectId) => ipcRenderer.invoke('file:link', token, projectId),
  saveFile: (projectId, suggestedName, text, saveAs) => ipcRenderer.invoke('file:save', projectId, suggestedName, text, saveAs),
  flushed: () => ipcRenderer.send('app:flushed'),
  getReadyUpdate: () => ipcRenderer.invoke('update:ready'),
  restartToUpdate: () => ipcRenderer.send('update:restart'),
  onCommand: (listener) => {
    const handler = (_event: IpcRendererEvent, command: DesktopCommand) => listener(command)
    ipcRenderer.on('app:command', handler)
    return () => ipcRenderer.off('app:command', handler)
  },
}

contextBridge.exposeInMainWorld('motionstudioDesktop', bridge)
