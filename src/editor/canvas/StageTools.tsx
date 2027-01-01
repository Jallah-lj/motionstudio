import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { layerBounds, pivotOffset } from '../../engine/geometry'
import { clampMaskField, maskPath } from '../../engine/masks'
import { addPathPoint, hasPath, movePathHandle, movePathPoint, pathDots, pathLine, pathPoints, removePathPoint, smoothPath } from '../../engine/motion-path'
import type { PathPoint, PathSide } from '../../engine/motion-path'
import { changeSpot } from '../../engine/retouch'
import type { Layer, LayerMask, RetouchSpot } from '../../engine/types'
import { finishDrawnMask, finishDrawnPath } from '../../services/motion-tools'
import { useCanvasStore } from '../../stores/canvas-store'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { useSelectionStore } from '../../stores/selection-store'
import { useStageStore } from '../../stores/stage-store'
import type { StageTool } from '../../stores/stage-store'
import { createId } from '../../utils/id'
import type { Point } from '../../utils/viewport'
import { TrackTool } from './TrackTool'
import styles from './StageTools.module.css'

interface Props {
  origin: Point
  scale: number
  /** Layers as drawn at the playhead. */
  layers: ReadonlyMap<string, Layer>
}

const TOUCH = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches

/** Paths, masks and drawings on top of the picture. They belong to the editor, never to the video. */
export function StageTools({ origin, scale, layers }: Props) {
  const tool = useStageStore((state) => state.tool)
  const setTool = useStageStore((state) => state.setTool)
  const editingMask = useStageStore((state) => state.editingMask)
  const spotId = useStageStore((state) => state.spotId)
  const paths = useCanvasStore((state) => state.paths)
  const activeTool = useEditorStore((state) => state.activeTool)
  const selectedIds = useSelectionStore((state) => state.selectedIds)
  const only = selectedIds.length === 1 ? selectedIds[0] : null
  const source = useProjectStore((state) => selectActiveScene(state).layers.find((layer) => layer.id === only))
  const drawn = only ? layers.get(only) : undefined

  // Choosing something else ends what was being drawn.
  useEffect(() => {
    if (tool && tool.kind !== 'track' && tool.layerId !== only) setTool(null)
  }, [tool, only, setTool])
  useEffect(() => {
    if (!tool || (tool.kind === 'track' && tool.progress !== null)) return
    const handleKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setTool(null)
    }
    window.addEventListener('keydown', handleKey, true)
    return () => window.removeEventListener('keydown', handleKey, true)
  }, [tool, setTool])

  if (tool?.kind === 'track') return <TrackTool tool={tool} origin={origin} scale={scale} />
  if (!source || !drawn || source.locked) return null
  if (tool) return <DrawTool tool={tool} layer={drawn} origin={origin} scale={scale} />
  if (activeTool !== 'select') return null
  const spot = drawn.visible ? drawn.retouch?.find(({ id }) => id === spotId) : undefined
  const masking = !spot && editingMask && drawn.mask !== undefined && drawn.visible
  return (
    <svg className={styles.stage} aria-label="Handles on the canvas">
      {paths && !masking && !spot && hasPath(source) && <PathHandles key={source.id} layer={source} drawn={drawn} origin={origin} scale={scale} />}
      {spot && <SpotHandles key={spot.id} source={source} layer={drawn} spot={spot} origin={origin} scale={scale} />}
      {masking && <MaskHandles key={source.id} layer={drawn} mask={drawn.mask!} origin={origin} scale={scale} />}
    </svg>
  )
}

/** Where a pointer is, in pixels of the canvas area. */
const pointerIn = (event: ReactPointerEvent<Element>): Point => {
  const box = event.currentTarget.closest('svg')!.getBoundingClientRect()
  return { x: event.clientX - box.left, y: event.clientY - box.top }
}

interface GripProps {
  at: Point
  kind: 'point' | 'handle' | 'corner' | 'turn' | 'middle'
  label: string
  testId: string
  selected?: boolean
  /** Lets clicks reach what is below. */
  through?: boolean
  cursor?: string
  /** Called with where the pointer is; `key` is the same throughout one drag, so it is undone at once. */
  onDrag: (to: Point, key: string, event: ReactPointerEvent<Element>) => void
  onSelect?: () => void
  onDoubleClick?: () => void
  onKeyDown?: (event: KeyboardEvent) => void
}

function Grip({ at, kind, label, testId, selected, through, cursor, onDrag, onSelect, onDoubleClick, onKeyDown }: GripProps) {
  const drag = useRef<{ key: string; offset: Point; start: Point; moved: boolean } | null>(null)
  return (
    <g
      className={styles.grip}
      transform={`translate(${at.x} ${at.y})`}
      data-kind={kind}
      data-selected={selected || undefined}
      data-testid={testId}
      style={{ cursor, pointerEvents: through ? 'none' : undefined }}
      role="button"
      tabIndex={kind === 'point' ? 0 : -1}
      aria-label={label}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.stopPropagation()
        event.currentTarget.setPointerCapture(event.pointerId)
        const pointer = pointerIn(event)
        drag.current = { key: `stage-${createId()}`, offset: { x: at.x - pointer.x, y: at.y - pointer.y }, start: pointer, moved: false }
        onSelect?.()
      }}
      onPointerMove={(event) => {
        const now = drag.current
        if (!now) return
        const pointer = pointerIn(event)
        // A click is not a tiny move.
        if (!now.moved && Math.hypot(pointer.x - now.start.x, pointer.y - now.start.y) < 3) return
        now.moved = true
        onDrag({ x: pointer.x + now.offset.x, y: pointer.y + now.offset.y }, now.key, event)
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
      onDoubleClick={onDoubleClick}
      onKeyDown={onKeyDown}
    >
      <circle className={styles.reach} r={TOUCH ? 22 : kind === 'handle' ? 9 : 11} />
      {kind === 'corner' ? <rect className={styles.mark} x={-4.5} y={-4.5} width={9} height={9} rx={2} /> : <circle className={styles.mark} r={kind === 'handle' ? 4 : kind === 'middle' ? 6 : 5.5} />}
      <title>{label}</title>
    </g>
  )
}

function PathHandles({ layer, drawn, origin, scale }: { layer: Layer; drawn: Layer; origin: Point; scale: number }) {
  const currentFrame = useEditorStore((state) => state.currentFrame)
  const setFrame = useEditorStore((state) => state.setFrame)
  const duration = useProjectStore((state) => selectActiveScene(state).durationFrames)
  const changeLayer = useProjectStore((state) => state.changeLayer)
  const points = pathPoints(layer)
  // The path runs through the point the layer turns around.
  const shift = pivotOffset(drawn)
  const toScreen = (x: number, y: number): Point => ({ x: origin.x + (x + shift.x) * scale, y: origin.y + (y + shift.y) * scale })
  const line = pathLine(layer, shift)
  const transform = `translate(${origin.x} ${origin.y}) scale(${scale})`
  const dots = pathDots(layer)
  // The point under the playhead is the one with handles. There the object itself is dragged, which moves the point too.
  const chosen = points.find((point) => point.frame === currentFrame)
  const bounds = layerBounds(drawn)
  const covers = (x: number, y: number) => drawn.visible && Math.abs(x + shift.x - bounds.cx) < bounds.width / 2 && Math.abs(y + shift.y - bounds.cy) < bounds.height / 2
  /** The line can be clicked where it doesn't run over the object, which would no longer be draggable there. */
  const free = dots.map((dot, index) => `${index > 0 && !covers(dots[index - 1].x, dots[index - 1].y) ? 'L' : 'M'}${dot.x + shift.x} ${dot.y + shift.y}`).filter((_, index) => !covers(dots[index].x, dots[index].y)).join('')

  const change = (make: (layer: Layer) => Layer, coalesceKey?: string) => changeLayer(layer.id, make, { coalesceKey })
  const move = (point: PathPoint, to: Point, key: string) => change((current) => movePathPoint(current, point.frame, to), key)
  const remove = (frame: number) => change((current) => removePathPoint(current, frame))
  const bend = (point: PathPoint, side: PathSide, to: Point, key: string, alone: boolean) => {
    const from = toScreen(point.x, point.y)
    change((current) => movePathHandle(current, point.frame, side, { x: (to.x - from.x) / scale, y: (to.y - from.y) / scale }, alone), key)
  }
  /** Straight stretches show their handles a third of the way, ready to be pulled. */
  const handleOf = (point: PathPoint, side: PathSide): Point | null => {
    const neighbour = points[points.indexOf(point) + (side === 'after' ? 1 : -1)]
    if (!neighbour) return null
    const bent = point[side]
    return bent ? { x: point.x + bent.x, y: point.y + bent.y } : { x: point.x + (neighbour.x - point.x) / 3, y: point.y + (neighbour.y - point.y) / 3 }
  }
  const handleKey = (event: KeyboardEvent, point: PathPoint) => {
    const step = event.shiftKey ? 10 : 1
    const [dx, dy] = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key] ?? [0, 0]
    if (dx || dy) move(point, { x: point.x + dx, y: point.y + dy }, `path-key-${layer.id}-${point.frame}`)
    else if (event.key === 'Delete' || event.key === 'Backspace') remove(point.frame)
    else return
    event.preventDefault()
    event.stopPropagation()
  }

  return (
    <g data-testid="motion-path" data-points={points.length}>
      <path className={styles.halo} d={line} transform={transform} />
      <path className={styles.path} d={line} transform={transform} />
      <path
        className={styles.catch}
        d={free}
        transform={transform}
        data-testid="motion-path-line"
        onPointerDown={(event) => {
          event.stopPropagation()
          const pointer = pointerIn(event)
          const nearest = dots.reduce((best, dot) => {
            const at = toScreen(dot.x, dot.y)
            const distance = Math.hypot(at.x - pointer.x, at.y - pointer.y)
            return distance < best.distance ? { distance, frame: dot.frame } : best
          }, { distance: Infinity, frame: 0 })
          setFrame(nearest.frame, duration)
        }}
      >
        <title>Click to go there</title>
      </path>
      {dots.length < 400 &&
        dots.map((dot) => {
          const at = toScreen(dot.x, dot.y)
          return <circle key={dot.frame} className={styles.dot} cx={at.x} cy={at.y} r={1.7} />
        })}
      {chosen &&
        (['before', 'after'] as const).map((side) => {
          const handle = handleOf(chosen, side)
          if (!handle) return null
          const [from, to] = [toScreen(chosen.x, chosen.y), toScreen(handle.x, handle.y)]
          return (
            <g key={side}>
              <line className={styles.arm} x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
              <Grip at={to} kind="handle" label="Bend the path. Hold Alt to bend only this side." testId={`path-handle-${side}`} onDrag={(place, key, event) => bend(chosen, side, place, key, event.altKey)} />
            </g>
          )
        })}
      {points.map((point, number) => (
        <Grip
          key={point.frame}
          at={toScreen(point.x, point.y)}
          kind="point"
          label={`Point ${number + 1} of ${points.length}, at frame ${point.frame}`}
          testId="path-point"
          selected={point === chosen}
          through={point === chosen && covers(point.x, point.y)}
          onSelect={() => setFrame(point.frame, duration)}
          onDrag={(to, key) => move(point, { x: (to.x - origin.x) / scale - shift.x, y: (to.y - origin.y) / scale - shift.y }, key)}
          onDoubleClick={() => change((current) => smoothPath(current, !point.before && !point.after, point.frame))}
          onKeyDown={(event) => handleKey(event, point)}
        />
      ))}
      {!chosen && currentFrame > points[0].frame && currentFrame < points[points.length - 1].frame && (
        <foreignObject x={origin.x + bounds.cx * scale - 110} y={origin.y + (bounds.cy + bounds.height / 2) * scale + 16} width={220} height={46} className={styles.barHolder}>
          <div className={styles.bar}>
            <button type="button" onClick={() => change((current) => addPathPoint(current, currentFrame))} data-testid="path-point-add">
              Add a point here
            </button>
          </div>
        </foreignObject>
      )}
      {chosen && (
        <foreignObject x={toScreen(chosen.x, chosen.y).x - 110} y={toScreen(chosen.x, chosen.y).y + (drawn.visible ? bounds.height / 2 : 0) * scale + 16} width={220} height={46} className={styles.barHolder}>
          <div className={styles.bar}>
            <button type="button" onClick={() => change((current) => smoothPath(current, !chosen.before && !chosen.after, chosen.frame))} data-testid="path-point-smooth">
              {chosen.before || chosen.after ? 'Make a corner' : 'Make it round'}
            </button>
            <button type="button" disabled={points.length < 3} onClick={() => remove(chosen.frame)} data-testid="path-point-remove">
              Remove
            </button>
          </div>
        </foreignObject>
      )}
    </g>
  )
}

/** Turns places in a layer's own box into places on the screen and back. */
function layerMatrix(layer: Layer, origin: Point, scale: number): DOMMatrix {
  const pivot = pivotOffset(layer)
  return new DOMMatrix().translateSelf(origin.x, origin.y).scaleSelf(scale).translateSelf(layer.x + pivot.x, layer.y + pivot.y).rotateSelf(layer.rotation).scaleSelf(layer.scale).translateSelf(-pivot.x, -pivot.y)
}
const through = (matrix: DOMMatrix, { x, y }: Point): Point => ({ x: matrix.a * x + matrix.c * y + matrix.e, y: matrix.b * x + matrix.d * y + matrix.f })

const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const
const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const

function MaskHandles({ layer, mask, origin, scale }: { layer: Layer; mask: LayerMask; origin: Point; scale: number }) {
  const editLayers = useProjectStore((state) => state.editLayers)
  const frame = useEditorStore((state) => state.currentFrame)
  const [width, height] = [mask.width * layer.width, mask.height * layer.height]
  const box = layerMatrix(layer, origin, scale)
  const matrix = DOMMatrix.fromMatrix(box).translateSelf(mask.x * layer.width, mask.y * layer.height).rotateSelf(mask.rotation)
  const inverse = matrix.inverse()
  const outline = maskPath(mask, width, height)
  const set = (change: Partial<LayerMask>, coalesceKey: string) => editLayers(new Map([[layer.id, { mask: { ...mask, ...change } }]]), frame, { coalesceKey })
  const middle = through(matrix, { x: 0, y: 0 })
  const top = through(matrix, { x: 0, y: -height / 2 })
  const upright = Math.hypot(top.x - middle.x, top.y - middle.y) || 1
  const away = 30
  const turn = { x: top.x + ((top.x - middle.x) / upright) * away, y: top.y + ((top.y - middle.y) / upright) * away }

  /** Both sides move, so the mask stays centred; corners keep its proportions unless Shift is held. */
  const resize = ([sx, sy]: readonly [number, number], to: Point, key: string, freely: boolean) => {
    const local = through(inverse, to)
    let [w, h] = [sx ? Math.abs(local.x) * 2 : width, sy ? Math.abs(local.y) * 2 : height]
    if (sx && sy && !freely) {
      const factor = Math.max(w / width, h / height)
      ;[w, h] = [width * factor, height * factor]
    }
    set({ width: clampMaskField('width', w / layer.width), height: clampMaskField('height', h / layer.height) }, key)
  }
  const place = (to: Point, key: string) => {
    const local = through(box.inverse(), to)
    set({ x: clampMaskField('x', local.x / layer.width), y: clampMaskField('y', local.y / layer.height) }, key)
  }

  return (
    <g data-testid="mask-handles">
      <g transform={`matrix(${matrix.a} ${matrix.b} ${matrix.c} ${matrix.d} ${matrix.e} ${matrix.f})`}>
        <path className={styles.halo} d={outline} />
        <path className={styles.mask} d={outline} />
        {mask.shape !== 'rectangle' && <rect className={styles.frame} x={-width / 2} y={-height / 2} width={width} height={height} />}
      </g>
      <line className={styles.arm} x1={top.x} y1={top.y} x2={turn.x} y2={turn.y} />
      <Grip at={middle} kind="middle" label="Move the mask" testId="mask-move" cursor="move" onDrag={place} />
      <Grip
        at={turn}
        kind="turn"
        label="Turn the mask. Hold Shift for steps of 15 degrees."
        testId="mask-turn"
        onDrag={(to, key, event) => {
          const local = through(box.inverse(), to)
          const angle = (Math.atan2(local.y - mask.y * layer.height, local.x - mask.x * layer.width) * 180) / Math.PI + 90
          const near = angle + Math.round((mask.rotation - angle) / 360) * 360
          set({ rotation: event.shiftKey ? Math.round(near / 15) * 15 : Math.round(near * 10) / 10 }, key)
        }}
      />
      {SIDES.map((side) => (
        <Grip key={side.join()} at={through(matrix, { x: (side[0] * width) / 2, y: (side[1] * height) / 2 })} kind="corner" label="Change the size of the mask" testId={`mask-side-${side.join('_')}`} onDrag={(to, key) => resize(side, to, key, true)} />
      ))}
      {CORNERS.map((corner) => (
        <Grip key={corner.join()} at={through(matrix, { x: (corner[0] * width) / 2, y: (corner[1] * height) / 2 })} kind="corner" label="Change the size of the mask. Hold Shift to change its proportions." testId={`mask-corner-${corner.join('_')}`} onDrag={(to, key, event) => resize(corner, to, key, event.shiftKey)} />
      ))}
      {mask.shape === 'free' &&
        mask.points?.map(([x, y], index) => (
          <Grip
            key={index}
            at={through(matrix, { x: (x - 0.5) * width, y: (y - 0.5) * height })}
            kind="handle"
            label="Move this point of the outline. Double-click to remove it."
            testId="mask-point"
            onDrag={(to, key) => {
              const local = through(inverse, to)
              set({ points: mask.points!.map((point, other): [number, number] => (other === index ? [local.x / width + 0.5, local.y / height + 0.5] : point)) }, key)
            }}
            onDoubleClick={() => mask.points!.length > 3 && set({ points: mask.points!.filter((_, other) => other !== index) }, `stage-${createId()}`)}
          />
        ))}
    </g>
  )
}

/** The oval of a retouched place, to move, resize and turn. */
function SpotHandles({ source, layer, spot, origin, scale }: { source: Layer; layer: Layer; spot: RetouchSpot; origin: Point; scale: number }) {
  const editLayers = useProjectStore((state) => state.editLayers)
  const frame = useEditorStore((state) => state.currentFrame)
  const [width, height] = [spot.width * layer.width, spot.height * layer.height]
  const box = layerMatrix(layer, origin, scale)
  const matrix = DOMMatrix.fromMatrix(box).translateSelf(spot.x * layer.width, spot.y * layer.height).rotateSelf(spot.rotation)
  const inverse = matrix.inverse()
  const set = (change: Partial<RetouchSpot>, coalesceKey: string) => editLayers(new Map([[layer.id, { retouch: source.retouch?.map((other) => (other.id === spot.id ? changeSpot(other, spot, change) : other)) }]]), frame, { coalesceKey })
  const middle = through(matrix, { x: 0, y: 0 })
  const top = through(matrix, { x: 0, y: -height / 2 })
  const upright = Math.hypot(top.x - middle.x, top.y - middle.y) || 1
  const turn = { x: top.x + ((top.x - middle.x) / upright) * 26, y: top.y + ((top.y - middle.y) / upright) * 26 }
  return (
    <g data-testid="spot-handles">
      <g transform={`matrix(${matrix.a} ${matrix.b} ${matrix.c} ${matrix.d} ${matrix.e} ${matrix.f})`}>
        <ellipse className={styles.halo} rx={width / 2} ry={height / 2} />
        <ellipse className={styles.path} rx={width / 2} ry={height / 2} />
      </g>
      <line className={styles.arm} x1={top.x} y1={top.y} x2={turn.x} y2={turn.y} />
      <Grip
        at={middle}
        kind="middle"
        label="Move this place"
        testId="spot-move"
        cursor="move"
        onDrag={(to, key) => {
          const local = through(box.inverse(), to)
          set({ x: local.x / layer.width, y: local.y / layer.height }, key)
        }}
      />
      <Grip
        at={turn}
        kind="turn"
        label="Turn it. Hold Shift for steps of 15 degrees."
        testId="spot-turn"
        onDrag={(to, key, event) => {
          const local = through(box.inverse(), to)
          const angle = (Math.atan2(local.y - spot.y * layer.height, local.x - spot.x * layer.width) * 180) / Math.PI + 90
          set({ rotation: event.shiftKey ? Math.round(angle / 15) * 15 : Math.round(angle * 10) / 10 }, key)
        }}
      />
      {SIDES.map(([sx, sy]) => (
        <Grip
          key={`${sx}${sy}`}
          at={through(matrix, { x: (sx * width) / 2, y: (sy * height) / 2 })}
          kind="corner"
          label="Change the size"
          testId={`spot-side-${sx}_${sy}`}
          onDrag={(to, key) => {
            const local = through(inverse, to)
            set(sx ? { width: Math.max(0.005, (Math.abs(local.x) * 2) / layer.width) } : { height: Math.max(0.005, (Math.abs(local.y) * 2) / layer.height) }, key)
          }}
        />
      ))}
    </g>
  )
}

/** A sheet over the canvas to draw on with the mouse, a pen or a finger. */
function DrawTool({ tool, layer, origin, scale }: { tool: Extract<StageTool, { kind: 'path' | 'mask' }>; layer: Layer; origin: Point; scale: number }) {
  const [line, setLine] = useState<Point[] | null>(null)
  const setTool = useStageStore((state) => state.setTool)
  const finish = () => {
    if (!line) return
    setLine(null)
    if (tool.kind === 'path') {
      finishDrawnPath(tool.layerId, line.map(({ x, y }) => ({ x: (x - origin.x) / scale, y: (y - origin.y) / scale })), 1 / scale)
      return
    }
    const inverse = layerMatrix(layer, origin, scale).inverse()
    const share = (point: Point): Point => {
      const local = through(inverse, point)
      return { x: local.x / layer.width, y: local.y / layer.height }
    }
    const size = scale * layer.scale
    finishDrawnMask(tool.layerId, line.map(share), { x: 1 / (size * layer.width), y: 1 / (size * layer.height) })
  }
  return (
    <div className={styles.sheet} data-testid="draw-tool" data-kind={tool.kind}>
      <svg
        className={styles.drawing}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.preventDefault()
          event.currentTarget.setPointerCapture(event.pointerId)
          setLine([pointerIn(event)])
        }}
        onPointerMove={(event) => {
          if (!line) return
          const next = pointerIn(event)
          const last = line[line.length - 1]
          if (Math.hypot(next.x - last.x, next.y - last.y) > 2) setLine([...line, next])
        }}
        onPointerUp={finish}
        onPointerCancel={() => setLine(null)}
      >
        {line && (
          <>
            <polyline className={styles.halo} points={line.map(({ x, y }) => `${x},${y}`).join(' ')} />
            <polyline className={tool.kind === 'mask' ? styles.maskDraft : styles.path} points={line.map(({ x, y }) => `${x},${y}`).join(' ')} />
          </>
        )}
      </svg>
      {!line && (
        <Hint onCancel={() => setTool(null)}>{tool.kind === 'path' ? 'Draw the way it should go' : 'Draw around what should stay visible'}</Hint>
      )}
    </div>
  )
}

function Hint({ children, onCancel }: { children: ReactNode; onCancel: () => void }) {
  return (
    <div className={styles.hint} role="status">
      <span>{children}</span>
      <button type="button" onClick={onCancel} data-testid="draw-cancel">
        Cancel
      </button>
    </div>
  )
}
