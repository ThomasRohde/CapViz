import type { Link, Node } from '../model/types.js'
import { blob, clamp, draw as outline, mean, range } from '../scene/geometry.js'
import type { Point } from '../scene/geometry.js'
import { circle, g, h, path, rect } from '../scene/node.js'
import type { Attrs, Mark } from '../scene/node.js'
import { alive } from './alive.js'
import {
  around,
  balance,
  gold,
  grain,
  metal,
  orange,
  plateOf,
  screw,
  shape,
  shell,
  steel,
} from './clockwork-case.js'
import type { Metal } from './clockwork-case.js'
import {
  attach,
  beside,
  discsOf,
  insideFrame,
  planOf,
  ringOf,
  teethIn,
  teethOf,
  TIP,
  toothed,
  windows,
} from './clockwork-gears.js'
import type { Disc, Frame, Gear, Part, Plan } from './clockwork-gears.js'
import { opened } from './clockwork-cut.js'
import { isLarge, loopCount, waiting, waits } from './clockwork-loops.js'
import type { Loop, Waiting, Waits } from './clockwork-loops.js'
import { jewel, rim, rimFor, roundOf } from './clockwork-rim.js'
import { halo } from './parts.js'
import { count, decimal, defineView, list } from './view.js'
import type { Context, Data, Legend } from './view.js'

/** The loops of a model and the cuts that open them, which no size and no theme can change. */
const loopsOf = (data: Data) => data.atlas.memo('clockwork', () => waits(data.atlas.leaves, data.links))
/** The capabilities that wait after some cuts. */
const waitingAt = (data: Data, cuts: number) =>
  data.atlas.memo('clockwork ' + cuts, () => {
    const gone = new Set(loopsOf(data).cuts.list.slice(0, cuts))
    return waiting(
      data.atlas.leaves,
      data.links.filter((l) => !gone.has(l)),
    )
  })

/** The watch after some cuts. */
interface State {
  now: Waiting
  /** How many wait now. */
  left: number
  /** The number of cuts. */
  cuts: number
  /** The next cuts, which go together, and how many can start after them. */
  next: Link[]
  start: number
  /** The links that are still there. */
  links: Link[]
  /** The links that would help as much as the next cut. */
  same: ReadonlySet<Link>
}

/** One loop, or one of the short rings in a loop that is too large for the picture. */
interface Piece {
  loop: Loop
  ring: Node[]
  large: boolean
}
interface Movement {
  parts: (Piece & { nodes: Node[]; part: Part })[]
  trains: { nodes: Node[]; gears: Gear[] }[]
  plan: Plan
}

/** The rings that the picture shows, the most important ones first. */
function piecesOf(c: Context, { loops }: Waits): Piece[] {
  const small = loops.filter((l) => !isLarge(l))
  const pieces = small.map((loop): Piece => ({ loop, ring: loop.rings[0], large: false }))
  const large = loops.filter(isLarge)
  if (!large.length) return pieces
  // The number of gears for which a name still fits in the smallest one.
  const most = clamp((c.width * c.height) / (c.width < 1000 ? 22000 : 25500), 8, 48)
  let gears = small.reduce((s, l) => s + l.nodes.length, 0)
  const some: Piece[] = []
  for (let k = 0; large.some((l) => k < l.rings.length); k++)
    for (const loop of large) {
      const ring = loop.rings[k]
      if (!ring || (some.length && gears + ring.length > most)) continue
      gears += ring.length
      some.push({ loop, ring, large: true })
    }
  // The small loops stand behind the first rings, because the last ones go when the space is small.
  return [...some.slice(0, 3), ...pieces, ...some.slice(3)]
}

/** Make a gear for each capability in a loop, and find a place for all of them. */
function movement(c: Context, w: Waits, pieces: readonly Piece[], frame: Frame): Movement {
  const links = new Map<Node, number>()
  for (const l of c.links) for (const x of [l.from, l.to]) links.set(x, (links.get(x) ?? 0) + 1)
  const large = pieces.some((p) => p.large)
  // A few large gears need smaller teeth, or they look like the gears of a mill.
  const many = w.inside.size + (w.trains[0]?.length ?? 0)
  const fine = many < 7 ? 64 : many < 14 ? 46 : 35
  // When each one has very many links, all gears would have hundreds of fine teeth.
  const all = [...pieces.flatMap((p) => p.ring), ...w.trains.flat()].map((x) => links.get(x) ?? 1)
  const usual = all.sort((a, b) => a - b)[all.length >> 1]
  const part = !large && usual > 8 ? 5 / usual : 1
  const teeth = (x: Node) => (large ? teethIn : teethOf)((links.get(x) ?? 1) * part, fine)
  const made = pieces.map((piece) => {
    const { loop, ring } = piece
    const part = ringOf(ring.map(teeth), fine)
    const nodes = [...ring]
    if (piece.large) return { ...piece, nodes, part }
    // A small ring has no space in the middle, so its number stands beside the first link to cut.
    if ((part.hole?.r ?? 0) < 0.3) part.extra = [beside(part, 0.45)]
    // The other capabilities of the loop touch a gear that they have a link with.
    for (let again = true; again; ) {
      again = false
      for (const x of loop.nodes) {
        if (nodes.includes(x)) continue
        for (const host of nodes) {
          if (!loop.links.some((l) => (l.from === x && l.to === host) || (l.to === x && l.from === host)))
            continue
          const gear = attach(part, nodes.indexOf(host), teeth(x), 3 * TIP)
          if (!gear) continue
          part.gears.push(gear)
          nodes.push(x)
          again = true
          break
        }
      }
    }
    return { ...piece, nodes, part }
  })
  const chains = w.trains.map((t) => t.slice(0, 24))
  const least = Math.min(frame.rx, frame.ry)
  const wish = {
    trains: chains.map((t) => t.map(teeth)),
    fine,
    gap: clamp(least * 0.03, 5, 13),
    wheel: least * 0.4,
    middle: large
      ? {
          r: clamp(least * 0.36, 44, 150),
          hand: handAt(made[0], w),
          words: c.width < 1000 ? 18 : 30,
        }
      : undefined,
  }
  // When the space is small, the smallest loops go to the rim.
  for (let k = made.length; k >= 0; k = large ? k - 1 : Math.min(k - 1, Math.floor(k * 0.8))) {
    const some = made.slice(0, k)
    // In a large loop, a name must fit in the smallest gear.
    const smallest = Math.min(...some.flatMap((m) => m.part.gears.map((x) => x.r)))
    const plan = planOf(
      frame,
      { ...wish, parts: some.map((m) => m.part) },
      least * (large ? 0.3 : many < 5 ? 0.46 : 0.36),
      large ? (c.width < 1000 ? 18 : 25) / smallest : k > 1 ? 17 : 5,
    )
    if (!plan) continue
    const parts = some.map((m, i) => ({ ...m, part: plan.parts[i] }))
    const trains = plan.trains.map((gears, i) => ({ gears, nodes: chains[plan.kept[i]] }))
    return { plan, parts, trains }
  }
  return { plan: { unit: least, parts: [], trains: [], kept: [] }, parts: [], trains: [] }
}

/** The point of the first ring where the first link to cut is. */
function handAt({ nodes, part }: { nodes: Node[]; part: Part }, { cuts }: Waits): Point | undefined {
  const a = part.gears[nodes.indexOf(cuts.list[0]?.from)],
    b = part.gears[nodes.indexOf(cuts.list[0]?.to)]
  if (!a || !b) return undefined
  const t = a.r / (a.r + b.r)
  return [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t]
}

export const clockwork = defineView({
  id: 'clockwork',
  title: 'Clockwork',
  question: 'Where do we wait for ourselves?',
  family: 'connection',
  limit: 130,
  most: 700,
  guide:
    'Gold gears form a loop: each waits for the one before it, so none can start. Cut the link at the hand. The spring counts all that wait. Large gears have many links. A very large loop shows only short rings.',
  channels: [
    {
      key: 'links',
      label: 'Links',
      kind: 'links',
      hint: 'Add links between capabilities. Each link goes from the capability that supplies to the one that needs it.',
    },
  ],
  params: (data) => {
    const most = loopsOf(data).cuts.list.length
    return most
      ? [
          {
            key: 'cuts',
            label: 'Links that we cut',
            type: 'range',
            min: 0,
            max: most,
            step: 1,
            default: 0,
          },
        ]
      : []
  },
  draw(c) {
    const { leaves } = c.atlas
    const w = loopsOf(c)
    const pieces = piecesOf(c, w)
    const large = pieces.some((p) => p.large)
    const state = stateOf(c, w, pieces)
    const { now } = state
    const colour = metal(c.theme.dark)
    const wide = c.width >= c.height
    const crown = 27
    const bezel = clamp(Math.min(c.width, c.height) * 0.018, 8, 16)
    const case_: Frame = {
      cx: (c.width - (wide ? crown : 0)) / 2,
      cy: (c.height + (wide ? 0 : crown)) / 2,
      rx: (c.width - (wide ? crown : 0)) / 2,
      ry: (c.height - (wide ? 0 : crown)) / 2,
      power: 4,
    }
    const inPieces = pieces.reduce((s, p) => s + (p.large ? p.ring : p.loop.nodes).length, 0)
    const less = leaves.length - inPieces - (w.trains[0]?.length ?? 0)
    const how = rimFor(c, Math.max(0, less), roundOf(case_))
    const inner: Frame = {
      ...case_,
      rx: case_.rx - bezel - how.depth[0],
      ry: case_.ry - bezel - how.depth[1],
    }
    const { parts, trains, plan } = c.keep('movement', () => movement(c, w, pieces, inner))
    const { unit } = plan
    const stuck = (x: Node) => now.inside.has(x) || now.behind.has(x)
    const tip = TIP * unit
    const geared = new Set([...parts, ...trains].flatMap((p) => p.nodes))

    c.defs.push(grain(c.uid + '-dots', colour.dots), grain(c.uid + '-grain', colour.grain))
    c.add(
      shell(colour, case_, wide, bezel),
      path(shape(inner), { fill: colour.plate }),
      path(shape(inner), { fill: 'url(#' + c.uid + '-dots)' }),
    )

    // The gears lie in openings of a bridge. The bridge has the wide stripes of a good watch.
    const discs: Disc[] = [
      ...parts.flatMap(({ part }) => discsOf(part, tip)),
      ...trains.flatMap((t) => discsOf(t, tip)),
      ...(plan.balance ? [plan.balance] : []),
    ]
    const cut = parts.map(({ nodes, part, large }) => {
      const own = discsOf(part, tip)
      // The hub of this loop, and all that belongs to other loops and trains.
      const others = discs.filter((d) => own.every((o) => o.x !== d.x || o.y !== d.y))
      if (!large) others.push(hubOf(part))
      return opened(nodes, part, state.links, (x) => !stuck(x), unit, others)
    })
    // The rings of a large loop lie in one opening with the balance wheel, because they are one loop.
    const ways = parts.flatMap((p) => (p.large && plan.balance ? between(plan.balance, p.part) : []))
    const all = [...discs, ...cut.flatMap((o) => discsOf(o, tip)), ...ways]
    const wall = clamp(unit * 0.42, 9, 26)
    const [bridge, hole, seat] = c.keep('openings ' + state.cuts, () => [
      ...around(all, inner, 14, [wall + 6]),
      ...around(all, inner, 8, [6, 6 + wall * 0.5]),
    ])
    const clip = c.uid + '-bridge'
    const top = bridge.map(blob).join('')
    const low = hole.map(blob).join('')
    const band = 30
    c.defs.push(h('clipPath', { id: clip }, path(top)))
    c.add(
      path(top, { fill: colour.line, stroke: colour.line, 'stroke-width': 7, 'stroke-linejoin': 'round' }),
      path(top, {
        fill: colour.bridge,
        stroke: colour.edge,
        'stroke-width': 3,
        'stroke-linejoin': 'round',
      }),
      g(
        { 'clip-path': 'url(#' + clip + ')' },
        range(Math.ceil((c.width + c.height) / band / 2)).map((i) => {
          const x = i * band * 2 - c.height * 0.5
          return path(
            outline([
              [x, 0],
              [x + band, 0],
              [x + band + c.height * 0.5, c.height],
              [x + c.height * 0.5, c.height],
            ]),
            { fill: colour.stripe },
          )
        }),
      ),
      path(low, { fill: colour.deep }),
      path(low, { fill: 'url(#' + c.uid + '-grain)' }),
      path(low, { fill: 'none', stroke: colour.edge, 'stroke-width': 5, 'stroke-linejoin': 'round' }),
      path(low, { fill: 'none', stroke: colour.line, 'stroke-width': 1.6, 'stroke-linejoin': 'round' }),
    )
    if (wall > 14) {
      const screws: Point[] = []
      for (const ring of seat)
        for (const p of ring)
          if (
            insideFrame(inner, p[0], p[1], wall * 0.6) &&
            screws.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > unit * 2.3)
          )
            screws.push(p)
      c.add(screws.map(([x, y], i) => screw(x, y, wall * 0.24, i * 1.1 + 0.4, colour)))
    }

    // The rim lies on the bridge.
    c.add(
      path(shape(inner, -4) + shape(inner), { fill: colour.light, 'fill-rule': 'evenodd' }),
      path(shape(inner, -1.6) + shape(inner), { fill: colour.case, 'fill-rule': 'evenodd' }),
      path(shape(case_, bezel) + shape(inner, -4), { fill: colour.rim, 'fill-rule': 'evenodd' }),
    )
    for (const { nodes, gears } of trains)
      c.add(nodes.map((x, i) => wheel(c, x, gears[i], 'free', tip, i % 2 ? 'back' : 'spin')))
    // In a train, a small arrow at each contact points to the capability that needs the other one.
    for (const { gears } of trains)
      c.add(
        gears.slice(1).map((b, i) => {
          const a = gears[i]
          const turn = Math.atan2(b.y - a.y, b.x - a.x)
          const x = a.x + (a.r - tip * 0.2) * Math.cos(turn),
            y = a.y + (a.r - tip * 0.2) * Math.sin(turn)
          return path(pointer(x, y, turn, clamp(unit * 0.06, 3.6, 7)), {
            fill: '#FFFFFF',
            stroke: colour.deep,
            'stroke-width': 2.4,
            'stroke-linejoin': 'round',
            'paint-order': 'stroke',
          })
        }),
      )
    if (plan.balance)
      c.add(balance(c, plan.balance, colour, state.left, large ? inLoops(c, state) : undefined))
    const flags: Mark[] = []
    parts.forEach((p, i) => {
      const { gears, turns } = cut[i]
      const kind = (x: Node) => (now.inside.has(x) ? 'loop' : now.behind.has(x) ? 'behind' : 'free')
      c.add(p.nodes.map((x, k) => wheel(c, x, gears[k], kind(x), tip, turns.get(x))))
      const { marks, flag } = p.large
        ? contacts(c, p, gears, tip, colour, state, discs, inner, plan.balance)
        : dial(c, p.loop, p.ring, p.nodes, p.part, gears, tip, colour, state, discs, inner)
      c.add(marks)
      flags.push(...flag)
    })
    c.add(flags)

    const rest = leaves.filter((l) => !geared.has(l))
    c.add(rim(c, how, now, rest, case_, bezel, colour, large))
    for (const l of leaves)
      c.note(
        l,
        'State',
        now.inside.has(l) ? 'Waits in a loop' : now.behind.has(l) ? 'Waits behind a loop' : 'Can start',
      )
    report(c, w, parts, state, colour)
  },
})

function stateOf(c: Context, { cuts: all }: Waits, pieces: readonly Piece[]): State {
  const cuts = clamp(Math.round(c.range('cuts')) || 0, 0, all.list.length)
  const gone = new Set(all.list.slice(0, cuts))
  const links = c.links.filter((l) => !gone.has(l))
  const next = all.list.slice(cuts, all.until[cuts])
  const [left, after] = [all.left[cuts], all.left[cuts + next.length] ?? 0]
  const same = c.keep('same ' + cuts, () => {
    const piece = pieces.find(({ loop }) => loop.links.includes(next[0]))
    // In a very large model, this search is too slow.
    if (next.length !== 1 || !piece || c.atlas.leaves.length > 600) return []
    const rings = pieces.filter((p) => p.loop === piece.loop).map((p) => p.ring)
    return rings.flatMap((ring) =>
      ring.flatMap((from, i) => {
        const to = ring[(i + 1) % ring.length]
        const link = links.find((l) => l.from === from && l.to === to)
        if (!link || link === next[0]) return []
        const rest = waiting(
          c.atlas.leaves,
          links.filter((l) => l !== link),
        )
        return rest.inside.size + rest.behind.size <= after ? [link] : []
      }),
    )
  })
  return { now: waitingAt(c, cuts), left, cuts, next, start: left - after, links, same: new Set(same) }
}

/** How many of those that wait are in a loop. Those that are not wait behind one. */
function inLoops(c: Context, { now, links }: State) {
  if (!now.inside.size) return undefined
  const loops = c.keep('loops ' + links.length, () => loopCount(c.atlas.leaves, links))
  return decimal(now.inside.size) + ' in ' + (loops === 1 ? 'one loop' : count(loops, 'loop'))
}

/** Small places on the way from the balance wheel to a ring, so that they lie in one opening. */
function between(hub: Disc, part: Part): Disc[] {
  const x = mean(part.gears.map((g) => g.x)) - hub.x,
    y = mean(part.gears.map((g) => g.y)) - hub.y
  const far = Math.hypot(x, y)
  return range(Math.floor(Math.max(0, far - hub.r) / 14)).map((i) => {
    const t = (hub.r + i * 14) / far
    return { x: hub.x + x * t, y: hub.y + y * t, r: 12 }
  })
}

type Kind = 'loop' | 'behind' | 'free'

/** A gear with the name of its capability. The teeth and the spokes can turn round the name. */
function wheel(c: Context, node: Node, x: Gear, kind: Kind, tip: number, turn?: 'spin' | 'back'): Mark {
  const tone = kind === 'loop' ? gold : steel
  const hue = c.color(node)
  const least = c.width < 1000 ? 7.5 : 9.5
  const nameIn = (face: number, min: number) =>
    c.text.fit(node.short, {
      width: face * 1.76,
      height: face * 1.45,
      max: clamp(x.r * 0.24, 10.5, 20),
      min,
      weight: 600,
      lines: 4,
    })
  // A small gear has a larger middle in place of long spokes, so that its name fits.
  const faces = [x.r < 44 ? 0.74 : 0.67, 0.78, 0.82, 0.86].map((k) => k * x.r)
  const face = faces.find((f) => nameIn(f, 9.5)) ?? faces[faces.length - 1]
  const name =
    nameIn(face, least) ??
    c.text.place(node.short, { width: x.r * 2, height: face * 1.45, max: least, min: least, weight: 600 })
  const collar = Math.max(1.4, x.r * 0.035)
  return c.cap(
    node,
    { x: x.x - face, y: x.y - face, width: 2 * face, height: 2 * face },
    {},
    g(
      turn ? alive(turn, { time: x.teeth * 0.7 }) : {},
      circle(x.x, x.y, x.r + tip, { fill: 'none' }),
      path(
        toothed(x) +
          (face < x.r * 0.8 ? windows(x, x.r * 0.5, x.r * 0.85, x.teeth > 60 ? 6 : 5, x.r * 0.09) : ''),
        { fill: tone.face, 'fill-rule': 'evenodd' },
      ),
      circle(x.x, x.y, x.r * 0.91, { fill: 'none', stroke: tone.dark, 'stroke-width': 1.1 }),
    ),
    // One that waits behind a loop has a gold ring, as its jewel would have.
    kind === 'behind' && circle(x.x, x.y, face + collar + 3, { fill: gold.face }),
    circle(x.x, x.y, face + collar, { fill: tone.light }),
    circle(x.x, x.y, face, { fill: hue, 'data-mark': 1 }),
    c.block(x.x, x.y, name, {
      'font-weight': 600,
      fill: c.on(hue),
      ...(name.width > face * 1.9 ? halo(hue, 2.4) : {}),
    }),
  )
}

/** The disc with the number of a loop: in the middle of the ring, or beside a small ring. */
function hubOf(part: Part): Disc {
  const out = part.extra?.[0]
  const at = out ?? part.hole!
  const r = out ? at.r * 0.82 : clamp(at.r * (at.r < 74 ? 0.58 : 0.4), Math.min(at.r * 0.8, 17), 60)
  return { x: at.x, y: at.y, r }
}

/** A click makes the next cuts. */
const clickOf = ({ cuts, next }: State) => ({ 'data-set': 'cuts=' + (cuts + next.length) })
const wordsOf = ({ cuts, next, start }: State) => [
  next.length > 1
    ? 'Cut these ' + next.length + (cuts ? ' next' : ' first')
    : cuts
      ? 'Cut next'
      : 'Cut first',
  start ? start + ' can start' : '',
]

/** The point between two gears that touch, or that touched before the cut. */
function touching(i: number, j: number, before: readonly Gear[], now: readonly Gear[]) {
  if (i < 0 || j < 0) return undefined
  const [a, b] = [before[i], before[j]]
  if (Math.abs(Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r) > 0.5) return undefined
  const [p, q] = [now[i], now[j]]
  const all = Math.hypot(q.x - p.x, q.y - p.y)
  const t = (p.r + (all - p.r - q.r) / 2) / all
  return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, turn: Math.atan2(q.y - p.y, q.x - p.x) }
}

/** The arrows of a short ring in a large loop, and the hand from the balance wheel to the next cut. */
function contacts(
  c: Context,
  { ring, part }: { ring: readonly Node[]; part: Part },
  gears: readonly Gear[],
  tip: number,
  colour: Metal,
  state: State,
  discs: readonly Disc[],
  frame: Frame,
  hub?: Disc,
): { marks: Mark[]; flag: Mark[] } {
  const marks: Mark[] = []
  const flag: Mark[] = []
  ring.forEach((from, i) => {
    const j = (i + 1) % ring.length
    const p = touching(i, j, part.gears, gears)
    if (!p) return
    const link = state.links.find((l) => l.from === from && l.to === ring[j])
    if (!link) {
      marks.push(circle(p.x, p.y, 4, { fill: colour.deep, stroke: orange, 'stroke-width': 2 }))
      return
    }
    // A pair has two links at one contact, so each arrow stands a little to its side.
    const side = ring.length === 2 ? Math.min(gears[i].r, gears[j].r) * 0.36 : 0
    const x = p.x - Math.sin(p.turn) * side,
      y = p.y + Math.cos(p.turn) * side
    const next = state.next.includes(link)
    const tone = next || state.same.has(link) ? orange : '#FFFFFF'
    const s = clamp(tip * 2.6, 4, 6.5) * (next ? 1.3 : 1)
    const arrow = path(pointer(x, y, p.turn, s), {
      fill: tone,
      stroke: colour.deep,
      'stroke-width': 2.6,
      'stroke-linejoin': 'round',
      'paint-order': 'stroke',
    })
    if (!next || !hub) {
      marks.push(arrow)
      return
    }
    const click = clickOf(state)
    const from_ = plateOf(hub, 2)
    const turn = Math.atan2(p.y - hub.y, p.x - hub.x)
    const at = { x: hub.x + from_ * Math.cos(turn), y: hub.y + from_ * Math.sin(turn) }
    const long = Math.hypot(p.x - at.x, p.y - at.y)
    // The hand has a free way only when no gear lies between the wheel and this link.
    const free = discs.every((d) => {
      if (d.x === hub.x && d.y === hub.y) return true
      // The end of the hand goes between the teeth of its two gears.
      const own = Math.hypot(p.x - d.x, p.y - d.y) < d.r + tip * 2
      const end = Math.max(0, long - (own ? d.r * 0.8 : 0))
      const t = clamp((d.x - at.x) * Math.cos(turn) + (d.y - at.y) * Math.sin(turn), 0, end)
      return Math.hypot(at.x + t * Math.cos(turn) - d.x, at.y + t * Math.sin(turn) - d.y) > d.r - tip
    })
    if (free) {
      const wide = Math.max(4, hub.r * 0.055)
      const q = (u: number, v: number): Point => [
        at.x + u * Math.cos(turn) - v * Math.sin(turn),
        at.y + u * Math.sin(turn) + v * Math.cos(turn),
      ]
      marks.push(
        g(
          click,
          path(
            outline([
              q(0, wide * 0.8),
              q(hub.r * 0.5, wide),
              q(long, 1.3),
              q(long, -1.3),
              q(hub.r * 0.5, -wide),
              q(0, -wide * 0.8),
            ]),
            {
              fill: orange,
              stroke: colour.deep,
              'stroke-width': 1.5,
              'stroke-linejoin': 'round',
            },
          ),
        ),
      )
    }
    marks.push(g(click, arrow))
    if (link !== state.next[0]) return
    // The plate with the words stands beside the hand, or on the other side of the link without a hand.
    const half = hub.r - from_ + (long - hub.r + from_) * 0.45
    const some = discs.map((d) => (d.x === hub.x && d.y === hub.y ? { ...d, r: d.r * 0.9 } : d))
    const roots = free
      ? [half * 0.7, half, half * 1.3].flatMap((t) =>
          [-1, 1].map((side) => ({
            x: at.x + t * Math.cos(turn),
            y: at.y + t * Math.sin(turn),
            r: 0,
            away: turn + (side * Math.PI) / 2,
          })),
        )
      : [{ x: p.x, y: p.y, r: 0, away: turn }]
    const note = flagAt(c, roots, wordsOf(state), colour, some, frame, free ? 60 : 190)
    if (note) flag.push(g(click, note))
  })
  return { marks, flag }
}

/** The middle of a loop: the number that still waits in it, the direction, and a hand for each cut. */
function dial(
  c: Context,
  loop: Loop,
  ring: readonly Node[],
  nodes: readonly Node[],
  part: Part,
  gears: readonly Gear[],
  tip: number,
  colour: Metal,
  state: State,
  discs: readonly Disc[],
  frame: Frame,
): { marks: Mark[]; flag: Mark[] } {
  const out = part.extra?.[0]
  const at = out ?? part.hole!
  const hub = hubOf(part).r
  const marks: Mark[] = []
  const flag: Mark[] = []
  const left = loop.nodes.filter((x) => state.now.inside.has(x)).length
  const touch = (from: Node, to: Node, list: readonly Gear[]) =>
    touching(nodes.indexOf(from), nodes.indexOf(to), part.gears, list)
  // An arrow at each contact points to the capability that waits.
  if (!out && at.r > 40 && left) {
    marks.push(
      circle(at.x, at.y, at.r * 0.86, {
        fill: 'none',
        stroke: colour.light,
        'stroke-width': 1,
        'stroke-opacity': 0.55,
      }),
    )
    ring.forEach((from, i) => {
      const to = ring[(i + 1) % ring.length]
      const p = touch(from, to, part.gears)
      const link = state.links.find((l) => l.from === from && l.to === to)
      if (!p || !link || state.next.includes(link)) return
      const good = state.same.has(link)
      const s = clamp(at.r * 0.055, 4, 8) * (good ? 1.35 : 1)
      const far = Math.hypot(p.x - at.x, p.y - at.y)
      const k = at.r * 0.86
      const x = at.x + ((p.x - at.x) / far) * k,
        y = at.y + ((p.y - at.y) / far) * k
      const across = Math.atan2(y - at.y, x - at.x)
      // The arrow lies on the circle round the hub, and goes the same way as the link.
      const way = Math.cos(p.turn - across - Math.PI / 2) > 0 ? 1 : -1
      marks.push(
        path(pointer(x, y, across + (way * Math.PI) / 2, s), { fill: good ? orange : colour.light }),
      )
    })
  }
  for (const cut of loop.cuts) {
    const gone = !state.links.includes(cut)
    const first = state.next.includes(cut)
    const p = touch(cut.from, cut.to, gone ? gears : part.gears)
    if (!p) continue
    if (gone) {
      // A small ring shows where a link was. A click brings it back.
      marks.push(
        circle(p.x, p.y, Math.max(3.4, tip), {
          fill: colour.deep,
          stroke: orange,
          'stroke-width': 2,
        }),
      )
      continue
    }
    const tone = first ? orange : later
    // No hand can go through a gear, so a link outside the ring gets a mark on its teeth.
    const inside = ring.includes(cut.from) && ring.includes(cut.to)
    const hand = inside
      ? handTo(at, p, hub, tip, first ? 0.27 : 0.15, { fill: tone, stroke: colour.deep })
      : circle(p.x, p.y, Math.max(4, tip * 1.8), { fill: tone, stroke: colour.deep, 'stroke-width': 1.5 })
    if (!first) {
      marks.push(hand)
      continue
    }
    const click = clickOf(state)
    marks.push(g(click, hand))
    if (cut !== state.next[0]) continue
    const away = Math.atan2(p.y - at.y, p.x - at.x) + (out ? Math.PI : inside ? 0 : Math.PI)
    const note = flagAt(
      c,
      [out ? { x: at.x, y: at.y, r: hub, away } : { x: p.x, y: p.y, r: 0, away }],
      wordsOf(state),
      colour,
      [...discs.filter((d) => d !== at), ...(out ? [{ x: at.x, y: at.y, r: hub + 2 }] : [])],
      frame,
    )
    if (note) flag.push(g(click, note))
  }
  const waitsHere = left > 0
  marks.push(
    circle(at.x, at.y, hub + 1.5, { fill: colour.deep }),
    circle(at.x, at.y, hub, { fill: waitsHere ? orange : steel.face }),
    c.label(at.x, at.y + hub * 0.42, String(left), hub * 1.2, {
      'text-anchor': 'middle',
      'font-weight': 700,
      fill: waitsHere ? '#FFFFFF' : '#102B35',
    }),
  )
  return { marks, flag }
}

/** The colour of a hand for a later cut. */
const later = '#9C5636'

/** The shape of a small arrow with its middle at `x`, `y`. */
const pointer = (x: number, y: number, a: number, s: number) => {
  const q = (u: number, v: number): Point => [
    x + s * (u * Math.cos(a) - v * Math.sin(a)),
    y + s * (u * Math.sin(a) + v * Math.cos(a)),
  ]
  return outline([q(1.5, 0), q(-0.7, 1.1), q(-0.2, 0), q(-0.7, -1.1)])
}

/** A hand of the watch from the hub to the point where two gears touch. */
function handTo(
  at: Disc,
  p: { x: number; y: number },
  hub: number,
  tip: number,
  part: number,
  attrs: Attrs,
) {
  const turn = Math.atan2(p.y - at.y, p.x - at.x)
  const long = Math.hypot(p.x - at.x, p.y - at.y) + tip * 0.5
  const thick = Math.max(2.6, hub * part)
  const wide = Math.max(hub * 1.3, at.r * 0.92)
  const q = (u: number, v: number): Point => [
    at.x + u * Math.cos(turn) - v * Math.sin(turn),
    at.y + u * Math.sin(turn) + v * Math.cos(turn),
  ]
  return path(
    outline([
      q(0, thick * 0.7),
      q(wide, thick),
      q(long, 1.4),
      q(long, -1.4),
      q(wide, -thick),
      q(0, -thick * 0.7),
    ]),
    { 'stroke-width': 1.5, 'stroke-linejoin': 'round', ...attrs },
  )
}

/** A place from which a small line goes to a plate. */
interface Root extends Disc {
  /** The direction in which the search starts. */
  away: number
}

/**
 * A small plate that says what a cut gives, at the nearest free place. In a small space it lies on some
 * teeth, or says less.
 */
function flagAt(
  c: Context,
  roots: readonly Root[],
  words: readonly string[],
  colour: Metal,
  discs: readonly Disc[],
  frame: Frame,
  most = 190,
): Mark | undefined {
  const size = c.width < 1000 ? 10.5 : 13
  const thin = discs.map((d) => ({ ...d, r: d.r * 0.86 }))
  for (const lines of [words.filter(Boolean), words.slice(0, 1)]) {
    const w = Math.max(...lines.map((l, i) => c.text.width(l, size, i ? 500 : 700))) + 14,
      h = lines.length * size * 1.16 + 8
    for (const own of [discs, thin]) {
      let best: { root: Root; at: Spot } | undefined
      for (const root of roots) {
        const at = spotFor(root, w, h, own, frame, best ? best.at.far : most)
        if (at) best = { root, at }
      }
      if (best) return plate(c, best.root, best.at, lines, w, h, size, colour)
    }
  }
  return undefined
}

interface Spot {
  x: number
  y: number
  far: number
  turn: number
}
/** The nearest free place for a box of this size. */
function spotFor(
  from: Root,
  w: number,
  h: number,
  discs: readonly Disc[],
  frame: Frame,
  most: number,
): Spot | undefined {
  const spread = from.r ? Math.PI : 1.1
  const free = (x: number, y: number) => {
    for (const d of discs) {
      const dx = Math.max(0, Math.abs(d.x - x) - w / 2),
        dy = Math.max(0, Math.abs(d.y - y) - h / 2)
      if (dx * dx + dy * dy <= (d.r + 3) ** 2) return false
    }
    for (const i of [-w / 2, w / 2])
      for (const j of [-h / 2, h / 2]) if (!insideFrame(frame, x + i, y + j, 4)) return false
    return true
  }
  /** The line to the plate must not go through a gear. */
  const clear = (ux: number, uy: number, far: number) => {
    if (far < 14) return true
    for (let i = 0; i < 12; i++) {
      const t = 12 + ((far - 12) * i) / 11
      const x = from.x + ux * t,
        y = from.y + uy * t
      for (const d of discs) if ((x - d.x) ** 2 + (y - d.y) ** 2 <= Math.max(0, d.r - 9) ** 2) return false
    }
    return true
  }
  for (let far = from.r + 8; far < most; far += 5)
    for (let by = 0; by <= spread; by += 0.12)
      for (const turn of by ? [from.away + by, from.away - by] : [from.away]) {
        const ux = Math.cos(turn),
          uy = Math.sin(turn)
        // The distance to the edge of the plate, and then to its middle.
        const half = Math.min(w / 2 / Math.max(1e-6, Math.abs(ux)), h / 2 / Math.max(1e-6, Math.abs(uy)))
        const x = from.x + ux * (far + half),
          y = from.y + uy * (far + half)
        if (free(x, y) && clear(ux, uy, far)) return { x, y, far, turn }
      }
  return undefined
}

function plate(
  c: Context,
  root: Root,
  { x, y, far, turn }: Spot,
  lines: readonly string[],
  w: number,
  h: number,
  size: number,
  colour: Metal,
): Mark {
  const at = (t: number): Point => [root.x + Math.cos(turn) * t, root.y + Math.sin(turn) * t]
  const way = outline([at(root.r), at(far + 2)], false)
  return g(
    {},
    path(way, { stroke: colour.deep, 'stroke-width': 5.6 }),
    path(way, { stroke: orange, 'stroke-width': 2.8 }),
    rect(x - w / 2, y - h / 2, w, h, { rx: 4, fill: orange, stroke: colour.deep, 'stroke-width': 1.5 }),
    lines.map((l, i) =>
      c.label(x, y - h / 2 + 4 + size * (0.9 + 1.16 * i), l, size, {
        'text-anchor': 'middle',
        'font-weight': i ? 500 : 700,
        fill: '#FFFFFF',
      }),
    ),
  )
}

/** A small gear for the legend. */
const token = (label: string, tone: typeof gold): Legend => {
  const x: Gear = { x: 11, y: 12, r: 8.5, teeth: 14, phase: 0 }
  return {
    type: 'art',
    label,
    width: 22,
    height: 24,
    marks: [path(toothed(x), { fill: tone.face }), circle(11, 12, 4.6, { fill: '#5B7480' })],
  }
}

function report(c: Context, w: Waits, parts: Movement['parts'], state: State, colour: Metal) {
  const { loops, trains, cuts: all } = w
  const { leaves } = c.atlas
  const { now, next, cuts, same, left } = state
  const behind = [...now.behind]
  const large = parts.some((p) => p.large)
  // The same signs after each cut, because a change of the legend would move the gears.
  c.domainLegend()
  if (loops.length) {
    c.legends.push(token('In a loop', gold))
    if (w.behind.length)
      c.legends.push({
        type: 'art',
        label: 'Behind a loop',
        width: 18,
        height: 24,
        marks: jewel(9, 12, 4.6, 'behind', c.quiet, colour.rim),
      })
  }
  c.legends.push(token('Can start', steel))
  if (loops.length)
    c.legends.push({
      type: 'art',
      label: 'Link to cut',
      width: 30,
      height: 24,
      marks: [
        circle(6, 12, 5.5, { fill: orange }),
        path('M6 9.5L20 8L30 12L20 16L6 14.5Z', { fill: orange }),
      ],
    })

  const part = Math.round((left / leaves.length) * 100)
  const pair = (l: Link) => l.from.short + ' to ' + l.to.short
  const waitsIn = (k: number) => {
    const w = waitingAt(c, k)
    return leaves.filter((l) => w.inside.has(l) || w.behind.has(l))
  }
  const free = (a: number, b: number) => {
    const still = new Set(waitsIn(b))
    return waitsIn(a).filter((l) => !still.has(l))
  }
  /** What the next cut gives. */
  const ahead = () => {
    if (!next.length) return
    const start = free(cuts, cuts + next.length)
    const ends = [...new Set(next.map((l) => l.to))]
    c.find(
      (cuts ? 'Next, cut ' : 'First, cut ') +
        (next.length === 1
          ? 'the link from ' + pair(next[0])
          : ends.length === 1
            ? 'the ' + next.length + ' links in the loop that ' + ends[0].short + ' waits for'
            : count(next.length, 'link')) +
        '. ' +
        (start.length
          ? 'Then ' + count(start.length, 'capability') + ' can start.'
          : 'It opens a loop, but no capability can start before the next cut.') +
        (same.size ? ' A cut at an orange arrow has the same result.' : ''),
      start.length ? start : [next[0].from, next[0].to],
    )
  }
  if (cuts) {
    c.find(
      'After ' +
        count(cuts, 'cut') +
        ', ' +
        (left
          ? count(left, 'capability') + ' still ' + (left === 1 ? 'waits' : 'wait')
          : 'no capability waits') +
        '. Before the cuts, it was ' +
        all.left[0] +
        '.',
      left ? [...now.inside, ...behind] : free(0, cuts),
    )
    const start = free(cuts - 1, cuts)
    if (start.length && start.length < 40)
      c.find(
        'The last cut lets ' +
          count(start.length, 'capability') +
          ' start: ' +
          list(start.map((x) => x.short)) +
          '.',
        start,
      )
    ahead()
  } else if (loops.length) {
    const [first] = loops
    const rings = parts.filter((p) => p.large && p.loop === first).map((p) => p.ring)
    c.find(
      count(first.nodes.length, 'capability') +
        ' wait for each other in ' +
        (loops.length > 1 ? 'the largest loop' : 'one loop') +
        (rings.length
          ? '. No ring of gears can show all of them, so the gears show ' +
            (rings.length === 1 ? 'one short loop' : rings.length + ' short loops') +
            ' inside it.'
          : ': ' + list([...new Set([...first.rings[0], ...first.nodes])].map((x) => x.short)) + '.'),
      first.nodes,
    )
    if (rings.length) {
      // The ring in which most other capabilities wait too.
      const links = (ring: readonly Node[]) =>
        first.links.reduce((s, l) => s + (ring.includes(l.from) || ring.includes(l.to) ? 1 : 0), 0) /
        ring.length
      const ring = rings.reduce((a, b) => (links(b) > links(a) ? b : a))
      c.find(
        'A short loop with many links goes from ' +
          ring
            .map((x) => x.short)
            .join(', to ')
            .replace(', to ', ' to ') +
          ' and back to ' +
          ring[0].short +
          '.',
        ring,
      )
    }
    c.find(
      (loops.length > 1 ? 'The model has ' + count(loops.length, 'loop') + '. ' : '') +
        (behind.length
          ? count(behind.length, 'more capability', 'more capabilities') +
            (behind.length === 1 ? ' waits' : ' wait') +
            ' behind ' +
            (loops.length > 1 ? 'them' : 'the loop') +
            '. Together, this is ' +
            part +
            '% of the model.'
          : 'No other capability waits behind ' + (loops.length > 1 ? 'them.' : 'the loop.')),
      behind.length ? behind : first.nodes,
    )
    ahead()
    c.find(
      'Cut ' + all.list.length + ' of ' + count(c.links.length, 'link') + ', and no loop is left.',
      all.list.flatMap((l) => [l.from, l.to]),
    )
  } else {
    const [long] = trains
    c.find('This model has no loop. No capability waits for itself, so all gears can turn.')
    if (long)
      c.find(
        'The longest chain has ' +
          count(long.length, 'capability') +
          ', from ' +
          long[0].short +
          ' to ' +
          long[long.length - 1].short +
          '.',
        long,
      )
  }
  c.description =
    'The inside of a watch. ' +
    (left
      ? count(now.inside.size, 'capability') +
        ' in a loop are gold gears that cannot turn. ' +
        count(behind.length, 'capability') +
        (behind.length === 1 ? ' waits' : ' wait') +
        ' behind them.'
      : 'All gears can turn, because no loop is left in the links.')
}
