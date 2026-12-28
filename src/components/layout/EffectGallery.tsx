import { useState } from 'react'
import desert from '../../assets/samples/desert.webp'
import lake from '../../assets/samples/lake.webp'
import villa from '../../assets/samples/villa.webp'
import { createEffect, EFFECT_GROUPS, MOST_EFFECT_SPEED, MOST_EFFECTS, POPULAR_EFFECTS, PRO_EFFECTS, proEffect } from '../../engine/pro-effects'
import type { EffectGroup, LayerEffect, ProEffectId } from '../../engine/pro-effects'
import { PHOTO_SLOT_ID } from '../../engine/picture-frames'
import { createAdjustmentLayer } from '../../engine/project-factory'
import type { Layer } from '../../engine/types'
import { useEditorStore } from '../../stores/editor-store'
import { selectLayers, useProjectStore } from '../../stores/project-store'
import { useSelectionStore } from '../../stores/selection-store'
import { Icons } from '../icons'
import { ColorField } from '../ui/ColorField'
import { EffectPreview } from '../ui/EffectPreview'
import { NumberField } from '../ui/NumberField'
import styles from './TransitionGallery.module.css'
import own from './EffectGallery.module.css'

const GROUPS = [{ id: 'popular', label: 'Popular' }, ...EFFECT_GROUPS] as const
type Group = 'popular' | EffectGroup

const SAMPLES = [villa, lake, desert]
/** Some say more on another picture. */
const SHOWN_ON: Partial<Record<ProEffectId, string>> = { heatHaze: villa, infrared: lake, thermal: villa, ledWall: villa, halation: villa, anamorphic: villa, poster: lake, storm: lake, beatZoom: villa, cameraFlash: villa, zoomBlur: villa, windowLight: desert, comicDots: villa }

const entriesIn = (group: Group) => (group === 'popular' ? POPULAR_EFFECTS.map(proEffect) : PRO_EFFECTS.filter((entry) => entry.group === group)) as readonly { id: ProEffectId; label: string }[]
const covers = (layer: Layer): boolean => layer.type === 'rectangle' && layer.adjustment === true

/** A layer that is only there for its effect is named after the first one, until the user gives it a name of their own. */
function withEffects(layer: Layer, effects: LayerEffect[]): { effects: LayerEffect[]; name?: string } {
  const [before] = layer.effects ?? []
  const named = covers(layer) && before && effects[0] && layer.name === proEffect(before.kind).label
  return named ? { effects, name: proEffect(effects[0].kind).label } : { effects }
}

/** Every pro effect, for what is selected or for the whole video. The only place they are chosen. */
export function EffectGallery() {
  const [group, setGroupNow] = useState<Group>('popular')
  const [search, setSearch] = useState('')
  /** Which of the layer's effects the settings and the next tap are about. As many as it has means a new one. */
  const [place, setPlace] = useState({ layerId: '', index: 0 })
  const project = useProjectStore((state) => state.project)
  const layers = useProjectStore(selectLayers)
  const selectedIds = useSelectionStore((state) => state.selectedIds)
  const notify = useEditorStore((state) => state.notify)

  const selected = layers.filter(({ id }) => selectedIds.includes(id))
  const open = selected.filter(({ locked }) => !locked)
  const target = open.at(-1)
  const list = target?.effects ?? []
  const index = target && place.layerId === target.id ? Math.min(place.index, list.length) : 0
  const effect: LayerEffect | undefined = list[index]
  const picture = target?.type === 'image' && target.assetId !== PHOTO_SLOT_ID ? project.assets.find(({ id }) => id === target.assetId)?.dataUrl : undefined

  const save = (next: LayerEffect[], key?: string) => {
    if (!target) return
    const { updateLayer, updateLayers } = useProjectStore.getState()
    // One layer goes the way that joins the steps of a slider into a single undo.
    if (open.length === 1) updateLayer(target.id, withEffects(target, next), key ? { coalesceKey: `effect-${key}-${target.id}` } : undefined)
    else updateLayers(new Map(open.map((layer) => [layer.id, withEffects(layer, next)])))
  }
  const change = (patch: Partial<LayerEffect>, key: string) => effect && save(list.map((other, at) => (at === index ? { ...other, ...patch } : other)), key)

  const choose = (kind: ProEffectId) => {
    if (selected.length > 0 && !target) {
      notify('info', 'This layer is locked. Unlock it to change its effects.')
      return
    }
    if (target) {
      save(index < list.length ? list.map((other, at) => (at === index ? createEffect(kind) : other)) : [...list, createEffect(kind)])
      setPlace({ layerId: target.id, index })
      return
    }
    const label = proEffect(kind).label
    const layer = useProjectStore.getState().addPreparedLayer({ ...createAdjustmentLayer(project), name: label, adjust: null, effects: [createEffect(kind)], inFrame: 0 })
    useSelectionStore.getState().select(layer.id)
    setPlace({ layerId: layer.id, index: 0 })
  }
  const remove = () => {
    // A layer that is only there for its effect goes with it.
    if (target && open.length === 1 && covers(target) && !target.adjust && list.length === 1) {
      useProjectStore.getState().removeLayers([target.id])
      useSelectionStore.getState().clearSelection()
      return
    }
    save(list.filter((_, at) => at !== index))
    if (target) setPlace({ layerId: target.id, index: Math.max(0, index - 1) })
  }
  const pictures = layers.filter((layer) => (layer.type === 'image' || layer.type === 'video') && !layer.locked)
  const useEverywhere = () => {
    useProjectStore.getState().updateLayers(new Map(pictures.map(({ id }) => [id, { effects: list }])))
    notify('success', `On all ${pictures.length} photos and videos now.`)
  }

  const words = search.trim().toLowerCase()
  const entries = words ? PRO_EFFECTS.filter(({ id, label }) => `${label} ${id}`.toLowerCase().includes(words)) : entriesIn(group)
  const entry = effect && proEffect(effect.kind)

  return (
    <div className={styles.gallery} data-testid="effect-gallery">
      <div className={`${styles.target} ${own.target}`}>
        <p data-testid="effect-target">
          {target ? (
            <>
              <b>{open.length > 1 ? `${open.length} layers` : target.name}</b>
              <small>{covers(target) ? 'Changes everything below it. Trim it to use it on a part' : 'Only what you selected'}</small>
            </>
          ) : (
            <>
              <b>Whole video</b>
              <small>Or first tap a photo, video or text to change only that</small>
            </>
          )}
        </p>
        {selected.length > 0 && (
          <button type="button" className={own.whole} onClick={() => useSelectionStore.getState().clearSelection()} data-testid="effect-whole-video">
            Whole video
          </button>
        )}
      </div>

      <label className={styles.search}>
        <Icons.Search />
        <input type="search" value={search} placeholder={`Search ${PRO_EFFECTS.length} effects`} aria-label="Search effects" onChange={(event) => setSearch(event.target.value)} data-testid="effect-search" />
      </label>
      <div className={`${styles.groups} ${own.groups}`} role="group" aria-label="Kinds of effect">
        {GROUPS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={!words && group === id}
            onClick={() => {
              setSearch('')
              setGroupNow(id)
            }}
            data-testid={`effect-group-${id}`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className={styles.grid}>
        {entries.map(({ id, label }, at) => (
          <button key={id} type="button" className={styles.card} aria-pressed={effect?.kind === id} onClick={() => choose(id)} data-testid={`pro-effect-${id}`}>
            <EffectPreview kind={id} picture={picture ?? SHOWN_ON[id] ?? SAMPLES[at % SAMPLES.length]} />
            <span>{label}</span>
          </button>
        ))}
        {entries.length === 0 && <p className={styles.note}>No effect is called that.</p>}
      </div>

      {target && list.length > 0 && (
        <div className={`${styles.settings} ${own.settings}`} data-testid="effect-settings">
          <div className={own.stack} role="group" aria-label="Effects on this layer">
            {list.map(({ kind }, at) => (
              <button key={`${at}-${kind}`} type="button" aria-pressed={at === index} onClick={() => setPlace({ layerId: target.id, index: at })} data-testid={`effect-slot-${at}`}>
                {proEffect(kind).label}
              </button>
            ))}
            {list.length < MOST_EFFECTS && (
              <button type="button" aria-pressed={index === list.length} title="Put another effect on top" onClick={() => setPlace({ layerId: target.id, index: list.length })} data-testid="effect-add">
                <Icons.Plus /> Add
              </button>
            )}
          </div>
          {!effect || !entry ? (
            <p className={styles.note}>Tap an effect to put it on top.</p>
          ) : (
            <>
              <div className={own.fields}>
                <Slider label="Strength" value={effect.strength} min={1} max={100} onChange={(strength) => change({ strength }, 'strength')} />
                {effect.size !== undefined && <Slider label="Size" value={effect.size} min={1} max={100} onChange={(size) => change({ size }, 'size')} />}
                {effect.speed !== undefined && <Slider label="Speed" value={effect.speed} min={0} max={MOST_EFFECT_SPEED} onChange={(speed) => change({ speed }, 'speed')} />}
                {effect.angle !== undefined && <Slider label="Direction" unit="°" value={effect.angle} min={0} max={360} onChange={(angle) => change({ angle }, 'angle')} />}
                {effect.color && <ColorField label="Effect colour" value={effect.color} onCommit={(color) => change({ color }, 'color')} testId="effect-color" />}
              </div>
              <div className={own.foot}>
                <button type="button" className={own.remove} aria-label="Remove effect" onClick={remove} data-testid="effect-remove">
                  <Icons.Trash /> <span>Remove</span>
                </button>
                {!covers(target) && pictures.length > 1 && (
                  <button type="button" className={styles.everywhere} onClick={useEverywhere} data-testid="effect-everywhere">
                    Use on all {pictures.length}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

function Slider({ label, unit = '%', value, min, max, onChange }: { label: string; unit?: string; value: number; min: number; max: number; onChange: (value: number) => void }) {
  return (
    <div className={own.field}>
      <span>{label}</span>
      <input type="range" min={min} max={max} value={value} aria-label={`${label} slider`} onChange={(event) => onChange(Number(event.target.value))} />
      <NumberField label="" suffix={unit} decimals={0} value={value} min={min} max={max} onCommit={onChange} testId={`effect-${label.toLowerCase()}`} />
    </div>
  )
}
