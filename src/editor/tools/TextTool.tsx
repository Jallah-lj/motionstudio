import { Icons } from '../../components/icons'
import type { ToolDefinition } from './tool-types'

/** Click to place a text box, then edit its content in the properties panel. */
export const textTool: ToolDefinition = {
  id: 'text',
  label: 'Text',
  shortcut: 't',
  icon: <Icons.Text />,
  description: 'Click or drag on the canvas to add text',
  creates: 'text',
}
