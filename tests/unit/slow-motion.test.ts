import { describe, expect, it } from 'vitest'
import { pictureAt, sanitizePlaybackSpeed, slowSounds } from '../../src/engine/slow-motion'
import { outputFrameCount, timelineFrameAt } from '../../src/export/export-types'
import { selectShownFrame, useEditorStore } from '../../src/stores/editor-store'
import { useProjectStore } from '../../src/stores/project-store'

describe('slow motion', () => {
  it('plays exactly the pictures an export contains', () => {
    for (const speed of [1, 0.5, 0.25, 0.37, 0.1]) {
      const count = outputFrameCount(90, 30 * speed, 30)
      expect(count).toBe(Math.round(90 / speed))
      for (let index = 0; index < count; index += 1) {
        const exported = timelineFrameAt(index, 30 * speed, 30)
        // Any moment while this picture is on show.
        expect(pictureAt(exported + 0.4 * speed, speed)).toBeCloseTo(exported, 6)
      }
    }
  })

  it('stretches sounds so they end with the picture', () => {
    const clip = { id: 's', assetId: 'a', startFrame: 30, offset: 1, duration: 2, volume: 1, muted: false, fadeIn: 0.5, fadeOut: 0.25 } as unknown as Parameters<typeof slowSounds>[0][number]
    expect(slowSounds([clip], 0.5)[0]).toMatchObject({ startFrame: 30, offset: 1, duration: 4, fadeIn: 1, fadeOut: 0.5, speed: 0.5 })
    expect(clip.duration).toBe(2)
  })

  it('keeps speeds sensible and never touches the project', () => {
    expect([0.5, 0.333, 0, 9, Number.NaN].map(sanitizePlaybackSpeed)).toEqual([0.5, 0.33, 0.1, 1, 1])
    const before = useProjectStore.getState().project
    useEditorStore.getState().setPlaybackSpeed(0.25)
    expect(useEditorStore.getState().playbackSpeed).toBe(0.25)
    expect(useProjectStore.getState().project).toBe(before)
    useEditorStore.getState().setPlaybackSpeed(1)
  })

  it('shows positions between frames only while playing', () => {
    expect(selectShownFrame({ isPlaying: true, exactFrame: 12.5, currentFrame: 12 })).toBe(12.5)
    expect(selectShownFrame({ isPlaying: false, exactFrame: 12.5, currentFrame: 12 })).toBe(12)
    expect(selectShownFrame({ isPlaying: true, exactFrame: 12.5, currentFrame: 40 })).toBe(40)
  })
})
