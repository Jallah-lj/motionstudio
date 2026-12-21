/**
 * Snapping for dragged objects. Compares the moving box's left/centre/right
 * (and top/middle/bottom) edges against the same edges of target boxes and
 * returns the smallest correction within `threshold` on each axis.
 */
export interface Box {
  x: number
  y: number
  width: number
  height: number
}

export interface SnapGuide {
  orientation: 'vertical' | 'horizontal'
  /** x for vertical guides, y for horizontal ones */
  position: number
  start: number
  end: number
}

export interface SnapResult {
  dx: number
  dy: number
  guides: SnapGuide[]
}

const edgesX = (box: Box) => [box.x, box.x + box.width / 2, box.x + box.width]
const edgesY = (box: Box) => [box.y, box.y + box.height / 2, box.y + box.height]

interface AxisMatch {
  delta: number
  position: number
  target: Box
}

function bestMatch(moving: number[], targets: readonly Box[], edges: (box: Box) => number[], threshold: number): AxisMatch | null {
  let best: AxisMatch | null = null
  for (const target of targets) {
    for (const targetEdge of edges(target)) {
      for (const movingEdge of moving) {
        const delta = targetEdge - movingEdge
        if (Math.abs(delta) <= threshold && (!best || Math.abs(delta) < Math.abs(best.delta))) {
          best = { delta, position: targetEdge, target }
        }
      }
    }
  }
  return best
}

export function computeSnap(moving: Box, targets: readonly Box[], threshold: number): SnapResult {
  const matchX = bestMatch(edgesX(moving), targets, edgesX, threshold)
  const matchY = bestMatch(edgesY(moving), targets, edgesY, threshold)
  const dx = matchX?.delta ?? 0
  const dy = matchY?.delta ?? 0
  const snapped = { ...moving, x: moving.x + dx, y: moving.y + dy }
  const guides: SnapGuide[] = []
  if (matchX) {
    guides.push({
      orientation: 'vertical',
      position: matchX.position,
      start: Math.min(snapped.y, matchX.target.y),
      end: Math.max(snapped.y + snapped.height, matchX.target.y + matchX.target.height),
    })
  }
  if (matchY) {
    guides.push({
      orientation: 'horizontal',
      position: matchY.position,
      start: Math.min(snapped.x, matchY.target.x),
      end: Math.max(snapped.x + snapped.width, matchY.target.x + matchY.target.width),
    })
  }
  return { dx, dy, guides }
}
