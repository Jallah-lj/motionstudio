import { Icons } from '../../components/icons'
import type { ToolDefinition } from './tool-types'

/** Click to place a circle, or drag to draw an ellipse. */
export const circleTool: ToolDefinition = {
  id: 'circle',
  label: 'Circle',
  shortcut: 'o',
  icon: <Icons.Circle />,
  description: 'Click or drag on the canvas to draw a circle',
  creates: 'circle',
}
