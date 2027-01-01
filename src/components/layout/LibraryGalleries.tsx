import { useEffect, useMemo, useState } from 'react'
import type { EMOJI } from '../../engine/emoji-list'
import { applyPreset } from '../../engine/presets'
import type { PresetId } from '../../engine/presets'
import { GRAPHIC_GROUPS, LAYER_SETS, placeSet, setProject, TITLE_GROUPS } from '../../engine/title-sets'
import type { LayerSet, SetGroup } from '../../engine/title-sets'
import { createSticker, createStyledText, styleProject, STICKERS, TEXT_KINDS, TEXT_STYLES } from '../../engine/text-styles'
import type { TextKind } from '../../engine/text-styles'
import type { Layer, Project } from '../../engine/types'
import { useOnScreen } from '../../hooks/useOnScreen'
import { fitWords } from '../../services/fit-words'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { Chips, FindBox } from './LibraryFind'
import { TemplatePreview } from './TemplatePreview'
import styles from './LibraryPanel.module.css'
import own from './LibraryGalleries.module.css'

/** Height of the picture on a tile, in pixels. */
const PICTURE_HEIGHT = 84

type Add = (action: () => string[]) => void

/** Something ready-made, drawn by the engine that will play it. It moves while it is pointed at. */
function Tile({ make, posterFrame, label, onAdd, testId }: { make: () => Project; posterFrame: number; label: string; onAdd: () => void; testId: string }) {
  const [ref, seen] = useOnScreen<HTMLSpanElement>()
  const plain = useMemo(() => make(), [make])
  const [ready, setReady] = useState<Project | null>(null)
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    if (!seen || ready) return
    let active = true
    void fitWords(plain).then((project) => active && setReady(project))
    return () => {
      active = false
    }
  }, [seen, ready, plain])
  const template = useMemo(() => ready && { posterFrame, create: () => ready }, [ready, posterFrame])
  const play = { onPointerEnter: () => setPlaying(true), onPointerLeave: () => setPlaying(false), onFocus: () => setPlaying(true), onBlur: () => setPlaying(false) }
  return (
    <button type="button" className={own.tile} onClick={onAdd} data-testid={testId} {...play}>
      <span ref={ref} style={{ background: plain.scenes[0].background }}>
        {seen && template && <span style={{ width: `min(100%, ${PICTURE_HEIGHT * Math.max(0.4, plain.width / plain.height)}px)` }}><TemplatePreview template={template} size={360} playing={playing ? 'focused' : 'paused'} /></span>}
      </span>
      {label}
    </button>
  )
}

const makers = new Map(TEXT_STYLES.map((style) => [style.id, () => styleProject(style)]))

export function TextGallery({ addLayer }: { addLayer: (make: (canvas: { width: number; height: number }) => Layer) => void }) {
  const [kind, setKind] = useState<TextKind | null>(null)
  return (
    <>
      <Chips items={TEXT_KINDS} value={kind} onChange={setKind} label="Kind of text" testId="text-kind" />
      <div className={own.grid}>
        {TEXT_STYLES.filter((style) => !kind || style.kind === kind).map((style) => (
          <Tile key={style.id} make={makers.get(style.id)!} posterFrame={60} label={style.label} onAdd={() => addLayer((canvas) => createStyledText(style, canvas))} testId={`text-style-${style.id}`} />
        ))}
      </div>
    </>
  )
}

const projects = new Map(LAYER_SETS.map((item) => [item.id, () => setProject(item)]))

/** Titles or moving graphics made of several layers. */
export function SetGallery({ kind, add }: { kind: LayerSet['kind']; add: Add }) {
  const [group, setGroup] = useState<SetGroup | null>(null)
  const put = (item: LayerSet) =>
    add(() => {
      const state = useProjectStore.getState()
      const { width, height, fps } = state.project
      return state.addPreparedLayers(placeSet(item, { width, height, fps, durationFrames: selectActiveScene(state).durationFrames, frame: useEditorStore.getState().currentFrame }))
    })
  return (
    <>
      <p className={styles.lead}>{kind === 'title' ? 'Animated titles, added at the playhead. Click the words to write your own.' : 'Moving graphics, added at the playhead. Every part can be recoloured.'}</p>
      <Chips items={kind === 'title' ? TITLE_GROUPS : GRAPHIC_GROUPS} value={group} onChange={setGroup} label="Kind" testId={`${kind}-group`} />
      <div className={own.grid}>
        {LAYER_SETS.filter((item) => item.kind === kind && (!group || item.group === group)).map((item) => (
          <Tile key={item.id} make={projects.get(item.id)!} posterFrame={Math.min(64, item.seconds * 30 - 20)} label={item.name} onAdd={() => put(item)} testId={`set-${item.id}`} />
        ))}
      </div>
    </>
  )
}

const MOVES: readonly { id: PresetId; name: string }[] = [
  { id: 'pop', name: 'Pop in' },
  { id: 'bounce', name: 'Bounce' },
  { id: 'float', name: 'Float' },
  { id: 'heartbeat', name: 'Heartbeat' },
  { id: 'spin', name: 'Spin' },
  { id: 'shake', name: 'Shake' },
  { id: 'swing', name: 'Swing' },
]
const RECENT_KEY = 'motionstudio:recent-emoji'
const MOST_RECENT = 16

function readRecent(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
    return Array.isArray(stored) ? stored.filter((item): item is string => typeof item === 'string').slice(0, MOST_RECENT) : []
  } catch {
    return []
  }
}

type Emoji = typeof EMOJI

export function EmojiGallery({ add }: { add: Add }) {
  const [emoji, setEmoji] = useState<Emoji | null>(null)
  const [words, setWords] = useState('')
  const [group, setGroup] = useState<string | null>(null)
  const [move, setMove] = useState<PresetId | null>(null)
  const [recent, setRecent] = useState(readRecent)
  useEffect(() => {
    let active = true
    import('../../engine/emoji-list').then((list) => active && setEmoji(list.EMOJI)).catch((error: unknown) => console.warn('The emoji could not be loaded', error))
    return () => {
      active = false
    }
  }, [])
  const typed = words.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const found = (emoji ?? []).filter(({ name }) => typed.length > 0 || !group || name === group).map(({ name, list }) => ({ name, list: list.filter((item) => typed.every((word) => item.includes(` ${word}`) || item.includes(`|${word}`))) })).filter(({ list }) => list.length > 0)

  const put = (symbol: string) => {
    add(() => {
      const state = useProjectStore.getState()
      const { width, height, fps } = state.project
      const { durationFrames } = selectActiveScene(state)
      const frame = useEditorStore.getState().currentFrame
      const layer = createSticker(symbol, state.project)
      return [state.addPreparedLayer(move ? applyPreset({ ...layer, inFrame: Math.min(frame, durationFrames - 1) }, move, { frame, fps, durationFrames, canvasWidth: width, canvasHeight: height }) : { ...layer, inFrame: 0 }).id]
    })
    const next = [symbol, ...recent.filter((item) => item !== symbol)].slice(0, MOST_RECENT)
    setRecent(next)
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next))
    } catch {
      // Only a convenience.
    }
  }
  const grid = (list: readonly string[]) => (
    <div className={styles.stickers}>
      {list.map((item) => {
        const [symbol, name] = item.split('|')
        return (
          <button key={item} type="button" title={name?.split(' ').slice(0, 3).join(' ')} onClick={() => put(symbol)} aria-label={`Add ${symbol}`}>
            {symbol}
          </button>
        )
      })}
    </div>
  )

  return (
    <>
      <FindBox value={words} onChange={setWords} label="Search emoji" placeholder="Heart, fire, party…" testId="emoji-query" />
      <h3 className={own.label}>How it moves</h3>
      <div className={own.moves}>
        <Chips items={MOVES} value={move} onChange={setMove} label="How it moves" testId="emoji-move" none="Still" />
      </div>
      {typed.length === 0 && emoji && <Chips items={emoji.map(({ name }) => ({ id: name, name }))} value={group} onChange={setGroup} label="Kind of emoji" testId="emoji-group" />}
      {typed.length === 0 && !group && (
        <section>
          <h3 className={own.label}>{recent.length > 0 ? 'Used lately' : 'Favourites'}</h3>
          {grid(recent.length > 0 ? recent : STICKERS)}
        </section>
      )}
      {found.map(({ name, list }) => (
        <section key={name} className={own.kind}>
          <h3 className={own.label}>{name}</h3>
          {grid(list)}
        </section>
      ))}
      {emoji && typed.length > 0 && found.length === 0 && <p className={styles.lead}>Nothing for “{words.trim()}”. Try another word.</p>}
      <p className={styles.lead}>Emoji look the way this device draws them. In an exported video they stay as you see them.</p>
    </>
  )
}
