import { Icons } from '../../components/icons'
import type { ToolDefinition } from './tool-types'

/** Selects, moves, resizes and rotates existing layers. */
export const selectionTool: ToolDefinition = {
  id: 'select',
  label: 'Select',
  shortcut: 'v',
  icon: <Icons.Select />,
  description: 'Select, move, resize and rotate objects',
}
