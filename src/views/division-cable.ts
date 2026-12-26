import type { Node } from '../model/types.js'
import { clamp, overlap, range, sum } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import type { Cell } from './division-cell.js'
import type { Split } from './division-split.js'

/** With more threads than this in one cell, nobody can follow one of them. Then they become one cable. */
const most = 44

/** The number of links to each domain in a cell, or to each group when the cell has few domains. */
export interface Bunch {
  key: 'domain' | 'group'
  links: Map<Node, number>
  total: number
}
export function bunch(s: Split, side: 0 | 1): Bunch | undefined {
  const ends = s.copies.filter((x) => x.leaves === (side === 0)).flatMap((x) => x.ends)
  if (ends.length <= most) return undefined
  const key = new Set(ends.map((e) => e.domain)).size > 3 ? 'domain' : 'group'
  const links = new Map<Node, number>()
  for (const e of ends) links.set(e[key], (links.get(e[key]) ?? 0) + 1)
  return links.size > 1 ? { key, links, total: ends.length } : undefined
}

/** A branch of the cable: all links to one domain or group, and the sign at its end. */
export interface Branch {
  node: Node
  links: number
  /** The angle from the waist, counter-clockwise. */
  turn: number
  /** The middle of the sign, and half of its size along `u` and `v`. */
  sign: Cell
  /** The line of the branch, from the head of the cable to its sign. */
  line: Point[]
  wide: number
}
export interface Cable {
  /** Where the lines from the list meet. */
  head: Point
  /** The width of one link. */
  unit: number
  branches: Branch[]
  /** The room of the ring round the nucleus. */
  outer: number
  /** The part of the cell for each group of capabilities. */
  sectors: Map<Node, Sector>
}
export interface Sector {
  from: number
  to: number
  /** The free room along an angle, from the ring to the skin. */
  reach: (turn: number) => readonly [number, number]
}

/** The width of the full cable, and of the ring that it makes round the nucleus. */
export const cableWidth = (across: number) => clamp(across * 0.055, 20, 40)
export const ringRoom = (across: number) => cableWidth(across) * 0.72 + 12

export const bezier = (a: Point, b: Point, c: Point, d: Point, steps = 14): Point[] =>
  range(steps + 1).map((i) => {
    const t = i / steps,
      s = 1 - t
    const at = (k: 0 | 1) =>
      s * s * s * a[k] + 3 * s * s * t * b[k] + 3 * s * t * t * c[k] + t * t * t * d[k]
    return [at(0), at(1)]
  })

/**
 * The groups keep their order round the nucleus. The first one is such that both sides of the ring have
 * about the same number of links, and the strongest branches do not leave where the cable arrives.
 */
function turned(rooms: readonly [Node, number][], { links, total }: Bunch) {
  const all = sum(rooms.map((r) => r[1]))
  const cost = (first: number) => {
    let at = 0,
      upper = 0,
      close = 0
    rooms.forEach((_, i) => {
      const [node, room] = rooms[(i + first) % rooms.length]
      const turn = ((at + room / 2) / all) * 2 * Math.PI
      const own = (links.get(node) ?? 0) / total
      if (turn < Math.PI) upper += own
      close += own * Math.max(0, 1 - Math.min(turn, 2 * Math.PI - turn))
      at += room
    })
    return Math.abs(2 * upper - 1) + 2 * close + (first ? 0.05 : 0)
  }
  const costs = rooms.map((_, i) => cost(i))
  const first = costs.indexOf(Math.min(...costs))
  return [...rooms.slice(first), ...rooms.slice(0, first)]
}

export interface Place {
  /** 1 when the waist is at the end of `u`, and -1 when it is at the start. */
  way: 1 | -1
  core: Cell
  far: (u: number, v: number) => number
  /** Where the cable starts along `u`. */
  head: number
  across: number
}

/**
 * Lay the cable: from the list to the nucleus, round it on both sides, and out to one sign for each
 * domain. Each branch leaves at the outer side of the ring, so that no two of them cross.
 */
export function lay(
  { way, core, far, head, across }: Place,
  bunch: Bunch,
  /** The room that the capabilities of each domain or group need. */
  rooms: ReadonlyMap<Node, number>,
  signs: ReadonlyMap<Node, readonly [number, number]>,
  /** The largest width of one link. */
  widest: number,
): Cable {
  const inner = core.a + 7
  const outer = core.a + ringRoom(across)
  const at = (r: number, turn: number): Point => [
    core.u + way * r * Math.cos(turn),
    core.v - r * Math.sin(turn),
  ]
  // The free room in each direction. A step of two degrees is fine enough.
  const steps = 180
  const start = Math.asin(Math.min(0.9, (cableWidth(across) / 2 + 10) / outer))
  const turnOf = (i: number) => start + ((i + 0.5) / steps) * (2 * Math.PI - 2 * start)
  const ends = range(steps).map((i) => {
    let r = outer
    while (r < 2000) {
      const [u, v] = at(r, turnOf(i))
      if (far(u, v) > -12 || (u - head) * way > 0) break
      r += 5
    }
    return r
  })
  const pie = ends.map((r) => Math.max(0, r * r - outer * outer))
  const [allRoom, allPie] = [sum([...rooms.values()]), sum(pie)]
  const sectors = new Map<Node, Sector>()
  const reach = (turn: number): readonly [number, number] => [
    outer,
    ends[clamp(Math.floor(((turn - start) / (2 * Math.PI - 2 * start)) * steps), 0, steps - 1)],
  ]
  let i = 0,
    used = 0,
    goal = 0,
    from = start
  for (const [node, room] of turned([...rooms], bunch)) {
    goal += (room / allRoom) * allPie
    while (i < steps && used + pie[i] <= goal) used += pie[i++]
    const to =
      i < steps ? turnOf(i - 0.5 + clamp((goal - used) / (pie[i] || 1), 0, 1)) : turnOf(steps - 0.5)
    sectors.set(node, { from, to, reach })
    from = to
  }

  // The signs stand outside the ring, and move out until they are free.
  const taken: Box[] = []
  const placed = [...sectors].flatMap(([node, { from, to }]) => {
    const links = bunch.links.get(node)
    if (!links) return []
    const [a, b] = signs.get(node)!
    const spot = (turn: number, r: number) => {
      const [u, v] = at(r, turn)
      const box = { x: u - a, y: v - b, width: 2 * a, height: 2 * b }
      const near = Math.hypot(Math.max(0, Math.abs(u - core.u) - a), Math.max(0, Math.abs(v - core.v) - b))
      const out = [-1, 1].some((i) => [-1, 1].some((j) => far(u + i * a, v + j * b) > -9))
      const over = taken.some((t) => overlap(t, box, 5))
      const cost = Number(near < outer + 5) + 2 * Number(over) + 4 * Number(out)
      return { cost, turn, box, sign: { u, v, a, b } }
    }
    // The middle of its part is best. A sign that has no room there goes to the side, and then past it.
    const tries = [0.5, 0.35, 0.65, 0.2, 0.8, 0.05, 0.95, -0.2, 1.2, -0.5, 1.5].flatMap((t) =>
      range(30).map((k) => [from + (to - from) * t, outer + 8 + 4 * k] as const),
    )
    // In a crowded cell, it goes further away on its own side of the ring. A sign on another one is worse.
    const half = Number((from + to) / 2 > Math.PI)
    const more = range(24).flatMap((i) =>
      range(40).map((k) => [(half + (i + 0.5) / 24) * Math.PI, outer + 8 + 4 * k] as const),
    )
    let found = spot(...tries[0])
    for (const x of [...tries, ...more.sort((x, y) => Math.abs(x[0] - from) - Math.abs(y[0] - from))]) {
      if (!found.cost || (found.cost < 2 && !tries.includes(x))) break
      const next = spot(...x)
      if (next.cost < found.cost) found = next
    }
    const { turn, sign, box } = found
    taken.push(box)
    return [{ node, links, turn, sign }]
  })

  const unit = Math.min(2.4, widest, cableWidth(across) / bunch.total)
  const half = (up: boolean) =>
    placed
      .filter((p) => p.turn < Math.PI === up)
      .map((p) => ({ ...p, up, bend: up ? p.turn : 2 * Math.PI - p.turn }))
      .sort((p, q) => p.bend - q.bend)
  const [upper, lower] = [half(true), half(false)]
  const gap = 1
  const wide = (links: number) => Math.max(0.9, links * unit)
  // The ring has less room than the cable, because the cable divides in two.
  const thick = Math.max(...[upper, lower].map((h) => sum(h.map((p) => wide(p.links) + gap))))
  const slim = Math.min(1, (outer - inner - 4) / thick)
  const radius = new Map<Node, number>()
  for (const h of [upper, lower]) {
    let r = inner
    for (const p of [...h].reverse()) {
      const w = (wide(p.links) + gap) * slim
      radius.set(p.node, r + w / 2)
      r += w
    }
  }
  const stack = [...upper, ...[...lower].reverse()]
  let v = core.v - sum(stack.map((p) => wide(p.links))) / 2
  const join = 0.62
  /** A point of the cable at a distance from the nucleus, but not before its head. */
  const before = (r: number, lane: number): Point => [
    (core.u + way * r - head) * way < 0 ? core.u + way * r : head,
    lane,
  ]
  const branches = stack.map(({ node, links, turn, sign, up, bend }): Branch => {
    const w = wide(links)
    const lane = v + w / 2
    v += w
    const r = radius.get(node)!
    const round = (r: number, b: number) => at(r, up ? b : 2 * Math.PI - b)
    /** The direction along the ring, away from the waist. */
    const tangent = (b: number): Point => {
      const q = round(1, b + Math.PI / 2)
      return [q[0] - core.u, q[1] - core.v]
    }
    const to: Point = [sign.u, sign.v]
    const out = Math.hypot(to[0] - core.u, to[1] - core.v)
    const leave = bend - Math.min(0.42, (outer + 9 - r) / r)
    // It starts in the lines from the list, so that no gap shows.
    const begin: Point = [head + way * 2, lane]
    let line: Point[]
    if (leave < join) {
      const start = before(out * Math.cos(bend) + 74, lane)
      line = [begin, ...bezier(start, [start[0] - way * 44, lane], round(out + 34, bend), to)]
    } else {
      const from = before(outer + 30, lane)
      const p = round(r, join),
        t = tangent(join)
      const ring = range(Math.max(2, Math.ceil(((leave - join) * r) / 5)) + 1).map((i, _, all) =>
        round(r, join + ((leave - join) * i) / (all.length - 1)),
      )
      const q = round(r, leave),
        s = tangent(leave)
      const h = (out - r) * 0.5
      line = [
        begin,
        ...bezier(from, [from[0] - way * 24, lane], [p[0] - t[0] * 26, p[1] - t[1] * 26], p),
        ...ring,
        ...bezier(q, [q[0] + s[0] * h, q[1] + s[1] * h], round(out - h, bend), to),
      ]
    }
    return { node, links, turn, sign, line, wide: w }
  })
  return { head: [head, core.v], unit, branches, outer, sectors }
}
