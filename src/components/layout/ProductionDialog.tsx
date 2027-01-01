import { useState } from 'react'
import { CINEMA_FRAMES } from '../../engine/cinema-frame'
import { productionKind, productionSeconds } from '../../engine/production'
import { PRODUCTION_GROUPS, PRODUCTION_KINDS } from '../../engine/production-kinds'
import { rollSeconds } from '../../engine/credit-roll'
import { startProduction } from '../../services/production'
import { useBrandStore } from '../../stores/brand-store'
import { useEditorStore } from '../../stores/editor-store'
import { formatClock } from '../../utils/format'
import { Modal } from '../ui/Modal'
import dialogStyles from './Dialogs.module.css'
import styles from './ProductionDialog.module.css'

const LENGTHS = [
  { id: '0.6', name: 'Short cut' },
  { id: '1', name: 'Standard' },
  { id: '1.6', name: 'Long' },
  { id: '3', name: 'Extended' },
]
const RATES = [
  { fps: 24, name: '24 fps, cinema' },
  { fps: 25, name: '25 fps, television in Africa and Europe' },
  { fps: 30, name: '30 fps, online' },
  { fps: 50, name: '50 fps, smooth' },
  { fps: 60, name: '60 fps, sport and games' },
]
const SHAPES = [
  { id: 'wide', name: 'Wide, 1920 × 1080', width: 1920, height: 1080 },
  { id: 'uhd', name: 'Wide in 4K, 3840 × 2160', width: 3840, height: 2160 },
  { id: 'tall', name: 'Tall, 1080 × 1920', width: 1080, height: 1920 },
  { id: 'square', name: 'Square, 1080 × 1080', width: 1080, height: 1080 },
]

/** Begins a whole film: the plan for its kind becomes a timeline to fill. */
export function ProductionDialog({ onClose }: { onClose: () => void }) {
  const notify = useEditorStore((state) => state.notify)
  const brandName = useBrandStore((state) => state.name)
  const [id, setId] = useState(PRODUCTION_KINDS[0].id)
  const kind = productionKind(id)
  const [title, setTitle] = useState('')
  const [by, setBy] = useState(brandName)
  const [length, setLength] = useState('1')
  const [shape, setShape] = useState<string | null>(null)
  const [fps, setFps] = useState<number | null>(null)
  const [frame, setFrame] = useState<number | 'none' | null>(null)
  const [music, setMusic] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const size = SHAPES.find((one) => one.id === (shape ?? kind.shape))!
  const bars = frame === 'none' ? null : (frame ?? kind.frame)
  const shots = kind.parts.reduce((total, part) => total + part.shots.length, 0)
  const seconds = productionSeconds(kind, Number(length))

  const start = async () => {
    setError(null)
    setBusy('Laying out the film…')
    try {
      await startProduction({ kind: id, title, by, length: Number(length), fps: fps ?? kind.fps, width: size.width, height: size.height, frame: bars }, music, setBusy)
      onClose()
      notify('success', `${kind.name}: ${shots} shots are laid out. Put your own clips in the plan, one shot after another.`)
    } catch (problem) {
      console.error('The production could not be started', problem)
      setError(problem instanceof Error ? problem.message : 'The production could not be started.')
      setBusy(null)
    }
  }

  return (
    <Modal title="Produce a full film" onClose={onClose} testId="production-dialog" size="wide" locked={busy !== null}>
      <p className={dialogStyles.lead}>Choose what you are making. You get a timeline with every part and shot planned, titles, colour, music and credits, and you replace the example pictures with your footage.</p>
      <div className={styles.layout}>
        <div className={styles.kinds} role="radiogroup" aria-label="Kind of film">
          {PRODUCTION_GROUPS.map((group) => (
            <section key={group.id}>
              <h3>{group.name}</h3>
              {PRODUCTION_KINDS.filter((one) => one.group === group.id).map((one) => (
                <button key={one.id} type="button" role="radio" aria-checked={one.id === id} disabled={busy !== null} onClick={() => setId(one.id)} data-testid={`production-${one.id}`}>
                  <b>{one.name}</b>
                  <small>{one.hint}</small>
                </button>
              ))}
            </section>
          ))}
        </div>

        <div className={styles.about}>
          <div className={styles.story}>
            <h3>{kind.name}</h3>
            <p data-testid="production-summary">
              {kind.parts.length} parts, {shots} shots, {formatClock(seconds)} and about {rollSeconds(14)} s of credits
            </p>
            <ol>
              {kind.parts.map((part) => (
                <li key={part.name}>
                  <b>{part.name}</b>
                  <span>{part.aim}</span>
                  <small>{part.shots.length} shot{part.shots.length === 1 ? '' : 's'}</small>
                </li>
              ))}
            </ol>
          </div>
          <div className={styles.fields}>
            <label className={dialogStyles.stacked}>
              Title
              <input className={dialogStyles.input} value={title} maxLength={60} placeholder={kind.name} onChange={(event) => setTitle(event.target.value)} data-testid="production-title" />
            </label>
            <label className={dialogStyles.stacked}>
              Made by
              <input className={dialogStyles.input} value={by} maxLength={60} placeholder="You or your company" onChange={(event) => setBy(event.target.value)} data-testid="production-by" />
            </label>
            <label className={dialogStyles.stacked}>
              Length
              <select className={dialogStyles.select} value={length} onChange={(event) => setLength(event.target.value)} data-testid="production-length">
                {LENGTHS.map((one) => (
                  <option key={one.id} value={one.id}>
                    {one.name}, {formatClock(productionSeconds(kind, Number(one.id)))}
                  </option>
                ))}
              </select>
            </label>
            <label className={dialogStyles.stacked}>
              Size
              <select className={dialogStyles.select} value={size.id} onChange={(event) => setShape(event.target.value)} data-testid="production-size">
                {SHAPES.map((one) => (
                  <option key={one.id} value={one.id}>
                    {one.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={dialogStyles.stacked}>
              Frame rate
              <select className={dialogStyles.select} value={fps ?? kind.fps} onChange={(event) => setFps(Number(event.target.value))} data-testid="production-fps">
                {RATES.map((one) => (
                  <option key={one.fps} value={one.fps}>
                    {one.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={dialogStyles.stacked}>
              Cinema frame
              <select className={dialogStyles.select} value={bars ?? 'none'} onChange={(event) => setFrame(event.target.value === 'none' ? 'none' : Number(event.target.value))} data-testid="production-frame">
                <option value="none">Whole picture, no bars</option>
                {CINEMA_FRAMES.map((one) => (
                  <option key={one.name} value={one.ratio}>
                    {one.name}, {one.use.toLowerCase()}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.check}>
              <input type="checkbox" checked={music} onChange={(event) => setMusic(event.target.checked)} data-testid="production-music" />
              Write music for it that no other film has
            </label>
          </div>
        </div>
      </div>
      {error && (
        <div className={dialogStyles.error} role="alert">
          {error}
        </div>
      )}
      <div className={dialogStyles.actions}>
        {busy && <span role="status">{busy}</span>}
        <button type="button" className={dialogStyles.secondary} onClick={onClose} disabled={busy !== null}>
          Cancel
        </button>
        <button type="button" className={dialogStyles.primary} onClick={() => void start()} disabled={busy !== null} data-testid="production-start">
          Lay out my film
        </button>
      </div>
    </Modal>
  )
}
