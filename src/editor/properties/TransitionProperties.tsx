import { useState } from 'react'
import { Icons } from '../../components/icons'
import { MotionPreview } from '../../components/ui/MotionPreview'
import { NumberField } from '../../components/ui/NumberField'
import { Section } from '../../components/ui/Section'
import { createLayerTransition, CURVE_LABELS, LAYER_TRANSITIONS, layerEnd, neighbourOf, TRANSITION_SECONDS, transitionOn } from '../../engine/layer-transitions'
import type { TransitionSide } from '../../engine/layer-transitions'
import { layerTransitionPreview, PRESET_STAGE, PREVIEW_FPS } from '../../engine/preset-previews'
import { PHOTO_SLOT_ID } from '../../engine/picture-frames'
import { LIMITS, TRANSITION_CURVES } from '../../engine/types'
import type { HiddenState, Layer, LayerTransition, TransitionKind } from '../../engine/types'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { clamp } from '../../utils/math'
import styles from './PropertiesPanel.module.css'

const previewsFor = (side: TransitionSide) => Object.fromEntries(LAYER_TRANSITIONS.map(({ id }) => [id, layerTransitionPreview(id, side)])) as Record<TransitionKind, ReturnType<typeof layerTransitionPreview>>
const PREVIEWS = { enter: previewsFor('enter'), exit: previewsFor('exit') }

/** Seconds of the scene shown before and after a transition when it is played. */
const LEAD_SECONDS = 0.4

/**
 * Plays one transition of a layer on the canvas. The playhead goes back to where
 * it was, or, if the layer would be hidden there, to where it is in place.
 */
function showTransition(id: string, side: TransitionSide, play: boolean): void {
  const state = useProjectStore.getState()
  const { layers, durationFrames } = selectActiveScene(state)
  const layer = layers.find((candidate) => candidate.id === id)
  const transition = layer && transitionOn(layers, layer, side)
  if (!layer || !transition) return
  const lead = LEAD_SECONDS * state.project.fps
  const joinedExit = side === 'exit' && transition.overlap > 0
  const start = side === 'enter' ? layer.inFrame : layerEnd(layer, durationFrames) - transition.frames
  const from = Math.round(clamp(start - lead, 0, durationFrames - 1))
  const { currentFrame, playPart, showPart, setFrame } = useEditorStore.getState()
  const before = playPart?.back ?? currentFrame
  const during = before >= start && before < start + transition.frames
  const back = during ? clamp(Math.round(side === 'enter' ? start + transition.frames : start - 1), 0, durationFrames - 1) : before
  if (play) showPart(from, Math.round(Math.min(durationFrames, start + transition.frames + (side === 'enter' || joinedExit ? lead : lead / 2))), back)
  else setFrame(back, durationFrames)
}

/** How the selected layers arrive and leave. */
export function TransitionProperties({ layers }: { layers: Layer[] }) {
  const [side, setSide] = useState<TransitionSide>('enter')
  const project = useProjectStore((state) => state.project)
  const scene = useProjectStore(selectActiveScene)
  const setTransitions = useProjectStore((state) => state.setTransitions)
  const isPlayingPart = useEditorStore((state) => state.isPlaying && state.playPart !== null)
  const setPlaying = useEditorStore((state) => state.setPlaying)
  const primary = layers[layers.length - 1]
  const pictures = primary.type === 'image' && primary.assetId !== PHOTO_SLOT_ID
    ? [project.assets.find((asset) => asset.id === primary.assetId)?.dataUrl ?? '', project.assets.find((asset) => asset.id !== primary.assetId && asset.id !== PHOTO_SLOT_ID)?.dataUrl ?? '']
    : undefined
  const ids = layers.map((layer) => layer.id)
  const shown = transitionOn(scene.layers, primary, side)
  const neighbour = neighbourOf(scene.layers, primary, side, project.fps)
  const { fps } = project

  const choose = (kind: TransitionKind | null) => {
    setTransitions(ids, side, (now, covers) => (kind ? { ...createLayerTransition(kind, side, project, covers), ...(now && { frames: now.frames }) } : null))
    // The canvas moves by itself here, so people who asked for less movement press Play instead.
    if (kind) showTransition(primary.id, side, !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    else if ( useEditorStore.getState().playPart) setPlaying(false)
  }
  const change = (patch: Partial<LayerTransition>, key: string) => setTransitions(ids, side, (now) => now && { ...now, ...patch }, { coalesceKey: `transition-${key}-${ids.join()}` })
  const changeState = (patch: (state: HiddenState) => Partial<HiddenState>, key: string) => setTransitions(ids, side, (now) => now && { ...now, state: { ...now.state, ...patch(now.state) } }, { coalesceKey: `transition-${key}-${ids.join()}` })

  return (
    <Section id="transitions" title="Transitions">
      <div className={styles.segmented} role="radiogroup" aria-label="Which end">
        {(['enter', 'exit'] as const).map((option) => (
          <button key={option} type="button" role="radio" aria-checked={side === option} data-active={side === option || undefined} onClick={() => setSide(option)} data-testid={`transition-side-${option}`}>
            {option === 'enter' ? 'In' : 'Out'}
          </button>
        ))}
      </div>
      <div className={styles.presets} style={{ marginTop: 10 }}>
        <button type="button" className={styles.preset} aria-pressed={!shown} onClick={() => choose(null)} data-testid="layer-transition-none">
          <span className={styles.noneStage} aria-hidden="true" />
          None
        </button>
        {LAYER_TRANSITIONS.map(({ id, label }) => {
          const { layers: sample, stillFrame } = PREVIEWS[side][id]
          return (
            <button
              key={id}
              type="button"
              className={styles.preset}
              aria-pressed={shown?.kind === id}
              disabled={id === 'crossfade' && !neighbour}
              title={id === 'crossfade' && !neighbour ? `Needs a clip right ${side === 'enter' ? 'before' : 'after'} this one` : undefined}
              onClick={() => choose(id)}
              data-testid={`layer-transition-${id}`}
            >
              <MotionPreview layers={sample} {...PRESET_STAGE} fps={PREVIEW_FPS} stillFrame={stillFrame} pictures={pictures} themed />
              {label}
            </button>
          )
        })}
      </div>
      {!shown && !neighbour && <p className={styles.sideNote}>Crossfade needs a clip that {side === 'enter' ? 'ends where this one starts' : 'starts where this one ends'}.</p>}
      {shown && (
        <>
          <div className={styles.row} style={{ marginTop: 14 }}>
            <span className={styles.rowLabel}>Duration</span>
            <div className={styles.rowFields}>
              <input
                type="range"
                className={styles.slider}
                min={TRANSITION_SECONDS.min}
                max={TRANSITION_SECONDS.max}
                step={0.05}
                value={shown.frames / fps}
                aria-label="Duration slider"
                onChange={(event) => change({ frames: Math.max(1, Math.round(Number(event.target.value) * fps)) }, 'frames')}
              />
              <NumberField label="s" value={shown.frames / fps} min={1 / fps} max={LIMITS.maxDurationFrames / fps} onCommit={(value) => change({ frames: Math.max(1, Math.round(value * fps)) }, 'frames')} testId="transition-seconds" />
            </div>
          </div>
          {shown.kind !== 'crossfade' && shown.kind !== 'fade' && (
            <>
              <span className={styles.rowLabel} style={{ display: 'block', margin: '12px 0 6px' }}>
                Movement
              </span>
              <div className={styles.chips} role="group" aria-label="Movement">
                {TRANSITION_CURVES.map((curve) => (
                  <button key={curve} type="button" aria-pressed={shown.curve === curve} onClick={() => change({ curve }, 'curve')} data-testid={`transition-curve-${curve}`}>
                    {CURVE_LABELS[curve]}
                  </button>
                ))}
              </div>
            </>
          )}
          {shown.kind !== 'crossfade' && (
            <>
              <span className={styles.rowLabel} style={{ display: 'block', margin: '12px 0 6px' }}>
                {side === 'enter' ? 'Starts from' : 'Ends at'}
              </span>
              <div className={styles.rowFields}>
                <StateFields transition={shown} onChange={changeState} />
              </div>
            </>
          )}
          {shown.overlap > 0 && (
            <p className={styles.sideNote} data-testid="transition-joined">
              {side === 'enter' ? 'The clip before stays underneath until this one is in place.' : 'The next clip is already underneath while this one leaves.'}
            </p>
          )}
          <button type="button" className={styles.actionButton} style={{ width: '100%', marginTop: 12 }} onClick={() => (isPlayingPart ? setPlaying(false) : showTransition(primary.id, side, true))} data-testid="play-transition">
            {isPlayingPart ? <Icons.Pause /> : <Icons.Play />} {isPlayingPart ? 'Stop' : 'Play this transition'}
          </button>
        </>
      )}
    </Section>
  )
}

/** Only what this kind of transition uses. */
function StateFields({ transition: { kind, state }, onChange }: { transition: LayerTransition; onChange: (patch: (state: HiddenState) => Partial<HiddenState>, key: string) => void }) {
  const slides = kind.startsWith('slide')
  const axis = kind === 'slideUp' || kind === 'slideDown' ? 'y' : 'x'
  return (
    <>
      {slides && (
        <NumberField
          label="Distance"
          suffix="px"
          decimals={0}
          value={Math.abs(state[axis])}
          min={1}
          max={LIMITS.maxCoordinate}
          onCommit={(distance) => onChange((now) => ({ [axis]: distance * (now[axis] < 0 ? -1 : 1) }), 'distance')}
          testId="transition-distance"
        />
      )}
      {kind === 'rotate' && (
        <NumberField label="Turn" suffix="°" decimals={0} value={state.rotation} min={-LIMITS.maxTransitionTurn} max={LIMITS.maxTransitionTurn} onCommit={(rotation) => onChange(() => ({ rotation }), 'turn')} testId="transition-turn" />
      )}
      {(kind === 'zoomIn' || kind === 'zoomOut' || kind === 'scale' || kind === 'rotate') && (
        <NumberField label="Size" suffix="%" decimals={0} value={state.scale * 100} min={0} max={LIMITS.maxTransitionScale * 100} onCommit={(size) => onChange(() => ({ scale: size / 100 }), 'size')} testId="transition-size" />
      )}
      <NumberField label="Opacity" suffix="%" decimals={0} value={state.opacity * 100} min={0} max={100} onCommit={(opacity) => onChange(() => ({ opacity: opacity / 100 }), 'opacity')} testId="transition-opacity" />
    </>
  )
}
