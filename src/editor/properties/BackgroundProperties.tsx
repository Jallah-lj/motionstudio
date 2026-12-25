import { useEffect, useRef, useState } from 'react'
import { Icons } from '../../components/icons'
import { ColorField } from '../../components/ui/ColorField'
import { NumberField } from '../../components/ui/NumberField'
import { Section } from '../../components/ui/Section'
import { GREEN_SCREEN } from '../../engine/layer-looks'
import type { ChromaKey, ImageLayer, LayerPatch, VideoLayer } from '../../engine/types'
import { videoTimeAt } from '../../engine/video-operations'
import type { CutoutModel } from '../../services/cutout/cutout-messages'
import type { CutoutProgress } from '../../services/cutout/remove-background'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { EdgeBrushDialog } from './EdgeBrushDialog'
import { VideoCutDialog } from './VideoCutDialog'
import styles from './PropertiesPanel.module.css'

/** Removing what is behind someone: found by itself, or by the colour of a screen. */
export function BackgroundProperties({ layer, onUpdate }: { layer: ImageLayer | VideoLayer; onUpdate: (patch: LayerPatch, coalesceKey?: string) => void }) {
  const project = useProjectStore((state) => state.project)
  const scene = useProjectStore(selectActiveScene)
  const notify = useEditorStore((state) => state.notify)
  const [progress, setProgress] = useState<CutoutProgress | null>(null)
  const [brushing, setBrushing] = useState(false)
  const running = useRef<AbortController | null>(null)
  useEffect(() => () => running.current?.abort(), [])
  const asset = layer.type === 'image' ? project.assets.find(({ id }) => id === layer.assetId) : project.videoAssets.find(({ id }) => id === layer.assetId)
  if (!asset) return null

  const remove = async (model: CutoutModel) => {
    const controller = new AbortController()
    running.current = controller
    const context = { onProgress: setProgress, signal: controller.signal }
    try {
      const { cutOutPhoto, cutOutVideo } = await import('../../services/cutout/remove-background')
      const result =
        'dataUrl' in asset
          ? { asset: await cutOutPhoto(asset, model, context), offset: 0 }
          : await cutOutVideo(asset, layer as VideoLayer, { fps: project.fps, durationFrames: scene.durationFrames }, context)
      const current = selectActiveScene(useProjectStore.getState()).layers.find(({ id }) => id === layer.id)
      // It may have been deleted or replaced meanwhile.
      if (controller.signal.aborted || !current || !('assetId' in current) || current.assetId !== layer.assetId) return
      useProjectStore.getState().setCutout(layer.id, result.asset, result.offset)
      notify('success', 'Background removed. Put a colour or picture on a layer below it.')
    } catch (error) {
      if (controller.signal.aborted) return
      console.error('Background removal failed', error)
      notify('error', `The background was not removed. ${error instanceof Error ? error.message : ''}`)
    } finally {
      if (running.current === controller) {
        running.current = null
        setProgress(null)
      }
    }
  }

  const photo = layer.type === 'image' ? project.assets.find(({ id }) => id === (layer.original?.assetId ?? layer.assetId)) : undefined
  const pencilButton = (label: string) => (
    <button type="button" className={styles.actionButton} style={{ width: '100%', marginBottom: 6 }} disabled={layer.locked} onClick={() => setBrushing(true)} data-testid="open-brush">
        <Icons.Pencil />
        {label}
      </button>
    )

  const { key } = layer
  const setKey = (patch: Partial<ChromaKey>) => key && onUpdate({ key: { ...key, ...patch } }, `key-${layer.id}`)
  const switchKey = async (on: boolean) => {
    if (!on) return onUpdate({ key: null })
    let color = GREEN_SCREEN.color
    try {
      const { findScreenColor } = await import('../../services/cutout/screen-color')
      const frame = useEditorStore.getState().currentFrame
      color = await findScreenColor(asset, layer.type === 'video' ? Math.max(0, videoTimeAt(layer, Math.max(frame, layer.inFrame), project.fps)) : 0)
    } catch (error) {
      console.warn('The screen colour could not be read', error)
    }
    onUpdate({ key: { ...GREEN_SCREEN, color } })
  }

  return (
    <Section id="background" title="Background">
      {brushing && photo && 'dataUrl' in asset && <EdgeBrushDialog layerId={layer.id} photo={photo} cutout={layer.original ? asset : null} onClose={() => setBrushing(false)} />}
      {brushing && layer.type === 'video' && !('dataUrl' in asset) && <VideoCutDialog layer={layer} asset={asset} onClose={() => setBrushing(false)} />}
      {progress ? (
        <div className={styles.working} role="status" data-testid="cutout-progress">
          <progress value={progress.done ?? undefined} max={1} aria-label="Background removal progress" />
          <span>
            {progress.stage === 'download' ? 'Getting ready' : 'Removing the background'}…{progress.done !== null && ` ${Math.round(progress.done * 100)}%`}
          </span>
          <button type="button" className={styles.actionButton} onClick={() => running.current?.abort()}>
            Cancel
          </button>
        </div>
      ) : layer.original ? (
        <>
          {pencilButton('Fix the cut with the pencil')}
          <button type="button" className={styles.actionButton} style={{ width: '100%' }} onClick={() => useProjectStore.getState().restoreBackground(layer.id)} data-testid="restore-background">
            Bring the background back
          </button>
        </>
      ) : (
        <>
          {pencilButton('Cut out with the pencil')}
          <button type="button" className={styles.actionButton} style={{ width: '100%' }} disabled={layer.locked} onClick={() => void remove('quick')} data-testid="remove-background">
            Remove background
          </button>
          {layer.type === 'image' && (
            <button type="button" className={styles.actionButton} style={{ width: '100%', marginTop: 6 }} disabled={layer.locked} onClick={() => void remove('detailed')} data-testid="remove-background-detailed">
              Keep hats, bags and flowers too
            </button>
          )}
          <p className={styles.hint}>
            {layer.type === 'video'
              ? 'The pencil cuts exactly where you draw and follows the video. Remove background finds people by itself, on this device; first use downloads 7 MB.'
              : 'The pencil cuts exactly where you draw. The other two find people by themselves, on this device; first use downloads 7 MB, or 44 MB for the slower second one.'}
          </p>
        </>
      )}
      <div className={styles.row}>
        <span className={styles.rowLabel}>Screen</span>
        <div className={styles.rowFields}>
          <label className={styles.toggle}>
            <input type="checkbox" checked={key !== null} onChange={(event) => void switchKey(event.target.checked)} data-testid="key-toggle" />
            Green screen
          </label>
        </div>
      </div>
      {key && (
        <>
          <div className={styles.row}>
            <span className={styles.rowLabel}>Colour</span>
            <div className={styles.rowFields}>
              <ColorField label="Screen colour" value={key.color} onCommit={(color) => setKey({ color: color.slice(0, 7) })} testId="key-color" />
            </div>
          </div>
          {(['tolerance', 'softness'] as const).map((setting) => (
            <div key={setting} className={styles.row}>
              <span className={styles.rowLabel}>{setting === 'tolerance' ? 'Amount' : 'Soft edge'}</span>
              <div className={styles.rowFields}>
                <input type="range" className={styles.slider} min={0} max={100} value={key[setting]} aria-label={setting === 'tolerance' ? 'Amount slider' : 'Soft edge slider'} onChange={(event) => setKey({ [setting]: Number(event.target.value) })} />
                <NumberField label="" value={key[setting]} min={0} max={100} decimals={0} onCommit={(value) => setKey({ [setting]: value })} testId={`key-${setting}`} />
              </div>
            </div>
          ))}
        </>
      )}
    </Section>
  )
}
