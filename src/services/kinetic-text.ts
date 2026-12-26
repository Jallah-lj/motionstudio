import { makeKinetic, replaceWithKinetic } from '../engine/kinetic-text'
import type { KineticStyle } from '../engine/kinetic-text'
import { LIMITS } from '../engine/types'
import type { TextLayer } from '../engine/types'
import { useEditorStore } from '../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../stores/project-store'
import { useSelectionStore } from '../stores/selection-store'
import { playPath } from './motion-tools'

/** Width of a text at a font size of 1, as the browser draws it. */
export function measureWith(layer: Pick<TextLayer, 'fontFamily' | 'letterSpacing'>, bold: boolean): (text: string) => number {
  const context = document.createElement('canvas').getContext('2d')
  if (context) context.font = `${bold ? 'bold ' : ''}100px ${layer.fontFamily}`
  return (text) => (context ? context.measureText(text).width / 100 : text.length * 0.6) + (text.length * (layer.letterSpacing ?? 0)) / 100
}

export function applyKinetic(layer: TextLayer, style: KineticStyle): void {
  const state = useProjectStore.getState()
  const scene = selectActiveScene(state)
  const words = makeKinetic(layer, { style, canvas: state.project, from: layer.inFrame, beats: scene.markers, measure: measureWith(layer, style !== 'glide') })
  const last = words[words.length - 1]
  if (!last) return
  const { notify } = useEditorStore.getState()
  if ((last.outFrame ?? 0) > LIMITS.maxDurationFrames) {
    notify('error', 'That is too much text for one video. Use a shorter part of it.')
    return
  }
  state.editScene((current) => replaceWithKinetic(current, layer.id, words))
  useSelectionStore.getState().setSelection(words.map(({ id }) => id))
  playPath(layer.inFrame, (last.outFrame ?? 1) - 1)
  notify('success', scene.markers.length > 3 ? `Made ${words.length} moving parts, in time with your markers.` : `Made ${words.length} moving parts. Mark the beats of your music first to have them land on it.`)
}
