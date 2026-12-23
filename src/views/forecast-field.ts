import { outlines } from '../scene/contour.js'
import { clamp } from '../scene/geometry.js'
import type { Box, Point, Polygon } from '../scene/geometry.js'

/** A place on the map with one pressure: the sign of a group and its name. */
export interface Place extends Box {
  value: number
}
export interface Field {
  /** The outlines of the area below a level. */
  below: (level: number) => Polygon[]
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

/**
 * The pressure between the groups. It has the exact value on the full place of each group, and between
 * two places it goes from one value to the other without a peak or a hole of its own. So a line of equal
 * pressure never crosses a group, and each storm is inside its line. Far from all groups, the pressure
 * goes back to `base`.
 */
export function makeField(places: readonly Place[], base: number, map: Box, space: number): Field {
  const grid = clamp(space / 24, 5, 9)
  const nx = Math.ceil(map.width / grid) + 1,
    ny = Math.ceil(map.height / grid) + 1
  const field = new Float64Array(nx * ny).fill(base)
  const free = new Uint8Array(nx * ny).fill(1)
  // Each place is an oval round its box, so that the lines have no corners. A cell belongs to the nearest one.
  const near = new Float64Array(nx * ny).fill(1)
  for (const p of places) {
    const [cx, cy] = [p.x + p.width / 2, p.y + p.height / 2]
    const [a, b] = [p.width * 0.56 + grid, p.height * 0.58 + grid]
    const [i0, i1] = [(cx - a - map.x) / grid, (cx + a - map.x) / grid]
    const [j0, j1] = [(cy - b - map.y) / grid, (cy + b - map.y) / grid]
    for (let j = Math.max(0, Math.floor(j0)); j <= Math.min(ny - 1, Math.ceil(j1)); j++)
      for (let i = Math.max(0, Math.floor(i0)); i <= Math.min(nx - 1, Math.ceil(i1)); i++) {
        const u = Math.abs(map.x + i * grid - cx) / a,
          v = Math.abs(map.y + j * grid - cy) / b
        const far = u ** 2.7 + v ** 2.7
        if (far > near[j * nx + i]) continue
        near[j * nx + i] = far
        free[j * nx + i] = 0
        field[j * nx + i] = clear(p.value)
      }
  }
  // Each free cell becomes the mean of its neighbours, with a light pull to the base.
  const pull = (grid / (space * 1.15)) ** 2
  const part = 1 / (4 + pull)
  const speed = 1.9
  const step = (i: number, j: number) => {
    const k = j * nx + i
    if (!free[k]) return
    const around =
      field[i ? k - 1 : k + 1] +
      field[i < nx - 1 ? k + 1 : k - 1] +
      field[j ? k - nx : k + nx] +
      field[j < ny - 1 ? k + nx : k - nx]
    field[k] += speed * ((around + pull * base) * part - field[k])
  }
  for (let t = 0; t < 90; t++)
    if (t % 2) for (let j = ny - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) step(i, j)
    else for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) step(i, j)
  // A little softer, so that the lines have no steps from the grid.
  for (let t = 0; t < 2; t++) {
    const old = field.slice()
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i
        field[k] = old[k] * 0.4 + (old[k - 1] + old[k + 1] + old[k - nx] + old[k + nx]) * 0.15
      }
  }
  const low = field.map((v) => -v)
  return {
    below: (level) =>
      outlines(low, nx, ny, -level).map((ring) =>
        soft(ring).map((p): Point => [map.x + p[0] * grid, map.y + p[1] * grid]),
      ),
  }
}
