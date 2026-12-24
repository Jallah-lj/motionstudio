import { describe, expect, it } from 'vitest'
import { parsePanelSizes } from '../../src/stores/panel-store'

describe('parsePanelSizes', () => {
  it('reads saved sizes', () => {
    expect(parsePanelSizes('{"inspectorWidth":420,"timelineHeight":260,"propertiesShare":0.4}')).toEqual({ inspectorWidth: 420, timelineHeight: 260, propertiesShare: 0.4 })
  })
  it('ignores damaged, unknown and impossible values', () => {
    for (const json of [null, '', '{', 'null', '5', '[]']) expect(parsePanelSizes(json)).toEqual({})
    expect(parsePanelSizes('{"inspectorWidth":"300px","timelineHeight":-5,"propertiesShare":3,"other":1}')).toEqual({})
  })
})
