/** Formats a frame index as mm:ss.ff timecode for the given fps. */
export function formatTimecode(frame: number, fps: number): string {
  const safeFps = Math.max(1, fps)
  const totalSeconds = Math.floor(frame / safeFps)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  const frames = frame % safeFps
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${pad(minutes)}:${pad(seconds)}.${pad(frames)}`
}

export function formatClockTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
}

/** Produces a safe download filename from a user-supplied project name. */
export function toSafeFilename(name: string, extension: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .toLowerCase()
    .slice(0, 60)
  return `${base || 'project'}.${extension}`
}
