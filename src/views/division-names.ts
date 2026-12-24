import { overlap } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import type { Organelle } from './division-layout.js'
import type { Context } from './view.js'

/** A name that stands beside its circle, because the circle is too small for it. */
export interface Beside {
  lines: string[]
  size: number
  leading: number
  /** The middle of the text. */
  at: Point
}

interface Ball {
  x: number
  y: number
  r: number
}
const touch = (b: Ball, t: Box, gap: number) => {
  const x = Math.max(t.x, Math.min(b.x, t.x + t.width)) - b.x,
    y = Math.max(t.y, Math.min(b.y, t.y + t.height)) - b.y
  return x * x + y * y < (b.r + gap) ** 2
}

/**
 * The names of the circles that have none, as many as the free room permits. `list` has the most
 * important ones first.
 */
export function beside(
  c: Context,
  list: readonly Organelle[],
  nameOf: (b: Organelle) => string,
  dot: (b: Organelle) => Point,
  /** All that a name cannot cover. */
  balls: readonly Ball[],
  boxes: readonly Box[],
  inside: (x: number, y: number) => boolean,
): Map<Organelle, Beside> {
  const size = c.width < 1000 ? 8.5 : 10
  const leading = size * 1.04
  const out = new Map<Organelle, Beside>()
  const taken = [...boxes]
  for (const b of list) {
    const [x, y] = dot(b)
    const name = nameOf(b)
    for (const lines of [[name], c.text.wrap(name, size, 62, 600)]) {
      if (lines.length > 3) continue
      const w = Math.max(...lines.map((l) => c.text.width(l, size, 600))),
        h = lines.length * leading
      const [dx, dy] = [b.r + 3 + w / 2, b.r + 2 + h / 2]
      const spots: Point[] = [
        [x, y + dy],
        [x + dx, y],
        [x, y - dy],
        [x - dx, y],
      ]
      const at = spots.find(([u, v]) => {
        const box = { x: u - w / 2, y: v - h / 2, width: w, height: h }
        return (
          [0, w / 2, w].every((i) => inside(box.x + i, box.y) && inside(box.x + i, box.y + h)) &&
          !taken.some((t) => overlap(t, box, 2)) &&
          !balls.some((q) => touch(q, box, 1))
        )
      })
      if (!at) continue
      taken.push({ x: at[0] - w / 2, y: at[1] - h / 2, width: w, height: h })
      out.set(b, { lines, size, leading, at })
      break
    }
  }
  return out
}
