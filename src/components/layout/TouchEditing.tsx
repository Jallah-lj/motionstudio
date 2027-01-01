import { useEffect, useLayoutEffect, useRef } from 'react'
import { isClip } from '../../engine/ripple-operations'
import { LIMITS } from '../../engine/types'
import type { TextLayer } from '../../engine/types'
import { duplicateSelection, splitSelection } from '../../services/clipboard'
import { rippleDeleteSelection } from '../../services/clip-editing'
import { deleteSelection } from '../../services/delete-selection'
import { editSelectedText } from '../../services/edit-text'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, selectLayers, useProjectStore } from '../../stores/project-store'
import { useSelectionStore } from '../../stores/selection-store'
import { Icons } from '../icons'
import styles from './TouchEditing.module.css'

/** The one selected text layer that can be typed into, if any. */
function useEditableText(): TextLayer | null {
  const selectedIds = useSelectionStore((state) => state.selectedIds)
  const layer = useProjectStore((state) => (selectedIds.length === 1 ? selectLayers(state).find(({ id }) => id === selectedIds[0]) : undefined))
  return layer?.type === 'text' && !layer.captions && !layer.locked ? layer : null
}

/** What can be done with the selection, for people without a keyboard. Hidden by CSS where there is one. */
export function SelectionBar() {
  const selectedIds = useSelectionStore((state) => state.selectedIds)
  const audioId = useSelectionStore((state) => state.selectedAudioId)
  const keyframes = useSelectionStore((state) => state.selectedKeyframes.length)
  const previewing = useEditorStore((state) => state.isPreviewing)
  const panelOpen = useEditorStore((state) => state.rightPanelOpen)
  const togglePanel = useEditorStore((state) => state.toggleRightPanel)
  const text = useEditableText()
  const joinable = useProjectStore((state) => {
    const clips = selectLayers(state).filter((layer) => isClip(layer, state.project))
    return clips.length > 1 && clips.some(({ id }) => selectedIds.includes(id))
  })
  const fades = useProjectStore((state) => {
    const clip = selectActiveScene(state).audio.find(({ id }) => id === audioId)
    return clip !== undefined && (clip.fadeIn > 0 || clip.fadeOut > 0)
  })
  if (previewing || (selectedIds.length === 0 && !audioId && keyframes === 0)) return null
  return (
    <div className={styles.bar} role="toolbar" aria-label="Selection" data-panel={panelOpen || undefined} data-testid="selection-bar">
      <button type="button" onClick={() => useSelectionStore.getState().clearSelection()} data-testid="selection-done">
        <Icons.Check />
        Done
      </button>
      {text && (
        <button type="button" onClick={editSelectedText} data-testid="selection-edit-text">
          <Icons.Text />
          Edit text
        </button>
      )}
      {selectedIds.length > 0 && (
        <button type="button" onClick={() => useEditorStore.getState().openLibrary('transitions')} data-testid="selection-transitions">
          <Icons.Transition />
          Transitions
        </button>
      )}
      {!panelOpen && (
        <button type="button" onClick={togglePanel} data-opens="adjust" data-testid="selection-adjust">
          <Icons.Adjust />
          Adjust
        </button>
      )}
      {audioId && (
        <>
          <button type="button" onClick={() => useEditorStore.getState().changeSound(audioId)} data-testid="selection-change-sound">
            <Icons.Change />
            Change
          </button>
          <button type="button" onClick={splitSelection} data-testid="selection-split-sound">
            <Icons.Scissors />
            Split
          </button>
          <button type="button" aria-pressed={fades} onClick={() => useProjectStore.getState().updateAudioClip(audioId, fades ? { fadeIn: 0, fadeOut: 0 } : { fadeIn: 1, fadeOut: 2 })} data-testid="selection-fade">
            <Icons.Transition />
            Fade
          </button>
        </>
      )}
      <button type="button" onClick={() => duplicateSelection()} data-testid="selection-duplicate">
        <Icons.Duplicate />
        Duplicate
      </button>
      {joinable && (
        <button type="button" className={styles.delete} aria-label="Delete and close the gap" onClick={rippleDeleteSelection} data-testid="selection-ripple-delete">
          <Icons.RippleDelete />
          Cut out
        </button>
      )}
      <button type="button" className={styles.delete} onClick={deleteSelection} data-testid="selection-delete">
        <Icons.Trash />
        Delete
      </button>
    </div>
  )
}

/** A text field at the top of the screen, where the phone's keyboard can't cover it. */
export function TextSheet() {
  const open = useEditorStore((state) => state.textSheetOpen)
  const setOpen = useEditorStore((state) => state.setTextSheetOpen)
  const text = useEditableText()
  // Deleted, or something else was selected.
  const orphaned = open && !text
  useEffect(() => {
    if (orphaned) setOpen(false)
  }, [orphaned, setOpen])
  return open && text ? <TextField key={text.id} layer={text} onClose={() => setOpen(false)} /> : null
}

function TextField({ layer, onClose }: { layer: TextLayer; onClose: () => void }) {
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    fieldRef.current?.focus()
    fieldRef.current?.select()
  }, [])
  const finish = () => {
    // An empty text can't be seen or tapped any more.
    if (layer.text.trim() === '') useProjectStore.getState().removeLayers([layer.id])
    onClose()
  }
  return (
    <div className={styles.sheet} role="dialog" aria-label="Edit text" data-testid="text-sheet">
      <textarea
        ref={fieldRef}
        value={layer.text}
        maxLength={LIMITS.textLength}
        rows={2}
        aria-label="Text content"
        placeholder="Type your text"
        data-testid="text-sheet-field"
        onChange={(event) => useProjectStore.getState().editLayers(new Map([[layer.id, { text: event.target.value }]]), useEditorStore.getState().currentFrame, { coalesceKey: `text-${layer.id}` })}
        onKeyDown={(event) => {
          if (event.key === 'Escape') finish()
        }}
      />
      <button type="button" onClick={finish} data-testid="text-sheet-done">
        Done
      </button>
    </div>
  )
}
