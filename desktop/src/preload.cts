import type { IpcRendererEvent } from 'electron'
import type { DesktopBridge, DesktopCommand } from './bridge.js' with { 'resolution-mode': 'import' }
import electron = require('electron')

const { contextBridge, ipcRenderer } = electron

// The page gets these few functions and nothing else: no Node.js, no raw IPC.
const bridge: DesktopBridge = {
  openFile: () => ipcRenderer.invoke('file:open'),
  takePendingFile: () => ipcRenderer.invoke('file:take-pending'),
  linkFile: (token, projectId) => ipcRenderer.invoke('file:link', token, projectId),
  startSave: (projectId, suggestedName, saveAs) => ipcRenderer.invoke('file:start-save', projectId, suggestedName, saveAs),
  writeChunk: (token, data) => ipcRenderer.invoke('file:write-chunk', token, data),
  finishSave: (token) => ipcRenderer.invoke('file:finish-save', token),
  cancelSave: (token) => ipcRenderer.invoke('file:cancel-save', token),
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
