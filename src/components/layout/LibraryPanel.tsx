import { useEffect, useRef, useState } from 'react'
import { decodeAsset } from '../../audio/audio-buffers'
import { previewSound, stopSoundPreview } from '../../audio/audio-player'
import { builtInSound, SOUND_LIBRARY } from '../../audio/sound-library'
import type { SoundCategory } from '../../audio/sound-library'
import { createStyledText, createSticker, STICKERS, TEXT_STYLES } from '../../engine/text-styles'
import { EFFECTS } from '../../engine/effects'
import { createAdjustmentLayer } from '../../engine/project-factory'
import { EFFECT_STAGE, effectPreviewLayers, PREVIEW_FPS } from '../../engine/preset-previews'
import type { Layer } from '../../engine/types'
import { usePhoneLayout } from '../../hooks/usePhoneLayout'
import { useSheetFocus } from '../../hooks/useSheetFocus'
import { AUDIO_ACCEPT_ATTRIBUTE, importAudioFile, placeSound } from '../../services/audio-import'
import { useEditorStore } from '../../stores/editor-store'
import { useProjectStore } from '../../stores/project-store'
import { useSelectionStore } from '../../stores/selection-store'
import { Icons } from '../icons'
import { IconButton } from '../ui/IconButton'
import { MotionPreview } from '../ui/MotionPreview'
import { groupOf, LIBRARY_GROUPS } from './library-groups'
import { ProjectMedia } from './ProjectMedia'
import { MusicSearch } from './MusicSearch'
import { AutoCaptions } from './AutoCaptions'
import { BrandPanel } from './BrandPanel'
import { ShapeGrid } from './ShapeGrid'
import { EffectGallery } from './EffectGallery'
import { TransitionGallery } from './TransitionGallery'
import { VoiceRecorder } from './VoiceRecorder'
import styles from './LibraryPanel.module.css'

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
  const setTab = useEditorStore((state) => state.openLibrary)
  const group = groupOf(tab)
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
      data-tab={tab}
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
        <h2>{phone ? 'Library' : group.name}</h2>
        <IconButton label="Close library" icon={<Icons.Close />} onClick={close} data-testid="library-close" />
      </header>
      {phone && (
        <nav className={styles.groups} aria-label="Library categories">
          {LIBRARY_GROUPS.map(({ id, name, icon: Glyph, tabs }) => (
            <button key={id} type="button" aria-current={group.id === id || undefined} onClick={() => setTab(tabs[0].id)} data-testid={`library-group-${id}`}>
              <Glyph />
              {name}
            </button>
          ))}
        </nav>
      )}
      {group.tabs.length > 1 && (
        <div className={styles.tabs} role="tablist" aria-label={group.name}>
          {group.tabs.map(({ id, name }) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} data-testid={`library-tab-${id}`}>
              {name}
            </button>
          ))}
        </div>
      )}
      <div key={tab} role={group.tabs.length > 1 ? 'tabpanel' : undefined} className={styles.panel}>
        {tab === 'media' && <ProjectMedia onAdded={handleAdded} />}
        {(tab === 'music' || tab === 'effects') && <Sounds category={tab} onAdded={handleAdded} />}
        {tab === 'captions' && <AutoCaptions onAdded={handleAdded} />}
        {tab === 'text' && (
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
        )}
        {tab === 'shapes' && <ShapeGrid onAdded={handleAdded} />}
        {tab === 'pro-effects' && <EffectGallery />}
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
        {tab === 'transitions' && <TransitionGallery onScreenShapes={(id) => add(() => useProjectStore.getState().addTransition(id, useEditorStore.getState().currentFrame))} />}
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

function Sounds({ category, onAdded }: { category: SoundCategory; onAdded: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const notify = useEditorStore((state) => state.notify)
  const [playing, setPlaying] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)

  const readFile = async (file: File) => {
    const project = useProjectStore.getState().project.id
    setImporting(true)
    try {
      const result = await importAudioFile(file)
      if (!inputRef.current || useProjectStore.getState().project.id !== project) return
      if (!result.ok) notify('error', result.error)
      else if (placeSound(result.asset)) onAdded()
    } catch {
      notify('error', 'Could not read this sound. Try a different file.')
    } finally {
      setImporting(false)
    }
  }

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
          {importing ? 'Reading the sound…' : category === 'music' ? 'Import my song' : 'Import your own sound'}
          <small>{category === 'music' ? 'Use audio you have rights to · 100 MB max' : 'Audio file, up to 100 MB'}</small>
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
          if (file && !importing) void readFile(file)
        }}
      />
      {category === 'music' && (
        <>
          <MusicSearch onAdded={onAdded} chooseFile={() => inputRef.current?.click()} importing={importing} />
          <h3 className={styles.heading}>Voice and built-in loops</h3>
        </>
      )}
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
