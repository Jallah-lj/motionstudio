/**
 * Effects drawn on the graphics card that change the picture itself. This is the
 * list and its settings; how each one looks is in render/effect-shaders.ts.
 * Saved in projects, so the ids must stay.
 */

export const EFFECT_GROUPS = [
  { id: 'film', label: 'Film' },
  { id: 'retro', label: 'Retro screens' },
  { id: 'glitch', label: 'Glitch' },
  { id: 'light', label: 'Light' },
  { id: 'lens', label: 'Lens' },
  { id: 'distort', label: 'Glass & water' },
  { id: 'art', label: 'Print & art' },
  { id: 'weather', label: 'Weather' },
  { id: 'move', label: 'Movement' },
] as const
export type EffectGroup = (typeof EFFECT_GROUPS)[number]['id']

interface Entry {
  id: string
  label: string
  group: EffectGroup
  /** Where its settings start, 1..100. Without a size it has none to set. */
  strength?: number
  size?: number
  /** Stands still, so it has no speed. */
  still?: true
  color?: string
  /** Degrees, 0 to the right and 90 down. */
  angle?: number
}

export const PRO_EFFECTS = [
  { id: 'super8', label: 'Super 8', group: 'film', strength: 80 },
  { id: 'silentFilm', label: 'Silent film', group: 'film', strength: 90 },
  { id: 'halation', label: 'Halation', group: 'film', strength: 65, size: 45, still: true, color: '#ff4a1c' },
  { id: 'film16', label: '16mm grain', group: 'film', strength: 60, size: 40 },
  { id: 'dust', label: 'Dust & scratches', group: 'film', strength: 80 },
  { id: 'filmBurn', label: 'Film burn', group: 'film', strength: 75, color: '#ff5a14' },
  { id: 'gateSlip', label: 'Film slip', group: 'film', strength: 80 },
  { id: 'bleach', label: 'Bleach bypass', group: 'film', strength: 85, still: true },
  { id: 'twoStrip', label: 'Two-colour film', group: 'film', strength: 90, still: true },
  { id: 'infrared', label: 'Infrared film', group: 'film', strength: 100, still: true },

  { id: 'vhs', label: 'VHS tape', group: 'retro', strength: 75 },
  { id: 'crt', label: 'Tube TV', group: 'retro', strength: 85, size: 40 },
  { id: 'badSignal', label: 'Bad signal', group: 'retro', strength: 65 },
  { id: 'ledWall', label: 'LED wall', group: 'retro', strength: 100, size: 35, still: true },
  { id: 'pixelArt', label: 'Pixel art', group: 'retro', strength: 100, size: 35, still: true },
  { id: 'handheld', label: 'Pocket console', group: 'retro', strength: 100, size: 35, still: true, color: '#9bbc3a' },
  { id: 'ascii', label: 'Text code', group: 'retro', strength: 100, size: 40, still: true, color: '#5dff8a' },
  { id: 'nightVision', label: 'Night vision', group: 'retro', strength: 95 },
  { id: 'thermal', label: 'Heat camera', group: 'retro', strength: 100, still: true },

  { id: 'rgbSplit', label: 'RGB split', group: 'glitch', strength: 45, angle: 0 },
  { id: 'blockGlitch', label: 'Block glitch', group: 'glitch', strength: 65, size: 45 },
  { id: 'signalTear', label: 'Signal tear', group: 'glitch', strength: 60 },
  { id: 'dataMelt', label: 'Data melt', group: 'glitch', strength: 60, size: 45 },
  { id: 'pixelSort', label: 'Pixel sort', group: 'glitch', strength: 65, angle: 90 },
  { id: 'hologram', label: 'Hologram', group: 'glitch', strength: 85, color: '#38d9ff' },
  { id: 'cyberScan', label: 'Laser scan', group: 'glitch', strength: 90, color: '#2dffb3', angle: 90 },
  { id: 'xray', label: 'X-ray', group: 'glitch', strength: 100, still: true },

  { id: 'dreamGlow', label: 'Dream glow', group: 'light', strength: 60, size: 55, still: true },
  { id: 'godRays', label: 'God rays', group: 'light', strength: 70, angle: 300, color: '#ffe2ae' },
  { id: 'anamorphic', label: 'Anamorphic streaks', group: 'light', strength: 75, size: 55, still: true, color: '#4d9bff' },
  { id: 'starGlints', label: 'Star glints', group: 'light', strength: 75, size: 50 },
  { id: 'lightLeak', label: 'Light leaks', group: 'light', strength: 75, color: '#ff6a2b' },
  { id: 'lensFlare', label: 'Lens flare', group: 'light', strength: 80, color: '#ffb45e' },
  { id: 'rainbow', label: 'Rainbow light', group: 'light', strength: 60, angle: 25 },
  { id: 'windowLight', label: 'Window light', group: 'light', strength: 75, size: 50, color: '#ffd9a0' },
  { id: 'clubLights', label: 'Club lights', group: 'light', strength: 75 },
  { id: 'bokeh', label: 'Bokeh lights', group: 'light', strength: 70, size: 50, color: '#ffc069' },
  { id: 'neonEdges', label: 'Neon edges', group: 'light', strength: 90, size: 40, color: '#ff2fb3' },

  { id: 'fisheye', label: 'Fisheye', group: 'lens', strength: 65, still: true },
  { id: 'miniature', label: 'Miniature', group: 'lens', strength: 70, size: 45, still: true },
  { id: 'portraitBlur', label: 'Focus on the middle', group: 'lens', strength: 65, size: 50, still: true },
  { id: 'zoomBlur', label: 'Zoom blur', group: 'lens', strength: 50, still: true },
  { id: 'spinBlur', label: 'Spin blur', group: 'lens', strength: 45, still: true },
  { id: 'lensFringe', label: 'Colour fringe', group: 'lens', strength: 55, still: true },
  { id: 'prism', label: 'Prism', group: 'lens', strength: 65, size: 50 },
  { id: 'kaleidoscope', label: 'Kaleidoscope', group: 'lens', strength: 100, size: 40 },
  { id: 'mirror', label: 'Mirror', group: 'lens', strength: 100, still: true, angle: 0 },

  { id: 'flutedGlass', label: 'Fluted glass', group: 'distort', strength: 65, size: 45, still: true, angle: 0 },
  { id: 'glassBlocks', label: 'Glass blocks', group: 'distort', strength: 60, size: 50, still: true },
  { id: 'frostedGlass', label: 'Frosted glass', group: 'distort', strength: 55, still: true },
  { id: 'brokenGlass', label: 'Broken glass', group: 'distort', strength: 65, size: 50, still: true },
  { id: 'rainGlass', label: 'Rain on glass', group: 'distort', strength: 75, size: 45 },
  { id: 'ripples', label: 'Water ripples', group: 'distort', strength: 55, size: 50 },
  { id: 'underwater', label: 'Underwater', group: 'distort', strength: 75, color: '#0f7fa6' },
  { id: 'heatHaze', label: 'Heat haze', group: 'distort', strength: 50 },
  { id: 'liquid', label: 'Liquid', group: 'distort', strength: 55, size: 50 },
  { id: 'swirl', label: 'Swirl', group: 'distort', strength: 50, still: true },

  { id: 'comicDots', label: 'Comic dots', group: 'art', strength: 100, size: 35, still: true },
  { id: 'cmyk', label: 'CMYK print', group: 'art', strength: 100, size: 35, still: true },
  { id: 'riso', label: 'Riso print', group: 'art', strength: 100, still: true, color: '#ff4d5e' },
  { id: 'newsprint', label: 'Newsprint', group: 'art', strength: 100, size: 30, still: true },
  { id: 'engraving', label: 'Engraving', group: 'art', strength: 100, size: 35, still: true, color: '#1d3b34' },
  { id: 'popArt', label: 'Pop art', group: 'art', strength: 100, still: true },
  { id: 'duotone', label: 'Duotone', group: 'art', strength: 100, still: true, color: '#ffb02e' },
  { id: 'poster', label: 'Street poster', group: 'art', strength: 100, still: true, color: '#e8372c' },
  { id: 'pencil', label: 'Pencil sketch', group: 'art', strength: 100, size: 40 },
  { id: 'oil', label: 'Oil paint', group: 'art', strength: 100, size: 50, still: true },
  { id: 'watercolour', label: 'Watercolour', group: 'art', strength: 100, size: 50, still: true },
  { id: 'cartoon', label: 'Cartoon', group: 'art', strength: 100, size: 40, still: true },
  { id: 'stainedGlass', label: 'Stained glass', group: 'art', strength: 100, size: 45, still: true },
  { id: 'crossStitch', label: 'Cross stitch', group: 'art', strength: 100, size: 40, still: true },
  { id: 'blueprint', label: 'Blueprint', group: 'art', strength: 100, still: true, color: '#12479e' },

  { id: 'rain', label: 'Heavy rain', group: 'weather', strength: 70, angle: 100 },
  { id: 'snowfall', label: 'Snowfall', group: 'weather', strength: 75, size: 45 },
  { id: 'fog', label: 'Drifting fog', group: 'weather', strength: 65, color: '#dfe6ec' },
  { id: 'storm', label: 'Thunderstorm', group: 'weather', strength: 75 },
  { id: 'embers', label: 'Embers', group: 'weather', strength: 80, size: 45, color: '#ff7a24' },
  { id: 'goldDust', label: 'Gold dust', group: 'weather', strength: 80, size: 45, color: '#ffce6b' },
  { id: 'frost', label: 'Frost', group: 'weather', strength: 65, still: true },

  { id: 'handShake', label: 'Handheld camera', group: 'move', strength: 45 },
  { id: 'beatZoom', label: 'Beat zoom', group: 'move', strength: 50 },
  { id: 'echoZoom', label: 'Echo', group: 'move', strength: 60 },
  { id: 'doubleVision', label: 'Double vision', group: 'move', strength: 55 },
  { id: 'jitter', label: 'Stop-motion jitter', group: 'move', strength: 50 },
  { id: 'cameraFlash', label: 'Camera flashes', group: 'move', strength: 65 },
] as const satisfies readonly Entry[]

export type ProEffectId = (typeof PRO_EFFECTS)[number]['id']
export const PRO_EFFECT_IDS = PRO_EFFECTS.map(({ id }) => id) as [ProEffectId, ...ProEffectId[]]

export const POPULAR_EFFECTS = ['halation', 'vhs', 'rainGlass', 'flutedGlass', 'lightLeak', 'blockGlitch', 'super8', 'windowLight', 'dreamGlow', 'comicDots', 'prism', 'neonEdges', 'goldDust', 'crt', 'riso'] as const satisfies readonly ProEffectId[]

/** One effect on a layer. */
export interface LayerEffect {
  kind: ProEffectId
  /** 1..100 */
  strength: number
  /** 1..100, for effects made of pieces or with a reach. */
  size?: number
  /** Percent; 0 stands still. */
  speed?: number
  color?: string
  angle?: number
}

/** More than this on one layer gets slow, and nobody can tell them apart. */
export const MOST_EFFECTS = 3
export const MOST_EFFECT_SPEED = 300

const BY_ID = new Map<ProEffectId, Entry>(PRO_EFFECTS.map((entry) => [entry.id, entry]))
export const proEffect = (id: ProEffectId): Entry => BY_ID.get(id)!

export function createEffect(kind: ProEffectId): LayerEffect {
  const { strength = 100, size, still, color, angle } = proEffect(kind)
  return { kind, strength, ...(size !== undefined && { size }), ...(!still && { speed: 100 }), ...(color && { color }), ...(angle !== undefined && { angle }) }
}

const within = (value: number | undefined, low: number, high: number, otherwise: number) => Math.round(Math.min(high, Math.max(low, typeof value === 'number' && Number.isFinite(value) ? value : otherwise)))

/** Only settings the effects have, within their limits. None at all is the same as no effects. */
export function cleanEffects(effects: readonly LayerEffect[] | undefined): LayerEffect[] | undefined {
  const known = (effects ?? []).filter(({ kind }) => BY_ID.has(kind)).slice(0, MOST_EFFECTS)
  if (known.length === 0) return undefined
  return known.map((effect) => {
    const start = createEffect(effect.kind)
    return {
      kind: effect.kind,
      strength: within(effect.strength, 1, 100, start.strength),
      ...(start.size !== undefined && { size: within(effect.size, 1, 100, start.size) }),
      ...(start.speed !== undefined && { speed: within(effect.speed, 0, MOST_EFFECT_SPEED, 100) }),
      ...(start.color && { color: effect.color && /^#[0-9a-fA-F]{6}$/.test(effect.color) ? effect.color.toLowerCase() : start.color }),
      ...(start.angle !== undefined && { angle: within(effect.angle, 0, 360, start.angle) }),
    }
  })
}
