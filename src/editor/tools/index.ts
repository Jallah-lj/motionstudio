import type { ToolId } from '../../stores/editor-store'
import { circleTool } from './CircleTool'
import { rectangleTool } from './RectangleTool'
import { selectionTool } from './SelectionTool'
import { textTool } from './TextTool'
import type { ToolDefinition } from './tool-types'

export const TOOLS: readonly ToolDefinition[] = [selectionTool, rectangleTool, circleTool, textTool]

export const TOOLS_BY_ID: Record<ToolId, ToolDefinition> = {
  select: selectionTool,
  rectangle: rectangleTool,
  circle: circleTool,
  text: textTool,
}

export function findToolByShortcut(key: string): ToolDefinition | undefined {
  const lower = key.toLowerCase()
  return TOOLS.find((tool) => tool.shortcut === lower)
}

export type { ToolDefinition }
