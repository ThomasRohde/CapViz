import type { Node } from '../model/types.js'
import { clamp, range } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import { meet, squareAt } from './ladders-board.js'
import type { Board } from './ladders-board.js'
import { write } from './ladders-names.js'
import type { Written } from './ladders-names.js'
import { Ground, slither } from './ladders-snake.js'
import type { Place } from './ladders-squares.js'
import type { Context } from './view.js'

/** The height of the upper line of a square, with its number. */
export const headOf = (board: Board) => Math.min(19, board.h * 0.24)
/** The space for the name in a square. */
export const innerOf = (board: Board, i: number): Box => {
  const b = squareAt(board, i),
    head = headOf(board)
  return { x: b.x + 7, y: b.y + head + 2, width: b.width - 13, height: board.h - head - 6 }
}
/** Points on a straight line, at almost equal distances. */
export const dots = (a: Point, b: Point, step = 5): Point[] => {
  const k = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step))
  return range(k + 1).map((i) => [a[0] + ((b[0] - a[0]) * i) / k, a[1] + ((b[1] - a[1]) * i) / k])
}

/**
 * The way of each ladder and each snake, and then the place of each name. The snakes and the ladders go
 * round the names, and the names take the part of their square that stays free.
 */
export function route(
  c: Context,
  board: Board,
  wide: number,
  plan: { places: readonly Place[]; tops: readonly number[] },
  falls: readonly { strong: Node; weak: Node; weight: number }[],
  climbs: readonly { node: Node }[],
  /** The signs of the levels. They must stay clear. */
  signs: readonly Box[],
  /** How strongly a snake keeps away from the names, and at which distance. */
  [care, away]: readonly [number, number],
) {
  const { places, tops } = plan
  const size = places.length
  const spot = new Map(places.flatMap((p, i) => (p.node ? [[p.node, i] as const] : [])))
  const ends = new Set([...falls.flatMap((f) => [f.strong, f.weak]), ...climbs.map((x) => x.node)])
  const tiny = Math.max(c.width < 1000 ? 7.5 : 9.5, c.smallest)
  const head = headOf(board)
  // Large squares have larger names.
  const roomy = clamp(Math.min(board.w / 116, board.h / 84), 1, 1.3)
  const strongAt = (i: number) => ends.has(places[i]?.node as Node)
  const pen = (strong: boolean) => ({
    text: c.text,
    max: Math.max((strong ? 13.5 : 12.5) * roomy, tiny),
    min: strong ? Math.max(tiny, c.width < 1000 ? 8.5 : 11) : tiny,
    weight: strong ? 700 : 500,
  })
  // A ladder stands on the name of its capability, and the tail of a snake ends above it. A head
  // comes below the name. So each end of a snake or a ladder is easy to read.
  const heads = new Set(falls.map((f) => f.strong))
  const lowName = (i: number) => strongAt(i) && !heads.has(places[i].node!)
  // Before the snakes look for their way, each name is narrow, so that a part of its square stays free.
  const texts = places.map(({ node }, i): Box | undefined => {
    if (!node) return undefined
    const box = innerOf(board, i)
    const p = { ...pen(strongAt(i)), lines: 4, leading: 1.05 }
    const f =
      c.text.fit(node.short, { ...p, ...box, width: box.width * 0.72, min: p.max * 0.8 }) ??
      c.text.fit(node.short, { ...p, ...box, min: p.max * 0.8 }) ??
      c.text.place(node.short, { ...p, ...box })
    const y = lowName(i) ? box.y + box.height - f.height : box.y
    return { x: box.x, y, width: f.width, height: f.height }
  })
  const unit = Math.min(board.h, board.w * 0.8)
  const broad = clamp(unit * 0.21, 9, 22)
  const inSquare = (i: number, u: number, v: number): Point => {
    const b = squareAt(board, i)
    return [b.x + b.width * u, b.y + b.height * v]
  }
  // Ladders first: they are straight, and the snakes go round them.
  const ground = new Ground(wide, c.height)
  texts.forEach((t, i) => t && ground.box(t, strongAt(i) ? Math.max(9, care) : care, away))
  range(size).forEach((i) => {
    const b = squareAt(board, i)
    ground.box({ x: b.x + 5, y: b.y + 4, width: 26, height: head - 4 }, 1.5)
    if (places[i].others) ground.box(innerOf(board, i), 6)
    if (strongAt(i)) ground.box({ x: b.x + b.width - 28, y: b.y + 3, width: 24, height: head - 2 }, 5)
  })
  for (const s of signs) ground.box(s, 5)
  /** How far down in a square a ladder stands or a tail ends, as a part of its height. */
  const floor = (i: number) =>
    lowName(i) ? Math.max(0.42, 1 - ((texts[i]?.height ?? 0) + 11) / board.h) : 0.86

  const ways: [Point, Point][] = []
  climbs.forEach((x, k) => {
    const i = spot.get(x.node)!,
      j = tops[k]
    const edge = (broad / 2 + 5) / board.w
    const across = [0, 0.14, 0.32, 0.5, 0.68, 0.86, 1].map((u) => edge + (1 - 2 * edge) * u)
    /** Two ladders that cross are hard to follow. */
    const crossed = (a: Point, b: Point) => ways.filter(([p, q]) => meet(a, b, p, q)).length
    let best = Infinity,
      way: [Point, Point] = [inSquare(i, 0.5, floor(i)), inSquare(j, 0.5, 0.42)]
    for (const u of across)
      for (const w of across) {
        const a = inSquare(i, u, floor(i)),
          b = inSquare(j, w, 0.42)
        const cost = dots(a, b, 6).reduce(
          (sum, [px, py]) =>
            sum + ground.at(px - broad / 2, py) + ground.at(px + broad / 2, py) + ground.at(px, py),
          // A ladder leans a little when it has the space.
          300 * crossed(a, b) +
            Math.abs(a[0] - b[0]) * 0.05 +
            6 * Math.max(0, 1 - Math.abs(a[0] - b[0]) / (0.2 * board.w)),
        )
        if (cost < best) {
          best = cost
          way = [a, b]
        }
      }
    ground.trail(dots(way[0], way[1]), broad * 0.8, 3.2)
    ground.trail(dots(way[0], way[1]), broad * 1.6, 1.2)
    ways.push(way)
  })

  // A thick snake is worse. The worst one looks for its way first.
  const heavy = Math.max(...falls.map((f) => f.weight), 1e-9)
  const bodies = falls.map((f) => {
    const i = spot.get(f.strong)!,
      j = spot.get(f.weak)!
    const thick = Math.min(150, unit) * (0.12 + 0.1 * (f.weight / heavy))
    const pick = (at: number, other: number, down: number) => {
      const near = [0.28, 0.5, 0.72].map((u) => inSquare(at, u, down))
      const [ox] = inSquare(other, 0.5, 0.5)
      return near.sort(
        (p, q) =>
          ground.at(...p) + Math.abs(p[0] - ox) * 0.002 - ground.at(...q) - Math.abs(q[0] - ox) * 0.002,
      )[0]
    }
    // The head comes below the name, also when the name has some lines.
    const neck = clamp((head + (texts[i]?.height ?? 0) + thick * 0.7) / board.h, 0.76, 0.92)
    const points = slither(ground, pick(i, j, neck), pick(j, i, floor(j)), thick, unit)
    ground.trail(points, thick * 0.75, 4.5)
    ground.trail([points[0]], thick * 1.6, 4.5)
    return { points, thick }
  })

  // Now each name takes the part of its square that the snakes and the ladders leave free.
  const used = new Ground(wide, c.height)
  bodies.forEach((b) => {
    used.trail(b.points, b.thick * 0.5 + 3, 1)
    used.trail([b.points[0]], b.thick * 1.3, 1)
  })
  ways.forEach(([a, b]) => used.trail(dots(a, b), broad * 0.5 + 4, 1))
  const covered = used.sums()
  const names = range(size).map((i): Written | undefined => {
    const { node } = places[i]
    return node && write(node.short, innerOf(board, i), pen(strongAt(i)), covered, lowName(i))
  })
  // The number stands on the upper line. It also needs a free part.
  const number = (i: number) => {
    const b = squareAt(board, i)
    return Math.min(
      ...range(6).map((k) => covered(b.x + 7 + ((b.width - 42) * k) / 5, b.y + head - 12, 28, 10)),
    )
  }
  const hidden = names.reduce((sum, x, i) => sum + (x?.hidden ?? 0) + number(i), 0)
  // Ladders that cross, or that are very near, are difficult to follow.
  const near = ([a, b]: [Point, Point], shift: number): [Point, Point] => [
    [a[0] + shift, a[1]],
    [b[0] + shift, b[1]],
  ]
  const crossed = ways.reduce(
    (sum, w, k) =>
      sum +
      ways.slice(0, k).filter(([p, q]) => [-broad, 0, broad].some((d) => meet(...near(w, d), p, q))).length,
    0,
  )
  return { ends, bodies, ways, names, covered, hidden, crossed, broad }
}
