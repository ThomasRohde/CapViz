import { clamp } from '../scene/geometry.js'
import type { Point, Polygon } from '../scene/geometry.js'
import { outlines } from '../scene/contour.js'

/**
 * The geometry of a cell that divides. The two cells lie along `u`, and `v` goes across. A wide space
 * uses `u` from left to right, and a tall space uses it from top to bottom.
 */
export interface Cell {
  u: number
  v: number
  /** Half of the size along `u` and along `v`. */
  a: number
  b: number
}
export interface Body {
  /** Room for the circle and its name. */
  room: number
  /** Where it wants to be. */
  home: Point
  /** How strong it goes there, from 0 to 1. */
  pull: number
  /** 0 for the cell that stays, 1 for the cell that leaves. */
  side: 0 | 1
  u: number
  v: number
}

/** `Math.hypot` is slow, and the settling asks for some millions of distances. */
const long = (x: number, y: number) => Math.sqrt(x * x + y * y)

/** About the distance to an ellipse. It is negative inside. */
const ellipse = (c: Cell, u: number, v: number) => {
  const x = (u - c.u) / c.a,
    y = (v - c.v) / c.b
  const q = long(x, y)
  const slope = long(x / c.a, y / c.b)
  return slope < 1e-9 ? -Math.min(c.a, c.b) : (q * (q - 1)) / slope
}
const soft = (a: number, b: number, k: number) => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1)
  return b + (a - b) * h - k * h * (1 - h)
}

/** The distance to the skin of both cells and the waist between them. It is negative inside. */
export function skin(cells: readonly [Cell, Cell], waist: number) {
  const [l, r] = cells
  const round = Math.min(l.a, l.b, r.a, r.b)
  return (u: number, v: number) => {
    // A living cell is never an exact ellipse.
    const wobble = 2.4 * Math.sin(u * 0.009 + 1.3) * Math.sin(v * 0.011 + 0.4)
    const one = ellipse(l, u, v) + wobble,
      two = ellipse(r, u, v) + wobble
    if (waist <= 0) return Math.min(one, two)
    // The waist gets narrow inside the cells, so that it does not push their skin out.
    const deep = Math.max(l.u + l.a - u, u - (r.u - r.a), 0) / Math.max(l.a, r.a)
    const neck = Math.max(
      Math.abs(v - l.v) - (waist / 2) * (1 - 0.8 * Math.min(1, deep) ** 2),
      l.u - u,
      u - r.u,
    )
    return soft(soft(one, neck, round * 0.34), two, round * 0.34)
  }
}

/** The outlines of the places that are deeper than each of some values. */
export function contours(
  depth: (u: number, v: number) => number,
  width: number,
  height: number,
  depths: readonly number[],
): Polygon[][] {
  const grid = clamp(Math.sqrt((width * height) / 26000), 4, 9)
  const nx = Math.ceil(width / grid) + 1,
    ny = Math.ceil(height / grid) + 1
  const field = new Float64Array(nx * ny)
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) field[j * nx + i] = depth(i * grid, j * grid)
  return depths.map((d) =>
    outlines(field, nx, ny, d)
      .filter((p) => p.length > 12)
      .map((p) => p.map((q): Point => [q[0] * grid, q[1] * grid])),
  )
}

export interface World {
  /** Places that a body cannot enter: the two nuclei and the open room of the threads. */
  closed: readonly (readonly Cell[])[]
  far: (u: number, v: number) => number
  /** The two sides of the waist. */
  edge: readonly [number, number]
  gap: number
}

/** Move the bodies until each one has its room inside its own cell and outside the closed places. */
export function settle(bodies: readonly Body[], world: World, steps: number) {
  const { closed, far, edge, gap } = world
  // In the order along `u`, each body only looks at the ones near it. In a large model, a few large
  // ones would make the search wide for all, so they look for themselves.
  const sizes = bodies.map((b) => b.room).sort((a, b) => a - b)
  const limit = bodies.length > 300 ? 2.2 * sizes[bodies.length >> 1] : Infinity
  const big = bodies.filter((b) => b.room > limit)
  const line = bodies.filter((b) => b.room <= limit)
  const largest = line.reduce((a, b) => Math.max(a, b.room), 0)
  // How deep each body was in its cell, and where. It cannot touch the skin before it goes that far.
  const deep = new Map(bodies.map((b) => [b, { u: b.u, v: b.v, by: 0 }]))
  const still = bodies.every((b) => !b.pull)
  let moved = false
  const part = (p: Body, q: Body) => {
    if (p.side !== q.side) return
    const du = q.u - p.u,
      dv = q.v - p.v
    const want = p.room + q.room + gap
    if (dv >= want || dv <= -want) return
    const d2 = du * du + dv * dv
    if (d2 >= want * want) return
    moved = true
    const d = Math.sqrt(d2) || 0.01
    const push = ((want - d) / d) * 0.8
    // The small one goes farther.
    const share = q.room / (p.room + q.room)
    p.u -= du * push * share
    p.v -= dv * push * share
    q.u += du * push * (1 - share)
    q.v += dv * push * (1 - share)
  }
  for (let t = 0; t < steps; t++) {
    moved = false
    // The wish to go home ends before the last steps, which only make room.
    const calm = Math.max(0, 1 - t / (steps * 0.7))
    for (const b of bodies) {
      b.u += (b.home[0] - b.u) * b.pull * calm * 0.12
      b.v += (b.home[1] - b.v) * b.pull * calm * 0.12
    }
    line.sort((p, q) => p.u - q.u)
    for (let i = 0; i < line.length; i++) {
      const p = line[i]
      const end = p.room + largest + gap
      for (let j = i + 1; j < line.length && line[j].u - p.u <= end; j++) part(p, line[j])
    }
    big.forEach((p, i) => {
      for (const q of line) part(p, q)
      for (let j = i + 1; j < big.length; j++) part(p, big[j])
    })
    for (const b of bodies) {
      for (const core of closed[b.side]) {
        const x = (b.u - core.u) / (core.a + b.room + gap),
          y = (b.v - core.v) / (core.b + b.room + gap)
        if (x * x + y * y >= 1) continue
        moved = true
        const q = long(x, y) || 0.01
        b.u = core.u + (b.u - core.u) / q
        b.v = core.v + (b.v - core.v) / q
      }
      // Go back inside along the slope of the skin.
      const last = deep.get(b)!
      for (let k = 0; k < 2; k++) {
        if (last.by > 0 && long(b.u - last.u, b.v - last.v) < last.by * 0.7) break
        const out = far(b.u, b.v) + b.room + 13
        last.u = b.u
        last.v = b.v
        last.by = -out
        if (out <= 0) break
        moved = true
        const gu = far(b.u + 1, b.v) - far(b.u - 1, b.v),
          gv = far(b.u, b.v + 1) - far(b.u, b.v - 1)
        const g = long(gu, gv) || 1
        b.u -= (gu / g) * out
        b.v -= (gv / g) * out
      }
      b.u = b.side ? Math.max(b.u, edge[1] + b.room) : Math.min(b.u, edge[0] - b.room)
    }
    // Nothing wants to move, so the next steps would be the same.
    if (still && !moved) break
  }
}

/** How far a body goes into its neighbours, the closed places and the skin. It is zero or less when it is free. */
function squeeze(b: Body, u: number, v: number, bodies: readonly Body[], world: World, stop = Infinity) {
  let most = world.far(u, v) + b.room + 13
  for (const c of world.closed[b.side]) {
    if (most >= stop) return most
    const [a, d] = [c.a + b.room, c.b + b.room]
    const q = long((u - c.u) / a, (v - c.v) / d)
    if (q < 1) most = Math.max(most, (1 - q) * Math.min(a, d))
  }
  for (const o of bodies) {
    if (o === b || o.side !== b.side) continue
    if (most >= stop) return most
    most = Math.max(most, b.room + o.room - long(u - o.u, v - o.v))
  }
  return b.side ? Math.max(most, world.edge[1] + b.room - u) : Math.max(most, u - world.edge[0] + b.room)
}

/**
 * Some bodies can get stuck between a closed place and the skin. Take the worst ones out, and put each
 * one in the place with the most room near its home. It is true when a body moved.
 */
export function rescue(
  bodies: readonly Body[],
  world: World,
  cells: readonly [Cell, Cell],
  slack: number,
): boolean {
  const stuck = bodies
    .map((b) => ({ b, by: squeeze(b, b.u, b.v, bodies, world) }))
    .filter((x) => x.by > slack)
    .sort((x, y) => y.by - x.by)
    .slice(0, 8)
  for (const { b } of stuck) {
    const now = squeeze(b, b.u, b.v, bodies, world)
    if (now <= slack) continue
    const { u, v, a, b: high } = cells[b.side]
    let best = now - 1
    const to: Point = [b.u, b.v]
    for (let i = -14; i <= 14; i++)
      for (let j = -14; j <= 14; j++) {
        const p: Point = [u + (a * i) / 14, v + (high * j) / 14]
        const far = 0.02 * long(p[0] - b.home[0], p[1] - b.home[1])
        const cost = far + squeeze(b, p[0], p[1], bodies, world, best - far)
        if (cost < best) {
          best = cost
          ;[to[0], to[1]] = p
        }
      }
    ;[b.u, b.v] = to
  }
  return stuck.length > 0
}
