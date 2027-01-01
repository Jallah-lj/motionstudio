import { useMemo } from 'react'
import type { PictureFit } from '../../engine/resize'
import type { Project } from '../../engine/types'
import { useStills } from '../../hooks/useStills'
import styles from './ExportDialog.module.css'
import { inShape, ownPlace } from './export-places'
import type { Place } from './export-places'

/** Where people post, and the shape each place wants. */
const PLACES: Record<Place, { name: string; short: string }> = {
  reel: { name: 'Reel or Status, tall', short: 'Reel' },
  portrait: { name: 'Feed post, upright', short: 'Feed' },
  square: { name: 'Post, square', short: 'Square' },
  wide: { name: 'YouTube, wide', short: 'YouTube' },
}
const ORDER: Place[] = ['reel', 'portrait', 'square', 'wide']

/** People choose a shape by looking at their own video in it. */
export function ExportShapes({ project, sceneIndex, frame, fit, place, disabled, onChoose }: { project: Project; sceneIndex: number; frame: number; fit: PictureFit; place: Place | null; disabled: boolean; onChoose: (place: Place | null) => void }) {
  const places = useMemo<(Place | null)[]>(() => [...(ownPlace(project) ? [] : [null]), ...ORDER], [project])
  const jobs = useMemo(() => places.map((id) => ({ project: inShape(project, id, fit), frame })), [places, project, fit, frame])
  const stills = useStills(jobs, sceneIndex, 240, disabled)
  return (
    <div className={styles.places} role="radiogroup" aria-labelledby="export-place" data-many={places.length > 4 || undefined}>
      {places.map((id, index) => {
        const { width, height } = jobs[index].project
        return (
          <button key={id ?? 'own'} type="button" role="radio" aria-checked={place === id} aria-label={id ? PLACES[id].name : 'As it is, its own shape'} disabled={disabled} onClick={() => onChoose(id)} style={{ flexGrow: width / Math.max(width, height) }} data-testid={`export-place-${id ?? 'own'}`}>
            <i style={{ aspectRatio: `${width} / ${height}`, ...(stills[index] ? { backgroundImage: `url(${stills[index]})` } : {}) }} />
            <span>{id ? PLACES[id].short : 'As it is'}</span>
          </button>
        )
      })}
    </div>
  )
}
