import { beforeEach, describe, expect, it } from 'vitest'
import { hasSafeZones, SAFE_ZONES, safeBox } from '../../src/engine/safe-zones'
import { createLayer } from '../../src/engine/project-factory'
import { deserializeProject, serializeProject } from '../../src/engine/project-serializer'
import type { Layer, TextLayer } from '../../src/engine/types'
import { copyLook, partsFor, pasteLook, useCopyLookStore, withLook } from '../../src/services/copy-look'
import type { LookPart } from '../../src/services/copy-look'
import { selectLayers, useProjectStore } from '../../src/stores/project-store'
import { useSelectionStore } from '../../src/stores/selection-store'
import { resetStores } from './helpers'

beforeEach(resetStores)
const text = (change: Partial<TextLayer> = {}): TextLayer => ({ ...(createLayer('text', { name: 'Text', x: 100, y: 100 }) as TextLayer), ...change })
const only = (...parts: LookPart[]) => new Set(parts)

describe('copying a look', () => {
  it('pastes only the chosen parts', () => {
    const source = text({ fill: '#ff0000', fontSize: 99, letterSpacing: 20, opacity: 0.5 })
    const styled = withLook(text(), source, only('style'), 150)
    expect(styled).toMatchObject({ fill: '#ff0000', opacity: 0.5 })
    expect((styled as TextLayer).fontSize).not.toBe(99)
    const worded = withLook(text(), source, only('text'), 150)
    expect(worded).toMatchObject({ fontSize: 99, letterSpacing: 20, opacity: 1 })
  })

  it('counts keyframes from where each object appears and stands', () => {
    const source: Layer = { ...text({ x: 100, inFrame: 10 }), animation: { tracks: { x: [{ id: 'a', frame: 10, value: 50, easing: 'linear' }, { id: 'b', frame: 20, value: 100, easing: 'linear' }] } } }
    const target = text({ x: 400, inFrame: 40 })
    const track = withLook(target, source, only('animation'), 150).animation.tracks.x!
    expect(track.map(({ frame, value }) => [frame, value])).toEqual([[40, 350], [50, 400]])
    expect(track[0].id).not.toBe('a')
  })

  it('offers what both have in common, and nothing else', () => {
    const shape = createLayer('circle', { name: 'Circle', x: 0, y: 0 })
    const ids = partsFor({ kind: 'layer', layer: text(), durationFrames: 150 }, [shape]).map(({ id }) => id)
    expect(ids).toContain('style')
    expect(ids).not.toContain('text')
    expect(ids).not.toContain('sound')
  })

  it('changes everything selected in one undo step', () => {
    const { addLayer, updateLayer, undo } = useProjectStore.getState()
    const [a, b, c] = [1, 2, 3].map((n) => addLayer('rectangle', { x: n * 100, y: 0 }).id)
    updateLayer(a, { fill: '#123456' })
    useSelectionStore.getState().setSelection([a])
    expect(copyLook()).toBe(true)
    useSelectionStore.getState().setSelection([b, c])
    pasteLook()
    expect(selectLayers(useProjectStore.getState()).map(({ fill }) => fill)).toEqual(['#123456', '#123456', '#123456'])
    expect(useCopyLookStore.getState().open).toBe(false)
    undo()
    expect(selectLayers(useProjectStore.getState()).filter(({ fill }) => fill === '#123456')).toHaveLength(1)
  })
})

describe('guides and safe zones', () => {
  it('keeps guides in the project, undoes them and saves them', () => {
    const { setGuides, undo } = useProjectStore.getState()
    setGuides({ x: [100], y: [200, 300] })
    const saved = deserializeProject(serializeProject(useProjectStore.getState().project))
    expect(saved.ok && saved.project.guides).toEqual({ x: [100], y: [200, 300] })
    undo()
    expect(useProjectStore.getState().project.guides?.x ?? []).toEqual([])
  })

  it('has zones for tall videos only, inside the picture', () => {
    expect(hasSafeZones({ width: 1080, height: 1920 })).toBe(true)
    expect(hasSafeZones({ width: 1080, height: 1080 })).toBe(false)
    for (const zone of SAFE_ZONES) {
      const box = safeBox(zone, { width: 1080, height: 1920 })
      expect(box.x + box.width).toBeLessThan(1080)
      expect(box.y + box.height).toBeLessThan(1920)
    }
  })
})
