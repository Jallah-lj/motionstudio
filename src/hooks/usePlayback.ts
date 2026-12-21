import { useEffect } from 'react'
import { useEditorStore } from '../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../stores/project-store'

/**
 * Advances the playhead in real time while playing, looping at the end of the
 * scene. Time-based (not frame-counting) so playback speed is independent of
 * the display refresh rate.
 */
export function usePlayback(): void {
  const isPlaying = useEditorStore((state) => state.isPlaying)

  useEffect(() => {
    if (!isPlaying) return
    let rafId = 0
    const startTime = performance.now()
    const startFrame = useEditorStore.getState().currentFrame

    const tick = (now: number) => {
      const { project } = useProjectStore.getState()
      const duration = selectActiveScene(useProjectStore.getState()).durationFrames
      const elapsedFrames = Math.floor(((now - startTime) / 1000) * project.fps)
      const frame = (startFrame + elapsedFrames) % Math.max(1, duration)
      if (frame !== useEditorStore.getState().currentFrame) useEditorStore.setState({ currentFrame: frame })
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [isPlaying])
}
