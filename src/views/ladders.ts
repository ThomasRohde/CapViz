import { levelEnd } from '../model/count.js'
import type { Item, Node } from '../model/types.js'
import { clamp, range } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import { circle, g, line, n, path, rect } from '../scene/node.js'
import type { Attrs, Mark } from '../scene/node.js'
import { arrange, boardsFor, middleOf, squareAt, tangle } from './ladders-board.js'
import type { Board, Pin, Span } from './ladders-board.js'
import { write } from './ladders-names.js'
import type { Covered, Written } from './ladders-names.js'
import { dots, headOf, innerOf, route } from './ladders-route.js'
import { above, fold, tidy, zonesOf } from './ladders-squares.js'
import type { Place, Zone } from './ladders-squares.js'
import { Ground, skins, slither, snake } from './ladders-snake.js'
import type { Skin } from './ladders-snake.js'
import { alive } from './alive.js'
import { halo, known, lower } from './parts.js'
import { count, decimal, defineView, list } from './view.js'
import type { Bound, Context, Data } from './view.js'
import { firstOf, idleText, lowest, piecesOf, reachOf, splitOf } from './work.js'

/** A strong capability that needs a weak one. */
interface Fall {
  strong: Node
  weak: Node
  drop: number
  weight: number
}
/** A capability that programmes change, and how far they bring it. Without a programme, it goes to its target. */
interface Climb {
  node: Node
  to: number
  rise: number
  goal: number
  work: Item[]
  /** The capabilities at the lowest level in it, and those that a programme changes. */
  parts: number
  changed: number
}
/** What programmes do in a visible capability: they close all of its gaps, or some of them, or it has none. */
type Lifted = Map<Node, 'all' | 'some' | 'done' | 'unknown'>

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

function climbsOf(
  data: Data,
  level: Bound,
  target: Bound | undefined,
  weight: Bound | undefined,
): { climbs: Climb[]; lifted: Lifted } {
  const lifted: Lifted = new Map()
  if (!target) return { climbs: [], lifted }
  const set = data.set('programmes')
  const { live } = splitOf(data.atlas, set)
  const exact = data.measure('level'),
    pieces = piecesOf(data.atlas, exact.measure, target.measure, set)
  const digits = tidy(target)
  const all: Climb[] = [],
    planned: Climb[] = []
  for (const { node, value } of known(data.atlas.leaves, level)) {
    const goal = digits.of(node)
    const work = live.filter((i) => i.nodes.includes(node))
    if (goal === undefined) {
      if (work.length) lifted.set(node, 'unknown')
      continue
    }
    const own = pieces(node)
    const changed = own.filter((p) => p.live.length)
    const add = (list: Climb[], to: number, work: Item[]) => {
      if (to > value)
        list.push({ node, to, rise: to - value, goal, work, parts: own.length, changed: changed.length })
    }
    add(all, goal, [])
    const open = own.filter((p) => p.gap > 0)
    if (changed.length)
      lifted.set(node, !open.length ? 'done' : open.every((p) => p.live.length) ? 'all' : 'some')
    if (!open.some((p) => p.live.length)) continue
    // Programmes that change all parts bring the capability to its target, without a small error of the sum.
    const reach = reachOf(exact.of(node)!, own)
    const near = Math.abs(reach - target.of(node)!) < 1e-6
    add(planned, near ? goal : digits.round(reach), work)
  }
  const climbs = planned.length ? planned : all
  climbs.sort((a, b) => b.rise - a.rise || (weight?.of(b.node) ?? 0) - (weight?.of(a.node) ?? 0))
  return { climbs, lifted }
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
  placed: readonly Place[],
  climbs: readonly Climb[],
  zone: (v: number) => number,
  free: readonly Zone[],
  most: number,
  /** Two values with a smaller difference are almost equal. */
  near: number,
): Landed[] {
  const same = (v: number) => placed.flatMap((p, i) => (p.node && p.value === v ? [i] : []))
  const landing = (to: number) => {
    const own = placed.flatMap((p, i) => (p.node && Math.abs(p.value - to) <= near ? [i] : []))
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
        return Math.abs(a[0] - b[0]) < 0.8 * Math.abs(a[1] - b[1])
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
  /** What is in each square, from the weakest. */
  places: Place[]
  /** The square at the top of each ladder. */
  tops: number[]
  /** How hard the board is to read. */
  tangle: number
}
/** Give each capability a square. Only capabilities with the same value can change places. */
function settle(
  board: Board,
  placed: readonly Place[],
  falls: readonly Fall[],
  climbs: readonly Landed[],
  signs: ReadonlySet<number>,
  seed: string,
  effort: number,
): Plan {
  const same = (v: number) => placed.flatMap((p, i) => (p.node && p.value === v ? [i] : []))
  const value = new Map(placed.flatMap((p) => (p.node ? [[p.node, p.value] as const] : [])))
  const ends = [...new Set([...falls.flatMap((f) => [f.strong, f.weak]), ...climbs.map((x) => x.node)])]
  const pins: Pin[] = ends.map((node) => ({ squares: same(value.get(node)!), shares: false }))
  climbs.forEach((x) => pins.push({ squares: x.squares, shares: true }))
  const spans: Span[] = [
    ...falls.map((f) => ({ from: ends.indexOf(f.strong), to: ends.indexOf(f.weak), ladder: false })),
    ...climbs.map((x, i) => ({ from: ends.indexOf(x.node), to: ends.length + i, ladder: true })),
  ]
  const at = arrange(board, pins, spans, signs, seed + 'board', effort)
  const moved = new Map(ends.map((node, i) => [at[i], node]))
  const rest = new Map<number, Node[]>()
  for (const p of placed)
    if (p.node && !ends.includes(p.node)) rest.set(p.value, [...(rest.get(p.value) ?? []), p.node])
  // The other capabilities keep the order of the model, so that a domain stays together.
  const places = placed.map(
    (p, i): Place => (p.node ? { value: p.value, node: moved.get(i) ?? rest.get(p.value)!.shift()! } : p),
  )
  return { places, tops: at.slice(ends.length), tangle: tangle(board, at, spans) }
}

/** The board with the snakes and the ladders that stand on it. */
interface Game {
  board: Board
  falls: Fall[]
  climbs: Landed[]
  /** The levels, and the empty squares after the strongest capability. */
  zones: Zone[]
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
  make: (b: Board, s: number, l: number, effort: number) => Game,
) {
  const full = (g: Game) => {
    const more = make(g.board, g.falls.length, g.climbs.length, 1)
    return more.plan.tangle <= g.plan.tangle ? more : g
  }
  let best: Game | undefined
  const least = 3
  for (let s = snakes, l = ladders; ; ) {
    for (const b of boards) {
      const game = make(b, s, l, 0.3)
      if (!best || game.plan.tangle < best.plan.tangle - 1e-9) best = game
      if (best.plan.tangle <= 1) return full(best)
    }
    if (best && best.plan.tangle <= 3.2) return full(best)
    if (s <= least && l <= least) return full(best!)
    if (l > least && (l >= s || s <= least)) l--
    else s--
  }
}

export const ladders = defineView({
  id: 'ladders',
  title: 'Snakes and ladders',
  question: 'What can pull us down, and what lifts us up?',
  family: 'quality',
  inner: true,
  limit: 130,
  guide:
    'The weakest capability is first. A snake goes from a strong capability down to a weak one that it needs. Thick snakes are worse. A ladder goes up to where the programmes bring a capability. Without any programme, it goes up to the target.',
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
      whole: true,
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
    const level = tidy(c.measure('level'))
    const target = c.maybe('target')
    const goals = target && tidy(target)
    const weight = c.maybe('weight')
    const every: Place[] = known(c.atlas.leaves, level).sort((a, b) => a.value - b.value)
    const lost = c.atlas.leaves.filter((l) => level.of(l) === undefined)
    const all = fallsOf(c, level, weight)
    const { climbs: planned, lifted } = climbsOf(c, level, target, weight)
    // One kind alone has room for more of them.
    const show = String(c.param('show'))
    const room = c.width * c.height
    const [manySnakes, manyLadders] =
      every.length <= 30 ? [4, 3] : room < 5e5 ? [5, 4] : every.length <= 60 || room < 9e5 ? [6, 5] : [7, 6]
    const most = show === 'snakes' ? 0 : manyLadders + (show === 'ladders' ? 4 : 0)
    const worse = show === 'ladders' ? 0 : manySnakes + (show === 'snakes' ? 4 : 0)

    const side = c.width >= 1180 && c.width / c.height > 1.3 ? clamp(c.width * 0.165, 226, 300) : 0
    const wide = c.width - (side ? side + 26 : 0)
    const top = every[every.length - 1]?.value ?? level.high
    const beyond = planned.slice(0, most).filter((x) => x.to > top).length
    const zone = zonesOf(
      every.map((p) => p.value),
      level,
    ).zone
    /** The number of squares for these capabilities, with some empty ones after the strongest. */
    const needFor = (count: number) =>
      Math.max(count > 3 ? 0 : 12, count + Math.max(beyond, Math.round(count * 0.08)))
    // A square needs room for a name, for a snake and for a ladder.
    const space = wide * c.height
    const [least, good] = c.width < 1000 ? [2900, 3700] : [5400, 7600]

    // Where each capability stands, and which snakes and ladders are on the board.
    const inputs = [level.id, target?.id, weight?.id, c.set('programmes')?.id, show].join(' ')
    const game = c.keep('game ' + inputs, () => {
      let placed = every
      if (needFor(every.length) * least > space) {
        const shown = new Set([
          ...worst(all, worse).flatMap((f) => [f.strong, f.weak]),
          ...planned.slice(0, most * 3).map((x) => x.node),
        ])
        const squares = Math.max(12, Math.floor(space / good / 1.08) - 1)
        placed = fold(every, zone, shown, (l) => weight?.of(l) ?? 0, squares)
      }
      const own = new Set(placed.map((p) => p.node))
      const possible = planned.filter((x) => own.has(x.node))
      const zones: Zone[] = []
      placed.forEach((p, i) => {
        const last = zones[zones.length - 1]
        if (last && last.value === zone(p.value)) last.to = i + 1
        else zones.push({ value: zone(p.value), from: i, to: i + 1 })
      })
      const higher = c.atlas.leaves.flatMap((l) => {
        const t = goals?.of(l)
        return t !== undefined && t > top ? [t] : []
      })
      return calm(boardsFor(wide, c.height, needFor(placed.length)), worse, most, (board, s, l, effort) => {
        const falls = worst(all, s)
        const free = above(level, higher, zone, top, placed.length, board.columns * board.rows)
        const climbs = longest(board, placed, possible, zone, free, l, (level.high - level.low) * 0.03)
        const signs = new Set([...zones, ...free].map((z) => z.from))
        const plan = settle(board, placed, falls, climbs, signs, c.atlas.id, effort)
        return { board, falls, climbs, free, zones, plan }
      })
    })
    const { board, falls, climbs, free, zones } = game
    const bands = [...zones, ...free]
    const head = headOf(board)
    const signed = bands.filter((z) => z.from < game.plan.places.length || z.value > top)
    const tabs = new Map(signed.map((z) => [z.from, tab(c, squareAt(board, z.from), head, level, z.value)]))
    // Another order of equal capabilities gives another board. Take the one that leaves the names free.
    const { plan, ends, bodies, ways, names, covered, broad } = c.keep('ways ' + inputs, () => {
      const signs = new Set(bands.map((z) => z.from))
      const boxes = [...tabs.values()].map((t) => t.box)
      let other = game.plan
      const make = (p: Plan, care: readonly [number, number]) => ({
        plan: p,
        ...route(c, board, wide, p, falls, climbs, boxes, care),
      })
      const cost = (r: ReturnType<typeof make>) => r.hidden + 200 * r.crossed + 30 * r.plan.tangle
      let best = make(game.plan, [5, 3])
      const good = () => cost(best) - 30 * best.plan.tangle
      for (let i = 1; i < 4 && good() > 60; i++) {
        if (i % 2 === 0) other = settle(board, game.plan.places, falls, climbs, signs, c.atlas.id + i, 0.6)
        const next = make(other, i % 2 ? [16, 5] : [5, 3])
        if (cost(next) < cost(best)) best = next
      }
      return best
    })
    const { places } = plan
    const size = places.length
    const squares = board.columns * board.rows
    const part = (v: number) => (v - level.low) / (level.high - level.low || 1)
    const zoneAt = range(squares).map((i) => bands.find((z) => i >= z.from && i < z.to)!)
    const paint = (v: number) =>
      c.tint(c.level(level, v, 0.02 + 0.66 * part(v)), c.theme.dark ? 0.3 : level.bands ? 0 : 0.26)

    // The squares, with one tone for each level and a light change from square to square.
    const fills = range(squares).map((i) => {
      const { columns } = board
      const row = Math.floor(i / columns),
        k = i % columns
      const fill = paint(zoneAt[i].value)
      return i >= size
        ? c.tint(fill, (row + k) % 2 ? 0.62 : 0.72)
        : (row + k) % 2
          ? c.plate(c.tint(fill, 0.16))
          : fill
    })
    const gap = 1.6
    c.add(
      range(squares).map((i) => {
        const b = squareAt(board, i)
        const node = places[i]?.node
        const box = { x: b.x + gap / 2, y: b.y + gap / 2, width: b.width - gap, height: b.height - gap }
        const shape = rect(box.x, box.y, box.width, box.height, {
          rx: 3,
          fill: fills[i],
          'data-mark': node ? 1 : null,
        })
        return node ? c.cap(node, box, {}, shape) : shape
      }),
      edges(c, board, bands),
    )

    const tiny = Math.max(c.width < 1000 ? 7.5 : 9.5, c.smallest)
    // The other capabilities of a level share a square. Each one is a dot in the colour of its domain.
    places.forEach((p, i) => p.others && c.add(crowdMark(c, innerOf(board, i), p.others)))
    const skin = skins(c.theme.alert, c.theme.dark)
    c.add(
      ways.map(([a, b]) =>
        g({}, ...ladder(a, b, broad, c.theme.accent, c.tint(c.theme.accent, 0.25), c.ground)),
      ),
      bodies.map((b, k) =>
        g({}, ...snake(b.points, b.thick, skin[k % skin.length], c.ground, falls[k].strong.id)),
      ),
    )

    /** The place on the upper line of a square where a ladder or a snake covers the least of a text. */
    const place = (i: number, from: number, to: number, width: number, last = false) => {
      const y = squareAt(board, i).y + head - 12
      const tries = range(9).map((k) => {
        const u = last ? 1 - k / 8 : k / 8
        const x = from + Math.max(0, to - from - width) * u
        return { x, cost: covered(x, y, width, 10) + k * 0.4 }
      })
      return tries.reduce((p, q) => (q.cost < p.cost - 1e-9 ? q : p)).x
    }
    const written = (w: Written, fill: string, attrs: Attrs) =>
      c.lines(w.box.x, w.box.y + w.size * 0.82, w.lines, w.size, w.leading, { fill, ...attrs })
    const numeral = Math.max(tiny, 10)
    let before = 0
    c.add(
      places.map(({ node, value, others }, i) => {
        const b = squareAt(board, i)
        const fill = c.on(fills[i])
        const sign = tabs.get(i)
        const right = sign ? sign.box.x - 6 : b.x + b.width - 7
        const number = String(before + 1) + (others ? ' to ' + (before + others.length) : '')
        before += others?.length ?? 1
        const full = c.text.width(number, numeral) + (others ? 0 : 13)
        const room = right - b.x - 7
        const strong = !!node && ends.has(node)
        // The sign of the level says the same as the value of its first square.
        const said = strong && !(sign && zoneAt[i].value === value)
        // In a narrow square, the value is more important than the number of the square.
        const own = said && 15 + c.text.width(level.short(value), 12.5, 700) <= room
        const text = own ? level.short(value) : ''
        const w = own ? c.text.width(text, 12.5, 700) : 0
        const counted = full + (own ? w + 6 : 0) <= room
        const long = counted || others ? full : 9
        const x = place(i, b.x + 7, right - (own ? w + 6 : 0), long)
        const count =
          counted &&
          c.label(x + (others ? 0 : 13), b.y + head - 2, number, numeral, {
            fill,
            'fill-opacity': 0.75,
            ...halo(fills[i], 2),
          })
        if (!node) {
          const p = { text: c.text, max: 12.5, min: tiny, weight: 700 }
          const line = write(
            'and ' + others!.length + ' more',
            { ...innerOf(board, i), height: 15 },
            p,
            covered,
          )
          return g({}, count, sign?.mark, written(line, fill, { 'font-weight': 700, ...halo(fills[i], 3) }))
        }
        const name = names[i]!
        return g(
          { 'data-cap': node.id },
          rect(b.x + gap / 2, b.y + gap / 2, b.width - gap, b.height - gap, {
            rx: 3,
            fill: fills[i],
            'fill-opacity': 0,
            'data-mark': 1,
          }),
          rect(x, b.y + head - 10, 9, 9, {
            rx: 2,
            fill: c.color(node),
            stroke: fills[i],
            'stroke-width': 1.5,
            'paint-order': 'stroke',
          }),
          count,
          sign?.mark,
          own &&
            c.label(place(i, x + long + 6, right, w, true), b.y + head - 1, text, 12.5, {
              'font-weight': 700,
              fill,
              ...halo(fills[i], 3),
            }),
          written(name, fill, { 'font-weight': strong ? 700 : 500, ...halo(fills[i], strong ? 3.6 : 2.8) }),
        )
      }),
    )
    for (const z of free.filter((z) => z.value > top)) {
      const p = { text: c.text, max: 12.5, min: tiny, weight: 500 }
      const text = write('Nobody is here today', innerOf(board, z.from), p, covered)
      c.add(
        tabs.get(z.from)!.mark,
        !text.hidden &&
          written(text, c.on(fills[z.from]), { 'fill-opacity': 0.8, ...halo(fills[z.from], 2.8) }),
      )
    }
    if (free.length) {
      // The flag needs the room that a text in the last square leaves.
      const text = free[free.length - 1].from === squares - 1 ? 2.6 * 12.5 : 0
      const high = Math.min(38, board.h - head - text - 12)
      if (high > 18) c.add(flag(c, squareAt(board, squares - 1), covered, high))
    }
    const needed = neededBy(all)
    notes(c, level, plan, all, needed)
    for (const x of planned) if (x.work.length) c.note(x.node, 'With the programmes', level.text(x.to))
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
    if (level.bands) c.bandLegend(level)
    else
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
          !climbs[0].work.length
            ? 'up to the target' + (climbs.some((x) => x.changed) ? '' : ', no programme')
            : climbs.some((x) => x.to < x.goal)
              ? 'up to where programmes bring it'
              : 'up to the target, with a programme',
          ladder([4, 20], [30, 5], 9, c.theme.accent, c.tint(c.theme.accent, 0.25), c.ground),
        )
    }

    tell(c, level, all, falls, planned, lifted, needed)
    c.findWorst(level)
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
      count(every.length, 'capability', 'capabilities') +
      levelEnd(c.atlas) +
      ' in the order of ' +
      lower(level.label) +
      ', with ' +
      count(falls.length, 'snake') +
      ' and ' +
      count(climbs.length, 'ladder') +
      '.'
  },
})

/** The capabilities without a square of their own, as small dots below their number. */
function crowdMark(c: Context, room: Box, nodes: readonly Node[]): Mark {
  const top = room.y + 18,
    height = room.y + room.height - top - 1
  let pitch = 10
  while (pitch > 1.5 && Math.floor(room.width / pitch) * Math.floor(height / pitch) < nodes.length)
    pitch -= 0.25
  const columns = Math.max(1, Math.floor(room.width / pitch))
  const wide = pitch * 0.74
  return g(
    {},
    nodes.map((l, i) => {
      const x = room.x + (i % columns) * pitch,
        y = top + Math.floor(i / columns) * pitch
      return c.cap(
        l,
        { x, y, width: wide, height: wide },
        {},
        rect(x, y, wide, wide, { rx: pitch * 0.18, fill: c.color(l), 'data-mark': 1 }),
      )
    }),
  )
}

/** The end of the game. */
function flag(c: Context, square: Box, covered: Covered, h: number): Mark | undefined {
  const y = square.y + square.height - 7
  const tries = [0.62, 0.3, 0.8].map((u) => square.x + square.width * u)
  const price = (x: number) => covered(x - 2, y - h, h * 0.6, h)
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

/** A sign at the first square of a level: the name of the measure when it has room. */
function tab(c: Context, square: Box, head: number, level: Bound, value: number) {
  const size = Math.max(clamp(head - 4.5, 8, 11.5), c.smallest)
  const full = level.label + ' ' + level.short(value)
  const text = c.text.width(full, size, 700) + 10 <= square.width - 42 ? full : level.short(value)
  const width = c.text.width(text, size, 700) + 10,
    // On a slide, the letters are larger, and the name below the sign still needs its room.
    height = size + (c.smallest ? 2 : 4.5)
  const box = {
    x: square.x + square.width - width - 4,
    y: square.y + Math.max(c.smallest ? 1 : 3, head - height + 1),
    width,
    height,
  }
  const mark = g(
    {},
    rect(box.x, box.y, width, height, { rx: 3, fill: c.ink }),
    c.label(box.x + width / 2, box.y + height / 2 + size * 0.35, text, size, {
      'text-anchor': 'middle',
      'font-weight': 700,
      fill: c.ground,
    }),
  )
  return { box, mark }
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
      level.short(level.of(f.strong)!) + ' to ' + level.short(level.of(f.weak)!),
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
    const names = q.work.length
      ? list(
          q.work.map((w) => w.name),
          1,
        )
      : q.changed
        ? `Programmes for ${decimal(q.changed)} of ${decimal(q.parts)}`
        : 'No programme'
    const goal = names + ', target ' + decimal(q.goal)
    row(
      q.node,
      level.short(level.of(q.node)!) + ' to ' + decimal(q.to),
      q.to < q.goal && c.text.width(goal, 12.5) <= width - 42 ? goal : names,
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
function notes(c: Context, level: Bound, plan: Plan, falls: readonly Fall[], needed: readonly Needed[]) {
  let at = 0
  const all = plan.places.reduce((sum, p) => sum + (p.others?.length ?? 1), 0)
  for (const p of plan.places) {
    at += p.others?.length ?? 1
    const from = at - (p.others?.length ?? 1) + 1
    for (const node of p.others ?? [p.node!])
      c.note(node, 'Square', (p.others ? from + ' to ' + at : String(at)) + ' of ' + all)
  }
  const heads = new Set<Node>()
  for (const f of falls) {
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
  lifted: Lifted,
  needed: readonly Needed[],
) {
  const names = (nodes: readonly Node[]) => list([...new Set(nodes.map((x) => x.short))])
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
      c.find(
        hub.strong.length + ' stronger capabilities' + levelEnd(c.atlas) + ' need ' + say(hub.weak) + '.',
        [hub.weak, ...hub.strong],
      )
    // The board can be without snakes, and then there is nothing to say about their low ends.
    const weak = [...new Set(falls.map((x) => x.weak))]
    const bare = weak.filter((x) => !lifted.has(x)),
      some = weak.filter((x) => lifted.get(x) === 'some'),
      dim = weak.filter((x) => lifted.get(x) === 'unknown')
    if (lifted.size && bare.length)
      c.find(
        `No programme lifts ${bare.length === 1 ? 'this weak capability' : 'these weak capabilities'}: ${names(bare)}.`,
        bare,
      )
    else if (lifted.size && some.length)
      c.find(
        `Programmes lift only a part of ${some.length === 1 ? 'this weak capability' : 'these weak capabilities'}: ${names(some)}.`,
        some,
      )
    else if (dim.length)
      c.find(
        `A programme changes ${names(dim)}, but the target is not known, so nobody knows how far it goes up.`,
        dim,
      )
    else if (weak.length && weak.every((x) => lifted.get(x) === 'all'))
      c.find('A programme lifts each weak capability at the end of a snake.', weak)
  } else
    c.find(
      `No capability ${c.atlas.leaves.every((l) => level.of(l) !== undefined) ? 'needs' : 'is known to need'} a weaker one, so the board has no snake.`,
    )
  const idle = idleText(c.atlas, c.set('programmes'))
  if (!climbs.length) return idle && c.find(idle)
  // Some ladders can be equally long. Then no single one is the longest.
  const top = firstOf(climbs, (x) => x.rise)
  const [x] = top
  const way = level.short(level.of(x.node)!) + ' to ' + level.text(x.to)
  const planned = x.work.length > 0
  const many = decimal(top.length),
    by = decimal(x.rise)
  const three = names(top.map((q) => q.node))
  const text = planned
    ? top.length === 1
      ? `The longest ladder takes ${x.node.short} from ${way}.`
      : top.length < 4
        ? `The longest ladders take ${three} up by ${by} each.`
        : `${many} ladders are the longest, with ${by} each. One takes ${x.node.short} from ${way}.`
    : top.length === 1
      ? `The largest gap is ${x.node.short}, from ${way}.`
      : top.length < 4
        ? `The largest gaps are ${three}, with ${by} each.`
        : `${many} gaps are the largest, with ${by} each. One is ${x.node.short}, from ${way}.`
  const short =
    top.length === 1 && x.to < x.goal
      ? ` Its target is ${level.text(x.goal)}` +
        (x.changed < x.parts
          ? `, but programmes change only ${decimal(x.changed)} of its ${count(x.parts, 'capability')}${lowest(c.atlas)}.`
          : '.')
      : ''
  c.find(
    (idle && idle + ' ') + text + short,
    top.map((q) => q.node),
  )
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
