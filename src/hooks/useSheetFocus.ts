import { useEffect } from 'react'
import type { RefObject } from 'react'

const FOCUSABLE = 'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]'
const isShown = (element: HTMLElement) => element.checkVisibility({ visibilityProperty: true })

interface SheetFocusOptions {
  /** Keeps the Tab key inside, for sheets that lie over other controls. */
  trap?: boolean
  /** Finds the button that opens the sheet, in case the one that was pressed has been replaced since. */
  opener?: string
}

/** Moves focus into a sheet while it is open, and back to the button that opened it afterwards. */
export function useSheetFocus(ref: RefObject<HTMLElement | null>, open: boolean, { trap = false, opener }: SheetFocusOptions = {}): void {
  useEffect(() => {
    const sheet = ref.current
    if (!open || !sheet) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    // A field inside may already have asked for it.
    if (!sheet.contains(previous)) sheet.focus({ preventScroll: true })

    const handleTab = (event: KeyboardEvent) => {
      if (!trap || event.key !== 'Tab') return
      const stops = [...sheet.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(isShown)
      const edge = event.shiftKey ? stops[0] : stops.at(-1)
      if (document.activeElement !== edge && !(event.shiftKey && document.activeElement === sheet)) return
      event.preventDefault()
      ;(event.shiftKey ? stops.at(-1) : stops[0])?.focus()
    }
    sheet.addEventListener('keydown', handleTab)
    return () => {
      sheet.removeEventListener('keydown', handleTab)
      const active = document.activeElement
      // Something else has it by now, for example a dialog that was opened from the sheet.
      if (active && active !== document.body && !sheet.contains(active)) return
      const candidates = [previous, ...(opener ? document.querySelectorAll<HTMLElement>(opener) : [])]
      candidates.find((element) => element && element !== document.body && !sheet.contains(element) && element.isConnected && isShown(element))?.focus({ preventScroll: true })
    }
  }, [ref, open, trap, opener])
}
