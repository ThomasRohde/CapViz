import type { Node } from '../model/types.js'
import { clamp, mean, range, sum } from '../scene/geometry.js'
import type { Point } from '../scene/geometry.js'
import { bunch, cableWidth, lay, ringRoom } from './division-cable.js'
import type { Bunch, Cable } from './division-cable.js'
import { rescue, settle, skin } from './division-cell.js'
import type { Body, Cell, World } from './division-cell.js'
import type { Copy, Split } from './division-split.js'
import { realOf } from './real.js'
import type { Context } from './view.js'

/** How the name of a capability stands in its circle, or below a circle that is too small. */
interface Tag {
  lines: string[]
  size: number
  leading: number
  below: boolean
}
export interface Organelle extends Body {
  node: Node
  r: number
  tag?: Tag
  /** With the name below, the middle of the circle is above the middle of the room. */
  lift: number
  /** A link or a common use connects it with the other cell. */
  tied: boolean
  /** The part gets a copy. The original is in the other cell. */
  hollow: boolean
}

/** Break a name into lines. `limit` is the width of a line at a size of 1. A long word gives nothing. */
function broken(words: readonly { text: string; width: number }[], limit: number, space: number) {
  const lines: { text: string; width: number }[] = []
  for (const w of words) {
    if (w.width > limit) return undefined
    const last = lines[lines.length - 1]
    if (last && last.width + space + w.width <= limit) {
      last.text += ' ' + w.text
      last.width += space + w.width
    } else lines.push({ ...w })
  }
  return lines
}

/** The largest name that fits in a circle. In a pale circle, it can go a little over the edge. */
function inside(
  c: Context,
  name: string,
  r: number,
  max: number,
  min: number,
  over: number,
): Tag | undefined {
  // The shortest word does not fit in a very small circle.
  if (2.1 * r < min * 1.1) return undefined
  // Many sizes are tried for each name, so measure each word only one time.
  const { words, space, widest } = c.atlas.memo('words ' + c.text.face.family + name, () => {
    const unit = (text: string) => c.text.width(text, 100, 600) / 100
    const words = name.split(/\s+/).map((text) => ({ text, width: unit(text) }))
    return { words, space: unit(' '), widest: Math.max(...words.map((w) => w.width)) }
  })
  if (widest * min > 2.1 * r) return undefined
  for (let size = Math.min(max, r * 0.6); size >= min; size -= 0.5)
    for (const wide of [1.5, 1.7, 1.86, 2.1]) {
      const lines = broken(words, (r * wide) / size, space)
      if (!lines) continue
      const leading = size * 1.04
      const top = (-lines.length * leading) / 2
      const ok = lines.every((l, i) => {
        const y = Math.max(Math.abs(top + i * leading), Math.abs(top + (i + 1) * leading)) - size * 0.16
        // Only the smallest names go over the edge. A larger one gets smaller.
        const free = size <= min + 1 ? over : Math.min(over, -1.5)
        return y < r && (l.width * size) / 2 <= Math.sqrt(r * r - y * y) + free
      })
      if (ok) return { lines: lines.map((l) => l.text), size, leading, below: false }
    }
  return undefined
}

/** A circle and the room that it needs with its name. A name that must be there can stand below. */
function sized(c: Context, name: string, r: number, must: boolean, size: number, calm: boolean) {
  const least = c.width < 1000 ? 8 : 9.5
  const tag = inside(c, name, r, 18, must ? size - 0.5 : least, calm ? 2 : -1.5)
  if (tag || !must) return { r, tag, room: r, lift: 0 }
  const lines = c.text.wrap(name, size, Math.max(74, 2 * r), 600)
  const leading = size * 1.04
  const tall = 2 * r + 3 + lines.length * leading
  // The room is a circle, so the lower corners of each line must be in it.
  const corners = lines.map((l, i) =>
    Math.hypot(c.text.width(l, size, 600) / 2, tall / 2 - (lines.length - 1 - i) * leading - size * 0.3),
  )
  const room = Math.max(tall / 2, ...corners) + 1
  return { r, tag: { lines, size, leading, below: true }, room, lift: tall / 2 - r }
}

/** The list of copies in the waist: lanes across it, and more than one copy in a lane if space is short. */
export interface Plate {
  waist: number
  lanes: number
  depth: number
  lane: number
  /** The room of one copy along the line between the cells. */
  step: number
  size: number
  name: number
  /** The copies in the list. When there is no room for all, the ones with the most links are there. */
  shown: Copy[]
}
export function plateOf(
  c: Context,
  s: Split,
  most: number,
  tall: boolean,
  along: number,
  across: number,
): Plate {
  const none = { waist: 0, lanes: 0, depth: 0, lane: 0, step: 0, size: 0, name: 0, shown: [] }
  if (!s.copies.length) return none
  const wide = (size: number) =>
    s.copies.reduce((a, x) => Math.max(a, c.text.width(x.node.short, size, 600)), 0)
  /** The list takes about a third of the space. Its last place tells how many are not in it. */
  const cut = (room: number) => {
    const all = s.copies.length <= room
    const strong = [...s.copies].sort((x, y) => y.ends.length - x.ends.length)
    return {
      shown: all ? s.copies : strong.slice(0, room - 1),
      items: all ? s.copies.length : room,
      // The part of the longest list of all, so that a wide waist always means more copies.
      part: Math.min(1, s.copies.length / Math.min(most, room)),
    }
  }
  if (tall) {
    // Rows of names over the waist. The threads go up and down between them.
    const size = 11
    const name = Math.min(112, wide(size))
    const lane = name + 50
    const fit = Math.max(1, Math.floor((across * 0.84) / lane))
    const { shown, items, part } = cut(fit * Math.max(1, Math.floor((along * 0.36) / 22)))
    const lanes = clamp(Math.round(part ** 0.45 * 4), 1, Math.min(items, fit))
    const depth = Math.ceil(items / lanes)
    return { waist: lane * lanes, lanes, depth, lane, step: 22, size, name, shown }
  }
  const nameAt = (size: number) => Math.min(c.width * 0.17, wide(size))
  const least = across < 600 ? 11.4 : 13.4
  const columns = Math.max(1, Math.floor((along * 0.36) / (nameAt(9.5) + 44)))
  const { shown, items, part } = cut(Math.floor((across * 0.84) / least) * columns)
  const waist = Math.min(across * 0.84, most * 27) * part ** clamp(0.45 + (across - 420) / 1500, 0.45, 0.72)
  const depth = Math.ceil(least / (waist / items))
  const lanes = Math.ceil(items / depth)
  const lane = waist / lanes
  const size = clamp(lane * 0.7, 9.5, depth > 1 ? 12 : 14)
  const name = nameAt(size)
  return { waist, lanes, depth, lane, step: name + 44, size, name, shown }
}

export interface Layout {
  /** The room that both cells take together. It can be more than there is. */
  long: number
  bodies: Organelle[]
  cells: readonly [Cell, Cell]
  nuclei: readonly [Cell, Cell]
  far: (u: number, v: number) => number
  /** The middle of the waist along `u`. */
  waistAt: number
  copies: Copy[]
  /** In a cell with many threads, one cable takes their place. */
  cables: readonly [Cable | undefined, Cable | undefined]
}

/** The names that must be there. In a small space, fewer names leave room for the circles. */
const plans = [
  { ends: true, own: true, size: 11.5 },
  { ends: true, own: true, size: 10 },
  { ends: false, own: true, size: 10 },
  { ends: false, own: false, size: 10 },
]
type Bunches = readonly [Bunch | undefined, Bunch | undefined]
/** The size of the signs at the ends of a cable. */
export const signSize = (c: Context) => Math.max(c.width < 1000 ? 9.5 : 11.5, c.smallest)
export const signText = (node: Node, links: number) => node.short + '  ' + links

/** The name of a capability. Beside a sign with the name of its group, the first words are not necessary. */
export function nameOf(node: Node, b: Bunch | undefined) {
  const first = node.group.short + ' '
  if (
    b?.key !== 'group' ||
    node.group.implicit ||
    !b.links.has(node.group) ||
    !node.short.startsWith(first)
  )
    return node.short
  const rest = node.short.slice(first.length)
  return rest[0].toUpperCase() + rest.slice(1)
}

/** The free part of the room of the circles in each cell, and what follows from it. */
interface Sizes {
  all: (Pick<Organelle, 'node' | 'side' | 'hollow' | 'tied'> & ReturnType<typeof sized>)[]
  size: { a: number; b: number; core: number; room: number }[]
  dip: number[]
  long: number
}

const gap = 3
const waistOf = (plate: Plate) => (plate.waist ? plate.waist + 20 : 0)
const thickOf = (plate: Plate) => (plate.waist ? plate.depth * plate.step : 46)

/** The largest scale at which both cells fit. All circles have this one scale. */
function measure(
  c: Context,
  s: Split,
  plate: Plate,
  along: number,
  across: number,
  weigh: (l: Node) => number,
  filled: readonly number[],
  bunches: Bunches,
): Sizes {
  const waist = waistOf(plate)
  const zone = plate.waist ? clamp(plate.waist * 0.42, across * 0.05, across * 0.17) : 0
  const high = across / 2 - 10
  const gone = new Set(s.own)
  const tied = new Set(s.copies.flatMap((x) => [x.node, ...x.ends]))
  const weights = realOf(c).parts.map(weigh)
  const heaviest = Math.max(1e-9, ...weights)

  const make = (scale: number, plan: (typeof plans)[number]) => {
    const one = (node: Node, side: 0 | 1, hollow: boolean) => {
      const r = Math.max(2.5, scale * Math.sqrt(weigh(node)))
      const must = side ? plan.own : tied.has(node) && plan.ends && !bunches[0]
      const place = sized(c, nameOf(node, bunches[side]), r, must, plan.size, !side && !tied.has(node))
      // Threads go between the tied ones, so these stand a little farther apart.
      const way = tied.has(node) && !bunches[side] && r > 8 ? 2.5 : 0
      return { node, side, hollow, tied: tied.has(node), ...place, room: place.room + way }
    }
    const all = [
      ...realOf(c)
        .parts.filter((l) => !gone.has(l))
        .map((l) => one(l, 0, false)),
      ...s.own.map((l) => one(l, 1, false)),
      ...s.common.map((l) => one(l, 1, true)),
    ]
    const size = ([0, 1] as const).map((side) => {
      const mine = all.filter((b) => b.side === side)
      const core = Math.max(side ? 38 : 42, across * (side ? 0.075 : 0.1))
      const room = zone * (side ? 0.8 : 1)
      const cable = bunches[side]
      const signs = cable
        ? sum([...cable.links].map(([l, n]) => c.text.width(signText(l, n), signSize(c), 600) + 26)) * 32
        : 0
      const need =
        sum(mine.map((b) => Math.PI * (b.room + gap / 2) ** 2)) / filled[side] +
        Math.PI * (core + (cable ? ringRoom(across) + 10 : 20)) ** 2 +
        signs +
        (Math.PI / 2) * room * (plate.waist / 2)
      const r = Math.max(Math.sqrt(need / Math.PI) + 14, across * (side ? 0.2 : 0.3))
      const b = Math.min(Math.max(r, waist / 2 + 24), high)
      return { a: Math.max((r * r) / b, b * 0.66), b, core, room }
    })
    // The waist starts a little inside each cell, where the skin turns into it.
    const dip = size.map(({ a, b }) => 0.5 * a * (1 - Math.sqrt(Math.max(0, 1 - (waist / 2 / b) ** 2))))
    const long = 2 * size[0].a + 2 * size[1].a + thickOf(plate) - dip[0] - dip[1]
    return { all, size, dip, long, ok: long <= along - 20 && size.every((x) => x.a <= x.b * 1.6) }
  }
  /** The largest scale for a plan, or nothing when its names take too much room at any scale. */
  const best = (plan: (typeof plans)[number]) => {
    let lo = 0.5 / Math.sqrt(heaviest),
      hi = (across * 0.12) / Math.sqrt(heaviest)
    if (make(hi, plan).ok) return hi
    let fits = false
    for (let i = 0; i < 11 && hi - lo > lo * 0.004; i++) {
      const mid = (lo + hi) / 2
      const { ok } = make(mid, plan)
      if (ok) lo = mid
      else hi = mid
      fits ||= ok
    }
    return fits ? lo : 0
  }
  const middle = Math.sqrt(mean(weights))
  const last = plans[plans.length - 1]
  let free: number | undefined
  for (const plan of plans) {
    if (plan === last) break
    const scale = best(plan)
    // In a large model all circles are small. Then the names stay if the circles lose little by them.
    if (scale && (scale * middle > 8.5 || scale > 0.6 * (free ??= best(last)))) return make(scale, plan)
  }
  return make((free ??= best(last)) || 0.5 / Math.sqrt(heaviest), last)
}

/** Two cells that fill the space, with a place for each capability. */
export function layout(
  c: Context,
  s: Split,
  plate: Plate,
  along: number,
  across: number,
  middle: number,
  weigh: (l: Node) => number,
  tall: boolean,
): Layout {
  const bunches: Bunches = [bunch(s, 0), bunch(s, 1)]
  const { length } = realOf(c).parts
  const filled = [bunches[0] ? 0.72 : 0.77, bunches[1] ? 0.5 : 0.54]
  // In a model of some hundreds, a few circles beside the signs always touch, and more tries do not help them. So
  // there is only one, with more free room from the start. In a very large model the circles are small enough.
  const once = length > 300
  if (once && length <= 1000) filled[0] *= 0.93 ** 2
  let found!: Layout
  // A few large circles need more free room than many small ones. Try again until no two touch.
  for (let i = 0; i < (once ? 1 : 6); i++) {
    const sizes = measure(c, s, plate, along, across, weigh, filled, bunches)
    found = arrange(c, s, plate, along, across, middle, sizes, bunches, tall)
    const bad = ([0, 1] as const).filter((side) => clash(found, side) > 3)
    if (!bad.length) break
    for (const side of bad) filled[side] *= side ? 0.8 : 0.93
  }
  return found
}

/** The largest number of pixels that two circles, or a circle and a nucleus, have in common. */
function clash({ bodies, nuclei, cables }: Layout, side: 0 | 1) {
  const mine = bodies.filter((b) => b.side === side).sort((p, q) => p.u - q.u)
  const core = nuclei[side]
  const near = cables[side]?.outer ?? core.a
  const largest = Math.max(0, ...mine.map((b) => b.room))
  let most = 0
  mine.forEach((p, i) => {
    most = Math.max(most, near + p.room - Math.hypot(p.u - core.u, p.v - core.v))
    for (let j = i + 1; j < mine.length && mine[j].u - p.u < p.room + largest; j++)
      most = Math.max(most, p.room + mine[j].room - Math.hypot(p.u - mine[j].u, p.v - mine[j].v))
  })
  return most
}

function arrange(
  c: Context,
  s: Split,
  plate: Plate,
  along: number,
  across: number,
  middle: number,
  sizes: Sizes,
  bunches: Bunches,
  tall: boolean,
): Layout {
  const { all, size, dip, long } = sizes
  const waist = waistOf(plate)
  const thick = thickOf(plate)
  const start = Math.max(10, (along - long) / 2)
  const [one, two] = size
  const cells: [Cell, Cell] = [
    { u: start + one.a, v: middle, a: one.a, b: one.b },
    { u: start + long - two.a, v: middle, a: two.a, b: two.b },
  ]
  const p0 = start + 2 * one.a - dip[0],
    p1 = p0 + thick
  const heads = [p0 - one.room, p1 + two.room]
  // A cable needs a way in front of its nucleus.
  const near = ([0, 1] as const).map((side) =>
    bunches[side] ? size[side].core + ringRoom(across) + 24 : 0,
  )
  const nuclei: [Cell, Cell] = [
    {
      u: Math.max(
        cells[0].u - one.a + one.core + 34,
        Math.min(cells[0].u - one.a * 0.16, heads[0] - near[0]),
      ),
      v: middle,
      a: one.core,
      b: one.core,
    },
    {
      u: Math.min(
        cells[1].u + two.a - two.core - 34,
        Math.max(cells[1].u + two.a * 0.22, heads[1] + near[1]),
      ),
      v: middle,
      a: two.core,
      b: two.core,
    },
  ]
  const far = skin(cells, waist)
  const cables = ([0, 1] as const).map((side) => {
    const own = bunches[side]
    if (!own) return undefined
    const rooms = new Map<Node, number>()
    for (const b of all)
      if (b.side === side)
        rooms.set(b.node[own.key], (rooms.get(b.node[own.key]) ?? 0) + (b.room + gap / 2) ** 2)
    // A sign needs room too.
    const letters = signSize(c)
    const signs = new Map(
      [...own.links].map(([l, links]) => {
        const half = [c.text.width(signText(l, links), letters, 600) / 2 + 8, letters / 2 + 4.5] as const
        rooms.set(l, (rooms.get(l) ?? 0) + half[0] * half[1])
        return [l, tall ? ([half[1], half[0]] as const) : half]
      }),
    )
    const place = {
      way: side ? (-1 as const) : (1 as const),
      core: nuclei[side],
      far,
      head: heads[side],
      across,
    }
    // The line from a name in the list is not higher than the lane of the name.
    const links = plate.shown.filter((x) => x.leaves === !side).map((x) => x.ends.length)
    return lay(place, own, rooms, signs, (plate.lane * 0.92) / Math.max(1, ...links))
  }) as [Cable | undefined, Cable | undefined]
  /** A row of round places along the cable, so that no circle lies on it. */
  const rail = (side: 0 | 1) => {
    const cable = cables[side]
    if (!cable) return []
    const from = cable.head[0],
      to = nuclei[side].u
    const b = cableWidth(across) / 2 + 4
    const count = Math.max(2, Math.ceil(Math.abs(to - from) / b))
    return range(count).map((i) => ({ u: from + ((to - from) * i) / count, v: middle, a: b * 1.4, b }))
  }
  const world: World = {
    far,
    gap,
    edge: [p0 - 6, p1 + 6],
    closed: ([0, 1] as const).map((side) => [
      cables[side]
        ? { ...nuclei[side], a: cables[side].outer, b: cables[side].outer }
        : { ...nuclei[side], a: nuclei[side].a + 18, b: nuclei[side].b + 18 },
      ...(cables[side]?.branches ?? []).map(({ sign }) => ({
        ...sign,
        a: sign.a * 1.12,
        b: sign.b * 1.25,
      })),
      // No circle lies on a branch, or between the ring and a sign, where it would not get out again.
      ...(cables[side]?.branches ?? []).flatMap(({ line, wide }) =>
        line
          .filter(([u, v], i) => {
            const r = Math.hypot(u - nuclei[side].u, v - middle)
            return (
              i % 4 === 0 && r > cables[side]!.outer + 4 && Math.abs(v - middle) > cableWidth(across) / 2
            )
          })
          .map(([u, v]) => ({ u, v, a: wide / 2 + 4, b: wide / 2 + 4 })),
      ),
      ...rail(side),
      ...(plate.waist
        ? [{ u: side ? p1 : p0, v: middle, a: size[side].room, b: plate.waist / 2 + 6 }]
        : []),
    ]),
  }

  const free = all.filter((b) => b.side === 0 && !b.tied)
  const freeAt = new Map(free.map((b, i) => [b, i]))
  // Beside a cable, each capability stands in the part of its domain or group.
  const seats = new Map<object, Point>()
  for (const side of [0, 1] as const) {
    const cable = cables[side],
      key = bunches[side]?.key
    if (!cable || !key) continue
    const core = nuclei[side]
    for (const [node, { from, to, reach }] of cable.sectors) {
      const mine = all.filter((b) => b.side === side && b.node[key] === node)
      mine.forEach((b, i) => {
        const turn = from + (to - from) * (((i + 0.5) * 0.618034) % 1)
        const [near, end] = reach(turn)
        const r = Math.sqrt(near * near + (end * end - near * near) * ((i + 0.5) / mine.length))
        seats.set(b, [core.u + (side ? -1 : 1) * r * Math.cos(turn), core.v - r * Math.sin(turn)])
      })
    }
  }
  const aim = (copies: readonly Copy[]) => {
    const lane = new Map(
      copies.map((x, i) => [
        x.node,
        middle + ((Math.floor(i / plate.depth) + 0.5) / plate.lanes - 0.5) * plate.waist,
      ]),
    )
    return all.map((b): Pick<Body, 'home' | 'pull'> => {
      const cell = cells[b.side]
      const seat = seats.get(b)
      if (seat) return { home: seat, pull: 0.3 }
      const f = freeAt.get(b) ?? -1
      if (f >= 0) {
        // The free capabilities stand in the order of their domains round the far side.
        const turn = Math.PI * (0.36 + (1.28 * (f + 0.5)) / free.length)
        const reach = 0.66 + 0.12 * (f % 2)
        return {
          home: [cell.u + cell.a * reach * Math.cos(turn), cell.v - cell.b * reach * Math.sin(turn)],
          pull: 0.3,
        }
      }
      // A tied one comes to the waist, near the threads that end at it.
      const rows = copies
        .filter((x) => x.node === b.node || (Number(!x.leaves) === b.side && x.ends.includes(b.node)))
        .map((x) => lane.get(x.node)!)
      const v = (rows.length ? mean(rows) : cell.v) - cell.v
      return {
        home: [
          cell.u + cell.a * (b.side ? (rows.length ? -0.3 : 0.5) : 0.7),
          cell.v + clamp(v * 2, -cell.b * 0.8, cell.b * 0.8),
        ],
        pull: b.side ? 0.5 : 0.7,
      }
    })
  }
  // Start with the order of the domains. Then the places of the ends decide the order in the waist.
  const sorted = (key: (x: Copy) => number) =>
    [...plate.shown].sort((x, y) => Number(x.leaves) - Number(y.leaves) || key(x) - key(y))
  let copies = sorted((x) => realOf(c).order.get(x.node)!)
  const bodies = aim(copies).map(
    (w, i): Organelle => ({ ...all[i], ...w, u: w.home[0] + ((i % 5) - 2), v: w.home[1] + ((i % 7) - 3) }),
  )
  // Many small circles stand well after a few steps, and each step takes longer.
  const effort = Math.min(1, (140 / bodies.length) ** 0.9)
  const steps = (n: number) => Math.ceil(n * effort)
  settle(bodies, world, steps(110))
  const at = new Map(bodies.map((b) => [b.side + b.node.id, b.v]))
  copies = sorted((x) =>
    mean([
      at.get(Number(x.leaves) + x.node.id) ?? middle,
      ...x.ends.map((e) => at.get(Number(!x.leaves) + e.id) ?? middle),
    ]),
  )
  aim(copies).forEach((w, i) => Object.assign(bodies[i], w))
  // A wide gap first, so that the circles use all of the cell.
  settle(bodies, { ...world, gap: 13 }, steps(220))
  settle(
    bodies.map((b) => Object.assign(b, { pull: 0 })),
    world,
    steps(160),
  )
  for (let i = 0; i < (bodies.length > 1000 ? 0 : 3) && rescue(bodies, world, cells, 3); i++)
    settle(bodies, world, steps(60))
  return { long, bodies, cells, nuclei, far, waistAt: (p0 + p1) / 2, copies, cables }
}
