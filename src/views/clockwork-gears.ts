import { clamp, dense, range, superellipse } from '../scene/geometry.js'
import type { Point } from '../scene/geometry.js'
import { n } from '../scene/node.js'

/** A gear on its place. The radius goes to the pitch circle, where two gears touch. */
export interface Gear {
  x: number
  y: number
  r: number
  teeth: number
  /** The direction of the first tooth. */
  phase: number
}
export interface Disc {
  x: number
  y: number
  r: number
}
/** Gears that belong together, with their middle near 0, 0. */
export interface Part {
  gears: Gear[]
  /** The free space inside a ring. */
  hole?: Disc
  /** More places that must stay free. */
  extra?: Disc[]
}

const TAU = 2 * Math.PI
/** The space that a tooth needs outside the pitch circle, for a radius of 1. */
export const TIP = 0.057
/** The area of a gear follows its number of links. `fine` is the number of teeth for a radius of 1. */
export const teethOf = (links: number, fine: number) =>
  Math.round((fine * Math.sqrt(Math.max(1, links))) / Math.SQRT2)
/**
 * In a large model, some have fifty times the links of others. Smaller differences keep all names, and
 * the smallest gears have one size.
 */
export const teethIn = (links: number, fine: number) =>
  Math.round(fine * 0.6 * (Math.max(5, links) / 2) ** 0.36)

const far = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])

function bisect(f: (v: number) => number, lo: number, hi: number) {
  const up = f(hi) > f(lo)
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2
    if (f(m) > 0 === up) hi = m
    else lo = m
  }
  return (lo + hi) / 2
}

/** The third corner of a triangle on the line a, b, on its left side when you look from a to b. */
function corner(a: Point, b: Point, fromA: number, fromB: number): Point {
  const d = far(a, b)
  const along = (d * d + fromA * fromA - fromB * fromB) / (2 * d)
  const up = Math.sqrt(Math.max(0, fromA * fromA - along * along))
  const ux = (b[0] - a[0]) / d,
    uy = (b[1] - a[1]) / d
  return [a[0] + ux * along + uy * up, a[1] + uy * along - ux * up]
}

/** Points on the arc from a to b, with these distances between neighbours. */
function arc(a: Point, b: Point, sides: readonly number[]): Point[] {
  if (sides.length === 1) return [a]
  if (sides.length === 2) return [a, corner(a, b, sides[0], sides[1])]
  const chord = far(a, b)
  const half = (rho: number) => sides.reduce((s, v) => s + Math.asin(Math.min(1, v / 2 / rho)), 0)
  const most = Math.max(...sides)
  const total = sides.reduce((s, v) => s + v, 0)
  const rho = bisect((r) => 2 * r * Math.sin(half(r)) - chord, most / 2, total * 40)
  const turn = half(rho)
  // The middle of the circle is on the line that divides the chord.
  const dx = (b[0] - a[0]) / chord,
    dy = (b[1] - a[1]) / chord
  const up = rho * Math.cos(turn)
  const cx = (a[0] + b[0]) / 2 - dy * up,
    cy = (a[1] + b[1]) / 2 + dx * up
  let t = Math.atan2(a[1] - cy, a[0] - cx)
  return sides.map((v): Point => {
    const p: Point = [cx + rho * Math.cos(t), cy + rho * Math.sin(t)]
    t += 2 * Math.asin(Math.min(1, v / 2 / rho))
    return p
  })
}

/**
 * The direction of the first tooth of the next gear, so that its teeth go into the gaps of this one.
 * Both sides count in teeth: the two positions at the point of contact differ by half a tooth.
 */
const contact = (a: Point, b: Point, za: number, zb: number) => {
  const t = Math.atan2(b[1] - a[1], b[0] - a[0])
  return (t * za) / TAU + ((t + Math.PI) * zb) / TAU - 0.5
}
export function mesh(a: Gear, x: number, y: number, teeth: number): Gear {
  const c = contact([a.x, a.y], [x, y], a.teeth, teeth)
  // All gears have teeth of the same size, so they fit, and the radius follows their number.
  return { x, y, r: (a.r * teeth) / a.teeth, teeth, phase: ((c - (a.phase * a.teeth) / TAU) * TAU) / teeth }
}

/** The largest free circle inside a ring of gears. */
function holeOf(gears: readonly Gear[]): Disc {
  let x = gears.reduce((s, g) => s + g.x, 0) / gears.length,
    y = gears.reduce((s, g) => s + g.y, 0) / gears.length
  const room = (px: number, py: number) =>
    Math.min(...gears.map((g) => Math.hypot(px - g.x, py - g.y) - g.r - TIP))
  for (let step = 0.5; step > 0.004; step *= 0.7)
    for (let i = 0; i < 12; i++) {
      const px = x + step * Math.cos((i * TAU) / 12),
        py = y + step * Math.sin((i * TAU) / 12)
      if (room(px, py) > room(x, y)) [x, y] = [px, py]
    }
  return { x, y, r: room(x, y) }
}

/**
 * A closed ring of gears that touch, solved exactly.
 *
 * The middles of the gears are the corners of a polygon with the sides r1 + r2, on one circle. Then the
 * teeth must also fit all the way round. With an odd number of gears, one position of the first gear
 * makes all teeth fit, and the ring is then blocked. With an even number, the sum of the positions must
 * be a whole number of teeth. The polygon can bend a little, so a very small bend makes that true.
 */
export function ringOf(teeth: readonly number[], fine: number): Part {
  let part = closed(teeth, fine)
  // Some rings with very different gears can only bend from another corner.
  for (let i = 1; i < teeth.length && !fits(part.gears); i++) {
    const other = closed([...teeth.slice(i), ...teeth.slice(0, i)], fine)
    if (!fits(other.gears)) continue
    part = { ...other, gears: [...other.gears.slice(-i), ...other.gears.slice(0, -i)] }
  }
  return part
}
const fits = (gears: readonly Gear[]) => misfit(gears[gears.length - 1], gears[0]) < 1e-3

function closed(teeth: readonly number[], fine: number): Part {
  const r = teeth.map((t) => t / fine)
  const k = teeth.length
  if (k === 2) {
    const a: Gear = { x: -r[0], y: 0, r: r[0], teeth: teeth[0], phase: 0 }
    return { gears: [a, mesh(a, r[1], 0, teeth[1])] }
  }
  const sides = r.map((v, i) => v + r[(i + 1) % k])
  const h = k === 3 ? 1 : Math.floor(k / 2)
  const first = sides.slice(0, h),
    second = sides.slice(h)
  const make = (d: number): Point[] => [...arc([0, 0], [d, 0], first), ...arc([d, 0], [0, 0], second)]
  /** The sum that is a whole number when the teeth of an even ring fit. */
  const turn = (p: readonly Point[]) =>
    p.reduce((s, a, i) => {
      const b = p[(i + 1) % k]
      return s + (i % 2 ? -1 : 1) * contact(a, b, teeth[i], teeth[(i + 1) % k])
    }, 0)
  const free = (p: readonly Point[]) =>
    p.every((a, i) =>
      p.every((b, j) => j <= i + 1 || (!i && j === k - 1) || far(a, b) > r[i] + r[j] + 3 * TIP),
    )
  let points: Point[]
  if (k === 3) points = make(sides[0])
  else {
    const sum = (v: readonly number[]) => v.reduce((s, x) => s + x, 0)
    const most = Math.max(...sides)
    const around = (rho: number) => sides.reduce((s, v) => s + 2 * Math.asin(Math.min(1, v / 2 / rho)), 0)
    const rho = bisect((v) => TAU - around(v), most / 2, sum(sides))
    const half = first.reduce((s, v) => s + Math.asin(Math.min(1, v / 2 / rho)), 0)
    const lo = Math.max(...[first, second].map((s) => 2 * Math.max(...s) - sum(s))) + 1e-3,
      hi = Math.min(sum(first), sum(second)) - 1e-3
    const start = clamp(2 * rho * Math.sin(half), lo, hi)
    points = make(start)
    const whole = (v: number) => v - Math.round(v)
    const step = start * 0.0015
    let done = false
    for (let i = 0; i < 400 && !done; i++) {
      const d = start + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * step
      if (d < lo || d + step > hi) continue
      const p = make(d)
      if (!free(p)) continue
      if (k % 2) {
        points = p
        break
      }
      const a = whole(turn(p)),
        b = whole(turn(make(d + step)))
      if (a * b > 0 || Math.abs(a - b) > 0.5) continue
      const goal = Math.round(turn(p))
      points = make(bisect((v) => turn(make(v)) - goal, d, d + step))
      done = true
    }
  }
  const last = points.length - 1
  // For an odd ring, the condition of the last contact gives the position of the first gear.
  const sum = points.reduce(
    (s, a, i) =>
      s + ((last - i) % 2 ? -1 : 1) * contact(a, points[(i + 1) % k], teeth[i], teeth[(i + 1) % k]),
    0,
  )
  const gears: Gear[] = [
    {
      x: points[0][0],
      y: points[0][1],
      r: r[0],
      teeth: teeth[0],
      phase: k % 2 ? ((sum / 2) * TAU) / teeth[0] : 0,
    },
  ]
  for (let i = 1; i < k; i++) gears.push(mesh(gears[i - 1], points[i][0], points[i][1], teeth[i]))
  const hole = holeOf(gears)
  for (const g of gears) {
    g.x -= hole.x
    g.y -= hole.y
  }
  return { gears, hole: { x: 0, y: 0, r: hole.r } }
}

/** How well the teeth of two gears fit, in parts of a tooth. 0 is exact. For the tests. */
export function misfit(a: Gear, b: Gear) {
  const v =
    contact([a.x, a.y], [b.x, b.y], a.teeth, b.teeth) - (a.phase * a.teeth + b.phase * b.teeth) / TAU
  return Math.abs(v - Math.round(v))
}

const hits = (a: Disc, list: readonly Disc[], gap: number) =>
  list.some((b) => {
    const s = a.r + b.r + gap
    return (a.x - b.x) ** 2 + (a.y - b.y) ** 2 < s * s
  })

/** A free place for a disc that touches the last and the first gear of a ring, on the outer side. */
export function beside(part: Part, r: number): Disc {
  const a = part.gears[part.gears.length - 1],
    b = part.gears[0]
  const from = a.r + r + 1.4 * TIP,
    to = b.r + r + 1.4 * TIP
  const one = corner([a.x, a.y], [b.x, b.y], from, to),
    two = corner([b.x, b.y], [a.x, a.y], to, from)
  const [x, y] = Math.hypot(...one) > Math.hypot(...two) ? one : two
  return { x, y, r }
}

/** Put one more gear against `host`, outside the ring. It gives nothing when there is no room. */
export function attach(part: Part, host: number, teeth: number, gap: number): Gear | undefined {
  const h = part.gears[host]
  const out = Math.atan2(h.y, h.x)
  const others: Disc[] = part.gears.filter((_, i) => i !== host).map((g) => ({ ...g, r: g.r + TIP }))
  if (part.hole) others.push(part.hole)
  if (part.extra) others.push(...part.extra)
  for (let i = 0; i < 24; i++) {
    const t = out + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.26
    const s = h.r + (h.r * teeth) / h.teeth
    const g = mesh(h, h.x + s * Math.cos(t), h.y + s * Math.sin(t), teeth)
    if (!hits({ ...g, r: g.r + TIP }, others, gap)) return g
  }
  return undefined
}

export const turned = (part: Part, by: number): Part => {
  const cos = Math.cos(by),
    sin = Math.sin(by)
  const at = <T extends Disc>(d: T): T => ({ ...d, x: d.x * cos - d.y * sin, y: d.x * sin + d.y * cos })
  return {
    gears: part.gears.map((g) => ({ ...at(g), phase: g.phase + by })),
    hole: part.hole && at(part.hole),
    extra: part.extra?.map(at),
  }
}
export const placed = (part: Part, x: number, y: number, scale: number): Part => {
  const at = <T extends Disc>(d: T): T => ({ ...d, x: x + d.x * scale, y: y + d.y * scale, r: d.r * scale })
  return { gears: part.gears.map(at), hole: part.hole && at(part.hole), extra: part.extra?.map(at) }
}

/** The outline of the teeth: straight flanks, and tips that are round as in a watch. */
export function toothed({ x, y, r, teeth, phase }: Gear) {
  const m = (2 * r) / teeth
  const p = TAU / teeth
  const at = (a: number, rho: number) => n(x + rho * Math.cos(a)) + ' ' + n(y + rho * Math.sin(a))
  let d = ''
  for (const i of range(teeth)) {
    const a = phase + i * p
    d +=
      (i ? 'L' : 'M') +
      at(a - p * 0.29, r - m * 1.2) +
      'L' +
      at(a - p * 0.235, r) +
      'Q' +
      at(a - p * 0.19, r + m * 0.85) +
      ' ' +
      at(a, r + m * 0.92) +
      'Q' +
      at(a + p * 0.19, r + m * 0.85) +
      ' ' +
      at(a + p * 0.235, r) +
      'L' +
      at(a + p * 0.29, r - m * 1.2)
  }
  return d + 'Z'
}

/** The open windows between the spokes. */
export function windows({ x, y, phase }: Gear, r0: number, r1: number, spokes: number, thick: number) {
  const at = (a: number, rho: number) => n(x + rho * Math.cos(a)) + ' ' + n(y + rho * Math.sin(a))
  const step = TAU / spokes
  return range(spokes)
    .map((i) => {
      const a = phase + i * step
      const in0 = a + thick / 2 / r0,
        in1 = a + step - thick / 2 / r0
      const out0 = a + thick / 2 / r1,
        out1 = a + step - thick / 2 / r1
      return (
        'M' +
        at(out0, r1) +
        'A' +
        n(r1) +
        ' ' +
        n(r1) +
        ' 0 0 1 ' +
        at(out1, r1) +
        'L' +
        at(in1, r0) +
        'A' +
        n(r0) +
        ' ' +
        n(r0) +
        ' 0 0 0 ' +
        at(in0, r0) +
        'Z'
      )
    })
    .join('')
}

/** A round frame with soft corners, as the case of a cushion watch. */
export interface Frame {
  cx: number
  cy: number
  rx: number
  ry: number
  power: number
}
export const insideFrame = (f: Frame, x: number, y: number, r: number) => {
  const a = f.rx - r,
    b = f.ry - r
  return a > 0 && b > 0 && (Math.abs(x - f.cx) / a) ** f.power + (Math.abs(y - f.cy) / b) ** f.power <= 1
}

/** The free distance from each point to the frame and to the discs that have a place. */
class Room {
  static readonly cell = 6
  private constructor(
    readonly f: Frame,
    readonly nx: number,
    readonly ny: number,
    readonly free: Float32Array,
  ) {}

  static of(f: Frame) {
    const nx = Math.ceil((2 * f.rx) / Room.cell) + 1,
      ny = Math.ceil((2 * f.ry) / Room.cell) + 1
    const room = new Room(f, nx, ny, new Float32Array(nx * ny))
    // The frame has four equal quarters, so one quarter gives all distances. The middle of a side has
    // few points, so add some.
    const { cell } = Room
    const edge = dense(superellipse(0, 0, f.rx, f.ry, f.power, 120), 12).filter(
      (p) => p[0] > -20 && p[1] > -20,
    )
    const qx = Math.ceil(f.rx / cell) + 2,
      qy = Math.ceil(f.ry / cell) + 2
    const quarter = range(qx * qy).map((k) => {
      const x = (k % qx) * cell,
        y = Math.floor(k / qx) * cell
      if (!insideFrame({ ...f, cx: 0, cy: 0 }, x, y, 0)) return 0
      let best = Infinity
      for (const p of edge) best = Math.min(best, (p[0] - x) ** 2 + (p[1] - y) ** 2)
      return Math.sqrt(best)
    })
    for (let j = 0, k = 0; j < ny; j++)
      for (let i = 0; i < nx; i++, k++) {
        const x = Math.round(Math.abs(i * cell - f.rx) / cell),
          y = Math.round(Math.abs(j * cell - f.ry) / cell)
        room.free[k] = quarter[y * qx + x]
      }
    return room
  }
  copy() {
    return new Room(this.f, this.nx, this.ny, this.free.slice())
  }
  /** Take the space of these discs. Points that are further away than `reach` have enough space. */
  take(discs: readonly Disc[], gap: number, reach: number) {
    const x0 = this.f.cx - this.f.rx,
      y0 = this.f.cy - this.f.ry
    for (const d of discs) {
      const all = d.r + gap + reach
      const from = Math.max(0, Math.floor((d.x - all - x0) / Room.cell)),
        to = Math.min(this.nx - 1, Math.ceil((d.x + all - x0) / Room.cell))
      const last = Math.min(this.ny - 1, Math.ceil((d.y + all - y0) / Room.cell))
      for (let j = Math.max(0, Math.floor((d.y - all - y0) / Room.cell)); j <= last; j++) {
        const dy = y0 + j * Room.cell - d.y
        for (let i = from, k = j * this.nx + from; i <= to; i++, k++) {
          const dx = x0 + i * Room.cell - d.x
          const far = Math.sqrt(dx * dx + dy * dy) - d.r - gap
          if (far < this.free[k]) this.free[k] = far
        }
      }
    }
  }
  at(x: number, y: number) {
    const i = Math.round((x - this.f.cx + this.f.rx) / Room.cell),
      j = Math.round((y - this.f.cy + this.f.ry) / Room.cell)
    return i < 0 || j < 0 || i >= this.nx || j >= this.ny ? -1 : this.free[j * this.nx + i]
  }
  /** The point with the most free space round it. */
  widest(): Disc {
    let k = 0
    for (let i = 1; i < this.free.length; i++) if (this.free[i] > this.free[k]) k = i
    return {
      x: this.f.cx - this.f.rx + (k % this.nx) * Room.cell,
      y: this.f.cy - this.f.ry + Math.floor(k / this.nx) * Room.cell,
      r: this.free[k],
    }
  }
}

export interface Plan {
  /** The pixels of a radius of 1. */
  unit: number
  parts: Part[]
  trains: Gear[][]
  /** The number of each train in the wish. */
  kept: number[]
  balance?: Disc
  /** The balance wheel and this number of parts have their exact place. */
  fixed?: number
}

/** The gears of a chain, one after the other, where there is room. */
function trainOf(
  room: Room,
  teeth: readonly number[],
  fine: number,
  unit: number,
  gap: number,
  most: number,
) {
  const { f } = room
  const wide = f.rx >= f.ry
  const radii = teeth.map((t) => (t / fine) * unit)
  const tip = TIP * unit
  const ok = (g: Disc, own: readonly Disc[]) =>
    room.at(g.x, g.y) >= g.r + tip + gap + Room.cell * 0.5 &&
    !hits({ ...g, r: g.r + 2 * tip }, own.slice(0, -1), gap)
  const step = Math.max(12, unit * 0.36)
  const starts: Disc[] = []
  for (let x = f.cx - f.rx; x <= f.cx + f.rx; x += step)
    for (let y = f.cy - f.ry; y <= f.cy + f.ry; y += step) {
      const g = { x, y, r: radii[0] }
      if (ok(g, [])) starts.push(g)
    }
  // A start at the edge leaves the most space for the others.
  const order = starts
    .map((g) => ({ g, v: room.at(g.x, g.y) - (wide ? g.x : g.y) }))
    .sort((a, b) => a.v - b.v)
  let steps = most
  for (const { g: start } of order) {
    const line: Disc[] = [start]
    const visit = (a: number): boolean => {
      if (line.length === radii.length) return true
      if (steps-- < 0) return false
      const from = line[line.length - 1]
      const s = from.r + radii[line.length]
      const zig = line.length % 2 ? 1 : -1
      for (const by of [0.5, 0.9, 0.2, -0.3, 1.3, -0.8, 1.8, -1.3, -1.8]) {
        const t = a + zig * by
        const g = { x: from.x + s * Math.cos(t), y: from.y + s * Math.sin(t), r: radii[line.length] }
        if (!ok(g, line)) continue
        line.push(g)
        if (visit(a)) return true
        line.pop()
      }
      return false
    }
    for (const a of wide
      ? [Math.PI, Math.PI / 2, -Math.PI / 2, 0]
      : [-Math.PI / 2, 0, Math.PI, Math.PI / 2])
      if (visit(a)) {
        const gears: Gear[] = [{ ...start, teeth: teeth[0], phase: 0 }]
        for (let i = 1; i < line.length; i++) gears.push(mesh(gears[i - 1], line[i].x, line[i].y, teeth[i]))
        return gears
      }
    if (steps < 0) break
  }
  return undefined
}

/** Put a part as near to one end of the frame as it can go, or as near to the wheel in the middle. */
function settle(
  room: Room,
  part: Part,
  unit: number,
  gap: number,
  /** The mean place of the parts round the wheel in the middle. The next one goes to the other side. */
  middle?: Point,
): Part | undefined {
  const { f } = room
  const wide = f.rx >= f.ry
  const pair = part.gears.length === 2
  const kinds = pair ? 4 : 8
  // Round the wheel in the middle, the parts move to even distances later, so larger steps are enough.
  const step = middle ? Math.max(12, unit * 0.32) : Math.max(9, unit * 0.24)
  let best: Part | undefined,
    value = Infinity
  for (let k = 0; k < kinds; k++) {
    const sort = placed(turned(part, (k * Math.PI) / (pair ? 2 : 4)), 0, 0, unit)
    const discs = discsOf(sort, TIP * unit).sort((a, b) => b.r - a.r)
    const left = Math.min(...discs.map((d) => d.x - d.r)),
      right = Math.max(...discs.map((d) => d.x + d.r))
    const top = Math.min(...discs.map((d) => d.y - d.r)),
      low = Math.max(...discs.map((d) => d.y + d.r))
    for (let x = f.cx - f.rx - left; x <= f.cx + f.rx - right; x += step)
      for (let y = f.cy - f.ry - top; y <= f.cy + f.ry - low; y += step) {
        const px = (x + (left + right) / 2 - f.cx) / f.rx,
          py = (y + (top + low) / 2 - f.cy) / f.ry
        const v = middle
          ? Math.hypot(px, py) + 0.7 * (px * middle[0] + py * middle[1])
          : wide
            ? x + right + 0.12 * Math.abs(py * f.ry)
            : y + low + 0.12 * Math.abs(px * f.rx)
        if (v >= value) continue
        let free = true
        for (let i = 0; free && i < discs.length; i++) {
          const d = discs[i]
          free = room.at(d.x + x, d.y + y) >= d.r + gap + Room.cell * 0.5
        }
        if (free) {
          value = v
          best = placed(sort, x, y, 1)
        }
      }
  }
  return best
}

interface Wish {
  parts: readonly Part[]
  /** The teeth of each chain. The first one must have a place, the others fill the space. */
  trains: readonly (readonly number[])[]
  fine: number
  gap: number
  /** The least radius of the balance wheel. */
  wheel: number
  /**
   * The balance wheel is in the middle, with this radius, and the parts are round it. A hand goes from
   * the wheel to a point of the first part, so this point looks at the middle. The hand has a plate with
   * some words, which need this space.
   */
  middle?: { r: number; hand?: Point; words: number }
}

/** Put the first part beside the wheel in the middle, with the point of the hand on the inner side. */
function facing(
  room: Room,
  part: Part,
  hub: Disc,
  [hx, hy]: Point,
  unit: number,
  gap: number,
  words: number,
) {
  const wide = room.f.rx >= room.f.ry
  let best: Part | undefined,
    value = Infinity
  // The best places are where the middle has the most space beside it.
  for (const a of wide ? [0.3, 0, 0.6, Math.PI - 0.3, Math.PI] : [1.2, 1.57, 0.9, -1.2, -1.57]) {
    const sort = placed(turned(part, a + Math.PI - Math.atan2(hy, hx)), 0, 0, unit)
    const discs = discsOf(sort, TIP * unit)
    // The hand needs some space for its words.
    for (let far = hub.r; far < hub.r + 12 * unit && far < value - 6; far += 4) {
      const x = hub.x + far * Math.cos(a),
        y = hub.y + far * Math.sin(a)
      const clear = discs.every(
        (d) =>
          room.at(d.x + x, d.y + y) >= d.r + gap + Room.cell * 0.5 &&
          Math.hypot(d.x + x - hub.x, d.y + y - hub.y) > d.r + hub.r + words,
      )
      if (!clear) continue
      best = placed(sort, x, y, 1)
      value = far
    }
  }
  return best
}

/** The mean place of all gears, from the middle of the frame, in parts of its size. */
function centreOf(f: Frame, parts: readonly Part[]): Point {
  let x = 0,
    y = 0,
    all = 1e-9
  for (const { gears } of parts)
    for (const g of gears) {
      const v = g.r * g.r
      x += ((g.x - f.cx) / f.rx) * v
      y += ((g.y - f.cy) / f.ry) * v
      all += v
    }
  return [x / all, y / all]
}

function pack(empty: Room, wish: Wish, unit: number): Plan | undefined {
  const { parts, trains, fine, gap, wheel, middle } = wish
  const room = empty.copy()
  const { f } = room
  const tip = TIP * unit
  const least = middle ? 0 : Math.min(wheel, unit * 1.3)
  const large = Math.max(
    ...parts.flatMap((p) => discsOf(p, TIP).map((d) => d.r)),
    ...trains.flat().map((t) => t / fine + TIP),
  )
  const reach = Math.max(large * unit + gap + 2 * Room.cell, wheel * 1.35 + gap)
  const out: Part[] = []
  const hub = middle && { x: f.cx, y: f.cy, r: middle.r }
  if (hub) room.take([hub], gap * 0.6, reach)
  for (const part of parts) {
    const best =
      hub && middle.hand && !out.length
        ? facing(room, part, hub, middle.hand, unit, gap, middle.words)
        : settle(room, part, unit, gap, hub && centreOf(f, out))
    if (!best) return undefined
    out.push(best)
    room.take(discsOf(best, tip), gap * 0.6, reach)
  }
  const plan: Plan = { unit, parts: out, trains: [], kept: [] }
  // Without a loop, the first train is the picture. With a large one, a train only fills free space.
  if (trains.length && !add(room, plan, trains, 0, fine, gap, least) && !hub) return undefined
  trains.forEach((_, i) => i && add(room, plan, trains, i, fine, gap, least))
  if (hub) return { ...plan, balance: hub, fixed: middle.hand ? 1 : 0 }
  const wide = room.widest()
  if (wide.r - gap < least) return undefined
  return { ...plan, balance: { ...wide, r: Math.min(wide.r - gap, wheel * 1.35) } }
}

/** Put one more train in the free space. The balance wheel must keep a place with the radius `least`. */
function add(
  room: Room,
  plan: Plan,
  trains: Wish['trains'],
  i: number,
  fine: number,
  gap: number,
  least: number,
): boolean {
  const { unit } = plan
  // A very small gear has no room for a name.
  if ((i || !least) && (Math.min(...trains[i]) / fine) * unit < 23) return false
  const line = trainOf(room, trains[i], fine, unit, gap, i ? 500 : 4000)
  if (!line) return false
  const next = room.copy()
  next.take(discsOf({ gears: line }, TIP * unit), gap * 0.6, Math.max(3 * unit, least + 2 * gap))
  if (next.widest().r - gap < least) return false
  room.free.set(next.free)
  plan.trains.push(line)
  plan.kept.push(i)
  return true
}

/** All discs that a part covers. */
export const discsOf = (part: Part, tip: number): Disc[] => [
  ...part.gears.map((g) => ({ x: g.x, y: g.y, r: g.r + tip })),
  ...(part.hole ? [part.hole] : []),
  ...(part.extra ?? []),
]

/** Move the parts away from each other and from the frame, so that the space between them is even. */
function spread(room: Room, plan: Plan, gap: number): Plan {
  const { f } = room
  const tip = TIP * plan.unit
  const own = [
    ...plan.parts.map((p) => discsOf(p, tip)),
    ...plan.trains.map((t) => discsOf({ gears: t }, tip)),
    ...(plan.balance ? [[plan.balance]] : []),
  ]
  const at = own.map((): Point => [0, 0])
  const rounds = 100
  for (let t = 0; t < rounds; t++) {
    // First the parts feel all others, and then only the near ones.
    const soft = Math.max(24, 130 * (1 - t / rounds) ** 1.5)
    own.forEach((mine, i) => {
      if (plan.fixed !== undefined && (i < plan.fixed || i === own.length - 1)) return
      let fx = 0,
        fy = 0
      const push = (dx: number, dy: number, space: number) => {
        if (space > soft * 6) return
        const s = Math.exp(-space / soft) / (Math.sqrt(dx * dx + dy * dy) || 1)
        fx += dx * s
        fy += dy * s
      }
      for (const d of mine) {
        const x = d.x + at[i][0],
          y = d.y + at[i][1]
        push(1, 0, x - d.r - f.cx + f.rx)
        push(-1, 0, f.cx + f.rx - x - d.r)
        push(0, 1, y - d.r - f.cy + f.ry)
        push(0, -1, f.cy + f.ry - y - d.r)
        own.forEach((list, j) => {
          if (i === j) return
          for (const o of list) {
            const dx = x - o.x - at[j][0],
              dy = y - o.y - at[j][1]
            push(dx, dy, Math.sqrt(dx * dx + dy * dy) - d.r - o.r)
          }
        })
      }
      const size = Math.hypot(fx, fy)
      if (size < 1e-3) return
      const k = Math.min(5, size * 30) / size
      const next: Point = [at[i][0] + fx * k, at[i][1] + fy * k]
      const clear = mine.every(
        (d) =>
          room.at(d.x + next[0], d.y + next[1]) >= d.r + gap &&
          own.every(
            (o, j) =>
              i === j ||
              !hits({ x: d.x + next[0] - at[j][0], y: d.y + next[1] - at[j][1], r: d.r }, o, gap),
          ),
      )
      if (clear) at[i] = next
    })
  }
  let i = 0
  const parts = plan.parts.map((p) => placed(p, ...at[i++], 1))
  const trains = plan.trains.map((t) => placed({ gears: t }, ...at[i++], 1).gears)
  const b = plan.balance
  return { ...plan, parts, trains, balance: b && { x: b.x + at[i][0], y: b.y + at[i][1], r: b.r } }
}

/** Smaller gears can leave space for one more train. The best plan covers the most of the plate. */
function fullest(room: Room, wish: Wish, start: number, least: number): Plan | undefined {
  let best: Plan | undefined,
    unit = start,
    value = 0,
    tries = 0
  while (unit > least && (!best || (unit > best.unit * 0.6 && tries++ < 6))) {
    const plan = pack(room, wish, unit)
    if (plan) {
      const area =
        unit ** 2 *
        [...plan.parts.map((p) => p.gears), ...plan.trains]
          .flat()
          .reduce((s, g) => s + (g.r / unit) ** 2, 0)
      // A train more is worth a little size.
      const good = area * (1 + 0.05 * plan.trains.length)
      if (good > value) {
        best = plan
        value = good
      }
      if (wish.parts.length > 5 || plan.trains.length === wish.trains.length) break
    }
    unit *= best ? 0.93 : 0.95
  }
  return best
}

/** The largest gears for which all parts have a place. */
export function planOf(f: Frame, wish: Wish, most: number, least: number): Plan | undefined {
  const room = Room.of(f)
  // Gears of this size would fill the space, so there is no need to try larger ones.
  const need =
    wish.parts.reduce((s, p) => s + discsOf(p, TIP).reduce((a, d) => a + d.r * d.r * Math.PI, 0), 0) +
    (wish.trains[0] ?? []).reduce((s, t) => s + (t / wish.fine) ** 2 * Math.PI, 0)
  const plate = 3.7 * f.rx * f.ry
  let best: Plan | undefined
  if (wish.middle) {
    // Half of the steps go away with each try.
    const start = Math.min(most, Math.sqrt((0.56 * (plate - Math.PI * wish.middle.r ** 2)) / need))
    let from = 0,
      to = Math.floor(Math.log(least / start) / Math.log(0.95))
    while (from <= to) {
      const k = (from + to) >> 1
      const plan = pack(room, wish, start * 0.95 ** k)
      if (plan) [best, to] = [plan, k - 1]
      else from = k + 1
    }
  } else best = fullest(room, wish, Math.min(most, Math.sqrt((plate * 0.82) / Math.max(0.1, need))), least)
  if (!best) return undefined
  // The even spaces can have room for more trains.
  const plan = spread(room, best, wish.gap)
  const rest = wish.trains.flatMap((_, i) => (plan.kept.includes(i) ? [] : [i]))
  if (!rest.length || !plan.balance) return plan
  const left = room.copy()
  const all = [...plan.parts, ...plan.trains.map((gears) => ({ gears }))].flatMap((p) =>
    discsOf(p, TIP * plan.unit),
  )
  left.take([...all, plan.balance], wish.gap * 0.6, 3 * plan.unit)
  for (const i of rest) add(left, plan, wish.trains, i, wish.fine, wish.gap, -Infinity)
  return spread(room, plan, wish.gap)
}
