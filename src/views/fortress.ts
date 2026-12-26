import { atLevel, levelEnd, levelName, shownCount } from '../model/count.js'
import type { Node } from '../model/types.js'
import { circle, g, path, rect } from '../scene/node.js'
import type { Child, Mark } from '../scene/node.js'
import { clamp, draw, mean, overlap, random, range, sum } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import { outlines } from '../scene/contour.js'
import { mix } from '../scene/color.js'
import { groundOf } from '../scene/theme.js'
import type { Theme } from '../scene/theme.js'
import { alive } from './alive.js'
import {
  Rampart,
  Squares,
  away,
  between,
  close,
  depths,
  distance,
  fortIn,
  inside,
  meet,
  right,
  segments,
  together,
  unit,
} from './fortress-plan.js'
import type { Line, Plan } from './fortress-plan.js'
import { attacks, brief, cuts, facts, names, outside } from './fortress-names.js'
import type { Field, Look, Section, Slot, Taken } from './fortress-names.js'
import type { Fitted } from '../scene/text.js'
import { At, insideOf } from './inside.js'
import { halo, lower } from './parts.js'
import { count, decimal, defineView, highFrom, list } from './view.js'
import type { Bound, Context, Data } from './view.js'

/** An engraved plan: paper, water and one dark tone for the stone. */
const looks: Record<string, Look> = {
  light: {
    paper: '#F5EFE0',
    bank: '#E8DFC6',
    hatch: '#BBAB84',
    water: '#A8CCD2',
    wave: '#5F9AA8',
    shade: '#86B4BE',
    court: '#FCF9F0',
    wall: '#2B3D47',
    alert: '#C2410C',
  },
  print: {
    paper: '#FFFFFF',
    bank: '#EFEDE6',
    hatch: '#ACA796',
    water: '#C5DDE2',
    wave: '#6A9FAB',
    shade: '#9CC2CA',
    court: '#FFFFFF',
    wall: '#1E2A30',
    alert: '#C2410C',
  },
  dark: {
    paper: '#0E1D25',
    bank: '#1A3039',
    hatch: '#46616B',
    water: '#14495B',
    wave: '#3F8BA0',
    shade: '#0C3341',
    court: '#13262F',
    wall: '#E7DCC2',
    alert: '#FF8A4C',
  },
}
/** The colours for a theme. A ground that the host sets comes first. */
const lookOf = (t: Theme): Look => {
  const look = t.dark ? looks.dark : t.name === 'print' ? looks.print : looks.light
  return { ...look, paper: groundOf(t, look.paper, look.paper) }
}

/** The part of the largest wall that a value gives. A scale from 1 to 5 keeps a wall for the value 1. */
const strength = (m: Bound, node: Node) => {
  const v = m.of(node)
  return v === undefined ? undefined : solid(m, v)
}
const solid = (m: Bound, v: number) =>
  m.low < 0 ? clamp((v - m.low) / (m.high - m.low), 0, 1) : m.high > 0 ? clamp(v / m.high, 0, 1) : 0
/**
 * The importance that makes a wall important: the upper part of the scale. In a large model, the value
 * of a capability is often a mean of others, and few means are that high. Then it is the upper quarter of
 * the values.
 */
export function floorOf(data: Data) {
  const m = data.measure('importance')
  return data.atlas.memo('fortress floor ' + m.id, () => {
    const wish = highFrom(m)
    const values = data.atlas.leaves.flatMap((l) => m.of(l) ?? []).sort((a, b) => b - a)
    if (values.length < 20 || values.filter((v) => v >= wish).length >= values.length * 0.15) return wish
    // One decimal, so that the words tell the exact border.
    const step = m.high - m.low < 10 ? 0.1 : (m.high - m.low) / 40
    return Math.floor(values[Math.floor(values.length / 4)] / step + 1e-6) * step
  })
}
const keyOf = (data: Data) => data.measure('wall').id + '|' + data.measure('importance').id
/** The important capabilities, in the order of the model. */
const important = (data: Data) => {
  const m = data.measure('importance')
  return data.atlas.memo('fortress important ' + m.id, () => {
    const floor = floorOf(data) - 1e-6
    return data.atlas.leaves.filter((l) => (m.of(l) ?? -Infinity) >= floor)
  })
}
/** The important ones with their wall, the most open one first: importance times the missing part of the wall. */
const danger = (data: Data) =>
  data.atlas.memo('fortress danger ' + keyOf(data), () => {
    const [wall, value] = [data.measure('wall'), data.measure('importance')]
    return important(data)
      .map((node) => ({
        node,
        lead: wall.of(node) ?? Infinity,
        by: (strength(value, node) ?? 0) * (1 - (strength(wall, node) ?? 1)),
      }))
      .sort((a, b) => b.by - a.by)
  })
const breaches = (data: Data, limit: number) =>
  danger(data).flatMap(({ node, lead }) => (lead < limit ? node : []))

const stepOf = (m: Bound) => Number(((m.high - m.low) / 20).toPrecision(3))
/** The limit that shows a good number of breaches. With more of them, no place comes first. */
function usual(data: Data) {
  const m = data.measure('wall')
  const most = clamp(Math.ceil(data.atlas.leaves.length * 0.115), 2, 10)
  const stops = range(12).map((i) => Number((m.low + (i + 1) * stepOf(m)).toPrecision(4)))
  return stops.filter((v) => breaches(data, v).length <= most).pop() ?? stops[4]
}

export const fortress = defineView({
  id: 'fortress',
  title: 'Fortress',
  question: 'Where can a rival break in?',
  family: 'strategy',
  limit: 130,
  most: 700,
  guide:
    'Each wall section is a capability. A thick wall is a large lead or a high maturity. A large store behind it means high importance. An arrow marks a breach: important work behind a wall thinner than the dashed line.',
  ground: (t) => lookOf(t).paper,
  aspect: 1.6,
  channels: [
    {
      key: 'wall',
      label: 'Thickness of the wall',
      kind: 'measure',
      roles: ['advantage', 'maturity'],
      hint: 'Add your lead over the market for each capability, or its maturity.',
    },
    {
      key: 'importance',
      label: 'What the wall protects',
      kind: 'measure',
      roles: ['importance'],
      hint: 'Add the importance of each capability.',
    },
  ],
  params: (data) => {
    const m = data.measure('wall')
    return [
      {
        key: 'limit',
        label: 'A wall is too thin below',
        type: 'range',
        min: m.low,
        max: m.high,
        step: stepOf(m),
        default: usual(data),
        unit: m.unit,
      },
    ]
  },
  draw(c) {
    const look = lookOf(c.theme)
    const open = breaches(c, c.range('limit'))
    // The fort does not change when the reader moves the limit.
    const fort = c.keep('fort ' + keyOf(c), () => build(c))
    // In a very small fort, the stores leave no place for the number.
    const heart = heartOf(c, fort.plan)
    if (c.width < 1000 && fort.sections.length < 300 && fort.sections.some((s) => onHeart(s, heart)))
      c.enlarge = 1.2
    const strong = [...important(c)]
      .filter((l) => !open.includes(l) && strength(c.measure('wall'), l) !== undefined)
      .sort((a, b) => strength(c.measure('wall'), b)! - strength(c.measure('wall'), a)!)
      .slice(0, 5)
    const islands = onIslands(c, fort.plan, look)
    const field: Field = {
      c,
      look,
      ...fort,
      enough: solid(c.measure('wall'), c.range('limit')) * fort.thick,
      top: danger(c).map((x) => x.node),
      open,
      strong,
      key: keyOf(c),
      heart,
      signs: [...(islands?.values() ?? [])].map((s) => s.box),
    }
    const arrows = attacks(field)
    const signs = islands ?? beforeIslands(field, arrows.taken)
    const inner = names(field, arrows.named)
    c.add(
      ground(field, signs),
      town(field),
      measure(field),
      fort.sections.map((s) => drawSection(field, s)),
      inner.marks,
      outside(field, inner.rest, [...arrows.taken, ...signs.values()]),
      arrows.marks,
    )
    key(field)
    report(field)
  },
})

/** The fort for this model. A model with few domains gets some fronts for each domain. */
function build(c: Context) {
  const { domains, leaves } = c.atlas
  const each = domains.length < 4 ? Math.ceil(5 / domains.length) : 1
  const few = leaves.length / domains.length / 2.5
  const weights = domains.flatMap((d) => range(each).map(() => (d.leaves.length + few) / each))
  const { width, height } = c
  const wide = width > height * 1.15,
    tall = height > width * 1.15
  const sideways = wide ? clamp(width * 0.095, 40, 210) : width * 0.06
  const above = tall ? clamp(height * 0.09, 30, 120) : clamp(height * 0.012, 4, 14)
  const space = { x: sideways, y: above, width: width - 2 * sideways, height: height - 2 * above }
  // A fort that is much longer than it is wide does not look like a star. With few sides, its ends get too sharp.
  const long = clamp(1.3 + (weights.length - 5) * 0.16, 1.3, 1.84)
  if (space.width > space.height * long) {
    space.x += (space.width - space.height * long) / 2
    space.width = space.height * long
  }
  if (space.height > space.width * long) {
    space.y += (space.height - space.width * long) / 2
    space.height = space.width * long
  }
  const rim = clamp(Math.min(space.width, space.height) * 0.034, 8, 26)
  // The capabilities that are breaches at the usual limit get the places where an arrow has room.
  const likely = breaches(c, usual(c))
  const plan = fortIn(space, weights, rim, facing(likely, each, weights, tall))
  const walls = domains.map(
    (_, i) => new Rampart(range(each).flatMap((k) => plan.fronts[i * each + k].trace.slice(k ? 1 : 0))),
  )
  const thick = clamp(0.112 * mean(plan.fronts.map((f) => f.length)), 5, 46)
  const pitch = sum(walls.map((w) => w.length)) / leaves.length
  const side = clamp(pitch * 0.64, 4, clamp(205 / Math.sqrt(leaves.length), 20, 40))
  const parts = domains.map((d, i) => man(c, d, walls[i], thick, side, likely))
  const yard = parts.flatMap((part) =>
    [...part]
      .sort((a, b) => a.slot.from - b.slot.from)
      .flatMap((s) => s.slot.wall.line(s.slot.from, s.slot.to, s.thick ?? thick * 0.4)),
  )
  const sections = parts.flat()
  settle(sections, segments(yard), yard, heartOf(c, plan))
  return { plan, rim, thick, sections, yard }
}

/** Turn the fort so that most breaches are on the sides where the names of the arrows have room. */
function facing(open: readonly Node[], each: number, weights: readonly number[], tall: boolean) {
  const total = sum(weights)
  const middle = weights.map((w, i) => (sum(weights.slice(0, i)) + w / 2) / total)
  const score = middle.map((top) =>
    sum(
      open.map((l) => {
        const at = (l.domain.tone + 0.5) * each - 0.5
        const turn = 2 * Math.PI * ((middle[Math.floor(at)] + middle[Math.ceil(at)]) / 2 - top)
        return Math.abs(tall ? Math.cos(turn) : Math.sin(turn))
      }),
    ),
  )
  return score.indexOf(Math.max(...score))
}

/** Give each capability of a domain its section of the wall. */
function man(
  c: Context,
  domain: Node,
  wall: Rampart,
  thick: number,
  side: number,
  open: Node[],
): Section[] {
  const lead = c.measure('wall'),
    value = c.measure('importance')
  const end = Math.min(0.05 * wall.length, 14)
  const corners = wall.along
  const own = open.filter((l) => l.domain === domain)
  const slots: Slot[] = wall
    .divide(domain.leaves.length, end, Math.ceil(own.length / 2), Math.floor(own.length / 2) || 1)
    .map(([from, to]) => {
      const mid = (from + to) / 2
      const at = wall.point(mid, 0.5),
        far = away(at, wall.inward(mid), 400)
      const hits = segments(wall.points, false)
        .filter((s) => meet([at, far], s))
        .map((s) => distance(at, s))
      const face = mid < corners[1] || mid > corners[corners.length - 2]
      return {
        from,
        to,
        wall,
        room: Math.min(
          120,
          ...hits,
          (Math.min(mid, wall.length - mid) - end / 2) * 0.72 + (face ? 0 : 120),
        ),
        face,
      }
    })
  const needs = new Map(
    domain.leaves.map((l) => [
      l,
      (strength(lead, l) ?? 0) * thick + side * Math.sqrt(strength(value, l) ?? 0.2),
    ]),
  )
  const need = (l: Node) => needs.get(l)!
  // The arrows need the outer faces. The others keep the order of the model.
  const faces = slots.filter((s) => s.face).sort((a, b) => b.room - a.room)
  const place = new Map<Node, Slot>()
  const taken = new Set<Slot>()
  own.forEach((l, i) => {
    const slot = faces[i] ?? slots.find((s) => !taken.has(s))!
    taken.add(slot)
    place.set(l, slot)
  })
  const free = slots.filter((s) => !taken.has(s))
  const rest = domain.leaves.filter((l) => !place.has(l))
  rest.forEach((l, i) => place.set(l, free[i]))
  // A thick wall with a large store does not fit in the point of a bastion. It takes the place of a smaller one.
  for (const l of [...rest].sort((a, b) => need(b) - need(a))) {
    const here = place.get(l)!
    if (need(l) < here.room) continue
    const other = rest
      .filter((o) => place.get(o)!.room > here.room && need(o) < need(l) && need(o) < here.room * 1.15)
      .sort((a, b) => place.get(b)!.room - place.get(a)!.room || need(b) - need(a))[0]
    if (!other) continue
    place.set(l, place.get(other)!)
    place.set(other, here)
  }
  return domain.leaves.map((node) => {
    const slot = place.get(node)!
    const mid = (slot.from + slot.to) / 2
    const part = strength(lead, node)
    const size = side * Math.sqrt(strength(value, node) ?? 0.12)
    const deep = (part ?? 0.4) * thick
    const at = wall.point(mid, deep + 3 + size / 2)
    return {
      node,
      slot,
      thick: part === undefined ? undefined : deep,
      store: { at, side: size, turn: wall.heading(mid) },
    }
  })
}

/** Does a store stand on the number in the middle of the fort? */
const onHeart = ({ store }: Section, b: Box, p = store.at) => {
  const r = store.side * 0.6
  return p[0] > b.x - r && p[0] < b.x + b.width + r && p[1] > b.y - r && p[1] < b.y + b.height + r
}

/** Move the stores away from each other, from the walls and from the number, as little as possible. */
function settle(sections: Section[], court: Line[], yard: Point[], heart: Box) {
  // In a very large model the stores are dots, and they stay where they are.
  if (sections.length > 1000) return
  const done = new Squares<Section>(110)
  // A long line is in some squares, so its parts are there one by one.
  const lines = new Squares<Line>(110)
  for (const l of court) {
    const parts = Math.ceil(Math.hypot(l[1][0] - l[0][0], l[1][1] - l[0][1]) / 60)
    range(parts + 1).forEach((i) => lines.add(between(l[0], l[1], i / parts), l))
  }
  for (const s of [...sections].sort((a, b) => a.slot.room - b.slot.room)) {
    const r = s.store.side * 0.6
    const start = s.store.at
    const n = right(s.store.turn)
    const first = Math.atan2(n[1], n[0])
    const near = [...new Set(lines.near(start))].filter(
      (l) => close(start, l, 70 + r) && distance(start, l) < 70 + r,
    )
    const others = done.near(start)
    const home = inside(start, yard)
    const clear = (p: Point, slack: number) =>
      together(p, start, near) === home &&
      !onHeart(s, heart, p) &&
      others.every(
        (o) => Math.hypot(o.store.at[0] - p[0], o.store.at[1] - p[1]) > (r + o.store.side * 0.6) * slack,
      ) &&
      near.every((l) => distance(p, l) > r * 0.86 * slack)
    const spot = (slack: number) => {
      for (let k = 0; k < 22; k++)
        for (let j = 0; j < (k ? 12 : 1); j++) {
          const a = first + (j % 2 ? -1 : 1) * Math.ceil(j / 2) * (Math.PI / 6)
          const p = away(start, [Math.cos(a), Math.sin(a)], k * 2.6)
          if (clear(p, slack)) return p
        }
      return undefined
    }
    s.store.at = spot(1) ?? spot(0.8) ?? spot(0.6) ?? start
    done.add(s.store.at, s)
  }
}

/** The ground, the moat and the islands before the walls. */
function ground({ c, plan, look, rim }: Field, signs: Map<Node, Sign>): Child[] {
  const { fronts, moat, outline } = plan
  const water = plan.star(0),
    path1 = plan.star(rim * 0.2),
    outer = plan.star(rim)
  const hatch = segments(path1)
    .map(([a, b], i) => {
      const [p, q] = [outer[i], outer[(i + 1) % outer.length]]
      const n1 = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4.2))
      return range(n1)
        .map((k) => {
          const t = (k + 0.5) / n1
          const s = between(a, b, t),
            e = between(p, q, t)
          return draw([s, between(s, e, k % 3 ? (k % 3 === 1 ? 0.5 : 0.72) : 0.98)], false)
        })
        .join('')
    })
    .join('')
  const waves = c.keep('waves', () => {
    const banks = [...segments(outline), ...segments(water), ...fronts.flatMap((f) => segments(f.ravelin))]
    const step = clamp(moat / 7, 2.5, 4)
    const { field, nx, ny } = depths(banks, c.width, c.height, step, moat * 0.6)
    return [0.12, 0.28, 0.5].map((t) =>
      outlines(field, nx, ny, t * moat)
        .filter((r) => r.length > 6)
        .map((r) => draw(r.map(([x, y]): Point => [x * step, y * step])))
        .join(''),
    )
  })
  const drop = (p: Point[]): Point[] => p.map(([x, y]) => [x + moat * 0.13, y + moat * 0.2])
  return [
    path(draw(outer), { fill: look.bank }),
    path(hatch, { fill: 'none', stroke: look.hatch, 'stroke-width': 0.8 }),
    path(draw(path1), { fill: look.court, stroke: look.wall, 'stroke-width': 0.8 }),
    path(draw(water), { fill: look.water, stroke: look.wall, 'stroke-width': 1.4 }),
    path(draw(drop(outline)) + fronts.map((f) => draw(drop(f.ravelin))).join(''), { fill: look.shade }),
    ...waves.map((d, i) =>
      path(d, {
        fill: 'none',
        stroke: look.wave,
        'stroke-width': [0.9, 0.8, 0.7][i],
        'stroke-opacity': [0.95, 0.75, 0.6][i],
      }),
    ),
    path(waves[2], {
      fill: 'none',
      stroke: look.court,
      'stroke-width': 1.1,
      'stroke-dasharray': '9 31',
      'stroke-linecap': 'round',
      ...alive('run', { time: 5, by: 40 }),
    }),
    path(draw(outline), { fill: look.court, stroke: look.wall, 'stroke-width': 1.2 }),
    // A sentry box on the point of each bastion.
    fronts.map((f) =>
      circle(...f.a, moat * 0.13, { fill: look.court, stroke: look.wall, 'stroke-width': 1.2 }),
    ),
    ...c.atlas.domains.map((d, i) => {
      const each = fronts.length / c.atlas.domains.length
      const mine = fronts.slice(i * each, (i + 1) * each)
      const fill = islandOf(c, d, look)
      return c.cap(
        d,
        boxOf(mine[0].ravelin),
        { 'data-group': 1 },
        mine.map((f) => [
          path(draw(f.ravelin), { fill, stroke: c.color(d), 'stroke-width': 1.6 }),
          path(draw(shrunk(f.ravelin, 0.9)), {
            fill: 'none',
            stroke: c.color(d),
            'stroke-width': 0.8,
            'stroke-opacity': 0.5,
          }),
        ]),
        signs.get(d)?.text,
      )
    }),
  ]
}

/** The islands are pale, so that the arrows and the breaches are the strongest marks. */
const islandOf = (c: Context, d: Node, look: Look) =>
  mix(look.court, c.color(d), c.theme.dark ? 0.34 : 0.24)

/** A smaller copy of a shape round its middle. */
function shrunk(p: readonly Point[], by: number) {
  const middle: Point = [mean(p.map((q) => q[0])), mean(p.map((q) => q[1]))]
  return p.map((q) => between(middle, q, by))
}

function boxOf(p: readonly Point[]): Box {
  const xs = p.map((q) => q[0]),
    ys = p.map((q) => q[1])
  const [x, y] = [Math.min(...xs), Math.min(...ys)]
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
}

/**
 * The names of the domains. All of them stand on their islands, or all of them on the ground before the
 * islands, so that the reader finds them in one kind of place.
 */
function onIslands(c: Context, plan: Plan, look: Look): Map<Node, Sign> | undefined {
  const all = c.atlas.domains.map((d, i) => onIsland(c, d, plan.fronts[middle(c, plan, i)], look))
  return all.every((s): s is Sign => !!s) ? new Map(c.atlas.domains.map((d, i) => [d, all[i]])) : undefined
}
function beforeIslands({ c, plan, look, rim }: Field, taken: readonly Taken[]): Map<Node, Sign> {
  const used = [...taken]
  if (c.atlas.domains.length > 14) return new Map()
  return new Map(
    c.atlas.domains.flatMap((d, i): [Node, Sign][] => {
      const one = beforeIsland(c, d, plan, plan.fronts[middle(c, plan, i)], look, rim, used)
      if (one) used.push(one)
      return one ? [[d, one]] : []
    }),
  )
}
/** The front in the middle of a domain. */
const middle = (c: Context, plan: Plan, i: number) => {
  const each = plan.fronts.length / c.atlas.domains.length
  return i * each + Math.floor((each - 1) / 2)
}

interface Sign {
  text: Mark
  box: Box
}
/** The largest name of a domain that fits on its island. */
function onIsland(c: Context, d: Node, front: Plan['fronts'][number], look: Look): Sign | undefined {
  const small = Math.min(c.width, c.height) < 600 ? 9.5 : 10.5
  const all = d.short.split(/\s+/).length
  for (let size = 16; size >= small; size -= 0.5)
    for (let lines = 1; lines <= Math.min(3, all); lines++) {
      const long = c.text.width(d.short, size, 700)
      const rows = c.text.wrap(d.short, size, lines === 1 ? long + 1 : long / lines + 8, 700)
      if (rows.length > 3) continue
      const width = Math.max(...rows.map((r) => c.text.width(r, size, 700))),
        height = rows.length * size * 1.02
      for (const y of [0.05, 0.03, 0.07, 0.01, 0.09]) {
        const at = front.at(0.5, y)
        const box = around(at, width, height)
        if (!edgesOf(box, 3.5).every((p) => inside(p, front.ravelin))) continue
        const style = { 'font-weight': 700, fill: c.tone(c.color(d), islandOf(c, d, look)) }
        return { box, text: c.block(...at, { lines: rows, size, leading: size * 1.02 }, style) }
      }
    }
  return undefined
}
/** The name of a domain on the ground, near the point of its island, where no arrow is. */
function beforeIsland(
  c: Context,
  d: Node,
  plan: Plan,
  front: Plan['fronts'][number],
  look: Look,
  rim: number,
  taken: readonly Taken[],
): Sign | undefined {
  const max = clamp(Math.min(c.width, c.height) / 52, 11, 16)
  const [bank, water] = [segments(plan.star(rim)), segments(plan.star(0))]
  const from = front.at(0.5, 0)
  let best: { at: Point; name: Fitted; box: Box; cost: number } | undefined
  for (const wide of [120, 66]) {
    const name = c.text.place(d.short, { width: wide, height: 36, max, min: 10, weight: 700, lines: 3 })
    const { width, height } = name
    for (const [step, x] of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9, 0, 1].entries())
      for (let far = 0; far < 8; far++) {
        const to = front.at(x, -0.27 - (rim + 8 + 7 * far) / front.length)
        const u = unit(from, to)
        const at: Point = [
          clamp(to[0] + (u[0] * width) / 2, width / 2, c.width - width / 2),
          clamp(to[1] + (u[1] * height) / 2, height / 2 + 2, c.height - height / 2 - 2),
        ]
        const box = around(at, width, height)
        const busy = taken.some((t) => overlap(t.box, box, 5) || (t.lane && cuts(t.lane, box)))
        const cost =
          Math.ceil(step / 2) * 9 +
          far * 5 +
          (wide < 120 ? 12 : 0) +
          (busy ? 500 : 0) +
          (bank.some((l) => cuts(l, box)) ? 24 : 0) +
          (water.some((l) => cuts(l, box)) || inside(at, plan.star(0)) ? 200 : 0)
        if (!best || cost < best.cost) best = { at, name, box, cost }
      }
  }
  if (!best || best.cost >= 500) return undefined
  const style = { 'font-weight': 700, fill: c.tone(c.color(d), look.paper), ...halo(look.paper, 4) }
  return { box: best.box, text: c.block(...best.at, best.name, style) }
}
const around = ([x, y]: Point, width: number, height: number): Box => ({
  x: x - width / 2,
  y: y - height / 2,
  width,
  height,
})
const edgesOf = ({ x, y, width: w, height: h }: Box, pad: number): Point[] => [
  [x - pad, y - pad],
  [x + w + pad, y - pad],
  [x + w + pad, y + h + pad],
  [x - pad, y + h + pad],
]

/** Quiet streets round a square with the number of breaches. The streets carry no data. */
function town({ c, plan, look, open, heart }: Field): Mark[] {
  const gorge = plan.fronts.flatMap((f) => [f.trace[2], between(f.trace[2], f.trace[3], 0.5), f.trace[3]])
  const posts = plan.fronts.length > 12 ? gorge.filter((_, i) => i % 6 === 1) : gorge
  const x = heart.x + heart.width / 2,
    y = heart.y + heart.height / 2
  const spot = (p: Point, t: number) => between([x, y], p, t)
  const street = Math.min(9, c.height * 0.012)
  const blocks = [
    [0.8, 0.62],
    [0.59, 0.42],
  ].flatMap(([far, near]) =>
    segments(posts).map(([a, b]) => {
      const quad = [spot(a, far), spot(b, far), spot(b, near), spot(a, near)]
      const middle: Point = [mean(quad.map((q) => q[0])), mean(quad.map((q) => q[1]))]
      return draw(quad.map((q) => away(q, unit(q, middle), street / 2)))
    }),
  )
  const all = important(c).length
  const { size, line } = largest(c)
  const words = all
    ? ['of ' + count(all, 'important wall'), open.length === 1 ? 'has a breach' : 'have a breach']
    : ['important walls', levelName(c.atlas)]
  return [
    path(blocks.join(''), { fill: mix(look.court, look.bank, 0.55) }),
    c.label(x, y + size * 0.2, String(open.length), size, {
      'text-anchor': 'middle',
      'font-weight': 700,
      fill: open.length ? look.alert : c.ink,
    }),
    c.lines(x, y + size * 0.2 + line * 1.45, words, line, line * 1.2, {
      'text-anchor': 'middle',
      'font-weight': 600,
      fill: c.quiet,
    }),
  ]
}

/** The size of the number in the middle of the fort, and of the words below it. */
function largest(c: Context) {
  const size = clamp(Math.min(c.width, c.height) * 0.102, 26, 92)
  return { size, line: clamp(size * 0.21, 11, 15) }
}

/** The space for the number in the middle of the fort, and for its words. */
function heartOf(c: Context, plan: Plan): Box {
  const box = boxOf(plan.fronts.flatMap((f) => [f.trace[2], f.trace[3]]))
  const { size, line } = largest(c)
  const width = Math.max(size * 2.6, c.text.width('of 88 important walls', line, 600) + 6)
  const height = 2 * Math.max(size * 0.85, size * 0.2 + line * 2.9)
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height }
}

/**
 * A line inside the walls at the limit. A thick wall covers it, so the line is only there where a wall
 * is thinner than the limit. The eye does not have to compare two walls that are far from each other.
 */
function measure({ c, sections, enough }: Field): Mark {
  const walls = [...new Set(sections.map((s) => s.slot.wall))]
  return path(walls.map((w) => draw(w.line(3, w.length - 3, enough), false)).join(''), {
    fill: 'none',
    stroke: c.quiet,
    'stroke-width': 1.1,
    'stroke-dasharray': '3 3',
  })
}

function drawSection({ c, look, thick, enough, strong, open }: Field, s: Section): Mark {
  const { wall, from, to } = s.slot
  const deep = s.thick ?? thick * 0.4
  const { at, side, turn } = s.store
  const n = right(turn)
  const corner = (x: number, y: number): Point => away(away(at, turn, (x * side) / 2), n, (y * side) / 2)
  const square = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)]
  const hue = c.color(s.node)
  const stone = { fill: look.wall, stroke: look.court, 'stroke-width': 1 }
  const mid = (from + to) / 2
  return c.cap(
    s.node,
    boxOf([...wall.piece(from, to, deep), ...square]),
    {},
    s.thick === undefined
      ? path(draw(wall.piece(from, to, deep)), {
          fill: 'none',
          stroke: look.wall,
          'stroke-width': 1,
        })
      : open.includes(s.node)
        ? broken(s, look, thick, enough)
        : [
            path(draw(wall.piece(from, to, deep)), stone),
            deep > 7 &&
              path(draw(wall.line(from + 1, to - 1, 3.2), false), {
                fill: 'none',
                stroke: look.court,
                'stroke-width': 0.8,
                'stroke-opacity': 0.7,
              }),
          ],
    path(draw(square), { fill: hue, 'data-mark': 1 }),
    side > 8 &&
      path(draw([square[0], at, square[3]]) + draw([square[3], at, square[2]]), {
        fill: '#000000',
        'fill-opacity': 0.2,
      }),
    strong.includes(s.node) && [
      circle(...wall.point(mid, deep / 2), Math.min(deep, to - from) * 0.36, {
        fill: 'none',
        stroke: look.court,
        'stroke-width': 1.6,
      }),
    ],
  )
}

/** A wall with a hole. The two ends keep the true thickness. */
function broken(s: Section, look: Look, thick: number, enough: number): Mark[] {
  const { wall, from, to } = s.slot
  const deep = s.thick!
  const w = to - from
  const next = random(s.node.id)
  const ragged = (at: number, sign: number): Point[] =>
    range(4).map((i) =>
      wall.point(
        clamp(at + sign * w * (i % 2 ? 0.09 : -0.02) * (0.6 + next() * 0.6), from, to),
        (deep * i) / 3,
      ),
    )
  const left = from + w * 0.24,
    rest = to - w * 0.24
  const stones = range(8).map((i) => {
    // The stones lie in the water before the hole.
    const p = wall.point(from + w * ((i + 0.2 + next() * 0.6) / 8), -thick * (0.1 + next() * 0.24))
    const r = (0.045 + next() * 0.05) * thick,
      a = next() * 6
    return draw(
      range(5).map(
        (k): Point =>
          away(p, [Math.cos(a + k * 1.257), Math.sin(a + k * 1.257)], r * (0.75 + next() * 0.5)),
      ),
    )
  })
  return [
    path(draw(wall.piece(from, to, Math.max(enough, deep))), {
      fill: look.alert,
      stroke: look.court,
      'stroke-width': 1,
    }),
    path(
      draw([wall.point(from), ...ragged(left, 1), wall.point(from, deep)]) +
        draw([wall.point(to), ...ragged(rest, -1), wall.point(to, deep)]) +
        stones.join(''),
      { fill: look.wall },
    ),
  ]
}

/** Three pieces of wall and three stores in their true size. */
function key({ c, look, thick, sections }: Field) {
  const lead = c.measure('wall'),
    value = c.measure('importance')
  const side = Math.max(...sections.map((s) => s.store.side))
  const steps = [0.2, 0.6, 1]
  const deep = Math.min(thick, 23)
  c.legends.push({
    type: 'art',
    label:
      brief(lead) +
      ' ' +
      steps
        .map((p) => decimal(lead.low < 0 ? lead.low + p * (lead.high - lead.low) : p * lead.high))
        .join(', ') +
      (lead.unit === '%' ? '%' : lead.unit ? ' ' + lead.unit : ''),
    width: 76,
    height: 24,
    marks: steps.map((p, i) => rect(i * 26, 12 - (deep * p) / 2, 24, deep * p, { fill: look.wall })),
  })
  c.legends.push({
    type: 'art',
    label: 'Importance ' + steps.map((p) => decimal(p * value.high)).join(', '),
    width: 72,
    height: 24,
    marks: steps.map((p, i) => {
      const w = Math.min(22, side) * Math.sqrt(p)
      return rect(12 + i * 24 - w / 2, 12 - w / 2, w, w, { fill: c.quiet })
    }),
  })
  c.legends.push({
    type: 'items',
    items: [
      {
        label:
          'Breach: importance of ' +
          decimal(floorOf(c)) +
          ' or more and ' +
          lower(brief(lead)) +
          ' below ' +
          lead.text(c.range('limit')),
        color: look.alert,
      },
      { label: 'Limit of ' + lead.text(c.range('limit')), color: c.quiet, shape: 'dash' },
      ...(sections.some((s) => s.thick === undefined)
        ? [{ label: 'No data', color: look.wall, shape: 'ring' as const }]
        : []),
    ],
  })
}

function report({ c, open, strong }: Field) {
  const lead = c.measure('wall'),
    value = c.measure('importance')
  const wall = (l: Node) => strength(lead, l) ?? 0
  const floor = floorOf(c)
  const most = value.text(floor) + ' or more'
  // Few means are high, so a higher level can have a limit of its own. Then the sentence names it.
  const low = floor < highFrom(value) - 1e-6
  const all = important(c).filter((l) => lead.of(l) !== undefined).length
  const work = low ? `work with an importance of ${most}` : 'important work'
  const thin = lower(brief(lead)) + ' below ' + lead.text(c.range('limit'))
  if (open.length) {
    c.find(
      atLevel(
        c.atlas,
        `A rival can break in at ${low && open.length < all ? `${decimal(open.length)} of ${decimal(all)} places` : count(open.length, 'place')}, where ${work} has a ${thin}. ` +
          `${open.length > 1 ? 'The most open one is' : 'It is'} ${open[0].short}: ${facts(c, open[0])}.`,
      ),
      open,
    )
    const by = c.atlas.domains
      .map((d) => ({ d, own: open.filter((l) => l.domain === d) }))
      .sort((a, b) => b.own.length - a.own.length)
    const [first, second] = by
    if (open.length > 2 && first.own.length > 1)
      c.find(
        first.d.short +
          ' has ' +
          (first.own.length === open.length ? 'all ' : first.own.length + ' of the ') +
          count(open.length, 'breach', 'breaches') +
          (second && second.own.length > 1 ? ', and ' + second.d.short + ' has ' + second.own.length : '') +
          '.',
        [...first.own, ...(second && second.own.length > 1 ? second.own : [])],
      )
  } else tellSafe(c, most)
  tellInside(c)
  if (strong.length > 1)
    c.find(
      `Of the ${low ? 'most ' : ''}important capabilities, ` +
        list([...new Set(strong.map((l) => l.short))].slice(0, 3)) +
        (new Set(strong.map((l) => l.short)).size > 1
          ? ' have the thickest walls.'
          : ' has the thickest wall.'),
      strong.slice(0, 3),
    )
  const spare = c.atlas.leaves
    .filter((l) => (value.part(l) ?? 1) <= 0.5 && wall(l) > 0.6)
    .sort((a, b) => wall(b) - wall(a))[0]
  if (spare && c.findings.length < 4)
    c.find(spare.short + ' has a thick wall for a small store: ' + facts(c, spare) + '.', [spare])
  // What the tooltip says first: how far each important wall is from the limit.
  const unit = lead.unit === '%' ? '%' : lead.unit ? ' ' + lead.unit : ''
  for (const l of important(c)) {
    const v = lead.of(l)
    if (v === undefined) continue
    const far = (decimal(Math.abs(v - c.range('limit'))) + unit).replace(/^1 points$/, '1 point')
    c.note(
      l,
      open.includes(l) ? 'Breach' : 'Wall',
      far + (v < c.range('limit') ? ' below' : ' above') + ' the limit',
    )
  }
  c.description =
    'The plan of a star fort. The walls show the ' +
    lower(lead.label) +
    ' of ' +
    shownCount(c.atlas) +
    '. ' +
    count(open.length, 'arrow') +
    (open.length === 1 ? ' shows' : ' show') +
    ' where a wall is too thin for its importance.'
}

/** Why no wall has a breach: the important walls are thick, or this level has none, or nobody knows. */
function tellSafe(c: Context, most: string) {
  const lead = c.measure('wall'),
    value = c.measure('importance')
  const all = important(c)
  const known = all
    .filter((l) => lead.of(l) !== undefined)
    .sort((a, b) => strength(lead, a)! - strength(lead, b)!)
  const [thin] = known
  if (thin) {
    const open = all.length - known.length
    c.find(
      (c.atlas.leaves.every((l) => value.of(l) !== undefined)
        ? 'No important capability'
        : 'No capability with a known importance') +
        `${levelEnd(c.atlas)} has a wall below ${lead.text(c.range('limit'))}. ` +
        `The thinnest one is ${thin.short}: ${facts(c, thin)}.` +
        (open ? ` ${count(open, 'important capability')} ${open === 1 ? 'has' : 'have'} no value.` : ''),
      [thin],
    )
  } else if (all.length)
    c.find(
      `${count(all.length, 'important capability')} ${all.length === 1 ? 'has' : 'have'} no value for the ${lower(brief(lead))}, so no breach is known.`,
      all,
    )
  else {
    const given = c.atlas.leaves.every((l) => value.of(l) !== undefined)
    c.find(
      `No capability${levelEnd(c.atlas)} ${given ? 'has' : 'is known to have'} an importance of ${most}, so no wall counts as important.`,
    )
  }
}

/**
 * A wall is a mean of its parts, and a mean hides the thin ones. This counts them with the limit that fits their own
 * level, so the number is the same in each picture. When the reader moves the limit, it counts for all levels.
 */
function tellInside(c: Context) {
  const inside = insideOf(c, 'wall', 'importance')
  if (!inside) return
  const { data } = inside
  const own = c.range('limit')
  const limit = own === usual(c) ? usual(data) : own
  const thin = breaches(data, limit)
  if (!thin.length) return
  const lead = data.measure('wall')
  c.find(
    `${At(inside)}, ${count(thin.length, 'capability')} with an importance of ${data.measure('importance').text(floorOf(data))} or more ` +
      `${thin.length === 1 ? 'has' : 'have'} a ${lower(brief(lead))} below ${lead.text(limit)}. ` +
      `${thin.length === 1 ? 'It is' : 'The most open one is'} ${inside.name(thin[0])}.`,
    thin.map(inside.holder),
  )
}
