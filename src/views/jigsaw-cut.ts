import { mean, random } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'

/**
 * The saw. It cuts a set of boxes that touch each other into pieces of a jigsaw puzzle. Two neighbours share one
 * curve, so there is never a gap or an overlap between them. A side without a neighbour stays straight.
 */

/** A box before the saw. A knob goes from the higher rank into the lower one, so a name keeps all its room. */
export interface Blank {
  box: Box
  rank: number
}

/**
 * A line has two points. A knob has ten: the first point, and three curves with three points each. A small knob
 * has six: a line to its neck, one curve, and a line. Nobody sees the difference, and the file is much smaller.
 */
type Edge = Point[]
/** The place where a knob is farthest from its line, or undefined for a line. */
export function tipOf(e: Edge): Point | undefined {
  if (e.length < 3) return undefined
  if (e.length > 6) return e[4]
  const [, a, b, c, d] = e
  return [0, 1].map((i) => (a[i] + d[i] + 3 * (b[i] + c[i])) / 8) as Point
}
interface Sides {
  top: Edge[]
  right: Edge[]
  bottom: Edge[]
  left: Edge[]
}

/** A finished piece: its edges in the direction of the clock, and its box without the knobs. */
export interface Piece {
  box: Box
  edges: Edge[]
  /** The outline as an SVG path. */
  d: string
}

/** Neighbours meet only when their numbers are equal, so all numbers have two decimals. */
export const exact = (v: number) => Math.round(v * 100) / 100
const right = (b: Box) => exact(b.x + b.width)
const bottom = (b: Box) => exact(b.y + b.height)

/** The curve between `lo` and `hi`. Along is the direction of the line, and across is the way of the knob. */
function edge(
  at: (along: number, across: number) => Point,
  lo: number,
  hi: number,
  thick: number,
  way: number,
  next: () => number,
): Edge {
  const long = hi - lo
  // The size of the knob comes from the smaller neighbour, so that it never goes through a piece.
  const size = Math.min(long, thick * 1.1, 26 + thick * 0.45)
  if (size < 6.4 || long < 7) return [at(lo, 0), at(hi, 0)]
  const vary = (by: number) => (next() * 2 - 1) * by
  const neck = 0.1 + vary(0.008)
  const mid = (lo + hi) / 2 + vary(0.05) * long
  const [lean, lift, twist] = [vary(0.03), vary(0.02), vary(0.04)]
  const u = (k: number) => mid + (k + lean) * size
  const v = (k: number) => way * (k + lift) * size
  if (size < 18) {
    const bend = way * vary(0.05) * size
    return [
      at(lo, 0),
      at(u(-1.05 * neck), bend),
      at(u(-4.7 * neck - twist), v(3.7 * neck)),
      at(u(4.7 * neck - twist), v(3.7 * neck)),
      at(u(1.05 * neck), bend),
      at(hi, 0),
    ]
  }
  return [
    at(lo, 0),
    at(lo + 0.2 * long, way * vary(0.05) * size),
    at(u(twist), v(-neck)),
    at(u(-neck), v(neck)),
    at(u(-2 * neck - twist), v(3 * neck)),
    at(u(2 * neck - twist), v(3 * neck)),
    at(u(neck), v(neck)),
    at(u(twist), v(-neck)),
    at(hi - 0.2 * long, way * vary(0.05) * size),
    at(hi, 0),
  ]
}

/** The pairs of neighbours along each line, with the part of the line that they share. */
function pairs(
  blanks: readonly Blank[],
  ends: (b: Box) => number,
  starts: (b: Box) => number,
  from: (b: Box) => number,
  to: (b: Box) => number,
) {
  const lines = new Map<number, { before: number[]; after: number[] }>()
  const line = (v: number) => lines.get(v) ?? lines.set(v, { before: [], after: [] }).get(v)!
  blanks.forEach(({ box }, i) => {
    line(ends(box)).before.push(i)
    line(starts(box)).after.push(i)
  })
  const out: { a: number; b: number; lo: number; hi: number; line: number }[] = []
  for (const [v, { before, after }] of lines) {
    const order = (p: number, q: number) => from(blanks[p].box) - from(blanks[q].box)
    before.sort(order)
    after.sort(order)
    for (let i = 0, j = 0; i < before.length && j < after.length; ) {
      const p = blanks[before[i]].box,
        q = blanks[after[j]].box
      const lo = Math.max(from(p), from(q)),
        hi = Math.min(to(p), to(q))
      if (hi - lo > 0.005) out.push({ a: before[i], b: after[j], lo, hi, line: v })
      if (to(p) <= to(q)) i++
      else j++
    }
  }
  return out
}

export function saw(blanks: readonly Blank[], seed: string): Piece[] {
  const sides = blanks.map((): Sides => ({ top: [], right: [], bottom: [], left: [] }))
  const next = random(seed)
  const wayOf = (a: number, b: number) => {
    const by = blanks[a].rank - blanks[b].rank
    const chance = next() < 0.5 ? 1 : -1
    return Math.sign(by) || chance
  }
  for (const { a, b, lo, hi, line } of pairs(
    blanks,
    bottom,
    (q) => q.y,
    (q) => q.x,
    right,
  )) {
    const thick = Math.min(blanks[a].box.height, blanks[b].box.height)
    const e = edge((s, t) => [s, line + t], lo, hi, thick, wayOf(a, b), next)
    sides[a].bottom.push(e)
    sides[b].top.push(e)
  }
  for (const { a, b, lo, hi, line } of pairs(
    blanks,
    right,
    (q) => q.x,
    (q) => q.y,
    bottom,
  )) {
    const thick = Math.min(blanks[a].box.width, blanks[b].box.width)
    const e = edge((s, t) => [line + t, s], lo, hi, thick, wayOf(a, b), next)
    sides[a].right.push(e)
    sides[b].left.push(e)
  }
  const back = (list: Edge[]) => list.map((e) => [...e].reverse()).reverse()
  return blanks.map(({ box }, i) => {
    const s = sides[i]
    const [x0, y0, x1, y1] = [box.x, box.y, right(box), bottom(box)]
    const straight = (list: Edge[], a: Point, b: Point): Edge[] => (list.length ? list : [[a, b]])
    const edges = [
      ...straight(s.top, [x0, y0], [x1, y0]),
      ...straight(s.right, [x1, y0], [x1, y1]),
      ...straight(back(s.bottom), [x1, y1], [x0, y1]),
      ...straight(back(s.left), [x0, y1], [x0, y0]),
    ]
    return { box, edges, d: outline(edges) }
  })
}

/**
 * The edges of a piece as an SVG path. One decimal is enough on a screen. Each point is relative to the end of the
 * curve before it, so its numbers are short: a picture can have some thousand pieces.
 */
function outline(edges: readonly Edge[]) {
  // The numbers are tenths of a pixel, so that the small errors do not add up along the outline.
  const tenth = ([x, y]: Point): Point => [Math.round(x * 10), Math.round(y * 10)]
  const short = (v: number) => String(v / 10).replace(/^(-?)0\./, '$1.')
  let at = tenth(edges[0][0])
  let d = 'M' + short(at[0]) + ' ' + short(at[1])
  const add = (command: string, points: readonly Point[]) => {
    const to = points.map(tenth)
    const numbers = to.flatMap(([x, y]) => [short(x - at[0]), short(y - at[1])])
    d += command + numbers.reduce((a, v) => a + (v[0] === '-' ? '' : ' ') + v).trim()
    at = to[to.length - 1]
  }
  for (const e of edges) {
    if (e.length === 2) add('l', e.slice(1))
    else if (e.length === 6) {
      add('l', [e[1]])
      add('c', e.slice(2, 5))
      add('l', [e[5]])
    } else for (let i = 1; i < e.length; i += 3) add('c', e.slice(i, i + 3))
  }
  return d + 'z'
}
/** Move each point of a piece, for example to turn it. */
export const moved = (p: Piece, to: (q: Point) => Point) => outline(p.edges.map((e) => e.map(to)))

/** The middle of a piece, away from the knobs that come into it from above and from below. */
export function middleOf(p: Piece): Point {
  const { x, y, width, height } = p.box
  const near = p.edges.map(tipOf).filter((q) => q !== undefined)
  const inside = near.filter(
    (q) => Math.abs(q[0] - x - width / 2) < width * 0.2 && q[1] > y && q[1] < y + height,
  )
  const above = inside.some((q) => q[1] < y + height / 2),
    below = inside.some((q) => q[1] > y + height / 2)
  const by = above === below ? 0 : (above ? 1 : -1) * Math.min(width, height) * 0.09
  return [x + width / 2, mean([y, y + height]) + by]
}
