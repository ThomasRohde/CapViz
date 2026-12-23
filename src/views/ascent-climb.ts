import type { Node } from '../model/types.js'
import { clamp, mean, range, sum } from '../scene/geometry.js'
import type { Point } from '../scene/geometry.js'
import type { Fitted } from '../scene/text.js'
import type { Plan, Team } from './ascent-plan.js'
import type { Context } from './view.js'

/** One capability on its ledge. `x` and `y` are the middle of the lower edge of the tent. */
export interface Tent {
  node: Node
  camp: number
  row: number
  x: number
  y: number
  width: number
  height: number
  /** The width that the tent and its name use on the ledge. */
  cell: number
  name?: Fitted
  /** How far the name is below its normal place, when the first camp has names in two rows. */
  drop: number
  /** In the first camp: how many others wait for it. A very low picture has no space for this. */
  wait: string
}
/** Tents of one row that stand side by side. */
export interface Ledge {
  camp: number
  row: number
  y: number
  from: number
  to: number
}
export interface Climb {
  plan: Plan
  tents: Map<Node, Tent>
  ledges: Ledge[]
  /** The tents of each row, from left to right. The first row is the lowest one. */
  rows: Tent[][]
  /** The line where the light side of the mountain meets the dark side. */
  middle: (y: number) => number
  base: number
  top: number
  /** The height of the peak above the last camp. */
  rise: number
  /** The height of the snow of each row. All names of the row stand on it. */
  deep: number[]
  size: number
}

/** Put cells side by side in their order, each one as near as possible to the place that it wants. */
export function pack(
  cells: readonly { width: number; want: number; pull: number }[],
  lo: number,
  hi: number,
) {
  interface Block {
    from: number
    width: number
    pull: number
    want: number
  }
  // Each block is a run of cells that touch. Its place is the mean of the places that its cells want.
  const blocks: Block[] = []
  cells.forEach((q, i) => {
    let b: Block = { from: i, width: q.width, pull: q.pull, want: q.want - q.width / 2 }
    for (let a = blocks.at(-1); a && a.want + a.width > b.want; a = blocks.at(-1)) {
      blocks.pop()
      const pull = a.pull + b.pull
      b = {
        from: a.from,
        width: a.width + b.width,
        pull,
        want: (a.want * a.pull + (b.want - a.width) * b.pull) / pull,
      }
    }
    blocks.push(b)
  })
  const out: number[] = []
  blocks.forEach((b, k) => {
    const end = blocks[k + 1]?.from ?? cells.length
    let x = b.want
    for (let i = b.from; i < end; i++) {
      out.push(x + cells[i].width / 2)
      x += cells[i].width
    }
  })
  // Move what is outside back, from the right and then from the left.
  let edge = hi
  for (let i = out.length - 1; i >= 0; i--) {
    out[i] = Math.min(out[i], edge - cells[i].width / 2)
    edge = out[i] - cells[i].width / 2
  }
  edge = lo
  for (let i = 0; i < out.length; i++) {
    out[i] = Math.max(out[i], edge + cells[i].width / 2)
    edge = out[i] + cells[i].width / 2
  }
  return out
}

interface Style {
  size: number
  /** The widest name, before it gets a second line. */
  wide: number
  /** The size of a tent, as a part of the normal size. */
  tents: number
  /** All names, or those that have room, or only the names of the route. */
  names: 'all' | 'some' | 'route'
  lines: number
  /** The first camp shows all its names, in two rows. */
  double?: boolean
}
interface Cell {
  own: number
  name?: Fitted
  cell: number
}

/**
 * Put tents side by side when their names are in two rows. A name of the lower row has a free way up to
 * its tent. When the names need more space, those of the least important tents go away.
 */
function packDouble(
  tents: readonly Tent[],
  lo: number,
  hi: number,
  drop: number,
  weight: (n: Node) => number,
) {
  const attempt = (part: number, gap: number) => {
    // The end of the last name in the upper and in the lower row.
    const end = [lo - gap, lo - gap]
    let before = lo - gap,
      row = 1
    const at = tents.map((t) => {
      const half = Math.max(t.name?.width ?? 0, t.width) / 2
      const from = [lo + (t.x - lo) * part, before + t.width * 1.1]
      if (t.name) {
        row = 1 - row
        from.push(end[row] + gap + half, row ? end[0] + 5 : before + 5 + half)
        t.drop = row * drop
      }
      const x = Math.max(...from, lo + half)
      if (t.name) end[row] = x + half
      before = x
      return x
    })
    const last = Math.max(...end, before + tents[tents.length - 1].width / 2)
    if (last > hi) return false
    // Use the free space at the right too.
    tents.forEach((t, i) => (t.x = at[i] + (part < 1 ? (hi - last) / 2 : 0)))
    return true
  }
  const named = [...tents].sort((a, b) => weight(a.node) - weight(b.node))
  for (;;) {
    for (const gap of [11, 8]) for (let part = 1; part > -0.01; part -= 0.1) if (attempt(part, gap)) return
    const least = named.shift()
    if (!least) return
    least.name = undefined
    least.wait = ''
    least.drop = 0
  }
}

/**
 * Divide the camps into rows, give each capability a place, and find the largest text that fits.
 * The capabilities in `shown` always have their name.
 */
export function climb(
  c: Context,
  plan: Plan,
  weight: (n: Node) => number,
  side: number,
  shown: ReadonlySet<Node>,
): Climb {
  const { width: w, height: h } = c
  const camps = plan.camps.map((list) => list.flatMap((t) => t.members))
  const everyone = camps.flat()
  const cx = side + (w - side) * 0.5
  const onRoute = new Set(plan.route)
  /** The width that the mountain has at a height from 0 to 1. A low one is round, to have room for names. */
  const round = clamp(1.9 - h / 660, 0.85, 1.6)
  const room = (u: number) => (w - side - 16) * (u <= 0 ? 1 : 0.86 - 0.52 * u ** round * Math.min(1, w / h))
  const normal = clamp((Math.min(w, h * 1.5) / Math.sqrt(Math.max(12, everyone.length))) * 0.27, 14, 74)

  const attempt = ({ size, wide, tents, names, lines, double }: Style) => {
    const shelf = lines * size * 1.06 + 7
    const drop = double ? size * (lines > 1 ? 2.35 : 1.25) : 0
    const base = h - shelf - size * 1.5 - 4
    const large = normal * tents
    const cell = (node: Node, named: boolean, rows = lines): Cell => {
      const own = large * (0.55 + 0.45 * weight(node))
      if (!named) return { own, cell: own * 1.12 + 3 }
      const bold = onRoute.has(node) ? 700 : 600
      const longest = Math.max(...node.short.split(' ').map((q) => c.text.width(q, size, bold) + 1))
      const name = c.text.place(node.short, {
        width: rows > 1 ? Math.max(wide, own * 1.1, longest) : 170,
        height: rows * size * 1.06 + 1,
        max: size,
        min: size,
        weight: bold,
        lines: rows,
        leading: 1.06,
      })
      // The route passes at the side of a name, so it needs some more space there.
      return { own, name, cell: Math.max(own * 1.12 + 3, name.width + (onRoute.has(node) ? 22 : 15)) }
    }
    const cells = new Map(
      everyone.map((n) => [n, cell(n, names === 'all' || onRoute.has(n) || shown.has(n))]),
    )
    // The number of rows of a camp depends on the width at its height, and the height on the rows below.
    let count = camps.map(() => 1)
    let width = camps.map(() => 0)
    for (const _ of range(6)) {
      const last = Math.max(1, sum(count) - 1)
      let below = 0
      width = camps.map((_, k) => {
        const own = range(count[k]).map((r) => room(Math.min(1, (below + r) / last)))
        below += count[k]
        return mean(own)
      })
      count = camps.map((q, k) => {
        const wide = (list: readonly Node[]) => sum(list.map((n) => cells.get(n)!.cell))
        // A loop stays in one row when that is possible, so that its rope and its route stay clear.
        const parts = plan.camps[k].reduce(
          (a, t) => a + (wide(t.members) < width[k] * 1.3 ? 1 : t.members.length),
          0,
        )
        return double && !k ? 1 : clamp(Math.ceil(wide(q) / width[k]), 1, parts)
      })
    }
    // Give the names that have room to the capabilities that matter most.
    if (names === 'some')
      camps.forEach((q, k) => {
        if (double && !k) return q.forEach((n) => cells.set(n, cell(n, true, 1)))
        let left = count[k] * width[k] * 0.93 - sum(q.map((n) => cells.get(n)!.cell))
        const matter = (n: Node) => weight(n) + (2 * plan.after.get(n)!.size) / everyone.length
        for (const n of [...q].sort((a, b) => matter(b) - matter(a))) {
          const with_ = cell(n, true)
          const more = with_.cell - cells.get(n)!.cell
          if (more > left) continue
          left -= more
          cells.set(n, with_)
        }
      })
    const rows = sum(count)
    // A wide camp at the top needs more height above it, so that the mountain ends in a peak.
    const last = camps[camps.length - 1] ?? []
    const crown = sum(last.map((n) => cells.get(n)!.cell)) / Math.max(1, count[camps.length - 1] ?? 1)
    const rise = Math.max(Math.min(92, h * 0.1), rows > 1 ? crown * 0.36 : 0)
    const top = clamp(46 + rise, Math.min(150, h * 0.17), h * clamp(h / 3300, 0.17, 0.27))
    // The names of the first camp have one more line. On the ground it has room, but not on a ledge.
    const need = shelf + large * 0.72 + 8 + (count[0] > 1 ? size : 0)
    const step = rows > 1 ? Math.min((base - top) / (rows - 1), 170) : 0
    const wideEnough =
      !double || sum((camps[0] ?? []).map((n) => cells.get(n)!.name!.width + 10)) < (w - side) * 1.7
    return {
      size,
      lines,
      base,
      top,
      rise,
      drop,
      cells,
      count,
      rows,
      step,
      fits: (rows < 2 || step >= need) && wideEnough,
    }
  }
  const styles: Style[] = [
    ...[15, 13.5, 12.5, 11.5, 11].flatMap((size) =>
      [7.2, 6].map((k) => ({ size, wide: size * k, tents: 1, names: 'all' as const, lines: 2 })),
    ),
    ...[10.5, 10].flatMap((size) =>
      [1, 0.8, 0.65].map((tents) => ({ size, wide: size * 5.6, tents, names: 'all' as const, lines: 2 })),
    ),
    // A low picture has the names of the first camp in two rows, and then one line for each name.
    ...[11, 10].map((size) => ({
      ...{ size, wide: size * 6, tents: 0.8, names: 'some' as const, lines: 2 },
      double: true,
    })),
    { size: 10.5, wide: 150, tents: 0.8, names: 'some', lines: 1, double: true },
    { size: 10, wide: 150, tents: 0.7, names: 'some', lines: 1, double: true },
    { size: 9.6, wide: 150, tents: 0.6, names: 'some', lines: 1, double: true },
    ...[11, 10].map((size) => ({ size, wide: size * 6, tents: 0.8, names: 'some' as const, lines: 2 })),
    { size: 10, wide: 150, tents: 0.8, names: 'some', lines: 1 },
    { size: 9.6, wide: 150, tents: 0.65, names: 'some', lines: 1 },
    { size: 9.6, wide: 150, tents: 0.6, names: 'route', lines: 1 },
  ]
  let s = attempt(styles[0])
  for (const q of styles.slice(1)) {
    if (s.fits) break
    s = attempt(q)
  }

  const { base, top, step, count } = s
  // The ridge goes from side to side, as the way up does.
  const middle = (y: number) => {
    const u = clamp((base - y) / Math.max(1, base - top), 0, 1.2)
    return cx + (w - side) * 0.075 * Math.sin(u * 7.4 + 0.5) * (1 - 0.72 * Math.min(1, u))
  }

  const first = count.map((_, k) => sum(count.slice(0, k)))
  const xs = new Map<Node, number>()
  camps.forEach((q) => q.forEach((n, i) => xs.set(n, cx + ((i + 0.5) / q.length - 0.5) * w * 0.8)))
  const near = new Map<Node, Node[]>(camps.flat().map((n) => [n, []]))
  for (const { from, to } of plan.ropes) {
    near.get(from)!.push(to)
    near.get(to)!.push(from)
  }
  const rowsOf = (k: number): Tent[][] => {
    const y = (r: number) => base - (first[k] + r) * step
    const want = (n: Node) => {
      const own = near.get(n)!.map((q) => xs.get(q)!)
      return onRoute.has(n) ? middle(y(0)) : own.length ? mean(own) * 0.85 + xs.get(n)! * 0.15 : xs.get(n)!
    }
    // The members of a loop stay together.
    const teams = plan.camps[k].map((t) => ({ t, x: mean(t.members.map(want)) })).sort((a, b) => a.x - b.x)
    const order = teams.flatMap(({ t }) => {
      const list = [...t.members].sort((a, b) => want(a) - want(b))
      // The route goes through a loop in one direction.
      const way = plan.route.filter((n) => list.includes(n))
      if (way.length < 2) return list
      const rest = list.filter((n) => !onRoute.has(n))
      const cut = rest.filter((n) => want(n) < cx).length
      return [...rest.slice(0, cut), ...way, ...rest.slice(cut)]
    })
    const out: Tent[][] = range(count[k]).map(() => [])
    const used = out.map(() => 0)
    const put = (n: Node, r: number) => {
      const q = s.cells.get(n)!
      used[r] += q.cell
      out[r].push({
        node: n,
        camp: k + 1,
        row: first[k] + r,
        x: want(n),
        y: y(r),
        width: q.own,
        height: q.own * 0.72,
        cell: q.cell,
        name: q.name,
        drop: 0,
        wait: k || !q.name || (s.drop && s.lines < 2) ? '' : waitText(plan, n),
      })
    }
    // A loop that has room in one row stays together there.
    const whole = new Map<Team, number>()
    for (const n of order) {
      const t = plan.team.get(n)!
      const wide = sum(t.members.map((m) => s.cells.get(m)!.cell))
      const free = used.indexOf(Math.min(...used))
      const r = whole.get(t) ?? free
      if (wide < room(first[k] / Math.max(1, s.rows - 1)) * 1.3) whole.set(t, r)
      put(n, r)
    }
    out.forEach((row, r) => {
      const u = first[k] + r ? (first[k] + r) / Math.max(1, s.rows - 1) : 0
      const space = Math.max(room(u), sum(row.map((t) => t.cell)))
      if (s.drop && !k) {
        const matter = (n: Node) => (shown.has(n) ? 9 : 0) + weight(n) + plan.after.get(n)!.size
        return packDouble(row, side + 4, w - 6, s.drop, matter)
      }
      const at = pack(
        row.map((t) => ({ width: t.cell, want: t.x, pull: onRoute.has(t.node) ? 5 : 1 })),
        Math.max(side, cx - space / 2),
        Math.min(w - 4, cx + space / 2),
      )
      row.forEach((t, i) => (t.x = at[i]))
    })
    for (const t of out.flat()) xs.set(t.node, t.x)
    return out
  }
  let rows: Tent[][] = []
  // Up and down some times, so that each one stands near the capabilities that it is roped to.
  for (const round of range(9)) {
    const order = range(camps.length)
    const got: Tent[][][] = []
    for (const k of round % 2 ? order.reverse() : order) got[k] = rowsOf(k)
    rows = got.flat()
  }
  const ledges = rows.flatMap((row, r) => {
    const out: Ledge[] = []
    for (const t of row) {
      const [from, to] = [t.x - t.cell / 2 - 5, t.x + t.cell / 2 + 5]
      const last = out.at(-1)
      if (last && from - last.to < 50) last.to = to
      else out.push({ camp: t.camp, row: r, y: t.y, from, to })
    }
    return out
  })
  const deep = rows.map(
    (row) =>
      Math.max(1, ...row.map((t) => (t.name?.lines.length ?? 0) + (t.wait ? 1 : 0))) * s.size * 1.06 + 7,
  )
  return {
    plan,
    tents: new Map(rows.flat().map((t) => [t.node, t])),
    ledges,
    rows,
    middle,
    base,
    top,
    rise: s.rise,
    deep,
    size: s.size,
  }
}

/** How many others wait for a capability, for example "3 wait". Nothing when it is none. */
export const waitText = (plan: Plan, node: Node) => {
  const count = plan.after.get(node)!.size
  return count ? count + (count === 1 ? ' waits' : ' wait') : ''
}

/** The way of a thin rope from one tent up to another one. It goes behind the snow of the ledges. */
export const ropeWay = (from: Tent, to: Tent): Point[] => [
  [from.x, from.y - from.height * 0.9],
  [to.x, to.y + 6],
]

/** The way of the route. It passes between the names and not over them, so that a reader can follow it. */
export function routeWay(q: Climb, from: Tent, to: Tent): Point[] {
  const out: Point[] = [[from.x, from.y - from.height]]
  if (from.row === to.row) return [...out, [to.x, to.y - to.height]]
  for (let r = from.row + 1; r < to.row; r++) {
    const row = q.rows[r]
    const [x0] = out[out.length - 1]
    const x = x0 + (to.x - x0) / (to.row - r + 1)
    const doors = [row[0].x - row[0].cell / 2 - 6, ...row.map((t) => t.x + t.cell / 2)]
    const door = doors.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a))
    out.push([door, row[0].y + q.deep[r]], [door, row[0].y - 4])
  }
  // Over the edge of the ledge, and then along the snow to the tent.
  const [x] = out[out.length - 1]
  const side = x < to.x ? -1 : 1
  const door = to.x + side * (to.cell / 2 - 2)
  out.push([door, to.y + q.deep[to.row]], [door, to.y - 2], [to.x + side * to.width * 0.46, to.y - 2])
  return out
}
