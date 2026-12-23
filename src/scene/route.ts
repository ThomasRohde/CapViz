import type { Box, Point } from './geometry.js'

/**
 * Find a way with right angles from one box to another, round all other boxes.
 * It is a search on a grid, where a turn and a place that is in use cost more.
 */
export function route(
  width: number,
  height: number,
  from: Box,
  to: Box,
  walls: readonly Box[],
  soft: readonly Box[],
  cell = 5,
): Point[] {
  const nx = Math.ceil(width / cell) + 1,
    ny = Math.ceil(height / cell) + 1
  const price = new Float32Array(nx * ny).fill(1)
  const paint = (b: Box, v: number, grow: number) => {
    const x0 = Math.max(0, Math.ceil((b.x - grow) / cell)),
      x1 = Math.min(nx - 1, Math.floor((b.x + b.width + grow) / cell))
    const y0 = Math.max(0, Math.ceil((b.y - grow) / cell)),
      y1 = Math.min(ny - 1, Math.floor((b.y + b.height + grow) / cell))
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) price[y * nx + x] = Math.max(price[y * nx + x], v)
  }
  for (const b of soft) paint(b, 7, 0)
  for (const b of walls) if (b !== from && b !== to) paint(b, 60, -1)
  const inside = (b: Box, x: number, y: number) =>
    x * cell >= b.x && x * cell <= b.x + b.width && y * cell >= b.y && y * cell <= b.y + b.height
  const start =
    Math.round((from.y + from.height / 2) / cell) * nx + Math.round((from.x + from.width / 2) / cell)
  const cost = new Float32Array(nx * ny * 2).fill(Infinity)
  const back = new Int32Array(nx * ny * 2).fill(-1)
  // Buckets are enough, because each price is a small whole number.
  const queue: number[][] = [[start * 2, start * 2 + 1]]
  cost[start * 2] = cost[start * 2 + 1] = 0
  let goal = -1
  for (let c = 0; c < queue.length && goal < 0; c++) {
    const list = queue[c]
    if (!list) continue
    for (let q = 0; q < list.length; q++) {
      const s = list[q]
      if (cost[s] < c) continue
      const at = s >> 1,
        way = s & 1
      const x = at % nx,
        y = (at - x) / nx
      if (inside(to, x, y)) {
        goal = s
        break
      }
      for (const [dx, dy, w] of [
        [1, 0, 0],
        [-1, 0, 0],
        [0, 1, 1],
        [0, -1, 1],
      ]) {
        const u = x + dx,
          v = y + dy
        if (u < 0 || v < 0 || u >= nx || v >= ny) continue
        const own = inside(from, u, v) || inside(to, u, v)
        const next = c + (own ? 1 : price[v * nx + u]) + (w === way ? 0 : 9)
        const t = (v * nx + u) * 2 + w
        if (next < cost[t]) {
          cost[t] = next
          back[t] = s
          ;(queue[next] ??= []).push(t)
        }
      }
    }
  }
  if (goal < 0) return []
  const pts: Point[] = []
  for (let s = goal; s >= 0; s = back[s]) {
    const at = s >> 1
    pts.unshift([(at % nx) * cell, Math.floor(at / nx) * cell])
  }
  // Keep the corners only, and begin at the edge of the first box.
  const line = pts.filter((p, i) => {
    const a = pts[i - 1],
      b = pts[i + 1]
    return !a || !b || (b[0] - p[0]) * (p[1] - a[1]) !== (p[0] - a[0]) * (b[1] - p[1])
  })
  if (line.length > 1) {
    line[0] = leave(from, line[0], line[1])
    line[line.length - 1] = leave(to, line[line.length - 1], line[line.length - 2])
  }
  return line
}
function leave(b: Box, a: Point, next: Point): Point {
  if (a[0] === next[0]) return [a[0], next[1] > a[1] ? b.y + b.height : b.y]
  return [next[0] > a[0] ? b.x + b.width : b.x, a[1]]
}
