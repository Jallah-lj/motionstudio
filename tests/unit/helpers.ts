import { useCanvasStore } from '../../src/stores/canvas-store'
import { useEditorStore } from '../../src/stores/editor-store'
import { useProjectStore } from '../../src/stores/project-store'
import { useSelectionStore } from '../../src/stores/selection-store'
import { createProject } from '../../src/engine/project-factory'
import type { Project } from '../../src/engine/types'

const initial = {
  project: useProjectStore.getState(),
  selection: useSelectionStore.getState(),
  editor: useEditorStore.getState(),
  canvas: useCanvasStore.getState(),
}

/** Resets every store to a fresh state between tests. */
export function resetStores(): void {
  useProjectStore.setState(initial.project, true)
  useProjectStore.getState().loadProject(createProject(), { saved: true })
  useSelectionStore.setState(initial.selection, true)
  useEditorStore.setState(initial.editor, true)
  useCanvasStore.setState(initial.canvas, true)
}

/** In-memory Web Storage for repository tests. */
export class MemoryStorage implements Storage {
  private data = new Map<string, string>()
  failWrites: false | 'quota' = false
  get length(): number {
    return this.data.size
  }
  clear(): void {
    this.data.clear()
  }
  getItem(key: string): string | null {
    return this.data.get(key) ?? null
  }
  key(index: number): string | null {
    return [...this.data.keys()][index] ?? null
  }
  removeItem(key: string): void {
    this.data.delete(key)
  }
  setItem(key: string, value: string): void {
    if (this.failWrites === 'quota') throw new DOMException('Quota exceeded', 'QuotaExceededError')
    this.data.set(key, String(value))
  }
}

/** Pictures that come with the app are files here; a started project holds them itself. */
export const withEmbedded = (project: Project): Project => ({ ...project, assets: project.assets.map((asset) => ({ ...asset, dataUrl: asset.dataUrl.startsWith('data:') ? asset.dataUrl : 'data:image/webp;base64,AAAA' })) })
