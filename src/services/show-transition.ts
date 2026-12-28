import { layerEnd, transitionOn } from '../engine/layer-transitions'
import type { TransitionSide } from '../engine/layer-transitions'
import { useEditorStore } from '../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../stores/project-store'
import { clamp } from '../utils/math'

/** Seconds of the scene shown before and after a transition when it is played. */
const LEAD_SECONDS = 0.4

/**
 * Plays one transition of a layer on the canvas. The playhead goes back to where
 * it was, or, if the layer would be hidden there, to where it is in place.
 */
export function showTransition(id: string, side: TransitionSide, play: boolean): void {
  const state = useProjectStore.getState()
  const { layers, durationFrames } = selectActiveScene(state)
  const layer = layers.find((candidate) => candidate.id === id)
  const transition = layer && transitionOn(layers, layer, side)
  if (!layer || !transition) return
  const lead = LEAD_SECONDS * state.project.fps
  const joinedExit = side === 'exit' && transition.overlap > 0
  const start = side === 'enter' ? layer.inFrame : layerEnd(layer, durationFrames) - transition.frames
  const from = Math.round(clamp(start - lead, 0, durationFrames - 1))
  const { currentFrame, playPart, showPart, setFrame } = useEditorStore.getState()
  const before = playPart?.back ?? currentFrame
  const during = before >= start && before < start + transition.frames
  const back = during ? clamp(Math.round(side === 'enter' ? start + transition.frames : start - 1), 0, durationFrames - 1) : before
  if (play) showPart(from, Math.round(Math.min(durationFrames, start + transition.frames + (side === 'enter' || joinedExit ? lead : lead / 2))), back)
  else setFrame(back, durationFrames)
}
