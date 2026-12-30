import { useSyncExternalStore } from 'react'
import { useEditorStore } from '../stores/editor-store'

const changed = 'motionstudio:help'
function subscribe(update: () => void) {
  window.addEventListener('popstate', update)
  window.addEventListener(changed, update)
  return () => {
    window.removeEventListener('popstate', update)
    window.removeEventListener(changed, update)
  }
}

/** Keep the editor mounted so Back restores the exact project, selection and undo history. */
export function openHelp() {
  if (location.pathname === '/help') return
  useEditorStore.getState().setPlaying(false)
  history.pushState({ help: true }, '', '/help')
  window.dispatchEvent(new Event(changed))
}

export function useHelpOpen() {
  return useSyncExternalStore(subscribe, () => location.pathname === '/help')
}
