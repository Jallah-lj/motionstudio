import { useLayoutEffect } from 'react'
import type { RefObject } from 'react'
import { usePanelStore } from '../stores/panel-store'
import type { PanelSizes } from '../stores/panel-store'

/**
 * Hands the chosen panel sizes to the stylesheets as custom properties. They
 * are set directly on the element so that dragging doesn't re-render the
 * editor. The stylesheets own the defaults and limits.
 */
export function usePanelSizes(ref: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const apply = ({ inspectorWidth, timelineHeight, propertiesShare }: PanelSizes) => {
      const style = ref.current?.style
      if (!style) return
      const set = (name: string, value: string | undefined) => (value ? style.setProperty(name, value) : style.removeProperty(name))
      set('--inspector-width', inspectorWidth ? `${inspectorWidth}px` : undefined)
      set('--timeline-height', timelineHeight ? `${timelineHeight}px` : undefined)
      set('--properties-share', propertiesShare ? `${propertiesShare * 100}%` : undefined)
    }
    apply(usePanelStore.getState().sizes)
    return usePanelStore.subscribe((state) => apply(state.sizes))
  }, [ref])
}
