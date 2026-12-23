import type { Node } from '../model/types.js'
import { circle, g, path } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { clamp, draw, overlap, range, sum } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import { away, close, distance, inside, meet, right, segments, together, unit } from './fortress-plan.js'
import type { Line, Plan, Rampart } from './fortress-plan.js'
import { halo, lower } from './parts.js'
import { decimal } from './view.js'
import type { Bound, Context } from './view.js'

/** The colours of the engraved plan. */
export interface Look {
  paper: string
  bank: string
  hatch: string
  water: string
  wave: string
  shade: string
  court: string
  wall: string
  alert: string
}
/** One capability: its piece of the wall, and the store behind it. */
export interface Section {
  node: Node
  slot: Slot
  thick: number | undefined
  store: { at: Point; side: number; turn: Point }
}
export interface Slot {
  from: number
  to: number
  wall: Rampart
  /** The distance to the opposite wall. */
  room: number
  /** True for the outer side of a bastion. */
  face: boolean
}
/** All that the parts of the drawing share. */
export interface Field {
  c: Context
  look: Look
  plan: Plan
  rim: number
  /** The thickness of the largest possible wall. */
  thick: number
  /** The thickness that is enough: the limit. */
  enough: number
  sections: Section[]
  /** The inside of the walls. */
  yard: Point[]
  /** The important capabilities, the most open one first. */
  top: Node[]
  open: Node[]
  strong: Node[]
  /** The two measures, for the names of layouts that are kept. */
  key: string
  /** The place of the large number. */
  heart: Box
  /** The places of the names of the domains that stand on their islands. */
  signs: Box[]
}

const edges = ({ x, y, width, height }: Box): Line[] => {
  const [a, b, c, d]: Point[] = [
    [x, y],
    [x + width, y],
    [x + width, y + height],
    [x, y + height],
  ]
  return [
    [a, b],
    [b, c],
    [c, d],
    [d, a],
  ]
}
/** True when a line goes through the edge of a box. */
export const cuts = (l: Line, box: Box) =>
  Math.max(l[0][0], l[1][0]) > box.x &&
  Math.min(l[0][0], l[1][0]) < box.x + box.width &&
  Math.max(l[0][1], l[1][1]) > box.y &&
  Math.min(l[0][1], l[1][1]) < box.y + box.height &&
  edges(box).some((e) => meet(l, e))
/** The point of a box that is nearest to `p`. */
const nearest = (p: Point, b: Box): Point => [
  clamp(p[0], b.x, b.x + b.width),
  clamp(p[1], b.y, b.y + b.height),
]
const gapTo = (p: Point, b: Box) => {
  const q = nearest(p, b)
  return Math.hypot(q[0] - p[0], q[1] - p[1])
}
const small = (c: Context) => Math.min(c.width, c.height) < 600

interface Name {
  box: Box
  lines: string[]
  cost: number
  /** The thin line to the store, when the name is not beside it or another store is as near. */
  lane?: Line
}

/** With more names than this, the town is full. A large model shows the ones that a rival looks at next. */
const crowd = 160
const some = 34

/** The names of the capabilities in the town, the important ones first, as many as have room. */
export function names(field: Field, named: ReadonlySet<Node>): { marks: Mark[]; rest: Node[] } {
  const { c, look, sections, strong, heart, yard, top } = field
  const value = c.measure('importance'),
    lead = c.measure('wall')
  const main = new Set(strong),
    much = new Set(top)
  const rank = new Map(top.map((l, i) => [l, i]))
  const free = sections.filter((s) => !named.has(s.node))
  const order =
    sections.length > crowd
      ? free
          .filter((s) => much.has(s.node) || main.has(s.node))
          .sort(
            (a, b) =>
              Number(main.has(b.node)) - Number(main.has(a.node)) || rank.get(a.node)! - rank.get(b.node)!,
          )
          .slice(0, some)
      : free.sort(
          (a, b) => (value.of(b.node) ?? 0) - (value.of(a.node) ?? 0) || (b.thick ?? 0) - (a.thick ?? 0),
        )
  const walls = segments(yard)
  const stores = sections.map((s): Box => {
    const r = s.store.side * 0.62 + 1
    return { x: s.store.at[0] - r, y: s.store.at[1] - r, width: 2 * r, height: 2 * r }
  })
  const home = new Map(order.map((s) => [s, inside(s.store.at, yard)]))
  const write = (base: number) => {
    const all = order.map((s) => {
      const strong = main.has(s.node)
      const size = base + (strong ? 2 : much.has(s.node) ? 1 : 0),
        weight = strong ? 700 : 500
      const text = s.node.short + (strong ? ' ' + decimal(lead.of(s.node)!) : '')
      const far = 125 + c.text.width(text, size, weight)
      const near = {
        marks: stores.filter((b) => gapTo(s.store.at, b) < far),
        walls: walls.filter((l) => close(s.store.at, l, far) && distance(s.store.at, l) < far),
        others: sections.filter(
          (o) => o !== s && Math.hypot(o.store.at[0] - s.store.at[0], o.store.at[1] - s.store.at[1]) < far,
        ),
        home: home.get(s)!,
      }
      return { s, strong, size, weight, places: placesOf(c, s, text, size, weight, near) }
    })
    return { all, found: arrange(all, heart, much) }
  }
  const { all, found } = c.keep(['names', field.key, c.range('limit')].join('|'), () =>
    write(small(c) ? 9.5 : sections.length < 60 || sections.length > crowd ? 13 : 11.5),
  )
  const marks = all.flatMap(({ s, strong, size, weight }) => {
    const name = found.get(s)
    if (!name) return []
    const { box, lines, lane } = name
    return g(
      { 'data-cap': s.node.id },
      lane && path(draw(lane, false), { stroke: c.quiet, 'stroke-width': 0.8 }),
      c.block(
        box.x + box.width / 2,
        box.y + box.height / 2,
        { lines, size, leading: size * 1.04 },
        { 'font-weight': strong ? 700 : weight, fill: c.ink, ...halo(look.court, 2.5) },
      ),
    )
  })
  const rest = all.filter(({ s }) => much.has(s.node) && !found.has(s)).map(({ s }) => s.node)
  return { marks, rest: sections.length > crowd ? [] : rest }
}

/** A name that asks for a place. */
interface Wish {
  s: Section
  places: Name[]
}
/** Give each name its place, so that no two names touch. */
function arrange(all: readonly Wish[], heart: Box, much: ReadonlySet<Node>) {
  const put = (found: Map<Section, Name>, list: readonly Wish[]) => {
    for (const q of list) {
      found.delete(q.s)
      const best = free(q.places, [{ box: heart }, ...found.values()])
      if (best) found.set(q.s, best)
    }
    return list.filter((q) => !found.has(q.s))
  }
  // The important names come first. One that finds no place goes to the front, and all of them try again.
  let first = all.filter((q) => much.has(q.s.node))
  let found = new Map<Section, Name>()
  for (let round = 0; round < 7; round++) {
    const next = new Map<Section, Name>()
    const late = put(next, first)
    if (!round || next.size > found.size) found = next
    if (!late.length) break
    first = [...late, ...first.filter((q) => !late.includes(q))]
  }
  // Then each name takes the best place that the others leave.
  put(
    found,
    all.filter((q) => !much.has(q.s.node)),
  )
  put(found, all)
  put(found, all)
  return found
}

/** How far a name can be from its store. An important one can go further. */
const reach = [2, 6, 11, 17, 24, 32, 42, 54, 68, 84]

/** All places for a name round its store, on one line or on two, the best ones first. */
function placesOf(
  c: Context,
  s: Section,
  text: string,
  size: number,
  weight: number,
  near: { marks: Box[]; walls: Line[]; others: Section[]; home: boolean },
): Name[] {
  const [x, y] = s.store.at
  const inwards = right(s.store.turn)
  const radius = s.store.side * 0.6
  const shapes = [[text], c.text.wrap(text, size, c.text.width(text, size, weight) * 0.62, weight)].filter(
    (l, i) => !i || l.length === 2,
  )
  const out: Name[] = []
  for (const lines of shapes) {
    const width = Math.max(...lines.map((l) => c.text.width(l, size, weight))),
      height = lines.length * size * 1.04
    for (const gap of reach)
      for (let q = 0; q < 28; q++) {
        // Above and below a store, the name can also start or end there.
        const slide = q < 24 ? 0 : q % 2 ? 0.44 : -0.44
        const k = q < 24 ? q : q < 26 ? 6 : 18
        const a = (k * Math.PI) / 12
        const d: Point = [Math.cos(a), Math.sin(a)]
        const push = (v: number, half: number) => (Math.abs(v) < 0.2 ? 0 : Math.sign(v) * half)
        const box = {
          x: x + d[0] * (radius + gap) + push(d[0], width / 2) - width / 2 + slide * width,
          y: y + d[1] * (radius + gap) + push(d[1], height / 2) - height / 2,
          width,
          height,
        }
        if (near.marks.some((t) => overlap(t, box, 1))) continue
        if (near.walls.some((l) => cuts(l, box))) continue
        if (together([box.x, box.y], s.store.at, near.walls) !== near.home) continue
        const own = gapTo(s.store.at, box) - radius
        const doubt = near.others.some((o) => gapTo(o.store.at, box) - o.store.side * 0.6 < own + 5)
        let lane: Line | undefined
        if (own > 13 || (doubt && own > 5)) {
          const to = nearest(s.store.at, box)
          const u = unit(s.store.at, to)
          lane = [away(s.store.at, u, radius + 1), away(to, u, -1.5)]
          // The line must not go over a wall or the store of another one.
          if (near.others.some((o) => distance(o.store.at, lane!) < o.store.side * 0.6)) continue
          if (near.walls.some((l) => meet(l, lane!))) continue
        }
        const turn = 1 - d[0] * inwards[0] - d[1] * inwards[1]
        const cost = gap * 1.6 + (lines.length - 1) * 5 + turn * 9 + (slide ? 4 : 0) + (doubt ? 16 : 0)
        out.push({ box, lines, cost, lane })
      }
  }
  return out.sort((a, b) => a.cost - b.cost)
}

/** The first place that does not touch the other names and their lines. */
const free = (places: readonly Name[], names: readonly { box: Box; lane?: Line }[]) =>
  places.find(({ box, lane }) =>
    names.every(
      (t) =>
        !overlap(t.box, box, 3) &&
        !(t.lane && (cuts(t.lane, box) || (lane && meet(t.lane, lane)))) &&
        !(lane && cuts(lane, t.box)),
    ),
  )

interface Attack {
  node: Node
  /** The end of the arrow in the hole. */
  to: Point
  /** The way out of the fort. */
  out: number
  width: number
  height: number
  /** The name, on one or two lines. */
  lines: string[]
  sub: string
}
/** A place outside the fort that is in use. */
export interface Taken {
  box: Box
  lane?: Line
}
interface Aim {
  box: Box
  tail: Point
  /** The text is to the right of the tail, to the left, or above and below. */
  side: number
  cost: number
}

/** Important names without a place in the town stand outside, with a thin line to their wall. */
export function outside(field: Field, nodes: readonly Node[], taken: readonly Taken[]): Mark[] {
  const { c, look, plan, rim, sections } = field
  const size = small(c) ? 9.5 : 12
  const star = plan.star(rim),
    ring = segments(star)
  const used = [...taken]
  return nodes.flatMap((node) => {
    const { slot } = sections.find((s) => s.node === node)!
    const mid = (slot.from + slot.to) / 2
    const n = slot.wall.inward(mid)
    const to = slot.wall.point(mid)
    const out = Math.atan2(-n[1], -n[0])
    const width = c.text.width(node.short, size, 500)
    const places = aimsOf(field, { node, to, out, width, height: size, lines: [], sub: '' }, ring, star)
    const m = aim(to, places, used)
    if (!m || m.cost > 100) return []
    used.push({ box: m.box, lane: [to, m.tail] })
    return g(
      { 'data-cap': node.id },
      path(draw([to, m.tail], false), { stroke: c.quiet, 'stroke-width': 0.8 }),
      circle(to[0], to[1], 1.8, { fill: c.quiet }),
      c.label(
        m.side < 0 ? m.box.x + width : m.box.x + (m.side ? 0 : width / 2),
        m.box.y + size * 0.82,
        node.short,
        size,
        {
          'text-anchor': m.side === 1 ? 'start' : m.side ? 'end' : 'middle',
          ...halo(look.paper, 3),
        },
      ),
    )
  })
}

/** The distance between two lines that do not cross. */
const apart = (a: Line, b: Line) =>
  Math.min(distance(a[0], b), distance(a[1], b), distance(b[0], a), distance(b[1], a))

/** All places for an arrow and its name, the best one first. */
function aimsOf({ c, plan, rim }: Field, a: Attack, ring: Line[], star: Point[]): Aim[] {
  const islands = plan.fronts.flatMap((f) => segments(f.ravelin)),
    moat = segments(plan.star(0)),
    walls = segments(plan.outline)
  const out: Aim[] = []
  for (let k = -27; k <= 27; k++)
    for (let j = 0; j < 17; j++) {
      const turn = a.out + Math.trunc(k / 3) * 0.13
      const d: Point = [Math.cos(turn), Math.sin(turn)]
      // The text stands on the side to which the arrow points. A steep arrow can also have it on the other side.
      const natural = d[0] > 0.45 ? 1 : d[0] < -0.45 ? -1 : 0
      const side = (((k % 3) + natural + 4) % 3) - 1
      if (natural && side !== natural) continue
      const tail = away(a.to, d, plan.moat * 2 + rim + j * 13)
      const box = {
        x: tail[0] + (side === 1 ? 7 : side ? -7 - a.width : -a.width / 2),
        y: tail[1] + (side ? -a.height / 2 : d[1] > 0 ? 6 : -a.height - 6),
        width: a.width,
        height: a.height,
      }
      if (box.x < 0 || box.y < 0 || box.x + a.width > c.width || box.y + a.height > c.height) continue
      if (inside(tail, star)) continue
      // An arrow comes from the field, and not through the town.
      const near = away(a.to, d, 5)
      if (walls.some((q) => meet(q, [near, tail]))) continue
      const covers = (lines: Line[]) => lines.some((q) => cuts(q, box))
      const cost =
        Math.abs(Math.trunc(k / 3)) * 7 +
        j * 9 +
        (side === natural ? 0 : 12) +
        (covers(ring) ? 26 : 0) +
        (covers(moat) ? 90 : 0) +
        (covers(walls) ? 400 : 0) +
        (islands.some((q) => meet(q, [a.to, tail])) ? 90 : 0)
      out.push({ box, tail, cost, side })
    }
  return out.sort((p, q) => p.cost - q.cost)
}
/** The best place that the others leave. */
const aim = (to: Point, places: readonly Aim[], others: readonly Taken[]): Aim | undefined =>
  places.find(({ box, tail }) => {
    const lane: Line = [to, tail]
    return !others.some(
      (o) =>
        overlap(o.box, box, 6) ||
        (o.lane && (meet(o.lane, lane) || apart(o.lane, lane) < 9)) ||
        cuts(lane, o.box) ||
        (o.lane && cuts(o.lane, box)),
    )
  })

/** With more arrows than this, no name has room. The other arrows are short and have no name. */
const most = 14

/** Arrows from the field to the breaches, with the names of what is in danger. */
export function attacks(field: Field): { marks: Mark[]; named: Set<Node>; taken: Taken[] } {
  const { c, look, plan, rim, sections, open } = field
  const size = clamp(Math.min(c.width, c.height) / 50, 11.5, 15)
  const star = plan.star(rim),
    ring = segments(star)
  const write = (node: Node, lines: string[], sub: string) => ({
    lines,
    sub,
    width: Math.max(...lines.map((l) => c.text.width(l, size, 700)), c.text.width(sub, size * 0.82, 500)),
    height: size * (lines.length * 1.05 - 0.05 + (sub ? 1 : 0)),
  })
  const every = open.map((node): Attack => {
    const { slot } = sections.find((s) => s.node === node)!
    const mid = (slot.from + slot.to) / 2
    const n = slot.wall.inward(mid)
    return {
      node,
      // The arrow ends before the wall, so that the hole and its depth stay free.
      to: slot.wall.point(mid, -2),
      out: Math.atan2(-n[1], -n[0]),
      ...write(node, [node.short], facts(c, node, small(c))),
    }
  })
  const all = every.slice(0, most)
  const signs = field.signs.map((box) => ({ box }))
  /** With little room, a name has two lines, or it stands without its values. */
  const formsOf = (a: Attack): [number, Attack][] => {
    const wide = c.text.width(a.node.short, size, 700)
    const two = wide > 90 ? c.text.wrap(a.node.short, size, wide * 0.62, 700) : []
    // The values are worth some distance, so a name without them comes last.
    return [
      [45, { ...a, ...write(a.node, [a.node.short], '') }],
      ...(two.length === 2
        ? ([
            [10, { ...a, ...write(a.node, two, a.sub) }],
            [55, { ...a, ...write(a.node, two, '') }],
          ] as [number, Attack][])
        : []),
    ]
  }
  const kept = new Map<Attack, Aim[]>()
  const places = (a: Attack) => {
    if (!kept.has(a)) kept.set(a, aimsOf(field, a, ring, star))
    return kept.get(a)!
  }
  const forms = new Map<Attack, [number, Attack][]>()
  const place = (a: Attack, rest: Taken[]): [Attack, Aim] | undefined => {
    const first = aim(a.to, places(a), rest)
    if (first && first.cost < 80) return [a, first]
    if (!forms.has(a)) forms.set(a, formsOf(a))
    let best: [Attack, Aim] | undefined = first && [a, first]
    for (const [more, form] of forms.get(a)!) {
      const found = aim(a.to, places(form), rest)
      if (found && (!best || found.cost + more < best[1].cost))
        best = [form, { ...found, cost: found.cost + more }]
    }
    return best
  }
  // The order decides who gets the best place, so try some orders and keep the best result.
  const round = [...all].sort((a, b) => a.out - b.out)
  type Aims = Map<Attack, [Attack, Aim]>
  let best: { aims: Aims; cost: number } | undefined
  for (const order of [all, round, [...round].reverse(), [...all].reverse()]) {
    const aims: Aims = new Map()
    const others = (a: Attack) =>
      [...aims].filter(([o]) => o !== a).map(([o, [, m]]) => ({ box: m.box, lane: [o.to, m.tail] as Line }))
    for (const a of [...order, ...order]) {
      const found = place(a, [...others(a), ...signs])
      if (found) aims.set(a, found)
    }
    const cost = sum(all.map((a) => aims.get(a)?.[1].cost ?? 600))
    if (!best || cost < best.cost) best = { aims, cost }
  }
  const { aims } = best ?? { aims: new Map() as Aims }
  // The short arrows come first, so that no name is behind them.
  const marks = [...every]
    .sort((a, b) => Number(aims.has(a)) - Number(aims.has(b)))
    .map((a) => {
      const m = aims.get(a)
      if (!m) {
        const tail = away(a.to, [Math.cos(a.out), Math.sin(a.out)], Math.max(26, plan.moat * 0.9))
        const alone = { fill: look.alert, stroke: look.paper, 'stroke-width': 1.2 }
        return g({ 'data-cap': a.node.id }, path(swoop(tail, a.to), alone))
      }
      const [{ lines, sub }, { box, tail, side }] = m
      const x = side === 1 ? box.x : side ? box.x + box.width : box.x + box.width / 2
      const text = { 'text-anchor': side === 1 ? 'start' : side ? 'end' : 'middle', ...halo(look.paper, 4) }
      return g(
        { 'data-cap': a.node.id },
        path(swoop(tail, a.to), { fill: look.alert, stroke: look.paper, 'stroke-width': 1.2 }),
        c.lines(x, box.y + size * 0.82, lines, size, size * 1.05, { 'font-weight': 700, ...text }),
        sub &&
          c.label(x, box.y + size * (0.73 + 1.05 * lines.length), sub, size * 0.82, {
            fill: c.quiet,
            ...text,
          }),
      )
    })
  return {
    marks,
    named: new Set([...aims.keys()].map((a) => a.node)),
    taken: [...signs, ...[...aims].map(([a, [, m]]) => ({ box: m.box, lane: [a.to, m.tail] as Line }))],
  }
}

/** A short name for the measure of the wall. */
export const brief = (m: Bound) => (m.measure.role === 'advantage' ? 'Lead' : m.label)

/** The two values of a capability in words, or only the wall when there is little room. */
export function facts(c: Context, node: Node, short = false) {
  const lead = c.measure('wall'),
    value = c.measure('importance')
  if (short) return lower(brief(lead)) + ' ' + lead.text(lead.of(node))
  return (
    'importance ' + decimal(value.of(node)!) + ', ' + lower(brief(lead)) + ' ' + lead.text(lead.of(node))
  )
}

/** An arrow that starts thin and becomes wide, as on a map of a siege. */
function swoop(from: Point, to: Point): string {
  const d = unit(from, to),
    n = right(d)
  const neck = away(to, d, -17)
  return draw([
    away(from, n, 1.2),
    away(neck, n, 4.6),
    away(away(neck, d, -2.5), n, 11),
    to,
    away(away(neck, d, -2.5), n, -11),
    away(neck, n, -4.6),
    away(from, n, -1.2),
  ])
}
