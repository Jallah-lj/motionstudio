import { base64ToBytes, bytesToBase64 } from '../utils/base64'
import { clamp } from '../utils/math'

/**
 * Colour grading beyond the plain sliders: curves, single colours, colour
 * wheels and LUT files. Everything is turned into small tables that the graphics
 * card looks up (`render/picture-grade.ts`); `gradeColour` is the same sum in plain code.
 */

export type CurvePoint = [input: number, output: number]
export const CURVE_CHANNELS = ['all', 'red', 'green', 'blue'] as const
export type CurveChannel = (typeof CURVE_CHANNELS)[number]
export const HUE_BANDS = ['red', 'orange', 'yellow', 'green', 'aqua', 'blue', 'purple', 'pink'] as const
export type HueBand = (typeof HUE_BANDS)[number]
export const TONE_RANGES = ['shadows', 'midtones', 'highlights'] as const
export type ToneRange = (typeof TONE_RANGES)[number]

/** All -100..100. */
export interface HueChange {
  hue: number
  saturation: number
  lightness: number
}
/** `x` and `y` lie in a circle of radius 1, with red to the right and the hues counter-clockwise. `light` is -100..100. */
export interface WheelSetting {
  x: number
  y: number
  light: number
}
export interface ColourTable {
  name: string
  /** Steps along each side of the cube. */
  size: number
  /** size³ RGB bytes as base64, red changing fastest. */
  data: string
  /** 0..100 */
  strength: number
}
export interface ColourGrade {
  curves?: Partial<Record<CurveChannel, CurvePoint[]>>
  mix?: Partial<Record<HueBand, HueChange>>
  wheels?: Partial<Record<ToneRange, WheelSetting>>
  lut?: ColourTable
}

export const MOST_CURVE_POINTS = 12
/** Finer cubes are made this size: enough for 8-bit pictures, and small enough to save. */
export const LARGEST_CUBE = 33
export const STRAIGHT: readonly CurvePoint[] = [[0, 0], [1, 1]]
export const NO_HUE_CHANGE: HueChange = { hue: 0, saturation: 0, lightness: 0 }
export const CENTRED: WheelSetting = { x: 0, y: 0, light: 0 }
/** Points keep this far apart. */
export const CURVE_GAP = 0.02

const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits
const number = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0)
/** Characters of base64 for a cube. */
export const cubeLength = (size: number) => Math.ceil((size ** 3 * 3) / 3) * 4

// ---- Keeping it valid ----

function cleanCurve(points: readonly CurvePoint[]): CurvePoint[] | null {
  const sorted = points.map(([x, y]): CurvePoint => [round(clamp(number(x), 0, 1), 4), round(clamp(number(y), 0, 1), 4)]).sort((a, b) => a[0] - b[0])
  const apart = sorted.filter(([x], index) => index === 0 || x > sorted[index - 1][0]).slice(0, MOST_CURVE_POINTS)
  const straight = apart.length >= 2 && apart[0][0] === 0 && apart[apart.length - 1][0] === 1 && apart.every(([x, y]) => x === y)
  return apart.length < 2 || straight ? null : apart
}

function cleanParts<K extends string, V>(parts: Partial<Record<K, V>> | undefined, names: readonly K[], clean: (value: V) => V | null): Partial<Record<K, V>> | undefined {
  const kept = names.flatMap((name) => {
    const value = parts?.[name] && clean(parts[name])
    return value ? [[name, value] as const] : []
  })
  return kept.length > 0 ? (Object.fromEntries(kept) as Partial<Record<K, V>>) : undefined
}

/** Undefined when it changes nothing. */
export function sanitizeGrade(grade: ColourGrade | undefined): ColourGrade | undefined {
  if (!grade) return undefined
  const percent = (value: number) => Math.round(clamp(number(value), -100, 100))
  const curves = cleanParts(grade.curves, CURVE_CHANNELS, cleanCurve)
  const mix = cleanParts(grade.mix, HUE_BANDS, (value) => {
    const next = { hue: percent(value.hue), saturation: percent(value.saturation), lightness: percent(value.lightness) }
    return next.hue || next.saturation || next.lightness ? next : null
  })
  const wheels = cleanParts(grade.wheels, TONE_RANGES, ({ x, y, light }) => {
    const reach = Math.max(1, Math.hypot(number(x), number(y)))
    const next = { x: round(number(x) / reach, 3), y: round(number(y) / reach, 3), light: percent(light) }
    return next.x || next.y || next.light ? next : null
  })
  const { lut } = grade
  const usable = lut && lut.size >= 2 && lut.size <= LARGEST_CUBE && lut.data.length === cubeLength(lut.size)
  const next: ColourGrade = {
    ...(curves ? { curves } : {}),
    ...(mix ? { mix } : {}),
    ...(wheels ? { wheels } : {}),
    ...(usable ? { lut: { name: lut.name.trim().slice(0, 80) || 'LUT', size: lut.size, data: lut.data, strength: Math.round(clamp(number(lut.strength), 0, 100)) } } : {}),
  }
  return Object.keys(next).length > 0 ? next : undefined
}

// ---- Curves ----

/** The curve through the points at 0..1. It never swings past them (Fritsch and Carlson). */
export function curveValue(points: readonly CurvePoint[], input: number): number {
  const last = points.length - 1
  if (input <= points[0][0]) return points[0][1]
  if (input >= points[last][0]) return points[last][1]
  const slope = (index: number) => (points[index + 1][1] - points[index][1]) / (points[index + 1][0] - points[index][0])
  const tangent = (index: number) => {
    if (index === 0) return slope(0)
    if (index === last) return slope(last - 1)
    const [before, after] = [slope(index - 1), slope(index)]
    if (before * after <= 0) return 0
    const [left, right] = [points[index][0] - points[index - 1][0], points[index + 1][0] - points[index][0]]
    const [first, second] = [2 * right + left, right + 2 * left]
    return (first + second) / (first / before + second / after)
  }
  const at = points.findIndex(([x]) => x > input) - 1
  const [[x0, y0], [x1, y1]] = [points[at], points[at + 1]]
  const width = x1 - x0
  const t = (input - x0) / width
  const value = (1 + 2 * t) * (1 - t) ** 2 * y0 + t * (1 - t) ** 2 * width * tangent(at) + t * t * (3 - 2 * t) * y1 + t * t * (t - 1) * width * tangent(at + 1)
  return clamp(value, 0, 1)
}

/** The share of red, green and blue a place on the wheel adds. */
export const wheelTint = ({ x, y }: { x: number; y: number }): [number, number, number] => [x, -x / 2 + (Math.sqrt(3) / 2) * y, -x / 2 - (Math.sqrt(3) / 2) * y]

/** Lift, gamma and gain, as film graders have them. */
function throughWheels(value: number, channel: number, wheels: ColourGrade['wheels']): number {
  if (!wheels) return value
  const push = (range: ToneRange, tint: number, light: number) => {
    const wheel = wheels[range]
    return wheel ? wheelTint(wheel)[channel] * tint + (wheel.light / 100) * light : 0
  }
  const lifted = clamp(value + push('shadows', 0.2, 0.25) * (1 - value), 0, 1)
  const gained = clamp(lifted * (1 + push('highlights', 0.35, 0.45)), 0, 1)
  return gained ** (2 ** -push('midtones', 0.7, 1))
}

export const TABLE_WIDTH = 256
/** How far a colour can be turned, in degrees. */
const MOST_TURN = 30
const BAND_HUES: Record<HueBand, number> = { red: 0, orange: 30, yellow: 58, green: 120, aqua: 180, blue: 225, purple: 270, pink: 320 }

/** What happens to a hue: between two colours, a bit of both. */
function changeAt(mix: ColourGrade['mix'], hue: number): HueChange {
  if (!mix) return NO_HUE_CHANGE
  const next = HUE_BANDS.findIndex((band) => BAND_HUES[band] > hue)
  const [left, right] = next < 0 ? [HUE_BANDS[HUE_BANDS.length - 1], HUE_BANDS[0]] : [HUE_BANDS[next - 1], HUE_BANDS[next]]
  const from = BAND_HUES[left]
  const share = (hue - from) / ((next < 0 ? 360 : BAND_HUES[right]) - from)
  const eased = share * share * (3 - 2 * share)
  const [a, b] = [mix[left] ?? NO_HUE_CHANGE, mix[right] ?? NO_HUE_CHANGE]
  const between = (name: keyof HueChange) => a[name] + (b[name] - a[name]) * eased
  return { hue: between('hue'), saturation: between('saturation'), lightness: between('lightness') }
}

/** Two rows of RGBA bytes: the new red, green and blue for each level, and turn, strength and lightness for each hue (128 is no change). */
export function gradeTable(grade: ColourGrade): Uint8Array {
  const table = new Uint8Array(TABLE_WIDTH * 2 * 4).fill(255)
  const { curves, mix, wheels } = grade
  for (let level = 0; level < TABLE_WIDTH; level += 1) {
    ;(['red', 'green', 'blue'] as const).forEach((channel, index) => {
      let value = throughWheels(level / (TABLE_WIDTH - 1), index, wheels)
      if (curves?.all) value = curveValue(curves.all, value)
      if (curves?.[channel]) value = curveValue(curves[channel], value)
      table[level * 4 + index] = Math.round(value * 255)
    })
    const { hue, saturation, lightness } = changeAt(mix, (level / (TABLE_WIDTH - 1)) * 359.999)
    ;[hue, saturation, lightness].forEach((amount, index) => (table[(TABLE_WIDTH + level) * 4 + index] = Math.round(128 + (amount / 100) * 127)))
  }
  return table
}

export const cubeBytes = ({ data }: Pick<ColourTable, 'data'>): Uint8Array => base64ToBytes(data)

type Colour = [number, number, number]

/** A colour from a cube, between its eight nearest entries. `read` gives one entry. */
function fromCube(size: number, read: (index: number) => number, colour: Colour): Colour {
  const place = colour.map((value) => clamp(value, 0, 1) * (size - 1))
  const low = place.map((value) => Math.min(size - 2, Math.floor(value)))
  const part = place.map((value, axis) => value - low[axis])
  const result: Colour = [0, 0, 0]
  for (let corner = 0; corner < 8; corner += 1) {
    const [r, g, b] = [corner & 1, (corner >> 1) & 1, corner >> 2]
    const weight = (r ? part[0] : 1 - part[0]) * (g ? part[1] : 1 - part[1]) * (b ? part[2] : 1 - part[2])
    if (weight === 0) continue
    const index = ((low[2] + b) * size * size + (low[1] + g) * size + low[0] + r) * 3
    for (let channel = 0; channel < 3; channel += 1) result[channel] += read(index + channel) * weight
  }
  return result
}

function hueOf([r, g, b]: Colour): { hue: number; most: number; strength: number } {
  const most = Math.max(r, g, b)
  const range = most - Math.min(r, g, b)
  if (range <= 0) return { hue: 0, most, strength: 0 }
  const turn = most === r ? (g - b) / range : most === g ? 2 + (b - r) / range : 4 + (r - g) / range
  return { hue: ((turn / 6) + 1) % 1, most, strength: range / most }
}

/** One colour, 0..1, through the whole grade. */
export function gradeColour(grade: ColourGrade, colour: Colour): Colour {
  const table = gradeTable(grade)
  const row = (place: number, line: number, channel: number) => {
    const at = clamp(place, 0, 1) * (TABLE_WIDTH - 1)
    const low = Math.min(TABLE_WIDTH - 2, Math.floor(at))
    const read = (index: number) => table[(line * TABLE_WIDTH + index) * 4 + channel] / 255
    return read(low) + (read(low + 1) - read(low)) * (at - low)
  }
  let next = colour.map((value, channel) => row(value, 0, channel)) as Colour
  if (grade.mix) {
    const { hue, most, strength } = hueOf(next)
    const [turn, more, lighter] = [0, 1, 2].map((channel) => (row(hue, 1, channel) * 255 - 128) / 127)
    const grey = clamp((strength - 0.04) / 0.16, 0, 1)
    const sure = grey * grey * (3 - 2 * grey)
    const turned = (hue + (turn * sure * MOST_TURN) / 360 + 1) % 1
    next = [0, 4, 2].map((offset) => most * (1 - strength * (1 - clamp(Math.abs(((turned * 6 + offset) % 6) - 3) - 1, 0, 1)))) as Colour
    const luma = 0.213 * next[0] + 0.715 * next[1] + 0.072 * next[2]
    next = next.map((value) => clamp(luma + (value - luma) * (1 + more * sure), 0, 1)) as Colour
    next = next.map((value) => (lighter > 0 ? value + (1 - value) * lighter * sure * 0.5 : value * (1 + lighter * sure * 0.7))) as Colour
  }
  if (grade.lut) {
    const bytes = cubeBytes(grade.lut)
    const looked = fromCube(grade.lut.size, (index) => bytes[index] / 255, next)
    next = next.map((value, channel) => value + (looked[channel] - value) * (grade.lut!.strength / 100)) as Colour
  }
  return next
}

// ---- LUT files ----

/** Reads a .cube file, the format nearly every program writes. Throws with a message for the user. */
export function parseCube(text: string, name: string): ColourTable {
  let title = ''
  let [size, line] = [0, 0]
  let [low, high]: [Colour, Colour] = [[0, 0, 0], [1, 1, 1]]
  const values: number[] = []
  for (const raw of text.split(/\r\n|\r|\n/)) {
    const row = raw.trim()
    if (row === '' || row.startsWith('#')) continue
    const [word, ...rest] = row.split(/\s+/)
    if (/^[-+.\d]/.test(word)) {
      const numbers = [word, ...rest].map(Number)
      if (numbers.length < 3 || numbers.slice(0, 3).some((value) => !Number.isFinite(value))) throw new Error('This LUT file is damaged: some of its colours can’t be read.')
      values.push(numbers[0], numbers[1], numbers[2])
      if (values.length > 129 ** 3 * 3) throw new Error('This LUT is too large.')
    } else if (word === 'TITLE') title = row.slice(5).trim().replace(/^"|"$/g, '')
    else if (word === 'LUT_3D_SIZE') size = Number(rest[0])
    else if (word === 'LUT_1D_SIZE') line = Number(rest[0])
    else if (word === 'DOMAIN_MIN' || word === 'DOMAIN_MAX') {
      const limits = rest.slice(0, 3).map(Number)
      if (limits.length === 3 && limits.every(Number.isFinite)) {
        if (word === 'DOMAIN_MIN') low = limits as Colour
        else high = limits as Colour
      }
    } else if (word === 'LUT_3D_INPUT_RANGE' || word === 'LUT_1D_INPUT_RANGE') {
      const [from, to] = rest.map(Number)
      if (Number.isFinite(from) && Number.isFinite(to)) [low, high] = [[from, from, from], [to, to, to]]
    }
  }
  const steps = size || line
  if (!steps) throw new Error('This is not a .cube LUT file.')
  if (!Number.isInteger(steps) || steps < 2 || values.length !== (size ? size ** 3 : line) * 3) throw new Error('This LUT file is damaged or incomplete.')
  const target = size ? Math.min(size, LARGEST_CUBE) : LARGEST_CUBE
  const bytes = new Uint8Array(target ** 3 * 3)
  const inside = (value: number, channel: number) => (value - low[channel]) / (high[channel] - low[channel] || 1)
  let index = 0
  for (let b = 0; b < target; b += 1)
    for (let g = 0; g < target; g += 1)
      for (let r = 0; r < target; r += 1) {
        const colour = [r, g, b].map((step, channel) => inside(step / (target - 1), channel)) as Colour
        const found = size
          ? fromCube(size, (at) => values[at], colour)
          : colour.map((value, channel) => {
              const at = clamp(value, 0, 1) * (line - 1)
              const before = Math.min(line - 2, Math.floor(at))
              return values[before * 3 + channel] + (values[(before + 1) * 3 + channel] - values[before * 3 + channel]) * (at - before)
            })
        for (const value of found) bytes[index++] = Math.round(clamp(value, 0, 1) * 255)
      }
  return { name: (title || name.replace(/\.cube$/i, '')).trim().slice(0, 80) || 'LUT', size: target, data: bytesToBase64(bytes), strength: 100 }
}

// ---- Saving ----

const REFERENCE = 'lut:'
type Unknown = Record<string, unknown>
const isRecord = (value: unknown): value is Unknown => typeof value === 'object' && value !== null && !Array.isArray(value)

/** Goes through the LUT of every layer. The input may be untrusted; whatever has no LUT is kept as the same object. */
function mapTables(project: Unknown, change: (data: string) => string | undefined): Unknown {
  const mapList = (list: unknown, map: (item: Unknown) => Unknown) => (Array.isArray(list) ? list.map((item: unknown) => (isRecord(item) ? map(item) : item)) : list)
  return {
    ...project,
    scenes: mapList(project.scenes, (scene) => ({
      ...scene,
      layers: mapList(scene.layers, (layer) => {
        const { adjust } = layer
        if (!isRecord(adjust) || !isRecord(adjust.grade) || !isRecord(adjust.grade.lut) || typeof adjust.grade.lut.data !== 'string') return layer
        const data = change(adjust.grade.lut.data)
        return data === undefined ? layer : { ...layer, adjust: { ...adjust, grade: { ...adjust.grade, lut: { ...adjust.grade.lut, data } } } }
      }),
    })),
  }
}

/** For saving: each LUT is written once, however many clips use it. */
export function gatherTables<T extends object>(project: T): T {
  const keys = new Map<string, string>()
  const next = mapTables(project as Unknown, (data) => {
    if (!keys.has(data)) keys.set(data, String(keys.size))
    return REFERENCE + keys.get(data)
  })
  return keys.size === 0 ? project : ({ ...next, luts: Object.fromEntries([...keys].map(([data, key]) => [key, data])) } as unknown as T)
}

/** The other way round. What is missing stays a reference, which validation rejects. */
export function spreadTables(data: unknown): unknown {
  if (!isRecord(data) || !isRecord(data.luts)) return data
  const { luts, ...project } = data
  return mapTables(project, (reference) => {
    const key = reference.startsWith(REFERENCE) ? reference.slice(REFERENCE.length) : ''
    const found = Object.hasOwn(luts as Unknown, key) ? (luts as Unknown)[key] : undefined
    return typeof found === 'string' ? found : undefined
  })
}
