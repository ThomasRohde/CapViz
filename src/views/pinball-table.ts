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
  return {
    item,
    visits,
    steps: steps.length,
    changes: Math.max(0, visits.length - 1),
    teams: [...new Set(visits.map((v) => v.team))],
    back: visits.slice(1).map((v, k) => visits.slice(0, k + 1).some((o) => o.team === v.team)),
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
  x: number
  y: number
  /** The side of the names: -1 is left, 1 is right. */
  side: number
}

const boxOf = (b: Bumper): Box => ({
  x: b.side > 0 ? b.x + b.ring - 6 : b.x - b.ring + 6 - b.wide,
  y: b.y - b.tall / 2,
  width: b.wide,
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

/** How bad a set of places is. Names under the line of the ball and parts that touch cost the most. */
function cost(f: Field, bumpers: readonly Bumper[], order: readonly Bumper[], place: readonly number[]) {
  let sum = 0
  const boxes = bumpers.map(boxOf)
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
    sum += Math.abs(b.y - place[i]) * (bumpers.length < 6 ? 0.8 : 0.28)
  })
  const { points, angles } = hits(f, order)
  // The bumpers fill the table from side to side, and the ball has a way that is long enough to see.
  sum += Math.abs(bumpers.reduce((v, b) => v + b.x, 0) / bumpers.length - f.cx) * 0.5
  const wish = clamp(430 - 24 * order.length, 170, 320) * k
  const busy = order.length > 16
  if (busy)
    // Many lines need an open middle, so the bumpers stand round it.
    for (const b of bumpers) {
      const dx = (b.x - f.cx) / (f.width * 0.27),
        dy = (b.y - (f.gateLow + f.slingTop) / 2) / ((f.slingTop - f.gateLow) * 0.36)
      sum += Math.max(0, 1 - Math.hypot(dx, dy)) * 420
      sum += Math.max(0, (b.x - f.cx) * -b.side) * 0.6
    }
  const slings: Box[] = [-1, 1].map((s) => ({
    x: f.cx + (s < 0 ? -f.slingWide : f.slingWide - 78 * k),
    y: f.slingTop,
    width: 78 * k,
    height: 110 * k,
  }))
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i],
      b = points[i + 1]
    const long = Math.hypot(a[0] - b[0], a[1] - b[1])
    if (i && i + 2 < points.length) {
      if (long < 90 * k) sum += (90 * k - long) * 3
      if (long < wish) sum += (wish - long) * 0.35
    }
    bumpers.forEach((u, j) => {
      const cut = inside(a, b, boxes[j], 3)
      if (cut) sum += 45 + cut * 3.2
      if (u === order[i - 1] || u === order[i]) return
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
    for (const s of slings) sum += inside(a, b, s, 6) * 5
    if (points.length < 24)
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

/** Find a place for each bumper. It starts from a zigzag and then tries many small changes. */
export function settle(f: Field, start: readonly Bumper[], team: readonly Team[], seed: string): Bumper[] {
  const next = random(seed)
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
  const busy = team.length > 16
  const run = (flip: number) => {
    let now = start.map((b, i): Bumper => {
      const side = rank[i] % 2 === flip ? -1 : 1
      return { ...b, x: f.cx + side * (f.right - f.left) * (busy ? 0.3 : 0.2), y: place[i], side }
    })
    let value = cost(
      f,
      now,
      at.map((i) => now[i]),
      place,
    )
    let best = now,
      least = value
    const turns = Math.round(clamp(60000 / (team.length + 6), 1300, 3000))
    for (let i = 0; i < turns; i++) {
      const heat = 1 - i / turns
      const trial = now.slice()
      const one = Math.floor(next() * n)
      const b = (trial[one] = { ...now[one] })
      const kind = next()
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
      const v = cost(
        f,
        trial,
        at.map((j) => trial[j]),
        place,
      )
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
  const a = run(0),
    b = run(1)
  return a.least <= b.least ? a.best : b.best
}

/** Free places for the bumpers that the ball does not hit. */
export function spare(
  f: Field,
  used: readonly Bumper[],
  lines: readonly Point[],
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
        for (let i = 0; i + 1 < lines.length && room > most; i++)
          if (inside(lines[i], lines[i + 1], b, 10 * f.k)) room = 0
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

/** A place on each line for its number, away from names, bumpers and other numbers. */
export function tokens(points: readonly Point[], bumpers: readonly Bumper[], r: number): Point[] {
  const boxes = bumpers.map(boxOf)
  const out: Point[] = []
  for (let i = 1; i + 2 < points.length; i++) {
    const a = points[i],
      b = points[i + 1]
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
      // A number must not hide the line of another change.
      for (let j = 0; j + 1 < points.length; j++)
        if (j !== i) bad += Math.max(0, r + 3 - away(p, points[j], points[j + 1])) * 1.2
      if (bad < least) {
        least = bad
        best = p
      }
    }
    out.push(best)
  }
  return out
}
