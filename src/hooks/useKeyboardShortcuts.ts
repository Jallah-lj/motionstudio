import { useEffect } from 'react'
import { findToolByShortcut } from '../editor/tools'
import { resolveLayerAtFrame } from '../engine/animation'
import type { LayerPatch } from '../engine/types'
import { groupSelection, ungroupSelection } from '../services/grouping'
import { copySelection, cutSelection, duplicateSelection, pasteClipboard, splitSelection } from '../services/clipboard'
import { rippleDeleteSelection } from '../services/clip-editing'
import { copyLook, openPasteLook } from '../services/copy-look'
import { deleteSelection } from '../services/delete-selection'
import { getDesktop } from '../services/desktop'
import { openProjectFile, saveProject, saveProjectAs } from '../services/project-files'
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
        void (event.shiftKey && getDesktop() ? saveProjectAs() : saveProject())
        return
      }
      if (mod && getDesktop() && (key === 'o' || key === 'n')) {
        event.preventDefault()
        if (key === 'o') void openProjectFile()
        else editor.setWelcomeOpen(true)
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
      // By key position: Alt changes the letter on many keyboards.
      if (mod && event.altKey && !editor.isPreviewing && (event.code === 'KeyC' || event.code === 'KeyV')) {
        event.preventDefault()
        if (event.code === 'KeyC') copyLook()
        else openPasteLook()
        return
      }
      if (mod && !editor.isPreviewing && (key === 'c' || key === 'x' || key === 'v' || key === 'd')) {
        event.preventDefault()
        if (key === 'c') copySelection()
        else if (key === 'x') cutSelection()
        else if (key === 'v') pasteClipboard()
        else duplicateSelection()
        return
      }
      if (mod && key === 'g' && !editor.isPreviewing) {
        event.preventDefault()
        if (event.shiftKey) ungroupSelection()
        else groupSelection()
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

      const { selectedIds, selectedKeyframes } = useSelectionStore.getState()
      if ((key === 'delete' || key === 'backspace') && event.shiftKey && selectedKeyframes.length === 0 && rippleDeleteSelection()) {
        event.preventDefault()
        return
      }
      if ((key === 'delete' || key === 'backspace') && deleteSelection()) {
        event.preventDefault()
        return
      }
      if (key === 's' && !event.shiftKey) {
        splitSelection()
        return
      }
      if (key === 'm' && !event.shiftKey) {
        project.toggleMarker(editor.currentFrame)
        return
      }
      if (key === 'l' && !event.shiftKey) {
        editor.setLibraryOpen(!editor.libraryOpen)
        return
      }
      if (key.startsWith('arrow') && selectedIds.length > 0) {
        event.preventDefault()
        const distance = event.shiftKey ? 10 : 1
        const dx = key === 'arrowleft' ? -distance : key === 'arrowright' ? distance : 0
        const dy = key === 'arrowup' ? -distance : key === 'arrowdown' ? distance : 0
        const frame = editor.currentFrame
        const patches = new Map<string, LayerPatch>()
        for (const layer of selectLayers(project)) {
          if (!selectedIds.includes(layer.id) || layer.locked) continue
          const resolved = resolveLayerAtFrame(layer, frame)
          patches.set(layer.id, { x: resolved.x + dx, y: resolved.y + dy })
        }
        project.editLayers(patches, frame, { coalesceKey: 'nudge' })
        return
      }
      if (key === 'i' && !event.shiftKey) {
        document.getElementById('image-import-input')?.click()
        return
      }
      const tool = findToolByShortcut(key)
      if (tool && !event.shiftKey) editor.setTool(tool.id)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])
}
