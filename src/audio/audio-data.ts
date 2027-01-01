import { base64ToBytes, bytesToBase64 } from '../utils/base64'

import type { AudioMimeType } from '../engine/types'

/** Conversions between raw audio bytes and what a project stores. */

export { bytesToBase64 }

/** Decodes by hand because the security policy blocks fetching data: URLs. */
export function dataUrlToBytes(dataUrl: string): Uint8Array<ArrayBuffer> {
  return base64ToBytes(dataUrl.slice(dataUrl.indexOf(',') + 1))
}

/** Identifies audio by its contents; the file name and claimed type are never trusted. */
export function sniffAudioType(bytes: Uint8Array): AudioMimeType | null {
  const text = (start: number, length: number) => String.fromCharCode(...bytes.subarray(start, start + length))
  if (text(0, 4) === 'RIFF' && text(8, 4) === 'WAVE') return 'audio/wav'
  if (text(0, 4) === 'OggS') return 'audio/ogg'
  if (text(0, 4) === 'fLaC') return 'audio/flac'
  if (text(4, 4) === 'ftyp') return 'audio/mp4'
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return 'audio/webm'
  if (text(0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) return 'audio/mpeg'
  return null
}

/** 16-bit WAV. More than one channel gives a stereo sound. */
export function encodeWav(samples: Float32Array | readonly Float32Array[], sampleRate: number): Uint8Array {
  const channels = samples instanceof Float32Array ? [samples] : samples
  const frame = channels.length * 2
  const size = channels[0].length * frame
  const bytes = new Uint8Array(44 + size)
  const view = new DataView(bytes.buffer)
  const write = (offset: number, text: string) => [...text].forEach((char, i) => view.setUint8(offset + i, char.charCodeAt(0)))
  write(0, 'RIFF')
  view.setUint32(4, 36 + size, true)
  write(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, channels.length, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * frame, true)
  view.setUint16(32, frame, true)
  view.setUint16(34, 16, true)
  write(36, 'data')
  view.setUint32(40, size, true)
  channels.forEach((channel, index) => channel.forEach((sample, i) => view.setInt16(44 + i * frame + index * 2, Math.round(Math.max(-1, Math.min(1, sample)) * 32767), true)))
  return bytes
}
