import { Icons } from '../../components/icons'
import type { ToolDefinition } from './tool-types'

/** Click to place a rectangle, or drag to draw one. */
export const rectangleTool: ToolDefinition = {
  id: 'rectangle',
  label: 'Rectangle',
  shortcut: 'r',
  icon: <Icons.Rectangle />,
  description: 'Click or drag on the canvas to draw a rectangle',
  creates: 'rectangle',
}
