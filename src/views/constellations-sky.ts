import { clamp, random, range } from '../scene/geometry.js'
import type { Box, Point, Polygon } from '../scene/geometry.js'

/** One star to place. `width` and `height` are the space for its name, or zero without a name. */
export interface Star {
  /** The size of the star, with its ring when it has one. */
  radius: number
  /** The distance from the middle to the name: the radius, or the length of the rays. */
  reach: number
  width: number
  height: number
  /** How much a line through the name disturbs. */
  weight: number
}
export interface Line {
  a: number
  b: number
  /** The length that suits the tie, as a part of the usual length. */
  length: number
  /** A line that the figure can lose, because its stars are also joined by others. */
  spare?: boolean
}
export interface Placed {
  x: number
  y: number
  label?: Box
  /** Where the text starts: `start`, `middle` or `end`. */
  anchor: 'start' | 'middle' | 'end'
  /** True when a line goes behind the name, because no other place is free. */
  struck?: boolean
}

/** The sides of a star where its name can stand, and how much we like each one less than the right. */
const sides = [
  { x: 1, y: 0, cost: 0 },
  { x: -1, y: 0, cost: 0.08 },
  { x: 0, y: 1, cost: 0.12 },
  { x: 0, y: -1, cost: 0.12 },
  { x: 0.72, y: 0.72, cost: 0.35 },
  { x: 0.72, y: -0.72, cost: 0.35 },
  { x: -0.72, y: 0.72, cost: 0.35 },
  { x: -0.72, y: -0.72, cost: 0.35 },
]

/** The distance from a star to its name. Between two rays, a name can stand nearer to the star. */
const offset = (side: (typeof sides)[number], radius: number, reach: number) =>
  side.x && side.y ? radius + 4 : reach + 4

/** The places round a star where a name of this size can stand, with the best one first. */
export const seats = (
  x: number,
  y: number,
  radius: number,
  reach: number,
  { width, height }: { width: number; height: number },
) =>
  sides.map((s): { label: Box; anchor: Placed['anchor'] } => {
    const r = offset(s, radius, reach)
    return {
      label: {
        x: x + r * s.x - (s.x === 0 ? width / 2 : s.x < 0 ? width : 0),
        y: y + r * s.y - (s.y === 0 ? height / 2 : s.y < 0 ? height : 0),
        width,
        height,
      },
      anchor: s.x > 0 ? 'start' : s.x < 0 ? 'end' : 'middle',
    }
  })

/** Tell if the line from `a` to `b` goes through the box, or comes nearer than `gap`. */
export function crosses(box: Box, a: Point, b: Point, gap: number) {
  let lo = 0,
    hi = 1
  for (const [from, move, low, high] of [
    [a[0], b[0] - a[0], box.x - gap, box.x + box.width + gap],
    [a[1], b[1] - a[1], box.y - gap, box.y + box.height + gap],
  ]) {
    if (Math.abs(move) < 1e-9) {
      if (from < low || from > high) return false
      continue
    }
    const [u, v] = [(low - from) / move, (high - from) / move]
    lo = Math.max(lo, Math.min(u, v))
    hi = Math.min(hi, Math.max(u, v))
  }
  return hi > lo
}

const turn = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) =>
  (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)

/**
 * Put the stars of one constellation in its part of the sky, with their names. This is simulated
 * annealing: a star moves a little, and a move stays when the picture gets better. A good picture has
 * lines that do not cross, names that touch nothing, and stars that use the full space. The result
 * also has the lines to draw, because a spare line that crosses something goes away.
 */
export function placeStars(
  sky: Polygon,
  stars: readonly Star[],
  lines: readonly Line[],
  seed: string,
  rounds: number,
): { stars: Placed[]; lines: number[] } {
  const n = stars.length
  const chance = random(seed)
  const cx = sky.reduce((a, p) => a + p[0], 0) / sky.length,
    cy = sky.reduce((a, p) => a + p[1], 0) / sky.length
  let size = 0
  // The borders as half planes. The inside is negative.
  const planes = sky.map((p, i) => {
    const q = sky[(i + 1) % sky.length]
    size += (p[0] * q[1] - q[0] * p[1]) / 2
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1
    const a = (q[1] - p[1]) / l,
      b = -(q[0] - p[0]) / l
    const c = a * p[0] + b * p[1]
    const flip = a * cx + b * cy > c ? -1 : 1
    return { a: a * flip, b: b * flip, c: c * flip }
  })
  size = Math.abs(size)
  const pitch = Math.sqrt(size / n)
  const usual = Math.min(pitch * 0.92, 320)
  const near = Math.min(pitch * 0.6, 70)
  const spread = Math.sqrt(size) * 0.36
  const xs = new Float64Array(n),
    ys = new Float64Array(n),
    side = new Uint8Array(n)
  const named = Uint8Array.from(stars, (s) => (s.width > 0 ? 1 : 0)),
    reach = Float64Array.from(stars, (s) => s.reach),
    radius = Float64Array.from(stars, (s) => s.radius),
    weight = Float64Array.from(stars, (s) => s.weight)
  const from = Uint16Array.from(lines, (l) => l.a),
    to = Uint16Array.from(lines, (l) => l.b),
    wish = Float64Array.from(lines, (l) => l.length)
  // The box of each name: left, top, right, bottom.
  const x0 = new Float64Array(n),
    y0 = new Float64Array(n),
    x1 = new Float64Array(n),
    y1 = new Float64Array(n)
  // The box of each line: most pairs are far from each other, and their boxes tell it at once.
  const count = lines.length
  const left = new Float64Array(count),
    top = new Float64Array(count),
    right = new Float64Array(count),
    bottom = new Float64Array(count)
  const own = range(n).map((i) =>
    Uint16Array.from(range(count).filter((k) => from[k] === i || to[k] === i)),
  )
  const joined = Uint8Array.from(range(count * count), (q) => {
    const [k, m] = [Math.floor(q / count), q % count]
    return Number(from[k] === from[m] || from[k] === to[m] || to[k] === from[m] || to[k] === to[m])
  })
  const set = (i: number, x: number, y: number, s: number) => {
    xs[i] = x
    ys[i] = y
    side[i] = s
    const { width, height } = stars[i]
    const { x: sx, y: sy } = sides[s]
    const r = offset(sides[s], radius[i], reach[i])
    x0[i] = sx === 0 ? x - width / 2 : sx > 0 ? x + r * sx : x + r * sx - width
    y0[i] = sy === 0 ? y - height / 2 : sy > 0 ? y + r * sy : y + r * sy - height
    x1[i] = x0[i] + width
    y1[i] = y0[i] + height
    for (const k of own[i]) {
      const a = from[k],
        b = to[k]
      left[k] = Math.min(xs[a], xs[b])
      right[k] = Math.max(xs[a], xs[b])
      top[k] = Math.min(ys[a], ys[b])
      bottom[k] = Math.max(ys[a], ys[b])
    }
  }
  /**
   * The start is a tree round the strongest star: each branch gets a part of the full turn, so that no
   * two lines cross.
   */
  const open = () => {
    const next = range(n).map((i) => Array.from(own[i], (k) => (from[k] === i ? to[k] : from[k])))
    const depth = new Array<number>(n).fill(-1)
    const below: number[][] = range(n).map(() => [])
    const queue = [0]
    depth[0] = 0
    for (const i of queue)
      for (const j of next[i])
        if (depth[j] < 0) {
          depth[j] = depth[i] + 1
          below[i].push(j)
          queue.push(j)
        }
    const ends = (i: number): number => (below[i].length ? below[i].reduce((a, j) => a + ends(j), 0) : 1)
    const deep = Math.max(1, ...depth)
    const wide = Math.max(...sky.map((p) => Math.abs(p[0] - cx))) * 0.72,
      high = Math.max(...sky.map((p) => Math.abs(p[1] - cy))) * 0.72
    const lay = (i: number, a: number, b: number) => {
      const r = n > 1 ? Math.max(0, depth[i]) / deep : 0,
        m = (a + b) / 2
      set(i, cx + Math.cos(m) * r * wide, cy + Math.sin(m) * r * high, Math.cos(m) < 0 ? 1 : 0)
      const all = ends(i)
      for (const j of below[i]) {
        const to = a + ((b - a) * ends(j)) / all
        lay(j, a, to)
        a = to
      }
    }
    const first = chance() * 2 * Math.PI
    lay(0, first, first + 2 * Math.PI)
  }

  const outside = (i: number) => {
    let e = 0
    const inner = reach[i] + 13
    for (let p = 0; p < planes.length; p++) {
      const { a, b, c } = planes[p]
      const d = a * xs[i] + b * ys[i] - c + inner
      if (d > 0) e += 1 + d * d * 0.02
      if (!named[i]) continue
      const far = a * (a > 0 ? x1[i] : x0[i]) + b * (b > 0 ? y1[i] : y0[i]) - c + 14
      if (far > 0) e += 1 + far * far * 0.02
    }
    return e
  }
  /** A star on the name of another star. */
  const covers = (i: number, j: number) => {
    const d = reach[j] + 14
    const x = xs[j],
      y = ys[j]
    if (x < x0[i] - d || x > x1[i] + d || y < y0[i] - d || y > y1[i] + d) return 0
    const dx = x < x0[i] ? x0[i] - x : x > x1[i] ? x - x1[i] : 0,
      dy = y < y0[i] ? y0[i] - y : y > y1[i] ? y - y1[i] : 0
    const f = dx * dx + dy * dy
    if (f >= d * d) return 0
    // A name near a wrong star misleads. A name on it is worse.
    const deep = d - Math.sqrt(f)
    return deep > 10 ? 2.5 + (deep - 10) * 0.3 : deep * 0.14
  }
  /** A line too close to a star. */
  const passes = (j: number, k: number) => {
    if (xs[j] < left[k] - 22 || xs[j] > right[k] + 22) return 0
    if (ys[j] < top[k] - 22 || ys[j] > bottom[k] + 22) return 0
    const ax = xs[from[k]],
      ay = ys[from[k]]
    const dx = xs[to[k]] - ax,
      dy = ys[to[k]] - ay
    const px = xs[j] - ax,
      py = ys[j] - ay
    const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1)))
    const u = px - t * dx,
      v = py - t * dy
    const d = u * u + v * v
    return d < 484 ? 0.6 + (22 - Math.sqrt(d)) * 0.26 : 0
  }
  /** A line through a name. */
  const strikes = (j: number, k: number) => {
    const l = x0[j] - 2,
      t = y0[j] - 1,
      r = x1[j] + 2,
      b = y1[j] + 1
    if (right[k] < l || left[k] > r || bottom[k] < t || top[k] > b) return 0
    const ax = xs[from[k]],
      ay = ys[from[k]],
      bx = xs[to[k]],
      by = ys[to[k]]
    const dx = bx - ax || 1e-9,
      dy = by - ay || 1e-9
    const u = (l - ax) / dx,
      v = (r - ax) / dx,
      p = (t - ay) / dy,
      q = (b - ay) / dy
    const lo = Math.max(0, Math.min(u, v), Math.min(p, q)),
      hi = Math.min(1, Math.max(u, v), Math.max(p, q))
    return hi > lo ? (4 + (hi - lo) * Math.sqrt(dx * dx + dy * dy) * 0.12) * weight[j] : 0
  }
  const cross = (k: number, m: number) => {
    const meet = joined[k * count + m]
    if (!meet && (right[k] < left[m] || left[k] > right[m] || bottom[k] < top[m] || top[k] > bottom[m]))
      return 0
    const a = from[k],
      b = to[k],
      c = from[m],
      d = to[m]
    if (meet) {
      // Lines from one star go in different directions.
      const hub = c === a || c === b ? c : d
      const p = a === hub ? b : a,
        q = c === hub ? d : c
      const ux = xs[p] - xs[hub],
        uy = ys[p] - ys[hub],
        vx = xs[q] - xs[hub],
        vy = ys[q] - ys[hub]
      const cos = (ux * vx + uy * vy) / Math.sqrt((ux * ux + uy * uy) * (vx * vx + vy * vy) || 1)
      return cos > 0.5 ? (cos - 0.5) * 7 + Math.max(0, cos - 0.9) * 40 : 0
    }
    const ax = xs[a],
      ay = ys[a],
      bx = xs[b],
      by = ys[b],
      px = xs[c],
      py = ys[c],
      qx = xs[d],
      qy = ys[d]
    if (turn(ax, ay, bx, by, px, py) * turn(ax, ay, bx, by, qx, qy) >= 0) return 0
    return turn(px, py, qx, qy, ax, ay) * turn(px, py, qx, qy, bx, by) < 0 ? 9 : 0
  }
  /** Everything that star `i` does to the picture. It stops early when the sum is above `limit`. */
  const cost = (i: number, limit = Infinity) => {
    const text = named[i]
    const x = xs[i],
      y = ys[i]
    const off = Math.max(Math.abs(x - cx), Math.abs(y - cy)) / spread
    let e = outside(i) + (text ? sides[side[i]].cost : 0) + off * off * 0.12
    for (let j = 0; j < n; j++) {
      if (e > limit) return e
      if (j === i) continue
      const dx = xs[j] - x,
        dy = ys[j] - y
      const d = Math.sqrt(dx * dx + dy * dy)
      if (d < near) e += (((near - d) * (near - d)) / (near * near)) * 14
      e += (0.1 * pitch) / (d + 1)
      if (text) e += covers(i, j)
      if (!named[j]) continue
      e += covers(j, i)
      if (!text) continue
      const w = Math.min(x1[i], x1[j]) - Math.max(x0[i], x0[j]) + 7
      if (w <= 0) continue
      const h = Math.min(y1[i], y1[j]) - Math.max(y0[i], y0[j]) + 4
      if (h > 0) e += 3 + Math.min(w, h) * 0.3
    }
    for (let k = 0; k < from.length; k++) {
      if (e > limit) return e
      const a = from[k],
        b = to[k]
      if (text) e += strikes(i, k)
      if (a !== i && b !== i) {
        e += passes(i, k)
        continue
      }
      const dx = xs[b] - xs[a],
        dy = ys[b] - ys[a]
      const odd = Math.sqrt(dx * dx + dy * dy) / usual - wish[k]
      e += odd * odd * 1.6
      for (let m = 0; m < from.length; m++) if (m !== k) e += cross(k, m)
      if (e > limit) return e
      for (let j = 0; j < n; j++) {
        if (j !== a && j !== b) e += passes(j, k)
        if (j !== i && named[j]) e += strikes(j, k)
      }
    }
    return e
  }

  /** Move and cool down. `hot` is the first heat, and `far` is the first distance of a move. */
  const settle = (turns: number, hot: number, far: number) => {
    const steps = turns * n
    // The cost of a star stays the same until a star moves.
    const known = new Float64Array(n).fill(-1)
    for (let t = 0; t < steps; t++) {
      const cool = t / steps
      const heat = hot * (0.012 / hot) ** cool
      const i = Math.floor(chance() * n)
      const x = xs[i],
        y = ys[i],
        s = side[i]
      const kind = chance()
      if (kind < 0.08 && cool < 0.7 && n > 2) {
        // Two stars change places. This opens a knot that small moves cannot open.
        const j = (i + 1 + Math.floor(chance() * (n - 1))) % n
        const u = xs[j],
          v = ys[j],
          r = side[j]
        const before = cost(i) + cost(j)
        set(i, u, v, s)
        set(j, x, y, r)
        const limit = before - heat * Math.log(chance())
        const first = cost(i, limit)
        if (first > limit || first + cost(j, limit - first) > limit) {
          set(i, x, y, s)
          set(j, u, v, r)
        } else known.fill(-1)
        continue
      }
      const before = known[i] < 0 ? (known[i] = cost(i)) : known[i]
      if (kind < 0.3 && named[i]) set(i, x, y, Math.floor(chance() * sides.length))
      else {
        const move = Math.max(1.5, far * (1 - cool) ** 1.7)
        const other = kind > 0.85 ? Math.floor(chance() * sides.length) : s
        set(i, x + (chance() - 0.5) * 2 * move, y + (chance() - 0.5) * 2 * move, other)
      }
      // The usual rule: a worse picture stays with a chance that falls with the heat.
      const limit = before - heat * Math.log(chance())
      const after = cost(i, limit)
      if (after > limit) set(i, x, y, s)
      else known.fill(-1)[i] = after
    }
  }
  /** Tell if a line still crosses a name, a star or one of the lines `with`. */
  const fault = (k: number, others: readonly number[]) => {
    for (const m of others) if (m !== k && cross(k, m) >= 9) return true
    for (let i = 0; i < n; i++) {
      if (named[i] && strikes(i, k)) return true
      if (i !== from[k] && i !== to[k] && passes(i, k) > 3) return true
    }
    return false
  }
  /** The names that touch another name. */
  const touching = () => {
    let names = 0
    for (let i = 0; i < n; i++)
      for (let j = 0; j < i; j++)
        if (named[i] && named[j] && x0[i] < x1[j] && x0[j] < x1[i] && y0[i] < y1[j] && y0[j] < y1[i])
          names++
    return names
  }
  /** Move the full figure to the middle of its part of the sky, as far as it stays inside. */
  const centre = () => {
    const all = () => range(n).reduce((a, i) => a + outside(i), 0)
    const ends = (low: Float64Array, high: Float64Array, own: Float64Array) =>
      (Math.min(...range(n).map((i) => (named[i] ? Math.min(low[i], own[i]) : own[i]))) +
        Math.max(...range(n).map((i) => (named[i] ? Math.max(high[i], own[i]) : own[i])))) /
      2
    const dx = cx - ends(x0, x1, xs),
      dy = cy - ends(y0, y1, ys)
    const shift = (k: number) => {
      for (let i = 0; i < n; i++) set(i, xs[i] + dx * k, ys[i] + dy * k, side[i])
    }
    const before = all()
    for (const k of [1, 0.75, 0.5, 0.25]) {
      shift(k)
      if (all() <= before + 0.01) return
      shift(-k)
    }
  }
  const now = () =>
    range(n).map(
      (i): Placed => ({
        x: xs[i],
        y: ys[i],
        label: named[i]
          ? { x: x0[i], y: y0[i], width: stars[i].width, height: stars[i].height }
          : undefined,
        anchor: sides[side[i]].x > 0 ? 'start' : sides[side[i]].x < 0 ? 'end' : 'middle',
      }),
    )

  const needed = range(lines.length).filter((k) => !lines[k].spare)
  let best: { stars: Placed[]; lines: number[] } = { stars: [], lines: [] },
    least = Infinity
  // Some figures need another start before no line goes through a name. The loss of a spare line is small.
  for (let t = 0; t < (n > 24 ? 1 : 6) && least >= 1; t++) {
    open()
    settle(rounds, rounds > 100 ? 6 : 2, spread * (rounds > 100 ? 0.9 : 0.5))
    // A spare line that crosses something goes away.
    const shown = [...needed]
    for (let k = 0; k < lines.length; k++) if (lines[k].spare && !fault(k, shown)) shown.push(k)
    const faults =
      needed.filter((k) => fault(k, needed)).length + (lines.length - shown.length) * 0.2 + touching()
    if (faults >= least) continue
    least = faults
    centre()
    best = { stars: now(), lines: shown }
  }
  return best
}

/**
 * The first place of each group in the sky, from 0 to 1. Groups with ties between them come near each
 * other. Large groups take the middle.
 */
export function placeGroups(
  sizes: readonly number[],
  pull: (a: number, b: number) => number,
  wide: number,
): Point[] {
  const n = sizes.length
  const next = random('groups' + n)
  const all = sizes.reduce((a, b) => a + b, 0)
  const radius = sizes.map((s) => Math.sqrt((s / all) * wide) * 0.6)
  const ties = range(n).map((i) => range(n).map((j) => pull(i, j)))
  const p = range(n).map(
    (i): Point => [
      wide * (0.5 + 0.3 * Math.cos(i * 2.4)) + next() * 0.02,
      0.5 + 0.3 * Math.sin(i * 2.4) + next() * 0.02,
    ],
  )
  for (let t = 0; t < 240; t++) {
    const step = 0.08 * (1 - t / 240)
    for (let i = 0; i < n; i++) {
      let fx = (wide / 2 - p[i][0]) * 0.1,
        fy = (0.5 - p[i][1]) * 0.1
      for (let j = 0; j < n; j++) {
        if (j === i) continue
        const dx = p[j][0] - p[i][0],
          dy = p[j][1] - p[i][1]
        const d = Math.sqrt(dx * dx + dy * dy) || 1e-6
        const touch = radius[i] + radius[j]
        const f = d < touch ? -(touch - d) * 6 : ties[i][j] * (d - touch)
        fx += (dx / d) * f
        fy += (dy / d) * f
      }
      const l = Math.max(1, Math.hypot(fx, fy))
      p[i] = [
        clamp(p[i][0] + (fx / l) * step, 0.03, wide - 0.03),
        clamp(p[i][1] + (fy / l) * step, 0.03, 0.97),
      ]
    }
  }
  return p.map(([x, y]) => [x / wide, y])
}

/** A net of curved lines, as on a chart of the sky: rings round a pole above the picture. */
export interface Net {
  x: number
  y: number
  /** The first radius, the distance between two rings and their number. */
  from: number
  step: number
  rings: number
  /** The first angle, the angle between two rays and their number. */
  start: number
  turn: number
  rays: number
}
export const netPoint = (net: Net, ring: number, ray: number): Point => {
  const r = net.from + ring * net.step,
    a = net.start + ray * net.turn
  return [net.x + r * Math.cos(a), net.y + r * Math.sin(a)]
}

/**
 * The borders between the parts of the sky. They follow the net, as the real borders do. Each border
 * is one line, so that its dashes are regular.
 */
export function borders(net: Net, owner: (p: Point) => number): Point[][] {
  const own: number[][] = range(net.rings).map((i) =>
    range(net.rays).map((j) => owner(netPoint(net, i + 0.5, j + 0.5))),
  )
  // A corner of the net has a side to the next ring or the next ray when two parts meet there.
  const sides = new Map<string, string[]>()
  const join = (a: string, b: string) => {
    sides.set(a, [...(sides.get(a) ?? []), b])
    sides.set(b, [...(sides.get(b) ?? []), a])
  }
  for (let i = 0; i < net.rings; i++)
    for (let j = 0; j < net.rays; j++) {
      const o = own[i][j]
      if (o < 0) continue
      const up = own[i + 1]?.[j] ?? -1,
        on = own[i][j + 1] ?? -1
      if (up >= 0 && up !== o) join(i + 1 + ',' + j, i + 1 + ',' + (j + 1))
      if (on >= 0 && on !== o) join(i + ',' + (j + 1), i + 1 + ',' + (j + 1))
    }
  const out: Point[][] = []
  const walk = (from: string) => {
    for (;;) {
      const first = sides.get(from)?.[0]
      if (first === undefined) return
      const keys = [from]
      let here = from,
        to: string | undefined = first
      while (to !== undefined) {
        sides.set(
          here,
          sides.get(here)!.filter((k) => k !== to),
        )
        sides.set(
          to,
          sides.get(to)!.filter((k) => k !== here),
        )
        keys.push(to)
        here = to
        to = sides.get(here)!.length === 1 ? sides.get(here)![0] : undefined
      }
      out.push(keys.map((k) => netPoint(net, ...(k.split(',').map(Number) as [number, number]))))
    }
  }
  // Start where three parts meet, so that a line goes from one meeting point to the next.
  const keys = [...sides.keys()]
  for (const k of keys) if (sides.get(k)!.length !== 2) walk(k)
  for (const k of keys) walk(k)
  return out
}
