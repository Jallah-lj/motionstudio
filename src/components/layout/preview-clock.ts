/** Share one frame budget between visible thumbnails. A slow effect may take
 * a whole tick, so rotate the queue rather than starving cards near the end. */
export type PreviewMode = 'ambient' | 'focused' | 'paused'
interface Player {
  draw: (elapsed: number) => void
  focused: boolean
  last: number
  /** Milliseconds its last picture took. */
  cost: number
}

/** Without a graphics card a picture can take a second. Such a preview rests in between, so that the page still answers. */
const REST = 5
/** From here on a picture that moves by itself is not worth it: it stands still until it is pointed at. */
const TOO_SLOW = 250

const players = new Set<Player>()
let request = 0
let subscriptions = 0
function tick(now: number) {
  request = 0
  const start = performance.now()
  const queue = [...players].sort((a, b) => Number(b.focused) - Number(a.focused) || a.last - b.last)
  for (const player of queue) {
    const elapsed = now - player.last
    if (player.cost > (player.focused ? 2 * TOO_SLOW : TOO_SLOW)) continue
    if (elapsed < Math.max(player.focused ? 32 : 75, player.cost > 50 ? player.cost * REST : 0)) continue
    player.last = now
    const began = performance.now()
    player.draw(Math.min(180, elapsed))
    player.cost = performance.now() - began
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
  const player = { draw, focused, last: 0, cost: 0 }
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
