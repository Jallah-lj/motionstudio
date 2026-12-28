import { useEffect, useRef, useState } from 'react'
import { decodeAsset } from '../../audio/audio-buffers'
import { previewSound, stopSoundPreview } from '../../audio/audio-player'
import { builtInSound, SOUND_LIBRARY } from '../../audio/sound-library'
import type { SoundCategory } from '../../audio/sound-library'
import { createStyledText, createSticker, STICKERS, TEXT_STYLES } from '../../engine/text-styles'
import { EFFECTS } from '../../engine/effects'
import { createAdjustmentLayer } from '../../engine/project-factory'
import { EFFECT_STAGE, effectPreviewLayers, PREVIEW_FPS, TRANSITION_STAGE, transitionPreviewLayers } from '../../engine/preset-previews'
import { TRANSITIONS } from '../../engine/transitions'
import type { Layer } from '../../engine/types'
import { usePhoneLayout } from '../../hooks/usePhoneLayout'
import { useSheetFocus } from '../../hooks/useSheetFocus'
import { AUDIO_ACCEPT_ATTRIBUTE, importAndPlaceSound, placeSound } from '../../services/audio-import'
import { showSection } from '../../services/show-section'
import { useEditorStore } from '../../stores/editor-store'
import { useProjectStore } from '../../stores/project-store'
import { useSelectionStore } from '../../stores/selection-store'
import { Icons } from '../icons'
import { IconButton } from '../ui/IconButton'
import { MotionPreview } from '../ui/MotionPreview'
import { PHOTO_SLOT_ID } from '../../engine/picture-frames'
import { ProjectMedia } from './ProjectMedia'
import { MusicSearch } from './MusicSearch'
import { AutoCaptions } from './AutoCaptions'
import { BrandPanel } from './BrandPanel'
import { ShapeGrid } from './ShapeGrid'
import { VoiceRecorder } from './VoiceRecorder'
import styles from './LibraryPanel.module.css'

const TABS = [
  { id: 'music', label: 'Music', icon: Icons.Music },
  { id: 'effects', label: 'Sounds', icon: Icons.SoundEffect },
  { id: 'text', label: 'Text', icon: Icons.Text },
  { id: 'shapes', label: 'Shapes', icon: Icons.Shapes },
  { id: 'decor', label: 'Effects', icon: Icons.Effect },
  { id: 'transitions', label: 'Transitions', icon: Icons.Transition },
  { id: 'stickers', label: 'Stickers', icon: Icons.Sticker },
  { id: 'brand', label: 'Brand', icon: Icons.Brand },
] as const

const TRANSITION_PREVIEWS = Object.fromEntries(TRANSITIONS.map((transition) => [transition.id, transitionPreviewLayers(transition.id)]))

const EFFECT_PREVIEWS = Object.fromEntries(EFFECTS.map((effect) => [effect.id, effectPreviewLayers(effect.id)]))

/** Panel beside the canvas with ready-made things to add at the playhead. */
export function LibraryPanel() {
  // Hidden while previewing, like the other editing tools.
  const open = useEditorStore((state) => state.libraryOpen && !state.isPreviewing)
  return open ? <Library /> : null
}

function Library() {
  const setOpen = useEditorStore((state) => state.setLibraryOpen)
  const notify = useEditorStore((state) => state.notify)
  const tab = useEditorStore((state) => state.libraryTab)
  const assets = useProjectStore((state) => state.project.assets)
  const pictures = assets.filter(({ id }) => id !== PHOTO_SLOT_ID).slice(0, 2).map(({ dataUrl }) => dataUrl)
  const setTab = useEditorStore((state) => state.openLibrary)
  const close = () => setOpen(false)
  /** On small screens the panel covers the canvas, so it steps aside to show the result. */
  const handleAdded = () => {
    if (window.innerWidth <= 900) close()
  }
  useEffect(() => stopSoundPreview, [])
  const sheetRef = useRef<HTMLElement>(null)
  const phone = usePhoneLayout()
  useSheetFocus(sheetRef, phone, { trap: true, opener: '[data-testid="tool-library"]' })

  /** Runs an action that adds something, reporting anything that goes wrong. */
  const add = (action: () => string[]) => {
    try {
      useSelectionStore.getState().setSelection(action())
      useEditorStore.getState().setTool('select')
      handleAdded()
    } catch (error) {
      notify('error', error instanceof Error ? error.message : 'Could not add that.')
    }
  }
  const addLayer = (make: (canvas: { width: number; height: number }) => Layer) =>
    add(() => {
      const store = useProjectStore.getState()
      return [store.addPreparedLayer({ ...make(store.project), inFrame: 0 }).id]
    })

  return (
    <aside
      ref={sheetRef}
      tabIndex={-1}
      className={styles.library}
      aria-label="Library"
      data-testid="library-panel"
      onKeyDown={(event) => {
        // Space and Enter press the panel's buttons; the editor would start playing instead.
        if (event.key === ' ' || event.key === 'Enter') event.stopPropagation()
        if (event.key === 'Escape') {
          event.stopPropagation()
          close()
        }
      }}
    >
      <header className={styles.header}>
        <h2>Library</h2>
        <button type="button" className={styles.projectMedia} aria-pressed={tab === 'media'} onClick={() => setTab('media')} data-testid="library-tab-media">Project media</button>
        <IconButton label="Close library" icon={<Icons.Close />} onClick={close} data-testid="library-close" />
      </header>
      <div className={styles.tabs} role="tablist" aria-label="Library sections">
        {TABS.map(({ id, label, icon: Glyph }) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={styles.tab} onClick={() => setTab(id)} data-testid={`library-tab-${id}`}>
            <Glyph />
            {label}
          </button>
        ))}
      </div>
      <div key={tab} role="tabpanel" className={styles.panel}>
        {tab === 'media' && <ProjectMedia onAdded={handleAdded} />}
        {tab === 'music' && (
          <>
            <MusicSearch onAdded={handleAdded} />
            <h3 className={styles.heading}>Your files and built-in loops</h3>
          </>
        )}
        {(tab === 'music' || tab === 'effects') && <Sounds category={tab} onAdded={handleAdded} />}
        {tab === 'text' && (
          <>
          <AutoCaptions onAdded={handleAdded} />
          <div className={styles.grid}>
            {TEXT_STYLES.map((style) => (
              <button key={style.id} type="button" className={styles.textStyle} onClick={() => addLayer((canvas) => createStyledText(style, canvas))} data-testid={`text-style-${style.id}`}>
                <span
                  style={{
                    color: style.patch.fill,
                    fontWeight: style.patch.fontStyle === 'bold' ? 700 : 400,
                    WebkitTextStroke: style.patch.strokeWidth > 0 ? `${style.patch.strokeWidth}px ${style.patch.strokeColor}` : undefined,
                    paintOrder: 'stroke fill',
                    textShadow: style.patch.shadow
                      ? `${style.patch.shadow.offsetX / 2}px ${style.patch.shadow.offsetY / 2}px ${style.patch.shadow.blur / 2}px ${style.patch.shadow.color}`
                      : undefined,
                  }}
                >
                  Aa
                </span>
                {style.label}
              </button>
            ))}
          </div>
          </>
        )}
        {tab === 'shapes' && <ShapeGrid onAdded={handleAdded} />}
        {tab === 'decor' && (
          <>
            <button type="button" className={styles.feature} onClick={() => addLayer(createAdjustmentLayer)} data-testid="add-adjustment">
              <span><Icons.Adjustment /></span>
              <span>
                <b>Adjustment layer</b>
                <small>One set of colours for every clip below it</small>
              </span>
            </button>
            <p className={styles.lead}>One tap adds it on top of your video. Snow, lights and the frame cover all of it; fireworks and confetti start at the playhead. To remove one, tap its name in the timeline, then Delete.</p>
            <div className={`${styles.grid} ${styles.stages}`}>
              {EFFECTS.map((effect) => (
                <button
                  key={effect.id}
                  type="button"
                  className={styles.card}
                  onClick={() => add(() => useProjectStore.getState().addEffect(effect.id, useEditorStore.getState().currentFrame))}
                  data-testid={`effect-${effect.id}`}
                >
                  <MotionPreview layers={EFFECT_PREVIEWS[effect.id]} {...EFFECT_STAGE} fps={PREVIEW_FPS} dark fill />
                  {effect.label}
                </button>
              ))}
            </div>
          </>
        )}
        {tab === 'transitions' && (
          <>
            <OnSelection onOpen={handleAdded} />
            <h3 className={styles.heading}>Across the whole screen</h3>
            <p className={styles.lead}>Applies at the playhead.</p>
            <div className={`${styles.grid} ${styles.stages}`}>
              {TRANSITIONS.map((transition) => (
                <button
                  key={transition.id}
                  type="button"
                  className={styles.card}
                  onClick={() => add(() => useProjectStore.getState().addTransition(transition.id, useEditorStore.getState().currentFrame))}
                  data-testid={`transition-${transition.id}`}
                >
                  <MotionPreview layers={TRANSITION_PREVIEWS[transition.id]} {...TRANSITION_STAGE} fps={PREVIEW_FPS} stillFrame={TRANSITION_STAGE.coveredFrame - (transition.id === 'flashWhite' ? 2 : 5)} changesAt={TRANSITION_STAGE.coveredFrame} pictures={pictures} fill />
                  {transition.label}
                </button>
              ))}
            </div>
          </>
        )}
        {tab === 'brand' && <BrandPanel add={add} />}
        {tab === 'stickers' && (
          <>
            <div className={styles.stickers}>
              {STICKERS.map((emoji) => (
                <button key={emoji} type="button" onClick={() => addLayer((canvas) => createSticker(emoji, canvas))} aria-label={`Add ${emoji}`}>
                  {emoji}
                </button>
              ))}
            </div>
            <p className={styles.lead}>Stickers use the emoji font of the device showing them, so they can look different elsewhere. In an exported GIF or MP4 they stay as you see them.</p>
          </>
        )}
      </div>
    </aside>
  )
}

/** The way to the transitions of a single photo, video or text, which live with its other properties. */
function OnSelection({ onOpen }: { onOpen: () => void }) {
  const selected = useSelectionStore((state) => state.selectedIds.length)
  return (
    <button
      type="button"
      className={styles.import}
      disabled={selected === 0}
      onClick={() => {
        onOpen()
        showSection('transitions')
      }}
      data-testid="library-layer-transitions"
    >
      <Icons.Transition />
      <span>
        Layer transitions
        <small>{selected === 0 ? 'Select a photo, video or text first.' : 'Edit entrances and exits.'}</small>
      </span>
    </button>
  )
}

function Sounds({ category, onAdded }: { category: SoundCategory; onAdded: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const notify = useEditorStore((state) => state.notify)
  const [playing, setPlaying] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)

  const togglePreview = async (id: string) => {
    if (playing === id) {
      stopSoundPreview()
      setPlaying(null)
      return
    }
    setPlaying(id)
    try {
      await previewSound(await decodeAsset(builtInSound(id)), () => setPlaying((current) => (current === id ? null : current)))
    } catch {
      setPlaying(null)
      notify('error', 'This browser could not play the sound.')
    }
  }

  return (
    <>
      <button type="button" className={styles.import} disabled={importing} onClick={() => inputRef.current?.click()} data-testid="import-sound">
        <Icons.Upload />
        <span>
          {importing ? 'Reading the sound…' : 'Import your own sound'}
          <small>Audio file, up to 100 MB</small>
        </span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={AUDIO_ACCEPT_ATTRIBUTE}
        hidden
        data-testid="sound-input"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (!file) return
          setImporting(true)
          void importAndPlaceSound(file).then((added) => {
            setImporting(false)
            if (added) onAdded()
          })
        }}
      />
      <VoiceRecorder onAdded={onAdded} />
      <div className={styles.grid}>
        {SOUND_LIBRARY.filter((sound) => sound.category === category).map((sound) => (
          <div key={sound.id} className={styles.sound}>
            <button type="button" className={styles.preview} onClick={() => void togglePreview(sound.id)} aria-label={playing === sound.id ? `Stop ${sound.label}` : `Listen to ${sound.label}`} data-testid={`preview-${sound.id}`}>
              {playing === sound.id ? <Icons.Stop /> : <Icons.Play />}
            </button>
            <span>{sound.label}</span>
            <button
              type="button"
              className={styles.add}
              onClick={() => {
                if (placeSound(builtInSound(sound.id))) onAdded()
              }}
              data-testid={`add-sound-${sound.id}`}
            >
              Add
            </button>
          </div>
        ))}
      </div>
    </>
  )
}
