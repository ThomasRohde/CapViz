import type { Item, ItemSet, Node, Step } from '../model/types.js'
import { clamp, polar, random, range } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'

/** Who does a step: a domain or an organisation unit. */
export interface Team {
  id: string
  name: string
  color: string
  node?: Node
  item?: Item
  leaves: readonly Node[]
}
export interface Stop {
  node: Node
  /** The place of the step in the journey, from 1. */
  number: number
}
/** Steps that follow each other in one team. The ball hits the bumper once for all of them. */
export interface Visit {
  team: Team
  stops: Stop[]
}
export interface Run {
  item: Item
  visits: Visit[]
  steps: number
  /** The number of times that the next step is in another team. */
  changes: number
  teams: Team[]
  /** For each change: the work goes back to a team that had it before. */
  back: boolean[]
  /** The number of steps that start before an earlier step ends. Then the order says less. */
  overlaps: number
  /** The largest number of teams that work at the same time. */
  together: number
  /** The pairs of teams that give work to each other, the most frequent pair first. */
  ties: Tie[]
}
/** Two teams, and how many times the work goes from one to the other, in both directions. */
export interface Tie {
  a: Team
  b: Team
  times: number
}
/** A path with more changes than this is a tangle, so its lines between two bumpers become one. */
export const longRun = 12
export const joined = (run: Run) => run.changes > longRun

/** Count the changes between each pair of teams. */
export function tiesOf(all: readonly (readonly Visit[])[]): Tie[] {
  const ties = new Map<string, Tie>()
  for (const visits of all)
    visits.slice(1).forEach((v, i) => {
      const [a, b] = [visits[i].team, v.team].sort((p, q) => (p.id < q.id ? -1 : 1))
      const key = a.id + '|' + b.id
      const tie = ties.get(key) ?? { a, b, times: 0 }
      tie.times++
      ties.set(key, tie)
    })
  return [...ties.values()].sort((p, q) => q.times - p.times)
}

/**
 * The steps in the order of the work. Steps with a time start in that order. When steps start at the
 * same time, the domain that has the work goes first, so that the count is never too high.
 */
function inOrder(item: Item): Step[] {
  if (item.steps.some((s) => s.start === undefined)) return item.steps
  const rest = [...item.steps].sort((a, b) => a.start! - b.start!)
  const out: Step[] = []
  while (rest.length) {
    const same = rest.filter((s) => s.start === rest[0].start)
    const now = out[out.length - 1]?.node.domain
    const next = same.find((s) => s.node.domain === now) ?? same[0]
    out.push(next)
    rest.splice(rest.indexOf(next), 1)
  }
  return out
}

/** Follow one journey. `teamsOf` gives all teams that can do a step. */
export function follow(item: Item, teamsOf: (node: Node) => readonly Team[]): Run {
  const steps = inOrder(item)
  const visits: Visit[] = []
  let i = 0
  while (i < steps.length) {
    // More than one unit can do a step. The one that can also do the most of the next steps takes it,
    // and that gives the smallest possible number of changes.
    let best = teamsOf(steps[i].node)[0],
      most = 0
    for (const team of teamsOf(steps[i].node)) {
      let n = 1
      while (i + n < steps.length && teamsOf(steps[i + n].node).includes(team)) n++
      if (n > most) {
        most = n
        best = team
      }
    }
    visits.push({
      team: best,
      stops: steps.slice(i, i + most).map((s, k) => ({ node: s.node, number: i + k + 1 })),
    })
    i += most
  }
  // Steps with times can run at the same time. The path shows only the order in which they start.
  const teamOf = visits.flatMap((v) => v.stops.map(() => v.team))
  const during = (t: number) =>
    new Set(steps.flatMap((s, k) => (s.start! <= t && t < (s.end ?? s.start!) ? [teamOf[k]] : []))).size
  const timed = steps.every((s) => s.start !== undefined)
  let last = -Infinity
  const overlaps = steps.filter((s) => {
    const early = timed && s.start! < last - 1e-9
    last = Math.max(last, s.end ?? s.start ?? last)
    return early
  }).length
  return {
    item,
    visits,
    steps: steps.length,
    changes: Math.max(0, visits.length - 1),
    teams: [...new Set(visits.map((v) => v.team))],
    back: visits.slice(1).map((v, k) => visits.slice(0, k + 1).some((o) => o.team === v.team)),
    overlaps,
    together: timed ? Math.max(1, ...steps.map((s) => during(s.start!))) : 1,
    ties: tiesOf([visits]),
  }
}

/** The teams of an atlas and a way to find who does a step. */
export function teamsBy(domains: readonly Team[], units: ItemSet | undefined, color: (i: Item) => string) {
  if (!units) {
    const byId = new Map(domains.map((t) => [t.id, [t]]))
    return { all: domains, of: (n: Node) => byId.get(n.domain.id)! }
  }
  const all: Team[] = units.items
    .filter((i) => i.nodes.length)
    .map((i) => ({ id: i.id, name: i.name, color: color(i), item: i, leaves: i.nodes }))
  const nobody: Team = { id: '', name: 'No unit', color: '#8A8FA8', leaves: [] }
  const of = new Map<Node, Team[]>()
  for (const t of all) for (const l of t.leaves) of.set(l, [...(of.get(l) ?? []), t])
  return { all, of: (n: Node) => of.get(n) ?? [nobody] }
}

/** The fixed parts of the table. All drawing uses these numbers. */
export interface Field extends Box {
  /** The size of the parts, 1 for a table with a height of 900. */
  k: number
  /** The inner sides of the part where the ball plays, and its middle. */
  left: number
  right: number
  cx: number
  /** The height of the round top. */
  arch: number
  /** The middle of the launch lane. */
  launch: number
  /** The lanes at the top, where the ball comes in. */
  gates: number[]
  gateTop: number
  gateLow: number
  /** The height of the axis of the flippers, and the distance of this axis from the middle. */
  pivot: number
  reach: number
  slingTop: number
  slingWide: number
  /** The rail that leads to the flippers: its distance from the middle and its height at both ends. */
  rail: { near: number; low: number; high: number }
}

export function fieldOf(b: Box): Field {
  const k = clamp(Math.min(b.width / 900, b.height / 880), 0.5, 1.25)
  const wall = 11 * k,
    lane = 40 * k
  const left = b.x + wall,
    right = b.x + b.width - wall - lane
  const cx = (left + right) / 2
  const arch = Math.min(b.height * 0.21, b.width * 0.24)
  const pivot = b.y + b.height - 98 * k
  return {
    ...b,
    k,
    left,
    right,
    cx,
    arch,
    launch: right + lane / 2 + 1,
    gates: range(4).map((i) => cx + (i - 1.5) * 46 * k),
    gateTop: b.y + 58 * k,
    gateLow: b.y + 94 * k,
    pivot,
    reach: 92 * k,
    slingTop: pivot - 132 * k,
    slingWide: 186 * k,
    rail: { near: 236 * k, low: pivot - 58 * k, high: pivot - 58 * k - Math.min(130 * k, b.width * 0.13) },
  }
}

/** How far a point is outside the space for the bumpers. */
function outside(f: Field, x: number, y: number) {
  const d = Math.abs(x - f.cx)
  const half = f.right - f.cx
  const side = Math.max(0, f.left + 13 * f.k - x, x - f.right + 13 * f.k)
  const t = clamp((x - f.x) / f.width, 0.001, 0.999) * 2 - 1
  // The ball comes along the round top, from the right to the gates.
  const lane = x > f.cx - 118 * f.k ? 46 : 16
  let top = f.y + f.arch * (1 - Math.sqrt(1 - t * t)) + lane * f.k
  if (d < 118 * f.k) top = Math.max(top, f.gateLow + 14 * f.k)
  const low =
    d < f.slingWide + 40 * f.k
      ? f.slingTop - 8 * f.k
      : f.rail.low -
        ((f.rail.low - f.rail.high) * (d - f.rail.near)) / Math.max(1, half - f.rail.near) -
        10 * f.k
  return side + Math.max(0, top - y) + Math.max(0, y - low)
}

/** A bumper with its lamps and the names at one side. */
export interface Bumper {
  team: Team
  r: number
  /** The radius of the ring of lamps. */
  ring: number
  /** The size of the names: they need this space at one side of the ring. */
  wide: number
  tall: number
  /** How far a long curve of lamps goes back over the ring. */
  inset: number
  x: number
  y: number
  /** The side of the names: -1 is left, 1 is right. */
  side: number
}

/** The space of the lamps and the names. */
export const boxOf = (b: Bumper): Box => ({
  x: b.side > 0 ? b.x + b.ring - 6 - b.inset : b.x - b.ring + 6 - b.wide,
  y: b.y - b.tall / 2,
  width: b.wide + b.inset,
  height: b.tall,
})

/** The length of the part of a line that is inside a box. */
export function inside(a: Point, b: Point, box: Box, pad = 0) {
  // Most lines are fully at one side of a box.
  const x0 = box.x - pad,
    x1 = box.x + box.width + pad,
    y0 = box.y - pad,
    y1 = box.y + box.height + pad
  if (
    (a[0] < x0 && b[0] < x0) ||
    (a[0] > x1 && b[0] > x1) ||
    (a[1] < y0 && b[1] < y0) ||
    (a[1] > y1 && b[1] > y1)
  )
    return 0
  const dx = b[0] - a[0],
    dy = b[1] - a[1]
  let t0 = 0,
    t1 = 1
  for (const [p, q] of [
    [-dx, a[0] - x0],
    [dx, x1 - a[0]],
    [-dy, a[1] - y0],
    [dy, y1 - a[1]],
  ]) {
    if (p === 0) {
      if (q < 0) return 0
      continue
    }
    const t = q / p
    if (p < 0) t0 = Math.max(t0, t)
    else t1 = Math.min(t1, t)
    if (t0 >= t1) return 0
  }
  return (t1 - t0) * Math.hypot(dx, dy)
}

/** The distance from a point to a line between two points. */
export function away(p: Point, a: Point, b: Point) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1]
  const t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1)
  return Math.sqrt((p[0] - a[0] - t * dx) ** 2 + (p[1] - a[1] - t * dy) ** 2)
}

const crosses = (a: Point, b: Point, c: Point, d: Point) => {
  const s = (p: Point, q: Point, r: Point) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
  return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0
}

/** The points of the ball: the gate, one hit for each visit, and the space between the flippers. */
export function hits(f: Field, order: readonly Bumper[]): { points: Point[]; angles: number[] } {
  const first = order[0]
  const gate = f.gates.reduce((a, b) => (Math.abs(b - first.x) < Math.abs(a - first.x) ? b : a))
  const start: Point = [gate, f.gateLow],
    end: Point = [f.cx, f.pivot - 34 * f.k]
  const angles = order.map((b, i) => {
    const from = i ? order[i - 1] : { x: start[0], y: start[1] }
    const to = i < order.length - 1 ? order[i + 1] : { x: end[0], y: end[1] }
    const a = Math.atan2(from.y - b.y, from.x - b.x),
      c = Math.atan2(to.y - b.y, to.x - b.x)
    // The ball touches the bumper in the middle between the two directions.
    let half = ((c - a) / 2) % Math.PI
    if (Math.abs(half) > Math.PI / 2) half -= Math.sign(half) * Math.PI
    return a + half
  })
  // Two hits at one bumper get some space between them.
  const same = new Map<Bumper, number[]>()
  order.forEach((b, i) => same.set(b, [...(same.get(b) ?? []), i]))
  for (const [b, list] of same) {
    if (list.length < 2) continue
    const gap = Math.min((20 * f.k) / b.r, (1.7 * Math.PI) / list.length)
    for (let pass = 0; pass < 4; pass++)
      for (let i = 0; i < list.length; i++)
        for (let j = i + 1; j < list.length; j++) {
          let d = (angles[list[j]] - angles[list[i]]) % (2 * Math.PI)
          if (d > Math.PI) d -= 2 * Math.PI
          if (d < -Math.PI) d += 2 * Math.PI
          if (Math.abs(d) >= gap) continue
          const push = ((gap - Math.abs(d)) / 2) * (d < 0 ? -1 : 1)
          angles[list[i]] -= push
          angles[list[j]] += push
        }
  }
  return {
    points: [start, ...order.map((b, i) => polar(b.x, b.y, b.r + 4 * f.k, angles[i])), end],
    angles,
  }
}

/** How deep a bumper goes into a box of names. */
function touch(p: Bumper, q: Box, gap: number) {
  const dx = Math.max(q.x - p.x, 0, p.x - q.x - q.width),
    dy = Math.max(q.y - p.y, 0, p.y - q.y - q.height)
  const near = p.ring + gap
  return dx > near || dy > near ? 0 : near - Math.sqrt(dx * dx + dy * dy)
}

const compass = range(8).map((i) => polar(0, 0, 1, (i * Math.PI) / 4))

/** How bad the places are without the lines: parts that touch and parts outside the table cost the most. */
function crowd(
  f: Field,
  bumpers: readonly Bumper[],
  boxes: readonly Box[],
  place: readonly number[],
  open: boolean,
) {
  let sum = 0
  const k = f.k
  bumpers.forEach((b, i) => {
    const R = b.ring + 9 * k,
      box = boxes[i]
    let out = 0
    for (const [x, y] of compass) out += outside(f, b.x + R * x, b.y + R * y)
    for (let x = 0; x <= 2; x++)
      for (let y = 0; y <= 1; y++) out += outside(f, box.x + (x * box.width) / 2, box.y + y * box.height)
    sum += out * 14
    for (let j = 0; j < i; j++) {
      const o = bumpers[j]
      const near = R + o.ring + 9 * k + 14 * k - Math.hypot(b.x - o.x, b.y - o.y)
      if (near > 0) sum += near * 20
      const close = Math.max(0, touch(b, boxes[j], 12 * k)) + Math.max(0, touch(o, box, 12 * k))
      sum += close * 20
      const w = Math.min(box.x + box.width, boxes[j].x + boxes[j].width) - Math.max(box.x, boxes[j].x) + 10,
        h = Math.min(box.y + box.height, boxes[j].y + boxes[j].height) - Math.max(box.y, boxes[j].y) + 8
      if (w > 0 && h > 0) sum += 60 + Math.min(w, h) * 12
    }
    // The first bumpers of the journey are at the top and the last ones near the flippers.
    sum += Math.abs(b.y - place[i]) * (bumpers.length < 6 ? 0.8 : open ? 0.1 : 0.28)
    if (!open) return
    // Many lines need an open middle, so the bumpers stand round it.
    const dx = (b.x - f.cx) / (f.width * 0.27),
      dy = (b.y - (f.gateLow + f.slingTop) / 2) / ((f.slingTop - f.gateLow) * 0.36)
    sum += Math.max(0, 1 - Math.hypot(dx, dy)) * 420
    sum += Math.max(0, (b.x - f.cx) * -b.side) * 0.6
  })
  // The bumpers fill the table from side to side.
  return sum + Math.abs(bumpers.reduce((v, b) => v + b.x, 0) / bumpers.length - f.cx) * 0.5
}

/** A line that goes through names or over a bumper costs much. `own` are the bumpers at its ends. */
function hidden(
  a: Point,
  b: Point,
  bumpers: readonly Bumper[],
  boxes: readonly Box[],
  own: readonly Bumper[],
  k: number,
) {
  let sum = 0
  bumpers.forEach((u, j) => {
    const cut = inside(a, b, boxes[j], 3)
    if (cut) sum += 45 + cut * 3.2
    if (own.includes(u)) return
    const R = u.r + 13 * k
    if (
      (a[0] < u.x - R && b[0] < u.x - R) ||
      (a[0] > u.x + R && b[0] > u.x + R) ||
      (a[1] < u.y - R && b[1] < u.y - R) ||
      (a[1] > u.y + R && b[1] > u.y + R)
    )
      return
    const deep = R - away([u.x, u.y], a, b)
    if (deep > 0) sum += 50 + deep * 9
  })
  return sum
}

/** The two triangles above the flippers. */
const slingsOf = (f: Field) =>
  [-1, 1].map(
    (s): Box => ({
      x: f.cx + (s < 0 ? -f.slingWide : f.slingWide - 78 * f.k),
      y: f.slingTop,
      width: 78 * f.k,
      height: 110 * f.k,
    }),
  )

/** How bad the path of the ball is: names under the line, short parts, and parts that are hard to follow. */
function pathCost(f: Field, bumpers: readonly Bumper[], boxes: readonly Box[], order: readonly Bumper[]) {
  const { k } = f
  const { points, angles } = hits(f, order)
  let sum = 0
  // The ball has a way that is long enough to see.
  const wish = clamp(430 - 24 * order.length, 170, 320) * k
  const slings = slingsOf(f)
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i],
      b = points[i + 1]
    const long = Math.hypot(a[0] - b[0], a[1] - b[1])
    if (i && i + 2 < points.length) {
      if (long < 90 * k) sum += (90 * k - long) * 3
      if (long < wish) sum += (wish - long) * 0.35
    }
    sum += hidden(a, b, bumpers, boxes, [order[i - 1], order[i]], k)
    for (const s of slings) sum += inside(a, b, s, 6) * 5
    for (let j = i + 2; j + 1 < points.length; j++) if (crosses(a, b, points[j], points[j + 1])) sum += 13
  }
  // A ball that comes back almost on the same line, or that only touches the side, is hard to follow.
  order.forEach((b, i) => {
    const p = points[i + 1]
    for (const q of [points[i], points[i + 2]]) {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1
      const dot = ((q[0] - p[0]) * Math.cos(angles[i]) + (q[1] - p[1]) * Math.sin(angles[i])) / d
      if (dot < 0.22) sum += 30 + (0.22 - dot) * 160
      if (dot > 0.985) sum += (dot - 0.985) * 1600
    }
  })
  return sum
}

/** The way in and the way out, when the lines between the bumpers are joined. */
export function doors(f: Field, first: Bumper, last: Bumper): [Point, Point][] {
  const gate = f.gates.reduce((a, b) => (Math.abs(b - first.x) < Math.abs(a - first.x) ? b : a))
  return [
    [
      [gate, f.gateLow],
      [first.x, first.y],
    ],
    [
      [last.x, last.y],
      [f.cx, f.pivot - 34 * f.k],
    ],
  ]
}

/** How bad the joined lines are. A thick line should be short and cross few others. */
function webCost(
  f: Field,
  bumpers: readonly Bumper[],
  boxes: readonly Box[],
  order: readonly Bumper[],
  ties: readonly Tie[],
) {
  const at = (t: Team) => bumpers.find((b) => b.team === t)!
  const first = order[0],
    last = order[order.length - 1]
  const [enter, leave] = doors(f, first, last)
  const lines = [
    { p: enter[0], q: enter[1], own: [first], times: 1 },
    { p: leave[0], q: leave[1], own: [last], times: 1 },
    ...ties.map((t) => {
      const a = at(t.a),
        b = at(t.b)
      return { p: [a.x, a.y] as Point, q: [b.x, b.y] as Point, own: [a, b], times: t.times }
    }),
  ]
  const slings = slingsOf(f)
  let sum = 0
  lines.forEach((l, i) => {
    // The way in and the way out are thin, so names must not hide them.
    sum += hidden(l.p, l.q, bumpers, boxes, l.own, f.k) * (i < 2 ? 2 : 1)
    sum += Math.hypot(l.p[0] - l.q[0], l.p[1] - l.q[1]) * (i < 2 ? 0.4 : 0.02 * l.times)
    for (const s of slings) sum += inside(l.p, l.q, s, 6) * 5
    for (let j = 0; j < i; j++)
      if (crosses(l.p, l.q, lines[j].p, lines[j].q))
        // A reader must see where the ball comes in and goes out, so these two lines cross no others.
        sum += (j < 2 ? 25 : 5) * Math.sqrt(l.times * lines[j].times)
  })
  return sum
}

/** Find a place for each bumper. It starts from a zigzag and then tries many small changes. */
export function settle(f: Field, start: readonly Bumper[], run: Run): Bumper[] {
  const next = random(run.item.id)
  const team = run.visits.map((v) => v.team)
  const web = joined(run)
  const top = f.gateLow + 60 * f.k,
    low = f.slingTop - 60 * f.k
  const n = start.length
  // The mean place in the journey gives the height that a bumper wants.
  const mean = start.map((b) => {
    const at = team.flatMap((t, i) => (t === b.team ? [i] : []))
    return at.reduce((a, v) => a + v, 0) / at.length
  })
  const rank = mean.map((m, i) => mean.filter((v, j) => v < m || (v === m && j < i)).length)
  const place = rank.map((r) => (n > 1 ? top + ((low - top) * r) / (n - 1) : (top + low) / 2))
  const at = team.map((t) => start.findIndex((b) => b.team === t))
  const cost = (bumpers: readonly Bumper[]) => {
    const boxes = bumpers.map(boxOf)
    const order = at.map((i) => bumpers[i])
    return (
      crowd(f, bumpers, boxes, place, web) +
      (web ? webCost(f, bumpers, boxes, order, run.ties) : pathCost(f, bumpers, boxes, order))
    )
  }
  const search = (flip: number) => {
    let now = start.map((b, i): Bumper => {
      const side = rank[i] % 2 === flip ? -1 : 1
      // With joined lines, the bumpers stand on an oval, so that no line goes over a third bumper.
      const bow = web ? 0.17 + 0.15 * Math.sin(((place[i] - top) / Math.max(1, low - top)) * Math.PI) : 0.2
      return { ...b, x: f.cx + side * (f.right - f.left) * bow, y: place[i], side }
    })
    let value = cost(now)
    let best = now,
      least = value
    const turns = web ? 2700 : Math.round(clamp(60000 / (team.length + 6), 1300, 3000))
    // The first part of the search for joined lines only finds who stands beside whom.
    const swaps = web ? turns / 3 : 0
    for (let i = 0; i < turns; i++) {
      const heat = i < swaps ? 1 - i / swaps : (1 - (i - swaps) / (turns - swaps)) * (web ? 0.7 : 1)
      const trial = now.slice()
      const one = Math.floor(next() * n)
      const b = (trial[one] = { ...now[one] })
      const kind = i < swaps ? 0.2 : next()
      if (kind < 0.12) b.side = -b.side
      else if (kind < 0.24 && n > 1) {
        const two = Math.floor(next() * n)
        const { x, y, side } = now[two]
        if (one !== two) trial[two] = { ...now[two], x: b.x, y: b.y, side: b.side }
        Object.assign(b, { x, y, side })
      } else {
        const far = (12 + 260 * heat * heat) * f.k
        b.x = clamp(b.x + (next() - 0.5) * 2 * far, f.left + b.ring, f.right - b.ring)
        b.y = clamp(b.y + (next() - 0.5) * 2 * far, f.y + b.ring, f.pivot)
      }
      const v = cost(trial)
      if (v < value || next() < Math.exp((value - v) / (0.5 + 70 * heat * heat))) {
        now = trial
        value = v
        if (v < least) {
          least = v
          best = trial
        }
      }
    }
    return { best, least }
  }
  const a = search(0),
    b = search(1)
  return a.least <= b.least ? a.best : b.best
}

/** Free places for the bumpers that the ball does not hit. */
export function spare(
  f: Field,
  used: readonly Bumper[],
  lines: readonly (readonly [Point, Point])[],
  sizes: readonly { width: number; height: number }[],
): (Point | undefined)[] {
  const boxes: Box[] = used.flatMap((b) => [
    { x: b.x - b.ring - 6, y: b.y - b.ring - 6, width: 2 * b.ring + 12, height: 2 * b.ring + 12 },
    boxOf(b),
  ])
  const step = 14 * f.k
  return sizes.map((s) => {
    let best: Point | undefined
    let most = 7 * f.k
    for (let y = f.y + s.height / 2 + step; y < f.pivot; y += step)
      for (let x = f.left + s.width / 2 + 4; x < f.right - s.width / 2; x += step) {
        const b = { x: x - s.width / 2, y: y - s.height / 2, width: s.width, height: s.height }
        const corners: Point[] = [
          [b.x, b.y],
          [b.x + b.width, b.y],
          [b.x, b.y + b.height],
          [b.x + b.width, b.y + b.height],
          [x, b.y],
        ]
        if (corners.some((p) => outside(f, p[0], p[1]) > 0)) continue
        let room = 60 * f.k
        for (const o of boxes) {
          const dx = Math.max(o.x - b.x - b.width, b.x - o.x - o.width),
            dy = Math.max(o.y - b.y - b.height, b.y - o.y - o.height)
          room = Math.min(room, Math.max(dx, dy))
          if (room <= most) break
        }
        if (room <= most) continue
        if (lines.some(([p, q]) => inside(p, q, b, 10 * f.k))) continue
        if (room > most) {
          most = room
          best = [x, y]
        }
      }
    if (best)
      boxes.push({
        x: best[0] - s.width / 2,
        y: best[1] - s.height / 2,
        width: s.width,
        height: s.height,
      })
    return best
  })
}

/**
 * A place on each line for its number, away from names, bumpers, other numbers and other lines.
 * Only the first `count` lines have a number.
 */
export function tokens(
  lines: readonly (readonly [Point, Point])[],
  count: number,
  bumpers: readonly Bumper[],
  r: number,
): Point[] {
  const boxes = bumpers.map(boxOf)
  const out: Point[] = []
  for (let i = 0; i < count; i++) {
    const [a, b] = lines[i]
    let best: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    let least = Infinity
    for (let q = 0; q < 15; q++) {
      const t = 0.5 + (q % 2 ? 1 : -1) * Math.ceil(q / 2) * 0.05
      const p: Point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
      let bad = Math.abs(t - 0.5) * 6
      for (const o of out) bad += Math.max(0, 2 * r + 5 - Math.hypot(o[0] - p[0], o[1] - p[1])) * 3
      for (const u of bumpers) bad += Math.max(0, u.ring + r + 2 - Math.hypot(u.x - p[0], u.y - p[1])) * 1.5
      for (const o of boxes)
        if (p[0] > o.x - r && p[0] < o.x + o.width + r && p[1] > o.y - r && p[1] < o.y + o.height + r)
          bad += 30
      // A number must not hide another line.
      lines.forEach(([c, d], j) => {
        if (j !== i) bad += Math.max(0, r + 3 - away(p, c, d)) * 1.2
      })
      if (bad < least) {
        least = bad
        best = p
      }
    }
    out.push(best)
  }
  return out
}
