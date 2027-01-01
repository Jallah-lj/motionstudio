import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FOLD_FROM } from '../../engine/layer-rows'
import type { CSSProperties, DragEvent as ReactDragEvent } from 'react'
import type Konva from 'konva'
import { Group, Layer as KonvaLayer, Line, Rect, Stage } from 'react-konva'
import { resolveLayerAtFrame } from '../../engine/animation'
import { withTransitions } from '../../engine/layer-transitions'
import { isPhotoSlot } from '../../engine/picture-frames'
import { layerBounds, pivotOffset } from '../../engine/geometry'
import { expandToGroups } from '../../engine/group-operations'
import { DEFAULT_SIZES, DEFAULT_TEXT_SIZE } from '../../engine/project-factory'
import type { Layer, LayerPatch } from '../../engine/types'
import { getEffectiveScale, useCanvasStore } from '../../stores/canvas-store'
import { selectShownFrame, useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { useSelectionStore } from '../../stores/selection-store'
import { selectWithGroup } from '../../services/grouping'
import { boxAttrs } from '../../render/layer-shapes'
import { editSelectedText } from '../../services/edit-text'
import { importAndPlaceSound } from '../../services/audio-import'
import { addToProject } from '../../services/replace-photos'
import { clamp, roundTo } from '../../utils/math'
import { computeSnap } from '../../utils/snapping'
import type { Box, SnapGuide } from '../../utils/snapping'
import { computeCanvasOrigin, screenToLogical, isLow } from '../../utils/viewport'
import type { Point } from '../../utils/viewport'
import { TOOLS_BY_ID } from '../tools'
import { CanvasObject } from './CanvasObject'
import { CanvasTransformer } from './CanvasTransformer'
import { CanvasOverlays } from './CanvasOverlays'
import { StageTools } from './StageTools'
import { effectsAt } from '../../render/layer-effects'
import { useTimelineStore } from '../../stores/timeline-store'
import { useThemeStore } from '../../stores/theme-store'
import { choosePhotoFor } from '../../services/choose-photo'
import { useStageStore } from '../../stores/stage-store'
import { hasSafeZones, SAFE_ZONES, safeBox } from '../../engine/safe-zones'
import { OnionSkin } from './OnionSkin'
import { ZoomControls } from './ZoomControls'
import { usePhoneLayout } from '../../hooks/usePhoneLayout'
import styles from './AnimationCanvas.module.css'
import { GUIDE_COLOR, SELECTION_COLOR } from './canvas-colors'

/** Drags shorter than this (logical px) count as a click and create a default-sized object. */
const CLICK_THRESHOLD = 4

interface Draft {
  start: Point
  current: Point
  /** Box selection: ids that stay selected (Shift/Ctrl). Absent while drawing an object. */
  keepSelected?: string[]
}

function draftBounds(draft: Draft) {
  return {
    x: Math.min(draft.start.x, draft.current.x),
    y: Math.min(draft.start.y, draft.current.y),
    width: Math.abs(draft.current.x - draft.start.x),
    height: Math.abs(draft.current.y - draft.start.y),
  }
}

/** The main editing surface: renders the active scene with react-konva and handles direct manipulation. */
export function AnimationCanvas() {
  const containerRef = useRef<HTMLDivElement>(null)
  const nodesRef = useRef(new Map<string, Konva.Node>())
  const pendingDragIds = useRef(new Set<string>())
  const [draft, setDraft] = useState<Draft | null>(null)
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [guides, setGuides] = useState<SnapGuide[]>([])
  const contentGroupRef = useRef<Konva.Group>(null)
  /** Boxes to snap against, captured once per drag. */
  const snapTargets = useRef<Box[] | null>(null)

  const project = useProjectStore((state) => state.project)
  const source = useProjectStore(selectActiveScene)
  const candidate = useEditorStore(state => state.motionPreview)
  const comparison = candidate?.original === source ? candidate : null
  const scene = comparison?.after ? comparison.draft : source
  const editLayers = useProjectStore((state) => state.editLayers)
  const assets = useProjectStore((state) => state.project.assets)
  const addLayer = useProjectStore((state) => state.addLayer)

  const selectedIds = useSelectionStore((state) => state.selectedIds)
  const setSelection = useSelectionStore((state) => state.setSelection)

  const activeTool = useEditorStore((state) => state.activeTool)
  const currentFrame = useEditorStore(selectShownFrame)
  const isPreviewing = useEditorStore((state) => state.isPreviewing)
  const setTool = useEditorStore((state) => state.setTool)
  const notify = useEditorStore((state) => state.notify)

  const viewport = useCanvasStore((state) => state.viewport)
  const fitMode = useCanvasStore((state) => state.fitMode)
  const zoom = useCanvasStore((state) => state.zoom)
  const pan = useCanvasStore((state) => state.pan)
  const setViewport = useCanvasStore((state) => state.setViewport)
  const zoomBy = useCanvasStore((state) => state.zoomBy)
  const panBy = useCanvasStore((state) => state.panBy)
  const snapEnabled = useCanvasStore((state) => state.snapEnabled)
  const onionSkin = useCanvasStore((state) => state.onionSkin)
  const isPlaying = useEditorStore((state) => state.isPlaying)
  const assetUrls = useMemo(() => new Map(assets.map((asset) => [asset.id, asset.dataUrl])), [assets])

  const canvasSize = useMemo(() => ({ width: project.width, height: project.height }), [project.width, project.height])
  const scale = getEffectiveScale({ fitMode, zoom, viewport }, canvasSize)
  const origin = computeCanvasOrigin(viewport, canvasSize, scale, pan)
  const creationType = TOOLS_BY_ID[activeTool].creates
  const editing = !isPreviewing && !comparison

  // Keep the stage sized to its container.
  useEffect(() => {
    const element = containerRef.current
    if (!element) return
    const update = () => setViewport({ width: Math.max(1, element.clientWidth), height: Math.max(1, element.clientHeight) })
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [setViewport])

  const trimming = useTimelineStore((state) => state.trimming)
  /** Layers at the playhead without their transitions: what edits change. */
  const restingLayers = useMemo(
    () => new Map(scene.layers.map((layer) => [layer.id, resolveLayerAtFrame(trimming?.id === layer.id ? { ...layer, inFrame: trimming.inFrame, outFrame: trimming.outFrame } : layer, currentFrame)])),
    [scene.layers, currentFrame, trimming],
  )
  const uncoloured = useCanvasStore((state) => state.uncoloured)
  const resolvedLayers = useMemo(
    () => [...restingLayers.values()].map((layer) => withTransitions(layer.id === uncoloured ? { ...layer, adjust: null, retouch: undefined } : layer, currentFrame, scene.durationFrames)),
    [restingLayers, currentFrame, scene.durationFrames, uncoloured],
  )
  /** Masks, blur and adjustments. Fewer moments are mixed while playing, so playback keeps up. */
  const effects = useMemo(() => {
    const sources = new Map(scene.layers.map((layer) => [layer.id, layer]))
    return new Map(resolvedLayers.map((layer) => [layer.id, effectsAt(sources.get(layer.id) ?? layer, layer, currentFrame, scene.durationFrames, canvasSize, isPlaying ? 8 : 16)]))
  }, [scene.layers, resolvedLayers, currentFrame, scene.durationFrames, canvasSize, isPlaying])
  const stageTool = useStageStore((state) => state.tool)
  const editingMask = useStageStore((state) => state.editingMask)
  // What hangs over the edge is only hinted at, so that the video is what one sees.
  const pasteboard = useThemeStore((state) => state.theme) === 'light' ? 'rgba(247,243,235,0.86)' : 'rgba(11,10,8,0.84)'
  const layersById = useMemo(() => new Map(resolvedLayers.map((layer) => [layer.id, layer])), [resolvedLayers])

  const transformableIds = useMemo(
    () =>
      editing && !stageTool
        ? selectedIds.filter((id) => {
            const layer = layersById.get(id)
            // The mask has handles of its own.
            return layer !== undefined && layer.visible && !layer.locked && !(editingMask && layer.mask && selectedIds.length === 1)
          })
        : [],
    [editing, selectedIds, layersById, stageTool, editingMask],
  )

  const registerNode = useCallback((id: string, node: Konva.Node | null) => {
    if (node) nodesRef.current.set(id, node)
    else nodesRef.current.delete(id)
  }, [])
  const getNode = useCallback((id: string) => nodesRef.current.get(id), [])

  const toLogical = useCallback(
    (stage: Konva.Stage | null): Point | null => {
      const pointer = stage?.getPointerPosition()
      return pointer ? screenToLogical(pointer, origin, scale) : null
    },
    [origin, scale],
  )

  // ---- Object interaction ----

  const handleObjectPointerDown = useCallback(
    (id: string, event: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
      event.cancelBubble = true
      const additive = event.evt.shiftKey || event.evt.ctrlKey || event.evt.metaKey
      const alreadySelected = useSelectionStore.getState().selectedIds.includes(id)
      // Keep a multi-selection intact when starting to drag one of its members.
      if (additive || !alreadySelected) selectWithGroup(id, additive)
      // Editing while playing would fight the playhead; pause first.
      if (useEditorStore.getState().isPlaying) useEditorStore.getState().setPlaying(false)
    },
    [],
  )

  /**
   * The Transformer moves all attached nodes together and each fires dragend,
   * so drag results are batched into a single store update (one undo step).
   */
  const handleObjectDragEnd = useCallback(
    (id: string) => {
      snapTargets.current = null
      setGuides([])
      pendingDragIds.current.add(id)
      if (pendingDragIds.current.size > 1) return
      queueMicrotask(() => {
        const patches = new Map<string, LayerPatch>()
        for (const dragId of pendingDragIds.current) {
          const node = nodesRef.current.get(dragId)
          const layer = layersById.get(dragId)
          const resting = restingLayers.get(dragId)
          if (!node || !layer || !resting) continue
          // In the middle of a transition only the distance it was dragged counts, not where the transition had it.
          const pivot = pivotOffset(layer)
          patches.set(dragId, { x: roundTo(node.x() - pivot.x - layer.x + resting.x), y: roundTo(node.y() - pivot.y - layer.y + resting.y) })
        }
        pendingDragIds.current.clear()
        editLayers(patches, useEditorStore.getState().currentFrame)
      })
    },
    [editLayers, layersById, restingLayers],
  )

  /** Snaps a single dragged object to the canvas and other objects (hold Alt to bypass). */
  const handleObjectDragMove = useCallback(
    (id: string, node: Konva.Node, event: Konva.KonvaEventObject<DragEvent>) => {
      const group = contentGroupRef.current
      const multiple = useSelectionStore.getState().selectedIds.length > 1
      if (!snapEnabled || !group || multiple || event.evt.altKey) {
        if (guides.length > 0) setGuides([])
        return
      }
      if (!snapTargets.current) {
        const boxes: Box[] = [{ x: 0, y: 0, width: project.width, height: project.height }]
        const { rulers, safeZone } = useCanvasStore.getState()
        if (rulers && project.guides) {
          boxes.push(...project.guides.x.map((x) => ({ x, y: 0, width: 0, height: project.height })), ...project.guides.y.map((y) => ({ x: 0, y, width: project.width, height: 0 })))
        }
        const zone = hasSafeZones(project) && SAFE_ZONES.find((candidate) => candidate.id === safeZone)
        if (zone) boxes.push(safeBox(zone, project))
        for (const [otherId, other] of nodesRef.current) {
          if (otherId !== id && other.isVisible()) boxes.push(other.getClientRect({ relativeTo: group, skipShadow: true }))
        }
        snapTargets.current = boxes
      }
      const box = node.getClientRect({ relativeTo: group, skipShadow: true })
      const result = computeSnap(box, snapTargets.current, 6 / scale)
      if (result.dx !== 0 || result.dy !== 0) node.position({ x: node.x() + result.dx, y: node.y() + result.dy })
      setGuides(result.guides)
    },
    [snapEnabled, project, scale, guides.length],
  )

  const handleFileDrop = useCallback(
    (event: ReactDragEvent<HTMLDivElement>) => {
      const files = [...event.dataTransfer.files].filter((candidate) => /^(image|audio|video)\//.test(candidate.type))
      if (files.length === 0 || !editing) return
      event.preventDefault()
      const sound = files.find((file) => file.type.startsWith('audio/'))
      if (sound) void importAndPlaceSound(sound)
      const rect = event.currentTarget.getBoundingClientRect()
      const point = screenToLogical({ x: event.clientX - rect.left, y: event.clientY - rect.top }, origin, scale)
      const target = resolvedLayers.findLast((layer) => {
        if (!isPhotoSlot(layer) || layer.locked || !layer.visible) return false
        const box = layerBounds(layer)
        return point.x >= box.x && point.x <= box.x + box.width && point.y >= box.y && point.y <= box.y + box.height
      })
      void addToProject(files.filter((file) => !file.type.startsWith('audio/')), point, target?.id)
    },
    [editing, origin, scale, resolvedLayers],
  )

  const handleTransformEnd = useCallback(
    (nodes: Konva.Node[]) => {
      const patches = new Map<string, LayerPatch>()
      for (const node of nodes) {
        const layer = layersById.get(node.id())
        const resting = restingLayers.get(node.id())
        if (!layer || !resting) continue
        const scaleX = Math.abs(node.scaleX()) / layer.scale
        const scaleY = Math.abs(node.scaleY()) / layer.scale
        // Bake scale into width/height so strokes and text never render stretched.
        node.scale({ x: layer.scale, y: layer.scale })
        const width = Math.max(1, layer.width * scaleX)
        const height = Math.max(1, layer.height * scaleY)
        // The node sits on the pivot; convert back to the box's top-left at its new size.
        const pivot = pivotOffset({ pivot: layer.pivot, width, height })
        const patch: LayerPatch = {
          x: roundTo(node.x() - pivot.x - layer.x + resting.x),
          y: roundTo(node.y() - pivot.y - layer.y + resting.y),
          width: roundTo(width),
          rotation: roundTo(node.rotation() - layer.rotation + resting.rotation),
        }
        if (layer.type === 'text') {
          // Text height follows its content; vertical scaling changes the font size instead.
          if (Math.abs(scaleY - 1) > 0.001) patch.fontSize = roundTo(Math.max(1, layer.fontSize * scaleY))
        } else {
          patch.height = roundTo(height)
        }
        patches.set(layer.id, patch)
      }
      editLayers(patches, useEditorStore.getState().currentFrame)
    },
    [layersById, restingLayers, editLayers],
  )

  const handleTextMeasured = useCallback(
    (id: string, height: number) => {
      if (!comparison) useProjectStore.getState().updateLayer(id, { height }, { mergeWithPrevious: true })
    },
    [comparison],
  )

  const handleDoubleClick = useCallback(
    (layer: Layer) => {
      // Double-click reaches a single object inside a group.
      if (layer.groupId || layer.type === 'text') setSelection([layer.id])
      if (layer.type === 'text') editSelectedText()
      if (isPhotoSlot(layer) && !layer.locked) choosePhotoFor(layer.id)
    },
    [setSelection],
  )

  // ---- Stage interaction: creation and deselection ----

  /** Selects every unlocked, visible object the box touches (whole groups at a time). */
  const finishBoxSelection = useCallback(
    (box: Box, keepSelected: readonly string[]) => {
      const group = contentGroupRef.current
      const isClick = box.width * scale < CLICK_THRESHOLD && box.height * scale < CLICK_THRESHOLD
      const touched =
        !group || isClick
          ? []
          : resolvedLayers
              .filter((layer) => {
                const node = nodesRef.current.get(layer.id)
                if (!node || !layer.visible || layer.locked) return false
                const rect = node.getClientRect({ relativeTo: group, skipShadow: true })
                return rect.x < box.x + box.width && rect.x + rect.width > box.x && rect.y < box.y + box.height && rect.y + rect.height > box.y
              })
              .map((layer) => layer.id)
      setSelection([...keepSelected, ...expandToGroups(resolvedLayers, touched)])
    },
    [resolvedLayers, scale, setSelection],
  )

  const finishDraft = useCallback(
    (finalDraft: Draft) => {
      if (finalDraft.keepSelected) {
        finishBoxSelection(draftBounds(finalDraft), finalDraft.keepSelected)
        return
      }
      if (!creationType) return
      const bounds = draftBounds(finalDraft)
      const isClick = bounds.width < CLICK_THRESHOLD && bounds.height < CLICK_THRESHOLD
      // Text on a canvas that is shown small, as on a phone, starts large enough to read and to tap.
      const enlarge = creationType === 'text' && isClick ? clamp(22 / scale / DEFAULT_TEXT_SIZE, 1, (project.width * 0.86) / DEFAULT_SIZES.text.width) : 1
      const size = { width: DEFAULT_SIZES[creationType].width * enlarge, height: DEFAULT_SIZES[creationType].height * enlarge }
      const rect = isClick
        ? { x: finalDraft.start.x - size.width / 2, y: finalDraft.start.y - size.height / 2, width: size.width, height: size.height }
        : { ...bounds, width: Math.max(bounds.width, 4), height: Math.max(bounds.height, 4) }
      try {
        const layer = addLayer(creationType, {
          x: Math.round(rect.x),
          y: Math.round(rect.y),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        })
        if (enlarge > 1) useProjectStore.getState().updateLayer(layer.id, { fontSize: Math.round(DEFAULT_TEXT_SIZE * enlarge) }, { mergeWithPrevious: true })
        setSelection([layer.id])
        setTool('select')
        if (layer.type === 'text') editSelectedText()
      } catch (error) {
        notify('error', error instanceof Error ? error.message : 'Could not create the object.')
      }
    },
    [creationType, addLayer, setSelection, setTool, notify, finishBoxSelection, scale, project.width],
  )

  const handleStagePointerDown = useCallback(
    (event: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
      if (!editing) return
      if ('button' in event.evt && event.evt.button !== 0) return
      // Pointer-downs on transform handles bubble here; they must not clear the selection.
      if (event.target.findAncestor('.selection-transformer')) return
      const stage = event.target.getStage()
      const point = toLogical(stage)
      if (!point) return
      if (creationType) {
        setDraft({ start: point, current: point })
        return
      }
      const additive = event.evt.shiftKey || event.evt.ctrlKey || event.evt.metaKey
      const keepSelected = additive ? useSelectionStore.getState().selectedIds : []
      if (!additive) setSelection([])
      setDraft({ start: point, current: point, keepSelected })
    },
    [editing, creationType, toLogical, setSelection],
  )

  const handleStagePointerMove = useCallback(
    (event: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
      if (!draft) return
      const point = toLogical(event.target.getStage())
      if (point) setDraft({ ...draft, current: point })
    },
    [draft, toLogical],
  )

  // Finish drawing even if the pointer is released outside the canvas.
  useEffect(() => {
    if (!draft) return
    const handleUp = () => {
      setDraft(null)
      finishDraft(draft)
    }
    window.addEventListener('pointerup', handleUp)
    return () => window.removeEventListener('pointerup', handleUp)
  }, [draft, finishDraft])

  const handleWheel = useCallback(
    (event: Konva.KonvaEventObject<WheelEvent>) => {
      event.evt.preventDefault()
      const { deltaX, deltaY, ctrlKey, metaKey, shiftKey } = event.evt
      if (ctrlKey || metaKey) {
        const pointer = event.target.getStage()?.getPointerPosition() ?? undefined
        zoomBy(Math.exp(-deltaY * 0.0015), canvasSize, pointer)
      } else {
        panBy(shiftKey ? { x: -deltaY, y: 0 } : { x: -deltaX, y: -deltaY })
      }
    },
    [zoomBy, panBy, canvasSize],
  )

  // Snow or lights would disappear behind their own outlines; their row in the timeline shows the selection.
  const manySmallPieces = selectedIds.length >= FOLD_FROM && resolvedLayers.every((layer) => layer.locked || !selectedIds.includes(layer.id))
  const selectedLayers = editing
    ? selectedIds.map((id) => layersById.get(id)).filter((layer): layer is Layer => layer !== undefined && layer.visible)
    : []
  const hoveredLayer = editing && hoveredId && !selectedIds.includes(hoveredId) ? layersById.get(hoveredId) : undefined
  const draftRect = draft ? draftBounds(draft) : null
  const outlineWidth = 1 / scale

  const phone = usePhoneLayout()
  return (
    <div
      ref={containerRef}
      className={styles.container}
      data-testid="canvas-container"
      data-tool={activeTool}
      data-dock={fitMode && (phone ? isLow(viewport) : viewport.height >= 310) && viewport.width - project.width * scale >= 150 && viewport.width - project.width * scale < 510 ? 'side' : undefined}
      data-scale={scale.toFixed(4)}
      data-origin-x={origin.x.toFixed(2)}
      data-origin-y={origin.y.toFixed(2)}
      data-guides={guides.length}
      style={{ cursor: creationType ? 'crosshair' : 'default', '--scene-color': scene.background } as CSSProperties}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault()
      }}
      onDrop={handleFileDrop}
    >
      <Stage
        width={viewport.width}
        height={viewport.height}
        onMouseDown={handleStagePointerDown}
        onTouchStart={handleStagePointerDown}
        onMouseMove={handleStagePointerMove}
        onTouchMove={handleStagePointerMove}
        // Otherwise the browser repeats every tap as a mouse click, which clears the selection and closes the keyboard.
        onTouchEnd={({ evt }) => evt.cancelable && evt.preventDefault()}
        onWheel={handleWheel}
      >
        <KonvaLayer>
          <Group ref={contentGroupRef} x={origin.x} y={origin.y} scaleX={scale} scaleY={scale}>
            <Rect
              name="canvas-background"
              width={project.width}
              height={project.height}
              fill={scene.background}
              shadowColor="#000000"
              shadowBlur={60}
              shadowOpacity={0.35}
              shadowForStrokeEnabled={false}
              listening={false}
            />
            <Group
              clipX={isPreviewing ? 0 : undefined}
              clipY={isPreviewing ? 0 : undefined}
              clipWidth={isPreviewing ? project.width : undefined}
              clipHeight={isPreviewing ? project.height : undefined}
            >
              {editing && onionSkin && !isPlaying && (
                <OnionSkin layers={scene.layers} frame={currentFrame} durationFrames={scene.durationFrames} assetUrls={assetUrls} />
              )}
              {resolvedLayers.map((layer) => (
                <CanvasObject
                  key={layer.id}
                  layer={layer}
                  effects={effects.get(layer.id)}
                  // An adjustment layer covers everything, so on the canvas it only reacts once it is chosen in the timeline.
                  interactive={editing && activeTool === 'select' && !layer.locked && (layer.type !== 'rectangle' || !layer.adjustment || selectedIds.includes(layer.id))}
                  registerNode={registerNode}
                  onPointerDown={handleObjectPointerDown}
                  onDragEnd={handleObjectDragEnd}
                  onHover={setHoveredId}
                  onDoubleClick={handleDoubleClick}
                  onTextMeasured={handleTextMeasured}
                  onDragMove={handleObjectDragMove}
                  imageSrc={layer.type === 'image' ? assetUrls.get(layer.assetId) : undefined}
                />
              ))}
            </Group>
            {/* Dim the pasteboard while keeping objects outside the export visible and draggable. */}
            {!isPreviewing && (
              <Rect
                x={-origin.x / scale} y={-origin.y / scale}
                width={viewport.width / scale} height={viewport.height / scale}
                fill={pasteboard} listening={false}
                // Cuts the picture out. A rectangle drawn backwards would do in Chrome, but Safari and every browser on iPhones turn it round and cover the picture.
                fillRule="evenodd"
                sceneFunc={(ctx, shape) => {
                  const x = origin.x / scale
                  const y = origin.y / scale
                  ctx.beginPath()
                  ctx.rect(0, 0, viewport.width / scale, viewport.height / scale)
                  ctx.rect(x, y, project.width, project.height)
                  ctx.fillShape(shape)
                }}
              />
            )}
            {/* Canvas boundary */}
            <Rect
              width={project.width}
              height={project.height}
              stroke="rgba(128, 128, 128, 0.55)"
              strokeWidth={outlineWidth}
              listening={false}
            />
            {/* Selection outlines (also shown for locked layers, which get no transform handles) */}
            {(manySmallPieces ? [] : selectedLayers).map((layer) => (
              <Rect
                key={`outline-${layer.id}`}
                {...boxAttrs(layer)}
                stroke={layer.locked ? '#9aa0ab' : SELECTION_COLOR}
                // Not scaled with the canvas, see boxAttrs.
                strokeWidth={1}
                dash={layer.locked ? [4, 3] : undefined}
                listening={false}
              />
            ))}
            {hoveredLayer && (
              <Rect
                {...boxAttrs(hoveredLayer)}
                stroke={SELECTION_COLOR}
                strokeWidth={1}
                opacity={0.6}
                listening={false}
              />
            )}
            {guides.map((guide, index) => (
              <Line
                key={`guide-${index}`}
                points={
                  guide.orientation === 'vertical'
                    ? [guide.position, guide.start, guide.position, guide.end]
                    : [guide.start, guide.position, guide.end, guide.position]
                }
                stroke={GUIDE_COLOR}
                strokeWidth={outlineWidth}
                listening={false}
                name="snap-guide"
              />
            ))}
            {draftRect && (
              <Rect
                {...draftRect}
                stroke={SELECTION_COLOR}
                strokeWidth={outlineWidth}
                dash={[4 / scale, 4 / scale]}
                fill="rgba(184, 134, 11, 0.12)"
                listening={false}
              />
            )}
          </Group>
          <CanvasTransformer
            nodeIds={transformableIds}
            getNode={getNode}
            layoutKey={resolvedLayers}
            onTransformEnd={handleTransformEnd}
          />
        </KonvaLayer>
      </Stage>
      {editing && <CanvasOverlays origin={origin} scale={scale} viewport={viewport} />}
      {editing && !isPlaying && <StageTools origin={origin} scale={scale} layers={layersById} />}
      {!comparison && <ZoomControls scale={scale} selection={selectedLayers} />}
      {(isPreviewing || comparison) && <div className={styles.previewBadge} data-testid="motion-comparison">{comparison ? (comparison.after ? 'After' : 'Before') : 'Preview'}</div>}
      {phone && activeTool !== 'select' && <div className={styles.previewBadge}>Tap the picture where you want it</div>}
    </div>
  )
}
