import { EDIT_STYLES } from '../engine/edit-styles'
import { TEMPLATES } from '../engine/templates'
import type { Project } from '../engine/types'

/** Only a known gallery id can be published. No project data or imported URLs. */
export function designLink(design: Project['design']) {
  if (!design) return null
  const catalog = design.kind === 'template' ? TEMPLATES : EDIT_STYLES
  const item = catalog.find(({ id }) => id === design.id)
  return item ? { kind: design.kind, name: item.name, path: `/${design.kind}/${item.id}` } : null
}
