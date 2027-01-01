import { useEditorStore } from '../stores/editor-store'
import { useSectionStore } from '../stores/section-store'

/** Opens a section of the properties and brings it to the top, opening the panel first where it is closed. */
export function showSection(id: string): void {
  const editor = useEditorStore.getState()
  const wasOpen = editor.rightPanelOpen
  if (!wasOpen) editor.toggleRightPanel()
  useSectionStore.getState().setOpen(id, true)
  // The section has to be drawn before it can be measured.
  requestAnimationFrame(() => {
    const section = document.querySelector<HTMLElement>(`[data-section="${id}"]`)
    const body = section?.closest<HTMLElement>('[data-sections]')
    if (!section || !body) return
    // The parts of the properties stay at the top, over what scrolls.
    const tabs = body.querySelector('nav')?.getBoundingClientRect().height ?? 0
    const top = body.scrollTop + section.getBoundingClientRect().top - body.getBoundingClientRect().top - tabs
    const calm = !wasOpen || window.matchMedia('(prefers-reduced-motion: reduce)').matches
    body.scrollTo({ top, behavior: calm ? 'auto' : 'smooth' })
  })
}

/** On a small screen the panel lies over the canvas, so it makes room for what is drawn there. */
export function showCanvas() {
  const { rightPanelOpen, toggleRightPanel } = useEditorStore.getState()
  if (window.innerWidth <= 900 && rightPanelOpen) toggleRightPanel()
}
