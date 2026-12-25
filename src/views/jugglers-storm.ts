import { random } from '../scene/geometry.js'
import type { Ball } from './jugglers-load.js'

/**
 * The balls of one owner in the air. They are on arcs that go from hand to hand, one above the other, with the
 * largest balls near the hands. All storms are equally wide, so the height of a storm is the load. The area of
 * a ball is its size, on one scale for all. So a storm with small balls has more air in it.
 */

/** A ball in its place. In a storm, the lower edge of the lowest arc is at 0, 0, and the storm goes up. */
export interface Placed {
  ball: Ball
  x: number
  y: number
  r: number
}

/** A ball that is too small to see gets this radius. */
const smallest = 1.15
export const radiusOf = (size: number, scale: number) => Math.max(smallest, scale * Math.sqrt(size))

/** How far an arc falls from its middle to its sides. There, its slope is one to one. */
export const fall = (x: number, width: number) => (x * x) / width

/** The largest ball first. */
export const bySize = (balls: readonly Ball[]) =>
  [...balls].sort((a, b) => b.size - a.size || a.node.index - b.node.index)

/** The same domain is at the same side of each arc, so its colour stays together. */
const byDomain = (a: Ball, b: Ball) =>
  a.node.domain.tone - b.node.domain.tone ||
  Number(!a.weak) - Number(!b.weak) ||
  a.node.index - b.node.index

interface Stack {
  /** The number of the first ball of each arc. */
  starts: number[]
  x: Float64Array
  y: Float64Array
  high: number
}

/**
 * One storm that can be packed again with more or less air. `air` is the distance between two balls: 1 is
 * when they touch. The layout asks for this many times, so it does not make new balls.
 */
export class Storm {
  private readonly line: Ball[]
  private readonly place = new Map<Ball, number>()

  constructor(
    balls: readonly Ball[],
    private readonly width: number,
  ) {
    this.line = bySize(balls)
    ;[...balls].sort(byDomain).forEach((b, i) => this.place.set(b, i))
  }

  /** The size of the largest ball. */
  get largest() {
    return this.line[0].size
  }

  /** The balls of each arc. When the next one does not fit, a ball that is a little smaller can take its place. */
  private rows(scale: number, air: number): Ball[][] {
    const { line, width } = this
    const wide = line.map((b) => 2 * radiusOf(b.size, scale) * air)
    const done = new Uint8Array(line.length)
    const rows: Ball[][] = []
    for (let from = 0; from < line.length; from++) {
      if (done[from]) continue
      const row = [line[from]]
      done[from] = 1
      let room = width + 1e-6 - wide[from]
      // The search stops early, so a storm with many balls is as fast as one with few.
      for (let i = from + 1, tries = 0; i < line.length && tries < 40; i++) {
        if (done[i]) continue
        if (wide[i] < wide[from] * 0.42) break
        if (wide[i] > room) {
          tries++
          continue
        }
        row.push(line[i])
        done[i] = 1
        room -= wide[i]
      }
      rows.push(row)
    }
    return rows
  }

  private pack(scale: number, air: number): { stack: Stack; order: Ball[]; r: Float64Array } {
    const { width } = this
    const count = this.line.length
    const starts: number[] = []
    const rows = this.rows(scale, air)
    let first = 0
    for (const row of rows) {
      starts.push(first)
      first += row.length
    }
    const order: Ball[] = []
    const r = new Float64Array(count),
      x = new Float64Array(count),
      y = new Float64Array(count)
    let high = 0
    starts.forEach((from, k) => {
      const to = starts[k + 1] ?? count
      const row = rows[k].sort((a, b) => this.place.get(a)! - this.place.get(b)!)
      order.push(...row)
      let full = 0
      for (let i = from; i < to; i++) full += 2 * (r[i] = radiusOf(order[i].size, scale))
      const wide = (width - full) / row.length
      // The last arc can have few balls. They stay together in the middle.
      const gap = to < count ? wide : Math.min(wide, (full / row.length) * (air - 0.88))
      let at = -(full + gap * row.length) / 2
      for (let i = from; i < to; i++) {
        x[i] = at + gap / 2 + r[i]
        at += gap + 2 * r[i]
      }
      // The arc keeps its form and comes down until one of its balls is near a ball below it.
      let base = Infinity
      const below = starts[Math.max(0, k - 3)]
      for (let i = from; i < to; i++) {
        const own = fall(x[i], width)
        if (!k) base = Math.min(base, -r[i])
        for (let j = below; j < from; j++) {
          const near = (r[i] + r[j]) * air,
            dx = x[i] - x[j]
          if (dx < near && dx > -near) base = Math.min(base, y[j] - Math.sqrt(near * near - dx * dx) - own)
        }
      }
      for (let i = from; i < to; i++) {
        y[i] = base + fall(x[i], width)
        high = Math.max(high, r[i] - base)
      }
    })
    return { stack: { starts, x, y, high }, order, r }
  }

  /** The least height of these balls. */
  least(scale: number) {
    return this.pack(scale, 1.05).stack.high
  }

  /** The balls with an exact height. One ball is the least, so a very small load can be higher than its value. */
  at(scale: number, high: number): Placed[] {
    let lo = 1.05,
      hi = 2.6
    for (let i = 0; i < 9; i++) {
      const air = (lo + hi) / 2
      if (this.pack(scale, air).stack.high <= high) lo = air
      else hi = air
    }
    const { stack, order, r } = this.pack(scale, lo)
    // The number of arcs is a whole number, so the last step to the exact height is between the arcs. One arc
    // alone goes up as a whole.
    const extra = Math.max(0, high - stack.high)
    const base = (i: number) => stack.y[i] - fall(stack.x[i], this.width)
    const first = base(0),
      long = first - base(order.length - 1)
    return order.map((ball, i) => ({
      ball,
      x: stack.x[i],
      y: stack.y[i] - extra * (long > 0 ? (first - base(i)) / long : 1),
      r: r[i],
    }))
  }
}

/**
 * The balls that nobody has. Each one falls on the heap at the place where it comes to rest lowest, and the
 * middle of the heap is a little better than its sides. The floor is at 0.
 */
export function heap(balls: readonly Ball[], half: number, scale: number): Placed[] {
  const next = random('heap')
  // The large ones fall first, but not in a strict order.
  const list = bySize(balls)
    .map((ball, i) => ({ ball, key: i / balls.length + next() * 0.7 }))
    .sort((a, b) => a.key - b.key)
  const bin = Math.max(4, 2.06 * Math.max(...balls.map((b) => radiusOf(b.size, scale))))
  const bins = new Map<number, Placed[]>()
  const out: Placed[] = []
  const tries = 56
  for (const { ball } of list) {
    const r = radiusOf(ball.size, scale)
    const wide = Math.max(1, half - r)
    let best: Placed | undefined,
      cost = Infinity
    for (let i = 0; i < tries; i++) {
      const x = ((i + next()) / tries - 0.5) * 2 * wide
      const at = Math.floor(x / bin)
      let y = -r
      for (let k = at - 1; k <= at + 1; k++)
        for (const q of bins.get(k) ?? []) {
          const far = (r + q.r) * 1.03,
            dx = x - q.x
          if (dx < far && dx > -far) y = Math.min(y, q.y - Math.sqrt(far * far - dx * dx))
        }
      const v = -y + 0.75 * Math.abs(x) * Math.sqrt(Math.abs(x) / half)
      if (v < cost) {
        cost = v
        best = { ball, x, y, r }
      }
    }
    out.push(best!)
    const at = Math.floor(best!.x / bin)
    // Only the balls at the top of the heap can touch the next one.
    bins.set(at, [...(bins.get(at) ?? []), best!].sort((a, b) => a.y - b.y).slice(0, 12))
  }
  return out
}
