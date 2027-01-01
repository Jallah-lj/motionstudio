import { useRef, useState } from 'react'
import { isSlotAsset, photoSlots } from '../../engine/picture-frames'
import type { AudioAsset, ImageAsset, VideoAsset } from '../../engine/types'
import { usePhoneLayout } from '../../hooks/usePhoneLayout'
import { mediaBlob } from '../../media/media-library'
import { AUDIO_ACCEPT_ATTRIBUTE, importAudioFile, placeSound } from '../../services/audio-import'
import { importImageFile } from '../../services/image-import'
import { placeImage } from '../../services/image-placement'
import { importVideoFile, MEDIA_ACCEPT_ATTRIBUTE } from '../../services/media-import'
import { useEditorStore } from '../../stores/editor-store'
import { selectLayers, useProjectStore } from '../../stores/project-store'
import { useSelectionStore } from '../../stores/selection-store'
import styles from './ProjectMedia.module.css'

type Media = ImageAsset | VideoAsset | AudioAsset

export function ProjectMedia({ onAdded }: { onAdded: () => void }) {
  const project = useProjectStore((state) => state.project)
  const ids = useSelectionStore((state) => state.selectedIds)
  const layers = useProjectStore(selectLayers)
  const selected = layers.find((layer) => ids.length === 1 && layer.id === ids[0])
  const target = (selected?.type === 'image' || selected?.type === 'video') && !selected.locked ? selected : photoSlots(layers).find((layer) => !layer.locked && layer.visible)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const notify = useEditorStore((state) => state.notify)
  const items: Media[] = [...project.assets.filter(({ id }) => !isSlotAsset(id)), ...project.videoAssets, ...project.audioAssets]
  const results = items.filter(({ name }) => name.toLowerCase().includes(query.trim().toLowerCase()))

  const phone = usePhoneLayout()

  const load = async (files: File[]) => {
    setBusy(true)
    const added: Media[] = []
    try {
      for (const file of files) {
        const result = await (file.type.startsWith('audio/') ? importAudioFile(file) : file.type.startsWith('image/') ? importImageFile(file) : importVideoFile(file))
        const store = useProjectStore.getState()
        if (store.project.id !== project.id) break
        if (result.ok) {
          store.keepMedia(result.asset)
          added.push(result.asset)
        } else notify('error', result.error)
      }
      setQuery('')
      // The library covers the canvas on a phone, so a file that only appears in this list looks lost.
      if (phone && useProjectStore.getState().project.id === project.id) placeAll(added)
    } catch (error) {
      notify('error', error instanceof Error ? error.message : 'Import failed.')
    } finally {
      setBusy(false)
    }
  }

  /** Videos follow one another, starting at the playhead. */
  const placeAll = (added: readonly Media[]) => {
    let frame = useEditorStore.getState().currentFrame
    for (const item of added) frame = add(item, false, frame) ?? frame
  }

  /** Returns where a placed video ends. */
  const add = (item: Media, replace = false, startFrame = useEditorStore.getState().currentFrame): number | undefined => {
    let end: number | undefined
    const store = useProjectStore.getState()
    const selection = useSelectionStore.getState()
    try {
      if (!('width' in item)) {
        if (!placeSound(item)) return
      } else if (replace && target) {
        store.replacePictures(new Map([[target.id, item]]))
        selection.setSelection([target.id])
      } else if ('durationSeconds' in item) {
        const layer = store.addVideoLayer(item, startFrame)
        end = layer.outFrame ?? undefined
        selection.setSelection([layer.id])
      } else if (!placeImage(item)) return
      useEditorStore.getState().setTool('select')
      onAdded()
      return end
    } catch (error) {
      notify('error', error instanceof Error ? error.message : 'Could not place this file.')
    }
  }

  return (
    <section className={styles.media} aria-label="Project media">
      <input ref={input} hidden multiple type="file" accept={MEDIA_ACCEPT_ATTRIBUTE + ',' + AUDIO_ACCEPT_ATTRIBUTE} data-testid="media-input" onChange={(event) => {
        void load([...event.target.files ?? []])
        event.target.value = ''
      }} />
      <button className={styles.import} type="button" disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Importing…' : 'Import to project'}</button>
      <button className={styles.import} type="button" onClick={() => useEditorStore.getState().setProjectDialog('record')} data-testid="open-recorder">Record camera or screen</button>
      <p>{items.length ? 'Pinned files stay when clips are removed.' : phone ? 'Files you import go into your video and stay here to use again.' : 'Import photos, videos and sounds to reuse in this project.'}</p>
      {items.length > 0 && <input type="search" placeholder="Search project media" aria-label="Search project media" value={query} onChange={(event) => setQuery(event.target.value)} />}
      {items.length > 0 && !results.length && <p>No matching files.</p>}
      {results.map((item) => {
        const pinned = project.mediaIds?.includes(item.id)
        const missing = 'hasSound' in item && !mediaBlob(item.id)
        return (
          <article key={item.id} data-testid="media-item">
            {'width' in item && 'dataUrl' in item ? <img src={item.dataUrl} alt="" loading="lazy" /> : <strong>{'width' in item ? 'Video' : 'Audio'}</strong>}
            <div>
              <b title={item.name}>{item.name}</b>
              <small>{missing ? 'Video unavailable' : 'durationSeconds' in item ? item.durationSeconds.toFixed(1) + ' s' : item.width + ' × ' + item.height}</small>
              <div className={styles.actions}>
                <button type="button" disabled={missing} onClick={() => add(item)}>Add</button>
                {target && 'width' in item && target.assetId !== item.id && <button type="button" disabled={missing} title={'Replace ' + target.name} onClick={() => add(item, true)}>{isSlotAsset(target.assetId) ? 'Fill slot' : 'Replace'}</button>}
                <button type="button" aria-pressed={!!pinned} title={pinned ? 'Remove from saved media. Files in use stay in the project.' : 'Keep even if all clips are removed'} onClick={() => {
                  const store = useProjectStore.getState()
                  if (pinned) store.unpinMedia(item.id)
                  else store.keepMedia(item)
                }}>{pinned ? 'Unpin' : 'Pin'}</button>
              </div>
            </div>
          </article>
        )
      })}
    </section>
  )
}
