import { OUTPUT_SIZES, resizeProject } from '../../engine/resize'
import type { OutputSize, PictureFit } from '../../engine/resize'
import type { Project } from '../../engine/types'

export type Place = OutputSize['id']

const sameShape = (a: { width: number; height: number }, b: { width: number; height: number }) => Math.abs(a.width / a.height - b.width / b.height) < 0.01
export const ownPlace = (project: Project): Place | null => OUTPUT_SIZES.find((size) => sameShape(size, project))?.id ?? null

/** The project in the shape a place wants. It stays itself where it has that shape already. */
export function inShape(project: Project, place: Place | null, fit: PictureFit): Project {
  const size = OUTPUT_SIZES.find(({ id }) => id === place)
  return !size || sameShape(size, project) ? project : { ...resizeProject(project, size, fit), name: project.name }
}
