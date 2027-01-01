import type { Project, Scene } from '../engine/types'
import { loadFonts } from '../services/bundled-fonts'
import { loadProjectImages, SceneRenderer } from './scene-renderer'
import { openVideoFrames } from './video-frames'

/** Small pictures of a scene, made by the renderer that makes the finished file. */

export interface StillJob {
  project: Project
  frame: number
}

/**
 * Takes one picture for each job, in order, and hands them over as they are ready.
 * All jobs show the same scene, perhaps in other shapes, and their frames never go back.
 */
export async function takeStills(jobs: readonly StillJob[], sceneIndex: number, longest: number, onStill: (index: number, url: string) => void, signal: AbortSignal): Promise<void> {
  if (jobs.length === 0) return
  const [{ project }] = jobs
  const frames = [...new Set(jobs.map(({ frame }) => frame))]
  const [images] = await Promise.all([loadProjectImages(project), loadFonts(project)])
  if (signal.aborted) return
  const videos = await openVideoFrames(project, project.scenes[sceneIndex], frames)
  let current: { project: Project; renderer: SceneRenderer } | null = null
  const rendererFor = (wanted: Project, scene: Scene) => {
    if (current?.project === wanted) return current.renderer
    current?.renderer.destroy()
    const renderer = new SceneRenderer(wanted, scene, { scale: Math.min(1, longest / Math.max(wanted.width, wanted.height)), images, videos: videos.pictures })
    current = { project: wanted, renderer }
    return renderer
  }
  let at = -1
  try {
    for (const [index, job] of jobs.entries()) {
      if (signal.aborted) return
      const position = frames.indexOf(job.frame)
      if (position !== at) await videos.advance((at = position))
      if (signal.aborted) return
      onStill(index, rendererFor(job.project, job.project.scenes[sceneIndex]).renderFrame(job.frame).toDataURL('image/jpeg', 0.82))
      // Lets the page answer in between.
      await new Promise((resolve) => setTimeout(resolve))
    }
  } finally {
    ;(current as { renderer: SceneRenderer } | null)?.renderer.destroy()
    videos.close()
  }
}
