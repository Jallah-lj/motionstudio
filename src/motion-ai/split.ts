import { cloneLayerWithNewIds } from '../engine/layer-operations'
import { LIMITS } from '../engine/types'
import type { Scene } from '../engine/types'
import type { Scope } from './edits'

const counts = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const amount = '(\\d+|' + counts.join('|') + ')'
const parts = new RegExp('\\b' + amount + '\\s+(?:(?:equal|even|short|separate|smaller|different|video|equal[- ]length)\\s+)*(?:clips?|pieces?|parts?|sections?|segments?|videos?)\\b', 'i')
const into = new RegExp('\\b(?:into|in)\\s+' + amount + '(?:\\s+evenly)?[.!?\\s]*$', 'i')

/** An explicit number of parts determines the cut times. Never infer a count from a timestamp. */
export function requestedParts(prompt: string, pending = false) {
  const text = prompt.trim().toLowerCase()
  if (/\b(?:don['’]t|do not|never|without|uneven|unequal|remove|delete|seconds?|minutes?|frames?|every)\b|\d[:.]\d|\d\s*(?:s|ms|min)\b/.test(text)) return
  const split = /\b(?:split|cut|divide|chop|slice|break|separate|splitting|cutting)\b/.test(text)
  if (split && /\b(half|halves|thirds|quarters)\b/.test(text))
    return /thirds/.test(text) ? 3 : /quarters/.test(text) ? 4 : 2
  const match = parts.exec(text) ?? (split ? into.exec(text) : null) ??
    (pending ? new RegExp('^(?:make it |try )?' + amount + '(?: please)?[.!? ]*$').exec(text) : null)
  if (match && (split || pending || /\b(?:into|evenly|equal|make|create)\b/.test(text)))
    return /^\d+$/.test(match[1]) ? Number(match[1]) : counts.indexOf(match[1])
  if (/^(?:please )?(?:cut|split|divide) (?:this|it|the video) evenly[.!? ]*$/.test(text)) return 2
}

export function splitIssue(scope: Scope, count: number) {
  const video = scope.scene.layers.find(item => item.id === scope.ids[0])
  if (!Number.isInteger(count) || count < 2 || count > 12) return 'I can divide a video into 2 to 12 clips at a time. How many would you like?'
  if (scope.ids.length !== 1 || video?.type !== 'video' || scope.audio)
    return scope.scene.layers.some(item => item.type === 'video')
      ? 'I can only divide one video at a time. Tap the one you mean and I’ll make the ' + count + ' clips.'
      : 'Add a video first. I’ll divide it into ' + count + ' clips for you.'
  if (video.locked || !video.visible) return 'This video is locked or hidden. Turn that off in Layers and I’ll split it.'
  if (scope.scene.layers.length + count - 1 > LIMITS.layersPerScene) return 'This scene is full. Try fewer clips or free up space in Layers.'
  if (Math.min(video.outFrame ?? scope.scene.durationFrames, scope.scene.durationFrames) - video.inFrame < count)
    return 'This video is too short for that many clips. Try fewer pieces or choose a longer video.'
}

export function sections(scope: Scope, count: number) {
  if (splitIssue(scope, count)) return []
  const video = scope.scene.layers.find(layer => layer.id === scope.ids[0])!
  const frames = Math.min(video.outFrame ?? scope.scene.durationFrames, scope.scene.durationFrames) - video.inFrame
  const edge = (index: number) => video.inFrame + Math.round(frames * index / count)
  return Array.from({ length: count }, (_, i) => ({ start: edge(i), end: edge(i + 1) }))
}

export function splitVideo(scope: Scope, count: number): Scene {
  const spans = sections(scope, count)
  if (!spans.length) return scope.scene
  const layers = [...scope.scene.layers].sort((a, b) => a.zIndex - b.zIndex).flatMap(layer => {
    if (layer.id !== scope.ids[0]) return [layer]
    // Keep the original source clock even on trimmed, reversed and speed-ramped footage.
    return spans.map(({ start, end }, i) => ({
      ...(i === 0 ? layer : cloneLayerWithNewIds(layer)),
      name: layer.name.slice(0, LIMITS.nameLength - 8) + ' · ' + (i + 1),
      inFrame: start, outFrame: end,
      enter: i === 0 ? layer.enter : null, exit: i === count - 1 ? layer.exit : null,
    }))
  }).map((layer, zIndex) => ({ ...layer, zIndex }))
  return { ...scope.scene, layers }
}
