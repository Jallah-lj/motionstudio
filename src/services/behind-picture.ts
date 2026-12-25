import { sortByZIndex } from '../engine/layer-operations'
import type { Layer, Project, Scene } from '../engine/types'
import { videoAssetOf } from '../engine/video-operations'
import { loadProjectImages, SceneRenderer } from '../render/scene-renderer'
import { firstPicture } from '../render/video-thumbnails'

const SIDE = 200

/** A small copy of everything below a layer at a moment. The canvas itself only counts when there is nothing else (`empty`). */
export async function pictureBehind(project: Project, scene: Scene, layer: Layer, frame: number): Promise<{ pixels: Uint8ClampedArray; empty: boolean } | null> {
  const below = sortByZIndex(scene.layers).filter((other) => other.zIndex < layer.zIndex && other.visible && other.inFrame <= frame && (other.outFrame ?? Infinity) > frame)
  const used = new Set(below.map((other) => ('assetId' in other ? other.assetId : '')))
  const [images, videos] = await Promise.all([
    loadProjectImages({ ...project, assets: project.assets.filter(({ id }) => used.has(id)) }),
    Promise.all(
      below.map(async (other) => {
        const asset = other.type === 'video' ? videoAssetOf(project, other) : undefined
        const picture = asset && (await firstPicture(asset, SIDE))
        return picture ? ([other.id, picture] as const) : null
      }),
    ),
  ])
  const renderer = new SceneRenderer(project, { ...scene, layers: below, background: below.length === 0 ? scene.background : '#00000000' }, { scale: SIDE / Math.max(project.width, project.height), images, videos: new Map(videos.filter((entry) => entry !== null)) })
  try {
    const canvas = renderer.renderFrame(frame)
    const context = canvas.getContext('2d')
    return context && { pixels: context.getImageData(0, 0, canvas.width, canvas.height).data, empty: below.length === 0 }
  } finally {
    renderer.destroy()
  }
}
