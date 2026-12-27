import { useEffect } from 'react'
import { AudioPlayer } from '../audio/audio-player'
import { pictureAt } from '../engine/slow-motion'
import { selectShownFrame, useEditorStore } from '../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../stores/project-store'

const audio = new AudioPlayer()

/** How loud the editor plays right now; 1 is as loud as it can be without distorting. */
export const playbackLevel = (): number => audio.level()

/**
 * Advances the playhead in real time while playing, looping at the end of the
 * scene. Time-based (not frame-counting) so playback speed is independent of
 * the display refresh rate. Sound restarts with each loop and whenever the
 * playhead or the sounds change, so it never drifts from the picture.
 *
 * In slow motion the same clock moves through the scene's frames more slowly;
 * nothing in the project changes.
 */
export function usePlayback(): void {
  const comparison = useEditorStore(state => state.motionPreview)
  const isPlaying = useEditorStore((state) => state.isPlaying)
  // A voice is recorded in time with the finished video, so it always plays at normal speed.
  const speed = useEditorStore((state) => (state.silentPlayback ? 1 : state.playbackSpeed))

  useEffect(() => {
    if (!isPlaying) return
    let rafId = 0
    let startTime = performance.now()
    let startFrame = selectShownFrame(useEditorStore.getState())
    let shownFrame = Math.floor(startFrame)
    let loop = 0
    /** What is on the canvas: a proposed edit can be shorter or longer than the scene. */
    const shownScene = () => {
      const source = selectActiveScene(useProjectStore.getState())
      return comparison?.after && comparison.original === source ? comparison.draft : source
    }

    const position = () => {
      const { project } = useProjectStore.getState()
      const duration = Math.max(1, shownScene().durationFrames)
      const frames = startFrame + ((performance.now() - startTime) / 1000) * project.fps * speed
      return { frame: frames % duration, loop: Math.floor(frames / duration), fps: project.fps * speed, reached: frames }
    }
    const playAudio = () => {
      if (useEditorStore.getState().silentPlayback) return
      const state = useProjectStore.getState()
      void audio.play(
        state.project,
        shownScene(),
        () => {
          const { frame, fps } = position()
          return frame / fps
        },
        speed,
      )
    }

    const tick = () => {
      const current = useEditorStore.getState().currentFrame
      if (current !== shownFrame) {
        // The playhead was moved by hand: carry on from there.
        startFrame = current
        startTime = performance.now()
        loop = 0
        playAudio()
      }
      const now = position()
      const part = useEditorStore.getState().playPart
      if (part && now.reached >= part.to) {
        useEditorStore.setState({ isPlaying: false, currentFrame: part.back, exactFrame: null, playPart: null })
        return
      }
      if (now.loop !== loop) {
        loop = now.loop
        if (useEditorStore.getState().silentPlayback) {
          // Someone is speaking over the video: starting again would only confuse them.
          useEditorStore.setState({ isPlaying: false, currentFrame: shownScene().durationFrames - 1 })
          return
        }
        playAudio()
      }
      const picture = pictureAt(now.frame, speed)
      shownFrame = Math.floor(picture)
      const exactFrame = speed === 1 ? null : picture
      if (shownFrame !== current || exactFrame !== useEditorStore.getState().exactFrame) useEditorStore.setState({ currentFrame: shownFrame, exactFrame })
      rafId = requestAnimationFrame(tick)
    }
    playAudio()
    rafId = requestAnimationFrame(tick)
    const unsubscribe = useProjectStore.subscribe((state, previous) => {
      const [scene, before] = [selectActiveScene(state), selectActiveScene(previous)]
      const videoChanged = scene.layers !== before.layers && [...scene.layers, ...before.layers].some((layer) => layer.type === 'video')
      if (videoChanged || scene.audio !== before.audio || scene.durationFrames !== before.durationFrames || state.project.fps !== previous.project.fps) playAudio()
    })
    return () => {
      cancelAnimationFrame(rafId)
      unsubscribe()
      audio.stop()
    }
  }, [isPlaying, speed, comparison])
}
