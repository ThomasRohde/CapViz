import { n } from '../scene/node.js'
import { range } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'

/** What a line must go round: a box, and how bad it is to go through it. */
export interface Block extends Box {
  cost: number
}
export interface Route {
  d: string
  to: Point
  /** Some points on the line, to keep other things away from it. */
  points: Point[]
  /** How much is in its way, and how much longer it is than a straight line. */
  cost: number
}
type Curve = readonly [Point, Point, Point, Point]

const steps = (count: number) =>
  range(count).map((i) => {
    const t = (i + 1) / (count + 1),
      u = 1 - t
    return [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]
  })
const whole = steps(27),
  half = steps(17)
const on = ([a, b, c, d]: Curve, k: readonly number[]): Point => [
  a[0] * k[0] + b[0] * k[1] + c[0] * k[2] + d[0] * k[3],
  a[1] * k[0] + b[1] * k[1] + c[1] * k[2] + d[1] * k[3],
]
const between = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1])
/** The length of the three straight parts is near enough to the length of the curve. */
const longer = (q: Curve) => between(q[0], q[1]) + between(q[1], q[2]) + between(q[2], q[3])

const firsts = [0.25, 0.45, 0.7]
const bends = [0, -0.16, 0.16, -0.34, 0.34, -0.55, 0.55, -0.8, 0.8]
const lasts = [0.12, 0.3, 0.55]
const lifts = [0, -0.2, 0.2, -0.42, 0.42]

/**
 * A curve from a person outside to a card on the table. It tries a few forms and both ends of each card,
 * and takes the one that goes through the fewest names, cards and chairs. When each of them goes through
 * something, it also tries curves by way of a point in the room. `way` is the direction in which the
 * line starts.
 */
export function route(
  from: Point,
  way: Point,
  cards: readonly Box[],
  blocks: readonly Block[],
  room: Box,
): Route {
  let best: Curve[] = []
  let least = Infinity
  const top = room.y + 8,
    low = room.y + room.height + 4,
    left = room.x - 30,
    right = room.x + room.width + 30
  /** What is in the way of a curve. It stops early when the line is already worse than the best one. */
  const trouble = (q: Curve, at: readonly number[][], cost: number) => {
    for (const k of at) {
      const [x, y] = on(q, k)
      // The line stays inside the walls. It comes in through the glass.
      if (x < left || x > right || y < top || y > low) cost += 2
      for (const b of blocks)
        if (x > b.x && x < b.x + b.width && y > b.y && y < b.y + b.height) cost += b.cost
      if (cost >= least) return Infinity
    }
    return cost
  }
  const ends = cards.flatMap((card) =>
    [-1, 1].map((side) => ({
      side,
      to: [side < 0 ? card.x : card.x + card.width, card.y + card.height / 2] as Point,
    })),
  )
  // A line that comes from below has more ways to turn to the side of the card.
  const across = way[0] ? 1 : 0.7
  for (const { side, to } of ends) {
    const far = between(from, to)
    for (const first of firsts)
      for (const bend of bends) {
        const p: Point = [
          from[0] + way[0] * far * first - way[1] * far * bend * across,
          from[1] + way[1] * far * first + Math.abs(way[0]) * far * bend,
        ]
        for (const last of lasts)
          for (const lift of lifts) {
            const q: Curve = [from, p, [to[0] + side * far * last, to[1] + far * lift], to]
            const cost = longer(q) / far - 1
            const all = cost < least ? trouble(q, whole, cost) : Infinity
            if (all < least) {
              least = all
              best = [q]
            }
          }
      }
  }
  if (least > 1.5)
    for (const { side, to } of ends) {
      const far = between(from, to)
      for (const i of range(13))
        for (const j of range(11)) {
          const mid: Point = [
            room.x + (room.width * (i + 0.5)) / 13,
            room.y + (room.height * (j + 0.5)) / 11,
          ]
          const a = between(from, mid),
            b = between(mid, to)
          // Half a unit more, because a line with two turns is harder to follow.
          if (a < 20 || b < 20 || (a + b) / far - 0.5 > least) continue
          for (const turn of [0, -0.5, 0.5]) {
            const angle = Math.atan2(to[1] - from[1], to[0] - from[0]) + turn
            const dx = Math.cos(angle),
              dy = Math.sin(angle)
            const one: Curve = [
              from,
              [from[0] + way[0] * a * 0.4, from[1] + way[1] * a * 0.4],
              [mid[0] - dx * a * 0.35, mid[1] - dy * a * 0.35],
              mid,
            ]
            const two: Curve = [
              mid,
              [mid[0] + dx * b * 0.35, mid[1] + dy * b * 0.35],
              [to[0] + side * b * 0.35, to[1]],
              to,
            ]
            const cost = (longer(one) + longer(two)) / far - 0.5
            if (cost >= least) continue
            const all = trouble(two, half, trouble(one, half, cost))
            if (all < least) {
              least = all
              best = [one, two]
            }
          }
        }
    }
  return {
    cost: least,
    to: best[best.length - 1][3],
    points: [from, ...best.flatMap((q) => [...half.map((k) => on(q, k)), q[3]])],
    d:
      'M' +
      from.map(n).join(' ') +
      best.map((q) => 'C' + [...q[1], ...q[2], ...q[3]].map(n).join(' ')).join(''),
  }
}

/** The number of times that lines with different starts go over each other. */
export function crossings(lines: readonly Route[]) {
  const side = (a: Point, b: Point, c: Point) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0
  let count = 0
  lines.forEach((one, i) => {
    for (const two of lines.slice(i + 1)) {
      const a = one.points,
        b = two.points
      if (a[0][0] === b[0][0] && a[0][1] === b[0][1]) continue
      for (let j = 1; j < a.length; j++)
        for (let k = 1; k < b.length; k++)
          if (
            side(a[j - 1], a[j], b[k - 1]) !== side(a[j - 1], a[j], b[k]) &&
            side(b[k - 1], b[k], a[j - 1]) !== side(b[k - 1], b[k], a[j])
          )
            count++
    }
  })
  return count
}
