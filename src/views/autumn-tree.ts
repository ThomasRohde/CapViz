import type { Node } from '../model/types.js'
import { n } from '../scene/node.js'
import { area, clamp, random, range, signedArea, sum } from '../scene/geometry.js'
import type { Point, Polygon } from '../scene/geometry.js'

/** One capability as a leaf, before it has a place. */
export interface Bud {
  node: Node
  /** What the leaf weighs in the branches that carry it. */
  weight: number
  /** The radius of the circle that the leaf and its name need. */
  room: number
}

export interface Crown {
  /** The point where the first branches leave the trunk. */
  fork: Point
  /** The reach to the sides and to the top. */
  wide: number
  high: number
  /** The lowest branches point this far below the horizon, in radians. */
  droop: number
}

const up = -Math.PI / 2
const core = 0.2

/** The reach of the crown in one direction. A few soft waves make it a tree and not an ellipse. */
export function reach(c: Crown, angle: number) {
  const x = Math.cos(angle) / c.wide,
    y = Math.sin(angle) / c.high
  const wave =
    0.035 * Math.sin(3 * angle + 0.6) + 0.028 * Math.sin(7 * angle + 2) + 0.012 * Math.sin(13 * angle)
  return (1 / Math.hypot(x, y)) * (0.965 + wave)
}

/**
 * The angles of the crown in steps of equal area, so that a domain with more money gets a wider part.
 * `at(0)` is the lowest branch at the left and `at(1)` the lowest one at the right.
 */
export function sweep(c: Crown) {
  const from = -Math.PI - c.droop,
    to = c.droop
  const steps = 240
  const total = [0]
  for (let i = 0; i < steps; i++) {
    const a = from + ((i + 0.5) / steps) * (to - from)
    total.push(total[i] + (reach(c, a) ** 2 * (1 - core * core) * (to - from)) / steps / 2)
  }
  const all = total[steps]
  return {
    area: all,
    at(part: number) {
      const goal = clamp(part, 0, 1) * all
      let i = 0
      while (i < steps - 1 && total[i + 1] < goal) i++
      return from + ((i + (goal - total[i]) / (total[i + 1] - total[i])) / steps) * (to - from)
    },
  }
}

export interface Sector {
  domain: Node
  from: number
  to: number
}

/**
 * Give each leaf a place in the part of the crown that its domain has. The leaves start on the branch
 * of their group. Then they push each other away until all of them have room.
 */
export function spread(c: Crown, buds: readonly Bud[], domains: readonly Node[], gap: number) {
  const angles = sweep(c)
  const of = new Map(buds.map((b, i) => [b.node, i]))
  const need = (nodes: readonly Node[]) => sum(nodes.map((l) => buds[of.get(l)!].room ** 2))
  const all = need(buds.map((b) => b.node))
  const places: Point[] = buds.map(() => [0, 0])
  const sectors: Sector[] = []
  const sector: Sector[] = []
  let used = 0
  for (const d of domains) {
    const share = need(d.leaves) / all
    const s = { domain: d, from: angles.at(used), to: angles.at(used + share) }
    sectors.push(s)
    let inside = used
    for (const q of [...new Set(d.leaves.map((l) => l.group))]) {
      const part = need(q.leaves) / all
      const next = random(q.id)
      const order = [...q.leaves].sort((a, b) => buds[of.get(a)!].room - buds[of.get(b)!].room)
      order.forEach((l, i) => {
        const a = angles.at(inside + part * (0.5 + 0.7 * (((i * 0.618 + next() * 0.2) % 1) - 0.5)))
        const r = reach(c, a) * Math.sqrt(core + (1 - core) * ((i + 0.5) / order.length))
        places[of.get(l)!] = [Math.cos(a) * r, Math.sin(a) * r]
      })
      inside += part
    }
    for (const l of d.leaves) sector[of.get(l)!] = s
    used += share
  }
  const groups = [...new Set(buds.map((b) => b.node.group))].map((q) => q.leaves.map((l) => of.get(l)!))
  const many = buds.length > 400
  const rounds = many ? 60 : buds.length > 160 ? 110 : 320
  /** Two leaves that are too near push each other away. */
  const push = (i: number, j: number) => {
    const dx = places[j][0] - places[i][0],
      dy = places[j][1] - places[i][1]
    const least = buds[i].room + buds[j].room + gap
    if (Math.abs(dx) >= least || Math.abs(dy) >= least) return
    const far = Math.hypot(dx, dy) || 0.01
    if (far >= least) return
    const force = ((least - far) / far) * 0.5
    const share = buds[j].room ** 2 / (buds[i].room ** 2 + buds[j].room ** 2)
    places[i][0] -= dx * force * share * 1.4
    places[i][1] -= dy * force * share * 1.4
    places[j][0] += dx * force * (1 - share) * 1.4
    places[j][1] += dy * force * (1 - share) * 1.4
  }
  for (let round = 0; round < rounds; round++) {
    const late = round / rounds
    // The leaves of one group stay together.
    for (const q of groups) {
      const x = sum(q.map((i) => places[i][0])) / q.length,
        y = sum(q.map((i) => places[i][1])) / q.length
      for (const i of q) {
        places[i][0] += (x - places[i][0]) * 0.012 * (1 - late)
        places[i][1] += (y - places[i][1]) * 0.012 * (1 - late)
      }
    }
    if (many) {
      // From left to right. Each leaf looks at the smaller leaves near it, so no pair comes two times.
      const row = places.map((p, i) => ({ i, x: p[0] })).sort((a, b) => a.x - b.x || a.i - b.i)
      const at: number[] = []
      row.forEach(({ i }, k) => (at[i] = k))
      const look = (i: number, side: 1 | -1) => {
        const far = 2 * buds[i].room + gap
        const from = row[at[i]].x
        for (let k = at[i] + side; row[k] && Math.abs(row[k].x - from) < far; k += side) {
          const j = row[k].i
          if (buds[j].room < buds[i].room || (buds[j].room === buds[i].room && side > 0)) push(i, j)
        }
      }
      buds.forEach((_, i) => {
        look(i, 1)
        look(i, -1)
      })
    } else for (let i = 0; i < buds.length; i++) for (let j = i + 1; j < buds.length; j++) push(i, j)
    for (let i = 0; i < buds.length; i++) places[i] = hold(c, places[i], buds[i].room, sector[i])
  }
  return { places: places.map(([x, y]): Point => [c.fork[0] + x, c.fork[1] + y]), sectors }
}

/** Keep a circle in the crown and in the part of its domain. */
function hold(c: Crown, [x, y]: Point, r: number, s: Sector): Point {
  let far = Math.hypot(x, y)
  let a = Math.atan2(y, x)
  // Angles go from the left over the top to the right without a jump.
  if (a > Math.PI / 2) a -= 2 * Math.PI
  const side = Math.asin(clamp((r * 0.9) / Math.max(far, 1), 0, 1))
  const from = s.from + side,
    to = s.to - side
  a = from < to ? clamp(a, from, to) : (s.from + s.to) / 2
  const most = reach(c, a)
  far = clamp(far, Math.min(most * core + r, most - r), most - r)
  return [Math.cos(a) * far, Math.sin(a) * far]
}

/** A branch as one curve with four control points and a width at each end. */
export type Curve = [Point, Point, Point, Point]

export const along = ([a, b, c, d]: Curve, t: number): Point => {
  const s = 1 - t
  const f = (i: 0 | 1) => s * s * s * a[i] + 3 * s * s * t * b[i] + 3 * s * t * t * c[i] + t * t * t * d[i]
  return [f(0), f(1)]
}
export const heading = ([a, b, c, d]: Curve, t: number): Point => {
  const s = 1 - t
  const f = (i: 0 | 1) => 3 * s * s * (b[i] - a[i]) + 6 * s * t * (c[i] - b[i]) + 3 * t * t * (d[i] - c[i])
  return unit([f(0), f(1)])
}
export const unit = ([x, y]: Point): Point => {
  const l = Math.hypot(x, y) || 1
  return [x / l, y / l]
}
export const blend = (a: Point, b: Point, t: number): Point =>
  unit([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])

/** A curve from one point to another that starts and ends in a given direction. */
export function bend(from: Point, out: Point, to: Point, into: Point, tension = 0.38): Curve {
  const far = Math.hypot(to[0] - from[0], to[1] - from[1]) * tension
  return [
    from,
    [from[0] + out[0] * far, from[1] + out[1] * far],
    [to[0] - into[0] * far, to[1] - into[1] * far],
    to,
  ]
}

/** The outline of a curve with a width that changes. `left` and `right` are parts of the width. */
export function ribbon(
  curve: Curve,
  width: (t: number) => number,
  steps: number,
  left: (turn: Point) => number = () => 0.5,
  right: (turn: Point) => number = () => 0.5,
) {
  const a: Polygon = [],
    b: Polygon = []
  for (const i of range(steps + 1)) {
    const t = i / steps
    const [x, y] = along(curve, t)
    const h = heading(curve, t)
    const w = width(t)
    const l = w * left(h),
      r = w * right(h)
    a.push([x + h[1] * l, y - h[0] * l])
    b.push([x - h[1] * r, y + h[0] * r])
  }
  const p = [...a, ...b.reverse()]
  // All outlines go round the same way, so that two of them make no hole where they meet.
  return signedArea(p) < 0 ? p.reverse() : p
}

/** How much of each side is dark when the light comes from the left and from above. */
const dark = ([x, y]: Point) => clamp((0.8 * x - 0.6 * y) * 1.7, -1, 1) * 0.62
/** The dark side of a branch. It changes from right to left where the branch turns over. */
export const shaded = (j: Joint, steps: number) =>
  [
    ribbon(j.curve, j.width, steps, (h) => Math.max(0, dark(h)) - 0.5),
    ribbon(j.curve, j.width, steps, undefined, (h) => Math.max(0, -dark(h)) - 0.5),
  ].filter((p) => area(p) > 1)

/** The same outline with soft sides. The corners at the two ends stay. */
export function soft(p: Polygon) {
  const at = (q: Point) => n(q[0]) + ' ' + n(q[1])
  const half = p.length / 2
  const side = (q: Polygon) =>
    q
      .slice(1, -1)
      .map((v, i) => {
        const w = q[i + 2]
        return 'Q' + at(v) + ' ' + (i === q.length - 3 ? at(w) : at([(v[0] + w[0]) / 2, (v[1] + w[1]) / 2]))
      })
      .join('')
  return 'M' + at(p[0]) + side(p.slice(0, half)) + 'L' + at(p[half]) + side(p.slice(half)) + 'Z'
}

/** Half of a leaf from the stem at 0 to the tip at 1: a broad leaf with a thin tip. */
const half: Curve[] = [
  [
    [0, 0],
    [0.03, 0.3],
    [0.26, 0.475],
    [0.48, 0.4],
  ],
  [
    [0.48, 0.4],
    [0.7, 0.325],
    [0.8, 0.07],
    [1, 0],
  ],
]
/** The area of a leaf that is one unit long. */
export const leafArea = 2 * area([...half.flatMap((k) => range(24).map((i) => along(k, i / 24))), [1, 0]])

/** A leaf with its stem at `base`, its tip in the direction `turn`, and a small curve to one side. */
export function leaf(base: Point, turn: number, long: number, curl: number) {
  const cos = Math.cos(turn) * long,
    sin = Math.sin(turn) * long
  const at = ([x, y]: Point): Point => {
    const v = y + curl * Math.sin(Math.PI * x)
    return [base[0] + x * cos - v * sin, base[1] + x * sin + v * cos]
  }
  const say = (p: Point) => at(p).map(n).join(' ')
  const upper = half.map((k) => 'C' + k.slice(1).map(say).join(' ')).join('')
  const mirror = ([x, y]: Point): Point => [x, -y]
  const lower = [...half]
    .reverse()
    .map((k) => 'C' + [k[2], k[1], k[0]].map((p) => say(mirror(p))).join(' '))
    .join('')
  const rib = range(9).map((i) =>
    at([i / 8, 0])
      .map(n)
      .join(' '),
  )
  const vein = (x: number, side: number) => {
    const a = at([x, 0]),
      b = at([x + 0.2, side * (0.33 - 1.1 * Math.max(0, x - 0.3) * 0.55)])
    const m = at([x + 0.12, side * 0.1])
    return 'M' + a.map(n).join(' ') + 'Q' + m.map(n).join(' ') + ' ' + b.map(n).join(' ')
  }
  return {
    outline: 'M' + say([0, 0]) + upper + lower + 'Z',
    /** The side that is away from the light, for a second tone. */
    side:
      Math.cos(turn) * 0.8 > Math.sin(turn) * 0.6
        ? 'M' + say([0, 0]) + upper + 'L' + [...rib].reverse().join('L') + 'Z'
        : 'M' + say([1, 0]) + lower + 'L' + rib.join('L') + 'Z',
    rib: 'M' + rib.slice(0, 8).join('L'),
    veins: [0.16, 0.34, 0.52].flatMap((x) => [vein(x, 1), vein(x, -1)]).join(''),
    points: [
      ...half.flatMap((k) => range(8).map((i) => at(along(k, i / 8)))),
      at([1, 0]),
      ...[...half].reverse().flatMap((k) => range(8).map((i) => at(mirror(along(k, 1 - i / 8))))),
    ] as Polygon,
    middle: at([0.46, 0]),
  }
}

export interface Joint {
  curve: Curve
  width: (t: number) => number
  /** 0 for a limb of a domain, 1 for a group, 2 for a leaf. */
  level: number
}
export interface Hung {
  /** Where the leaf starts, and the direction of its tip. */
  base: Point
  turn: number
  /** The end of the twig, which stays when the leaf falls. */
  tip: Point
}

export interface Wood {
  trunk: Joint
  joints: Joint[]
  /** Where each leaf hangs, in the order of the buds. */
  hung: Hung[]
  /** The width of the trunk. */
  base: number
}

/** What the wood needs to know about each leaf. */
export interface Load {
  node: Node
  weight: number
  /** The middle and the length of the leaf. */
  middle: Point
  long: number
  /** How much the leaf hangs down, from 0 to 1. */
  lean: number
}

const toward = (a: Point, b: Point) => unit([b[0] - a[0], b[1] - a[1]])
const gap = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1])

/**
 * The wood. The trunk gives a limb to each domain, a limb gives a branch to each group, and a branch
 * gives a twig to each leaf. The section of each part is the sum of what it carries, so the width is
 * the square root of the sum: this is the rule that Leonardo da Vinci saw in trees.
 */
export function wood(
  c: Crown,
  foot: number,
  loads: readonly Load[],
  sectors: readonly Sector[],
  thick: number,
): Wood {
  const of = new Map(loads.map((l) => [l.node, l]))
  const weigh = (list: readonly Load[]) => sum(list.map((l) => l.weight))
  const width = (v: number) => thick * Math.sqrt(Math.max(0, v))
  const joints: Joint[] = []
  const hung = new Map<Load, Hung>()

  /** Turn a leaf away from its branch and a little down, and give the end of its twig. */
  const hang = (l: Load, from: Point, along: Point) => {
    const turn = blend(blend(toward(from, l.middle), along, 0.2), [0, 1], l.lean)
    const back = (v: number): Point => [l.middle[0] - turn[0] * v, l.middle[1] - turn[1] * v]
    const tip = back(l.long * 0.47 + Math.min(9, l.long * 0.16))
    hung.set(l, { base: back(l.long * 0.47), turn: Math.atan2(turn[1], turn[0]), tip })
    return { tip, turn }
  }
  /** A branch from a point to a leaf. */
  const reachFor = (l: Load, from: Point, out: Point, tension: number) => {
    const { tip, turn } = hang(l, from, out)
    return bend(from, out, tip, turn, tension)
  }
  const twig = (l: Load, branch: Curve, u: number) => {
    const from = along(branch, u),
      go = heading(branch, u)
    const w = Math.min(width(l.weight) * 0.8, 9)
    // A twig is never wide against its leaf, so that many small leaves do not become brown.
    const thin = clamp(l.long * 0.07, 0.5, 1.5)
    joints.push({
      curve: reachFor(l, from, blend(go, toward(from, l.middle), 0.45), 0.36),
      level: 2,
      width: (t) => Math.max(thin, w * (1 - 0.78 * t)),
    })
  }
  const farthest = (list: readonly Load[], from: Point) =>
    list.reduce((x, y) => (gap(from, y.middle) > gap(from, x.middle) ? y : x))

  /** The branch of a group goes to its last leaf. The other leaves are at its sides. */
  const branch = (list: readonly Load[], limb: Curve, at: number) => {
    const from = along(limb, at)
    const end = farthest(list, from)
    const curve = reachFor(end, from, blend(heading(limb, at), toward(from, end.middle), 0.5), 0.36)
    const long = Math.max(40, gap(from, end.middle))
    const sides = list
      .filter((l) => l !== end)
      .map((l) => {
        const steps = range(12).map((i) => i / 14)
        const far = steps.map((t) => gap(along(curve, t), l.middle))
        const near = Math.min(...far)
        return { l, u: clamp(steps[far.indexOf(near)] - near / long / 2.2, 0.12, 0.8) }
      })
    const all = weigh(list)
    joints.push({
      curve,
      level: 1,
      width: (t) =>
        Math.max(1.6, width(all - weigh(sides.filter((s) => s.u < t).map((s) => s.l))) * (1 - 0.72 * t)),
    })
    for (const s of sides) twig(s.l, curve, s.u)
  }

  /** The limb of a domain goes to the group that is farthest away. */
  const limbOf = (s: Sector, start: Point, out: Point) => {
    const all = s.domain.leaves.map((l) => of.get(l)!)
    const middle = (list: readonly Load[]): Point => [
      sum(list.map((l) => l.middle[0])) / list.length,
      sum(list.map((l) => l.middle[1])) / list.length,
    ]
    const groups = [...new Set(s.domain.leaves.map((l) => l.group))]
      .map((q) => q.leaves.map((l) => of.get(l)!))
      .sort((a, b) => gap(start, middle(b)) - gap(start, middle(a)))
    const end = farthest(groups[0], start)
    const long = gap(start, end.middle)
    const curve = reachFor(end, start, out, 0.4)
    const parts = groups.slice(1).map((list) => ({
      list,
      at: clamp((gap(start, middle(list)) / long) * 0.62, 0.2, 0.72),
    }))
    joints.push({
      curve,
      level: 0,
      width: (t) => {
        const w = width(weigh(all) - sum(parts.filter((p) => p.at < t).map((p) => weigh(p.list))))
        return Math.max(1.6, w * (t < 0.55 ? 1.04 - 0.1 * t : 0.985 - 1.95 * (t - 0.55)))
      },
    })
    for (const p of parts) branch(p.list, curve, p.at)
    for (const l of groups[0])
      if (l !== end)
        twig(l, curve, clamp(1 - (gap(l.middle, end.middle) / Math.max(60, long)) * 1.1, 0.5, 0.88))
  }

  const [x, y] = c.fork
  const crown = Math.min(c.high, c.wide)
  const top = crown * 0.17
  const leader: Curve = [
    [x - crown * 0.02, foot],
    [x - crown * 0.02, foot + (y - foot) * 0.5],
    [x + crown * 0.05, y + (foot - y) * 0.15],
    [x, y - top],
  ]
  // The part of the trunk below the first limb.
  const bare = (foot - y) / (foot - y + top)
  const total = weigh(loads)
  // The flat limbs leave the trunk first, and the steep ones at its top.
  const flat = (s: Sector) => Math.abs((s.from + s.to) / 2 - up)
  const order = [...sectors].sort((a, b) => flat(b) - flat(a))
  const steps: { at: number; left: number }[] = []
  let left = total
  order.forEach((s, i) => {
    const last = i === order.length - 1
    const at = last ? 1 : bare + ((1 - bare) * i) / (order.length - 1)
    steps.push({ at, left })
    left -= weigh(s.domain.leaves.map((l) => of.get(l)!))
    const middle = (s.from + s.to) / 2
    const aim: Point = [Math.cos(middle), Math.sin(middle)]
    // The last limb goes on in the direction of the trunk.
    limbOf(s, along(leader, at), last ? heading(leader, 1) : blend(heading(leader, at), aim, 0.62))
  })
  return {
    joints,
    hung: loads.map((l) => hung.get(l)!),
    base: width(total),
    trunk: {
      curve: leader,
      level: -1,
      width: (t) => {
        // The load goes down at each limb. Between two limbs the trunk becomes slowly thinner.
        const i = Math.max(0, steps.filter((s) => s.at <= t).length - 1)
        const [a, b] = [steps[i], steps[i + 1] ?? steps[i]]
        const part = b.at > a.at ? clamp((t - a.at) / (b.at - a.at), 0, 1) : 0
        return width(a.left + (b.left - a.left) * part) * (1 + 1.5 * Math.max(0, 1 - t / 0.3) ** 3)
      },
    },
  }
}
