/** Plays a preview while the pointer or focus is on its button. Fingers can't hover, so on touch screens it plays while it is in view. */
export function playWhilePointedAt(trigger: HTMLElement, play: () => void, stop: () => void): () => void {
  if (window.matchMedia?.('(hover: none)').matches && typeof IntersectionObserver !== 'undefined') {
    const observer = new IntersectionObserver(([entry]) => (entry.isIntersecting ? play() : stop()), { threshold: 0.6 })
    observer.observe(trigger)
    return () => observer.disconnect()
  }
  const events = [['pointerenter', play], ['focus', play], ['pointerleave', stop], ['blur', stop]] as const
  for (const [name, handler] of events) trigger.addEventListener(name, handler)
  return () => {
    for (const [name, handler] of events) trigger.removeEventListener(name, handler)
  }
}
