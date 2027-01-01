import { useState } from 'react'
import type { ReactNode } from 'react'
import { Icons } from '../../components/icons'
import { MusicCredits } from '../../components/ui/MusicCredits'
import { NumberField } from '../../components/ui/NumberField'
import { clipEndFrame } from '../../engine/audio-operations'
import { LIMITS } from '../../engine/types'
import type { AudioClip, AudioClipPatch } from '../../engine/types'
import { markBeats } from '../../services/beat-markers'
import { duplicateSelection, splitSelection } from '../../services/clipboard'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { blendWithNext, cutPauses, lowerUnderSpeech } from '../../services/sound-editing'
import { copyLook, openPasteLook } from '../../services/copy-look'
import { EnhanceProperties } from './SoundProperties'
import styles from './PropertiesPanel.module.css'

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={styles.row}>
      <span className={styles.rowLabel}>{label}</span>
      <div className={styles.rowFields}>{children}</div>
    </div>
  )
}

/** Settings of the selected sound. */
export function AudioProperties({ clip }: { clip: AudioClip }) {
  const fps = useProjectStore((state) => state.project.fps)
  const durationFrames = useProjectStore((state) => selectActiveScene(state).durationFrames)
  const updateAudioClip = useProjectStore((state) => state.updateAudioClip)
  const updateActiveScene = useProjectStore((state) => state.updateActiveScene)
  const removeAudioClip = useProjectStore((state) => state.removeAudioClip)
  const credit = useProjectStore((state) => state.project.audioAssets.find((asset) => asset.id === clip.assetId)?.credit)
  const [name, setName] = useState<string | null>(null)
  const update = (patch: AudioClipPatch, coalesceKey?: string) => updateAudioClip(clip.id, patch, { coalesceKey })
  const end = Math.ceil(clipEndFrame(clip, fps) - 1e-6)
  const percent = Math.round(clip.volume * 100)

  return (
    <>
      <div className={styles.group}>
        <button type="button" className={styles.actionButton} style={{ width: '100%' }} onClick={() => useEditorStore.getState().changeSound(clip.id)} data-testid="change-sound">
          <Icons.Change /> Change the song
        </button>
      </div>
      <div className={styles.group} data-testid="audio-properties">
        <Row label="Name">
          <input
            className={styles.select}
            value={name ?? clip.name}
            maxLength={LIMITS.nameLength}
            aria-label="Sound name"
            onChange={(event) => setName(event.target.value)}
            onBlur={() => {
              if (name !== null) update({ name })
              setName(null)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur()
            }}
          />
        </Row>
        <Row label="Volume">
          <input
            type="range"
            className={styles.slider}
            min={0}
            max={LIMITS.maxVolume * 100}
            value={percent}
            aria-label="Volume slider"
            onChange={(event) => update({ volume: Number(event.target.value) / 100 }, `volume-${clip.id}`)}
          />
          <NumberField label="%" value={percent} min={0} max={LIMITS.maxVolume * 100} decimals={0} onCommit={(value) => update({ volume: value / 100 })} testId="audio-volume" />
        </Row>
        <Row label="Starts">
          <NumberField label="fr" value={clip.startFrame} min={0} max={durationFrames - 1} decimals={0} onCommit={(startFrame) => update({ startFrame })} testId="audio-start" />
          <span className={styles.hint}>{(clip.startFrame / fps).toFixed(2)}s</span>
        </Row>
        <Row label="Length">
          <NumberField label="s" value={clip.duration} min={LIMITS.minClipSeconds} max={LIMITS.maxAudioSeconds} onCommit={(duration) => update({ duration })} testId="audio-duration" />
          <span />
        </Row>
        <Row label="Fade">
          <NumberField label="In" value={clip.fadeIn} min={0} max={clip.duration} onCommit={(fadeIn) => update({ fadeIn })} testId="audio-fade-in" />
          <NumberField label="Out" value={clip.fadeOut} min={0} max={clip.duration} onCommit={(fadeOut) => update({ fadeOut })} testId="audio-fade-out" />
        </Row>
        <Row label="Sound">
          <label className={styles.toggle}>
            <input type="checkbox" checked={clip.muted} onChange={(event) => update({ muted: event.target.checked })} />
            Muted
          </label>
        </Row>
      </div>
      <div className={styles.group}>
        <EnhanceProperties enhance={clip.enhance} id={clip.id} onChange={(enhance, key) => update({ enhance }, key)}>
          <button type="button" className={styles.actionButton} title="Makes this sound quieter whenever a voice or video is heard" onClick={() => void lowerUnderSpeech(clip.id)} data-testid="duck">
            <Icons.Beats /> Dip for voices
          </button>
          <button type="button" className={styles.actionButton} onClick={() => void cutPauses(clip.id)} data-testid="cut-pauses">
            <Icons.Scissors /> Cut pauses
          </button>
          <button type="button" className={styles.actionButton} onClick={() => blendWithNext(clip.id)} data-testid="blend-next">
            <Icons.Transition /> Blend into next
          </button>
        </EnhanceProperties>
        <p className={styles.note}>
          Double-click the line on the sound in the timeline to change the volume along the way.
          {clip.levels && (
            <button type="button" className={styles.actionButton} style={{ width: '100%', marginTop: 8 }} onClick={() => update({ levels: [] })} data-testid="clear-levels">
              Remove the volume points
            </button>
          )}
        </p>
      </div>
      <div className={styles.group}>
        <button type="button" className={styles.actionButton} style={{ width: '100%' }} onClick={() => void markBeats(clip)} data-testid="mark-beats">
          <Icons.Beats /> Mark the beats
        </button>
        <p className={styles.note}>Clips, keyframes and the playhead snap to the marks. Hold Alt to ignore them.</p>
      </div>
      {end > durationFrames && (
        <div className={styles.group}>
          <p className={styles.note}>This sound is cut off where the scene ends.</p>
          <button type="button" className={styles.actionButton} style={{ width: '100%' }} onClick={() => updateActiveScene({ durationFrames: end })} data-testid="fit-scene-to-sound">
            Make the scene {(end / fps).toFixed(1)} s long
          </button>
        </div>
      )}
      {credit && (
        <div className={styles.group}>
          <MusicCredits credits={[credit]} copyable />
        </div>
      )}
      <div className={styles.group}>
        <Row label="Actions">
          <button type="button" className={styles.actionButton} onClick={splitSelection}>
            <Icons.Scissors /> Split
          </button>
          <button type="button" className={styles.actionButton} onClick={() => duplicateSelection()}>
            <Icons.Duplicate /> Repeat
          </button>
          <button type="button" className={styles.actionButton} onClick={() => removeAudioClip(clip.id)} data-testid="audio-delete">
            <Icons.Trash /> Delete
          </button>
        </Row>
        <Row label="Settings">
          <button type="button" className={styles.actionButton} onClick={copyLook} title="Ctrl + Alt + C" data-testid="copy-look">
            <Icons.Duplicate /> Copy
          </button>
          <button type="button" className={styles.actionButton} onClick={openPasteLook} title="Ctrl + Alt + V" data-testid="open-paste-look">
            <Icons.Paste /> Paste
          </button>
        </Row>
      </div>
    </>
  )
}
