import { clamp, mean, range, sum, superellipse } from '../scene/geometry.js'
import type { Point } from '../scene/geometry.js'

/**
 * The trace of a fort after the first system of Vauban. It starts with a polygon. Each side is a front:
 * the first half of a bastion, a curtain, and the first half of the next bastion.
 */
export interface Front {
  a: Point
  length: number
  /** The slope of the bastion faces against the side. */
  slope: number
  /** From a point on the side and a depth to the inside, as parts of the length, to the picture. */
  at: (x: number, y: number) => Point
  /** Salient, shoulder, flank, flank, shoulder, salient. */
  trace: Point[]
  /** The island in the moat before the curtain: its tip, two shoulders and its back. */
  ravelin: Point[]
}

export interface Plan {
  fronts: Front[]
  /** The width of the moat. */
  moat: number
  /** The closed line of the walls. */
  outline: Point[]
  /** The star round all works. A larger `extra` gives a larger star. */
  star: (extra: number) => Point[]
}

export const away = (p: Point, d: Point, t: number): Point => [p[0] + d[0] * t, p[1] + d[1] * t]
export const between = (a: Point, b: Point, t: number): Point => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
]
export const unit = (a: Point, b: Point): Point => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
  return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]
}
/** To the right of a direction. The walls go clockwise, so this is the inside. */
export const right = ([x, y]: Point): Point => [-y, x]

export type Line = [Point, Point]
/** The line through two points, moved to its left: away from the fort. */
const moved = (a: Point, b: Point, by: number): Line => {
  const out = right(unit(a, b))
  return [away(a, out, -by), away(b, out, -by)]
}
function cross([a, b]: Line, [c, d]: Line): Point {
  const [rx, ry] = [b[0] - a[0], b[1] - a[1]],
    [sx, sy] = [d[0] - c[0], d[1] - c[1]]
  const k = rx * sy - ry * sx
  if (Math.abs(k) < 1e-6) return between(b, c, 0.5)
  return away(a, [rx, ry], ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / k)
}

function frontOf(a: Point, b: Point, depth: number): Front {
  const u = unit(a, b),
    v = right(u)
  const length = Math.hypot(b[0] - a[0], b[1] - a[1])
  const at = (x: number, y: number) => away(away(a, u, x * length), v, y * length)
  const angle = Math.atan(2 * depth)
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  const face = 0.29
  // The flank ends where the line of defence is as far from the other shoulder as this shoulder is.
  const line = face + (1 - 2 * face * cos)
  const [gx, gy] = [1 - line * cos, line * sin]
  const trace: Point[] = [
    a,
    at(face * cos, face * sin),
    at(gx, gy),
    at(1 - gx, gy),
    at(1 - face * cos, face * sin),
    b,
  ]
  const back = gy - 0.075
  const ravelin = [at(0.5, -0.12), at(0.68, back - 0.05), at(0.5, back), at(0.32, back - 0.05)]
  return { a, length, slope: sin / cos, at, trace, ravelin }
}

function planOf(corners: Point[]): Plan {
  const k = corners.length
  const angleAt = (i: number) => {
    const p = unit(corners[i], corners[(i + k - 1) % k]),
      q = unit(corners[i], corners[(i + 1) % k])
    return Math.acos(clamp(p[0] * q[0] + p[1] * q[1], -1, 1))
  }
  const fronts = corners.map((a, i) => {
    // Each point of the star keeps an angle of 58 degrees or more, or it has no room for a wall.
    const tight = Math.min(angleAt(i), angleAt((i + 1) % k))
    const depth = clamp(Math.tan((tight - 1.01) / 2) / 2, 0.06, 1 / 6)
    return frontOf(a, corners[(i + 1) % k], depth)
  })
  const lengths = fronts.map((f) => f.length)
  const moat = 0.078 * Math.min(mean(lengths), 1.35 * Math.min(...lengths))
  const star = (extra: number) =>
    fronts.flatMap((f, i) => {
      const before = fronts[(i + k - 1) % k]
      const wide = moat + extra,
        slim = moat * 0.72 + extra
      const [tip, r, , l] = f.ravelin
      const face = moved(f.trace[0], f.trace[1], wide),
        last = moved(f.trace[4], f.trace[5], wide)
      const left = moved(l, tip, slim),
        rest = moved(tip, r, slim)
      return [
        cross(moved(before.trace[4], before.trace[5], wide), face),
        cross(face, left),
        cross(left, rest),
        cross(rest, last),
      ]
    })
  return { fronts, moat, outline: fronts.flatMap((f) => f.trace.slice(0, 5)), star }
}

/**
 * Points on an oval, clockwise, so that the distances follow the weights.
 * The middle of the front `top` is at the top.
 */
function cornersOf(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  weights: readonly number[],
  top: number,
): Point[] {
  const steps = 360
  const oval = superellipse(cx, cy, rx, ry, 2.25, steps)
  const from = (i: number) => oval[(i + (steps * 3) / 4) % steps]
  const run = [0]
  for (let i = 1; i <= steps; i++)
    run.push(run[i - 1] + Math.hypot(from(i)[0] - from(i - 1)[0], from(i)[1] - from(i - 1)[1]))
  const total = sum(weights)
  let at = 1 - (sum(weights.slice(0, top)) + weights[top] / 2) / total
  return weights.map((w) => {
    const goal = (at % 1) * run[steps]
    at += w / total
    let i = 1
    while (i < steps && run[i] < goal) i++
    return between(from(i - 1), from(i), (goal - run[i - 1]) / (run[i] - run[i - 1] || 1))
  })
}

/** The largest fort in a space. `rim` is the width of the ground round the moat. */
export function fortIn(
  space: { x: number; y: number; width: number; height: number },
  weights: readonly number[],
  rim: number,
  top = 0,
): Plan {
  let cx = space.x + space.width / 2,
    cy = space.y + space.height / 2,
    rx = space.width * 0.35,
    ry = space.height * 0.35
  let plan = planOf(cornersOf(cx, cy, rx, ry, weights, top))
  for (const _ of range(7)) {
    const star = plan.star(rim)
    const xs = star.map((p) => p[0]),
      ys = star.map((p) => p[1])
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    rx *= clamp(space.width / (x1 - x0), 0.7, 1.4)
    ry *= clamp(space.height / (y1 - y0), 0.7, 1.4)
    cx += space.x + space.width / 2 - (x0 + x1) / 2
    cy += space.y + space.height / 2 - (y0 + y1) / 2
    plan = planOf(cornersOf(cx, cy, rx, ry, weights, top))
  }
  return plan
}

/** The walls of one domain: a line with the length along it and the way to the inside. */
export class Rampart {
  readonly along: number[] = [0]
  constructor(readonly points: Point[]) {
    for (let i = 1; i < points.length; i++) {
      const [p, q] = [points[i - 1], points[i]]
      this.along.push(this.along[i - 1] + Math.hypot(q[0] - p[0], q[1] - p[1]))
    }
  }
  get length() {
    return this.along[this.along.length - 1]
  }
  private part(s: number) {
    let i = 1
    while (i < this.points.length - 1 && this.along[i] < s) i++
    return i
  }
  /** The inside of the wall at a length. */
  inward(s: number): Point {
    const i = this.part(s)
    return right(unit(this.points[i - 1], this.points[i]))
  }
  /** The direction of the wall at a length. */
  heading(s: number): Point {
    const i = this.part(s)
    return unit(this.points[i - 1], this.points[i])
  }
  /** A point at a length and a depth to the inside. Two walls meet at a corner on the line between them. */
  point(s: number, depth = 0): Point {
    const k = this.along.findIndex((v, i) => i > 0 && i < this.points.length - 1 && Math.abs(v - s) < 0.01)
    if (k > 0) {
      const n = this.inward(this.along[k] - 0.01),
        m = this.inward(this.along[k] + 0.01)
      const f = depth / Math.max(0.35, 1 + n[0] * m[0] + n[1] * m[1])
      return away(this.points[k], [n[0] + m[0], n[1] + m[1]], f)
    }
    const i = this.part(s)
    const [p, q] = [this.points[i - 1], this.points[i]]
    const on = between(p, q, (s - this.along[i - 1]) / (this.along[i] - this.along[i - 1] || 1))
    return away(on, this.inward(s), depth)
  }
  /** The line from one length to the next, at a depth. */
  line(from: number, to: number, depth = 0): Point[] {
    const inside = this.along.filter(
      (v, i) => i > 0 && i < this.along.length - 1 && v > from + 0.01 && v < to - 0.01,
    )
    return [from, ...inside, to].flatMap((s) => this.corner(s, depth, s > from + 0.01, s < to - 0.01))
  }
  /**
   * The points of a wall at a length. At a corner that points to the inside, a thick wall would end in a long
   * thorn. It gets a round end there: each point of it has the true distance to the corner. `before` and
   * `after` tell which sides of the corner the piece has.
   */
  private corner(s: number, depth: number, before: boolean, after: boolean): Point[] {
    const k = this.along.findIndex((v, i) => i > 0 && i < this.points.length - 1 && Math.abs(v - s) < 0.01)
    if (k < 1 || depth <= 0) return [this.point(s, depth)]
    const n = this.inward(this.along[k] - 0.01),
      m = this.inward(this.along[k] + 0.01)
    if (n[0] * m[1] - n[1] * m[0] >= 0) return [this.point(s, depth)]
    const round = (t: number) => away(this.points[k], unit([0, 0], between(n, m, t)), depth)
    return [...(before ? [0, 0.2, 0.36] : []), 0.5, ...(after ? [0.64, 0.8, 1] : [])].map(round)
  }
  /** A piece of wall with one thickness. */
  piece(from: number, to: number, thick: number, start = 0): Point[] {
    return [...this.line(from, to, start), ...this.line(from, to, thick).reverse()]
  }
  /**
   * Divide the wall into `count` pieces that end at the corners when there are enough of them.
   * The first and the last side get at least `first` and `last` pieces.
   */
  divide(count: number, end: number, first = 1, last = 1): [number, number][] {
    const a = end,
      b = this.length - end
    const stops = [a, ...this.along.filter((v) => v > a + 1 && v < b - 1), b]
    const sides = range(stops.length - 1).map((i) => stops[i + 1] - stops[i])
    if (count < sides.length) {
      const w = (b - a) / count
      return range(count).map((i) => [a + i * w, a + (i + 1) * w])
    }
    const share = sides.map(() => 1)
    const narrow = (i: number) => i % 5 !== 2
    share[0] = Math.min(first, count - sides.length + 1)
    share[sides.length - 1] = Math.min(last, count - sum(share) + 1)
    for (let left = count - sum(share); left > 0; left--) {
      // A bastion is narrow, so it gets fewer pieces than the long wall between two bastions.
      const next = sides.map((l, i) => (l * (narrow(i) ? 1 : 1.5)) / (share[i] + 0.35))
      share[next.indexOf(Math.max(...next))]++
    }
    return sides.flatMap((l, i) =>
      range(share[i]).map((j): [number, number] => [
        stops[i] + (l * j) / share[i],
        stops[i] + (l * (j + 1)) / share[i],
      ]),
    )
  }
}

export const segments = (p: readonly Point[], closed = true): Line[] =>
  range(closed ? p.length : p.length - 1).map((i) => [p[i], p[(i + 1) % p.length]])

export function distance([x, y]: Point, [a, b]: Line) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1]
  const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1)
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy)
}

/** True when a point is inside a closed line. */
export function inside([x, y]: Point, p: readonly Point[]) {
  let on = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [a, b] = [p[i], p[j]]
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) on = !on
  }
  return on
}

/** On which side of the line from `p` to `q` a point is. */
const side = (p: Point, q: Point, r: Point) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
/** True when two lines cross. */
export const meet = ([a, b]: Line, [c, d]: Line) =>
  side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0

/** Things by their place, so that a search near a point does not look at all of them. */
export class Squares<T> {
  private readonly cells = new Map<number, T[]>()
  constructor(private readonly size: number) {}
  private key = (x: number, y: number) => Math.floor(x / this.size) * 4096 + Math.floor(y / this.size)
  add([x, y]: Point, thing: T) {
    const key = this.key(x, y)
    const cell = this.cells.get(key)
    if (cell) cell.push(thing)
    else this.cells.set(key, [thing])
  }
  /** All that is nearer than one square, and some more. */
  near([x, y]: Point): T[] {
    const { size } = this
    return [-size, 0, size].flatMap((dx) =>
      [-size, 0, size].flatMap((dy) => this.cells.get(this.key(x + dx, y + dy)) ?? []),
    )
  }
}

/** The box round a line reaches the square round a point. It is a fast test before a slow one. */
export const close = ([x, y]: Point, [a, b]: Line, far: number) =>
  Math.min(a[0], b[0]) < x + far &&
  Math.max(a[0], b[0]) > x - far &&
  Math.min(a[1], b[1]) < y + far &&
  Math.max(a[1], b[1]) > y - far

/** True when `p` is on the same side of a closed line as `q`. Only the parts near them are necessary. */
export const together = (p: Point, q: Point, walls: readonly Line[]) => {
  let same = true
  for (const l of walls) if (meet([p, q], l)) same = !same
  return same
}

/**
 * The distance of each point in the water to the nearest bank, on a grid, up to `most`. Land is below zero.
 * The banks are closed lines that do not cross, so a row changes from land to water at each of them.
 */
export function depths(banks: readonly Line[], width: number, height: number, step: number, most: number) {
  const nx = Math.ceil(width / step) + 1,
    ny = Math.ceil(height / step) + 1
  const field = new Float64Array(nx * ny).fill(-1)
  for (let j = 0; j < ny; j++) {
    const y = j * step
    const at = banks
      .filter(([a, b]) => a[1] > y !== b[1] > y)
      .map(([a, b]) => a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]))
      .sort((a, b) => a - b)
    for (let k = 0; k + 1 < at.length; k += 2)
      for (let i = Math.max(0, Math.ceil(at[k] / step)); i < nx && i * step < at[k + 1]; i++)
        field[j * nx + i] = most
  }
  for (const l of banks) {
    const [a, b] = l
    const cells = (k: 0 | 1, count: number) => [
      Math.max(0, Math.floor((Math.min(a[k], b[k]) - most) / step)),
      Math.min(count - 1, Math.ceil((Math.max(a[k], b[k]) + most) / step)),
    ]
    const [i0, i1] = cells(0, nx),
      [j0, j1] = cells(1, ny)
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const q = j * nx + i
        if (field[q] > 0) field[q] = Math.min(field[q], Math.max(1e-6, distance([i * step, j * step], l)))
      }
  }
  return { field, nx, ny }
}
