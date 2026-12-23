import type { Node } from '../model/types.js'
import { clamp, mean, sum } from '../scene/geometry.js'
import { settle, skin } from './division-cell.js'
import type { Body, Cell, World } from './division-cell.js'
import type { Copy, Split } from './division-split.js'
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
  // Many sizes are tried for each name, so measure each word only one time.
  const unit = (text: string) =>
    c.atlas.memo('unit ' + c.text.face.family + text, () => c.text.width(text, 100, 600) / 100)
  const words = name.split(/\s+/).map((text) => ({ text, width: unit(text) }))
  for (let size = Math.min(max, r * 0.6); size >= min; size -= 0.5)
    for (const wide of [1.5, 1.7, 1.86, 2.1]) {
      const lines = broken(words, (r * wide) / size, unit(' '))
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
function sized(c: Context, node: Node, r: number, must: boolean, size: number, calm: boolean) {
  const least = c.width < 1000 ? 8 : 9.5
  const tag = inside(c, node.short, r, 18, must ? size - 0.5 : least, calm ? 2 : -1.5)
  if (tag || !must) return { r, tag, room: r, lift: 0 }
  const lines = c.text.wrap(node.short, size, Math.max(74, 2 * r), 600)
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
}
export function plateOf(c: Context, s: Split, most: number, tall: boolean, across: number): Plate {
  const items = s.copies.length
  if (!items) return { waist: 0, lanes: 0, depth: 0, lane: 0, step: 0, size: 0, name: 0 }
  if (tall) {
    // Rows of names over the waist. The threads go up and down between them.
    const size = 11
    const widest = Math.max(...s.copies.map((x) => c.text.width(x.node.short, size, 600)))
    const name = Math.min(112, widest)
    const lane = name + 50
    const lanes = clamp(
      Math.round((items / most) ** 0.45 * 4),
      1,
      Math.min(items, Math.floor((across * 0.84) / lane)),
    )
    return { waist: lane * lanes, lanes, depth: Math.ceil(items / lanes), lane, step: 22, size, name }
  }
  // The same rule for all parts of the model, so that a wide waist always means more copies.
  const waist =
    Math.min(across * 0.84, most * 27) * (items / most) ** clamp(0.45 + (across - 420) / 1500, 0.45, 0.72)
  const depth = Math.ceil((across < 600 ? 11.4 : 13.4) / (waist / items))
  const lanes = Math.ceil(items / depth)
  const lane = waist / lanes
  const size = clamp(lane * 0.7, 9.5, depth > 1 ? 12 : 14)
  const widest = Math.max(...s.copies.map((x) => c.text.width(x.node.short, size, 600)))
  const name = Math.min(c.width * 0.17, widest)
  return { waist, lanes, depth, lane, step: name + 44, size, name }
}

export interface Layout {
  bodies: Organelle[]
  cells: readonly [Cell, Cell]
  nuclei: readonly [Cell, Cell]
  far: (u: number, v: number) => number
  /** The middle of the waist along `u`. */
  waistAt: number
  copies: Copy[]
}

/** The names that must be there. In a small space, fewer names leave room for the circles. */
const plans = [
  { ends: true, size: 11.5 },
  { ends: true, size: 10 },
  { ends: false, size: 10 },
]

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
): Sizes {
  const waist = waistOf(plate)
  const zone = plate.waist ? clamp(plate.waist * 0.42, across * 0.05, across * 0.17) : 0
  const high = across / 2 - 10
  const gone = new Set(s.own)
  const tied = new Set(s.copies.flatMap((x) => [x.node, ...x.ends]))
  const weights = c.atlas.leaves.map(weigh)
  const heaviest = Math.max(1e-9, ...weights)

  const make = (scale: number, plan: (typeof plans)[number]) => {
    const one = (node: Node, side: 0 | 1, hollow: boolean) => {
      const r = Math.max(2.5, scale * Math.sqrt(weigh(node)))
      const must = side === 1 || (tied.has(node) && plan.ends)
      return {
        node,
        side,
        hollow,
        tied: tied.has(node),
        ...sized(c, node, r, must, plan.size, !side && !tied.has(node)),
      }
    }
    const all = [
      ...c.atlas.leaves.filter((l) => !gone.has(l)).map((l) => one(l, 0, false)),
      ...s.own.map((l) => one(l, 1, false)),
      ...s.common.map((l) => one(l, 1, true)),
    ]
    const size = ([0, 1] as const).map((side) => {
      const mine = all.filter((b) => b.side === side)
      const core = Math.max(side ? 38 : 42, across * (side ? 0.075 : 0.1))
      const room = zone * (side ? 0.8 : 1)
      const need =
        sum(mine.map((b) => Math.PI * (b.room + gap / 2) ** 2)) / filled[side] +
        Math.PI * (core + 20) ** 2 +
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
  const best = (plan: (typeof plans)[number]) => {
    let lo = 0.5 / Math.sqrt(heaviest),
      hi = (across * 0.12) / Math.sqrt(heaviest)
    if (make(hi, plan).ok) return hi
    for (let i = 0; i < 11 && hi - lo > lo * 0.004; i++) {
      const mid = (lo + hi) / 2
      if (make(mid, plan).ok) lo = mid
      else hi = mid
    }
    return lo
  }
  const middle = Math.sqrt(mean(weights))
  for (const plan of plans) {
    const scale = best(plan)
    if (scale * middle > 8.5 || plan === plans[plans.length - 1]) return make(scale, plan)
  }
  throw new Error('No plan')
}

/** Two cells that fill the space, with a place for each capability. */
export function layout(
  c: Context,
  s: Split,
  plate: Plate,
  along: number,
  across: number,
  weigh: (l: Node) => number,
): Layout {
  const filled = [0.77, 0.54]
  let found!: Layout
  // A few large circles need more free room than many small ones. Try again until no two touch.
  for (let i = 0; i < 6; i++) {
    found = arrange(s, plate, along, across, measure(c, s, plate, along, across, weigh, filled))
    const bad = ([0, 1] as const).filter((side) => clash(found, side) > 3)
    if (!bad.length) break
    for (const side of bad) filled[side] *= side ? 0.8 : 0.93
  }
  return found
}

/** The largest number of pixels that two circles, or a circle and a nucleus, have in common. */
function clash({ bodies, nuclei }: Layout, side: 0 | 1) {
  const mine = bodies.filter((b) => b.side === side)
  const core = nuclei[side]
  return Math.max(
    0,
    ...mine.flatMap((p, i) => [
      core.a + p.room - Math.hypot(p.u - core.u, p.v - core.v),
      ...mine.slice(i + 1).map((q) => p.room + q.room - Math.hypot(p.u - q.u, p.v - q.v)),
    ]),
  )
}

function arrange(s: Split, plate: Plate, along: number, across: number, sizes: Sizes): Layout {
  const { all, size, dip, long } = sizes
  const middle = across / 2
  const waist = waistOf(plate)
  const thick = thickOf(plate)
  const start = Math.max(10, (along - long) / 2)
  const [one, two] = size
  const cells: [Cell, Cell] = [
    { u: start + one.a, v: middle, a: one.a, b: one.b },
    { u: start + long - two.a, v: middle, a: two.a, b: two.b },
  ]
  const nuclei: [Cell, Cell] = [
    { u: cells[0].u - one.a * 0.16, v: middle, a: one.core, b: one.core },
    { u: cells[1].u + two.a * 0.22, v: middle, a: two.core, b: two.core },
  ]
  const p0 = start + 2 * one.a - dip[0],
    p1 = p0 + thick
  const world: World = {
    far: skin(cells, waist),
    gap,
    edge: [p0 - 6, p1 + 6],
    closed: ([0, 1] as const).map((side) => [
      { ...nuclei[side], a: nuclei[side].a + 18, b: nuclei[side].b + 18 },
      ...(plate.waist
        ? [{ u: side ? p1 : p0, v: middle, a: size[side].room, b: plate.waist / 2 + 6 }]
        : []),
    ]),
  }

  const free = all.filter((b) => b.side === 0 && !b.tied)
  const aim = (copies: readonly Copy[]) => {
    const lane = new Map(
      copies.map((x, i) => [
        x.node,
        middle + ((Math.floor(i / plate.depth) + 0.5) / plate.lanes - 0.5) * plate.waist,
      ]),
    )
    return all.map((b): Pick<Body, 'home' | 'pull'> => {
      const cell = cells[b.side]
      const f = free.indexOf(b)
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
    [...s.copies].sort((x, y) => Number(x.leaves) - Number(y.leaves) || key(x) - key(y))
  let copies = sorted((x) => x.node.index)
  const bodies = aim(copies).map(
    (w, i): Organelle => ({ ...all[i], ...w, u: w.home[0] + ((i % 5) - 2), v: w.home[1] + ((i % 7) - 3) }),
  )
  settle(bodies, world, 110)
  const at = new Map(bodies.map((b) => [b.side + b.node.id, b.v]))
  copies = sorted((x) =>
    mean([
      at.get(Number(x.leaves) + x.node.id) ?? middle,
      ...x.ends.map((e) => at.get(Number(!x.leaves) + e.id) ?? middle),
    ]),
  )
  aim(copies).forEach((w, i) => Object.assign(bodies[i], w))
  // A wide gap first, so that the circles use all of the cell.
  settle(bodies, { ...world, gap: 13 }, 220)
  settle(
    bodies.map((b) => Object.assign(b, { pull: 0 })),
    world,
    160,
  )
  return { bodies, cells, nuclei, far: world.far, waistAt: (p0 + p1) / 2, copies }
}
