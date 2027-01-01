import { createId } from '../utils/id'
import { clamp } from '../utils/math'
import { resolveLayerAtFrame } from './animation'
import { framesWithPictures, videoTimeAt } from './clip-timing'
import { layerBounds } from './geometry'
import { cloneLayerWithNewIds, normalizeZIndices, removeLayers } from './layer-operations'
import { closeBrokenJoins, joinOf, layerEnd } from './layer-transitions'
import { LIMITS } from './types'
import { splitClip } from './audio-operations'
import type { AudioClip, CaptionCue, Layer, Project, Scene, VideoLayer } from './types'
import { shiftLayerInTime } from './video-operations'

/**
 * Edits that take the rest of the timeline along: closing the gap a deleted
 * clip leaves, trimming without leaving one, and changing the order of clips.
 *
 * Every layer has a row of its own, so there is no track that says what
 * belongs together. Photos and videos that fill the canvas one way or the
 * other count as clips of one film; everything that begins after an edit moves
 * with it, and what runs underneath the edit (music, a logo, a backdrop) stays.
 */
type Stage = Pick<Project, 'width' | 'height' | 'fps' | 'videoAssets'>

/** Whether a layer is a shot of the film rather than something on top of it. */
export function isClip(layer: Layer, stage: Pick<Project, 'width' | 'height'>): boolean {
  if (layer.type !== 'image' && layer.type !== 'video') return false
  const { width, height } = layerBounds(resolveLayerAtFrame(layer, layer.inFrame))
  return width >= stage.width * 0.95 || height >= stage.height * 0.95
}

/** Moves a layer in time. "Until the end" stays that, because the end moves too. */
export function moveInTime(layer: Layer, delta: number): Layer {
  const moved = shiftLayerInTime(layer, delta, LIMITS.maxDurationFrames)
  return layer.outFrame === null && moved !== layer ? { ...moved, outFrame: null } : moved
}

/** Moves everything that begins at `frame` or later, except for the layers in `skip`. */
function shiftFrom(scene: Scene, frame: number, delta: number, skip: ReadonlySet<string> = new Set()): Scene {
  if (delta === 0) return scene
  const limit = (at: number) => clamp(at, 0, LIMITS.maxDurationFrames)
  return {
    ...scene,
    layers: scene.layers.map((layer) => (layer.inFrame >= frame && !layer.locked && !skip.has(layer.id) ? moveInTime(layer, delta) : layer)),
    audio: scene.audio.map((clip) => (clip.startFrame >= frame ? { ...clip, startFrame: limit(clip.startFrame + delta) } : clip)),
    // A part whose beginning was cut out begins where the cut is.
    ...(scene.plan ? { plan: { ...scene.plan, chapters: scene.plan.chapters.map((chapter) => ({ ...chapter, frame: chapter.frame >= frame ? limit(chapter.frame + delta) : delta < 0 && chapter.frame > frame + delta ? limit(frame + delta) : chapter.frame })) } } : {}),
    // Marks inside what was cut out go with it.
    markers: [...new Set(scene.markers.filter((at) => delta > 0 || at >= frame || at < frame + delta).map((at) => (at >= frame ? limit(at + delta) : at)))],
  }
}

/** The scene ends with its contents, but never gets longer than `durationFrames`. */
function withLength(scene: Scene, durationFrames: number): Scene {
  const content = scene.layers.reduce((end, layer) => Math.max(end, layer.outFrame ?? layer.inFrame + 1), 1)
  const length = clamp(Math.max(durationFrames, content), 1, LIMITS.maxDurationFrames)
  return length === scene.durationFrames ? scene : { ...scene, durationFrames: length }
}

export interface Range {
  from: number
  to: number
}

const merge = (ranges: readonly Range[]): Range[] => {
  const merged: Range[] = []
  for (const range of [...ranges].sort((a, b) => a.from - b.from)) {
    const last = merged[merged.length - 1]
    if (last && range.from <= last.to) last.to = Math.max(last.to, range.to)
    else merged.push({ ...range })
  }
  return merged
}

/** The part of a stretch that none of `others` still fills, or null. Layers running all the way beneath it don't count. */
function emptyPart({ from, to }: Range, others: readonly Range[]): Range | null {
  let [start, end] = [from, to]
  for (const other of others) {
    if (other.from < from && other.to > to) continue
    if (other.from <= from) start = Math.max(start, Math.min(to, other.to))
    else if (other.from < to) end = Math.min(end, other.from)
  }
  return end > start ? { from: start, to: end } : null
}

const rangeOf = (layer: Layer, durationFrames: number): Range => ({ from: layer.inFrame, to: layerEnd(layer, durationFrames) })

/** Deletes layers and closes the gaps they leave. */
export function rippleDelete(scene: Scene, ids: readonly string[], stage: Stage): Scene {
  const gone = scene.layers.filter((layer) => ids.includes(layer.id))
  if (gone.length === 0) return scene
  const kindOf = (layer: Layer) => (isClip(layer, stage) ? 'clip' : layer.type)
  const kinds = new Set(gone.map(kindOf))
  const layers = closeBrokenJoins(scene.layers, removeLayers(scene.layers, ids))
  let next: Scene = { ...scene, layers }
  const peers = layers.filter((layer) => kinds.has(kindOf(layer)))
  let closed = 0
  // From the last to the first, so that the earlier ones are still where they were.
  for (const range of merge(gone.map((layer) => rangeOf(layer, scene.durationFrames))).reverse()) {
    const gap = emptyPart(range, peers.map((layer) => rangeOf(layer, scene.durationFrames)))
    if (!gap) continue
    next = shiftFrom(next, gap.to, gap.from - gap.to)
    closed += gap.to - gap.from
  }
  // With nothing left there is no film to pull together.
  return peers.length === 0 ? { ...scene, layers } : withLength(next, scene.durationFrames - closed)
}

/** Deletes a sound and moves the later sounds up. Pictures stay where they are. */
export function rippleDeleteSound(scene: Scene, id: string, fps: number): Scene {
  const gone = scene.audio.find((clip) => clip.id === id)
  if (!gone) return scene
  const rest = scene.audio.filter((clip) => clip.id !== id)
  const range = { from: gone.startFrame, to: Math.round(gone.startFrame + gone.duration * fps) }
  const gap = emptyPart(range, rest.map((clip) => ({ from: clip.startFrame, to: Math.round(clip.startFrame + clip.duration * fps) })))
  return { ...scene, audio: gap ? rest.map((clip) => (clip.startFrame >= gap.to ? { ...clip, startFrame: clip.startFrame + gap.from - gap.to } : clip)) : rest }
}

/** The frames a layer could show; a video ends where the file does. */
function limitsOf(layer: Layer, stage: Stage): { start: number; end: number } {
  const asset = layer.type === 'video' ? stage.videoAssets.find(({ id }) => id === layer.assetId) : undefined
  return layer.type === 'video' && asset ? framesWithPictures(layer, asset.durationSeconds, stage.fps) : { start: -Infinity, end: Infinity }
}

/** How far an end of a clip can be dragged when the rest makes room. */
export function rippleTrimRange(scene: Scene, layer: Layer, side: 'start' | 'end', stage: Stage): { least: number; most: number } {
  const { from, to } = rangeOf(layer, scene.durationFrames)
  const limits = limitsOf(layer, stage)
  if (side === 'start') return { least: Math.min(0, Math.max(limits.start - from, -(LIMITS.maxDurationFrames - scene.durationFrames))), most: to - from - 1 }
  return { least: from + 1 - to, most: Math.max(0, Math.min(limits.end, to + LIMITS.maxDurationFrames - scene.durationFrames) - to) }
}

/** Moves one end of a clip by `delta` frames; what follows stays attached to it. */
export function rippleTrim(scene: Scene, id: string, side: 'start' | 'end', delta: number, stage: Stage): Scene {
  const layer = scene.layers.find((candidate) => candidate.id === id)
  if (!layer) return scene
  const { least, most } = rippleTrimRange(scene, layer, side, stage)
  const by = Math.round(clamp(delta, least, most))
  if (by === 0) return scene
  const { from, to } = rangeOf(layer, scene.durationFrames)
  // The next clip can begin a little before this one ends, under a transition.
  const follows = joinOf(scene.layers, layer, 'exit')?.late.inFrame ?? to
  const grows = side === 'end' ? by : -by
  const room = { ...scene, durationFrames: Math.max(scene.durationFrames, Math.min(LIMITS.maxDurationFrames, scene.durationFrames + grows)) }
  const shifted = shiftFrom(room, follows, grows, new Set([id]))
  const trimmed = side === 'end' ? { ...layer, outFrame: to + by } : by > 0 ? moveInTime({ ...layer, inFrame: from + by, outFrame: to }, -by) : { ...moveInTime({ ...layer, outFrame: to }, -by), inFrame: from }
  return withLength({ ...shifted, layers: shifted.layers.map((candidate) => (candidate.id === id ? trimmed : candidate)) }, scene.durationFrames + grows)
}

/** The clips a dragged clip can go between, and how many of them it passes. */
function placeAmong(scene: Scene, layer: Layer, delta: number, stage: Stage): { others: Layer[]; place: number } {
  const own = rangeOf(layer, scene.durationFrames)
  const middle = (range: Range) => (range.from + range.to) / 2
  const others = scene.layers
    .filter((other) => other.id !== layer.id && !other.locked && isClip(other, stage) && !(other.inFrame <= own.from && layerEnd(other, scene.durationFrames) >= own.to))
    .sort((a, b) => a.inFrame - b.inFrame)
  return { others, place: others.filter((other) => middle(rangeOf(other, scene.durationFrames)) < middle(own) + delta).length }
}

/** Where a dragged clip would go, as the timeline looks now; null when there is nothing to go between. */
export function rippleDropFrame(scene: Scene, id: string, delta: number, stage: Stage): number | null {
  const layer = scene.layers.find((candidate) => candidate.id === id)
  if (!layer) return null
  const { others, place } = placeAmong(scene, layer, delta, stage)
  if (others.length === 0) return null
  // In its old place, that is where it is.
  if (others.filter((other) => other.inFrame < layer.inFrame).length === place) return layer.inFrame
  return place < others.length ? others[place].inFrame : layerEnd(others[place - 1], scene.durationFrames)
}

/** Drops a clip among the others: it takes its place in the order and the rest closes up around it. */
export function rippleMove(scene: Scene, id: string, delta: number, stage: Stage): Scene {
  const layer = scene.layers.find((candidate) => candidate.id === id)
  if (!layer) return scene
  const own = rangeOf(layer, scene.durationFrames)
  const { others, place } = placeAmong(scene, layer, delta, stage)
  if (others.length === 0) return scene
  // Titles and stickers that sit on the clip go with it.
  const riders = scene.layers.filter((candidate) => candidate.id !== id && !candidate.locked && !isClip(candidate, stage) && candidate.outFrame !== null && candidate.inFrame >= own.from && candidate.outFrame <= own.to)
  const lifted = new Set([id, ...riders.map((rider) => rider.id)])

  // Take it out as if it were deleted...
  const kept = closeBrokenJoins(scene.layers, scene.layers.filter((candidate) => !lifted.has(candidate.id)))
  const clips = () => others.map((other) => next.layers.find((candidate) => candidate.id === other.id)!)
  let next: Scene = { ...scene, layers: kept }
  const gap = emptyPart(own, clips().map((clip) => rangeOf(clip, scene.durationFrames)))
  if (gap) next = shiftFrom(next, gap.to, gap.from - gap.to)

  // ...and make room for it between its new neighbours.
  const [early, late] = [clips()[place - 1], clips()[place]]
  const at = early ? Math.min(layerEnd(early, scene.durationFrames), late?.inFrame ?? Infinity) : late.inFrame
  const length = own.to - own.from
  next = shiftFrom({ ...next, durationFrames: Math.min(LIMITS.maxDurationFrames, scene.durationFrames + length) }, at, length)
  const put = (candidate: Layer) => moveInTime(candidate.id === id ? { ...candidate, outFrame: own.to, enter: candidate.enter?.overlap ? null : candidate.enter, exit: candidate.exit?.overlap ? null : candidate.exit } : candidate, at - own.from)
  const byId = new Map([...next.layers, ...[layer, ...riders].map(put)].map((candidate) => [candidate.id, candidate]))
  return withLength({ ...next, layers: scene.layers.map((candidate) => byId.get(candidate.id)!) }, scene.durationFrames)
}

/** Empty stretches between the clips. */
export function gapsBetweenClips(scene: Scene, stage: Pick<Project, 'width' | 'height'>): Range[] {
  const clips = scene.layers.filter((layer) => layer.visible && isClip(layer, stage)).map((layer) => rangeOf(layer, scene.durationFrames)).sort((a, b) => a.from - b.from)
  const gaps: Range[] = []
  let end = clips[0]?.to ?? 0
  for (const clip of clips) {
    if (clip.from > end) gaps.push({ from: end, to: clip.from })
    end = Math.max(end, clip.to)
  }
  return gaps
}

export function closeGaps(scene: Scene, stage: Pick<Project, 'width' | 'height'>): Scene {
  const gaps = gapsBetweenClips(scene, stage)
  if (gaps.length === 0) return scene
  const closed = [...gaps].reverse().reduce((next, gap) => shiftFrom(next, gap.to, gap.from - gap.to), scene)
  return withLength(closed, scene.durationFrames - gaps.reduce((total, { from, to }) => total + to - from, 0))
}

/** Both halves of a layer cut at `frame`. The first keeps its id. */
export function cutLayer(layer: Layer, frame: number): [Layer, Layer] {
  return [{ ...layer, outFrame: frame, exit: null }, { ...cloneLayerWithNewIds(layer), inFrame: frame, enter: null }]
}

/** Holds the picture at `frame` for a while. Everything after it moves along. */
export function freezeFrame(scene: Scene, id: string, frame: number, holdFrames: number, fps: number): { scene: Scene; still: VideoLayer } | null {
  const layer = scene.layers.find((candidate) => candidate.id === id)
  if (layer?.type !== 'video' || frame < layer.inFrame || frame >= layerEnd(layer, scene.durationFrames)) return null
  const hold = Math.round(clamp(holdFrames, 1, LIMITS.maxDurationFrames - scene.durationFrames))
  if (!(hold >= 1)) return null
  const still: VideoLayer = { ...resolveLayerAtFrame(layer, frame), ramp: undefined, reversed: undefined, id: createId(), name: `${layer.name} (still)`.slice(0, LIMITS.nameLength), still: true, from: videoTimeAt(layer, frame, fps), startFrame: frame, speed: 1, inFrame: frame, outFrame: frame + hold, muted: true, enter: null, exit: null, animation: { tracks: {} } }
  const [before, after] = frame > layer.inFrame ? cutLayer(layer, frame) : [null, layer]
  const room = { ...scene, durationFrames: Math.min(LIMITS.maxDurationFrames, scene.durationFrames + hold) }
  const shifted = shiftFrom(room, frame, hold, new Set([id]))
  const layers = [...shifted.layers].sort((a, b) => a.zIndex - b.zIndex).flatMap((candidate) => (candidate.id === id ? [...(before ? [before] : []), still, moveInTime(after, hold)] : [candidate]))
  return { scene: { ...shifted, layers: normalizeZIndices(layers.map((candidate, zIndex) => ({ ...candidate, zIndex }))) }, still }
}

/** Cuts stretches (scene frames) out of one layer and closes up, as when pauses are removed from someone talking. */
export function cutOut(scene: Scene, id: string, stretches: readonly Range[], stage: Stage): Scene {
  let next = scene
  for (const { from, to } of merge(stretches).reverse()) {
    const layer = next.layers.find((candidate) => candidate.id === id)
    if (!layer) return next
    const range = rangeOf(layer, next.durationFrames)
    const [start, end] = [Math.max(range.from, Math.round(from)), Math.min(range.to, Math.round(to))]
    if (end <= start || (start === range.from && end === range.to)) continue
    // The part to throw away gets an id of its own; the clip keeps its id as long as something of it is left.
    const [before, rest] = start > range.from ? cutLayer(layer, start) : [null, layer]
    const [waste, after] = end < range.to ? cutLayer(rest, end) : [rest, null]
    const thrown = { ...waste, id: createId() }
    const pieces = [before, thrown, after && (before ? after : { ...after, id })].filter((piece) => piece !== null)
    const layers = [...next.layers].sort((a, b) => a.zIndex - b.zIndex).flatMap((candidate) => (candidate.id === id ? pieces : [candidate]))
    if (layers.length > LIMITS.layersPerScene) return next
    next = rippleDelete({ ...next, layers: layers.map((candidate, zIndex) => ({ ...candidate, zIndex })) }, [thrown.id], stage)
  }
  return next
}

/** What of a caption is left when stretches of time are gone. Cues keep their words' moments. */
function captionsWithout(cues: readonly CaptionCue[], from: number, to: number): CaptionCue[] {
  const gone = to - from
  const at = (frame: number) => (frame <= from ? frame : frame >= to ? frame - gone : from)
  return cues.flatMap((cue) => {
    if (cue.end <= from) return [cue]
    if (cue.start >= to) return [{ ...cue, start: cue.start - gone, end: cue.end - gone, ...(cue.words ? { words: cue.words.map((word) => word - gone) } : {}) }]
    const tokens = cue.text.split(/\s+/)
    if (!cue.words || cue.words.length !== tokens.length) return at(cue.end) > at(cue.start) ? [{ ...cue, start: at(cue.start), end: at(cue.end), ...(cue.words ? { words: cue.words.map(at) } : {}) }] : []
    const kept = tokens.flatMap((token, index) => (cue.words![index] >= from && cue.words![index] < to ? [] : [{ token, word: at(cue.words![index]) }]))
    const [start, end] = [Math.max(at(cue.start), 0), at(cue.end)]
    return kept.length > 0 && end > start ? [{ ...cue, start, end, text: kept.map(({ token }) => token).join(' '), words: kept.map(({ word }) => word) }] : []
  })
}

/**
 * Takes stretches of time out of the whole scene: whoever speaks is cut, with
 * picture, voice and captions alike, and everything after it moves up. Music
 * and anything else that lies underneath goes on.
 */
export function cutTime(scene: Scene, stretches: readonly Range[], stage: Stage, isVoice: (clip: AudioClip) => boolean): Scene {
  let next = scene
  for (const range of merge(stretches).reverse()) {
    const [from, to] = [Math.max(0, Math.round(range.from)), Math.min(next.durationFrames, Math.round(range.to))]
    const gone = to - from
    if (gone < 1 || gone >= next.durationFrames) continue
    const layers = [...next.layers].sort((a, b) => a.zIndex - b.zIndex).flatMap((layer): Layer[] => {
      const end = layerEnd(layer, next.durationFrames)
      if (layer.type === 'text' && layer.captions) return [{ ...layer, captions: captionsWithout(layer.captions, from, to), outFrame: layer.outFrame === null ? null : layer.outFrame >= to ? layer.outFrame - gone : Math.min(layer.outFrame, from) }]
      if (end <= from) return [layer]
      if (layer.inFrame >= to) return [layer]
      if (layer.type !== 'video') {
        // A title or a picture over it only gets shorter.
        if (layer.inFrame >= from && end <= to) return []
        return layer.inFrame >= from ? [{ ...layer, inFrame: to }] : [layer.outFrame === null ? layer : { ...layer, outFrame: layer.outFrame >= to ? layer.outFrame - gone : from }]
      }
      const before = layer.inFrame < from ? cutLayer(layer, from)[0] : null
      const after = end > to ? (layer.inFrame < to ? cutLayer(layer, to)[1] : layer) : null
      return [...(before ? [before] : []), ...(after ? [before ? after : { ...after, id: layer.id }] : [])]
    })
    const audio = next.audio.flatMap((clip): AudioClip[] => {
      const end = clip.startFrame + clip.duration * stage.fps
      if (end <= from || clip.startFrame >= to || !isVoice(clip)) return [clip]
      const first = clip.startFrame < from ? (splitClip(clip, from, stage.fps)?.[0] ?? null) : null
      const last = end > to ? (clip.startFrame < to ? (splitClip(clip, to, stage.fps)?.[1] ?? null) : clip) : null
      return [...(first ? [first] : []), ...(last ? [first ? last : { ...last, id: clip.id }] : [])]
    })
    if (layers.length > LIMITS.layersPerScene || audio.length > LIMITS.audioClipsPerScene) return next
    const captions = new Set(layers.filter((layer) => layer.type === 'text' && layer.captions).map(({ id }) => id))
    next = shiftFrom({ ...next, layers: layers.map((layer, zIndex) => ({ ...layer, zIndex })), audio }, to, -gone, captions)
    next = { ...next, durationFrames: Math.max(1, next.durationFrames - gone) }
  }
  return next
}

/** Changes a layer in a way that can make it longer or shorter. With `follow`, what comes after it moves along. */
export function retimeLayer(scene: Scene, id: string, change: (layer: Layer) => Layer, follow: boolean): Scene {
  const layer = scene.layers.find((candidate) => candidate.id === id)
  const next = layer && change(layer)
  if (!layer || !next || next === layer) return scene
  const before = layerEnd(layer, scene.durationFrames)
  const longer = (next.outFrame ?? before) - before
  const follows = joinOf(scene.layers, layer, 'exit')?.late.inFrame ?? before
  const room = { ...scene, durationFrames: Math.min(LIMITS.maxDurationFrames, scene.durationFrames + Math.max(0, longer)) }
  const shifted = follow && layer.outFrame !== null ? shiftFrom(room, follows, longer, new Set([id])) : room
  return withLength({ ...shifted, layers: shifted.layers.map((candidate) => (candidate.id === id ? next : candidate)) }, follow ? scene.durationFrames + longer : scene.durationFrames)
}
