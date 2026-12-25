import { clamp } from './math'

/**
 * Colour tracks reuse numeric keyframes: a colour is stored as an unsigned
 * 32-bit 0xRRGGBBAA integer, so selection, retiming and easing work unchanged.
 * Only interpolation differs (per channel, see `mixColors`).
 */
export function colorToNumber(hex: string): number {
  const digits = hex.replace('#', '')
  const value = Number.parseInt(digits.length === 8 ? digits : `${digits}ff`, 16)
  return Number.isFinite(value) ? value : 0x000000ff
}

/** Returns #rrggbb, or #rrggbbaa when not fully opaque. */
export function numberToColor(value: number): string {
  const digits = clamp(Math.round(value), 0, 0xffffffff).toString(16).padStart(8, '0')
  return `#${digits.endsWith('ff') ? digits.slice(0, 6) : digits}`
}

function channels(value: number): number[] {
  return [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255]
}

/** Interpolates each channel. `t` may overshoot 0..1 (custom curves); channels are clamped. */
export function mixColors(from: number, to: number, t: number): number {
  const a = channels(from)
  const b = channels(to)
  return a.reduce((result, channel, index) => result * 256 + clamp(Math.round(channel + (b[index] - channel) * t), 0, 255), 0)
}

/** Black or white, whichever is easier to read on a colour. */
export function readableOn(hex: string): string {
  const [r, g, b] = channels(colorToNumber(hex))
  return r * 0.299 + g * 0.587 + b * 0.114 > 140 ? '#111111' : '#ffffff'
}

/** A CSS colour from #RRGGBB or #RRGGBBAA, made more transparent by `opacity` (0..1). */
export function withOpacity(hex: string, opacity: number): string {
  const value = Number.parseInt(hex.slice(1, 7), 16)
  const alpha = hex.length > 7 ? Number.parseInt(hex.slice(7, 9), 16) / 255 : 1
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha * opacity})`
}
