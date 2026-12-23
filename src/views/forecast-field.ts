import { clamp } from '../scene/geometry.js'
import type { Box, Point, Polygon } from '../scene/geometry.js'

/** A place on the map with one pressure: the sign of a group and its name. */
export interface Place extends Box {
  value: number
}
export interface Ring {
  level: number
  rings: Polygon[]
}

/**
 * A pressure that is almost on a line moves a little away from it, on its own side. So the line has some
 * distance from the group.
 */
const clear = (v: number) => {
  const line = Math.round(v / 5) * 5
  return Math.abs(v - line) < 1.4 ? line + (v < line ? -1.4 : 1.4) : v
}
/** Take out the small steps of the grid. */
const soft = (ring: Polygon) => {
  let p = ring
  for (let t = 0; t < 2; t++)
    p = p.map((b, i): Point => {
      const a = p[(i || p.length) - 1],
        d = p[(i + 1) % p.length]
      return [(a[0] + 2 * b[0] + d[0]) / 4, (a[1] + 2 * b[1] + d[1]) / 4]
    })
  return p
}

/** The pressure on a grid. The first and the last row and column are outside the map. */
interface Grid {
  field: Float64Array
  nx: number
  ny: number
  size: number
  x0: number
  y0: number
}

/**
 * The pressure between the groups. It has the exact value on the full place of each group, and between
 * two places it goes from one value to the other without a peak or a hole of its own. So a line of equal
 * pressure never crosses a group, and each storm is inside its line. Far from all groups, the pressure
 * goes back to `base`. The result of a coarse grid is a good start for a fine one.
 */
function solve(
  places: readonly Place[],
  base: number,
  map: Box,
  space: number,
  size: number,
  coarse?: Grid,
) {
  const nx = Math.ceil(map.width / size) + 3,
    ny = Math.ceil(map.height / size) + 3
  const x0 = map.x - size,
    y0 = map.y - size
  const field = new Float64Array(nx * ny).fill(base)
  if (coarse)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) field[j * nx + i] = read(coarse, x0 + i * size, y0 + j * size)
  const free = new Uint8Array(nx * ny).fill(1)
  // Each place is an oval round its box, so that the lines have no corners. A cell belongs to the nearest one.
  const near = new Float64Array(nx * ny).fill(1)
  for (const p of places) {
    const [cx, cy] = [p.x + p.width / 2, p.y + p.height / 2]
    const [a, b] = [p.width * 0.56 + size, p.height * 0.58 + size]
    const value = clear(p.value)
    const right = Math.min(nx - 2, Math.ceil((cx + a - x0) / size)),
      low = Math.min(ny - 2, Math.ceil((cy + b - y0) / size))
    for (let j = Math.max(1, Math.floor((cy - b - y0) / size)); j <= low; j++)
      for (let i = Math.max(1, Math.floor((cx - a - x0) / size)); i <= right; i++) {
        const u = Math.abs(x0 + i * size - cx) / a,
          v = Math.abs(y0 + j * size - cy) / b
        const far = u ** 2.7 + v ** 2.7
        const k = j * nx + i
        if (far > near[k]) continue
        near[k] = far
        free[k] = 0
        field[k] = value
      }
  }
  // Each free cell becomes the mean of its neighbours, with a light pull to the base.
  const pull = (size / (space * 1.15)) ** 2
  const part = 1 / (4 + pull),
    home = pull * base
  const speed = coarse ? 1.7 : 1.88
  const open: number[] = []
  for (let j = 1; j < ny - 1; j++)
    for (let i = 1; i < nx - 1; i++) if (free[j * nx + i]) open.push(j * nx + i)
  const cells = Int32Array.from(open),
    last = cells.length - 1
  for (let t = 0; t < (coarse ? 28 : 70); t++) {
    // The outer row and column have the values of their neighbours but one.
    for (let i = 0; i < nx; i++) {
      field[i] = field[2 * nx + i]
      field[(ny - 1) * nx + i] = field[(ny - 3) * nx + i]
    }
    for (let j = 0; j < ny; j++) {
      field[j * nx] = field[j * nx + 2]
      field[j * nx + nx - 1] = field[j * nx + nx - 3]
    }
    for (let q = 0; q <= last; q++) {
      const k = cells[t % 2 ? last - q : q]
      const around = field[k - 1] + field[k + 1] + field[k - nx] + field[k + nx]
      field[k] += speed * ((around + home) * part - field[k])
    }
  }
  return { field, nx, ny, size, x0, y0 }
}

/** The value of a grid between its points. */
function read({ field, nx, ny, size, x0, y0 }: Grid, x: number, y: number) {
  const u = clamp((x - x0) / size, 0, nx - 1.001),
    v = clamp((y - y0) / size, 0, ny - 1.001)
  const i = Math.floor(u),
    j = Math.floor(v)
  const k = j * nx + i,
    s = u - i,
    t = v - j
  return (
    (field[k] * (1 - s) + field[k + 1] * s) * (1 - t) +
    (field[k + nx] * (1 - s) + field[k + nx + 1] * s) * t
  )
}

/** The lines of equal pressure for some levels. A line goes round each area below its level. */
export function isobars(
  places: readonly Place[],
  base: number,
  map: Box,
  space: number,
  levels: readonly number[],
): Ring[] {
  const size = clamp(space / 24, 6, 9)
  const coarse = solve(places, base, map, space, size * 2.4)
  const { nx, ny, x0, y0, ...fine } = solve(places, base, map, space, size, coarse)
  let { field } = fine
  // A little softer, so that the lines have no steps from the grid.
  for (let t = 0; t < 2; t++) {
    const old = field
    field = old.slice()
    for (let j = 2; j < ny - 2; j++)
      for (let i = 2; i < nx - 2; i++) {
        const k = j * nx + i
        field[k] = old[k] * 0.4 + (old[k - 1] + old[k + 1] + old[k - nx] + old[k + nx]) * 0.15
      }
  }
  return outlines(field, nx, ny, levels).map((rings, i) => ({
    level: levels[i],
    rings: rings.map((ring) => soft(ring).map((p): Point => [x0 + p[0] * size, y0 + p[1] * size])),
  }))
}

/**
 * Marching squares for all levels at the same time. It goes through the grid one time and keeps the few
 * cells that each line crosses. The outer row and column are above each level, so all outlines are closed.
 */
function outlines(field: Float64Array, nx: number, ny: number, levels: readonly number[]): Polygon[][] {
  for (let i = 0; i < nx; i++) field[i] = field[(ny - 1) * nx + i] = Infinity
  for (let j = 0; j < ny; j++) field[j * nx] = field[j * nx + nx - 1] = Infinity
  const crossed = levels.map((): number[] => [])
  for (let j = 0; j < ny - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const k = j * nx + i
      const a = field[k],
        b = field[k + 1],
        c = field[k + nx + 1],
        d = field[k + nx]
      const low = Math.min(a, b, c, d),
        high = Math.max(a, b, c, d)
      if (low === high) continue
      for (let q = 0; q < levels.length; q++) if (low <= levels[q] && high > levels[q]) crossed[q].push(k)
    }
  return crossed.map((cells, q) => rings(field, nx, cells, levels[q]))
}

/** The four sides of a cell. */
const top = 0,
  right = 1,
  bottom = 2,
  left = 3
/** For each kind of cell, the sides where a line starts and ends. The low side is always on the right. */
const turns: readonly (readonly number[])[] = [
  [],
  [left, bottom],
  [bottom, right],
  [left, right],
  [right, top],
  [left, top, right, bottom],
  [bottom, top],
  [left, top],
  [top, left],
  [top, bottom],
  [top, right, bottom, left],
  [top, right],
  [right, left],
  [right, bottom],
  [bottom, left],
  [],
]

function rings(field: Float64Array, nx: number, cells: readonly number[], level: number): Polygon[] {
  const next = new Map<number, { key: number; p: Point }>()
  const low = (k: number) => field[k] <= level
  /** The point where the line crosses one side. Both cells of a side give it the same key. */
  const cross = (k: number, side: number) => {
    const a = side === right ? k + 1 : side === bottom ? k + nx : k
    const flat = side === top || side === bottom
    const u = field[a],
      v = field[flat ? a + 1 : a + nx]
    const t = u === Infinity ? 0.98 : v === Infinity ? 0.02 : (level - u) / (v - u)
    const x = a % nx,
      y = Math.floor(a / nx)
    return { key: a * 2 + (flat ? 0 : 1), p: (flat ? [x + t, y] : [x, y + t]) as Point }
  }
  for (const k of cells) {
    const kind = (low(k) ? 8 : 0) | (low(k + 1) ? 4 : 0) | (low(k + nx + 1) ? 2 : 0) | (low(k + nx) ? 1 : 0)
    const way = turns[kind]
    for (let i = 0; i < way.length; i += 2) next.set(cross(k, way[i]).key, cross(k, way[i + 1]))
  }
  const out: Polygon[] = []
  while (next.size) {
    const [start] = next.keys()
    const ring: Polygon = []
    let key = start
    for (;;) {
      const e = next.get(key)
      if (!e) break
      next.delete(key)
      ring.push(e.p)
      key = e.key
    }
    if (ring.length > 2) out.push(ring)
  }
  return out
}
