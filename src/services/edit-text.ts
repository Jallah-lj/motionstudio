import { flushSync } from 'react-dom'
import { useEditorStore } from '../stores/editor-store'

/** Lets the user type into the selected text: in the properties panel, or in a sheet of its own where that panel is hidden. */
export function editSelectedText(): void {
  const { rightPanelOpen, requestTextFocus, setTextSheetOpen } = useEditorStore.getState()
  if (rightPanelOpen || !window.matchMedia('(max-width: 900px)').matches) requestTextFocus()
  // iPhones only open the keyboard for a field that gets the focus during the tap itself.
  else flushSync(() => setTextSheetOpen(true))
}
