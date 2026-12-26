import { ScanSearch } from 'lucide-react'
import { layerBounds } from '../../engine/geometry'
import type { Layer } from '../../engine/types'
import { computeFitScale } from '../../utils/viewport'
import { Icons } from '../../components/icons'
import { useCanvasStore } from '../../stores/canvas-store'
import { selectCanRedo, selectCanUndo, useProjectStore } from '../../stores/project-store'
import styles from './AnimationCanvas.module.css'
import { GuidesMenu } from './CanvasOverlays'
import { ZOOM_STEP } from './zoom-step'

export function ZoomControls({ scale, selection }: { scale: number; selection: Layer[] }) {
  const width = useProjectStore((state) => state.project.width)
  const height = useProjectStore((state) => state.project.height)
  const fitMode = useCanvasStore((state) => state.fitMode)
  const zoomBy = useCanvasStore((state) => state.zoomBy)
  const setZoom = useCanvasStore((state) => state.setZoom)
  const fitToScreen = useCanvasStore((state) => state.fitToScreen)
  const snapEnabled = useCanvasStore((state) => state.snapEnabled)
  const toggleSnap = useCanvasStore((state) => state.toggleSnap)
  const onionSkin = useCanvasStore((state) => state.onionSkin)
  const toggleOnionSkin = useCanvasStore((state) => state.toggleOnionSkin)
  const canvas = { width, height }
  const focusSelection = () => {
    const boxes = selection.map(layerBounds)
    const left = Math.min(...boxes.map((box) => box.x))
    const top = Math.min(...boxes.map((box) => box.y))
    const right = Math.max(...boxes.map((box) => box.x + box.width))
    const bottom = Math.max(...boxes.map((box) => box.y + box.height))
    const zoom = computeFitScale(useCanvasStore.getState().viewport, { width: right - left, height: bottom - top })
    useCanvasStore.setState({ fitMode: false, zoom, pan: { x: (width - left - right) * zoom / 2, y: (height - top - bottom) * zoom / 2 } })
  }

  return (
    <>
    <CanvasHistory />
    <div className={styles.zoomControls} role="group" aria-label="View">
      <button
        type="button"
        className={`${styles.zoomButton} ${styles.inMore}`}
        data-active={snapEnabled || undefined}
        aria-pressed={snapEnabled}
        onClick={toggleSnap}
        aria-label="Snapping"
        title={`Snapping ${snapEnabled ? 'on' : 'off'} (hold Alt while dragging to bypass)`}
        data-testid="snap-toggle"
      >
        <Icons.Magnet />
      </button>
      <button
        type="button"
        className={`${styles.zoomButton} ${styles.inMore}`}
        data-active={onionSkin || undefined}
        aria-pressed={onionSkin}
        onClick={toggleOnionSkin}
        aria-label="Ghost frames"
        title={`Ghost frames ${onionSkin ? 'on' : 'off'}: show animated objects just before and after the playhead`}
        data-testid="onion-toggle"
      >
        <Icons.Onion />
      </button>
      <GuidesMenu className={`${styles.zoomButton} ${styles.inMore}`} />
      {selection.length > 0 && (
        <button type="button" className={styles.zoomButton} onClick={focusSelection} aria-label="Zoom to selection" title="Zoom to selection" data-testid="zoom-selection">
          <ScanSearch size={16} /><span className={styles.phoneName}>Zoom</span>
        </button>
      )}
      <span className={styles.zoomDivider} />
      <button type="button" className={`${styles.zoomButton} ${styles.inMore}`} onClick={() => zoomBy(1 / ZOOM_STEP, canvas)} aria-label="Zoom out" title="Zoom out (Ctrl + -)">
        <Icons.Minus />
      </button>
      <button
        type="button"
        className={styles.zoomValue}
        onClick={() => setZoom(1, canvas)}
        title="Reset to 100%"
        data-testid="zoom-value"
      >
        {Math.round(scale * 100)}%
      </button>
      <button type="button" className={`${styles.zoomButton} ${styles.inMore}`} onClick={() => zoomBy(ZOOM_STEP, canvas)} aria-label="Zoom in" title="Zoom in (Ctrl + +)">
        <Icons.Plus />
      </button>
      <span className={styles.zoomDivider} />
      <button
        type="button"
        className={styles.zoomButton}
        data-active={fitMode || undefined}
        onClick={fitToScreen}
        aria-label="Fit to screen"
        title="Fit to screen (Shift + 1)"
      >
        <Icons.Fit />
        <span className={styles.phoneName}>Fit</span>
      </button>
    </div>
    </>
  )
}

/** Undo and redo within reach of the thumb, on screens where the top bar has no room for them. */
function CanvasHistory() {
  const canUndo = useProjectStore(selectCanUndo)
  const canRedo = useProjectStore(selectCanRedo)
  const undo = useProjectStore((state) => state.undo)
  const redo = useProjectStore((state) => state.redo)
  return (
    <div className={`${styles.zoomControls} ${styles.history}`} role="group" aria-label="History">
      <button type="button" className={styles.zoomButton} onClick={undo} disabled={!canUndo} aria-label="Undo" data-testid="canvas-undo">
        <Icons.Undo />
        <span className={styles.phoneName}>Undo</span>
      </button>
      <button type="button" className={styles.zoomButton} onClick={redo} disabled={!canRedo} aria-label="Redo" data-testid="canvas-redo">
        <Icons.Redo />
        <span className={styles.phoneName}>Redo</span>
      </button>
    </div>
  )
}
