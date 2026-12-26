import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import type Konva from 'konva'
import type { VideoLayer } from '../engine/types'
import { LiveVideo } from '../render/live-video'
import { selectShownFrame, useEditorStore } from '../stores/editor-store'
import { useProjectStore } from '../stores/project-store'

/**
 * Shows a layer's video in its Konva image node, in step with the playhead. The
 * node stays the same while the picture inside it changes, so Konva is told to redraw.
 */
export function useLiveVideo(layer: VideoLayer, nodeRef: RefObject<Konva.Node | null>): void {
  const asset = useProjectStore((state) => state.project.videoAssets.find((candidate) => candidate.id === layer.assetId))
  const fps = useProjectStore((state) => state.project.fps)
  const videoRef = useRef<LiveVideo | null>(null)

  useEffect(() => {
    const node = nodeRef.current as Konva.Image | null
    if (!asset || !node) return
    const video = new LiveVideo(asset, () => node.getLayer()?.batchDraw())
    videoRef.current = video
    node.image(video.element)
    return () => {
      videoRef.current = null
      node.image(undefined)
      video.dispose()
    }
  }, [asset, nodeRef])

  useEffect(() => {
    const sync = () => {
      const state = useEditorStore.getState()
      videoRef.current?.sync(layer, selectShownFrame(state), fps, state.isPlaying, state.silentPlayback ? 1 : state.playbackSpeed)
    }
    sync()
    return useEditorStore.subscribe(sync)
  }, [asset, layer, fps])
}
