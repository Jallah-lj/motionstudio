import { cropBox, cropToAspect } from './layer-looks'
import { layerEnd } from './layer-transitions'
import type { ImageAsset, ImageLayer, Layer, Project, VideoAsset, VideoLayer } from './types'

/** Templates show this picture wherever the user's own photo belongs. */
export const PHOTO_SLOT_ID = 'photo-slot'

/** Spaces that show one photo at the same time, like a photo over its blurred copy, share an id of their own: `photo-slot-1`. */
const isLinkedSlot = (assetId: string) => assetId.startsWith(`${PHOTO_SLOT_ID}-`)

export const isSlotAsset = (assetId: string): boolean => assetId === PHOTO_SLOT_ID || isLinkedSlot(assetId)

export const isPhotoSlot = (layer: Layer): layer is ImageLayer => layer.type === 'image' && isSlotAsset(layer.assetId)

/** Whether filling one of these spaces fills the other. */
export const sameSlot = (a: Layer, b: Layer): boolean => a.id === b.id || (isPhotoSlot(a) && isPhotoSlot(b) && isLinkedSlot(a.assetId) && a.assetId === b.assetId)

/** Slots in the order they appear in the video. Of linked ones, only the best to work with: free to edit, and in front. */
export function photoSlots(layers: readonly Layer[]): ImageLayer[] {
  const slots: ImageLayer[] = []
  const free = (layer: Layer) => Number(layer.visible && !layer.locked)
  for (const layer of layers.filter(isPhotoSlot).sort((a, b) => a.inFrame - b.inFrame || a.zIndex - b.zIndex)) {
    const index = slots.findIndex((slot) => sameSlot(slot, layer))
    if (index < 0) slots.push(layer)
    else if ((free(layer) - free(slots[index]) || layer.zIndex - slots[index].zIndex) > 0) slots[index] = layer
  }
  return slots
}

/** Shows another picture in the same frame: same place, size, corners and animation, with the overhang cropped. */
export function replacePicture<T extends ImageLayer | VideoLayer>(layer: T, asset: Pick<ImageAsset, 'id' | 'name' | 'width' | 'height'>): T {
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

/** A video that is shorter than its frame is on screen is slowed down to at most this, then holds its last picture. */
const SLOWEST = 0.5

/** What belongs to the clip that was there, not to its frame. */
const ABOUT_THE_CLIP = new Set(['type', 'startFrame', 'speed', 'smooth', 'from', 'reversed', 'still', 'ramp', 'enhance', 'steer'])

/** Shows a photo or a video where a photo or a video was. A video starts when the frame appears. */
export function replaceMedia(layer: ImageLayer | VideoLayer, asset: ImageAsset | VideoAsset, scene: { durationFrames: number; fps: number }): ImageLayer | VideoLayer {
  const framed = replacePicture<ImageLayer | VideoLayer>(layer, asset)
  const { volume, muted, ...rest } = { volume: 1, muted: false, ...framed } as VideoLayer
  const frame = Object.fromEntries(Object.entries(rest).filter(([key]) => !ABOUT_THE_CLIP.has(key))) as Omit<ImageLayer, 'type'>
  if (!('durationSeconds' in asset)) return { ...frame, type: 'image' }
  const speed = Math.min(1, Math.max(SLOWEST, (asset.durationSeconds * scene.fps) / Math.max(1, layerEnd(layer, scene.durationFrames) - layer.inFrame)))
  return { ...frame, type: 'video', startFrame: layer.inFrame, speed, smooth: true, volume, muted: muted || speed < 1 }
}

export function replacePictures(project: Project, sceneId: string, pictures: ReadonlyMap<string, ImageAsset | VideoAsset>): Project {
  const known = new Set([...project.assets, ...project.videoAssets].map((asset) => asset.id))
  const added = [...new Set(pictures.values())].filter((asset) => !known.has(asset.id))
  return {
    ...project,
    assets: [...project.assets, ...added.filter((asset) => 'dataUrl' in asset)],
    videoAssets: [...project.videoAssets, ...added.filter((asset) => 'durationSeconds' in asset)],
    scenes: project.scenes.map((scene) =>
      scene.id !== sceneId
        ? scene
        : {
            ...scene,
            layers: scene.layers.map((layer) => {
              const asset = pictures.get(layer.id) ?? pictures.get(scene.layers.find((other) => pictures.has(other.id) && sameSlot(other, layer))?.id ?? '')
              return asset && (layer.type === 'image' || layer.type === 'video') ? replaceMedia(layer, asset, { durationFrames: scene.durationFrames, fps: project.fps }) : layer
            }),
          },
    ),
  }
}
