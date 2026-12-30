import type { EditItem } from '../engine/auto-edit'
import { autoLight } from '../engine/auto-light'
import { insightOf, judge, rateMoments } from '../engine/picture-insight'
import type { Insight, LeftOut, Moment } from '../engine/picture-insight'
import type { PictureAdjust } from '../engine/types'
import { mediaBlob } from '../media/media-library'

const SIDE = 240
/** Looks into a clip: about twice a second, never more than this often. */
const MOST_LOOKS = 24

interface Seen extends Insight {
  /** What would balance its light. */
  balance: PictureAdjust
}

function look(source: CanvasImageSource, width: number, height: number): Seen | null {
  const scale = Math.min(1, SIDE / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(8, Math.round(width * scale))
  canvas.height = Math.max(8, Math.round(height * scale))
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return null
  context.drawImage(source, 0, 0, canvas.width, canvas.height)
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
  return { ...insightOf(data, canvas.width, canvas.height), balance: autoLight(data) }
}

async function lookAtPhoto(url: string): Promise<Seen | null> {
  const image = new Image()
  image.src = url
  await image.decode()
  return look(image, image.naturalWidth, image.naturalHeight)
}

async function lookAtClip(id: string, seconds: number): Promise<{ insight: Seen | null; moments: Moment[] }> {
  const blob = mediaBlob(id)
  if (!blob) return { insight: null, moments: [] }
  const { ALL_FORMATS, BlobSource, CanvasSink, Input } = await import('mediabunny')
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS })
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track || !(await track.canDecode())) return { insight: null, moments: [] }
    const count = Math.max(3, Math.min(MOST_LOOKS, Math.round(seconds * 2)))
    const times = Array.from({ length: count }, (_, index) => ((index + 0.5) / count) * seconds)
    const first = await track.getFirstTimestamp()
    const samples: { at: number; insight: Seen }[] = []
    let index = 0
    for await (const picture of new CanvasSink(track, { poolSize: 1 }).canvasesAtTimestamps(times.map((time) => first + time))) {
      const at = times[index++]
      const insight = picture && look(picture.canvas, picture.canvas.width, picture.canvas.height)
      if (insight) samples.push({ at, insight })
    }
    if (samples.length === 0) return { insight: null, moments: [] }
    const moments = rateMoments(samples)
    const best = moments.reduce((top, moment, at) => (moment.score > moments[top].score ? at : top), 0)
    // Where the subject is most of the time.
    const mean = (axis: 'x' | 'y') => samples.reduce((sum, { insight }) => sum + insight.focus[axis], 0) / samples.length
    return { insight: { ...samples[best].insight, focus: { x: mean('x'), y: mean('y') } }, moments }
  } finally {
    input.dispose()
  }
}

/** Looks at everything chosen for an edit. What can't be judged is used as it is. */
export async function chooseWell(items: readonly EditItem[], onProgress: (done: number) => void): Promise<{ items: EditItem[]; leftOut: LeftOut[] }> {
  const seen: { insight: Seen | null; moments: Moment[] }[] = []
  for (const item of items) {
    try {
      seen.push(item.kind === 'photo' ? { insight: await lookAtPhoto(item.asset.dataUrl), moments: [] } : await lookAtClip(item.asset.id, item.asset.durationSeconds))
    } catch {
      seen.push({ insight: null, moments: [] })
    }
    onProgress(seen.length)
  }
  // Clips are long and their moments differ, so only photos are left out.
  const verdicts = judge(seen.map(({ insight }, index) => (items[index].kind === 'photo' ? insight : null)))
  return {
    items: items.flatMap((item, index) => (verdicts[index] ? [] : [{ ...item, focus: seen[index].insight?.focus, light: seen[index].insight?.balance, ...(seen[index].moments.length > 0 ? { moments: seen[index].moments } : {}) }])),
    leftOut: verdicts.filter((verdict) => verdict !== null),
  }
}

/** "2 blurred photos and 1 near-copy", for the message afterwards. */
export function describeLeftOut(leftOut: readonly LeftOut[]): string {
  const count = (reason: LeftOut) => leftOut.filter((other) => other === reason).length
  const [blurred, dark, copies] = [count('blurred'), count('dark'), count('copy')]
  const parts = [
    ...(copies ? [`${copies} near-${copies === 1 ? 'copy' : 'copies'}`] : []),
    ...(blurred ? [`${blurred} blurred photo${blurred === 1 ? '' : 's'}`] : []),
    ...(dark ? [`${dark} very dark photo${dark === 1 ? '' : 's'}`] : []),
  ]
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : (parts[0] ?? '')
}
