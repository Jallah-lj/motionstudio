import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icons } from '../../components/icons'
import { Modal } from '../../components/ui/Modal'
import dialog from '../../components/layout/Dialogs.module.css'
import type { ImageAsset } from '../../engine/types'
import { EdgeBrush } from '../../services/cutout/edge-brush'
import type { BrushMode, ShapeAction } from '../../services/cutout/edge-brush'
import { findEdges } from '../../services/cutout/outline'
import type { EdgeMap } from '../../services/cutout/outline'
import { encodePicture } from '../../services/image-import'
import { loadPicture } from '../../services/load-picture'
import { useEditorStore } from '../../stores/editor-store'
import { useProjectStore } from '../../stores/project-store'
import { CutStage } from './CutStage'
import type { CutStageHandle, StagePoint } from './CutStage'
import { PENCIL_CURSOR, PencilPath } from './PencilLines'
import styles from './EdgeBrushDialog.module.css'
import { usePencil } from './use-pencil'

/** Edges are looked for in a picture of at most this size. */
const EDGE_SIDE = 1600

const TOOLS = [
  { id: 'pencil', name: 'Pencil', Glyph: Icons.Pencil },
  { id: 'erase', name: 'Erase', Glyph: Icons.Eraser },
  { id: 'keep', name: 'Bring back', Glyph: Icons.Brush },
] as const
type Tool = (typeof TOOLS)[number]['id']

interface EdgeBrushDialogProps {
  layerId: string
  photo: ImageAsset
  /** The photo without its background, or null when all of it is still there. */
  cutout: ImageAsset | null
  onClose: () => void
}

/** Cutting a photo by hand: along a pencil line, or by painting parts away or back in. */
export function EdgeBrushDialog({ layerId, photo, cutout, onClose }: EdgeBrushDialogProps) {
  const notify = useEditorStore((state) => state.notify)
  const [picture, setPicture] = useState<{ image: HTMLImageElement; brush: EdgeBrush } | null>(null)
  const [tool, setTool] = useState<Tool>('pencil')
  const [size, setSize] = useState(36)
  const [soft, setSoft] = useState(1)
  const [snap, setSnap] = useState(true)
  const [changed, setChanged] = useState(false)
  const stageRef = useRef<CutStageHandle>(null)
  const drawRequest = useRef(0)
  const edges = useRef<{ map: EdgeMap; scale: number } | null>(null)
  const warned = useRef(false)
  const brush = picture?.brush

  /** Made when the first line is drawn. */
  const getEdges = () => {
    if (!edges.current && picture) {
      const scale = Math.min(1, EDGE_SIDE / Math.max(photo.width, photo.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(photo.width * scale)
      canvas.height = Math.round(photo.height * scale)
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) return null
      context.drawImage(picture.image, 0, 0, canvas.width, canvas.height)
      edges.current = { map: findEdges(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height), scale }
    }
    return edges.current
  }
  const pencil = usePencil({ edges: getEdges, snap })
  const drawing = tool === 'pencil'

  useEffect(() => {
    let current = true
    Promise.all([loadPicture(photo), cutout ? loadPicture(cutout) : null])
      .then(([full, start]) => {
        if (current) setPicture({ image: full, brush: new EdgeBrush(full, start) })
      })
      .catch((error: unknown) => {
        if (!current) return
        notify('error', error instanceof Error ? error.message : 'The photo could not be opened.')
        onClose()
      })
    return () => {
      current = false
    }
    // Opened for one photo; it doesn't change while the dialog is up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const draw = useCallback(() => {
    cancelAnimationFrame(drawRequest.current)
    drawRequest.current = requestAnimationFrame(() => {
      const context = stageRef.current?.context()
      if (context && brush) brush.draw(context)
    })
  }, [brush])
  useEffect(() => {
    draw()
    return () => cancelAnimationFrame(drawRequest.current)
  }, [draw])

  const refresh = () => {
    setChanged(brush?.changed ?? false)
    draw()
  }

  const down = (at: StagePoint) => {
    if (!brush) return
    if (drawing) return pencil.down(at)
    brush.begin(tool as BrushMode, (size / 2) * at.unit, at.point)
    refresh()
  }
  const move = (places: StagePoint[]) => {
    if (drawing) return pencil.move(places)
    for (const { point } of places) brush?.extend(point)
    draw()
  }
  const cancel = () => {
    if (drawing) return pencil.cancel()
    brush?.undo()
    refresh()
  }

  const undo = () => {
    if (pencil.canUndo) return pencil.undo()
    // A cut that is taken back leaves its line, to be corrected.
    const line = brush?.undo()
    if (line) setTool('pencil')
    pencil.load(line ?? null)
    refresh()
  }

  const cut = (action: ShapeAction) => {
    if (!brush || !pencil.line.closed) return
    brush.cut(action, pencil.line.points, (soft * Math.max(photo.width, photo.height)) / 2000)
    pencil.load(null)
    refresh()
  }

  const leave = () => {
    if ((changed || pencil.line.points.length > 0) && !warned.current) {
      warned.current = true
      return notify('info', 'Your cut isn’t saved yet. Close again to leave without it.')
    }
    onClose()
  }

  const save = () => {
    if (!brush) return
    if (brush.isEmpty()) return void notify('error', 'Nothing would be left of the photo. Bring some of it back first.')
    const result = encodePicture(brush.cutout(), photo.name, true)
    if (!result.ok) return void notify('error', result.error)
    useProjectStore.getState().setCutout(layerId, result.asset, 0)
    onClose()
  }

  const { line } = pencil
  const hint = !drawing
    ? tool === 'erase'
      ? 'Paint over what should go.'
      : 'Paint over the faint parts that should come back.'
    : line.closed
      ? 'Zoom in and pull any part of the line that isn’t right. Then choose what to do with the inside.'
      : line.points.length > 0
        ? 'Go on from where you stopped, and come back to the dot to close the line.'
        : 'Draw around it along the edge, or tap from point to point for straight lines.'

  return createPortal(
    <Modal title={cutout ? 'Fix the cut' : 'Cut out by hand'} onClose={leave} size="wide" testId="brush-dialog">
      <div className={styles.tools}>
        <div className={styles.modes} role="radiogroup" aria-label="Tool">
          {TOOLS.map(({ id, name, Glyph }) => (
            <button key={id} type="button" role="radio" aria-checked={tool === id} onClick={() => setTool(id)} data-testid={`brush-${id}`}>
              <Glyph />
              {name}
            </button>
          ))}
        </div>
        {drawing ? (
          <>
            <label className={styles.check}>
              <input type="checkbox" checked={snap} onChange={(event) => setSnap(event.target.checked)} data-testid="pencil-snap" />
              Stick to edges
            </label>
            <label className={styles.size}>
              Soft edge
              <input type="range" min={0} max={10} step={0.5} value={soft} onChange={(event) => setSoft(Number(event.target.value))} data-testid="pencil-soft" />
            </label>
          </>
        ) : (
          <label className={styles.size}>
            Size
            <input type="range" min={6} max={120} value={size} onChange={(event) => setSize(Number(event.target.value))} data-testid="brush-size" />
          </label>
        )}
        <button type="button" className={styles.undo} onClick={undo} disabled={!pencil.canUndo && !changed} data-testid="brush-undo">
          <Icons.Undo /> Undo
        </button>
      </div>
      <CutStage
        ref={stageRef}
        width={photo.width}
        height={photo.height}
        label="The photo you are cutting"
        ring={drawing ? null : size}
        cursor={pencil.onLine && line.closed ? 'grab' : PENCIL_CURSOR}
        loupeLine={pencil.shown}
        loading={brush ? null : 'Opening the photo…'}
        onDown={down}
        onMove={move}
        onUp={() => drawing && pencil.up()}
        onCancel={cancel}
        onHover={drawing ? pencil.hover : undefined}
      >
        {(unit) => drawing && <PencilPath points={pencil.shown} closed={line.closed} unit={unit} testId="pencil-line" />}
      </CutStage>
      <div className={styles.below}>
        <p className={styles.hint}>
          {hint}
          <span className={styles.touch}> Two fingers zoom and move.</span>
        </p>
        {drawing && line.points.length > 2 && (
          <div className={styles.shape}>
            {line.closed ? (
              <>
                <button type="button" className={dialog.primary} onClick={() => cut('only')} data-testid="cut-only">
                  Keep only this
                </button>
                <button type="button" className={dialog.secondary} onClick={() => cut('remove')} data-testid="cut-remove">
                  Remove this
                </button>
                {(changed || cutout) && (
                  <button type="button" className={dialog.secondary} onClick={() => cut('restore')} data-testid="cut-restore">
                    Bring this back
                  </button>
                )}
              </>
            ) : (
              <button type="button" className={dialog.secondary} onClick={pencil.close} data-testid="pencil-close">
                Close the line
              </button>
            )}
          </div>
        )}
      </div>
      <div className={dialog.actions}>
        <button type="button" className={dialog.secondary} onClick={onClose}>
          Cancel
        </button>
        <button type="button" className={dialog.primary} onClick={save} disabled={!changed} data-testid="brush-save">
          Save
        </button>
      </div>
    </Modal>,
    document.body,
  )
}
