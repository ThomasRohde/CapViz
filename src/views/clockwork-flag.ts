import { clamp, draw as outline } from '../scene/geometry.js'
import type { Point } from '../scene/geometry.js'
import { g, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { orange } from './clockwork-case.js'
import type { Metal } from './clockwork-case.js'
import { insideFrame } from './clockwork-gears.js'
import type { Disc, Frame } from './clockwork-gears.js'
import type { Context } from './view.js'

/** A place from which a small line goes to a plate. */
export interface Root extends Disc {
  /** The direction in which the search starts. */
  away: number
}

/**
 * A small plate that says what a cut gives, at the nearest free place. In a small space it lies on some
 * teeth, or says less.
 */
export function flagAt(
  c: Context,
  roots: readonly Root[],
  words: readonly string[],
  colour: Metal,
  discs: readonly Disc[],
  frame: Frame,
  most = 190,
): Mark | undefined {
  const size = c.width < 1000 ? 10.5 : 13
  const thin = discs.map((d) => ({ ...d, r: d.r * 0.86 }))
  for (const lines of [words.filter(Boolean), words.slice(0, 1)]) {
    const w = Math.max(...lines.map((l, i) => c.text.width(l, size, i ? 500 : 700))) + 14,
      h = lines.length * size * 1.16 + 8
    for (const own of [discs, thin]) {
      let best: { root: Root; at: Spot } | undefined
      for (const root of roots) {
        const at = spotFor(root, w, h, own, frame, best ? best.at.far : most)
        if (at) best = { root, at }
      }
      if (best) return plate(c, best.root, best.at, lines, w, h, size, colour)
    }
  }
  return undefined
}

interface Spot {
  x: number
  y: number
  far: number
  turn: number
}
/** The nearest free place for a box of this size. */
function spotFor(
  from: Root,
  w: number,
  h: number,
  discs: readonly Disc[],
  frame: Frame,
  most: number,
): Spot | undefined {
  const spread = from.r ? Math.PI : 1.1
  const free = (x: number, y: number) => {
    for (const d of discs) {
      const dx = Math.max(0, Math.abs(d.x - x) - w / 2),
        dy = Math.max(0, Math.abs(d.y - y) - h / 2)
      if (dx * dx + dy * dy <= (d.r + 3) ** 2) return false
    }
    for (const i of [-w / 2, w / 2])
      for (const j of [-h / 2, h / 2]) if (!insideFrame(frame, x + i, y + j, 4)) return false
    return true
  }
  /** The line to the plate must not go through a gear. */
  const clear = (ux: number, uy: number, far: number) => {
    if (far < 14) return true
    for (let i = 0; i < 12; i++) {
      const t = 12 + ((far - 12) * i) / 11
      const x = from.x + ux * t,
        y = from.y + uy * t
      for (const d of discs) if ((x - d.x) ** 2 + (y - d.y) ** 2 <= Math.max(0, d.r - 9) ** 2) return false
    }
    return true
  }
  for (let far = from.r + 8; far < most; far += 5)
    for (let by = 0; by <= spread; by += 0.12)
      for (const turn of by ? [from.away + by, from.away - by] : [from.away]) {
        const ux = Math.cos(turn),
          uy = Math.sin(turn)
        // The distance to the edge of the plate, and then to its middle.
        const half = Math.min(w / 2 / Math.max(1e-6, Math.abs(ux)), h / 2 / Math.max(1e-6, Math.abs(uy)))
        const x = from.x + ux * (far + half),
          y = from.y + uy * (far + half)
        if (free(x, y) && clear(ux, uy, far)) return { x, y, far, turn }
      }
  return undefined
}

function plate(
  c: Context,
  root: Root,
  { x, y, far, turn }: Spot,
  lines: readonly string[],
  w: number,
  h: number,
  size: number,
  colour: Metal,
): Mark {
  const at = (t: number): Point => [root.x + Math.cos(turn) * t, root.y + Math.sin(turn) * t]
  const way = outline([at(root.r), at(far + 2)], false)
  return g(
    {},
    path(way, { stroke: colour.deep, 'stroke-width': 5.6 }),
    path(way, { stroke: orange, 'stroke-width': 2.8 }),
    rect(x - w / 2, y - h / 2, w, h, { rx: 4, fill: orange, stroke: colour.deep, 'stroke-width': 1.5 }),
    lines.map((l, i) =>
      c.label(x, y - h / 2 + 4 + size * (0.9 + 1.16 * i), l, size, {
        'text-anchor': 'middle',
        'font-weight': i ? 500 : 700,
        fill: '#FFFFFF',
      }),
    ),
  )
}
