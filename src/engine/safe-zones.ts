/**
 * The part of a tall video that phone apps leave uncovered. The apps lay their
 * buttons, names and captions over the rest. Shares of the width and height,
 * a little on the careful side: the apps move things now and then.
 */
export type SafeZoneId = 'tiktok' | 'reels' | 'shorts'

export interface SafeZone {
  id: SafeZoneId
  label: string
  top: number
  bottom: number
  left: number
  right: number
}

export const SAFE_ZONES: readonly SafeZone[] = [
  { id: 'tiktok', label: 'TikTok', top: 0.07, bottom: 0.2, left: 0.056, right: 0.13 },
  { id: 'reels', label: 'Instagram Reels', top: 0.115, bottom: 0.22, left: 0.056, right: 0.12 },
  { id: 'shorts', label: 'YouTube Shorts', top: 0.08, bottom: 0.19, left: 0.044, right: 0.15 },
]

/** Only tall videos fill the screen of a phone; others are shown with room around them. */
export const hasSafeZones = ({ width, height }: { width: number; height: number }) => width / height < 0.7

export function safeBox(zone: SafeZone, { width, height }: { width: number; height: number }) {
  return { x: zone.left * width, y: zone.top * height, width: (1 - zone.left - zone.right) * width, height: (1 - zone.top - zone.bottom) * height }
}
