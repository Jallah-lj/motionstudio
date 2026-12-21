import type { ReactNode } from 'react'
import type { ShapeLayerType } from '../../engine/types'
import type { ToolId } from '../../stores/editor-store'

export interface ToolDefinition {
  id: ToolId
  label: string
  /** Single-key shortcut, lower case. */
  shortcut: string
  icon: ReactNode
  description: string
  /** Creation tools produce a layer of this type when the user clicks/drags on the canvas. */
  creates?: ShapeLayerType
}
