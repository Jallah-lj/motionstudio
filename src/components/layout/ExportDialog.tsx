import { checkTikTokAudio } from '../../export/tiktok-audio'
import { useEffect, useMemo, useRef, useState } from 'react'
import { CODEC_LABELS, GIF_FPS_OPTIONS, outputFrameCount, QUALITIES, qualityScale, SCALE_OPTIONS } from '../../export/export-types'
import type { Quality, VideoCodecName, VideoFormat } from '../../export/export-types'
import { fillCanvas } from '../../engine/canvas-cover'
import type { VideoLayer } from '../../engine/types'
import { closeAllGaps } from '../../services/clip-editing'
import { checkExport } from '../../engine/export-check'
import { mediaBlob } from '../../media/media-library'
import { projectToLottie } from '../../export/lottie-export'
import { effectiveScale, ExportCancelledError, exportVideo, outputSize, probeVideoCodec, updateHint } from '../../export/video-export'
import { count } from '../../services/usage-counts'
import { rememberError } from '../../services/problem-report'
import { useAuthStore } from '../../stores/auth-store'
import { useEditorStore } from '../../stores/editor-store'
import { useProjectStore } from '../../stores/project-store'
import { downloadBlob, isPhone, saveFile, savesByShareSheet } from '../../utils/download'
import { toSafeFilename } from '../../utils/format'
import { PLAYBACK_SPEEDS } from '../../engine/slow-motion'
import { Modal } from '../ui/Modal'
import { soundClips } from '../../engine/video-operations'
import { OUTPUT_SIZES, resizeProject } from '../../engine/resize'
import type { OutputSize, PictureFit } from '../../engine/resize'
import styles from './Dialogs.module.css'
import look from './ExportDialog.module.css'
import { ExportPreview } from './ExportPreview'
import { DesignLink } from './DesignLink'
import { TikTokPanel } from './TikTokPanel'
import { tiktokAccount } from '../../services/tiktok'
import type { TikTokAccount } from '../../services/tiktok'

type Format = VideoFormat | 'lottie'

const FORMAT_NAMES: Record<Format, string> = { mp4: 'video', gif: 'GIF', lottie: 'Lottie file' }

/** Where people post, and the shape each place wants. */
const PLACES: Record<OutputSize['id'], { name: string; hint: string }> = {
  reel: { name: 'Reel or Status', hint: 'Tall' },
  wide: { name: 'YouTube', hint: 'Wide' },
  square: { name: 'Post', hint: 'Square' },
  portrait: { name: 'Feed post', hint: 'Upright' },
}
const PLACE_ORDER: OutputSize['id'][] = ['reel', 'square', 'portrait', 'wide']

const sameShape = (a: { width: number; height: number }, b: { width: number; height: number }) => Math.abs(a.width / a.height - b.width / b.height) < 0.01

/** The shape in a small box, its longer side always as long. */
const outlineOf = ({ width, height }: { width: number; height: number }) => ({ width: (30 * width) / Math.max(width, height), height: (30 * height) / Math.max(width, height), marginInline: (30 - (30 * width) / Math.max(width, height)) / 2 })

type Status = { kind: 'idle' } | { kind: 'running'; done: number; total: number } | { kind: 'ready'; file: File } | { kind: 'tiktok'; file: File } | { kind: 'error'; message: string }

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const original = useProjectStore((state) => state.project)
  const own = OUTPUT_SIZES.find((size) => sameShape(size, original))
  const [place, setPlace] = useState<OutputSize['id'] | null>(own?.id ?? null)
  const [fit, setFit] = useState<PictureFit>('fill')
  // Another shape is made for this file only; the project stays as it is.
  const project = useMemo(() => {
    const size = OUTPUT_SIZES.find(({ id }) => id === place)
    return !size || sameShape(size, original) ? original : { ...resizeProject(original, size, fit), name: original.name }
  }, [original, place, fit])
  const activeSceneId = useProjectStore((state) => state.activeSceneId)
  const notify = useEditorStore((state) => state.notify)
  const setProjectDialog = useEditorStore((state) => state.setProjectDialog)
  const canReport = useAuthStore((state) => state.status !== 'disabled')
  const sceneIndex = Math.max(0, original.scenes.findIndex((scene) => scene.id === activeSceneId))
  const scene = project.scenes[sceneIndex]
  const [format, setFormat] = useState<Format>('mp4')
  const [size, setSize] = useState<Quality['id'] | number>('high')
  const quality = QUALITIES.find(({ id }) => id === size)
  const scale = quality ? (format === 'gif' ? Math.min(1, qualityScale(project, quality)) : qualityScale(project, quality)) : (size as number)
  const [startFrame] = useState(() => useEditorStore.getState().currentFrame)
  const [speed, setSpeed] = useState(() => useEditorStore.getState().playbackSpeed)
  const speeds = [...new Set<number>([...PLAYBACK_SPEEDS, speed])].sort((a, b) => b - a)
  const [gifFps, setGifFps] = useState<number>(Math.min(20, project.fps))
  const [videoFps, setVideoFps] = useState<number | null>(null)
  const [master, setMaster] = useState(false)
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  const [warnings, setWarnings] = useState<string[]>([])
  const abortRef = useRef<AbortController | null>(null)
  const statusRef = useRef<HTMLDivElement>(null)
  const [tiktok, setTikTok] = useState<TikTokAccount | null>(null)
  const [sending, setSending] = useState(false)
  const running = status.kind === 'running' || sending
  /** Once the video is made for TikTok its size and speed are settled, so they make room for the post. */
  const choosing = status.kind !== 'tiktok'
  useEffect(() => {
    let active = true
    void tiktokAccount().then((account) => active && setTikTok(account))
    return () => {
      active = false
    }
  }, [])

  const fps = format === 'gif' ? gifFps : (videoFps ?? project.fps)
  const outScale = format === 'lottie' ? 1 : effectiveScale(project, { format, fps, scale })
  const { width: outWidth, height: outHeight } = outputSize(project, outScale)
  const sizes = [
    ...SCALE_OPTIONS.map((value) => ({ value: value as number, label: `${Math.round(value * 100)}%` })),
    ...QUALITIES.map((option) => ({ value: qualityScale(project, option), label: option.label as string })).filter(({ value }) => format === 'mp4' && !(SCALE_OPTIONS as readonly number[]).includes(value)),
  ].sort((a, b) => a.value - b.value)
  const probeKey = `${outWidth}x${outHeight}`
  const [probe, setProbe] = useState<{ key: string; codec: VideoCodecName | null } | null>(null)
  const codec = format === 'mp4' && probe?.key === probeKey ? probe.codec : undefined

  // Large sizes depend on the computer's encoder, so find out before the user waits for an export.
  useEffect(() => {
    if (format !== 'mp4') return
    let active = true
    void probeVideoCodec(outWidth, outHeight).then((found) => {
      if (active) setProbe({ key: `${outWidth}x${outHeight}`, codec: found })
    })
    return () => {
      active = false
    }
  }, [format, outWidth, outHeight])
  const frames = outputFrameCount(scene.durationFrames, project.fps * speed, fps)
  const seconds = scene.durationFrames / project.fps / speed
  const lottieWarnings = useMemo(() => (format === 'lottie' ? projectToLottie(project, sceneIndex).warnings : []), [format, project, sceneIndex])

  // The button stays in view on phones, so exporting can start while its progress is out of sight.
  useEffect(() => {
    if (status.kind !== 'idle') statusRef.current?.scrollIntoView({ block: 'center' })
  }, [status.kind])
  const review = useMemo(() => checkExport(project, scene, (id) => format === 'lottie' || !!mediaBlob(id), format === 'mp4'), [project, scene, format])
  const fillOpen = () => {
    const { project: current, updateLayers } = useProjectStore.getState()
    const layers = current.scenes[sceneIndex].layers.filter((layer): layer is VideoLayer => layer.type === 'video' && review.open.includes(layer.id))
    updateLayers(new Map(layers.map((layer) => [layer.id, fillCanvas(layer, current)])))
  }

  const start = async (forTikTok = false) => {
    setWarnings([])
    if (format === 'lottie') {
      const { json, warnings: notes } = projectToLottie(project, sceneIndex, speed)
      downloadBlob(new Blob([JSON.stringify(json)], { type: 'application/json' }), toSafeFilename(project.name, 'lottie.json'))
      notify('success', 'Lottie animation exported.')
      if (notes.length === 0) onClose()
      else setWarnings(notes)
      return
    }
    // Playing at the same time would slow the export down, most of all on phones.
    useEditorStore.getState().setPlaying(false)
    const controller = new AbortController()
    abortRef.current = controller
    setStatus({ kind: 'running', done: 0, total: frames })
    try {
      const { blob, audio, warnings: notes } = await exportVideo(project, sceneIndex, { format, fps, scale, speed, master: master && !forTikTok }, (progress) => setStatus({ kind: 'running', ...progress }), controller.signal)
      count('exports')
      const file = new File([blob], toSafeFilename(project.name, format), { type: blob.type })
      if (forTikTok) {
        await checkTikTokAudio(file, audio)
        if (controller.signal.aborted) throw new ExportCancelledError()
        setWarnings(notes)
        setStatus({ kind: 'tiktok', file })
        return
      }
      if (savesByShareSheet(file)) {
        // The phone's save screen only opens from a tap, so this waits for one.
        setWarnings(notes)
        setStatus({ kind: 'ready', file })
        return
      }
      downloadBlob(blob, file.name)
      notify('success', `${format === 'mp4' ? 'Video' : 'GIF'} exported (${(blob.size / 1024 / 1024).toFixed(1)} MB).`)
      setStatus({ kind: 'idle' })
      if (notes.length === 0) onClose()
      else setWarnings(notes)
    } catch (error) {
      if (error instanceof ExportCancelledError) setStatus({ kind: 'idle' })
      else {
        rememberError(error)
        count('exportsFailed')
        setStatus({ kind: 'error', message: error instanceof Error ? error.message : 'Export failed.' })
      }
    } finally {
      abortRef.current = null
    }
  }

  const reset = () => setStatus((current) => (current.kind === 'running' ? current : { kind: 'idle' }))
  const chooseFormat = (next: Format) => {
    setFormat(next)
    setSize('high')
    setWarnings([])
    reset()
  }
  const hasPictures = original.scenes.some(({ layers }) => layers.some(({ type }) => type === 'image' || type === 'video'))
  const length = `${Number(seconds.toFixed(1))} second${seconds === 1 ? '' : 's'}`
  const title =
    status.kind === 'running' ? `Making your ${FORMAT_NAMES[format]}` : status.kind === 'ready' ? 'Now save it.' : status.kind === 'tiktok' ? (tiktok?.posting ? 'Post to TikTok' : 'Send it to TikTok') : status.kind === 'error' ? 'That did not work.' : format === 'mp4' ? 'Export your video' : `Save as a ${FORMAT_NAMES[format]}.`

  return (
    <Modal title="Export" onClose={onClose} testId="export-dialog" locked={running} size="stage" bare>
      <div className={look.layout}>
      {status.kind === 'tiktok'
        ? <PostPreview file={status.file} sending={sending} />
        : <ExportPreview key={project.id} project={project} scene={scene} startFrame={startFrame} speed={speed} disabled={running} />}
      <div className={look.settings}>
      <h2 className={look.title}>{title}</h2>
      {!running && status.kind !== 'ready' && status.kind !== 'tiktok' && review.notes.length > 0 && (
        <div className={review.blocked ? styles.error : styles.warning} role="status" data-testid="export-check">
          <strong>{review.blocked ? 'Resolve before exporting' : 'Check before exporting'}</strong>
          <ul>{review.notes.map((note) => <li key={note}>{note}</li>)}</ul>
          {review.open.length > 0 && <button type="button" className={look.fix} onClick={fillOpen} data-testid="export-fill-canvas">Fill the canvas</button>}
          {review.gaps > 0 && <button type="button" className={look.fix} onClick={closeAllGaps} data-testid="export-close-gaps">Close the gap{review.gaps === 1 ? '' : 's'}</button>}
        </div>
      )}
      {choosing && format === 'mp4' && outWidth * outHeight >= 3840 * 2160 && <p className={styles.lead}>Large exports need more memory and time. Choose High for a smaller file.</p>}

      {choosing && format === 'mp4' && (
        <>
          <h3 className={look.label} id="export-place">Where is it going?</h3>
          <div className={look.places} role="radiogroup" aria-labelledby="export-place">
            {[...(own ? [] : [null]), ...PLACE_ORDER].map((id) => {
              const target = OUTPUT_SIZES.find((option) => option.id === id)
              return (
                <button
                  key={id ?? 'own'}
                  type="button"
                  role="radio"
                  aria-checked={place === id}
                  disabled={running}
                  onClick={() => {
                    setPlace(id)
                    if (typeof size === 'number') setSize('high')
                    reset()
                  }}
                  data-testid={`export-place-${id ?? 'own'}`}
                >
                  <i style={outlineOf(target ?? original)} aria-hidden="true" />
                  <span>
                    <strong>{id ? PLACES[id].name : 'As it is'}</strong>
                    <small>{id ? PLACES[id].hint : 'Its own shape'}</small>
                  </span>
                </button>
              )
            })}
          </div>
          {project !== original && hasPictures && (
            <div className={look.fit}>
              <Segments
                label="Photos and videos"
                disabled={running}
                value={fit}
                options={[
                  { id: 'fill', name: 'Photos fill it' },
                  { id: 'whole', name: 'Show photos whole' },
                ]}
                onChange={(next) => {
                  setFit(next)
                  reset()
                }}
                testId="export-fit"
              />
            </div>
          )}
        </>
      )}

      {choosing && format !== 'lottie' && (
        <>
          <div className={look.labelRow}>
            <h3 className={look.label}>{format === 'gif' ? 'Size' : 'Quality'}</h3>
            <select
              className={look.exact}
              aria-label="Exact size"
              value={scale}
              onChange={(event) => {
                setSize(Number(event.target.value))
                reset()
              }}
              disabled={running}
              data-testid="export-scale"
            >
              {sizes.map(({ value, label }) => {
                const out = outputSize(project, value)
                return (
                  <option key={value} value={value}>
                    {label} · {out.width} × {out.height}
                  </option>
                )
              })}
            </select>
          </div>
          {format === 'mp4' ? (
            <Segments
              label="Quality"
              disabled={running}
              value={QUALITIES.find((option) => qualityScale(project, option) === scale)?.id ?? null}
              options={QUALITIES}
              onChange={(next) => {
                setSize(next)
                reset()
              }}
              testId="export-quality"
            />
          ) : (
            <label className={look.labelRow}>
              Frame rate
              <select className={look.exact} value={gifFps} onChange={(event) => setGifFps(Number(event.target.value))} disabled={running} data-testid="export-fps">
                {GIF_FPS_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option} fps
                  </option>
                ))}
              </select>
            </label>
          )}
          {format === 'mp4' && (
            <>
              <label className={look.labelRow}>
                Frame rate
                <select
                  className={look.exact}
                  value={fps}
                  onChange={(event) => {
                    setVideoFps(Number(event.target.value))
                    reset()
                  }}
                  disabled={running}
                  data-testid="export-video-fps"
                >
                  {[...new Set([24, 25, 30, 50, 60, project.fps])].sort((a, b) => a - b).map((option) => (
                    <option key={option} value={option}>
                      {option} fps{option === project.fps ? ', as edited' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className={look.labelRow}>
                <span>
                  Master file
                  <small className={look.masterNote}>For cinema, TV or another editor. Very large.</small>
                </span>
                <input
                  type="checkbox"
                  checked={master}
                  onChange={(event) => {
                    setMaster(event.target.checked)
                    reset()
                  }}
                  disabled={running}
                  data-testid="export-master"
                />
              </label>
            </>
          )}
      <label className={look.labelRow}>
        Speed
        <select
          className={look.exact}
          value={speed}
          onChange={(event) => {
            setSpeed(Number(event.target.value))
            reset()
          }}
          disabled={running}
          data-testid="export-speed"
        >
          {speeds.map((option) => (
            <option key={option} value={option}>
              {option === 1 ? 'Normal (1×)' : `Slow motion (${option}×)`}
            </option>
          ))}
        </select>
      </label>
          <p className={look.promise}>
            {length}
            {format === 'mp4' && soundClips(project, scene).length > 0 ? ' with sound' : ''}. No watermark.
            <small data-testid="export-summary">
              {outWidth} × {outHeight} px · {fps} fps · {seconds.toFixed(2)} s · {frames} frames
              {format === 'gif' && outScale < scale ? ' · GIFs are limited to 1280 px' : ''}
              {codec ? ` · ${CODEC_LABELS[codec]}` : ''}
            </small>
          </p>
          {codec === null && (
            <div className={styles.error} role="alert" data-testid="export-unsupported">
              This device cannot make a video at {outWidth} × {outHeight}. Choose a smaller size. {updateHint()}
            </div>
          )}
          {codec && codec !== 'avc' && (
            <p className={styles.lead} data-testid="export-codec-note">
              This size is too large for H.264 here, so the video uses {CODEC_LABELS[codec]}. It plays in Chrome, Edge and VLC, but some players and older devices can’t open it.
            </p>
          )}
          {outWidth * outHeight > 9_000_000 && <p className={styles.lead}>Videos this large take a while and need plenty of free memory. Imported images are stored at up to 2048 px, so they look softer than shapes and text.</p>}
          {format === 'gif' && soundClips(project, scene).length > 0 && <p className={styles.lead}>GIFs have no sound. Export an MP4 to keep it.</p>}
        </>
      )}
      {format === 'lottie' && (
        <p className={styles.lead}>
          Vector animation as Lottie JSON ({project.width} × {project.height}, {project.fps} fps). Plays in lottie-web, LottieFiles and the iOS and Android Lottie players. Images are embedded.
        </p>
      )}

      {(warnings.length > 0 || lottieWarnings.length > 0) && (
        <div className={styles.warning} data-testid="export-warnings">
          <ul>
            {(warnings.length > 0 ? warnings : lottieWarnings).map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      <div ref={statusRef}>
      {status.kind === 'running' && (
        <>
          <div className={styles.progress} role="progressbar" aria-valuemin={0} aria-valuemax={status.total} aria-valuenow={status.done} data-testid="export-progress">
            <div className={styles.progressBar} style={{ width: `${(status.done / status.total) * 100}%` }} />
          </div>
          <div className={styles.status}>
            {status.done < status.total ? `Rendering frame ${status.done} of ${status.total}…` : 'Putting the file together…'}
          </div>
          {isPhone() && <p className={styles.lead}>Keep MotionStudio open. If the screen turns off, exporting carries on when you come back.</p>}
        </>
      )}
      {status.kind === 'ready' && (
        <p className={styles.lead} role="status" data-testid="export-ready">
          Your {format.toUpperCase()} is ready ({(status.file.size / 1024 / 1024).toFixed(1)} MB). Tap <b>Save to phone</b>, then choose {format === 'mp4' ? 'Save Video for Photos, or ' : ''}Save to Files.
        </p>
      )}
      {status.kind === 'error' && (
        <div className={styles.error} role="alert" data-testid="export-error">
          {status.message} Your project is safe. Try again, or choose a smaller size.
          {canReport && (
            <button
              type="button"
              className={styles.reportLink}
              onClick={() => {
                onClose()
                setProjectDialog('report')
              }}
              data-testid="export-report"
            >
              Report this problem
            </button>
          )}
        </div>
      )}

      </div>

      {!running && format === 'mp4' && status.kind !== 'tiktok' && <DesignLink />}
      {status.kind === 'tiktok' ? (
        <TikTokPanel file={status.file} seconds={seconds} account={tiktok ?? { name: null }} onBusy={setSending} onBack={reset} onSave={() => void saveFile(status.file)} onClose={onClose} />
      ) : (
      <div className={look.actions}>
        {running ? (
          <button type="button" className={look.secondary} onClick={() => abortRef.current?.abort()} data-testid="export-cancel">
            Cancel
          </button>
        ) : status.kind === 'ready' ? (
          <button type="button" className={look.primary} onClick={() => void saveFile(status.file).then((saved) => saved && onClose())} data-testid="export-save">
            Save to phone
          </button>
        ) : (
          <button type="button" className={look.primary} onClick={() => void start()} disabled={review.blocked || (format === 'mp4' && !codec)} data-testid="export-start">
            Export {FORMAT_NAMES[format]}
          </button>
        )}
        {status.kind !== 'ready' && !running && format === 'mp4' && tiktok && (
          <button type="button" className={look.secondary} onClick={() => void start(true)} disabled={review.blocked || !codec} data-testid="export-tiktok">
            {tiktok.posting ? 'Post to TikTok' : 'Send to TikTok'}
          </button>
        )}
      </div>
      )}
      {!running && status.kind !== 'tiktok' && (
        <p className={look.formats}>
          Or save as{' '}
          {(['mp4', 'gif', 'lottie'] as const)
            .filter((option) => option !== format)
            .map((option) => (
              <button key={option} type="button" onClick={() => chooseFormat(option)} data-testid={`export-format-${option}`}>
                {option === 'mp4' ? 'a video' : `a ${FORMAT_NAMES[option]}`}
              </button>
            ))}
        </p>
      )}
      </div>
      </div>
    </Modal>
  )
}

/** A few choices side by side. */
function Segments<Id extends string>({ label, value, options, disabled, onChange, testId }: { label: string; value: Id | null; options: readonly { id: Id; name: string }[]; disabled: boolean; onChange: (id: Id) => void; testId: string }) {
  return (
    <div className={look.segments} role="radiogroup" aria-label={label}>
      {options.map(({ id, name }) => (
        <button key={id} type="button" role="radio" aria-checked={value === id} disabled={disabled} onClick={() => onChange(id)} data-testid={`${testId}-${id}`}>
          {name}
        </button>
      ))}
    </div>
  )
}

function PostPreview({ file, sending }: { file: File; sending: boolean }) {
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const player = video.current!
    const url = URL.createObjectURL(file)
    player.src = url
    return () => {
      player.pause()
      player.removeAttribute('src')
      player.load()
      URL.revokeObjectURL(url)
    }
  }, [file])
  useEffect(() => {
    if (sending) video.current?.pause()
  }, [sending])
  return (
    <div className={look.preview}>
      <video className={look.postPreview} ref={video} aria-label="Preview your TikTok video with sound" playsInline controls={!sending} preload="metadata" />
      <small>Finished video · Play to check the sound.</small>
    </div>
  )
}
