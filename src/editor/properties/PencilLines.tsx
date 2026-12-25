import type { Point } from '../../utils/viewport'
import styles from './CutStage.module.css'

/** A pencil whose tip is where it draws. */
export const PENCIL_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><path d="M2 26l1.6-7.2L19.4 3a3 3 0 0 1 4.2 0l1.4 1.4a3 3 0 0 1 0 4.2L9.2 24.4z" fill="#e8c766" stroke="#fff" stroke-width="3" stroke-linejoin="round"/><path d="M2 26l1.6-7.2L19.4 3a3 3 0 0 1 4.2 0l1.4 1.4a3 3 0 0 1 0 4.2L9.2 24.4zM3.6 18.8l5.6 5.6M16.6 5.8l5.6 5.6" fill="#e8c766" stroke="#15130f" stroke-width="1.6" stroke-linejoin="round"/><path d="M2 26l.8-3.4 2.6 2.6z" fill="#15130f"/></svg>',
)}") 2 26, crosshair`

const path = (points: readonly Point[], closed: boolean) => points.map(({ x, y }, i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join('') + (closed ? 'Z' : '')

/** A pencil line over the picture, visible on light and dark. `unit`: picture pixels per screen pixel. */
export function PencilPath({ points, closed, unit, quiet, testId }: { points: readonly Point[]; closed: boolean; unit: number; quiet?: boolean; testId?: string }) {
  if (points.length === 0) return null
  const d = path(points, closed)
  const [first] = points
  return (
    <g data-testid={testId} data-closed={closed} data-points={points.length} opacity={quiet ? 0.55 : 1}>
      <path d={d} className={styles.lineEdge} />
      <path d={d} className={styles.line} />
      {!closed && (
        <circle cx={first.x} cy={first.y} r={5.5 * unit} className={styles.start}>
          <title>Come back here to close the line</title>
        </circle>
      )}
    </g>
  )
}
