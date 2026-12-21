import { useEffect } from 'react'
import { findToolByShortcut } from '../editor/tools'
import type { LayerPatch } from '../engine/types'
import { saveNow } from '../services/project-session'
import { useCanvasStore } from '../stores/canvas-store'
import { useEditorStore } from '../stores/editor-store'
import { selectLayers, useProjectStore } from '../stores/project-store'
import { useSelectionStore } from '../stores/selection-store'

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

/**
 * Global editor shortcuts. Editing shortcuts are ignored while typing in a
 * field so text input always behaves normally.
 */
export function useKeyboardShortcuts(): void {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey
      const key = event.key.toLowerCase()
      const project = useProjectStore.getState()
      const editor = useEditorStore.getState()

      // Save works everywhere, including inside fields.
      if (mod && key === 's') {
        event.preventDefault()
        void saveNow()
        return
      }
      if (isTypingTarget(event.target)) return

      if (mod && key === 'z') {
        event.preventDefault()
        if (event.shiftKey) project.redo()
        else project.undo()
        return
      }
      if (mod && key === 'y') {
        event.preventDefault()
        project.redo()
        return
      }
      if (mod && key === 'a') {
        event.preventDefault()
        useSelectionStore.getState().setSelection(selectLayers(project).filter((layer) => !layer.locked).map((layer) => layer.id))
        return
      }
      if (mod && (key === '=' || key === '+' || key === '-')) {
        event.preventDefault()
        const canvas = { width: project.project.width, height: project.project.height }
        useCanvasStore.getState().zoomBy(key === '-' ? 1 / 1.25 : 1.25, canvas)
        return
      }
      if (event.shiftKey && event.code === 'Digit1') {
        useCanvasStore.getState().fitToScreen()
        return
      }
      if (mod || event.altKey) return

      if (key === 'escape') {
        if (editor.isPreviewing) editor.stopPreview()
        else if (editor.activeTool !== 'select') editor.setTool('select')
        else useSelectionStore.getState().clearSelection()
        return
      }
      if (key === ' ') {
        event.preventDefault()
        editor.togglePlaying()
        return
      }
      if (editor.isPreviewing) return

      const selectedIds = useSelectionStore.getState().selectedIds
      if ((key === 'delete' || key === 'backspace') && selectedIds.length > 0) {
        event.preventDefault()
        project.removeLayers(selectedIds)
        return
      }
      if (key.startsWith('arrow') && selectedIds.length > 0) {
        event.preventDefault()
        const distance = event.shiftKey ? 10 : 1
        const dx = key === 'arrowleft' ? -distance : key === 'arrowright' ? distance : 0
        const dy = key === 'arrowup' ? -distance : key === 'arrowdown' ? distance : 0
        const layers = selectLayers(project)
        const patches = new Map<string, LayerPatch>()
        for (const layer of layers) {
          if (selectedIds.includes(layer.id) && !layer.locked) patches.set(layer.id, { x: layer.x + dx, y: layer.y + dy })
        }
        project.updateLayers(patches)
        return
      }
      const tool = findToolByShortcut(key)
      if (tool && !event.shiftKey) editor.setTool(tool.id)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])
}
