import { BlobSource, EncodedPacketSink, Input, MP4 } from 'mediabunny'

export interface ExportAudio {
  duration: number
  problem?: string
}

/** Inspect the exact file offered for drafts and direct posts. Intentional silent edits are valid. */
export async function checkTikTokAudio(file: Blob, audio: ExportAudio) {
  if (audio.problem) throw new Error('TikTok upload stopped. ' + audio.problem)
  if (audio.duration === 0) return
  const input = new Input({ source: new BlobSource(file), formats: [MP4] })
  try {
    const track = await input.getPrimaryAudioTrack()
    if (track && (await new EncodedPacketSink(track).getFirstPacket())?.data.length) {
      // Allow for rounding and encoder padding at the end of an MP4.
      const duration = await track.getDurationFromMetadata() ?? await track.computeDuration()
      if (duration > 0 && duration + 0.1 >= audio.duration) return
    }
  } catch {
    // An unreadable MP4 cannot be verified.
  } finally {
    input.dispose()
  }
  throw new Error('The exported audio is missing or incomplete. Check your tracks and export again before sending to TikTok.')
}
