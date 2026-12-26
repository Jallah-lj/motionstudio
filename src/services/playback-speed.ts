import { useEditorStore } from '../stores/editor-store'
import { useProjectStore } from '../stores/project-store'

/**
 * Remembers the speed of the last slowed project on this device, so a reload
 * doesn't lose it. It is kept beside the project, not in it.
 */
const KEY = 'motionstudio:playback-speed'

export function choosePlaybackSpeed(speed: number): void {
  useEditorStore.getState().setPlaybackSpeed(speed)
  const { playbackSpeed } = useEditorStore.getState()
  try {
    if (playbackSpeed === 1) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, JSON.stringify({ id: useProjectStore.getState().project.id, speed: playbackSpeed }))
  } catch {
    // Storage is full or blocked: the speed still works until the page closes.
  }
}

/** The speed for the project just opened: normal, unless it is the one that was slowed. */
export function restorePlaybackSpeed(): void {
  let speed = 1
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (typeof saved === 'object' && saved !== null && 'id' in saved && 'speed' in saved && saved.id === useProjectStore.getState().project.id) speed = Number(saved.speed)
  } catch {
    // Not something this app wrote.
  }
  useEditorStore.getState().setPlaybackSpeed(speed)
}
