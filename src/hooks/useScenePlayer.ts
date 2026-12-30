import { useEffect, useRef, useState } from 'react'
import { AudioPlayer } from '../audio/audio-player'
import { sortByZIndex } from '../engine/layer-operations'
import { pictureAt } from '../engine/slow-motion'
import type { Project, Scene, VideoLayer } from '../engine/types'
import { soundClips, videoAssetOf } from '../engine/video-operations'
import { LiveVideo } from '../render/live-video'
import { loadProjectImages, SceneRenderer } from '../render/scene-renderer'
import { loadFonts } from '../services/bundled-fonts'

/**
 * Plays a scene in `stageRef` with the renderer that also makes the exported
 * file, so what people see is what they get. Used by the share viewer and the
 * export screen.
 */
export function useScenePlayer(project: Project, scene: Scene, { scale = 1, autoplay = false, startFrame = 0, speed = 1 }: { scale?: number; autoplay?: boolean; startFrame?: number; speed?: number } = {}) {
  const stageRef = useRef<HTMLDivElement>(null)
  const rendererRef = useRef<SceneRenderer | null>(null)
  const [frame, setFrame] = useState(startFrame)
  const [playing, setPlaying] = useState(autoplay)
  const [ready, setReady] = useState(false)
  const duration = scene.durationFrames
  const videosRef = useRef(new Map<VideoLayer, LiveVideo>())
  const hasSound = soundClips(project, scene).length > 0
  // Browsers only allow sound after a click, so it starts off when the page opens.
  const [soundOn, setSoundOn] = useState(false)

  // Build the renderer once images are decoded.
  useEffect(() => {
    let active = true
    const videos = videosRef.current
    for (const layer of sortByZIndex(scene.layers)) {
      const asset = videoAssetOf(project, layer)
      if (layer.type === 'video' && asset) videos.set(layer, new LiveVideo(asset, () => rendererRef.current?.redraw()))
    }
    Promise.all([loadProjectImages(project), loadFonts(project)]).then(([images]) => {
      if (!active || !stageRef.current) return
      rendererRef.current = new SceneRenderer(project, scene, {
        container: stageRef.current,
        scale,
        images,
        videos: new Map([...videos].map(([layer, video]) => [layer.id, video.element])),
      })
      setReady(true)
    })
    return () => {
      active = false
      for (const video of videos.values()) video.dispose()
      videos.clear()
      rendererRef.current?.destroy()
      rendererRef.current = null
      setReady(false)
    }
  }, [project, scene, scale])

  useEffect(() => {
    if (!ready) return
    for (const [layer, video] of videosRef.current) video.sync(layer, frame, project.fps, playing, speed)
    rendererRef.current?.renderFrame(frame)
  }, [frame, ready, playing, project.fps, speed])

  // Playback clock: advance by elapsed time so speed is right at any refresh rate.
  useEffect(() => {
    if (!playing || !ready) return
    let raf = 0
    let last = performance.now()
    let position = frame
    const audio = new AudioPlayer()
    const rate = project.fps * speed
    const playSound = () => {
      if (!soundOn) return
      void audio.play(project, scene, () => ((position + ((performance.now() - last) / 1000) * rate) % duration) / rate, speed)
    }
    playSound()
    const tick = (now: number) => {
      const next = position + ((now - last) / 1000) * rate
      position = next % duration
      last = now
      if (next >= duration) playSound()
      setFrame(pictureAt(position, speed))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      audio.dispose()
    }
    // `frame` is only the starting point; restarting on every frame would stall playback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, ready, project, scene, duration, soundOn, speed])

  return { stageRef, frame, setFrame, playing, setPlaying, soundOn, setSoundOn, hasSound, duration, ready }
}
