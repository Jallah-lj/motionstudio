import { useMemo, useState } from 'react'
import desert from '../../assets/samples/desert.webp'
import villa from '../../assets/samples/villa.webp'
import { createLayerTransition, CURVE_LABELS, cutsIn, LAYER_TRANSITIONS, neighbourOf, TRANSITION_SECONDS, transitionLabel, transitionOn } from '../../engine/layer-transitions'
import type { TransitionSide } from '../../engine/layer-transitions'
import { PHOTO_SLOT_ID } from '../../engine/picture-frames'
import { layerTransitionPreview, PRESET_STAGE, PREVIEW_FPS, TRANSITION_STAGE, transitionPreviewLayers } from '../../engine/preset-previews'
import { DIRECTIONS, isPro, POPULAR_TRANSITIONS, PRO_TRANSITIONS, proTransition, TRANSITION_GROUPS } from '../../engine/pro-transitions'
import { TRANSITIONS } from '../../engine/transitions'
import type { TransitionId } from '../../engine/transitions'
import { LIMITS, TRANSITION_CURVES } from '../../engine/types'
import type { HiddenState, LayerTransition, TransitionKind } from '../../engine/types'
import { showTransition } from '../../services/show-transition'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { useSelectionStore } from '../../stores/selection-store'
import { formatSeconds } from '../../utils/format'
import { Icons } from '../icons'
import { ColorField } from '../ui/ColorField'
import { MotionPreview } from '../ui/MotionPreview'
import { NumberField } from '../ui/NumberField'
import { TransitionPreview } from '../ui/TransitionPreview'
import styles from './TransitionGallery.module.css'

const GROUPS = [{ id: 'popular', label: 'Popular' }, ...TRANSITION_GROUPS, { id: 'basic', label: 'Basic' }, { id: 'screen', label: 'Shapes on top' }] as const
type Group = (typeof GROUPS)[number]['id']

const previewsFor = (side: TransitionSide) => new Map(LAYER_TRANSITIONS.map(({ id }) => [id as TransitionKind, layerTransitionPreview(id, side)]))
const BASIC = { enter: previewsFor('enter'), exit: previewsFor('exit') }
const SCREEN = new Map(TRANSITIONS.map(({ id }) => [id, transitionPreviewLayers(id)]))
const ALL: readonly { id: TransitionKind; label: string }[] = [...PRO_TRANSITIONS, ...LAYER_TRANSITIONS]

function kindsIn(group: Group): readonly { id: TransitionKind; label: string }[] {
  if (group === 'popular') return POPULAR_TRANSITIONS.map((id) => ({ id, label: transitionLabel(id) }))
  if (group === 'basic') return LAYER_TRANSITIONS
  return PRO_TRANSITIONS.filter((entry) => entry.group === group)
}

/** It opens where the transition in use is, so that it can be seen among its kind. */
function firstGroup(): Group {
  const { layers } = selectActiveScene(useProjectStore.getState())
  const id = useSelectionStore.getState().selectedIds.at(-1)
  const layer = layers.find((candidate) => candidate.id === id)
  const kind = layer && (transitionOn(layers, layer, 'enter') ?? transitionOn(layers, layer, 'exit'))?.kind
  if (!kind || (POPULAR_TRANSITIONS as readonly string[]).includes(kind)) return 'popular'
  return isPro(kind) ? proTransition(kind).group : 'basic'
}

/** Every transition, for a cut between two clips or for how one thing arrives and leaves. The only place they are chosen. */
export function TransitionGallery({ onScreenShapes }: { onScreenShapes: (id: TransitionId) => void }) {
  const [group, setGroupNow] = useState<Group>(firstGroup)
  const [search, setSearch] = useState('')
  const [wantedSide, setSide] = useState<TransitionSide>('enter')
  const project = useProjectStore((state) => state.project)
  const scene = useProjectStore(selectActiveScene)
  const setTransitions = useProjectStore((state) => state.setTransitions)
  const transitionEverywhere = useProjectStore((state) => state.transitionEverywhere)
  const selectedIds = useSelectionStore((state) => state.selectedIds)
  const currentFrame = useEditorStore((state) => (selectedIds.length === 0 && !state.isPlaying ? state.currentFrame : -1))
  const isPlayingPart = useEditorStore((state) => state.isPlaying && state.playPart !== null)
  const setPlaying = useEditorStore((state) => state.setPlaying)
  const notify = useEditorStore((state) => state.notify)
  const { fps } = project

  const cuts = useMemo(() => cutsIn(scene.layers, project), [scene.layers, project])
  // With nothing selected it is about the cut closest to the playhead. While that moves by itself, the last one stays.
  const [lastFrame, setLastFrame] = useState(0)
  if (currentFrame >= 0 && currentFrame !== lastFrame) setLastFrame(currentFrame)
  const selected = scene.layers.filter(({ id }) => selectedIds.includes(id))
  const cut = selected.length > 0 ? undefined : [...cuts].sort((a, b) => Math.abs(a.inFrame - lastFrame) - Math.abs(b.inFrame - lastFrame))[0]
  const targets = cut ? [cut] : selected
  const primary = targets.at(-1)
  const side = cut ? 'enter' : wantedSide
  const ids = targets.map(({ id }) => id)
  const shown = primary ? transitionOn(scene.layers, primary, side) : null
  const neighbour = primary ? neighbourOf(scene.layers, primary, side, fps) : null

  const pictureOf = (assetId: string | undefined) => (assetId && assetId !== PHOTO_SLOT_ID ? project.assets.find((asset) => asset.id === assetId)?.dataUrl : undefined)
  const own = primary?.type === 'image' ? pictureOf(primary.assetId) : undefined
  const next = neighbour?.type === 'image' ? pictureOf(neighbour.assetId) : undefined
  const [from, to] = side === 'enter' ? [next ?? villa, own ?? desert] : [own ?? villa, next ?? desert]

  const setGroup = (id: Group) => {
    setSearch('')
    setGroupNow(id)
  }
  const choose = (kind: TransitionKind | null) => {
    if (!primary) {
      notify('info', 'Tap a photo, video or text on the canvas first.')
      return
    }
    setTransitions(ids, side, (now, covers) => (kind ? { ...createLayerTransition(kind, side, project, covers), ...(now && !isPro(kind) && !isPro(now.kind) && { frames: now.frames }) } : null))
    // The canvas moves by itself here, so people who asked for less movement press Play instead.
    if (kind) showTransition(primary.id, side, !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    else if (useEditorStore.getState().playPart) setPlaying(false)
  }
  const change = (patch: Partial<LayerTransition>, key: string) => setTransitions(ids, side, (now) => now && { ...now, ...patch }, { coalesceKey: `transition-${key}-${ids.join()}` })
  const changeState = (patch: (state: HiddenState) => Partial<HiddenState>, key: string) => setTransitions(ids, side, (now) => now && { ...now, state: { ...now.state, ...patch(now.state) } }, { coalesceKey: `transition-${key}-${ids.join()}` })

  const words = search.trim().toLowerCase()
  const kinds = words ? ALL.filter(({ label }) => label.toLowerCase().includes(words)) : group === 'screen' ? [] : kindsIn(group)
  const pro = shown && isPro(shown.kind) ? proTransition(shown.kind) : null

  return (
    <div className={styles.gallery} data-testid="transition-gallery">
      <div className={styles.target}>
        <p data-testid="transition-target">
          {cut ? (
            <>
              <b>Cut at {formatSeconds(cut.inFrame / fps)}</b>
              <small>{cuts.length > 1 ? `Closest to the playhead, one of ${cuts.length}` : 'Between your two clips'}</small>
            </>
          ) : primary ? (
            <>
              <b>{targets.length > 1 ? `${targets.length} layers` : primary.name}</b>
              <small>{neighbour ? (side === 'enter' ? 'Blends with the clip before' : 'Blends with the clip after') : side === 'enter' ? 'How it arrives' : 'How it leaves'}</small>
            </>
          ) : (
            <>
              <b>Nothing selected</b>
              <small>Tap a photo, video or text to use one</small>
            </>
          )}
        </p>
        {!cut && primary && (
          <div className={styles.sides} role="radiogroup" aria-label="Which end">
            {(['enter', 'exit'] as const).map((option) => (
              <button key={option} type="button" role="radio" aria-checked={side === option} onClick={() => setSide(option)} data-testid={`transition-side-${option}`}>
                {option === 'enter' ? 'In' : 'Out'}
              </button>
            ))}
          </div>
        )}
      </div>

      <label className={styles.search}>
        <Icons.Search />
        <input type="search" value={search} placeholder={`Search ${ALL.length} transitions`} aria-label="Search transitions" onChange={(event) => setSearch(event.target.value)} data-testid="transition-search" />
      </label>
      <div className={styles.groups} role="group" aria-label="Kinds of transition">
        {GROUPS.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={!words && group === id} onClick={() => setGroup(id)} data-testid={`transition-group-${id}`}>
            {label}
          </button>
        ))}
      </div>

      {!words && group === 'screen' ? (
        <>
          <p className={styles.note}>Coloured shapes that pass over everything at the playhead. They become layers of their own.</p>
          <div className={styles.grid}>
            {TRANSITIONS.map(({ id, label }) => (
              <button key={id} type="button" className={styles.card} onClick={() => onScreenShapes(id)} data-testid={`transition-${id}`}>
                <MotionPreview layers={SCREEN.get(id)!} {...TRANSITION_STAGE} fps={PREVIEW_FPS} stillFrame={TRANSITION_STAGE.coveredFrame - (id === 'flashWhite' ? 2 : 5)} changesAt={TRANSITION_STAGE.coveredFrame} pictures={[from, to]} fill />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className={styles.grid}>
          {!words && (
            <button type="button" className={styles.card} aria-pressed={primary ? !shown : false} onClick={() => choose(null)} data-testid="layer-transition-none">
              <span className={styles.none} aria-hidden="true" />
              <span>None</span>
            </button>
          )}
          {kinds.map(({ id, label }) => {
            const basic = BASIC[side].get(id)
            const unavailable = id === 'crossfade' && !neighbour
            return (
              <button
                key={id}
                type="button"
                className={styles.card}
                aria-pressed={shown?.kind === id}
                disabled={unavailable}
                title={unavailable ? `Needs a clip right ${side === 'enter' ? 'before' : 'after'} this one` : undefined}
                onClick={() => choose(id)}
                data-testid={`layer-transition-${id}`}
              >
                {isPro(id) ? <TransitionPreview kind={id} from={from} to={to} /> : basic && <MotionPreview layers={basic.layers} {...PRESET_STAGE} fps={PREVIEW_FPS} stillFrame={basic.stillFrame} pictures={[to, from]} themed fill />}
                <span>{label}</span>
              </button>
            )
          })}
          {kinds.length === 0 && <p className={styles.note}>No transition is called that.</p>}
        </div>
      )}

      {shown && primary && (
        <div className={styles.settings} data-testid="transition-settings">
          <div className={styles.settingsHead}>
            <b>{transitionLabel(shown.kind)}</b>
            <button type="button" className={styles.play} aria-label={isPlayingPart ? 'Stop' : 'Play this transition'} onClick={() => (isPlayingPart ? setPlaying(false) : showTransition(primary.id, side, true))} data-testid="play-transition">
              {isPlayingPart ? <Icons.Pause /> : <Icons.Play />} {isPlayingPart ? 'Stop' : 'Play'}
            </button>
          </div>
          <div className={styles.length}>
            <input
              type="range"
              min={TRANSITION_SECONDS.min}
              max={TRANSITION_SECONDS.max}
              step={0.05}
              value={shown.frames / fps}
              aria-label="Duration slider"
              onChange={(event) => change({ frames: Math.max(1, Math.round(Number(event.target.value) * fps)) }, 'frames')}
            />
            <NumberField label="s" value={shown.frames / fps} min={1 / fps} max={LIMITS.maxDurationFrames / fps} onCommit={(value) => change({ frames: Math.max(1, Math.round(value * fps)) }, 'frames')} testId="transition-seconds" />
          </div>
          {(pro?.direction || pro?.color) && (
            <div className={styles.length}>
              {pro.direction && (
                <div className={styles.directions} role="radiogroup" aria-label="Direction">
                  {DIRECTIONS.map((direction) => (
                    <button key={direction} type="button" role="radio" aria-checked={(shown.direction ?? pro.direction) === direction} aria-label={direction} title={`To the ${direction}`.replace('the up', 'the top').replace('the down', 'the bottom')} data-direction={direction} onClick={() => change({ direction }, 'direction')} data-testid={`transition-direction-${direction}`}>
                      <Icons.ArrowRight />
                    </button>
                  ))}
                </div>
              )}
              {pro.color && <ColorField label="Transition colour" value={shown.color ?? pro.color} onCommit={(color) => change({ color }, 'color')} testId="transition-color" />}
            </div>
          )}
          <div className={styles.foot}>
          {shown.kind !== 'crossfade' && (
            <details className={styles.more}>
              <summary data-testid="transition-more">Fine-tune</summary>
              <div className={styles.curves} role="group" aria-label="Movement">
                {TRANSITION_CURVES.filter((curve) => !pro || curve !== 'spring').map((curve) => (
                  <button key={curve} type="button" aria-pressed={shown.curve === curve} onClick={() => change({ curve }, 'curve')} data-testid={`transition-curve-${curve}`}>
                    {CURVE_LABELS[curve]}
                  </button>
                ))}
              </div>
              {!pro && (
                <div className={styles.length}>
                  <StateFields transition={shown} onChange={changeState} />
                </div>
              )}
            </details>
          )}
          {shown.overlap > 0 && cuts.length > 1 && (
            <button type="button" className={styles.everywhere} onClick={() => notify('success', `On all ${transitionEverywhere(shown)} cuts now.`)} data-testid="transition-everywhere">
              Use on all {cuts.length} cuts
            </button>
          )}
          </div>
          {shown.overlap > 0 && <span hidden data-testid="transition-joined" />}
        </div>
      )}
    </div>
  )
}

/** Only what this kind of transition uses. */
function StateFields({ transition: { kind, state }, onChange }: { transition: LayerTransition; onChange: (patch: (state: HiddenState) => Partial<HiddenState>, key: string) => void }) {
  const axis = kind === 'slideUp' || kind === 'slideDown' ? 'y' : 'x'
  return (
    <>
      {kind.startsWith('slide') && (
        <NumberField label="Distance" suffix="px" decimals={0} value={Math.abs(state[axis])} min={1} max={LIMITS.maxCoordinate} onCommit={(distance) => onChange((now) => ({ [axis]: distance * (now[axis] < 0 ? -1 : 1) }), 'distance')} testId="transition-distance" />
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
