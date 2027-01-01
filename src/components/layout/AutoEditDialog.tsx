import { useRef, useState } from 'react'
import { builtInSound, isBuiltInSound, SOUND_LIBRARY } from '../../audio/sound-library'
import { autoEdit, editSeconds } from '../../engine/auto-edit'
import type { EditItem } from '../../engine/auto-edit'
import { editStyle } from '../../engine/edit-styles'
import { isSlotAsset } from '../../engine/picture-frames'
import { OUTPUT_SIZES } from '../../engine/resize'
import { AUDIO_ACCEPT_ATTRIBUTE, importAudioFile } from '../../services/audio-import'
import { GENRES } from '../../audio/music/genres'
import type { GenreId } from '../../audio/music/genres'
import { editSounds, importEditItems, prepareMusic } from '../../services/auto-edit'
import { freshSong, makeSong } from '../../services/music/made-songs'
import { chooseWell, describeLeftOut } from '../../services/picture-insight'
import { MEDIA_ACCEPT_ATTRIBUTE } from '../../services/media-import'
import { startNewProject } from '../../services/project-session'
import { count } from '../../services/usage-counts'
import { useAutoEditStore } from '../../stores/auto-edit-store'
import { useEditorStore } from '../../stores/editor-store'
import { useProjectStore } from '../../stores/project-store'
import { Icons } from '../icons'
import { Modal } from '../ui/Modal'
import dialogStyles from './Dialogs.module.css'
import styles from './AutoEditDialog.module.css'
import { StylePicker } from './StylePicker'

const LOOPS = SOUND_LIBRARY.filter(({ category }) => category === 'music')
const MAX_ITEMS = 60
const LENGTHS = [15, 30, 60]
/** The kind of the last song, so that two videos in a row sound different. */
let lastGenre: GenreId | undefined

/** Turns photos, clips and a song into a finished, fully editable video. */
export function AutoEditDialog({ onClose }: { onClose: () => void }) {
  const notify = useEditorStore((state) => state.notify)
  const project = useProjectStore((state) => state.project)
  const { items, style, sizeId, seconds, ownSong, title, ending, keepSound, smart, effects, made, change, addItems } = useAutoEditStore()
  const projectSounds = project.audioAssets.filter((asset) => asset.durationSeconds >= 5 && !isBuiltInSound(asset) && asset.id !== ownSong?.id)
  const chosenSong = useAutoEditStore((state) => state.song)
  // A song of another project may be gone by now.
  const known = chosenSong === 'none' || chosenSong?.startsWith('new') || (chosenSong === 'own' && ownSong) || LOOPS.some(({ id }) => id === chosenSong) || projectSounds.some(({ id }) => id === chosenSong)
  const song = known && chosenSong ? chosenSong : 'new'
  const fromProject: EditItem[] = [
    ...project.assets.filter(({ id }) => !isSlotAsset(id)).map((asset) => ({ kind: 'photo' as const, asset })),
    ...project.videoAssets.map((asset) => ({ kind: 'video' as const, asset })),
  ].slice(0, MAX_ITEMS)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const mediaInput = useRef<HTMLInputElement>(null)
  const songInput = useRef<HTMLInputElement>(null)

  const addFiles = async (files: File[]) => {
    const room = MAX_ITEMS - items.length
    setError(files.length > room ? `Only ${MAX_ITEMS} photos and videos fit in one edit.` : null)
    setBusy('Reading your files…')
    try {
      await importEditItems(
        files.slice(0, room),
        (item) => addItems([item]),
        (message) => setError(message),
      )
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'A file could not be read.')
    } finally {
      setBusy(null)
    }
  }

  const addSong = async (file: File) => {
    setBusy('Reading the song…')
    setError(null)
    try {
      const result = await importAudioFile(file)
      if (result.ok) {
        change({ ownSong: result.asset, song: 'own' })
      } else setError(result.error)
    } finally {
      setBusy(null)
    }
  }

  const move = (index: number, by: number) => {
    const next = [...items]
    const [item] = next.splice(index, 1)
    next.splice(index + by, 0, item)
    change({ items: next })
  }

  const make = async () => {
    setBusy(smart ? 'Looking at your pictures…' : 'Finding the beat and putting it together…')
    setError(null)
    try {
      const all = items.map(({ item }) => item)
      const { items: chosen, leftOut } = smart ? await chooseWell(all, (done) => setBusy(`Looking at your pictures… ${done} of ${all.length}`)) : { items: all, leftOut: [] }
      setBusy('Finding the beat and putting it together…')
      const length = seconds ?? editSeconds(chosen, style)
      const chooseMusic = async () => {
        if (song.startsWith('new')) {
          const pick = freshSong(style, song.split(':')[1] as GenreId | undefined, lastGenre)
          lastGenre = pick.genre
          setBusy('Writing a song for this video…')
          return makeSong(pick, length + 2)
        }
        const asset = song === 'none' ? null : song === 'own' ? ownSong : (projectSounds.find(({ id }) => id === song) ?? builtInSound(song))
        return asset && prepareMusic(asset, length)
      }
      const music = await chooseMusic()
      setBusy('Finding the beat and putting it together…')
      const video = autoEdit({ items: chosen, style, width: size.width, height: size.height, seconds, music, title, ending, keepSound, effects: effects ? editSounds(style) : null })
      video.design = { kind: 'style', id: style }
      // Several versions stay apart in the list of projects.
      await startNewProject(made.length > 0 ? { ...video, name: `${video.name} (${editStyle(style).name})` } : video)
      useAutoEditStore.getState().finished(useProjectStore.getState().project.id)
      useEditorStore.getState().setWelcomeOpen(false)
      count('autoEdits')
      onClose()
      notify('success', `Your video is ready. ${leftOut.length > 0 ? `Left out ${describeLeftOut(leftOut)}; turn off Smart choice to use everything. ` : ''}${music && song.startsWith('new') ? `The song “${music.asset.name}” was written for it. ` : ''}Press Play to watch it, or try another style with the same pictures.`)
    } catch (problem) {
      console.error('Auto edit failed', problem)
      setError(problem instanceof Error ? problem.message : 'The video could not be made.')
      setBusy(null)
    }
  }

  const size = OUTPUT_SIZES.find(({ id }) => id === sizeId)!
  const hasVideo = items.some(({ item }) => item.kind === 'video')
  return (
    <Modal title={made.length > 0 ? 'Try another style' : 'Auto edit'} onClose={onClose} testId="auto-edit-dialog" size="wide" locked={busy !== null}>
      <p className={dialogStyles.lead}>
        {made.length > 0 ? 'Your pictures, song and words are still here. Choose another style and make a new version; the one you have is kept.' : 'Add your photos and clips, choose a song, and get a video cut to the beat. Your files stay on this device.'}
      </p>

      <div
        className={styles.drop}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault()
          event.stopPropagation()
          if (busy === null) void addFiles([...event.dataTransfer.files])
        }}
      >
        <button type="button" className={styles.add} disabled={busy !== null} onClick={() => mediaInput.current?.click()} data-testid="auto-edit-add">
          <Icons.Plus />
          <span>Add photos and videos</span>
        </button>
        {items.map(({ key, item }, index) => (
          <figure key={key} className={styles.item} data-testid="auto-edit-item">
            {item.kind === 'photo' ? (
              <img src={item.asset.dataUrl} alt={item.asset.name} />
            ) : (
              <span className={styles.clip}>
                <Icons.Video />
                {item.asset.name}
                <small>{Math.round(item.asset.durationSeconds)} s</small>
              </span>
            )}
            <figcaption>
              <button type="button" disabled={index === 0} onClick={() => move(index, -1)} aria-label={`Move ${item.asset.name} earlier`}>
                <Icons.Back />
              </button>
              <button type="button" onClick={() => change({ items: items.filter((other) => other.key !== key) })} aria-label={`Remove ${item.asset.name}`}>
                <Icons.Close />
              </button>
              <button type="button" disabled={index === items.length - 1} onClick={() => move(index, 1)} aria-label={`Move ${item.asset.name} later`} className={styles.later}>
                <Icons.Back />
              </button>
            </figcaption>
          </figure>
        ))}
      </div>
      <input
        ref={mediaInput}
        type="file"
        multiple
        hidden
        accept={MEDIA_ACCEPT_ATTRIBUTE}
        data-testid="auto-edit-files"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])]
          event.target.value = ''
          if (files.length > 0) void addFiles(files)
        }}
      />

      <div className={styles.under}>
        {items.length === 0 && fromProject.length > 0 && (
          <button type="button" disabled={busy !== null} onClick={() => addItems(fromProject)} data-testid="auto-edit-from-project">
            Use the {fromProject.length === 1 ? 'picture' : `${fromProject.length} pictures`} from the open project
          </button>
        )}
        {items.length > 0 && (
          <button type="button" disabled={busy !== null} onClick={() => useAutoEditStore.getState().clear()} data-testid="auto-edit-clear">
            Start with other pictures
          </button>
        )}
      </div>

      <StylePicker items={items} value={style} onChange={(next) => change({ style: next })} width={size.width} height={size.height} title={title} made={made.map((video) => video.style)} busy={busy !== null} />

      <div className={styles.columns}>
        <label className={dialogStyles.stacked}>
          Song
          <span className={styles.song}>
            <select className={dialogStyles.select} aria-describedby="song-note" value={song} onChange={(event) => change({ song: event.target.value })} data-testid="auto-edit-song">
              <option value="new">New song that fits the style</option>
              {ownSong && <option value="own">{ownSong.name}</option>}
              {projectSounds.map((asset) => (
                <option key={asset.id} value={asset.id}>
                  {asset.name} (open project)
                </option>
              ))}
              <optgroup label="New song of a kind">
                {GENRES.map(({ id, name }) => (
                  <option key={id} value={`new:${id}`}>
                    {name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Short loops">
                {LOOPS.map(({ id, label }) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </optgroup>
              <option value="none">No music</option>
            </select>
            <button type="button" className={dialogStyles.secondary} disabled={busy !== null} onClick={() => songInput.current?.click()}>
              Use my own
            </button>
          </span>
          {song.startsWith('new') && <small id="song-note" className={styles.songNote}>Written on this device when you press the button. No two videos get the same one.</small>}
        </label>
        <label className={dialogStyles.stacked}>
          Size
          <select className={dialogStyles.select} value={sizeId} onChange={(event) => change({ sizeId: event.target.value })} data-testid="auto-edit-size">
            {OUTPUT_SIZES.map(({ id, name, hint }) => (
              <option key={id} value={id}>
                {name}: {hint}
              </option>
            ))}
          </select>
        </label>
        <label className={dialogStyles.stacked}>
          Length
          <select className={dialogStyles.select} value={seconds ?? ''} onChange={(event) => change({ seconds: event.target.value ? Number(event.target.value) : null })} data-testid="auto-edit-length">
            <option value="">Automatic{items.length > 0 ? ` (about ${Math.round(editSeconds(items.map(({ item }) => item), style))} s)` : ''}</option>
            {LENGTHS.map((length) => (
              <option key={length} value={length}>
                {length} seconds
              </option>
            ))}
          </select>
        </label>
        <label className={dialogStyles.stacked}>
          Title (optional)
          <input className={dialogStyles.input} value={title} maxLength={80} placeholder="Ama’s graduation" onChange={(event) => change({ title: event.target.value })} data-testid="auto-edit-title" />
        </label>
        <label className={dialogStyles.stacked}>
          Closing words (optional)
          <input className={dialogStyles.input} value={ending} maxLength={80} placeholder="Congratulations!" onChange={(event) => change({ ending: event.target.value })} data-testid="auto-edit-ending" />
        </label>
        <label className={styles.smart}>
          <input type="checkbox" checked={smart} onChange={(event) => change({ smart: event.target.checked })} data-testid="auto-edit-smart" />
          <span>
            <b>Smart choice</b>
            <small>Uses the best part of each clip, keeps the subject in view, and skips blurred photos and near-copies</small>
          </span>
        </label>
        <label className={styles.smart}>
          <input type="checkbox" checked={effects} onChange={(event) => change({ effects: event.target.checked })} data-testid="auto-edit-effects" />
          <span>
            <b>Sound effects</b>
            <small>Soft whooshes on some cuts and a hit under the title, chosen for the style</small>
          </span>
        </label>
        {hasVideo && (
          <label className={styles.keep}>
            <input type="checkbox" checked={keepSound} onChange={(event) => change({ keepSound: event.target.checked })} />
            Keep the sound of my clips
          </label>
        )}
      </div>
      <input
        ref={songInput}
        type="file"
        hidden
        accept={AUDIO_ACCEPT_ATTRIBUTE}
        data-testid="auto-edit-song-file"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) void addSong(file)
        }}
      />

      {error && (
        <div className={dialogStyles.error} role="alert">
          {error}
        </div>
      )}
      <div className={dialogStyles.actions}>
        {busy && (
          <span className={styles.busy} role="status">
            {busy}
          </span>
        )}
        <button type="button" className={dialogStyles.secondary} onClick={onClose} disabled={busy !== null}>
          Cancel
        </button>
        <button type="button" className={dialogStyles.primary} onClick={() => void make()} disabled={busy !== null || items.length === 0} data-testid="auto-edit-make">
          {items.length === 0 ? 'Add something first' : made.length > 0 ? 'Make another version' : 'Make my video'}
        </button>
      </div>
    </Modal>
  )
}
