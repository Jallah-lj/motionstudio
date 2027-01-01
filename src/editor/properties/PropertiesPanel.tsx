import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { Icons } from '../../components/icons'
import { ColorField } from '../../components/ui/ColorField'
import { IconButton } from '../../components/ui/IconButton'
import { MotionPreview } from '../../components/ui/MotionPreview'
import { Section } from '../../components/ui/Section'
import { NumberField } from '../../components/ui/NumberField'
import { resolveLayerAtFrame } from '../../engine/animation'
import { isPropertyAnimated, keyframeAtFrame } from '../../engine/keyframe-operations'
import { PRESET_STAGE, PREVIEW_FPS, presetPreviewLayer } from '../../engine/preset-previews'
import { PRESET_GROUPS, PRESETS, presetSupports } from '../../engine/presets'
import type { PresetId } from '../../engine/presets'
import { layerTypeLabel } from '../../engine/layer-operations'
import { fontOf, FONTS, styledFor, TEXT_STYLES } from '../../engine/text-styles'
import { LIMITS, SOLID_MATERIALS } from '../../engine/types'
import { AudioProperties } from './AudioProperties'
import type { AnimatableProperty, Layer, LayerFire, LayerPatch, LayerSolid, SolidMaterial, TextLayer } from '../../engine/types'
import { clamp } from '../../utils/math'
import { duplicateSelection } from '../../services/clipboard'
import { groupSelection, ungroupSelection } from '../../services/grouping'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, selectLayers, useProjectStore } from '../../stores/project-store'
import { useSelectionStore } from '../../stores/selection-store'
import { PhotoButton } from '../../components/ui/PhotoButton'
import { isPhotoSlot, photoSlots } from '../../engine/picture-frames'
import { layerBounds, outsideCanvas } from '../../engine/geometry'
import { copyLook, openPasteLook } from '../../services/copy-look'
import { showSection } from '../../services/show-section'
import { ProAnimations } from './ProAnimations'
import { fillPhotoSlots, replacePhotos } from '../../services/replace-photos'
import { BackgroundProperties } from './BackgroundProperties'
import { BlendProperties } from './BlendProperties'
import { RetouchProperties } from './RetouchProperties'
import { SectionTabs } from './SectionTabs'
import { usePart } from './use-part'
import { useSectionStore } from '../../stores/section-store'
import { CaptionList, AdjustmentProperties, CaptionStyleProperties, CropProperties, GradientProperties, PictureProperties } from './LookProperties'
import { separateSound } from '../../services/video-sound'
import { SliderRow } from './rows'
import { MaskProperties, PathProperties } from './MotionProperties'
import { SpeedProperties } from './SpeedProperties'
import { SteadyProperties } from './SteadyProperties'
import { KineticProperties, SpacingProperties, TextMotionProperties, TextShapeProperties, WordFormatBar } from './TextFormatProperties'
import { EnhanceProperties } from './SoundProperties'
import { cutPausesFromVideo } from '../../services/sound-editing'
import styles from './PropertiesPanel.module.css'

/** Shows editable properties of the selection, or project/scene settings when nothing is selected. */
export function PropertiesPanel() {
  const layers = useProjectStore(selectLayers)
  const selectedIds = useSelectionStore((state) => state.selectedIds)
  const selectedAudioId = useSelectionStore((state) => state.selectedAudioId)
  const audioClip = useProjectStore(selectActiveScene).audio.find((clip) => clip.id === selectedAudioId)
  const selected = selectedIds
    .map((id) => layers.find((layer) => layer.id === id))
    .filter((layer): layer is Layer => layer !== undefined)

  return (
    <section className={styles.panel} aria-label="Properties" data-testid="properties-panel">
      <header className={styles.header}>
        <h2 className={styles.title}>Properties</h2>
        {selected.length === 1 && <span className={styles.badge}>{selected[0].type === 'rectangle' && selected[0].adjustment ? 'Adjustment' : layerTypeLabel(selected[0].type)}</span>}
      </header>
      <div key={selected.length === 1 ? selected[0].id : selectedAudioId ?? 'project'} className={styles.body} data-sections>
        {selected.length === 0 && (audioClip ? <AudioProperties key={audioClip.id} clip={audioClip} /> : <ProjectSettings />)}
        {selected.length === 1 && <LayerProperties key={selected[0].id} layer={selected[0]} />}
        {selected.length > 1 && <MultiSelection layers={selected} />}
      </div>
    </section>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={styles.row}>
      <span className={styles.rowLabel}>{label}</span>
      <div className={styles.rowFields}>{children}</div>
    </div>
  )
}

function LayerProperties({ layer }: { layer: Layer }) {
  const editLayers = useProjectStore((state) => state.editLayers)
  const toggleKeyframe = useProjectStore((state) => state.toggleKeyframe)
  const removeLayers = useProjectStore((state) => state.removeLayers)
  const setPivot = useProjectStore((state) => state.setPivot)
  const frame = useEditorStore((state) => state.currentFrame)
  const project = useProjectStore((state) => state.project)
  const assets = project.assets
  // Fields show the layer as it appears at the playhead.
  const shown = resolveLayerAtFrame(layer, frame)
  const update = (patch: LayerPatch, coalesceKey?: string) => editLayers(new Map([[layer.id, patch]]), frame, { coalesceKey })
  const keyframe = (property: AnimatableProperty) => ({
    state: keyframeAtFrame(layer, property, frame) ? ('key' as const) : isPropertyAnimated(layer, property) ? ('animated' as const) : ('none' as const),
    onToggle: () => toggleKeyframe(layer.id, property, frame),
  })
  const video = useProjectStore((state) => (layer.type === 'video' ? state.project.videoAssets.find((candidate) => candidate.id === layer.assetId) : undefined))
  const max = LIMITS.maxCoordinate
  const adjustment = layer.type === 'rectangle' && layer.adjustment === true
  const asset = layer.type === 'image' ? assets.find((candidate) => candidate.id === layer.assetId) : undefined

  const picture = layer.type === 'image' || layer.type === 'video' ? layer : null
  const { part, parts } = usePart(layer, video?.hasSound === true)

  return (
    <>
      <SectionTabs layer={layer} part={part} parts={parts} />
      <div key={part}>
      {!layer.locked && (
        <div className={styles.quickActions}>
          {part === 'basic' && picture && (
            <PhotoButton className={styles.actionButton} onFiles={(files) => replacePhotos([layer.id], files)} testId="replace-photo">
              {isPhotoSlot(layer) ? 'Add photo or video' : 'Replace'}
            </PhotoButton>
          )}
          {part === 'basic' && picture && (
            <button type="button" className={styles.actionButton} onClick={() => {
              useSectionStore.getState().setPart(layer.type, 'basic')
              showSection('crop')
            }} data-testid="open-crop">Crop &amp; size</button>
          )}
          {outsideCanvas(shown, project) && (
            <button type="button" className={styles.actionButton} data-testid="center-layer" onClick={() => {
              const box = layerBounds(shown)
              update({ x: shown.x + project.width / 2 - box.cx, y: shown.y + project.height / 2 - box.cy })
            }}>Move into canvas</button>
          )}
        </div>
      )}

      {part === 'text' && (
        <>
        {layer.type === 'text' && <TextProperties layer={layer} onUpdate={update} />}
        {layer.type === 'text' && !layer.captions && <TextShapeProperties layer={layer} onUpdate={update} />}
        </>
      )}

      {part === 'basic' && (
        <>
      <Section id="transform" title="Transform">
        <Row label="Position">
          <NumberField label="X" value={shown.x} min={-max} max={max} onCommit={(x) => update({ x })} testId="prop-x" keyframe={keyframe('x')} />
          <NumberField label="Y" value={shown.y} min={-max} max={max} onCommit={(y) => update({ y })} testId="prop-y" keyframe={keyframe('y')} />
        </Row>
        <Row label="Size">
          <NumberField label="W" value={shown.width} min={1} max={max} onCommit={(width) => update({ width })} testId="prop-width" keyframe={keyframe('width')} />
          <NumberField
            label="H"
            value={shown.height}
            min={1}
            max={max}
            disabled={layer.type === 'text'}
            onCommit={(height) => update({ height })}
            testId="prop-height"
            keyframe={layer.type === 'text' ? undefined : keyframe('height')}
          />
        </Row>
        <Row label="Rotation">
          <NumberField
            label="R"
            value={shown.rotation}
            suffix="°"
            min={-36000}
            max={36000}
            onCommit={(rotation) => update({ rotation })}
            testId="prop-rotation"
            keyframe={keyframe('rotation')}
          />
          {layer.type === 'rectangle' ? (
            <NumberField
              label="◜"
              value={layer.cornerRadius}
              min={0}
              max={max}
              onCommit={(cornerRadius) => update({ cornerRadius })}
              testId="prop-corner-radius"
            />
          ) : (
            <span />
          )}
        </Row>
        <Row label="Scale">
          <NumberField
            label="S"
            value={shown.scale * 100}
            suffix="%"
            min={LIMITS.minScale * 100}
            max={LIMITS.maxScale * 100}
            onCommit={(percent) => update({ scale: percent / 100 })}
            testId="prop-scale"
            keyframe={keyframe('scale')}
          />
          <span />
        </Row>
        {!adjustment && (
          <Row label="3D tilt">
            <NumberField label="↕" value={shown.tiltX ?? 0} suffix="°" min={-36000} max={36000} onCommit={(tiltX) => update({ tiltX })} testId="prop-tilt-x" keyframe={keyframe('tiltX')} />
            <NumberField label="↔" value={shown.tiltY ?? 0} suffix="°" min={-36000} max={36000} onCommit={(tiltY) => update({ tiltY })} testId="prop-tilt-y" keyframe={keyframe('tiltY')} />
          </Row>
        )}
        <Row label="Rotates">
          <div className={styles.segmented} role="radiogroup" aria-label="Rotation point">
            {(['center', 'topLeft'] as const).map((pivot) => (
              <button
                key={pivot}
                type="button"
                role="radio"
                aria-checked={layer.pivot === pivot}
                data-active={layer.pivot === pivot || undefined}
                onClick={() => setPivot(layer.id, pivot, frame)}
                data-testid={`pivot-${pivot}`}
              >
                {pivot === 'center' ? 'Around centre' : 'Around corner'}
              </button>
            ))}
          </div>
        </Row>
      </Section>

      <Section id="appearance" title="Appearance">
        <Row label="Opacity">
          <input
            type="range"
            className={styles.slider}
            min={0}
            max={100}
            step={1}
            value={Math.round(shown.opacity * 100)}
            aria-label="Opacity slider"
            onChange={(event) => update({ opacity: Number(event.target.value) / 100 }, `opacity-${layer.id}`)}
          />
          <NumberField
            label="%"
            value={Math.round(shown.opacity * 100)}
            min={0}
            max={100}
            decimals={0}
            onCommit={(value) => update({ opacity: value / 100 })}
            testId="prop-opacity"
            keyframe={keyframe('opacity')}
          />
        </Row>
        {layer.type === 'video' ? (
          <Row label="Video">
            <span className={styles.hint} data-testid="prop-video-info">
              {video ? `${video.width} × ${video.height} px, ${video.durationSeconds.toFixed(1)} s` : 'Missing video'}
            </span>
          </Row>
        ) : layer.type === 'image' ? (
          <Row label="Image">
            <span className={styles.hint} data-testid="prop-image-info">
              {asset ? `${asset.width} × ${asset.height} px` : 'Missing image'}
            </span>

          </Row>
        ) : adjustment ? null : (
          <Row label="Fill">
            <ColorField
              label="Fill colour"
              value={shown.fill}
              onCommit={(fill) => update({ fill }, `fill-${layer.id}`)}
              testId="prop-fill"
              keyframe={keyframe('fill')}
            />
          </Row>
        )}
        {layer.type !== 'video' && layer.type !== 'image' && !adjustment && <GradientProperties layer={layer} onUpdate={update} />}
      </Section>

          {picture && <CropProperties layer={picture} onUpdate={update} />}
      <div className={styles.group}>
        <Row label="Layer">
          <label className={styles.toggle}>
            <input type="checkbox" checked={layer.visible} onChange={(event) => update({ visible: event.target.checked })} data-testid="prop-visible" />
            Visible
          </label>
          <label className={styles.toggle}>
            <input type="checkbox" checked={layer.locked} onChange={(event) => update({ locked: event.target.checked })} data-testid="prop-locked" />
            Locked
          </label>
        </Row>
        <Row label="Actions">
          <button type="button" className={styles.actionButton} onClick={() => duplicateSelection()} data-testid="duplicate-layer">
            <Icons.Duplicate /> Duplicate
          </button>
          <button type="button" className={styles.actionButton} onClick={() => removeLayers([layer.id])}>
            <Icons.Trash /> Delete
          </button>
        </Row>
        <LookButtons />
      </div>
        </>
      )}

      {part === 'speed' && layer.type === 'video' && <SpeedProperties layer={layer} onUpdate={update} />}
      {part === 'speed' && layer.type === 'video' && !layer.still && <SteadyProperties key={layer.id} layer={layer} />}

      {part === 'audio' && layer.type === 'video' && (
        <Section id="sound" title="Sound">
          <Row label="Volume">
            <input
              type="range"
              className={styles.slider}
              min={0}
              max={LIMITS.maxVolume * 100}
              value={Math.round(layer.volume * 100)}
              aria-label="Volume slider"
              onChange={(event) => update({ volume: Number(event.target.value) / 100 }, `volume-${layer.id}`)}
            />
            <NumberField label="%" value={Math.round(layer.volume * 100)} min={0} max={LIMITS.maxVolume * 100} decimals={0} onCommit={(value) => update({ volume: value / 100 })} testId="video-volume" />
          </Row>
          <Row label="Sound">
            <label className={styles.toggle}>
              <input type="checkbox" checked={layer.muted} onChange={(event) => update({ muted: event.target.checked })} data-testid="video-muted" />
              Muted
            </label>
          </Row>
          {!layer.still && (
            <Row label="">
              <button type="button" className={styles.actionButton} title="Puts the sound of this clip on a row of its own" onClick={() => void separateSound(layer)} data-testid="separate-sound">
                <Icons.SoundEffect /> Separate the sound
              </button>
            </Row>
          )}
          {!layer.still && (
            <EnhanceProperties enhance={layer.enhance} id={layer.id} onChange={(enhance, key) => update({ enhance }, key)}>
              <button type="button" className={styles.actionButton} onClick={() => void cutPausesFromVideo(layer.id)} data-testid="cut-pauses">
                <Icons.Scissors /> Cut out the pauses
              </button>
            </EnhanceProperties>
          )}
        </Section>
      )}

      {part === 'look' && (
        <>
          {adjustment && <AdjustmentProperties layer={layer} onUpdate={update} />}
          {picture && <PictureProperties layer={picture} onUpdate={update} />}
          {picture && <BlendProperties layer={picture} onUpdate={update} />}
          {!adjustment && <EffectProperties layer={layer} onUpdate={update} />}
          {!adjustment && <SolidProperties layer={layer} shown={shown} onUpdate={update} />}
          {!adjustment && <FireProperties layer={layer} onUpdate={update} />}
          {!picture && <MaskProperties layer={layer} onUpdate={update} />}
        </>
      )}

      {part === 'retouch' && picture && <RetouchProperties key={layer.id} layer={picture} onUpdate={update} />}

      {part === 'cutout' && picture && (
        <>
          <BackgroundProperties key={picture.assetId} layer={picture} onUpdate={update} />
          <MaskProperties layer={layer} onUpdate={update} />
        </>
      )}

      {part === 'motion' && (
        <>
          <ProAnimations layers={[layer]} />
          {layer.type === 'text' && !layer.captions && <TextMotionProperties layer={layer} onUpdate={update} />}
          {layer.type === 'text' && !layer.captions && <KineticProperties layer={layer} />}
          <PresetPicker layers={[layer]} />
          <PathProperties layer={layer} onUpdate={update} />
        </>
      )}
      </div>
    </>
  )
}

/** Copying the look of one thing onto others. */
function LookButtons() {
  return (
    <Row label="Look">
      <button type="button" className={styles.actionButton} onClick={copyLook} title="Ctrl + Alt + C" data-testid="copy-look">
        <Icons.Duplicate /> Copy look
      </button>
      <button type="button" className={styles.actionButton} onClick={openPasteLook} title="Ctrl + Alt + V" data-testid="open-paste-look">
        <Icons.Paste /> Paste look
      </button>
    </Row>
  )
}

const PRESET_PREVIEWS = Object.fromEntries(PRESETS.map((preset) => [preset.id, [presetPreviewLayer(preset.id)]])) as unknown as Record<PresetId, Layer[]>
/** Before the preset starts, exits still show their layer; entrances are shown finished instead. */
const STILL_FRAMES = { in: PRESET_STAGE.durationFrames - 1, out: 0, effect: 0 } as const

/** One click adds a ready-made animation at the playhead. */
function PresetPicker({ layers }: { layers: Layer[] }) {
  const applyPreset = useProjectStore((state) => state.applyPreset)
  const frame = useEditorStore((state) => state.currentFrame)
  return (
    <Section id="animate" title="Simple moves, from the playhead">
      {PRESET_GROUPS.map((group) => (
      <div key={group.id} className={styles.presetGroup}>
      <span className={styles.rowLabel}>{group.label}</span>
      <div className={styles.presets}>
        {PRESETS.filter((preset) => preset.group === group.id).map((preset) => (
          <button
            key={preset.id}
            type="button"
            className={styles.preset}
            disabled={!layers.some((layer) => presetSupports(layer, preset.id))}
            onClick={() => applyPreset(layers.map((layer) => layer.id), preset.id, frame)}
            data-testid={`preset-${preset.id}`}
          >
            <MotionPreview layers={PRESET_PREVIEWS[preset.id]} {...PRESET_STAGE} fps={PREVIEW_FPS} stillFrame={STILL_FRAMES[group.id]} themed />
            {preset.label}
          </button>
        ))}
      </div>
      </div>
      ))}
    </Section>
  )
}

const FIRE: LayerFire = { height: 200, heat: 60, color: '#ff7a1a' }

/** Flames that rise from the layer. */
function FireProperties({ layer, onUpdate }: { layer: Layer; onUpdate: (patch: LayerPatch, coalesceKey?: string) => void }) {
  const { fire } = layer
  const set = (change: Partial<LayerFire>, key?: string) => onUpdate({ fire: { ...FIRE, ...fire, ...change } }, key && `fire-${key}-${layer.id}`)
  return (
    <Section id="fire" title="Fire" defaultOpen={!!fire}>
      <label className={styles.check}>
        <input type="checkbox" checked={!!fire} onChange={(event) => (event.target.checked ? set({}) : onUpdate({ fire: undefined }))} data-testid="prop-fire" />
        <span>
          Set it on fire
          <small>Flames follow its shape and keep burning</small>
        </span>
      </label>
      {fire && (
        <>
          <SliderRow label="Height" unit="px" min={20} max={900} value={fire.height} onChange={(height) => set({ height }, 'height')} testId="fire-height" />
          <SliderRow label="Heat" unit="%" min={1} max={100} value={fire.heat} onChange={(heat) => set({ heat }, 'heat')} testId="fire-heat" />
          <Row label="Flames">
            <ColorField label="Colour of the flames" value={fire.color} onCommit={(color) => set({ color }, 'color')} testId="fire-color" />
          </Row>
          <label className={styles.check}>
            <input type="checkbox" checked={fire.only ?? false} onChange={(event) => set({ only: event.target.checked || undefined })} data-testid="fire-only" />
            <span>Only show the flames</span>
          </label>
          <label className={styles.check}>
            <input type="checkbox" checked={fire.down ?? false} onChange={(event) => set({ down: event.target.checked || undefined })} data-testid="fire-down" />
            <span>Burn downwards</span>
          </label>
        </>
      )}
    </Section>
  )
}

const SOLID: LayerSolid = { depth: 40, edge: 6, material: 'gloss', light: 0, floor: 0 }
const MATERIAL_NAMES: Record<SolidMaterial, string> = { matte: 'Matte', gloss: 'Glossy', metal: 'Metal', chrome: 'Chrome', gold: 'Gold' }
/** Seen from the front no thickness shows, so a new object is turned a little. */
const FIRST_LOOK = { tiltX: -10, tiltY: 28 }

/** Thickness, material and light: turns any layer into a solid object. */
function SolidProperties({ layer, shown, onUpdate }: { layer: Layer; shown: Layer; onUpdate: (patch: LayerPatch, coalesceKey?: string) => void }) {
  const { solid } = layer
  const set = (change: Partial<LayerSolid>, key?: string) => onUpdate({ solid: { ...SOLID, ...solid, ...change } }, key && `solid-${key}-${layer.id}`)
  const make = () => {
    const facing = !shown.tiltX && !shown.tiltY && !layer.animation.tracks.tiltX && !layer.animation.tracks.tiltY
    const depth = Math.round(clamp(Math.min(shown.width, shown.height) * 0.16, 12, 120))
    onUpdate({ solid: { ...SOLID, depth, edge: Math.max(2, Math.round(depth * 0.14)) }, ...(facing ? FIRST_LOOK : {}) })
  }
  return (
    <Section id="solid" title="3D object" defaultOpen={!!solid}>
      <label className={styles.check}>
        <input type="checkbox" checked={!!solid} onChange={(event) => (event.target.checked ? make() : onUpdate({ solid: undefined }))} data-testid="prop-solid" />
        <span>
          Make it solid
          <small>Real thickness, material, light and reflections</small>
        </span>
      </label>
      {solid && (
        <>
          <Row label="Material">
            <select className={styles.select} value={solid.material} aria-label="Material" onChange={(event) => set({ material: event.target.value as SolidMaterial })} data-testid="solid-material">
              {SOLID_MATERIALS.map((id) => <option key={id} value={id}>{MATERIAL_NAMES[id]}</option>)}
            </select>
          </Row>
          <SliderRow label="Thickness" unit="px" min={1} max={300} value={Math.round(solid.depth)} onChange={(depth) => set({ depth }, 'depth')} testId="solid-depth" />
          <SliderRow label="Soft edges" unit="px" min={0} max={40} value={Math.round(solid.edge)} onChange={(edge) => set({ edge }, 'edge')} testId="solid-edge" />
          <SliderRow label="Turn" unit="°" min={-75} max={75} value={Math.round(shown.tiltY ?? 0)} onChange={(tiltY) => onUpdate({ tiltY }, `solid-turn-${layer.id}`)} testId="solid-turn" />
          <SliderRow label="Lean" unit="°" min={-75} max={75} value={Math.round(shown.tiltX ?? 0)} onChange={(tiltX) => onUpdate({ tiltX }, `solid-lean-${layer.id}`)} testId="solid-lean" />
          <SliderRow label="Light" unit="°" min={-180} max={180} value={Math.round(solid.light)} onChange={(light) => set({ light }, 'light')} testId="solid-light" />
          <SliderRow label="Floor" unit="%" min={0} max={100} value={solid.floor} onChange={(floor) => set({ floor }, 'floor')} testId="solid-floor" />
        </>
      )}
    </Section>
  )
}

/** Outline and shadow, for every kind of layer. */
function EffectProperties({ layer, onUpdate }: { layer: Layer; onUpdate: (patch: LayerPatch, coalesceKey?: string) => void }) {
  const { shadow } = layer
  return (
    <Section id="effects" title="Outline and shadow" defaultOpen={layer.strokeWidth > 0 || shadow !== null}>
      <Row label="Outline">
        <NumberField label="px" value={layer.strokeWidth} min={0} max={LIMITS.maxStrokeWidth} onCommit={(strokeWidth) => onUpdate({ strokeWidth })} testId="prop-stroke-width" />
        <ColorField
          label="Outline colour"
          value={layer.strokeColor}
          // Picking a colour for an outline that isn't there yet should show one.
          onCommit={(strokeColor) => onUpdate({ strokeColor, ...(layer.strokeWidth === 0 ? { strokeWidth: 4 } : {}) }, `stroke-${layer.id}`)}
          testId="prop-stroke-color"
        />
      </Row>
      <Row label="Shadow">
        <label className={styles.toggle}>
          <input
            type="checkbox"
            checked={shadow !== null}
            onChange={(event) => onUpdate({ shadow: event.target.checked ? { color: '#000000', blur: 12, offsetX: 0, offsetY: 4 } : null })}
            data-testid="prop-shadow"
          />
          Shadow or glow
        </label>
      </Row>
      {shadow && (
        <>
          <Row label="Blur">
            <NumberField label="px" value={shadow.blur} min={0} max={LIMITS.maxShadowBlur} onCommit={(blur) => onUpdate({ shadow: { ...shadow, blur } })} testId="prop-shadow-blur" />
            <ColorField label="Shadow colour" value={shadow.color} onCommit={(color) => onUpdate({ shadow: { ...shadow, color } }, `shadow-${layer.id}`)} testId="prop-shadow-color" />
          </Row>
          <Row label="Offset">
            <NumberField label="X" value={shadow.offsetX} min={-LIMITS.maxShadowOffset} max={LIMITS.maxShadowOffset} onCommit={(offsetX) => onUpdate({ shadow: { ...shadow, offsetX } })} />
            <NumberField label="Y" value={shadow.offsetY} min={-LIMITS.maxShadowOffset} max={LIMITS.maxShadowOffset} onCommit={(offsetY) => onUpdate({ shadow: { ...shadow, offsetY } })} />
          </Row>
        </>
      )}
    </Section>
  )
}

function TextProperties({ layer, onUpdate }: { layer: TextLayer; onUpdate: (patch: LayerPatch, coalesceKey?: string) => void }) {
  const textRef = useRef<HTMLTextAreaElement>(null)
  const focusRequest = useEditorStore((state) => state.textFocusRequest)
  const initialRequest = useRef(focusRequest)

  useEffect(() => {
    if (focusRequest === initialRequest.current && focusRequest === 0) return
    textRef.current?.focus()
    textRef.current?.select()
  }, [focusRequest])

  return (
    <Section id="text" title={layer.captions ? 'Captions' : 'Text'}>
      {layer.captions && <CaptionStyleProperties layer={layer} onUpdate={onUpdate} />}
      {layer.captions ? <CaptionList layer={layer} captions={layer.captions} onUpdate={onUpdate} /> : <Row label="Text">
        <textarea
          ref={textRef}
          className={styles.textarea}
          value={layer.text}
          maxLength={LIMITS.textLength}
          rows={3}
          aria-label="Text content"
          data-testid="prop-text"
          onKeyDown={(event) => {
            // Out of the text, so that the editor's own keys work again.
            if (event.key === 'Escape') event.currentTarget.blur()
          }}
          onChange={(event) => onUpdate({ text: event.target.value }, `text-${layer.id}`)}
        />
      </Row>}
      {!layer.captions && <WordFormatBar layer={layer} onUpdate={onUpdate} field={textRef} />}
      <Row label="Font">
        <NumberField
          label="Aa"
          value={layer.fontSize}
          min={LIMITS.minFontSize}
          max={LIMITS.maxFontSize}
          onCommit={(fontSize) => onUpdate({ fontSize })}
          testId="prop-font-size"
        />
        <select
          className={styles.select}
          value={layer.fontStyle}
          aria-label="Font style"
          onChange={(event) => onUpdate({ fontStyle: event.target.value as TextLayer['fontStyle'] })}
        >
          <option value="normal">Regular</option>
          <option value="bold">Bold</option>
          <option value="italic">Italic</option>
          <option value="italic bold">Bold italic</option>
        </select>
      </Row>
      <Row label="Style">
        <select
          className={styles.select}
          value=""
          aria-label="Text style"
          data-testid="text-style"
          onChange={(event) => {
            const style = TEXT_STYLES.find((candidate) => candidate.id === event.target.value)
            if (style) onUpdate(styledFor(style, layer.fontSize))
          }}
        >
          <option value="" disabled>
            Apply a style…
          </option>
          {TEXT_STYLES.map((style) => (
            <option key={style.id} value={style.id}>
              {style.label}
            </option>
          ))}
        </select>
      </Row>
      <Row label="Font">
        <select className={styles.select} value={fontOf(layer.fontFamily)} style={{ fontFamily: layer.fontFamily }} aria-label="Font" data-testid="text-font" onChange={(event) => onUpdate({ fontFamily: event.target.value })}>
          {!FONTS.some((font) => font.family === fontOf(layer.fontFamily)) && <option value={layer.fontFamily}>{layer.fontFamily.split(',')[0]}</option>}
          {FONTS.map((font) => (
            <option key={font.label} value={font.family} style={{ fontFamily: font.family, fontSize: 15 }}>
              {font.label}
            </option>
          ))}
        </select>
      </Row>
      <Row label="Align">
        <div className={styles.segmented} role="radiogroup" aria-label="Text alignment">
          {(['left', 'center', 'right'] as const).map((align) => (
            <button
              key={align}
              type="button"
              role="radio"
              aria-checked={layer.align === align}
              data-active={layer.align === align || undefined}
              onClick={() => onUpdate({ align })}
            >
              {align[0].toUpperCase() + align.slice(1)}
            </button>
          ))}
        </div>
      </Row>
      <SpacingProperties layer={layer} onUpdate={onUpdate} />
    </Section>
  )
}

function MultiSelection({ layers }: { layers: Layer[] }) {
  const updateLayers = useProjectStore((state) => state.updateLayers)
  const editLayers = useProjectStore((state) => state.editLayers)
  const frame = useEditorStore((state) => state.currentFrame)
  const removeLayers = useProjectStore((state) => state.removeLayers)
  const allVisible = layers.every((layer) => layer.visible)
  const allLocked = layers.every((layer) => layer.locked)
  const groupIds = new Set(layers.map((layer) => layer.groupId))
  const isOneGroup = groupIds.size === 1 && !groupIds.has(null)
  const primary = resolveLayerAtFrame(layers[layers.length - 1], frame)
  const setFill = (fill: string) => editLayers(new Map(layers.map((layer) => [layer.id, { fill }])), frame, { coalesceKey: 'fill-selection' })
  const patchAll = (patch: LayerPatch) => updateLayers(new Map(layers.map((layer) => [layer.id, patch])))

  return (
    <>
    <div className={styles.group}>
      <p className={styles.note}>{isOneGroup ? `Group of ${layers.length} layers` : `${layers.length} layers selected`}</p>
      <Row label="Fill">
        <ColorField label="Fill colour" value={primary.fill} onCommit={setFill} />
      </Row>
      <Row label="Layers">
        <IconButton label={allVisible ? 'Hide all' : 'Show all'} icon={allVisible ? <Icons.Eye /> : <Icons.EyeOff />} onClick={() => patchAll({ visible: !allVisible })} />
        <IconButton label={allLocked ? 'Unlock all' : 'Lock all'} icon={allLocked ? <Icons.Lock /> : <Icons.Unlock />} onClick={() => patchAll({ locked: !allLocked })} />
        <IconButton label="Delete selected" icon={<Icons.Trash />} onClick={() => removeLayers(layers.map((layer) => layer.id))} />
      </Row>
      <Row label="Group">
        <button type="button" className={styles.actionButton} onClick={groupSelection} disabled={isOneGroup} title="Ctrl + G" data-testid="group-layers">
          Group
        </button>
        <button
          type="button"
          className={styles.actionButton}
          onClick={ungroupSelection}
          disabled={layers.every((layer) => layer.groupId === null)}
          title="Ctrl + Shift + G"
          data-testid="ungroup-layers"
        >
          Ungroup
        </button>
      </Row>
      <LookButtons />
    </div>
    <ProAnimations layers={layers} />
    <PresetPicker layers={layers} />
    </>
  )
}

function ProjectSettings() {
  const project = useProjectStore((state) => state.project)
  const scene = useProjectStore(selectActiveScene)
  const slots = photoSlots(scene.layers).filter((layer) => layer.visible && !layer.locked).length
  const setProjectDialog = useEditorStore((state) => state.setProjectDialog)
  const updateProjectSettings = useProjectStore((state) => state.updateProjectSettings)
  const updateActiveScene = useProjectStore((state) => state.updateActiveScene)

  return (
    <>
      {slots > 0 ? (
        <div className={styles.group}>
          <PhotoButton className={styles.actionButton} multiple onFiles={fillPhotoSlots} testId="fill-photos">
            <Icons.Image /> {slots === 1 ? 'Add your photo or video' : `Add your ${slots} photos or videos`}
          </PhotoButton>
          <p className={styles.note}>Then select any text to change its words.</p>
        </div>
      ) : (
        <p className={styles.note}>Nothing selected. These settings are for the whole video.</p>
      )}
      <Section id="canvas" title="Canvas">
        <Row label="Resolution">
          <NumberField label="W" value={project.width} min={LIMITS.minCanvasSize} max={LIMITS.maxCanvasSize} decimals={0} onCommit={(width) => updateProjectSettings({ width })} testId="project-width" />
          <NumberField label="H" value={project.height} min={LIMITS.minCanvasSize} max={LIMITS.maxCanvasSize} decimals={0} onCommit={(height) => updateProjectSettings({ height })} testId="project-height" />
        </Row>
        <Row label="Background">
          <ColorField label="Background colour" value={scene.background} onCommit={(background) => updateActiveScene({ background })} testId="scene-background" />
        </Row>
        <button type="button" className={styles.actionButton} style={{ width: '100%', marginTop: 8 }} onClick={() => setProjectDialog('resize')} data-testid="open-resize">
          <Icons.Resize /> Make other sizes
        </button>
      </Section>
      <Section id="timing" title="Timing">
        <Row label="Frame rate">
          <NumberField label="fps" value={project.fps} min={LIMITS.minFps} max={LIMITS.maxFps} decimals={0} onCommit={(fps) => updateProjectSettings({ fps })} testId="project-fps" />
          <span />
        </Row>
        <Row label="Duration">
          <NumberField label="fr" value={scene.durationFrames} min={1} max={LIMITS.maxDurationFrames} decimals={0} onCommit={(durationFrames) => updateActiveScene({ durationFrames })} testId="scene-duration" />
          <span className={styles.hint}>{(scene.durationFrames / project.fps).toFixed(2)}s</span>
        </Row>
      </Section>
    </>
  )
}
