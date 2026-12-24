/** Control points of a CSS-style timing curve from (0,0) to (1,1): [x1, y1, x2, y2]. */
export type BezierCurve = [number, number, number, number]

const coordinate = (p1: number, p2: number, t: number) => {
  const inverse = 1 - t
  return 3 * inverse * inverse * t * p1 + 3 * inverse * t * t * p2 + t * t * t
}

/**
 * Evaluates cubic-bezier(x1,y1,x2,y2) at time `x`. With x1 and x2 in 0..1 the
 * curve's x is monotonic, so bisection always finds the matching parameter.
 */
export function cubicBezier([x1, y1, x2, y2]: BezierCurve, x: number): number {
  if (x <= 0) return 0
  if (x >= 1) return 1
  let low = 0
  let high = 1
  for (let step = 0; step < 30; step += 1) {
    const middle = (low + high) / 2
    if (coordinate(x1, x2, middle) < x) low = middle
    else high = middle
  }
  return coordinate(y1, y2, (low + high) / 2)
}
