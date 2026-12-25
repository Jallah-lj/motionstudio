import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icons } from '../../components/icons'
import { Modal } from '../../components/ui/Modal'
import dialog from '../../components/layout/Dialogs.module.css'
import type { VideoAsset, VideoLayer } from '../../engine/types'
import { CUT_FPS, openCutClip, sheet } from '../../services/cutout/cut-clip'
import type { CutClip } from '../../services/cutout/cut-clip'
import { cutAlong, followLines, lineAt, markLine, saveCutLines } from '../../services/cutout/cut-lines'
import type { CutLine, FollowedLines } from '../../services/cutout/cut-lines'
import { findEdges } from '../../services/cutout/outline'
import type { EdgeMap } from '../../services/cutout/outline'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { createId } from '../../utils/id'
import type { Point } from '../../utils/viewport'
import { CutStage } from './CutStage'
import type { CutStageHandle } from './CutStage'
import styles from './EdgeBrushDialog.module.css'
import { PENCIL_CURSOR, PencilPath } from './PencilLines'
import { usePencil } from './use-pencil'

/** How much of the removed part still shines through, to see what is being cut. */
const GHOST = 0.3

const lastTime = (clip: CutClip) => Math.max(0, Math.floor(clip.duration * CUT_FPS - 0.01) / CUT_FPS)
const clock = (time: number) => `${Math.floor(time / 60)}:${(time % 60).toFixed(2).padStart(5, '0')}`

interface VideoCutDialogProps {
  layer: VideoLayer
  asset: VideoAsset
  onClose: () => void
}

/** Cutting a video along pencil lines that follow the subject from picture to picture. */
export function VideoCutDialog({ layer, asset, onClose }: VideoCutDialogProps) {
  const notify = useEditorStore((state) => state.notify)
  const [clip, setClip] = useState<CutClip | null>(null)
  const [time, setTime] = useState(0)
  /** Changes when another picture has been read. */
  const [shownTime, setShownTime] = useState<number | null>(null)
  const [lines, setLines] = useState<readonly CutLine[]>([])
  const [past, setPast] = useState<(readonly CutLine[])[]>([])
  const [chosen, setChosen] = useState<string | null>(null)
  /** Drawing a line instead of correcting one. */
  const [fresh, setFresh] = useState(true)
  const [followed, setFollowed] = useState<{ lines: FollowedLines; of: readonly CutLine[] } | null>(null)
  const [soft, setSoft] = useState(1)
  const [snap, setSnap] = useState(true)
  const [busy, setBusy] = useState<{ what: 'follow' | 'save'; done: number } | null>(null)
  const stageRef = useRef<CutStageHandle>(null)
  const picture = useRef<ReturnType<typeof sheet> | null>(null)
  const spares = useRef<{ mask: ReturnType<typeof sheet>; cut: ReturnType<typeof sheet> } | null>(null)
  const edges = useRef<{ map: EdgeMap; scale: number } | null>(null)
  const wanted = useRef<number | null>(null)
  const reading = useRef(false)
  const running = useRef<AbortController | null>(null)
  const warned = useRef(false)
  const line = lines.find(({ id }) => id === chosen) ?? null
  const upToDate = followed !== null && followed.of === lines

  useEffect(() => {
    let current = true
    let opened: CutClip | null = null
    const { project } = useProjectStore.getState()
    openCutClip(asset, layer, { fps: project.fps, durationFrames: selectActiveScene(useProjectStore.getState()).durationFrames })
      .then((made) => {
        opened = made
        if (!current) return made.close()
        picture.current = sheet(made.width, made.height)
        spares.current = { mask: sheet(made.width, made.height), cut: sheet(made.width, made.height) }
        setClip(made)
      })
      .catch((error: unknown) => {
        if (!current) return
        notify('error', error instanceof Error ? error.message : 'The video could not be opened.')
        onClose()
      })
    return () => {
      current = false
      running.current?.abort()
      opened?.close()
    }
    // Opened for one video; it doesn't change while the dialog is up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // One picture is read at a time; while dragging the slider only the latest one matters.
  useEffect(() => {
    if (!clip) return
    wanted.current = time
    if (reading.current) return
    reading.current = true
    const read = async () => {
      try {
        while (wanted.current !== null) {
          const at = wanted.current
          wanted.current = null
          const frame = await clip.pictureAt(at + 0.001)
          const kept = picture.current
          if (!frame || !kept) continue
          kept.context.globalCompositeOperation = 'copy'
          kept.context.drawImage(frame, 0, 0)
          edges.current = null
          setShownTime(at)
        }
      } catch (error) {
        console.warn('A picture of the video could not be read', error)
      } finally {
        reading.current = false
      }
    }
    void read()
  }, [clip, time])

  const change = (next: readonly CutLine[]) => {
    setPast((all) => [...all, lines])
    setLines(next)
  }

  const commit = (points: readonly Point[]) => {
    if (line) change(lines.map((each) => (each === line ? markLine(line, time, points) : each)))
    else {
      const made = markLine({ id: createId(), action: 'keep', marks: [] }, time, points)
      change([...lines, made])
      setChosen(made.id)
    }
    setFresh(false)
  }

  const pencil = usePencil({
    snap,
    onClosed: commit,
    edges: () => {
      const kept = picture.current
      if (!edges.current && kept) {
        const { width, height } = kept.canvas
        edges.current = { map: findEdges(kept.context.getImageData(0, 0, width, height).data, width, height), scale: 1 }
      }
      return edges.current
    },
  })

  // Another moment or line: the pencil gets hold of the line that belongs there.
  const { load } = pencil
  const loadRef = useRef(load)
  useEffect(() => {
    loadRef.current = load
  })
  useEffect(() => {
    if (!fresh) loadRef.current(line ? lineAt(line, followed?.lines ?? null, time) : null)
  }, [line, followed, time, fresh])

  const draw = useCallback(() => {
    const context = stageRef.current?.context()
    const kept = picture.current
    if (!context || !kept || !spares.current) return
    const { width, height } = context.canvas
    context.clearRect(0, 0, width, height)
    if (fresh || lines.length === 0 || shownTime === null) return context.drawImage(kept.canvas, 0, 0, width, height)
    const { mask, cut } = spares.current
    cut.context.globalCompositeOperation = 'copy'
    cut.context.drawImage(kept.canvas, 0, 0)
    cut.context.globalCompositeOperation = 'source-over'
    cutAlong(cut.context, mask.context, lines, followed?.lines ?? null, shownTime, 1, (soft * Math.max(width, height)) / 2000)
    context.globalAlpha = GHOST
    context.drawImage(kept.canvas, 0, 0, width, height)
    context.globalAlpha = 1
    context.drawImage(cut.canvas, 0, 0, width, height)
  }, [fresh, lines, followed, shownTime, soft])
  useEffect(() => {
    const request = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(request)
  }, [draw])

  const run = async <T,>(what: 'follow' | 'save', work: (context: { onProgress: (done: number) => void; signal: AbortSignal }) => Promise<T>): Promise<T | null> => {
    const controller = new AbortController()
    running.current = controller
    setBusy({ what, done: 0 })
    try {
      return await work({ signal: controller.signal, onProgress: (done) => !controller.signal.aborted && setBusy({ what, done }) })
    } catch (error) {
      if (!controller.signal.aborted) {
        console.error('Cutting the video failed', error)
        notify('error', `The video was not cut. ${error instanceof Error ? error.message : ''}`)
      }
      return null
    } finally {
      if (running.current === controller) {
        running.current = null
        setBusy(null)
      }
    }
  }

  const follow = async () => {
    if (!clip) return
    const found = await run('follow', (context) => followLines(clip, lines, context))
    if (found) setFollowed({ lines: found, of: lines })
  }

  const save = async () => {
    if (!clip || !followed) return
    const made = await run('save', (context) => saveCutLines(clip, lines, followed.lines, (soft * Math.max(clip.width, clip.height)) / 2000, context))
    const current = selectActiveScene(useProjectStore.getState()).layers.find(({ id }) => id === layer.id)
    if (!made || current?.type !== 'video' || current.assetId !== layer.assetId) return
    useProjectStore.getState().setCutout(layer.id, made, clip.from)
    notify('success', 'The video is cut out. Put a colour or picture on a layer below it.')
    onClose()
  }

  const undo = () => {
    if (fresh && pencil.canUndo) return pencil.undo()
    if (fresh && lines.length > 0) {
      // Gives up drawing and goes back to the line there was.
      setChosen((id) => id ?? lines[lines.length - 1].id)
      return setFresh(false)
    }
    const before = past[past.length - 1]
    if (!before) return
    setPast(past.slice(0, -1))
    setLines(before)
    const still = before.find(({ id }) => id === chosen) ?? before[before.length - 1]
    setChosen(still?.id ?? null)
    if (!still) {
      setFresh(true)
      pencil.load(null)
    }
  }

  const drawNew = (id: string | null) => {
    setChosen(id)
    setFresh(true)
    pencil.load(null)
  }

  const leave = () => {
    if ((lines.length > 0 || pencil.line.points.length > 0) && !warned.current) {
      warned.current = true
      return notify('info', 'Your cut isn’t saved yet. Close again to leave without it.')
    }
    onClose()
  }

  const step = (by: number) => clip && setTime(Math.min(lastTime(clip), Math.max(0, Math.round(time * CUT_FPS + by) / CUT_FPS)))
  const working = busy !== null
  const hint = busy
    ? busy.what === 'follow'
      ? 'Following the line through the video…'
      : 'Saving the cut video…'
    : fresh
      ? pencil.line.points.length > 0
        ? 'Go on from where you stopped, and come back to the dot to close the line.'
        : lines.length === 0
          ? 'Go to a moment where everything can be seen, and draw around what you want to keep.'
          : 'Draw around it at this moment.'
      : upToDate
        ? 'Move the slider to check. Where the line is off, pull it into place and follow again.'
        : 'Pull any part that isn’t right. Then let the line follow the video.'

  return createPortal(
    <Modal title={layer.original ? 'Fix the cut' : 'Cut out by hand'} onClose={leave} size="wide" testId="video-cut-dialog" locked={working}>
      <div className={styles.tools}>
        <label className={styles.check}>
          <input type="checkbox" checked={snap} onChange={(event) => setSnap(event.target.checked)} disabled={working} data-testid="pencil-snap" />
          Stick to edges
        </label>
        <label className={styles.size}>
          Soft edge
          <input type="range" min={0} max={10} step={0.5} value={soft} disabled={working} onChange={(event) => setSoft(Number(event.target.value))} data-testid="pencil-soft" />
        </label>
        <button type="button" className={styles.undo} onClick={undo} disabled={working || (!pencil.canUndo && past.length === 0)} data-testid="brush-undo">
          <Icons.Undo /> Undo
        </button>
      </div>
      <CutStage
        ref={stageRef}
        width={clip?.width ?? asset.width}
        height={clip?.height ?? asset.height}
        label="The video you are cutting"
        ring={null}
        cursor={working ? 'progress' : pencil.onLine && pencil.line.closed ? 'grab' : PENCIL_CURSOR}
        loupeLine={pencil.shown}
        loading={shownTime === null ? 'Opening the video…' : null}
        onDown={(at) => {
          if (working || shownTime === null) return
          pencil.down(at)
        }}
        onMove={pencil.move}
        onUp={pencil.up}
        onCancel={pencil.cancel}
        onHover={pencil.hover}
      >
        {(unit) => (
          <>
            {lines
              .filter(({ id }) => id !== chosen)
              .map((other) => (
                <PencilPath key={other.id} points={lineAt(other, followed?.lines ?? null, time) ?? []} closed unit={unit} quiet />
              ))}
            <PencilPath points={pencil.shown} closed={pencil.line.closed} unit={unit} testId="pencil-line" />
          </>
        )}
      </CutStage>
      <div className={styles.moments}>
        <button type="button" onClick={() => step(-1)} disabled={working || time <= 0} aria-label="One picture back">
          <Icons.ChevronLeft />
        </button>
        <span className={styles.track}>
          <input
            type="range"
            min={0}
            max={clip ? lastTime(clip) : 1}
            step={1 / CUT_FPS}
            value={time}
            // Leaving a half-drawn line behind at another moment would make no sense.
            disabled={!clip || working || (fresh && pencil.line.points.length > 0)}
            onChange={(event) => setTime(Math.round(Number(event.target.value) * CUT_FPS) / CUT_FPS)}
            aria-label="Moment in the video"
            data-testid="cut-time"
          />
          {clip && line?.marks.map((mark) => <i key={mark.time} style={{ left: `calc(8px + (100% - 16px) * ${mark.time / Math.max(0.01, lastTime(clip))})` }} />)}
        </span>
        <button type="button" onClick={() => step(1)} disabled={!clip || working || time >= lastTime(clip)} aria-label="One picture on">
          <Icons.ChevronRight />
        </button>
        <span className={styles.clock}>{clock(time)}</span>
      </div>
      <div className={styles.below}>
        <p className={styles.hint} role={working ? 'status' : undefined}>
          {hint}
          {busy ? ` ${Math.round(busy.done * 100)}%` : <span className={styles.touch}> Two fingers zoom and move.</span>}
        </p>
        {busy ? (
          <progress className={styles.progress} value={busy.done} max={1} aria-label="Progress" />
        ) : fresh ? (
          pencil.line.points.length > 2 && (
            <div className={styles.shape}>
              <button type="button" className={dialog.secondary} onClick={pencil.close} data-testid="pencil-close">
                Close the line
              </button>
            </div>
          )
        ) : (
          line && (
            <div className={styles.shape}>
              <select
                className={dialog.select}
                value={line.action}
                aria-label="What to do with the inside of this line"
                onChange={(event) => change(lines.map((each) => (each === line ? { ...line, action: event.target.value as CutLine['action'] } : each)))}
                data-testid="line-action"
              >
                <option value="keep">Keep this</option>
                <option value="remove">Remove this</option>
              </select>
              <button type="button" className={dialog.secondary} onClick={() => drawNew(line.id)} data-testid="line-again">
                Draw again
              </button>
              <button type="button" className={dialog.secondary} onClick={() => drawNew(null)} data-testid="line-add">
                Add a line
              </button>
              {lines.length > 1 && (
                <button type="button" className={dialog.secondary} onClick={() => setChosen(lines[(lines.indexOf(line) + 1) % lines.length].id)} data-testid="line-next">
                  Next line
                </button>
              )}
            </div>
          )
        )}
      </div>
      <div className={dialog.actions}>
        <button type="button" className={dialog.secondary} onClick={() => (working ? running.current?.abort() : onClose())} data-testid="cut-cancel">
          {working ? 'Stop' : 'Cancel'}
        </button>
        {upToDate ? (
          <button type="button" className={dialog.primary} onClick={() => void save()} disabled={working || fresh} data-testid="cut-save">
            Save
          </button>
        ) : (
          <button type="button" className={dialog.primary} onClick={() => void follow()} disabled={working || fresh || lines.length === 0} data-testid="cut-follow">
            {followed ? 'Follow again' : 'Follow the video'}
          </button>
        )}
      </div>
    </Modal>,
    document.body,
  )
}
