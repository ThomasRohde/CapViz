import type { Node } from '../model/types.js'
import { area, centroid, superellipse } from '../scene/geometry.js'
import type { Point, Polygon } from '../scene/geometry.js'
import { divide } from '../scene/voronoi.js'
import type { Context } from './view.js'

/**
 * Divide a piece of land between domains, then groups, then capabilities.
 * The domains start round the edge in the order of the model, so each one gets a coast.
 */
export function divideLand(c: Context, clip: Polygon, value: (node: Node) => number, seed: string) {
  const out = new Map<string, Polygon>()
  const { domains, groups } = c.atlas
  const total = (nodes: readonly Node[]) => nodes.reduce((a, l) => a + value(l), 0)
  const [cx, cy] = centroid(clip)
  const rx = Math.max(...clip.map((p) => p[0])) - cx,
    ry = Math.max(...clip.map((p) => p[1])) - cy
  const sizes = domains.map((d) => total(d.leaves))
  const all = sizes.reduce((a, b) => a + b, 0)
  let angle = -Math.PI * 0.82
  const start = sizes.map((s): Point => {
    const turn = (s / all) * 2 * Math.PI
    const a = angle + turn / 2
    angle += turn
    return [cx + Math.cos(a) * rx * 0.62, cy + Math.sin(a) * ry * 0.6]
  })
  const lands = divide(clip, sizes, seed, start)
  domains.forEach((d, i) => {
    out.set(d.id, lands[i])
    const mine = groups.filter((g) => g.domain === d)
    const parts = divide(
      lands[i],
      mine.map((g) => total(g.leaves)),
      seed + d.id,
    )
    mine.forEach((g, j) => {
      out.set(g.id, parts[j])
      divide(parts[j], g.leaves.map(value), seed + g.id).forEach((p, k) => out.set(g.leaves[k].id, p))
    })
  })
  return out
}

/** The mean error of the areas, from 0 to 1. The tests use it. */
export function landError(c: Context, land: ReadonlyMap<string, Polygon>, value: (node: Node) => number) {
  const { leaves } = c.atlas
  const whole = leaves.reduce((a, l) => a + area(land.get(l.id)!), 0)
  const sum = leaves.reduce((a, l) => a + value(l), 0)
  return leaves.reduce((a, l) => a + Math.abs(area(land.get(l.id)!) / whole - value(l) / sum), 0)
}

export const island = (width: number, height: number, sideX: number, sideY: number) =>
  superellipse(width / 2, height / 2, width / 2 - sideX, height / 2 - sideY, 2.7, 84)
