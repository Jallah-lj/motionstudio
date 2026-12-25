import type { Point } from '../../utils/viewport'
import type { CutClip, CutContext } from './cut-clip'
import { CUT_FPS, sheet } from './cut-clip'
import { fillShape, followLine, LineColors, matchOrder, readPicture, resample } from './outline'
import type { FollowedPicture } from './outline'

/** Pencil lines on a video: drawn at one moment, followed through the others, corrected where needed. */

export interface CutLine {
  id: string
  action: 'keep' | 'remove'
  /** Moments at which the line was drawn or corrected by hand, in order of time. All have the same number of points. */
  marks: readonly LineMark[]
}

export interface LineMark {
  time: number
  points: readonly Point[]
}

/** Where a line is in every picture. */
export type FollowedLines = ReadonlyMap<string, readonly LineMark[]>

const POINTS = 400
/** Lines are followed in pictures of this size; they settle on edges, so more isn't more exact. */
const FOLLOW_SIDE = 480
const SAME = 0.5 / CUT_FPS

/** Adds or replaces the line at a moment. */
export function markLine(line: CutLine, time: number, drawn: readonly Point[]): CutLine {
  const others = line.marks.filter((mark) => Math.abs(mark.time - time) > SAME)
  const even = drawn.length === POINTS ? [...drawn] : resample(drawn, POINTS, true)
  const nearest = line.marks.reduce<LineMark | null>((best, mark) => (!best || Math.abs(mark.time - time) < Math.abs(best.time - time) ? mark : best), null)
  // Between two marks the same point should be about the same place of the subject. A line that was only pulled still has that.
  const points = nearest && drawn.length !== POINTS ? matchOrder(even, nearest.points) : even
  return { ...line, marks: [...others, { time, points }].sort((a, b) => a.time - b.time) }
}

const blend = (a: readonly Point[], b: readonly Point[], share: number) => a.map(({ x, y }, i) => ({ x: x + (b[i].x - x) * share, y: y + (b[i].y - y) * share }))

function lookUp(marks: readonly LineMark[], time: number): readonly Point[] | null {
  if (marks.length === 0) return null
  let low = 0
  let high = marks.length - 1
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (marks[middle].time <= time + 1e-4) low = middle
    else high = middle - 1
  }
  const before = marks[low]
  const after = marks[low + 1]
  if (!after || time <= before.time) return before.points
  return blend(before.points, after.points, (time - before.time) / (after.time - before.time))
}

/** The line at a moment: followed, or estimated between the marks until that is done. */
export function lineAt(line: CutLine, followed: FollowedLines | null, time: number): readonly Point[] | null {
  const mark = line.marks.find((each) => Math.abs(each.time - time) <= SAME)
  if (mark) return mark.points
  const found = followed?.get(line.id)
  if (!found) return lookUp(line.marks, time)
  // Points wander along the line while it is followed, so two pictures can't be blended.
  return found.reduce<LineMark | null>((best, each) => (!best || Math.abs(each.time - time) < Math.abs(best.time - time) ? each : best), null)?.points ?? null
}

/** Finds every line in every picture of the clip, starting from its marks. */
export async function followLines(clip: CutClip, lines: readonly CutLine[], { onProgress, signal }: CutContext): Promise<FollowedLines> {
  const scale = Math.min(1, FOLLOW_SIDE / Math.max(clip.width, clip.height))
  const width = Math.max(16, Math.round(clip.width * scale))
  const height = Math.max(16, Math.round(clip.height * scale))
  const small = sheet(width, height)
  const read = (picture: CanvasImageSource) => {
    small.context.globalCompositeOperation = 'copy'
    small.context.drawImage(picture, 0, 0, width, height)
    return small.context.getImageData(0, 0, width, height).data
  }
  const shrink = (points: readonly Point[]) => points.map(({ x, y }) => ({ x: x * scale, y: y * scale }))
  const grow = (points: readonly Point[]) => points.map(({ x, y }) => ({ x: x / scale, y: y / scale }))

  const states = lines
    .filter(({ marks }) => marks.length > 0)
    .map((line) => ({ line, found: [] as LineMark[], earlier: [] as LineMark[], now: null as Point[] | null, next: 0, since: 0, colors: new LineColors(), drawn: [] as Point[] }))
  const first = Math.min(...states.map(({ line }) => line.marks[0].time))
  const last = Math.max(...states.map(({ line }) => line.marks[0].time))
  // Pictures before the first mark are gone through backwards.
  const work = clip.duration - first + last || 1
  let done = 0

  /** New surroundings are picked up quickly; the subject is trusted to stay as it was. */
  const learn = (state: (typeof states)[number], { pixels }: FollowedPicture, marked: boolean) => {
    if (state.now) state.colors.learn(state.now, pixels, width, height, marked ? { own: 0.3, other: 0.3 } : { own: 0.97, other: 0.85 })
  }

  let before: FollowedPicture | null = null
  for await (const { canvas, time } of clip.pictures(first)) {
    signal.throwIfAborted()
    const picture = readPicture(read(canvas), width, height)
    for (const state of states) {
      const { marks } = state.line
      if (state.now && before) state.now = followLine(state.now, before, picture, state.colors, state.drawn)
      if (state.next < marks.length && marks[state.next].time <= time + SAME) {
        const mark = marks[state.next]
        const wanted = state.now ? matchOrder(shrink(mark.points), state.now) : shrink(mark.points)
        if (state.now) {
          // It ended up a little off. That grew over time, so it is taken back over time as well.
          const off = wanted.map(({ x, y }, i) => ({ x: x - state.now![i].x, y: y - state.now![i].y }))
          const start = marks[state.next - 1].time
          for (let i = state.since; i < state.found.length; i += 1) {
            const share = Math.max(0, (state.found[i].time - start) / Math.max(1e-3, time - start))
            state.found[i] = { ...state.found[i], points: state.found[i].points.map(({ x, y }, n) => ({ x: x + off[n].x * share, y: y + off[n].y * share })) }
          }
        }
        state.now = wanted
        state.drawn = wanted
        state.since = state.found.length
        state.next += 1
        learn(state, picture, true)
      } else learn(state, picture, false)
      if (state.now) state.found.push({ time, points: state.now })
    }
    before = picture
    done = time - first
    onProgress(Math.min(1, done / work))
  }

  // Video can only be read forwards, so this goes back one second at a time.
  for (const state of states) {
    state.now = null
    state.colors = new LineColors()
  }
  let after: FollowedPicture | null = null
  let seen = Infinity
  for (let end = last; end > 0.001; end -= 1) {
    const stretch: { time: number; pixels: Uint8ClampedArray }[] = []
    for await (const { canvas, time } of clip.pictures(Math.max(0, end - 1), end === last ? end + SAME : end)) stretch.push({ time, pixels: read(canvas) })
    signal.throwIfAborted()
    for (const { time, pixels } of stretch.reverse()) {
      // A stretch begins with the picture that was still showing, which the next one ends with.
      if (time >= seen) continue
      seen = time
      const picture = readPicture(pixels, width, height)
      for (const state of states) {
        const mark = state.line.marks[0]
        if (time > mark.time + SAME) continue
        const begun = state.now !== null
        state.now = state.now && after ? followLine(state.now, after, picture, state.colors, state.drawn) : shrink(mark.points)
        if (!begun) state.drawn = state.now
        learn(state, picture, !begun)
        if (time < mark.time - SAME) state.earlier.push({ time, points: state.now })
      }
      after = picture
    }
    onProgress(Math.min(1, (done + last - end + 1) / work))
    // Reading and comparing are quick; this lets the page breathe.
    await new Promise((resolve) => setTimeout(resolve))
  }
  return new Map(states.map(({ line, found, earlier }) => [line.id, [...earlier.reverse(), ...found].map(({ time, points }) => ({ time, points: grow(points) }))]))
}

/** Makes everything outside the lines see-through. `spare` is a canvas of the same size. */
export function cutAlong(context: CanvasRenderingContext2D, spare: CanvasRenderingContext2D, lines: readonly CutLine[], followed: FollowedLines | null, time: number, scale: number, soft: number): void {
  const { width, height } = spare.canvas
  spare.globalCompositeOperation = 'source-over'
  spare.clearRect(0, 0, width, height)
  const shapes = lines.map((line) => ({ action: line.action, points: lineAt(line, followed, time) }))
  const kept = shapes.filter(({ action }) => action === 'keep')
  if (kept.length === 0) {
    spare.fillStyle = '#000000'
    spare.fillRect(0, 0, width, height)
  }
  for (const { points } of kept) if (points) fillShape(spare, points, scale, soft)
  spare.globalCompositeOperation = 'destination-out'
  for (const { action, points } of shapes) if (action === 'remove' && points) fillShape(spare, points, scale, soft)
  spare.globalCompositeOperation = 'source-over'
  context.save()
  context.globalCompositeOperation = 'destination-in'
  context.drawImage(spare.canvas, 0, 0, context.canvas.width, context.canvas.height)
  context.restore()
}

/** Saves the clip with only what the lines keep. */
export async function saveCutLines(clip: CutClip, lines: readonly CutLine[], followed: FollowedLines, soft: number, { onProgress, signal }: CutContext) {
  const saving = await clip.startSaving()
  const spare = sheet(clip.width, clip.height)
  try {
    for await (const { canvas, time } of clip.pictures()) {
      signal.throwIfAborted()
      saving.stage.globalCompositeOperation = 'copy'
      saving.stage.drawImage(canvas, 0, 0, clip.width, clip.height)
      saving.stage.globalCompositeOperation = 'source-over'
      cutAlong(saving.stage, spare.context, lines, followed, time, 1, soft)
      await saving.add(time)
      onProgress(Math.min(1, time / Math.max(0.1, clip.duration)))
    }
    return await saving.finish()
  } catch (error) {
    await saving.cancel()
    throw error
  }
}
