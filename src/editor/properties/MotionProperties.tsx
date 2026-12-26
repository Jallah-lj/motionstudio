import { Icons } from '../../components/icons'
import { NumberField } from '../../components/ui/NumberField'
import { Section } from '../../components/ui/Section'
import { resolveLayerAtFrame } from '../../engine/animation'
import { isPropertyAnimated, keyframeAtFrame } from '../../engine/keyframe-operations'
import { createMask, MASK_LABELS, MASK_PROPERTIES, maskPath } from '../../engine/masks'
import { applyPathPreset, hasPath, PATH_PRESETS, pathPoints, pathPresetPreview, smoothPath } from '../../engine/motion-path'
import type { PathPresetId } from '../../engine/motion-path'
import { toggleKeyframes } from '../../engine/keyframe-operations'
import type { AnimatableProperty, Layer, LayerMask, LayerPatch, MaskShape } from '../../engine/types'
import { pathSpan, playPath } from '../../services/motion-tools'
import { startTracking } from '../../services/motion-track'
import { useEditorStore } from '../../stores/editor-store'
import { useProjectStore } from '../../stores/project-store'
import { useStageStore } from '../../stores/stage-store'
import { Row, SliderRow } from './rows'
import styles from './MotionProperties.module.css'
import panel from './PropertiesPanel.module.css'

type Update = (patch: LayerPatch, coalesceKey?: string) => void
interface Props {
  layer: Layer
  onUpdate: Update
}

const PREVIEWS = PATH_PRESETS.map((preset) => ({ ...preset, line: pathPresetPreview(preset.id) }))

/** On a small screen the panel lies over the canvas, so it makes room for what is drawn there. */
function showCanvas() {
  const { rightPanelOpen, toggleRightPanel } = useEditorStore.getState()
  if (window.innerWidth <= 900 && rightPanelOpen) toggleRightPanel()
}

/** Moving along a line: ready-made, drawn, or following something in a video. */
export function PathProperties({ layer, onUpdate }: Props) {
  const changeLayer = useProjectStore((state) => state.changeLayer)
  const setTool = useStageStore((state) => state.setTool)
  const drawing = useStageStore((state) => state.tool?.kind === 'path')
  const hasVideo = useProjectStore((state) => state.project.scenes.some((scene) => scene.layers.some((other) => other.type === 'video' && other.id !== layer.id)))
  const moving = hasPath(layer)
  const curved = moving && pathPoints(layer).some((point) => point.before || point.after)

  const choose = (id: PathPresetId) => {
    const { width, height } = useProjectStore.getState().project
    const { from, to } = pathSpan(layer)
    changeLayer(layer.id, (current) => applyPathPreset(current, id, { width, height }, from, to))
    playPath(from, to)
  }
  return (
    <Section id="path" title="Motion path">
      <div className={styles.paths} role="group" aria-label="Ready-made paths">
        {PREVIEWS.map(({ id, label, line }) => (
          <button key={id} type="button" onClick={() => choose(id)} data-testid={`path-${id}`}>
            <svg viewBox="0 0 100 60" aria-hidden="true">
              <path d={line} />
              <circle r="4.5">
                <animateMotion dur="2.4s" repeatCount="indefinite" path={line} />
              </circle>
            </svg>
            {label}
          </button>
        ))}
      </div>
      <div className={styles.pair}>
        <button type="button" className={panel.actionButton} aria-pressed={drawing} onClick={() => { setTool({ kind: 'path', layerId: layer.id }); showCanvas() }} data-testid="draw-path">
          <Icons.Pencil /> Draw a path
        </button>
        {hasVideo && (
          <button type="button" className={panel.actionButton} onClick={() => { startTracking(layer.id, 'layer'); showCanvas() }} data-testid="follow-video">
            <Icons.Track /> Follow a video
          </button>
        )}
      </div>
      {moving && (
        <>
          <p className={styles.tip}>Drag the points on the canvas. Double-click the line to add one.</p>
          <Row label="Path">
            <div className={panel.segmented} role="radiogroup" aria-label="Shape of the path">
              {([['Smooth', true], ['Straight', false]] as const).map(([label, smooth]) => (
                <button key={label} type="button" role="radio" aria-checked={curved === smooth} data-active={curved === smooth || undefined} onClick={() => changeLayer(layer.id, (current) => smoothPath(current, smooth))} data-testid={`path-${label.toLowerCase()}`}>
                  {label}
                </button>
              ))}
            </div>
          </Row>
          <label className={panel.check}>
            <input type="checkbox" checked={layer.followPath ?? false} onChange={(event) => onUpdate({ followPath: event.target.checked || undefined })} data-testid="follow-path" />
            <span>
              Face the way it goes
              <small>Turns along with the path, like a car or a plane</small>
            </span>
          </label>
          <button
            type="button"
            className={panel.actionButton}
            style={{ width: '100%', marginTop: 8 }}
            onClick={() => {
              const frame = useEditorStore.getState().currentFrame
              changeLayer(layer.id, (current) => {
                const { x, y } = resolveLayerAtFrame(current, frame)
                const tracks = { ...current.animation.tracks }
                delete tracks.x
                delete tracks.y
                return { ...current, x, y, followPath: undefined, animation: { tracks } }
              })
            }}
            data-testid="remove-path"
          >
            <Icons.Trash /> Remove the movement
          </button>
        </>
      )}
      <div className={styles.apart} />
      <SliderRow label="Motion blur" unit="%" min={0} max={100} value={layer.motionBlur ?? 0} onChange={(value) => onUpdate({ motionBlur: value > 0 ? value : undefined }, `motion-blur-${layer.id}`)} testId="motion-blur" />
      <p className={styles.tip}>{layer.motionBlur ? '50% looks like a film camera. It only shows while something moves.' : 'Blurs fast movement, as a camera does.'}</p>
    </Section>
  )
}

const TILE = { width: 40, height: 28 }

/** Shows only a part of a layer. Every value can be animated. */
export function MaskProperties({ layer, onUpdate }: Props) {
  const frame = useEditorStore((state) => state.currentFrame)
  const toggleKeyframe = useProjectStore((state) => state.toggleKeyframe)
  const changeLayer = useProjectStore((state) => state.changeLayer)
  const { editingMask, setEditingMask, setTool } = useStageStore()
  const mask = resolveLayerAtFrame(layer, frame).mask
  const set = (change: Partial<LayerMask>, key?: string) => mask && onUpdate({ mask: { ...mask, ...change } }, key && `mask-${key}-${layer.id}`)
  const choose = (shape: Exclude<MaskShape, 'free'>) => {
    setEditingMask(true)
    const made = createMask(shape, layer)
    // Another shape stays where the last one was.
    onUpdate({ mask: mask ? { ...mask, shape, points: undefined, ...(mask.shape === 'free' ? {} : { width: mask.width, height: mask.height }) } : made })
  }
  const keyframe = (property: AnimatableProperty) => ({
    state: keyframeAtFrame(layer, property, frame) ? ('key' as const) : isPropertyAnimated(layer, property) ? ('animated' as const) : ('none' as const),
    onToggle: () => toggleKeyframe(layer.id, property, frame),
  })
  const allKeyed = MASK_PROPERTIES.every((property) => keyframeAtFrame(layer, property, frame))
  return (
    <Section id="mask" title="Mask" defaultOpen={layer.mask !== undefined}>
      <div className={styles.shapes} role="group" aria-label="Mask shape">
        <button type="button" aria-pressed={!mask} onClick={() => onUpdate({ mask: undefined })} data-testid="mask-none">
          <Icons.None />
          None
        </button>
        {(Object.keys(MASK_LABELS) as Exclude<MaskShape, 'free'>[]).map((shape) => {
          const regular = shape === 'rectangle' || shape === 'ellipse' || shape === 'cloud'
          return (
            <button key={shape} type="button" aria-pressed={mask?.shape === shape} onClick={() => choose(shape)} data-testid={`mask-${shape}`}>
              <svg viewBox={`${-TILE.width / 2} ${-TILE.height / 2} ${TILE.width} ${TILE.height}`} aria-hidden="true">
                <path d={maskPath({ ...createMask(shape, TILE), round: 12 }, regular ? 34 : 24, 24)} />
              </svg>
              {MASK_LABELS[shape]}
            </button>
          )
        })}
        <button type="button" aria-pressed={mask?.shape === 'free'} onClick={() => { setTool({ kind: 'mask', layerId: layer.id }); showCanvas() }} data-testid="mask-draw">
          <Icons.Pencil />
          Draw
        </button>
      </div>
      {mask && (
        <>
          <Row label="Handles">
            <div className={panel.segmented} role="radiogroup" aria-label="Handles on the canvas">
              {([['Mask', true], ['Whole layer', false]] as const).map(([label, on]) => (
                <button key={label} type="button" role="radio" aria-checked={editingMask === on} data-active={editingMask === on || undefined} onClick={() => setEditingMask(on)} data-testid={on ? 'edit-mask' : 'edit-layer'}>
                  {label}
                </button>
              ))}
            </div>
          </Row>
          <SliderRow label="Softness" unit="%" min={0} max={100} value={Math.round(mask.feather)} onChange={(feather) => set({ feather }, 'feather')} testId="mask-feather" />
          {mask.shape === 'rectangle' && <SliderRow label="Corners" unit="%" min={0} max={100} value={Math.round(mask.round)} onChange={(round) => set({ round }, 'round')} testId="mask-round" />}
          <Row label="Place">
            <NumberField label="X" suffix="%" value={mask.x * 100} min={-1000} max={1000} decimals={1} onCommit={(x) => set({ x: x / 100 })} testId="mask-x" keyframe={keyframe('maskX')} />
            <NumberField label="Y" suffix="%" value={mask.y * 100} min={-1000} max={1000} decimals={1} onCommit={(y) => set({ y: y / 100 })} testId="mask-y" keyframe={keyframe('maskY')} />
          </Row>
          <Row label="Size">
            <NumberField label="W" suffix="%" value={mask.width * 100} min={1} max={1000} decimals={1} onCommit={(width) => set({ width: width / 100 })} testId="mask-width" keyframe={keyframe('maskWidth')} />
            <NumberField label="H" suffix="%" value={mask.height * 100} min={1} max={1000} decimals={1} onCommit={(height) => set({ height: height / 100 })} testId="mask-height" keyframe={keyframe('maskHeight')} />
          </Row>
          <Row label="Rotation">
            <NumberField label="R" suffix="°" value={mask.rotation} min={-36000} max={36000} onCommit={(rotation) => set({ rotation })} testId="mask-rotation" keyframe={keyframe('maskRotation')} />
            <span />
          </Row>
          <label className={panel.check}>
            <input type="checkbox" checked={mask.invert} onChange={(event) => set({ invert: event.target.checked })} data-testid="mask-invert" />
            <span>
              Cut a hole instead
              <small>Hides what is inside the mask</small>
            </span>
          </label>
          <div className={styles.pair}>
            <button type="button" className={panel.actionButton} aria-pressed={allKeyed} onClick={() => changeLayer(layer.id, (current) => toggleKeyframes(current, MASK_PROPERTIES, frame))} title="Set a keyframe here, move the playhead, then change the mask" data-testid="animate-mask">
              {allKeyed ? <Icons.DiamondFilled /> : <Icons.Diamond />} {allKeyed ? 'Remove keyframe' : 'Animate it'}
            </button>
            {layer.type === 'video' && (
              <button type="button" className={panel.actionButton} onClick={() => { startTracking(layer.id, 'mask'); showCanvas() }} data-testid="track-mask">
                <Icons.Track /> Follow a thing
              </button>
            )}
          </div>
        </>
      )}
    </Section>
  )
}

