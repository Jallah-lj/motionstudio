import { enhanceSamples } from './sound-processing'
import type { EnhanceRequest, EnhanceResponse } from './enhance-client'

const post = (response: EnhanceResponse, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(response, transfer)

self.onmessage = ({ data }: MessageEvent<EnhanceRequest>) => {
  try {
    const channels = enhanceSamples(data.channels, data.sampleRate, data.enhance)
    post({ id: data.id, channels }, channels.map(({ buffer }) => buffer))
  } catch (error) {
    post({ id: data.id, error: error instanceof Error ? error.message : 'The sound could not be improved.' })
  }
}
