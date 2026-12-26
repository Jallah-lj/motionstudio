import type { ReactNode } from 'react'
import { Icons } from '../../components/icons'
import { ColorField } from '../../components/ui/ColorField'
import { LookGrid } from '../../components/ui/LookGrid'
import { NumberField } from '../../components/ui/NumberField'
import { Section } from '../../components/ui/Section'
import { autoLight } from '../../engine/auto-light'
import { CAPTION_MOTION_LABELS } from '../../engine/captions'
import { cropToAspect, GRADIENTS, NEUTRAL_ADJUST, SIGNED } from '../../engine/layer-looks'
import { LIMITS } from '../../engine/types'
import type { CaptionCue, ImageLayer, Layer, LayerPatch, PictureAdjust, PictureCrop, TextLayer, VideoLayer } from '../../engine/types'
import { usePictureSample } from '../../hooks/usePictureSample'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, selectLayers, useProjectStore } from '../../stores/project-store'
import { formatClock } from '../../utils/format'
import styles from './PropertiesPanel.module.css'

type Update = (patch: LayerPatch, coalesceKey?: string) => void

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={styles.row}>
      <span className={styles.rowLabel}>{label}</span>
      <div className={styles.rowFields}>{children}</div>
    </div>
  )
}

interface SliderProps {
  label: string
  value: number
  min: number
  max: number
  unit?: string
  onChange: (value: number) => void
  testId: string
}

function SliderRow({ label, value, min, max, unit = '', onChange, testId }: SliderProps) {
  return (
    <Row label={label}>
      <input type="range" className={styles.slider} min={min} max={max} value={value} aria-label={`${label} slider`} onChange={(event) => onChange(Number(event.target.value))} />
      <NumberField label={unit} value={value} min={min} max={max} decimals={0} onCommit={onChange} testId={testId} />
    </Row>
  )
}

const SPEEDS = [0.25, 0.5, 1, 1.5, 2, 4]

export function SpeedProperties({ layer, onUpdate }: { layer: VideoLayer; onUpdate: Update }) {
  const setVideoSpeed = useProjectStore((state) => state.setVideoSpeed)
  return (
    <Section id="speed" title="Speed">
      <div className={styles.chips} role="group" aria-label="Speed">
        {SPEEDS.map((speed) => (
          <button key={speed} type="button" aria-pressed={layer.speed === speed} onClick={() => setVideoSpeed(layer.id, speed)} data-testid={`speed-${speed}`}>
            {speed}×
          </button>
        ))}
      </div>
      <Row label="Exact">
        <NumberField label="×" value={layer.speed} min={LIMITS.minSpeed} max={LIMITS.maxSpeed} decimals={2} onCommit={(speed) => setVideoSpeed(layer.id, speed)} testId="prop-speed" />
        <span className={styles.hint}>{layer.speed < 1 ? 'Slow motion' : layer.speed > 1 ? 'Faster' : 'Normal'}</span>
      </Row>
      {layer.speed < 1 && (
        <label className={styles.check}>
          <input type="checkbox" checked={layer.smooth} onChange={(event) => onUpdate({ smooth: event.target.checked })} data-testid="prop-smooth" />
          <span>
            Smooth slow motion
            <small>Blends the pictures in the exported video</small>
          </span>
        </label>
      )}
    </Section>
  )
}

const SHAPES: { label: string; aspect: number | null; radius?: number }[] = [
  { label: 'Whole', aspect: null },
  { label: '1:1', aspect: 1 },
  { label: '4:5', aspect: 4 / 5 },
  { label: '9:16', aspect: 9 / 16 },
  { label: '16:9', aspect: 16 / 9 },
  { label: 'Circle', aspect: 1, radius: 1 },
]
const NO_CROP: PictureCrop = { left: 0, top: 0, right: 0, bottom: 0, radius: 0 }

const SLIDERS: { title: string; sliders: [keyof PictureAdjust, string][] }[] = [
  { title: 'Skin', sliders: [['skin', 'Smooth skin']] },
  { title: 'Light', sliders: [['brightness', 'Brightness'], ['contrast', 'Contrast'], ['highlights', 'Highlights'], ['shadows', 'Shadows']] },
  { title: 'Colour', sliders: [['saturation', 'Saturation'], ['warmth', 'Warmth'], ['tint', 'Tint'], ['tone', 'Cinema tone']] },
  { title: 'Finish', sliders: [['glow', 'Glow'], ['fade', 'Fade'], ['grain', 'Film grain'], ['vignette', 'Vignette'], ['blur', 'Blur']] },
]

/** Light, colours and cropping of a photo or video. */
export function PictureProperties({ layer, onUpdate }: { layer: ImageLayer | VideoLayer; onUpdate: Update }) {
  const project = useProjectStore((state) => state.project)
  const adjust = layer.adjust ?? NEUTRAL_ADJUST
  const crop = layer.crop ?? NO_CROP
  const setAdjust = (patch: Partial<PictureAdjust>) => onUpdate({ adjust: { ...adjust, ...patch } }, `adjust-${layer.id}`)
  const setCrop = (patch: Partial<PictureCrop>) => onUpdate({ crop: { ...crop, ...patch } }, `crop-${layer.id}`)
  const applyToAll = () => {
    const { updateLayers } = useProjectStore.getState()
    const pictures = selectLayers(useProjectStore.getState()).filter((other) => (other.type === 'image' || other.type === 'video') && !other.locked)
    updateLayers(new Map(pictures.map((other) => [other.id, { adjust: layer.adjust }])))
    useEditorStore.getState().notify('success', `Used these colours on ${pictures.length} photo${pictures.length === 1 ? '' : 's'} and videos.`)
  }
  const sample = usePictureSample(project, layer)
  const fixLight = () => {
    const pixels = sample?.getContext('2d')?.getImageData(0, 0, sample.width, sample.height).data
    // Finishing touches and smooth skin stay as they were.
    if (pixels) onUpdate({ adjust: { ...autoLight(pixels), tone: adjust.tone, glow: adjust.glow, fade: adjust.fade, grain: adjust.grain, skin: adjust.skin, vignette: adjust.vignette, blur: adjust.blur } })
  }

  return (
    <>
      <Section id="colour" title="Light and colour">
        <button type="button" className={styles.actionButton} style={{ width: '100%', marginBottom: 14 }} disabled={!sample} onClick={fixLight} data-testid="fix-light">
          <Icons.AutoEdit /> Fix the light
        </button>
        <LookGrid sample={sample} value={layer.adjust} onChoose={(look) => onUpdate({ adjust: look })} />
        {SLIDERS.map(({ title, sliders }) => (
          <div key={title}>
            <h4 className={styles.groupTitle}>{title}</h4>
            {sliders.map(([name, label]) => (
              <SliderRow key={name} label={label} value={adjust[name]} min={SIGNED.has(name) ? -100 : 0} max={100} onChange={(value) => setAdjust({ [name]: value })} testId={`adjust-${name}`} />
            ))}
          </div>
        ))}
        <button type="button" className={styles.actionButton} style={{ width: '100%' }} onClick={applyToAll} data-testid="adjust-all">
          Use on all photos and videos
        </button>
      </Section>
      <Section id="crop" title="Crop" defaultOpen={layer.crop !== null}>
        {!layer.locked && (
          <div className={styles.chips} role="group" aria-label="Size to canvas">
            {(['Fit', 'Fill'] as const).map((mode) => (
              <button type="button" key={mode} data-testid={'canvas-' + mode.toLowerCase()} onClick={() => {
                const source = (layer.type === 'image' ? project.assets : project.videoAssets).find(({ id }) => id === layer.assetId)
                if (!source) return
                const ratio = (mode === 'Fit' ? Math.min : Math.max)(project.width / source.width, project.height / source.height)
                const width = source.width * ratio
                const height = source.height * ratio
                onUpdate({
                  width, height, scale: 1, rotation: 0, x: (project.width - width) / 2, y: (project.height - height) / 2,
                  crop: mode === 'Fit' ? null : cropToAspect(width, height, project.width / project.height),
                })
              }}>{mode} to canvas</button>
            ))}
          </div>
        )}
        <div className={styles.chips} role="group" aria-label="Crop shape">
          {SHAPES.map(({ label, aspect, radius }) => (
            <button key={label} type="button" onClick={() => onUpdate({ crop: aspect === null ? null : cropToAspect(layer.width, layer.height, aspect, radius) })} data-testid={`crop-${label}`}>
              {label}
            </button>
          ))}
        </div>
        {(['left', 'right', 'top', 'bottom'] as const).map((side) => (
          <SliderRow key={side} label={side[0].toUpperCase() + side.slice(1)} unit="%" value={Math.round(crop[side] * 100)} min={0} max={LIMITS.maxCrop * 100} onChange={(percent) => setCrop({ [side]: percent / 100 })} testId={`crop-${side}`} />
        ))}
        <SliderRow label="Corners" unit="%" value={Math.round(crop.radius * 100)} min={0} max={100} onChange={(percent) => setCrop({ radius: percent / 100 })} testId="crop-radius" />
      </Section>
    </>
  )
}

export function GradientProperties({ layer, onUpdate }: { layer: Exclude<Layer, ImageLayer | VideoLayer>; onUpdate: Update }) {
  const { gradient } = layer
  const set = (patch: Partial<NonNullable<Layer['gradient']>>) => gradient && onUpdate({ gradient: { ...gradient, ...patch } }, `gradient-${layer.id}`)
  return (
    <>
      <Row label="Gradient">
        <select
          className={styles.select}
          value={gradient?.type ?? 'none'}
          aria-label="Gradient"
          data-testid="prop-gradient"
          onChange={(event) => {
            const type = event.target.value
            const preset = GRADIENTS.find(({ id }) => id === type)
            if (preset) onUpdate({ fill: preset.fill, gradient: preset.gradient })
            else if (type === 'none') onUpdate({ gradient: null })
            else onUpdate({ gradient: { angle: 90, color: '#ffffff', startOpacity: 1, endOpacity: 1, ...gradient, type: type as 'linear' | 'radial' } })
          }}
        >
          <option value="none">None</option>
          <option value="linear">Straight</option>
          <option value="radial">Round</option>
          <optgroup label="Ready-made">
            {GRADIENTS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
          </optgroup>
        </select>
      </Row>
      {gradient && (
        <>
          <Row label="To colour">
            <ColorField label="Gradient end colour" value={gradient.color} onCommit={(color) => set({ color })} testId="gradient-color" />
          </Row>
          {gradient.type === 'linear' && <SliderRow label="Angle" unit="°" value={gradient.angle} min={0} max={359} onChange={(angle) => set({ angle })} testId="gradient-angle" />}
          <Row label="Opacity">
            <NumberField label="From" value={Math.round(gradient.startOpacity * 100)} min={0} max={100} decimals={0} onCommit={(value) => set({ startOpacity: value / 100 })} testId="gradient-start-opacity" />
            <NumberField label="To" value={Math.round(gradient.endOpacity * 100)} min={0} max={100} decimals={0} onCommit={(value) => set({ endOpacity: value / 100 })} testId="gradient-end-opacity" />
          </Row>
        </>
      )}
    </>
  )
}

/** How the spoken word stands out. */
export function CaptionStyleProperties({ layer, onUpdate }: { layer: TextLayer; onUpdate: Update }) {
  const { captionStyle } = layer
  const color = captionStyle?.color ?? '#ffd54a'
  return (
    <>
      <div className={styles.chips} role="group" aria-label="Spoken word">
        <button type="button" aria-pressed={captionStyle === null} onClick={() => onUpdate({ captionStyle: null })} data-testid="caption-motion-none">
          Not marked
        </button>
        {CAPTION_MOTION_LABELS.map(([motion, label]) => (
          <button key={motion} type="button" aria-pressed={captionStyle?.motion === motion} onClick={() => onUpdate({ captionStyle: { motion, color } })} data-testid={`caption-motion-${motion}`}>
            {label}
          </button>
        ))}
      </div>
      {captionStyle && (
        <Row label="Word colour">
          <ColorField label="Spoken word colour" value={color} onCommit={(next) => onUpdate({ captionStyle: { ...captionStyle, color: next.slice(0, 7) } }, `caption-color-${layer.id}`)} testId="caption-color" />
        </Row>
      )}
    </>
  )
}

/** Long videos have thousands of captions; only those around the playhead are listed. */
const LISTED = 100

export function CaptionList({ layer, captions, onUpdate }: { layer: TextLayer; captions: CaptionCue[]; onUpdate: Update }) {
  const fps = useProjectStore((state) => state.project.fps)
  const duration = useProjectStore((state) => selectActiveScene(state).durationFrames)
  const setFrame = useEditorStore((state) => state.setFrame)
  const frame = useEditorStore((state) => state.currentFrame)
  const current = captions.findIndex((cue) => frame < cue.end)
  const first = Math.max(0, Math.min((current === -1 ? captions.length : current) - LISTED / 2, captions.length - LISTED))
  const change = (index: number, text: string) => {
    if (text !== captions[index].text) onUpdate({ captions: captions.map((cue, other) => (other === index ? { ...cue, text } : cue)) })
  }
  return (
    <ol className={styles.captions} data-testid="caption-list">
      {captions.slice(first, first + LISTED).map((cue, offset) => {
        const index = first + offset
        return (
          <li key={`${layer.id}-${cue.start}-${cue.text}`} data-current={frame >= cue.start && frame < cue.end ? '' : undefined}>
            <button type="button" onClick={() => setFrame(cue.start, duration)} aria-label={`Go to caption ${index + 1}`}>
              {formatClock(cue.start / fps)}
            </button>
            <input
              className={styles.select}
              defaultValue={cue.text}
              maxLength={LIMITS.captionLength}
              aria-label={`Caption ${index + 1}`}
              data-testid="caption-text"
              onBlur={(event) => change(index, event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur()
              }}
            />
            <button type="button" onClick={() => onUpdate({ captions: captions.filter((_, other) => other !== index) })} aria-label={`Delete caption ${index + 1}`}>
              <Icons.Close />
            </button>
          </li>
        )
      })}
    </ol>
  )
}
