import { area, centroid, clipHalf, random, spanAt, sum } from './geometry.js'
import type { Point, Polygon } from './geometry.js'

/** The power diagram: each site gets the points that are nearest to it, less its weight. */
function cells(clip: Polygon, sites: readonly Point[], weights: readonly number[]): Polygon[] {
  return sites.map(([x, y], i) => {
    let p = clip
    for (let j = 0; j < sites.length && p.length; j++) {
      if (j === i) continue
      const [u, v] = sites[j]
      p = clipHalf(p, 2 * (u - x), 2 * (v - y), u * u + v * v - x * x - y * y + weights[i] - weights[j])
    }
    return p
  })
}

const inside = (p: Polygon, [x, y]: Point) => {
  let odd = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++)
    if (
      p[i][1] > y !== p[j][1] > y &&
      x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]
    )
      odd = !odd
  return odd
}

/** The time of a division grows with the third power of its cells, so more cells than this get two steps. */
const together = 60

/** Divide the land between bundles of values that stand side by side, and then each bundle between its values. */
function inTwoSteps(clip: Polygon, values: readonly number[], seed: string, start?: readonly Point[]) {
  const count = Math.min(together, Math.ceil(Math.sqrt(values.length)))
  const cuts = Array.from({ length: count + 1 }, (_, i) => Math.round((i * values.length) / count))
  const parts = cuts.slice(1).map((to, i) => ({
    own: values.slice(cuts[i], to),
    at: start?.slice(cuts[i], to),
  }))
  const lands = divide(
    clip,
    parts.map((p) => sum(p.own)),
    seed,
    start &&
      parts.map(({ at }): Point => [0, 1].map((k) => sum(at!.map((q) => q[k])) / at!.length) as Point),
  )
  return parts.flatMap((p, i) => divide(lands[i], p.own, seed + i))
}

/**
 * Divide a convex polygon into cells with areas in proportion to `values`.
 * Sites move to the centre of their cell, and weights change until the areas agree.
 */
export function divide(
  clip: Polygon,
  values: readonly number[],
  seed: string,
  start?: readonly Point[],
): Polygon[] {
  const n = values.length
  if (n === 1) return [clip]
  if (n > together) return inTwoSteps(clip, values, seed, start)
  const total = area(clip)
  const all = sum(values)
  const goal = values.map((v) => Math.max(v / all, 1e-4) * total)
  const next = random(seed)
  const xs = clip.map((p) => p[0]),
    ys = clip.map((p) => p[1])
  const x0 = Math.min(...xs),
    y0 = Math.min(...ys),
    w = Math.max(...xs) - x0,
    h = Math.max(...ys) - y0
  let sites: Point[] =
    start?.map((p): Point => [...p]) ??
    values.map(() => {
      for (let i = 0; i < 60; i++) {
        const p: Point = [x0 + next() * w, y0 + next() * h]
        if (inside(clip, p)) return p
      }
      return centroid(clip)
    })
  let weights = goal.map((g) => g / Math.PI / 4)
  let best: Polygon[] = [],
    error = Infinity
  for (let t = 0; t < 160; t++) {
    let now = cells(clip, sites, weights)
    // A site without a cell gets a new start near the largest error.
    const areas = now.map((p) => (p.length > 2 ? area(p) : 0))
    const e = sum(areas.map((a, i) => Math.abs(a - goal[i]))) / total / 2
    if (e < error && areas.every((a) => a > 0)) {
      error = e
      best = now
    }
    if (e < 0.004) break
    sites = sites.map((s, i) => (now[i].length > 2 ? centroid(now[i]) : s))
    limit(sites, weights)
    now = cells(clip, sites, weights)
    weights = weights.map((v, i) => {
      const a = now[i].length > 2 ? area(now[i]) : goal[i] * 0.2
      const k = Math.max(0.7, Math.min(1.5, goal[i] / a))
      // The change is a radius, so that a small cell next to a large one also moves.
      return Math.max(1e-3, v + ((k - 1) * goal[i]) / Math.PI / (t < 60 ? 1.6 : 3))
    })
    limit(sites, weights)
  }
  return best.length
    ? best
    : cells(
        clip,
        sites,
        weights.map(() => 0),
      )
}

/** A weight must not reach the next site, because then that site loses its cell. */
function limit(sites: readonly Point[], weights: number[]) {
  for (let i = 0; i < sites.length; i++) {
    let near = Infinity
    for (let j = 0; j < sites.length; j++)
      if (j !== i)
        near = Math.min(
          near,
          (sites[i][0] - sites[j][0]) ** 2 + (sites[i][1] - sites[j][1]) ** 2 + weights[j],
        )
    weights[i] = Math.min(weights[i], Math.max(1e-3, near * 0.96))
  }
}

/** The largest text box in a polygon, near its centre. */
export function boxIn(p: Polygon, width: number, height: number, tries = 5): Point | undefined {
  const [cx, cy] = centroid(p)
  let found: Point | undefined,
    far = Infinity
  for (let k = -tries; k <= tries; k++) {
    const y = cy + (k * height) / 3
    const a = spanAt(p, y - height / 2),
      b = spanAt(p, y + height / 2),
      m = spanAt(p, y)
    const lo = Math.max(a[0], b[0], m[0]),
      hi = Math.min(a[1], b[1], m[1])
    if (!(hi - lo >= width)) continue
    const x = Math.max(lo + width / 2, Math.min(hi - width / 2, cx))
    const d = Math.hypot(x - cx, y - cy)
    if (d < far) {
      far = d
      found = [x, y]
    }
  }
  return found
}
