import { cropBox, cropToAspect } from './layer-looks'
import type { ImageAsset, ImageLayer, Layer, Project } from './types'

/** Templates show this picture wherever the user's own photo belongs. */
export const PHOTO_SLOT_ID = 'photo-slot'

export const isPhotoSlot = (layer: Layer): layer is ImageLayer => layer.type === 'image' && layer.assetId === PHOTO_SLOT_ID

/** Slots in the order they appear in the video. */
export function photoSlots(layers: readonly Layer[]): ImageLayer[] {
  return layers.filter(isPhotoSlot).sort((a, b) => a.inFrame - b.inFrame || a.zIndex - b.zIndex)
}

/** Shows another picture in the same frame: same place, size, corners and animation, with the overhang cropped. */
export function replacePicture(layer: ImageLayer, asset: ImageAsset): ImageLayer {
  const frame = cropBox(layer.crop, layer.width, layer.height)
  const cover = Math.max(frame.width / asset.width, frame.height / asset.height)
  const width = asset.width * cover
  const height = asset.height * cover
  const crop = cropToAspect(width, height, frame.width / frame.height, layer.crop?.radius ?? 0)
  // The middle of the frame stays where it is, which is also what it turns and zooms around.
  const dx = frame.x + frame.width / 2 - width / 2
  const dy = frame.y + frame.height / 2 - height / 2
  const { tracks } = layer.animation
  const shift = (property: 'x' | 'y', by: number) => (tracks[property] ? { [property]: tracks[property].map((key) => ({ ...key, value: key.value + by })) } : {})
  const scale = (property: 'width' | 'height', by: number) => (tracks[property] ? { [property]: tracks[property].map((key) => ({ ...key, value: key.value * by })) } : {})
  return {
    ...layer,
    name: asset.name || layer.name,
    assetId: asset.id,
    original: null,
    x: layer.x + dx,
    y: layer.y + dy,
    width,
    height,
    crop,
    animation: { tracks: { ...tracks, ...shift('x', dx), ...shift('y', dy), ...scale('width', width / layer.width), ...scale('height', height / layer.height) } },
  }
}

export function replacePictures(project: Project, sceneId: string, pictures: ReadonlyMap<string, ImageAsset>): Project {
  const known = new Set(project.assets.map((asset) => asset.id))
  const added = [...new Set(pictures.values())].filter((asset) => !known.has(asset.id))
  return {
    ...project,
    assets: [...project.assets, ...added],
    scenes: project.scenes.map((scene) =>
      scene.id !== sceneId
        ? scene
        : {
            ...scene,
            layers: scene.layers.map((layer) => {
              const asset = pictures.get(layer.id)
              return asset && layer.type === 'image' ? replacePicture(layer, asset) : layer
            }),
          },
    ),
  }
}
