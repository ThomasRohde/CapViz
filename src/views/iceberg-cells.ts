import { area, centroid, clipHalf, sum } from '../scene/geometry.js'
import type { Point, Polygon } from '../scene/geometry.js'

interface Neighbour {
  j: number
  /** The square of the distance. */
  d: number
}
/** For each site, the other sites from near to far. */
const neighbours = (sites: readonly Point[]): Neighbour[][] =>
  sites.map(([x, y], i) =>
    sites
      .map(([u, v], j) => ({ j, d: (u - x) ** 2 + (v - y) ** 2 }))
      .filter((s) => s.j !== i)
      .sort((a, b) => a.d - b.d),
  )

/**
 * The cell of each site: the points that are nearest to it, less its weight. A neighbour that is too
 * far away to cut a cell costs only one comparison, so this stays fast for a long list.
 */
function cellsOf(
  clip: Polygon,
  sites: readonly Point[],
  weights: readonly number[],
  near: readonly Neighbour[][],
): Polygon[] {
  return sites.map(([x, y], i) => {
    let p = clip
    let reach = Infinity
    for (const { j, d } of near[i]) {
      if (!p.length) break
      // The distance to the border with this neighbour is border / 2 / sqrt(d).
      const border = d + weights[i] - weights[j]
      if (border > 0 && border * border > 4 * d * reach) continue
      const [u, v] = sites[j]
      p = clipHalf(p, 2 * (u - x), 2 * (v - y), u * u + v * v - x * x - y * y + weights[i] - weights[j])
      reach = 0
      for (const [a, b] of p) reach = Math.max(reach, (a - x) ** 2 + (b - y) ** 2)
    }
    return p
  })
}

const sizeOf = (p: Polygon) => (p.length > 2 ? area(p) : 0)

/** No weight may reach the next site, because then that site loses its cell. */
const limit = (weights: number[], near: readonly Neighbour[][]) =>
  weights.forEach((w, i) => {
    const most = near[i].reduce((m, { j, d }) => Math.min(m, d + weights[j]), Infinity)
    weights[i] = Math.min(w, Math.max(1e-3, most * 0.96))
  })

/**
 * Divide a shape into pieces with areas in proportion to `values`. First the sites move to the middle
 * of their pieces, which gives pieces of a good form. Then the sites stay, and only the weights
 * change, until each area is right.
 */
export function split(clip: Polygon, values: readonly number[], start: readonly Point[]): Polygon[] {
  if (values.length < 2) return [clip]
  // A piece that is too small to have an area stays a point, so that each capability has a place.
  const point = ([x, y]: Point): Polygon => [
    [x - 0.5, y + 0.3],
    [x + 0.5, y + 0.3],
    [x, y - 0.5],
  ]
  if (sizeOf(clip) < 2) return start.map(point)
  const unit = area(clip) / sum(values)
  const goal = values.map((v) => v * unit)
  let sites: Point[] = start.map((p): Point => [...p])
  const weights = goal.map((g) => g / 13)
  let near = neighbours(sites)
  for (let t = 0; t < 32; t++) {
    const now = cellsOf(clip, sites, weights, near)
    now.forEach((p, i) => {
      const k = Math.max(0.7, Math.min(1.5, goal[i] / (sizeOf(p) || goal[i] * 0.2)))
      weights[i] = Math.max(1e-3, weights[i] + ((k - 1) * goal[i]) / 5)
    })
    sites = sites.map((s, i) => (sizeOf(now[i]) ? centroid(now[i]) : s))
    near = neighbours(sites)
    limit(weights, near)
  }
  let best: Polygon[] = [],
    error = Infinity
  for (let t = 0; t < 60; t++) {
    const now = cellsOf(clip, sites, weights, near)
    const worst = Math.max(...now.map((p, i) => Math.abs(sizeOf(p) / goal[i] - 1)))
    if (worst < error) {
      error = worst
      best = now
    }
    if (worst < 0.02) break
    now.forEach((p, i) => {
      const a = sizeOf(p)
      // A site without a cell gets the weight at which its cell appears.
      weights[i] = a
        ? weights[i] + (goal[i] - a) * 0.55
        : Math.max(...near[i].map(({ j, d }) => weights[j] - d)) + goal[i] / 6
    })
  }
  return sites.map((s, i) => (sizeOf(best[i] ?? []) ? best[i] : point(s)))
}
