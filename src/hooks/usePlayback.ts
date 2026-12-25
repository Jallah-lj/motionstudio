import { useEffect } from 'react'
import { AudioPlayer } from '../audio/audio-player'
import { useEditorStore } from '../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../stores/project-store'

const audio = new AudioPlayer()

/**
 * Advances the playhead in real time while playing, looping at the end of the
 * scene. Time-based (not frame-counting) so playback speed is independent of
 * the display refresh rate. Sound restarts with each loop and whenever the
 * playhead or the sounds change, so it never drifts from the picture.
 */
export function usePlayback(): void {
  const isPlaying = useEditorStore((state) => state.isPlaying)

  useEffect(() => {
    if (!isPlaying) return
    let rafId = 0
    let startTime = performance.now()
    let startFrame = useEditorStore.getState().currentFrame
    let shownFrame = startFrame
    let loop = 0

    const position = () => {
      const { project } = useProjectStore.getState()
      const duration = Math.max(1, selectActiveScene(useProjectStore.getState()).durationFrames)
      const frames = startFrame + ((performance.now() - startTime) / 1000) * project.fps
      return { frame: frames % duration, loop: Math.floor(frames / duration), fps: project.fps }
    }
    const playAudio = () => {
      if (useEditorStore.getState().silentPlayback) return
      const state = useProjectStore.getState()
      void audio.play(state.project, selectActiveScene(state), () => {
        const { frame, fps } = position()
        return frame / fps
      })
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
      if (now.loop !== loop) {
        loop = now.loop
        if (useEditorStore.getState().silentPlayback) {
          // Someone is speaking over the video: starting again would only confuse them.
          useEditorStore.setState({ isPlaying: false, currentFrame: selectActiveScene(useProjectStore.getState()).durationFrames - 1 })
          return
        }
        playAudio()
      }
      shownFrame = Math.floor(now.frame)
      if (shownFrame !== current) useEditorStore.setState({ currentFrame: shownFrame })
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
  }, [isPlaying])
}
