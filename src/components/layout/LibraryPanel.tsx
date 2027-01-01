import { useEffect, useRef, useState } from 'react'
import { decodeAsset } from '../../audio/audio-buffers'
import { previewSound, stopSoundPreview } from '../../audio/audio-player'
import { builtInSound, EFFECT_GROUPS, SOUND_LIBRARY } from '../../audio/sound-library'
import type { EffectGroup } from '../../audio/sound-library'
import { EFFECTS } from '../../engine/effects'
import { createAdjustmentLayer } from '../../engine/project-factory'
import { EFFECT_STAGE, effectPreviewLayers, PREVIEW_FPS } from '../../engine/preset-previews'
import type { Layer } from '../../engine/types'
import { usePhoneLayout } from '../../hooks/usePhoneLayout'
import { useSheetFocus } from '../../hooks/useSheetFocus'
import { AUDIO_ACCEPT_ATTRIBUTE, importAudioFile, placeSound } from '../../services/audio-import'
import { writeText } from '../../services/edit-text'
import { useEditorStore } from '../../stores/editor-store'
import { useProjectStore } from '../../stores/project-store'
import { useSelectionStore } from '../../stores/selection-store'
import { Icons } from '../icons'
import { IconButton } from '../ui/IconButton'
import { MotionPreview } from '../ui/MotionPreview'
import { groupOf, hasOwnPhoneButton, LIBRARY_GROUPS } from './library-groups'
import { ProjectMedia } from './ProjectMedia'
import { MusicSearch } from './MusicSearch'
import { AutoCaptions } from './AutoCaptions'
import { TranslateCaptions } from './TranslateCaptions'
import { WordEditor } from './WordEditor'
import { BrandPanel } from './BrandPanel'
import { EmojiGallery, SetGallery, TextGallery } from './LibraryGalleries'
import { FinishPanel, ShotsPanel } from './ProductionPanel'
import { ShapeGrid } from './ShapeGrid'
import { EffectGallery } from './EffectGallery'
import { TransitionGallery } from './TransitionGallery'
import { VoicePanel } from './VoicePanel'
import { Chips, FindBox } from './LibraryFind'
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
  /** Opened by its own button: only what belongs to it. */
  const focused = phone && hasOwnPhoneButton(tab)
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
        <h2>{phone && !focused ? 'Library' : group.name}</h2>
        <IconButton label="Close library" icon={<Icons.Close />} onClick={close} data-testid="library-close" />
      </header>
      {phone && group.id === 'text' && <TextStart />}
      {phone && !focused && (
        <nav className={styles.groups} aria-label="Library categories">
          {LIBRARY_GROUPS.filter(({ tabs }) => !hasOwnPhoneButton(tabs[0].id)).map(({ id, name, icon: Glyph, tabs }) => (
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
        {tab === 'music' && <MusicSearch onAdded={handleAdded} />}
        {tab === 'effects' && <Sounds onAdded={handleAdded} />}
        {tab === 'voice' && <VoicePanel onAdded={handleAdded} />}
        {tab === 'captions' && (
          <>
            <AutoCaptions onAdded={handleAdded} />
            <WordEditor />
            <TranslateCaptions />
          </>
        )}
        {tab === 'text' && <TextGallery addLayer={addLayer} />}
        {tab === 'titles' && <SetGallery kind="title" add={add} />}
        {tab === 'graphics' && <SetGallery kind="graphic" add={add} />}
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
        {tab === 'shots' && <ShotsPanel />}
        {tab === 'finish' && <FinishPanel />}
        {tab === 'stickers' && <EmojiGallery add={add} />}
      </div>
    </aside>
  )
}

/** What else can be done with words on a phone, above the ready-made looks. */
function TextStart() {
  return (
    <div className={styles.start}>
      <button type="button" onClick={writeText} data-testid="text-write">
        <Icons.Text />
        Type text
      </button>
      <button type="button" onClick={() => useEditorStore.getState().openLibrary('voice')} data-testid="text-speech">
        <Icons.Sound />
        Text to speech
      </button>
      <button
        type="button"
        onClick={() => {
          useEditorStore.getState().setLibraryOpen(false)
          useEditorStore.getState().setProjectDialog('script')
        }}
        data-testid="text-script"
      >
        <Icons.Production />
        Script to video
      </button>
    </div>
  )
}

function Sounds({ onAdded }: { onAdded: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const notify = useEditorStore((state) => state.notify)
  const [playing, setPlaying] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const [group, setGroup] = useState<EffectGroup | null>(null)
  const [words, setWords] = useState('')
  const wanted = words.trim().toLowerCase()
  const sounds = SOUND_LIBRARY.filter((sound) => sound.category === 'effects' && (!group || sound.group === group) && (!wanted || sound.label.toLowerCase().includes(wanted) || EFFECT_GROUPS.some(({ id, name }) => id === sound.group && name.toLowerCase().includes(wanted))))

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
          if (file && !importing) void readFile(file)
        }}
      />
      <FindBox value={words} onChange={setWords} label="Search sound effects" placeholder="Whoosh, boom, rain…" testId="effect-query" />
      <Chips items={EFFECT_GROUPS} value={group} onChange={setGroup} label="Kind of sound" testId="effect-group" />
      {sounds.length === 0 && <p className={styles.lead}>Nothing called “{words.trim()}”. Try a shorter word.</p>}
      <div className={styles.grid}>
        {sounds.map((sound) => (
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
