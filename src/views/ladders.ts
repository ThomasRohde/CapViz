import type { Item, Node } from '../model/types.js'
import { clamp, overlap, range } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import { circle, g, line, n, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import type { Fitted } from '../scene/text.js'
import { arrange, boardsFor, middleOf, squareAt, tangle } from './ladders-board.js'
import type { Board, Pin, Span } from './ladders-board.js'
import { Ground, skins, slither, snake } from './ladders-snake.js'
import type { Skin } from './ladders-snake.js'
import { alive } from './alive.js'
import { halo, known, lower } from './parts.js'
import { count, decimal, defineView, list } from './view.js'
import type { Bound, Context, Data } from './view.js'

/** A strong capability that needs a weak one. */
interface Fall {
  strong: Node
  weak: Node
  drop: number
  weight: number
}
/** A capability that a programme changes, and the level where its target puts it. */
interface Climb {
  node: Node
  to: number
  rise: number
  work: Item[]
}

/** All links from a weak capability to a stronger one, the worst first. */
function fallsOf(data: Data, level: Bound, weight: Bound | undefined): Fall[] {
  return data.links
    .flatMap((l) => {
      const a = level.of(l.to),
        b = level.of(l.from)
      if (a === undefined || b === undefined || a <= b) return []
      const drop = (a - b) / (level.high - level.low || 1)
      return [{ strong: l.to, weak: l.from, drop, weight: drop * (0.2 + (weight?.part(l.to) ?? 0.8)) }]
    })
    .sort((a, b) => b.weight - a.weight || b.drop - a.drop)
}
/** A capability with the stronger ones that need it. */
interface Needed {
  weak: Node
  strong: Node[]
}
function neededBy(all: readonly Fall[]): Needed[] {
  const below = new Map<Node, Set<Node>>()
  for (const x of all) below.set(x.weak, (below.get(x.weak) ?? new Set<Node>()).add(x.strong))
  return [...below]
    .map(([weak, strong]) => ({ weak, strong: [...strong] }))
    .filter((x) => x.strong.length > 1)
    .sort((a, b) => b.strong.length - a.strong.length)
}

/** The worst snake for each strong capability. A weak one can hold two tails, because its square is small. */
function worst(all: readonly Fall[], most: number) {
  const out: Fall[] = []
  for (const f of all)
    if (
      out.length < most &&
      !out.some((o) => o.strong === f.strong) &&
      out.filter((o) => o.weak === f.weak).length < 2
    )
      out.push(f)
  return out
}

function climbsOf(data: Data, level: Bound, target: Bound | undefined, weight: Bound | undefined): Climb[] {
  if (!target) return []
  const items = data.set('programmes')?.items ?? []
  const all = known(data.atlas.leaves, level).flatMap(({ node, value }) => {
    const to = target.of(node)
    if (to === undefined || to <= value) return []
    return [{ node, to, rise: to - value, work: items.filter((i) => i.nodes.includes(node)) }]
  })
  const planned = all.filter((x) => x.work.length)
  return (planned.length ? planned : all).sort(
    (a, b) => b.rise - a.rise || (weight?.of(b.node) ?? 0) - (weight?.of(a.node) ?? 0),
  )
}

interface Zone {
  value: number
  from: number
  to: number
}
/** Squares of one level stand together. With many different values, a zone is a round part of the scale. */
function zonesOf(values: readonly number[], level: Bound) {
  const some = new Set(values).size
  const step = (level.high - level.low) / 10
  const zone = (v: number) =>
    some <= 10 ? v : level.low + Math.floor((v - level.low) / step + 1e-9) * step
  const zones: Zone[] = []
  values.forEach((v, i) => {
    const last = zones[zones.length - 1]
    if (last && last.value === zone(v)) last.to = i + 1
    else zones.push({ value: zone(v), from: i, to: i + 1 })
  })
  return { zone, zones }
}

/** Points on a straight line, at almost equal distances. */
const dots = (a: Point, b: Point, step = 5): Point[] => {
  const k = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step))
  return range(k + 1).map((i) => [a[0] + ((b[0] - a[0]) * i) / k, a[1] + ((b[1] - a[1]) * i) / k])
}

/** The way of the small snake in a list or in the legend. */
const little = (x: number, y: number) =>
  range(28).map((i): Point => [x + 27 - i * 0.98, y + 5 * Math.sin(i / 3.6 + 0.4)])

/** Two rails and rungs at equal distances. */
function ladder(foot: Point, top: Point, wide: number, color: string, pale: string, edge: string): Mark[] {
  const dx = top[0] - foot[0],
    dy = top[1] - foot[1]
  const long = Math.max(1, Math.hypot(dx, dy))
  const u: Point = [dx / long, dy / long]
  const P = (along: number, side: number): Point => [
    foot[0] + u[0] * along - u[1] * side,
    foot[1] + u[1] * along + u[0] * side,
  ]
  const seg = (a: Point, b: Point) => 'M' + a.map(n).join(' ') + 'L' + b.map(n).join(' ')
  const half = wide / 2
  const rails = seg(P(0, -half), P(long, -half)) + seg(P(0, half), P(long, half))
  const steps = Math.max(2, Math.round((long - wide * 0.6) / (wide * 0.62)))
  const rungs = range(steps)
    .map((i) => {
      const s = wide * 0.3 + ((long - wide * 0.6) * i) / (steps - 1)
      return seg(P(s, -half), P(s, half))
    })
    .join('')
  const round = { fill: 'none', 'stroke-linecap': 'round' } as const
  const rail = clamp(wide * 0.2, 2.4, 5.5)
  return [
    path(rails, { ...round, stroke: edge, 'stroke-width': rail + 3.6 }),
    path(rungs, { ...round, stroke: edge, 'stroke-width': rail * 0.8 + 3 }),
    path(rungs, { ...round, stroke: pale, 'stroke-width': rail * 0.8 }),
    path(rails, { ...round, stroke: color, 'stroke-width': rail }),
  ]
}

/** The squares after the strongest capability. They stand for the levels that nobody has today. */
function above(
  c: Context,
  level: Bound,
  target: Bound | undefined,
  zone: (v: number) => number,
  top: number,
  from: number,
  to: number,
): Zone[] {
  const room = to - from
  if (room < 1) return []
  const wishes = new Map<number, number>()
  const add = (v: number, k: number) => {
    const z = zone(v) > zone(top) ? zone(v) : level.high
    wishes.set(z, (wishes.get(z) ?? 0) + k)
  }
  if (top < level.high) add(level.high, 0)
  if (target)
    for (const l of c.atlas.leaves) {
      const t = target.of(l)
      if (t !== undefined && t > top) add(t, 1)
    }
  const levels = [...wishes].sort((a, b) => a[0] - b[0]).slice(-room)
  if (!levels.length) return [{ value: level.high, from, to }]
  const total = levels.reduce((a, x) => a + x[1], 0) || 1
  const spare = room - levels.length
  let at = from
  let used = 0
  return levels.map(([value, k], i) => {
    used += k
    const end = i === levels.length - 1 ? to : from + i + 1 + Math.round((spare * used) / total)
    const z = { value, from: at, to: end }
    at = end
    return z
  })
}

interface Landed extends Climb {
  /** The squares that stand for the target. */
  squares: number[]
}
/**
 * The longest ladders. Each one has a square of its own at the top, and none lies almost flat, because
 * a board with ladders on top of each other says nothing.
 */
function longest(
  board: Board,
  placed: readonly { node: Node; value: number }[],
  climbs: readonly Climb[],
  zone: (v: number) => number,
  free: readonly Zone[],
  most: number,
  /** Two values with a smaller difference are almost equal. */
  near: number,
): Landed[] {
  const same = (v: number) => placed.flatMap((p, i) => (p.value === v ? [i] : []))
  const landing = (to: number) => {
    const own = placed.flatMap((p, i) => (Math.abs(p.value - to) <= near ? [i] : []))
    if (own.length) return own
    const next = placed.findIndex((p) => p.value > to)
    if (next >= 0) return next > 0 ? [next - 1, next] : [next]
    const z = free.find((x) => x.value === zone(to)) ?? free[0]
    if (!z) return [placed.length - 1]
    // The first square of a level has its sign.
    const all = range(z.to - z.from).map((i) => z.from + i)
    return all.length > 4 ? all.slice(1) : all
  }
  const stands = (from: number[], to: number[]) =>
    from.some((i) =>
      to.some((j) => {
        const a = middleOf(board, i),
          b = middleOf(board, j)
        return Math.abs(a[0] - b[0]) < 1.25 * Math.abs(a[1] - b[1])
      }),
    )
  const out: Landed[] = []
  for (const x of climbs) {
    if (out.length === most) break
    const squares = landing(x.to)
    const taken = out.filter((o) => o.squares.some((q) => squares.includes(q))).length
    const from = same(x.to - x.rise)
    if (taken < squares.length && (stands(from, squares) || climbs.length < 3)) out.push({ ...x, squares })
  }
  return out
}

interface Plan {
  /** The capability in each square, from the weakest. */
  nodes: Node[]
  /** The square at the top of each ladder. */
  tops: number[]
  /** How hard the board is to read. */
  tangle: number
}
/** Give each capability a square. Only capabilities with the same value can change places. */
function settle(
  board: Board,
  placed: readonly { node: Node; value: number }[],
  falls: readonly Fall[],
  climbs: readonly Landed[],
  signs: ReadonlySet<number>,
  seed: string,
): Plan {
  const same = (v: number) => placed.flatMap((p, i) => (p.value === v ? [i] : []))
  const value = new Map(placed.map((p) => [p.node, p.value]))
  const ends = [...new Set([...falls.flatMap((f) => [f.strong, f.weak]), ...climbs.map((x) => x.node)])]
  const pins: Pin[] = ends.map((node) => ({ squares: same(value.get(node)!), shares: false }))
  climbs.forEach((x) => pins.push({ squares: x.squares, shares: true }))
  const spans: Span[] = [
    ...falls.map((f) => ({ from: ends.indexOf(f.strong), to: ends.indexOf(f.weak), ladder: false })),
    ...climbs.map((x, i) => ({ from: ends.indexOf(x.node), to: ends.length + i, ladder: true })),
  ]
  const at = arrange(board, pins, spans, signs, seed + 'board')
  const nodes: (Node | undefined)[] = placed.map(() => undefined)
  ends.forEach((node, i) => (nodes[at[i]] = node))
  const rest = placed.filter((p) => !ends.includes(p.node))
  for (let i = 0; i < nodes.length; i++) {
    if (nodes[i]) continue
    // The other capabilities keep the order of the model, so that a domain stays together.
    const k = rest.findIndex((p) => p.value === placed[i].value)
    nodes[i] = rest.splice(k, 1)[0].node
  }
  return { nodes: nodes as Node[], tops: at.slice(ends.length), tangle: tangle(board, at, spans) }
}

/** The board with the snakes and the ladders that stand on it. */
interface Game {
  board: Board
  falls: Fall[]
  climbs: Landed[]
  free: Zone[]
  plan: Plan
}
/**
 * Show as many snakes and ladders as a reader can follow. When too many of them cross, the last one of
 * the longer list goes, so that the worst snakes and the longest ladders always stay.
 */
function calm(
  boards: readonly Board[],
  snakes: number,
  ladders: number,
  make: (b: Board, s: number, l: number) => Game,
) {
  let best: Game | undefined
  const least = 3
  for (let s = snakes, l = ladders; ; ) {
    for (const b of boards) {
      const game = make(b, s, l)
      if (!best || game.plan.tangle < best.plan.tangle - 1e-9) best = game
      if (best.plan.tangle <= 1) return best
    }
    if (best && best.plan.tangle <= 3.2) return best
    if (s <= least && l <= least) return best!
    if (l > least && (l >= s || s <= least)) l--
    else s--
  }
}

export const ladders = defineView({
  id: 'ladders',
  title: 'Snakes and ladders',
  question: 'What can pull us down, and what lifts us up?',
  family: 'quality',
  limit: 130,
  guide:
    'The weakest capability is first. A snake goes from a strong capability down to a weak one that it needs. Thick snakes are worse. A ladder goes up to a target, with a programme if the model has any.',
  aspect: 1.6,
  channels: [
    {
      key: 'level',
      label: 'Place on the board',
      kind: 'measure',
      roles: ['maturity'],
      hint: 'Add the maturity of each capability.',
    },
    {
      key: 'links',
      label: 'Snakes',
      kind: 'links',
      hint: 'Add links between capabilities. A link goes from the capability that supplies to the one that needs it.',
    },
    {
      key: 'target',
      label: 'Top of the ladder',
      kind: 'measure',
      roles: ['target'],
      optional: true,
      hint: 'Add the target for the maturity.',
    },
    {
      key: 'weight',
      label: 'Importance',
      kind: 'measure',
      roles: ['importance'],
      optional: true,
      hint: 'Add the importance. It helps to choose the worst snakes.',
    },
    {
      key: 'programmes',
      label: 'Programmes',
      kind: 'set',
      roles: ['programmes'],
      optional: true,
      hint: 'Add a set of programmes with the capabilities that they change.',
    },
  ],
  params: (data) => [
    {
      key: 'show',
      label: 'Show',
      type: 'choice',
      options: [
        { value: 'both', label: 'Snakes and ladders' },
        { value: 'snakes', label: 'Only snakes' },
        ...(data.has('target') ? [{ value: 'ladders', label: 'Only ladders' }] : []),
      ],
      default: 'both',
    },
  ],
  draw(c) {
    const level = c.measure('level')
    const target = c.maybe('target')
    const weight = c.maybe('weight')
    const placed = known(c.atlas.leaves, level).sort((a, b) => a.value - b.value)
    const lost = c.atlas.leaves.filter((l) => level.of(l) === undefined)
    const size = placed.length
    const all = fallsOf(c, level, weight)
    const planned = climbsOf(c, level, target, weight)
    // One kind alone has room for more of them.
    const show = String(c.param('show'))
    const room = c.width * c.height
    const [manySnakes, manyLadders] =
      size <= 30 ? [4, 3] : room < 5e5 ? [5, 4] : size <= 60 || room < 9e5 ? [6, 5] : [8, 7]
    const most = show === 'snakes' ? 0 : manyLadders + (show === 'ladders' ? 4 : 0)
    const worse = show === 'ladders' ? 0 : manySnakes + (show === 'snakes' ? 4 : 0)

    const side = c.width >= 1180 && c.width / c.height > 1.3 ? clamp(c.width * 0.165, 226, 300) : 0
    const wide = c.width - (side ? side + 26 : 0)
    const top = placed[size - 1]?.value ?? level.high
    const beyond = planned.slice(0, most).filter((x) => x.to > top).length
    const need = Math.max(size > 3 ? 0 : 12, size + Math.max(beyond, Math.round(size * 0.08)))
    const { zone, zones } = zonesOf(
      placed.map((p) => p.value),
      level,
    )

    // Where each capability stands, and which snakes and ladders are on the board.
    const inputs = [level.id, target?.id, weight?.id, c.set('programmes')?.id, need, show].join(' ')
    const { board, falls, climbs, free, plan } = c.keep('game ' + inputs, () =>
      calm(boardsFor(wide, c.height, need), worse, most, (board, s, l) => {
        const falls = worst(all, s)
        const free = above(c, level, target, zone, top, size, board.columns * board.rows)
        const climbs = longest(board, placed, planned, zone, free, l, (level.high - level.low) * 0.03)
        const signs = new Set([...zones, ...free].map((z) => z.from))
        return { board, falls, climbs, free, plan: settle(board, placed, falls, climbs, signs, c.atlas.id) }
      }),
    )
    const squares = board.columns * board.rows
    const spot = new Map(plan.nodes.map((node, i) => [node, i]))
    const part = (v: number) => (v - level.low) / (level.high - level.low || 1)
    const zoneOf = (i: number) => [...zones, ...free].find((z) => i >= z.from && i < z.to)!
    const paint = (v: number) => c.tint(c.scale(0.02 + 0.66 * part(v)), c.theme.dark ? 0.3 : 0.26)
    const small = board.w < 60 || board.h < 36

    // The squares, with one tone for each level and a light change from square to square.
    const back: Mark[] = []
    const fills = range(squares).map((i) => {
      const { columns } = board
      const row = Math.floor(i / columns),
        k = i % columns
      const fill = paint(zoneOf(i).value)
      return i >= size
        ? c.tint(fill, (row + k) % 2 ? 0.62 : 0.72)
        : (row + k) % 2
          ? c.tint(fill, 0.16)
          : fill
    })
    const gap = small ? 1 : 1.6
    range(squares).forEach((i) => {
      const b = squareAt(board, i)
      const node = plan.nodes[i]
      const box = { x: b.x + gap / 2, y: b.y + gap / 2, width: b.width - gap, height: b.height - gap }
      const shape = rect(box.x, box.y, box.width, box.height, {
        rx: 3,
        fill: fills[i],
        'data-mark': node ? 1 : null,
      })
      back.push(node ? c.cap(node, box, {}, shape) : shape)
    })
    c.add(back, edges(c, board, [...zones, ...free]))

    // The way of the text in each square, before the snakes look for their way.
    const ends = new Set([...falls.flatMap((f) => [f.strong, f.weak]), ...climbs.map((x) => x.node)])
    const least = c.width < 1000 ? 7.5 : 9.5
    const head = small ? 0 : Math.min(19, board.h * 0.24)
    // Large squares have larger names.
    const roomy = clamp(Math.min(board.w / 116, board.h / 84), 1, 1.3)
    const names = plan.nodes.map((node): Fitted | undefined => {
      const strong = ends.has(node)
      if (small && !strong) return undefined
      return c.text.place(node.short, {
        width: small ? board.w * 2.4 : board.w - 13,
        height: small ? 30 : Math.max(least * 1.2, board.h - head - 5),
        max: (strong ? 13.5 : 12.5) * roomy,
        min: small ? Math.max(least, 9.5) : least,
        weight: strong ? 700 : 500,
        lines: small ? 2 : 3,
        leading: 1.05,
      })
    })
    const ground = new Ground(wide, c.height)
    // A ladder stands on the name of its capability, and the tail of a snake ends above it. A head
    // comes below the name. So each end of a snake or a ladder is easy to read.
    const heads = new Set(falls.map((f) => f.strong))
    const lowName = (i: number) => ends.has(plan.nodes[i]) && !heads.has(plan.nodes[i])
    const textAt = (i: number): Box => {
      const b = squareAt(board, i),
        f = names[i]
      if (!f) return { x: b.x + b.width / 2, y: b.y + b.height / 2, width: 0, height: 0 }
      return small
        ? {
            x: clamp(b.x + b.width / 2 - f.width / 2, 2, wide - f.width - 2),
            y: b.y + b.height / 2 - f.height / 2,
            width: f.width,
            height: f.height,
          }
        : {
            x: b.x + 7,
            y: lowName(i) ? b.y + b.height - f.height - 5 : b.y + head + 2,
            width: f.width,
            height: f.height,
          }
    }
    /** How far down in a square a ladder stands or a tail ends, as a part of its height. */
    const floor = (i: number) =>
      small ? 0.5 : lowName(i) ? Math.max(0.42, 1 - ((names[i]?.height ?? 0) + 11) / board.h) : 0.86
    names.forEach((f, i) => f && ground.box(textAt(i), ends.has(plan.nodes[i]) ? 9 : 5, 2))
    if (!small)
      range(size).forEach((i) => {
        const b = squareAt(board, i)
        ground.box({ x: b.x + 5, y: b.y + 4, width: 26, height: head - 4 }, 1.5)
        if (ends.has(plan.nodes[i]) || zones.some((z) => z.from === i))
          ground.box({ x: b.x + b.width - 30, y: b.y + 3, width: 26, height: head - 2 }, 5)
      })

    // Ladders first: they are straight, and the snakes go round them.
    const unit = Math.min(board.h, board.w * 0.8)
    const broad = clamp(unit * 0.27, 9, 26)
    const upright: Mark[][] = []
    const ways: [Point, Point][] = []
    const inSquare = (i: number, u: number, v: number): Point => {
      const b = squareAt(board, i)
      return [b.x + b.width * u, b.y + b.height * v]
    }
    climbs.forEach((x, k) => {
      const i = spot.get(x.node)!,
        j = plan.tops[k]
      let best = Infinity,
        way: [Point, Point] = [inSquare(i, 0.5, floor(i)), inSquare(j, 0.5, 0.42)]
      for (const u of [0.2, 0.35, 0.5, 0.65, 0.8])
        for (const w of [0.2, 0.35, 0.5, 0.65, 0.8]) {
          const a = inSquare(i, u, floor(i)),
            b = inSquare(j, w, small ? 0.5 : 0.42)
          const cost = dots(a, b, 6).reduce(
            (sum, [px, py]) =>
              sum + ground.at(px - broad / 2, py) + ground.at(px + broad / 2, py) + ground.at(px, py),
            Math.abs(a[0] - b[0]) * 0.05,
          )
          if (cost < best) {
            best = cost
            way = [a, b]
          }
        }
      ground.trail(dots(way[0], way[1]), broad * 0.7, 3.2)
      ways.push(way)
      upright.push(ladder(way[0], way[1], broad, c.theme.accent, c.tint(c.theme.accent, 0.25), c.ground))
    })

    // A thick snake is worse. The longest one looks for its way first.
    const heavy = Math.max(...falls.map((f) => f.weight), 1e-9)
    const skin = skins(c.theme.alert, c.theme.dark)
    const bodies = c.keep('ways ' + inputs, () => {
      const made: { points: Point[]; thick: number }[] = []
      falls.forEach((f) => {
        const i = spot.get(f.strong)!,
          j = spot.get(f.weak)!
        const thick = Math.min(150, unit) * (0.13 + 0.1 * (f.weight / heavy))
        const pick = (at: number, other: number, down: number) => {
          const near = [0.28, 0.5, 0.72].map((u) => inSquare(at, u, down))
          const [ox] = inSquare(other, 0.5, 0.5)
          return near.sort(
            (p, q) =>
              ground.at(...p) + Math.abs(p[0] - ox) * 0.002 - ground.at(...q) - Math.abs(q[0] - ox) * 0.002,
          )[0]
        }
        const points = slither(ground, pick(i, j, small ? 0.5 : 0.76), pick(j, i, floor(j)), thick, unit)
        ground.trail(points, thick * 0.75, 4.5)
        ground.trail([points[0]], thick * 1.6, 4.5)
        made.push({ points, thick })
      })
      return made
    })
    c.add(
      g({}, ...upright.flat()),
      ...bodies.map((b, k) =>
        g({}, ...snake(b.points, b.thick, skin[k % skin.length], c.ground, falls[k].strong.id)),
      ),
    )

    // Each name takes the part of its square that the snakes and the ladders leave free.
    const used = new Ground(wide, c.height)
    bodies.forEach((b) => {
      used.trail(b.points, b.thick * 0.6 + 2, 1)
      used.trail([b.points[0]], b.thick * 1.3, 1)
    })
    ways.forEach(([a, b]) => used.trail(dots(a, b), broad * 0.62, 0.7))
    const values = new Map(placed.map((p) => [p.node, p.value]))
    /** Where the colour sign and the number stand: at the left, or where no ladder or snake covers them. */
    const signAt = (b: Box, wide: number, taken: number) => {
      const room = Math.max(0, b.width - 14 - wide - taken)
      const tries = range(9).map((i) => {
        const u = i / 8
        const x = b.x + 7 + room * u
        const over = range(7).reduce((v, i) => v + used.at(x + (wide * i) / 6, b.y + head - 6), 0)
        return { x, cost: over + u * 0.4 }
      })
      return tries.reduce((p, q) => (q.cost < p.cost - 1e-9 ? q : p)).x
    }
    // On a board with small squares, a name is wider than its square, so it moves away from others.
    const said: Box[] = [...zones, ...free].map((z) => ({ ...squareAt(board, z.from) }))
    const clear = (at: Box): Box => {
      const tries = [0, 15, -15, 30, -30, 45, -45].map((dy) => ({ ...at, y: at.y + dy }))
      const box =
        tries.find((b) => b.y > 0 && b.y + b.height < c.height && !said.some((o) => overlap(b, o, 3))) ?? at
      said.push(box)
      return box
    }
    c.add(
      plan.nodes.map((node, i) => {
        const b = squareAt(board, i)
        const f = names[i]
        const strong = ends.has(node)
        const fill = c.on(fills[i])
        const first = zones.some((z) => z.from === i)
        const box = f && (small ? clear(textAt(i)) : lowName(i) ? textAt(i) : freePart(used, b, head, f))
        const number = String(i + 1)
        const numeral = Math.max(least, 10)
        const value = decimal(values.get(node)!)
        const taken = first
          ? tabWidth(c, b, small, level, zoneOf(i).value)
          : strong
            ? c.text.width(value, 12.5, 700) + 6
            : 0
        const x = small ? b.x + 7 : signAt(b, 13 + c.text.width(number, numeral), taken)
        return g(
          { 'data-cap': node.id },
          rect(b.x + gap / 2, b.y + gap / 2, b.width - gap, b.height - gap, {
            rx: 3,
            fill: fills[i],
            'fill-opacity': 0,
            'data-mark': 1,
          }),
          rect(x, b.y + (small ? 5 : head - 10), small ? 6 : 9, small ? 6 : 9, {
            rx: 2,
            fill: c.color(node),
            stroke: fills[i],
            'stroke-width': 1.5,
            'paint-order': 'stroke',
          }),
          !small &&
            c.label(x + 13, b.y + head - 2, number, numeral, {
              fill,
              'fill-opacity': 0.75,
              ...halo(fills[i], 2),
            }),
          first
            ? tab(c, b, head, small, level, zoneOf(i).value)
            : !small &&
                strong &&
                c.label(b.x + b.width - 7, b.y + head - 1, value, 12.5, {
                  'text-anchor': 'end',
                  'font-weight': 700,
                  fill,
                  ...halo(fills[i], 3),
                }),
          f &&
            box &&
            c.lines(
              small ? box.x + f.width / 2 : box.x,
              box.y + f.size * 0.82,
              f.lines,
              f.size,
              f.leading,
              {
                fill,
                'font-weight': strong ? 700 : 500,
                'text-anchor': small ? 'middle' : null,
                ...halo(fills[i], strong ? 3.6 : 2.8),
              },
            ),
        )
      }),
    )
    for (const z of free) {
      const b = squareAt(board, z.from)
      c.add(tab(c, b, head, small, level, z.value))
      if (small) continue
      const f = c.text.place('Nobody is here today', {
        width: board.w - 13,
        height: board.h - head - 5,
        max: 12.5,
        min: least,
        lines: 3,
        leading: 1.05,
      })
      const box = freePart(used, b, head, f)
      c.add(
        c.lines(box.x, box.y + f.size * 0.82, f.lines, f.size, f.leading, {
          fill: c.on(fills[z.from]),
          'fill-opacity': 0.8,
          ...halo(fills[z.from], 2.8),
        }),
      )
    }

    if (free.length && !small) {
      // The flag needs the room that a text in the last square leaves.
      const text = free[free.length - 1].from === squares - 1 ? 2.6 * 12.5 : 0
      const high = Math.min(38, board.h - head - text - 12)
      if (high > 18) c.add(flag(c, squareAt(board, squares - 1), used, high))
    }
    const needed = neededBy(all)
    notes(c, level, plan, all, needed)
    if (side)
      c.add(
        lists(
          c,
          wide + 26,
          side,
          level,
          [falls, all.length],
          [climbs, planned.length],
          needed,
          (k) => skin[k % skin.length],
        ),
      )
    c.legends.push({
      type: 'ramp',
      label: level.label,
      colors: [0, 0.25, 0.5, 0.75, 1].map((t) => paint(level.low + t * (level.high - level.low))),
      from: decimal(level.low),
      to: level.text(level.high),
    })
    c.domainLegend()
    if (!side) {
      const art = (label: string, marks: Mark[]) =>
        c.legends.push({ type: 'art', label, width: 40, height: 24, marks })
      if (falls.length) art('needs a weaker one', snake(little(3, 12), 7.5, skin[0], c.ground, 'legend'))
      if (climbs.length)
        art(
          climbs[0].work.length ? 'up to the target, with a programme' : 'up to the target, no programme',
          ladder([4, 20], [30, 5], 9, c.theme.accent, c.tint(c.theme.accent, 0.25), c.ground),
        )
    }

    tell(c, level, all, falls, planned, needed)
    if (lost.length)
      c.find(
        count(lost.length, 'capability has', 'capabilities have') +
          ' no value and no square: ' +
          list(lost.map((l) => l.short)) +
          '.',
        lost,
      )
    c.description =
      'A board with ' +
      count(size, 'square') +
      ' in the order of ' +
      lower(level.label) +
      ', with ' +
      count(falls.length, 'snake') +
      ' and ' +
      count(climbs.length, 'ladder') +
      '.'
  },
})

/** The place in a square where a name covers the least of the snakes and the ladders. */
function freePart(used: Ground, square: Box, head: number, f: Fitted): Box {
  const high = square.y + head + 2,
    low = Math.max(high, square.y + square.height - f.height - 4)
  const left = square.x + 7,
    right = Math.max(left, square.x + square.width - f.width - 6)
  let best = Infinity,
    box: Box = { x: left, y: high, width: f.width, height: f.height }
  for (const [u, extra] of [
    [0, 0],
    [1, 0.05],
    [0.5, 0.07],
    [0.25, 0.08],
    [0.75, 0.08],
  ])
    for (const [v, more] of [
      [0, 0],
      [0.5, 0.03],
      [1, 0.05],
      [0.25, 0.04],
      [0.75, 0.05],
    ]) {
      const x = left + (right - left) * u,
        y = high + (low - high) * v
      let sum = 0
      for (let i = 0; i <= 10; i++)
        for (let j = 0; j <= 4; j++) sum += used.at(x + (f.width * i) / 10, y + (f.height * j) / 4)
      const cost = sum / 55 + extra + more
      if (cost < best) {
        best = cost
        box = { x, y, width: f.width, height: f.height }
      }
    }
  return box
}

/** The end of the game. */
function flag(c: Context, square: Box, used: Ground, h: number): Mark | undefined {
  const y = square.y + square.height - 7
  const tries = [0.62, 0.3, 0.8].map((u) => square.x + square.width * u)
  const price = (x: number) => range(5).reduce((v, i) => v + used.at(x + h * 0.2, y - (h * i) / 4), 0)
  const x = tries.sort((a, b) => price(a) - price(b))[0]
  if (price(x) > 0) return undefined
  const cloth =
    'M' +
    n(x) +
    ' ' +
    n(y - h) +
    'q' +
    n(h * 0.3) +
    ' ' +
    n(-h * 0.1) +
    ' ' +
    n(h * 0.6) +
    ' ' +
    n(h * 0.06) +
    'l' +
    n(-h * 0.14) +
    ' ' +
    n(h * 0.2) +
    'l' +
    n(h * 0.14) +
    ' ' +
    n(h * 0.24) +
    'q' +
    n(-h * 0.3) +
    ' ' +
    n(-h * 0.14) +
    ' ' +
    n(-h * 0.6) +
    ' 0Z'
  return g(
    {},
    line(x, y, x, y - h - 3, { stroke: c.ink, 'stroke-width': 2.4, 'stroke-linecap': 'round' }),
    path(cloth, { fill: c.theme.accent, ...alive('sway', { time: 3, by: 3 }) }),
  )
}

/** The words on the sign of a level: the name of the measure when it has room. */
function tabText(c: Context, square: Box, small: boolean, level: Bound, value: number) {
  const size = small ? 9.5 : 11.5
  const full = level.label + ' ' + decimal(value)
  const room = square.width - (small ? 4 : 42)
  return { size, text: c.text.width(full, size, 700) + 10 <= room ? full : decimal(value) }
}
function tabWidth(c: Context, square: Box, small: boolean, level: Bound, value: number) {
  const { size, text } = tabText(c, square, small, level, value)
  return c.text.width(text, size, 700) + 12
}

/** A sign at the first square of a level. */
function tab(c: Context, square: Box, head: number, small: boolean, level: Bound, value: number): Mark {
  const { size, text } = tabText(c, square, small, level, value)
  const w = c.text.width(text, size, 700) + 10,
    h = size + 4.5
  const x = square.x + square.width - w - (small ? 2 : 4),
    y = small ? square.y + square.height / 2 - h / 2 : square.y + Math.max(3, head - h + 1)
  return g(
    {},
    rect(x, y, w, h, { rx: 3, fill: c.ink }),
    c.label(x + w / 2, y + h / 2 + size * 0.35, text, size, {
      'text-anchor': 'middle',
      'font-weight': 700,
      fill: c.ground,
    }),
  )
}

/** The snakes and the ladders in words, each with its own small picture. */
function lists(
  c: Context,
  x: number,
  width: number,
  level: Bound,
  [falls, allFalls]: readonly [readonly Fall[], number],
  [climbs, allClimbs]: readonly [readonly Climb[], number],
  needed: readonly Needed[],
  skin: (k: number) => Skin,
): Mark[] {
  const rows = falls.length + climbs.length
  const titles = (falls.length ? 1 : 0) + (climbs.length ? 1 : 0)
  const pitch = Math.min(54, (c.height - titles * 30 - 14) / Math.max(1, rows))
  let y = 0
  const marks: Mark[] = []
  const title = (text: string, shown: number, total: number) => {
    marks.push(c.label(x, y + 14, text, 16, { 'font-weight': 700 }))
    if (total > shown)
      marks.push(
        c.label(x + width, y + 14, shown + ' of ' + total, 12.5, { 'text-anchor': 'end', fill: c.quiet }),
      )
    y += 26
  }
  const row = (node: Node, value: string, more: string, icon: Mark[]) => {
    const w = c.text.width(value, 13.5, 700)
    marks.push(
      g(
        { 'data-cap': node.id },
        rect(x, y, width, pitch, { fill: c.ground, 'fill-opacity': 0 }),
        line(x, y, x + width, y, { stroke: c.tint(c.quiet, 0.72) }),
        ...icon,
        c.label(x + 42, y + pitch / 2 - 2.5, c.text.cut(node.short, 13.5, width - w - 50, 700), 13.5, {
          'font-weight': 700,
        }),
        c.label(x + width, y + pitch / 2 - 2.5, value, 13.5, { 'text-anchor': 'end', 'font-weight': 700 }),
        c.label(x + 42, y + pitch / 2 + 12.5, c.text.cut(more, 12.5, width - 42), 12.5, { fill: c.quiet }),
      ),
    )
    y += pitch
  }
  if (falls.length) title('What pulls us down', falls.length, allFalls)
  falls.forEach((f, k) => {
    const middle = y + pitch / 2
    row(
      f.strong,
      decimal(level.of(f.strong)!) + ' to ' + decimal(level.of(f.weak)!),
      'needs ' + f.weak.short,
      snake(little(x, middle), 7.5, skin(k), c.ground, 'small' + k),
    )
  })
  if (falls.length && climbs.length) y += 14
  if (climbs.length)
    title(climbs[0].work.length ? 'What lifts us up' : 'The largest gaps', climbs.length, allClimbs)
  climbs.forEach((q) => {
    const foot: Point = [x + 8, y + pitch / 2 + 15],
      top: Point = [x + 21, y + pitch / 2 - 15]
    row(
      q.node,
      decimal(level.of(q.node)!) + ' to ' + decimal(q.to),
      q.work.length
        ? list(
            q.work.map((w) => w.name),
            1,
          )
        : 'No programme',
      ladder(foot, top, 10, c.theme.accent, c.tint(c.theme.accent, 0.25), c.ground),
    )
  })
  // When the two lists leave room, tell which weaker ones many others need.
  const free = Math.floor((c.height - y - 44) / pitch)
  if (free > 1 && needed.length > 1) {
    y += 14
    const some = needed.slice(0, Math.min(free, 5))
    title('What many others need', some.length, needed.length)
    some.forEach(({ weak, strong }) => {
      const middle = y + pitch / 2
      row(
        weak,
        level.text(level.of(weak)),
        count(strong.length, 'stronger one needs it', 'stronger ones need it'),
        [
          circle(x + 15, middle, 13, { fill: c.color(weak) }),
          c.label(x + 15, middle + 5, String(strong.length), 14.5, {
            'text-anchor': 'middle',
            'font-weight': 700,
            fill: c.on(c.color(weak)),
          }),
        ],
      )
    })
  }
  return marks
}

/** What the tooltip tells about each capability, also when its snake or its ladder is not on the board. */
function notes(c: Context, level: Bound, plan: Plan, all: readonly Fall[], needed: readonly Needed[]) {
  plan.nodes.forEach((node, i) => c.note(node, 'Square', i + 1 + ' of ' + plan.nodes.length))
  const heads = new Set<Node>()
  for (const f of all) {
    if (heads.has(f.strong)) continue
    heads.add(f.strong)
    c.note(f.strong, 'Needs a weaker one', f.weak.short + ' at ' + level.text(level.of(f.weak)))
  }
  for (const x of needed) c.note(x.weak, 'Stronger ones that need it', String(x.strong.length))
}

/** The findings: the worst snake, the weak capability below most strong ones, and what no ladder reaches. */
function tell(
  c: Context,
  level: Bound,
  all: readonly Fall[],
  falls: readonly Fall[],
  climbs: readonly Climb[],
  needed: readonly Needed[],
) {
  const say = (node: Node) => node.short + ' at ' + level.text(level.of(node))
  if (all.length) {
    const [f] = all
    c.find(
      f.strong.short +
        ' is strong at ' +
        level.text(level.of(f.strong)) +
        ', but it needs ' +
        say(f.weak) +
        '.',
      [f.strong, f.weak],
    )
    const [hub] = needed
    if (hub)
      c.find(hub.strong.length + ' stronger capabilities need ' + say(hub.weak) + '.', [
        hub.weak,
        ...hub.strong,
      ])
    // The board can be without snakes, and then there is nothing to say about their low ends.
    const lifted = new Set(climbs.filter((x) => x.work.length).map((x) => x.node))
    const bare = [...new Set(falls.map((x) => x.weak))].filter((x) => !lifted.has(x))
    if (lifted.size && bare.length)
      c.find(
        'No programme lifts ' +
          list([...new Set(bare.map((x) => x.short))]) +
          ' at the low end of a snake.',
        bare,
      )
    else if (lifted.size && falls.length)
      c.find('A programme lifts each capability at the low end of these snakes.', [
        ...new Set(falls.map((x) => x.weak)),
      ])
  } else c.find('No capability needs a weaker one, so the board has no snake.')
  if (climbs.length) {
    const [x] = climbs
    c.find(
      (x.work.length ? 'The longest ladder takes ' : 'The largest gap is ') +
        x.node.short +
        (x.work.length ? ' from ' : ', from ') +
        decimal(level.of(x.node)!) +
        ' to ' +
        level.text(x.to) +
        '.',
      [x.node],
    )
  }
}

/** Lines between two levels. */
function edges(c: Context, board: Board, zones: readonly Zone[]): Mark {
  const zone = (i: number) => zones.findIndex((z) => i >= z.from && i < z.to)
  const { columns, rows, w, h } = board
  const index = (row: number, column: number) => row * columns + (row % 2 ? columns - 1 - column : column)
  let d = ''
  for (let r = 0; r < rows; r++)
    for (let k = 0; k < columns; k++) {
      const here = zone(index(r, k))
      const x = k * w,
        y = (rows - 1 - r) * h
      if (k + 1 < columns && zone(index(r, k + 1)) !== here) d += 'M' + n(x + w) + ' ' + n(y) + 'v' + n(h)
      if (r + 1 < rows && zone(index(r + 1, k)) !== here) d += 'M' + n(x) + ' ' + n(y) + 'h' + n(w)
    }
  return path(d, {
    fill: 'none',
    stroke: c.ink,
    'stroke-width': 1.8,
    'stroke-linecap': 'round',
    'stroke-opacity': 0.75,
  })
}
