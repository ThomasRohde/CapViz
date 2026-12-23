import { n } from '../scene/node.js'
import type { Point } from '../scene/geometry.js'

/** A round thing that a thread should not go behind. */
export interface Stone {
  x: number
  y: number
  r: number
}
export interface Thread {
  d: string
  /** Where the thread meets the edge of its circle. */
  end: Point
}

const bezier = ([a, b, c, d]: readonly Point[], t: number): Point => {
  const s = 1 - t
  const at = (i: 0 | 1) => s * s * s * a[i] + 3 * s * s * t * b[i] + 3 * s * t * t * c[i] + t * t * t * d[i]
  return [at(0), at(1)]
}

/** How far the two ends of a curve lean to one side, the straight one first. */
const ways = [0, 34, -34, 70, -70, 110, -110].flatMap((side) =>
  [0, 40, -40, 90, -90].map((bend) => [side, bend] as const),
)

/**
 * A soft curve from `from` to a circle. It leaves in the direction `out`. Some curves are tried, and the
 * one that goes least behind other circles is the best, because a thread that goes behind a circle seems
 * to end there.
 */
export function threadTo(
  /** The way through the list, before the curve starts. */
  lead: string,
  from: Point,
  out: Point,
  goal: Stone,
  stones: readonly Stone[],
  inside: (x: number, y: number) => boolean,
): Thread {
  const [dx, dy] = [goal.x - from[0], goal.y - from[1]]
  const along = Math.max(24, Math.abs(dx * out[0] + dy * out[1]))
  const across: Point = [-out[1], out[0]]
  // Only stones near the curve can hide it.
  const [x0, x1] = [Math.min(from[0], goal.x) - 70, Math.max(from[0], goal.x) + 70],
    [y0, y1] = [Math.min(from[1], goal.y) - 70, Math.max(from[1], goal.y) + 70]
  const near = stones.filter(
    (s) => s !== goal && s.x + s.r > x0 && s.x - s.r < x1 && s.y + s.r > y0 && s.y - s.r < y1,
  )
  let best: Point[] = [],
    least = Infinity
  for (const a of [0.5, 0.25, 0.8])
    for (const b of [0.3, 0.65])
      for (const [side, bend] of ways) {
        const curve: Point[] = [
          from,
          [
            from[0] + out[0] * along * a + across[0] * bend,
            from[1] + out[1] * along * a + across[1] * bend,
          ],
          [goal.x - out[0] * along * b + across[0] * side, goal.y - out[1] * along * b + across[1] * side],
          [goal.x, goal.y],
        ]
        // A calm curve is better than a small gain.
        let cost = Math.abs(side) * 0.09 + Math.abs(bend) * 0.09 + (a === 0.5 ? 0 : 2) + (b === 0.3 ? 0 : 1)
        const steps = 22
        const step = Math.hypot(dx, dy) / steps
        for (let i = 1; i < steps && cost < least; i++) {
          const [x, y] = bezier(curve, i / steps)
          if (Math.hypot(x - goal.x, y - goal.y) < goal.r) break
          if (!inside(x, y)) cost += step * 3
          for (const s of near) if ((x - s.x) ** 2 + (y - s.y) ** 2 < s.r * s.r) cost += step
        }
        if (cost < least) {
          least = cost
          best = curve
        }
      }
  let lo = 0,
    hi = 1
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2
    const [x, y] = bezier(best, mid)
    if (Math.hypot(x - goal.x, y - goal.y) > goal.r) lo = mid
    else hi = mid
  }
  const p = best.map((q) => q.map(n).join(' '))
  return { d: lead + 'C' + p.slice(1).join(' '), end: bezier(best, hi) }
}
