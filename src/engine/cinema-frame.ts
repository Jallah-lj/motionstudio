import { createLayer } from './project-factory'
import type { Layer, Project } from './types'

/** The black bars of the cinema: two layers over everything else, whatever the video's own shape. */
export const CINEMA_FRAMES = [
  { ratio: 2.39, name: '2.39', use: 'Cinema wide' },
  { ratio: 2, name: '2.00', use: 'Series and music' },
  { ratio: 1.85, name: '1.85', use: 'Cinema' },
  { ratio: 1.66, name: '1.66', use: 'European film' },
  { ratio: 4 / 3, name: '4:3', use: 'Old television' },
  { ratio: 1, name: '1:1', use: 'Square' },
] as const

const NAME = 'Cinema bar'
export const isCinemaBar = (layer: Layer): boolean => layer.type === 'rectangle' && layer.name.startsWith(NAME)

export function cinemaBars({ width, height }: Pick<Project, 'width' | 'height'>, ratio: number): Layer[] {
  const own = width / height
  // Bars above and below, or at the sides for a frame narrower than the video.
  const bar = own < ratio ? (height - width / ratio) / 2 : (width - height * ratio) / 2
  if (bar < 1) return []
  // One pixel over the edge, so that nothing shines through there.
  const boxes = own < ratio
    ? [[-1, -1, width + 2, bar + 1], [-1, height - bar, width + 2, bar + 1]]
    : [[-1, -1, bar + 1, height + 2], [width - bar, -1, bar + 1, height + 2]]
  return boxes.map(([x, y, w, h], index) => ({ ...createLayer('rectangle', { name: `${NAME} ${index + 1}`, x, y, width: w, height: h, fill: '#000000' }), locked: true }))
}

/** The frame that is on now, or null. */
export function cinemaFrameOf(layers: readonly Layer[], { width, height }: Pick<Project, 'width' | 'height'>): number | null {
  const bar = layers.find(isCinemaBar)
  if (!bar) return null
  return bar.width > width ? width / (height - 2 * (bar.height - 1)) : (width - 2 * (bar.width - 1)) / height
}

export function withCinemaFrame(layers: readonly Layer[], canvas: Pick<Project, 'width' | 'height'>, ratio: number | null): Layer[] {
  const rest = layers.filter((layer) => !isCinemaBar(layer))
  return [...rest, ...(ratio === null ? [] : cinemaBars(canvas, ratio))].map((layer, zIndex) => (layer.zIndex === zIndex ? layer : { ...layer, zIndex }))
}
