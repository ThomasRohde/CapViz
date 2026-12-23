import { clamp, random, range } from './geometry.js'
import type { Point } from './geometry.js'

export interface HexMap {
  /** The distance from the centre of a cell to a corner. */
  radius: number
  /** The centre of the cell of each item. */
  centers: Point[]
  /** The six neighbours of each item, clockwise from the right, or -1. */
  near: number[][]
}

/**
 * Give each item one cell of a hexagon grid. Items of one group come together,
 * and so do the groups of one domain. The same input always gives the same map.
 */
export function hexMap(
  groupOf: readonly number[],
  domainOf: readonly number[],
  width: number,
  height: number,
): HexMap {
  const count = groupOf.length
  let cw = 0,
    cols = 1,
    rows = 1
  for (let k = 1; k <= count; k++) {
    const r = Math.ceil(count / k)
    const size = Math.min(width / (k + (r > 1 ? 0.5 : 0)), height / ((r - 1) * 0.866 + 1.1547))
    if (size > cw) {
      cw = size
      cols = k
      rows = r
    }
  }
  const dy = cw * 0.866,
    radius = cw / Math.sqrt(3)
  const w = cols * cw + (rows > 1 ? cw / 2 : 0),
    h = (rows - 1) * dy + 2 * radius
  const ox = (width - w) / 2 + cw / 2,
    oy = (height - h) / 2 + radius
  let cells = range(rows * cols).map((i) => {
    const r = Math.floor(i / cols),
      q = i % cols
    return { r, q, x: ox + q * cw + (r % 2 ? cw / 2 : 0), y: oy + r * dy }
  })
  // Remove the extra cells at the corners, so that the outline is round.
  const mx = width / 2,
    my = height / 2
  const far = (c: { x: number; y: number }) =>
    ((c.x - mx) / w) ** 2 * 1.02 + ((c.y - my) / h) ** 2 + c.x * 1e-7
  const drop = new Set([...cells].sort((a, b) => far(b) - far(a)).slice(0, cells.length - count))
  cells = cells.filter((c) => !drop.has(c))

  // Start: a sweep in the long direction, then exchange pairs until the groups are compact.
  const across = w >= h
  const order = range(count).sort((a, b) =>
    across
      ? cells[a].x - cells[b].x || cells[a].y - cells[b].y
      : cells[a].y - cells[b].y || cells[a].x - cells[b].x,
  )
  const cellOf = [...order]
  const stats = (kind: readonly number[]) => {
    const m: number[][] = []
    kind.forEach((k, i) => {
      const c = cells[cellOf[i]]
      const s = (m[k] ??= [0, 0, 0, 0])
      s[0] += c.x / cw
      s[1] += c.y / cw
      s[2] += (c.x * c.x + c.y * c.y) / cw / cw
      s[3]++
    })
    return m
  }
  const G = stats(groupOf),
    D = stats(domainOf)
  const spread = (s: number[]) => s[2] - (s[0] * s[0] + s[1] * s[1]) / s[3]
  const move = (s: number[], a: { x: number; y: number }, b: { x: number; y: number }) => {
    s[0] += (b.x - a.x) / cw
    s[1] += (b.y - a.y) / cw
    s[2] += (b.x * b.x + b.y * b.y - a.x * a.x - a.y * a.y) / cw / cw
  }
  const next = random('hex' + count + '/' + groupOf.join(''))
  const steps = count < 3 ? 0 : Math.round(clamp(count * 3600, 20000, 420000))
  let heat = 6
  const cool = (0.004 / heat) ** (1 / Math.max(1, steps))
  for (let t = 0; t < steps; t++) {
    heat *= cool
    const i = Math.floor(next() * count),
      j = Math.floor(next() * count)
    if (groupOf[i] === groupOf[j]) continue
    const a = cells[cellOf[i]],
      b = cells[cellOf[j]]
    const g1 = G[groupOf[i]],
      g2 = G[groupOf[j]],
      d1 = D[domainOf[i]],
      d2 = D[domainOf[j]]
    const same = d1 === d2
    const cost = () => 3 * (spread(g1) + spread(g2)) + (same ? 0 : 2 * (spread(d1) + spread(d2)))
    const before = cost()
    move(g1, a, b)
    move(g2, b, a)
    if (!same) {
      move(d1, a, b)
      move(d2, b, a)
    }
    const change = cost() - before
    if (change <= 0 || next() < Math.exp(-change / heat)) [cellOf[i], cellOf[j]] = [cellOf[j], cellOf[i]]
    else {
      move(g1, b, a)
      move(g2, a, b)
      if (!same) {
        move(d1, b, a)
        move(d2, a, b)
      }
    }
  }
  const at = new Map(cellOf.map((cell, item) => [cells[cell].r + ',' + cells[cell].q, item]))
  const near = cellOf.map((cell) => {
    const { r, q } = cells[cell]
    const o = r % 2
    return [
      [r, q + 1],
      [r + 1, q + o],
      [r + 1, q + o - 1],
      [r, q - 1],
      [r - 1, q + o - 1],
      [r - 1, q + o],
    ].map(([rr, qq]) => at.get(rr + ',' + qq) ?? -1)
  })
  return { radius, centers: cellOf.map((k): Point => [cells[k].x, cells[k].y]), near }
}

/** The corners of a hexagon with a point at the top. Side `k` faces neighbour `k`. */
export const hexagon = (x: number, y: number, r: number): Point[] =>
  range(6).map((k) => {
    const t = (Math.PI / 3) * k - Math.PI / 6
    return [x + r * Math.cos(t), y + r * Math.sin(t)]
  })
