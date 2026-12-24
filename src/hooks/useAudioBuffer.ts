import { useEffect, useState } from 'react'
import { decodeAsset } from '../audio/audio-buffers'
import type { AudioAsset } from '../engine/types'

/** The decoded sound, once ready. Undefined while decoding or when it can't be read. */
export function useAudioBuffer(asset: AudioAsset | undefined): AudioBuffer | undefined {
  const [loaded, setLoaded] = useState<{ asset: AudioAsset; buffer: AudioBuffer } | null>(null)
  useEffect(() => {
    if (!asset || typeof OfflineAudioContext === 'undefined') return
    let active = true
    decodeAsset(asset).then(
      (buffer) => {
        if (active) setLoaded({ asset, buffer })
      },
      () => undefined,
    )
    return () => {
      active = false
    }
  }, [asset])
  return loaded && loaded.asset === asset ? loaded.buffer : undefined
}
