import { useEffect, useRef, useState } from 'react'
import { LIMITS } from '../../engine/types'
import type { TextLayer } from '../../engine/types'
import { CAPTION_LANGUAGES } from '../../services/captions/make-captions'
import { canTranslate, translateCues } from '../../services/captions/translate-captions'
import type { TranslateProgress } from '../../services/captions/translate-captions'
import { useEditorStore } from '../../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../../stores/project-store'
import { useSelectionStore } from '../../stores/selection-store'
import { createId } from '../../utils/id'
import { Icons } from '../icons'
import box from './AutoCaptions.module.css'

/** Captions in another language, instead of the first ones or above them. */
export function TranslateCaptions() {
  const layer = useProjectStore((state) => selectActiveScene(state).layers.find((one): one is TextLayer => one.type === 'text' && one.captions !== null && one.visible))
  const notify = useEditorStore((state) => state.notify)
  const [from, setFrom] = useState('en')
  const [to, setTo] = useState('fr')
  const [both, setBoth] = useState(true)
  const [progress, setProgress] = useState<TranslateProgress | null>(null)
  const running = useRef<AbortController | null>(null)
  useEffect(() => () => running.current?.abort(), [])
  if (!layer?.captions?.length) return null

  const start = async () => {
    const controller = (running.current = new AbortController())
    const projectId = useProjectStore.getState().project.id
    try {
      const captions = (await translateCues(layer.captions!, from, to, setProgress, controller.signal)).map((cue) => ({ ...cue, text: cue.text.slice(0, LIMITS.captionLength) }))
      const store = useProjectStore.getState()
      if (controller.signal.aborted || store.project.id !== projectId) return
      const language = CAPTION_LANGUAGES.find(([code]) => code === to)![1]
      if (both) {
        const height = Math.round(layer.height * 0.8)
        const above = layer.y - height * 0.72
        const added = store.addPreparedLayer({ ...layer, id: createId(), name: `Captions in ${language}`, captions, fontSize: Math.round(layer.fontSize * 0.8), height, y: above > 0 ? above : layer.y + layer.height * 0.72, fill: '#ffe9a8', animation: { tracks: {} } })
        useSelectionStore.getState().setSelection([added.id])
      } else store.updateLayer(layer.id, { captions, name: `Captions in ${language}` })
      notify('success', `Your captions are in ${language} now. Ask somebody who speaks it to read them once.`)
    } catch (error) {
      if (!controller.signal.aborted) notify('error', error instanceof Error ? error.message : 'The captions could not be translated.')
    } finally {
      if (running.current === controller) {
        running.current = null
        setProgress(null)
      }
    }
  }

  return (
    <section className={box.box} aria-label="Translate captions" data-testid="translate-captions">
      <h3>
        <Icons.Globe /> Translate captions
      </h3>
      {!canTranslate() ? (
        <p>This uses the translator built into the browser. Open MotionStudio in a current version of Chrome on a computer to use it.</p>
      ) : (
        <>
          <p>Your browser translates on this device. The first time, it downloads the language.</p>
          <div className={box.fields}>
            <label>
              Written in
              <select value={from} disabled={progress !== null} onChange={(event) => setFrom(event.target.value)} data-testid="translate-from">
                {CAPTION_LANGUAGES.map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Translate to
              <select value={to} disabled={progress !== null} onChange={(event) => setTo(event.target.value)} data-testid="translate-to">
                {CAPTION_LANGUAGES.map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Show
              <select value={both ? 'both' : 'one'} disabled={progress !== null} onChange={(event) => setBoth(event.target.value === 'both')} data-testid="translate-show">
                <option value="both">Both languages</option>
                <option value="one">Only the translation</option>
              </select>
            </label>
          </div>
          {progress ? (
            <div className={box.progress} role="status">
              <progress value={progress.done} max={1} aria-label="Translation progress" />
              <span>
                {progress.stage === 'download' ? 'Getting the language' : 'Translating'}… {Math.round(progress.done * 100)}%
              </span>
              <button type="button" onClick={() => running.current?.abort()}>
                Cancel
              </button>
            </div>
          ) : (
            <button type="button" className={box.start} disabled={from === to} onClick={() => void start()} data-testid="translate-start">
              {from === to ? 'Choose two languages' : 'Translate'}
            </button>
          )}
        </>
      )}
    </section>
  )
}
