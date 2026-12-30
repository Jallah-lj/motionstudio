/** Share one frame budget between visible thumbnails. A slow effect may take
 * a whole tick, so rotate the queue rather than starving cards near the end. */
export type PreviewMode = 'ambient' | 'focused' | 'paused'
interface Player {
  draw: (elapsed: number) => void
  focused: boolean
  last: number
}

const players = new Set<Player>()
let request = 0
let subscriptions = 0
function tick(now: number) {
  request = 0
  const start = performance.now()
  const queue = [...players].sort((a, b) => Number(b.focused) - Number(a.focused) || a.last - b.last)
  for (const player of queue) {
    const elapsed = now - player.last
    if (elapsed < (player.focused ? 32 : 75)) continue
    player.last = now
    player.draw(Math.min(180, elapsed))
    if (performance.now() - start > 9) break
  }
  if (players.size) request = requestAnimationFrame(tick)
}

function visibility() {
  if (document.hidden || !players.size) {
    cancelAnimationFrame(request)
    request = 0
  } else if (!request) {
    for (const player of players) player.last = performance.now()
    request = requestAnimationFrame(tick)
  }
}

export function playPreview(element: Element, focused: boolean, draw: Player['draw']) {
  const player = { draw, focused, last: 0 }
  const observer = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting && entry.intersectionRatio >= 0.08) {
      player.last = performance.now()
      players.add(player)
    } else players.delete(player)
    visibility()
  }, { threshold: 0.08 })
  observer.observe(element)
  if (++subscriptions === 1) document.addEventListener('visibilitychange', visibility)
  return () => {
    observer.disconnect()
    players.delete(player)
    visibility()
    if (--subscriptions === 0) document.removeEventListener('visibilitychange', visibility)
  }
}
