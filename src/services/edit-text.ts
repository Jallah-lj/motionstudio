import { flushSync } from 'react-dom'
import { DEFAULT_SIZES, DEFAULT_TEXT_SIZE } from '../engine/project-factory'
import { useCanvasStore } from '../stores/canvas-store'
import { useEditorStore } from '../stores/editor-store'
import { useProjectStore } from '../stores/project-store'
import { useSelectionStore } from '../stores/selection-store'
import { clamp } from '../utils/math'
import { computeFitScale } from '../utils/viewport'

/** How much larger new text starts on a canvas that is shown small, as on a phone: enough to read and to tap. */
export const readableSize = (scale: number, canvasWidth: number) => clamp(22 / scale / DEFAULT_TEXT_SIZE, 1, (canvasWidth * 0.86) / DEFAULT_SIZES.text.width)

/** Puts new words in the middle of the picture, ready to type. For phones, where nothing else should stay open over them. */
export function writeText(): void {
  const { project, addLayer, updateLayer } = useProjectStore.getState()
  const enlarge = readableSize(computeFitScale(useCanvasStore.getState().viewport, project), project.width)
  const width = Math.round(DEFAULT_SIZES.text.width * enlarge)
  const height = Math.round(DEFAULT_SIZES.text.height * enlarge)
  const layer = addLayer('text', { x: Math.round((project.width - width) / 2), y: Math.round((project.height - height) / 2), width, height })
  updateLayer(layer.id, { fontSize: Math.round(DEFAULT_TEXT_SIZE * enlarge), align: 'center' }, { mergeWithPrevious: true })
  useSelectionStore.getState().setSelection([layer.id])
  useEditorStore.setState({ activeTool: 'select', libraryOpen: false, rightPanelOpen: false })
  editSelectedText()
}

/** Lets the user type into the selected text: in the properties panel, or in a sheet of its own where that panel is hidden. */
export function editSelectedText(): void {
  const { rightPanelOpen, requestTextFocus, setTextSheetOpen } = useEditorStore.getState()
  if (rightPanelOpen || !window.matchMedia('(max-width: 900px)').matches) requestTextFocus()
  // iPhones only open the keyboard for a field that gets the focus during the tap itself.
  else flushSync(() => setTextSheetOpen(true))
}
