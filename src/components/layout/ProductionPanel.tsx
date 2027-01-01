import { useId, useRef, useState } from 'react'
import { CINEMA_FRAMES, cinemaFrameOf } from '../../engine/cinema-frame'
import { LOUDNESS_TARGETS } from '../../engine/loudness'
import type { Loudness, LoudnessTarget } from '../../engine/loudness'
import { chapterList, checksOf, defaultCredits, shotsOf } from '../../engine/production'
import type { CheckId, ShotState, SoundRole } from '../../engine/production'
import { SHOT_SIZES } from '../../engine/production-kinds'
import type { ShotSize } from '../../engine/production-kinds'
import { musicCredits } from '../../engine/credits'
import { MEDIA_ACCEPT_ATTRIBUTE } from '../../services/media-import'
import { addChapter, creditsText, masterMix, openSubtitles, putCredits, removeChapter, renameChapter, saveShotList, saveSound, saveSubtitles, setCinemaFrame } from '../../services/production'
import { replacePhotos } from '../../services/replace-photos'
import { useBrandStore } from '../../stores/brand-store'
import { useEditorStore } from '../../stores/editor-store'
import type { LibraryTab } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { useSelectionStore } from '../../stores/selection-store'
import { formatClock } from '../../utils/format'
import { Icons } from '../icons'
import library from './LibraryPanel.module.css'
import { Scopes } from './Scopes'
import styles from './ProductionPanel.module.css'

const openDialog = () => useEditorStore.getState().setProjectDialog('production')

/** The parts of the film and the shots that tell them. */
export function ShotsPanel() {
  const scene = useProjectStore(selectActiveScene)
  const fps = useProjectStore((state) => state.project.fps)
  const frame = useEditorStore((state) => state.currentFrame)
  const setFrame = useEditorStore((state) => state.setFrame)
  const input = useRef<HTMLInputElement>(null)
  const target = useRef<string[]>([])
  const [name, setName] = useState('')
  const chapters = scene.plan?.chapters ?? []
  const shots = shotsOf(scene)
  const missing = shots.filter(({ filled }) => !filled)

  const go = (shot: ShotState) => {
    // A little into the shot, once it has arrived.
    const end = shot.layer.outFrame ?? scene.durationFrames
    setFrame(Math.min(end - 1, shot.layer.inFrame + Math.round(Math.min(fps * 0.8, (end - shot.layer.inFrame) / 2))), scene.durationFrames)
    useSelectionStore.getState().setSelection([shot.layer.id])
  }
  const choose = (ids: string[]) => {
    target.current = ids
    input.current!.multiple = ids.length > 1
    input.current!.click()
  }

  return (
    <div className={styles.panel}>
      <button type="button" className={library.feature} onClick={openDialog} data-testid="production-new">
        <span>
          <Icons.Production />
        </span>
        <span>
          <b>Produce a full film</b>
          <small>Lay out a new project for a wedding, a film, a commercial and 16 more</small>
        </span>
      </button>

      {shots.length > 0 && (
        <div className={styles.progress}>
          <p data-testid="shots-progress">
            <b>
              {shots.length - missing.length} of {shots.length}
            </b>{' '}
            shots are yours
          </p>
          <progress max={shots.length} value={shots.length - missing.length} />
          <div className={styles.buttons}>
            {missing.length > 0 && (
              <button type="button" onClick={() => choose(missing.map(({ layerId }) => layerId))} data-testid="shots-fill">
                <Icons.Upload /> Add my clips in order
              </button>
            )}
            <button type="button" onClick={saveShotList} data-testid="shots-save">
              <Icons.Download /> Shot list
            </button>
          </div>
        </div>
      )}

      {chapters.length === 0 && <p className={library.lead}>Divide this video into parts. They show above the timeline, and you can paste them on YouTube as chapters.</p>}
      <ol className={styles.parts}>
        {chapters.map((chapter) => (
          <li key={chapter.id} data-testid="part">
            <div className={styles.part}>
              <button type="button" onClick={() => setFrame(chapter.frame, scene.durationFrames)} title="Go to this part">
                {formatClock(chapter.frame / fps)}
              </button>
              <input key={chapter.name} defaultValue={chapter.name} aria-label="Name of the part" maxLength={120} onBlur={(event) => event.target.value !== chapter.name && renameChapter(chapter.id, event.target.value)} onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()} />
              <button type="button" onClick={() => removeChapter(chapter.id)} aria-label={`Remove the part ${chapter.name}`} title="Remove this part. Its shots stay.">
                <Icons.Close />
              </button>
            </div>
            {chapter.aim && <p>{chapter.aim}</p>}
            {shots
              .filter((shot) => shot.chapter?.id === chapter.id)
              .map((shot) => {
                const size = SHOT_SIZES[shot.size as ShotSize]
                return (
                  <div key={shot.layerId} className={styles.shot} data-filled={shot.filled || undefined} data-testid="shot">
                    <button type="button" className={styles.what} onClick={() => go(shot)}>
                      <span>
                        {shot.what}
                        <small title={size?.how}>
                          {size?.name ?? shot.size}, {(((shot.layer.outFrame ?? scene.durationFrames) - shot.layer.inFrame) / fps).toFixed(1)} s{size ? `. ${size.how}.` : ''}
                        </small>
                      </span>
                    </button>
                    <button type="button" className={styles.fill} onClick={() => choose([shot.layerId])} aria-label={`${shot.filled ? 'Replace' : 'Add'} the shot: ${shot.what}`} title={shot.filled ? 'Use another clip' : 'Add your clip'} data-testid="shot-add">
                      {shot.filled ? <Icons.Check /> : <Icons.Plus />}
                    </button>
                  </div>
                )
              })}
          </li>
        ))}
      </ol>
      <form
        className={styles.add}
        onSubmit={(event) => {
          event.preventDefault()
          addChapter(name, frame)
          setName('')
        }}
      >
        <input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} placeholder="Name of a new part" aria-label="Name of a new part" data-testid="part-name" />
        <button type="submit" data-testid="part-add">
          Add at {formatClock(frame / fps)}
        </button>
      </form>
      {chapters.length > 1 && (
        <button
          type="button"
          className={styles.wide}
          onClick={() =>
            void navigator.clipboard.writeText(chapterList(chapters, fps)).then(
              () => useEditorStore.getState().notify('success', 'Copied. Paste it into the description of your YouTube video.'),
              () => useEditorStore.getState().notify('error', 'The browser did not allow copying.'),
            )
          }
          data-testid="parts-copy"
        >
          <Icons.Duplicate /> Copy chapters for YouTube
        </button>
      )}
      <input
        ref={input}
        type="file"
        hidden
        accept={MEDIA_ACCEPT_ATTRIBUTE}
        data-testid="shot-file"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])]
          event.target.value = ''
          if (files.length > 0) void replacePhotos(target.current, files)
        }}
      />
    </div>
  )
}

const CHECKS: Record<CheckId, { name: string; todo: string; tab: LibraryTab }> = {
  pictures: { name: 'Pictures', todo: 'Some shots still show an example', tab: 'shots' },
  voice: { name: 'Voices', todo: 'Record a narrator, or use clips with sound', tab: 'effects' },
  music: { name: 'Music', todo: 'Choose or write a song', tab: 'music' },
  sound: { name: 'Sound effects', todo: 'Doors, steps and wind make it real', tab: 'effects' },
  colour: { name: 'Colour', todo: 'Give all shots one look', tab: 'pro-effects' },
  titles: { name: 'Titles', todo: 'Say what it is and who speaks', tab: 'titles' },
  subtitles: { name: 'Subtitles', todo: 'Many people watch without sound', tab: 'captions' },
  credits: { name: 'Credits', todo: 'Thank everybody who helped', tab: 'finish' },
}
const STEMS: readonly { role: SoundRole | null; name: string }[] = [
  { role: null, name: 'Whole mix' },
  { role: 'voice', name: 'Voices' },
  { role: 'music', name: 'Music' },
  { role: 'effects', name: 'Effects' },
]
const level = (value: number) => value.toFixed(1).replace('-', '−')

/** Everything between the last cut and the finished file. */
export function FinishPanel() {
  const project = useProjectStore((state) => state.project)
  const scene = useProjectStore(selectActiveScene)
  const openLibrary = useEditorStore((state) => state.openLibrary)
  const notify = useEditorStore((state) => state.notify)
  const brandName = useBrandStore((state) => state.name)
  const [target, setTarget] = useState<LoudnessTarget>('online')
  const [busy, setBusy] = useState<{ what: string; share: number } | null>(null)
  const [loudness, setLoudness] = useState<(Loudness & { of: typeof scene.audio }) | null>(null)
  const written = creditsText(scene)
  const songs = musicCredits(project).map(({ title, artist }) => `${title}, ${artist}`).join('; ')
  const [credits, setCredits] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const creditsId = useId()
  const checks = checksOf(project, scene)
  const done = checks.filter((check) => check.done).length
  const frame = cinemaFrameOf(scene.layers, project)
  const goal = LOUDNESS_TARGETS.find(({ id }) => id === target)!

  const work = async (what: string, job: (progress: (share: number) => void) => Promise<void>) => {
    setBusy({ what, share: 0 })
    try {
      await job((share) => setBusy({ what, share }))
    } catch (error) {
      console.error(what, error)
      notify('error', 'That did not work. One of the sounds could not be read.')
    } finally {
      setBusy(null)
    }
  }
  const master = () =>
    work('Listening to the whole mix', async (progress) => {
      const result = await masterMix(goal.lufs, progress)
      if (!result || result.lufs === null) return void notify('info', 'There is nothing to hear in this video yet.')
      setLoudness({ ...result, of: selectActiveScene(useProjectStore.getState()).audio })
      const off = goal.lufs - result.lufs
      notify(Math.abs(off) < 1 ? 'success' : 'info', Math.abs(off) < 1 ? `The mix is now at ${level(result.lufs)} LUFS, right for ${goal.name}.` : `The mix is now at ${level(result.lufs)} LUFS. Louder than this it would distort: turn on Even loudness for the sound with the highest peaks.`)
    })

  return (
    <div className={styles.panel}>
      <section>
        <h3>
          Ready to deliver? <small data-testid="finish-count">{done} of {checks.length}</small>
        </h3>
        <ul className={styles.checks}>
          {checks.map(({ id, done: ready }) => (
            <li key={id} data-done={ready || undefined} data-testid={`check-${id}`}>
              <span aria-hidden="true">{ready ? <Icons.Check /> : null}</span>
              <b>
                {CHECKS[id].name}
                {!ready && <small>{CHECKS[id].todo}</small>}
              </b>
              {!ready && CHECKS[id].tab !== 'finish' && (
                <button type="button" onClick={() => openLibrary(CHECKS[id].tab)}>
                  Open
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3>Cinema frame</h3>
        <div className={styles.frames} role="radiogroup" aria-label="Cinema frame">
          <button type="button" role="radio" aria-checked={frame === null} onClick={() => setCinemaFrame(null)} data-testid="frame-none">
            <i style={{ aspectRatio: project.width / project.height }} />
            None
          </button>
          {CINEMA_FRAMES.map(({ ratio, name, use }) => (
            <button key={name} type="button" role="radio" aria-checked={frame !== null && Math.abs(frame - ratio) < 0.02} title={use} onClick={() => setCinemaFrame(ratio)} disabled={Math.abs(project.width / project.height - ratio) < 0.01} data-testid={`frame-${name}`}>
              <i style={{ aspectRatio: ratio }} />
              {name}
            </button>
          ))}
        </div>
      </section>

      <section>
        <h3>Scopes</h3>
        <Scopes />
      </section>

      <section>
        <h3>Sound mix</h3>
        <p className={library.lead}>Lowers music under voices, then brings the whole mix to the loudness your viewers expect.</p>
        <label className={styles.field}>
          For
          <select value={target} onChange={(event) => setTarget(event.target.value as LoudnessTarget)} disabled={busy !== null} data-testid="master-target">
            {LOUDNESS_TARGETS.map(({ id, name, lufs }) => (
              <option key={id} value={id}>
                {name}, {level(lufs)} LUFS
              </option>
            ))}
          </select>
        </label>
        <button type="button" className={styles.gold} onClick={() => void master()} disabled={busy !== null} data-testid="master-mix">
          <Icons.Sound /> Master the mix
        </button>
        {loudness && loudness.of === scene.audio && loudness.lufs !== null && (
          <p className={styles.reading} data-testid="loudness">
            {level(loudness.lufs)} LUFS, highest peak {level(loudness.peak)} dB
          </p>
        )}
        <div className={styles.stems} role="group" aria-label="Save the sound as WAV">
          {STEMS.map(({ role, name }) => (
            <button key={name} type="button" disabled={busy !== null} onClick={() => void work(`Saving: ${name.toLowerCase()}`, async (progress) => void ((await saveSound(role, progress)) || notify('info', `There is nothing to save under ${name.toLowerCase()}.`)))} data-testid={`stem-${role ?? 'all'}`}>
              {name}
            </button>
          ))}
          <small>Saves uncompressed WAV files for other programs</small>
        </div>
        {busy && (
          <p className={styles.reading} role="status">
            {busy.what}… {Math.round(busy.share * 100)}%
          </p>
        )}
      </section>

      <section>
        <h3>
          <label htmlFor={creditsId}>Rolling credits</label>
        </h3>
        <textarea id={creditsId} rows={9} maxLength={4000} value={credits ?? written ?? defaultCredits(project.name, brandName, songs || undefined)} onChange={(event) => setCredits(event.target.value)} spellCheck={false} data-testid="credits-text" />
        <p className={styles.hint}>“Role: Name” makes two columns. A line by itself becomes a heading.</p>
        <button
          type="button"
          className={styles.wide}
          onClick={() => {
            putCredits(credits ?? written ?? defaultCredits(project.name, brandName, songs || undefined))
            setCredits(null)
          }}
          data-testid="credits-put"
        >
          {written === null ? 'Add to the end' : 'Update the credits'}
        </button>
      </section>

      <section>
        <h3>Subtitle files</h3>
        <div className={styles.buttons}>
          <button type="button" onClick={() => file.current?.click()} data-testid="subtitles-open">
            <Icons.Upload /> Open SRT or VTT
          </button>
          <button type="button" onClick={() => saveSubtitles('srt')} data-testid="subtitles-srt">
            Save SRT
          </button>
          <button type="button" onClick={() => saveSubtitles('vtt')} data-testid="subtitles-vtt">
            Save VTT
          </button>
        </div>
        <input
          ref={file}
          type="file"
          hidden
          accept=".srt,.vtt,text/vtt"
          data-testid="subtitles-file"
          onChange={(event) => {
            const chosen = event.target.files?.[0]
            event.target.value = ''
            if (chosen) void openSubtitles(chosen)
          }}
        />
      </section>
    </div>
  )
}
