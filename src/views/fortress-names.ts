import type { Node } from '../model/types.js'
import { circle, g, path } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { clamp, draw, overlap, range, sum } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import { away, distance, inside, meet, right, segments, unit } from './fortress-plan.js'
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
  sections: Section[]
  /** The inside of the walls. */
  yard: Point[]
  open: Node[]
  strong: Node[]
  /** The place of the large number. */
  heart: Box
  /** The places of the names of the domains. */
  signs: Box[]
}

const edges = ({ x, y, width, height }: Box) =>
  segments([
    [x, y],
    [x + width, y],
    [x + width, y + height],
    [x, y + height],
  ])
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
  /** Another store is as near as the store of this name, so the name needs a line. */
  doubt: boolean
}

/** The names of the capabilities in the town, the important ones first, as many as have room. */
export function names(field: Field, named: ReadonlySet<Node>): { marks: Mark[]; rest: Node[] } {
  const { c, look, sections, strong, heart, yard } = field
  if (c.atlas.leaves.length > 160) return { marks: [], rest: [] }
  const value = c.measure('importance'),
    lead = c.measure('wall')
  const taken: Box[] = [heart]
  const walls = segments(yard)
  const towers = sections
    .filter((s) => strong.includes(s.node))
    .map((s): Box => {
      const at = s.slot.wall.point((s.slot.from + s.slot.to) / 2, s.thick! / 2)
      const r = s.thick! / 2 + 5
      return { x: at[0] - r, y: at[1] - r, width: 2 * r, height: 2 * r }
    })
  const stores = sections.map((s): Box => {
    const r = s.store.side * 0.62 + 1
    return { x: s.store.at[0] - r, y: s.store.at[1] - r, width: 2 * r, height: 2 * r }
  })
  const order = sections
    .filter((s) => !named.has(s.node))
    .sort((a, b) => (value.of(b.node) ?? 0) - (value.of(a.node) ?? 0) || (b.thick ?? 0) - (a.thick ?? 0))
  const base = small(c) ? 9.5 : c.atlas.leaves.length < 30 ? 13 : 11
  const rest: Node[] = []
  const marks = order.flatMap((s) => {
    const main = strong.includes(s.node)
    const size = base + (main ? 2 : (value.part(s.node) ?? 0) >= 0.75 ? 1 : 0)
    const weight = main ? 700 : 500
    const text = s.node.short + (main ? ' ' + decimal(lead.of(s.node)!) : '')
    const close = <T>(list: T[], at: (t: T) => Point) =>
      list.filter((t) => Math.hypot(at(t)[0] - s.store.at[0], at(t)[1] - s.store.at[1]) < 260)
    const near = {
      texts: taken,
      marks: [...stores.filter((b) => gapTo(s.store.at, b) < 260), ...towers],
      walls: walls.filter((l) => distance(s.store.at, l) < 260),
      others: close(sections, (o) => o.store.at).filter((o) => o !== s),
      yard,
    }
    const gaps = (value.part(s.node) ?? 0) >= 0.75 ? [...reach, 60, 76, 94, 114] : reach
    const best = nameOf(c, s, text, size, weight, near, gaps)
    if (!best) {
      if ((value.part(s.node) ?? 0) >= 0.75) rest.push(s.node)
      return []
    }
    taken.push(best.box)
    const { box, lines } = best
    const from = s.store.at,
      to = nearest(from, box)
    const radius = s.store.side * 0.6
    const long = gapTo(from, box) - radius
    return g(
      { 'data-cap': s.node.id },
      (long > 13 || (best.doubt && long > 5)) &&
        path(draw([away(from, unit(from, to), radius + 1), away(to, unit(to, from), 1)], false), {
          stroke: c.quiet,
          'stroke-width': 0.8,
        }),
      c.block(
        box.x + box.width / 2,
        box.y + box.height / 2,
        { lines, size, leading: size * 1.04 },
        { 'font-weight': weight, fill: c.ink, ...halo(look.court, 2.5) },
      ),
    )
  })
  return { marks, rest }
}

/** How far a name can be from its store. An important one can go further. */
const reach = [2, 8, 15, 24, 34, 46]

/** Try places round a store, near ones first, on one line or on two. */
function nameOf(
  c: Context,
  s: Section,
  text: string,
  size: number,
  weight: number,
  near: { texts: Box[]; marks: Box[]; walls: Line[]; others: Section[]; yard: Point[] },
  gaps: readonly number[],
): Name | undefined {
  const [x, y] = s.store.at
  const inwards = right(s.store.turn)
  const wide = c.text.width(text, size, weight)
  const shapes = [[text], c.text.wrap(text, size, wide * 0.62, weight)].filter(
    (l, i) => !i || l.length === 2,
  )
  let best: Name | undefined
  for (const lines of shapes) {
    const width = Math.max(...lines.map((l) => c.text.width(l, size, weight))),
      height = lines.length * size * 1.04
    for (const gap of gaps)
      for (let k = 0; k < 24; k++) {
        const a = (k * Math.PI) / 12
        const d: Point = [Math.cos(a), Math.sin(a)]
        const turn = 1 - d[0] * inwards[0] - d[1] * inwards[1]
        const base = gap * 1.6 + (lines.length - 1) * 5 + turn * 9
        if (best && base >= best.cost) continue
        const r = s.store.side * 0.6 + gap
        const push = (v: number, half: number) => (Math.abs(v) < 0.2 ? 0 : Math.sign(v) * half)
        const box = {
          x: x + d[0] * r + push(d[0], width / 2) - width / 2,
          y: y + d[1] * r + push(d[1], height / 2) - height / 2,
          width,
          height,
        }
        if (near.texts.some((t) => overlap(t, box, 3)) || near.marks.some((t) => overlap(t, box, 1)))
          continue
        const sides = edges(box)
        if (!inside(sides[0][0], near.yard) || !inside(sides[2][0], near.yard)) continue
        if (near.walls.some((l) => sides.some((q) => meet(l, q)))) continue
        const own = gapTo(s.store.at, box) - s.store.side * 0.6
        const doubt = near.others.some((o) => gapTo(o.store.at, box) - o.store.side * 0.6 < own + 5)
        // The thin line to the name must not go over the store of another one.
        const lane: Line = [s.store.at, nearest(s.store.at, box)]
        if (near.others.some((o) => distance(o.store.at, lane) < o.store.side * 0.6)) continue
        const cost = base + (doubt ? 16 : 0)
        if (!best || cost < best.cost) best = { box, lines, cost, doubt }
      }
  }
  return best
}

interface Attack {
  node: Node
  /** The end of the arrow in the hole. */
  to: Point
  /** The way out of the fort. */
  out: number
  width: number
  height: number
  sub: string
}
/** A place outside the fort that is in use. */
interface Taken {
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
    const m = aim(field, { node, to, out, width, height: size, sub: '' }, used, ring, star)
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

/** The best place for an arrow and its name, when others have their place. */
function aim(
  { c, plan, rim }: Field,
  a: Attack,
  others: Taken[],
  ring: Line[],
  star: Point[],
): Aim | undefined {
  const islands = plan.fronts.flatMap((f) => segments(f.ravelin)),
    moat = segments(plan.star(0))
  let best: Aim | undefined
  for (let k = -27; k <= 27; k++)
    for (let j = 0; j < 17; j++) {
      const turn = a.out + Math.trunc(k / 3) * 0.13
      const d: Point = [Math.cos(turn), Math.sin(turn)]
      // The text stands on the side to which the arrow points. A steep arrow can also have it on the other side.
      const natural = d[0] > 0.45 ? 1 : d[0] < -0.45 ? -1 : 0
      const side = (((k % 3) + natural + 4) % 3) - 1
      if (natural && side !== natural) continue
      const base = Math.abs(Math.trunc(k / 3)) * 7 + j * 9 + (side === natural ? 0 : 12)
      if (best && base >= best.cost) break
      const tail = away(a.to, d, plan.moat * 2 + rim + j * 13)
      if (inside(tail, star)) continue
      const box = {
        x: tail[0] + (side === 1 ? 7 : side ? -7 - a.width : -a.width / 2),
        y: tail[1] + (side ? -a.height / 2 : d[1] > 0 ? 6 : -a.height - 6),
        width: a.width,
        height: a.height,
      }
      if (box.x < 0 || box.y < 0 || box.x + a.width > c.width || box.y + a.height > c.height) continue
      const lane: Line = [a.to, tail]
      const sides = edges(box)
      const crossed = others.some(
        (o) =>
          overlap(o.box, box, 6) ||
          (o.lane && meet(o.lane, lane)) ||
          edges(o.box).some((q) => meet(q, lane)) ||
          (o.lane && sides.some((q) => meet(q, o.lane!))),
      )
      if (crossed) continue
      const covers = (lines: Line[]) => lines.some((q) => sides.some((r) => meet(q, r)))
      const cost =
        base +
        (covers(ring) ? 26 : 0) +
        (covers(moat) ? 90 : 0) +
        (islands.some((q) => meet(q, lane)) ? 90 : 0)
      if (!best || cost < best.cost) best = { box, tail, cost, side }
    }
  return best
}

/** With more arrows than this, no name has room. */
const most = 14

/** Arrows from the field to the breaches, with the names of what is in danger. */
export function attacks(field: Field): { marks: Mark[]; named: Set<Node>; taken: Taken[] } {
  const { c, look, plan, rim, sections, open } = field
  const size = clamp(Math.min(c.width, c.height) / 50, 11.5, 15)
  const star = plan.star(rim),
    ring = segments(star)
  const all = open.slice(0, most).map((node): Attack => {
    const { slot, thick } = sections.find((s) => s.node === node)!
    const mid = (slot.from + slot.to) / 2
    const n = slot.wall.inward(mid)
    const sub = facts(c, node)
    return {
      node,
      to: slot.wall.point(mid, (thick ?? 0) + 1),
      out: Math.atan2(-n[1], -n[0]),
      width: Math.max(c.text.width(node.short, size, 700), c.text.width(sub, size * 0.82, 500)),
      height: size * 2,
      sub,
    }
  })
  const signs = field.signs.map((box) => ({ box }))
  // The order decides who gets the best place, so try some orders and keep the best result.
  const round = [...all].sort((a, b) => a.out - b.out)
  let best: { aims: (Aim | undefined)[]; cost: number } | undefined
  for (const order of [all, round, [...round].reverse(), [...all].reverse()]) {
    const aims = new Map<Attack, Aim>()
    const others = (a: Attack) =>
      [...aims].filter(([o]) => o !== a).map(([o, m]) => ({ box: m.box, lane: [o.to, m.tail] as Line }))
    for (const a of [...order, ...order]) {
      const found = aim(field, a, [...others(a), ...signs], ring, star)
      if (found) aims.set(a, found)
    }
    const cost = sum(all.map((a) => aims.get(a)?.cost ?? 600))
    if (!best || cost < best.cost) best = { aims: all.map((a) => aims.get(a)), cost }
  }
  const marks = all.flatMap((a, i) => {
    const m = best!.aims[i]
    if (!m) return []
    const { box, tail, side } = m
    const x = side === 1 ? box.x : side ? box.x + a.width : box.x + a.width / 2
    const text = { 'text-anchor': side === 1 ? 'start' : side ? 'end' : 'middle', ...halo(look.paper, 4) }
    return g(
      { 'data-cap': a.node.id },
      path(swoop(tail, a.to), { fill: look.alert, stroke: look.paper, 'stroke-width': 1.2 }),
      c.label(x, box.y + size * 0.82, a.node.short, size, { 'font-weight': 700, ...text }),
      c.label(x, box.y + size * 1.78, a.sub, size * 0.82, { fill: c.quiet, ...text }),
    )
  })
  return {
    marks,
    named: new Set(all.filter((_, i) => best!.aims[i]).map((a) => a.node)),
    taken: [
      ...signs,
      ...all.flatMap((a, i) => {
        const m = best!.aims[i]
        return m ? [{ box: m.box, lane: [a.to, m.tail] as Line }] : []
      }),
    ],
  }
}

/** A short name for the measure of the wall. */
export const brief = (m: Bound) => (m.measure.role === 'advantage' ? 'Lead' : m.label)

/** The two values of a capability in words. */
export function facts(c: Context, node: Node) {
  const lead = c.measure('wall'),
    value = c.measure('importance')
  return (
    'importance ' + decimal(value.of(node)!) + ', ' + lower(brief(lead)) + ' ' + lead.text(lead.of(node))
  )
}

/** An arrow that starts thin and becomes wide, as on a map of a siege. */
function swoop(from: Point, to: Point): string {
  const d = unit(from, to),
    n = right(d)
  const neck = away(to, d, -15)
  return draw([
    away(from, n, 1.2),
    away(neck, n, 4),
    away(away(neck, d, -2.5), n, 9.5),
    to,
    away(away(neck, d, -2.5), n, -9.5),
    away(neck, n, -4),
    away(from, n, -1.2),
  ])
}
