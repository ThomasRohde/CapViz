import type { Node } from '../model/types.js'
import { n } from '../scene/node.js'
import { outlines } from '../scene/contour.js'
import { clamp, draw, overlap, polar, random, range, sum } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import type { TextTools } from '../scene/text.js'

/** A capability with a gap: the higher, the more effort; the larger, the more value. */
export interface Fruit {
  node: Node
  gap: number
  value: number
  effort: number
  r: number
  y: number
  x: number
  /** The place in the basket, from 1, or 0. */
  pick: number
  /** True when it is in the basket at the usual reach. It gets a good place, also when the ladder moves. */
  main: boolean
  /** True when it gets a name if there is room. */
  named: boolean
  label?: { box: Box; lines: string[]; size: number }
}

/** A capability that is at its target. It needs no effort, so it is a flower in the grass. */
export interface Flower {
  node: Node
  x: number
  y: number
  r: number
  label?: Fruit['label']
}

export interface Tree {
  domain: Node
  fruits: Fruit[]
  flowers: Flower[]
  /** The middle of the trunk on the ground. */
  x: number
  ground: number
  /** The space for the tree and its names. */
  width: number
  /** The highest and the lowest place where a fruit can be. */
  top: number
  base: number
  /** The usual height of the ladder. A line is there, so no name should be on it. */
  line: number
  seed: string
}

/** Half of the width in which the fruit hangs at a height: wide in the lower half, narrow at the top. */
const spread = (t: Tree, y: number) => {
  const u = clamp((y - t.top) / Math.max(1, t.base - t.top), 0, 1)
  return (t.width * 0.5 - tuft(t) * 0.8) * (0.62 + 0.38 * Math.sin(Math.PI * (0.05 + 0.75 * u)))
}

/** The middle of the trunk at a height. It bends a little. */
export const stemAt = (t: Tree, y: number) => {
  const k = random(t.seed)()
  const u = (t.ground - y) / Math.max(1, t.ground - t.top)
  return t.x + Math.sin(u * 4.2 + k * 6) * t.width * 0.028 * Math.min(1, u * 3)
}

/** One way to hang a fruit: a place from left to right, and a place for its name. */
interface Way {
  x: number
  fruit: Box
  name?: { box: Box; lines: string[]; size: number }
  /** How far this way is from a good one, without the other fruit. */
  cost: number
}

/**
 * Find a place for each fruit and its name. Each fruit takes the best way for the places of the others, some
 * times after each other, and the best of some starts stays. Then each fruit that has no name yet tries to
 * get one: the others near it can move.
 */
export function hang(t: Tree, text: TextTools, size: number) {
  const { fruits } = t
  const all = fruits.map((f) => ways(t, f, text, size))
  const flat = all.map(numbers)
  /** What the way `k` of a fruit and the way `m` of another one cost when they are in the picture together. */
  const clash = (i: number, k: number, j: number, m: number) => {
    const a = flat[i],
      b = flat[j],
      p = k * stride,
      q = m * stride
    const x = a[p] - b[q],
      y = a[p + 1] - b[q + 1],
      r = a[p + 2] + b[q + 2]
    return (
      (x * x + y * y < r * r ? 9000 : 0) +
      (apart(a, p + 7, b, q + 3, 1, 1) ? 0 : 3000) +
      (apart(b, q + 7, a, p + 3, 1, 1) ? 0 : 3000) +
      (apart(a, p + 7, b, q + 7, 5, 4) ? 0 : 3000)
    )
  }
  // Only two fruit that can touch each other in some way have to look at each other.
  const span = all.map((list) => {
    const boxes = list.flatMap((w) => (w.name ? [w.fruit, w.name.box] : [w.fruit]))
    return [Math.min(...boxes.map((b) => b.y)) - 2, Math.max(...boxes.map((b) => b.y + b.height)) + 2]
  })
  const near = fruits.map((_, i) =>
    range(fruits.length).filter((j) => j !== i && span[i][0] < span[j][1] && span[j][0] < span[i][1]),
  )
  let at: number[] = []
  /** The fruit that has a place already. */
  const placed = new Uint8Array(fruits.length)
  /** What a way costs between the others. It stops early when the sum is above `limit`. */
  const costOf = (i: number, k: number, limit = Infinity) => {
    let cost = all[i][k].cost
    for (const j of near[i]) {
      if (cost >= limit) break
      if (placed[j]) cost += clash(i, k, j, at[j])
    }
    return cost
  }
  const bestOf = (i: number) => {
    let pick = at[i],
      least = costOf(i, pick)
    // The ways stand in the order of their own cost, so the search can stop.
    for (let k = 0; k < all[i].length && all[i][k].cost < least; k++) {
      const cost = costOf(i, k, least)
      if (cost < least) {
        least = cost
        pick = k
      }
    }
    return pick
  }
  /** The cost of some fruit together. A clash between two of them counts one time. */
  const together = (some: readonly number[]) =>
    sum(
      some.map(
        (i) =>
          all[i][at[i]].cost +
          sum(near[i].map((j) => clash(i, at[i], j, at[j]) * (some.includes(j) ? 0.5 : 1))),
      ),
    )
  const everyone = range(fruits.length)
  const order = [...everyone].sort(
    (a, b) => Number(fruits[b].main) - Number(fruits[a].main) || fruits[b].value - fruits[a].value,
  )
  /** A fruit covers another one, or a fruit for the basket has no name. */
  const poor = () =>
    everyone.some(
      (i) =>
        (fruits[i].main && !all[i][at[i]].name) || near[i].some((j) => clash(i, at[i], j, at[j]) >= 9000),
    )

  const next = random(t.seed + 'hang')
  let best: { cost: number; at: number[]; poor: boolean } | undefined
  // A narrow tree gets more starts, until the picture is not poor. The work of all starts has a limit.
  const work = sum(everyone.map((i) => all[i].length * (near[i].length + 1)))
  const most = clamp(Math.floor(2e5 / Math.max(1, work)), 1, 40)
  for (let start = 0; start < Math.min(4, most) || (start < most && best!.poor); start++) {
    // The first start gives places one after the other, and the best fruit comes first. The others are random.
    placed.fill(start ? 1 : 0)
    at = all.map((w) => (start ? Math.floor(next() * w.length) : 0))
    if (!start)
      for (const i of order) {
        at[i] = bestOf(i)
        placed[i] = 1
      }
    for (let sweep = 0, moved = true; moved && sweep < 7; sweep++) {
      moved = false
      for (const i of everyone) {
        const pick = bestOf(i)
        if (pick !== at[i]) moved = true
        at[i] = pick
      }
    }
    const cost = together(everyone)
    if (!best || cost < best.cost) best = { cost, at, poor: poor() }
  }
  at = best!.at
  /** Give a fruit a name, and let some others make room for it. The fruit for the basket tries longer. */
  const squeeze = (i: number) => {
    const { main } = fruits[i]
    let tries = 0
    for (let k = 0; k < all[i].length && (main || k < 150) && tries < (main ? 90 : 16); k++) {
      if (!all[i][k].name) continue
      const pushed = near[i].filter((j) => clash(i, k, j, at[j]) > 0)
      if (pushed.length > (main ? 6 : 4)) continue
      tries++
      const some = [i, ...pushed]
      const old = some.map((j) => at[j])
      const before = together(some)
      at[i] = k
      for (const j of pushed) at[j] = bestOf(j)
      if (together(some) < before - 1) return true
      some.forEach((j, q) => (at[j] = old[q]))
    }
    return false
  }
  for (let round = 0, found = true; found && round < 3; round++)
    found = order.filter((i) => fruits[i].named && !all[i][at[i]].name && squeeze(i)).length > 0
  fruits.forEach((f, i) => {
    const w = all[i][at[i]]
    f.x = w.x
    f.label = w.name
  })
}

/**
 * The ways of a fruit as numbers, because the search looks at millions of pairs: the middle and the radius of
 * the fruit, its box, and the box of the name. A way without a name has a box far away.
 */
const stride = 11
function numbers(list: readonly Way[]) {
  const out = new Float64Array(list.length * stride)
  const sides = (b: Box) => [b.x, b.y, b.x + b.width, b.y + b.height]
  list.forEach(({ fruit: f, name }, k) =>
    out.set(
      [
        f.x + f.width / 2,
        f.y + f.height / 2,
        f.width / 2 + 0.5,
        ...sides(f),
        ...(name ? sides(name.box) : [1e9, 1e9, -1e9, -1e9]),
      ],
      k * stride,
    ),
  )
  return out
}
/** Two boxes do not touch. `p` and `q` are the places of their first numbers. */
const apart = (a: Float64Array, p: number, b: Float64Array, q: number, wide: number, high: number) =>
  a[p] >= b[q + 2] + wide ||
  b[q] >= a[p + 2] + wide ||
  a[p + 1] >= b[q + 3] + high ||
  b[q + 1] >= a[p + 3] + high

function ways(t: Tree, f: Fruit, text: TextTools, size: number): Way[] {
  const s = f.main ? size + 1.5 : size
  const weight = f.main ? 700 : 500
  // Fruit with almost the same effort needs a row for all of it, also where the tree is narrow.
  const row = sum(t.fruits.filter((o) => Math.abs(o.y - f.y) < (o.r + f.r) * 0.8).map((o) => o.r + 3))
  const half = clamp(Math.max(spread(t, f.y), row) - f.r - 3, 6, Math.max(6, t.width / 2 - f.r - 3))
  // The leaves go past the names, so the names stay away from the next tree.
  const edge = Math.min(t.width / 2 - tuft(t) * 0.4, spread(t, f.y) + 24)
  const left = t.x - edge,
    right = t.x + edge
  // A name can be a little smaller before it goes away.
  const smaller = Math.max(s - 1, Math.min(size, 10.5), text.floor)
  const names = (f.named ? [...new Set([s, smaller])] : []).flatMap((s, small) =>
    shapes(text, f.node.short, s, weight, right - left).map((lines, i) => ({
      lines,
      size: s,
      width: Math.max(...lines.map((l) => text.width(l, s, weight))),
      height: lines.length * s * 1.02,
      cost: i * 4 + small * 14,
    })),
  )
  // The fruit for the basket gets its name before all others.
  const without = f.main ? 1600 : 90 + f.r * 5
  // The trunk stays in the picture below the lowest name.
  const lowest = t.ground - clamp((t.ground - t.base) * 0.55, 4, 30)
  // The fruit of a full tree hangs on both sides of the trunk. A single fruit hangs in the middle.
  const wish = clamp((t.fruits.length - 1) * 0.09, 0, 0.5)
  const out: Way[] = []
  for (let k = -8; k <= 8; k++) {
    const x = t.x + (k / 8) * half
    const fruit = { x: x - f.r - 1, y: f.y - f.r - 3, width: 2 * f.r + 2, height: 2 * f.r + 4 }
    const base = Math.abs(Math.abs(k / 8) - wish) * 9 + (k > 0 ? 0.5 : 0)
    out.push({ x, fruit, cost: base + (f.named ? without : 0) })
    if (k % 2 === 0 || f.main)
      names.forEach(({ lines, size, width, height, cost: shape }) => {
        const last = Math.max(left, right - width)
        const below = f.y + f.r + 1
        const spots: [number, number, number][] = [
          [clamp(x - width / 2, left, last), below, 0],
          [clamp(x - f.r, left, last), below, 3],
          [clamp(x + f.r - width, left, last), below, 3],
          [x + f.r + 4, f.y - height / 2, 7],
          [x - f.r - 4 - width, f.y - height / 2, 7],
          [clamp(x - width / 2, left, last), f.y - f.r * 1.4 - 2 - height, 12],
        ]
        for (const [bx, by, extra] of spots) {
          if (bx < left - 0.5 || bx + width > right + 0.5 || by + height > lowest) continue
          const off = Math.abs(bx + width / 2 - x)
          if (off > width / 2 + f.r + 5) continue
          const over = by < t.line + 1 && by + height > t.line - 1
          const cost = base + shape + extra + (extra === 7 ? 0 : off * 0.25) + (over ? 24 : 0)
          out.push({ x, fruit, name: { box: { x: bx, y: by, width, height }, lines, size }, cost })
        }
      })
  }
  return out.sort((a, b) => a.cost - b.cost)
}

/** A place in the grass that is not free. A flower on a name is worse than a flower on another flower. */
export interface Taken extends Box {
  name?: boolean
}

/** Put the flowers in the grass round the trunk, in some rows, with their names where they have room. */
export function meadow(
  t: Tree,
  nodes: readonly Node[],
  text: TextTools,
  size: number,
  r: number,
  naming: boolean,
  /** What stands in the grass already. The new flowers go into this list. */
  taken: Taken[],
): Flower[] {
  const next = random(t.seed + 'meadow')
  const left = t.x - t.width / 2,
    right = t.x + t.width / 2
  const row = Math.max(size * 1.15, 2 * r + 2)
  const rows = naming ? 3 : 2
  return nodes.map((node): Flower => {
    const long = naming ? text.width(node.short, size, 500) : 0
    let best: Flower | undefined,
      least = Infinity
    // On the left of the trunk, the name can be on the left of the flower.
    for (const named of long ? [true, false] : [false]) {
      const width = 2 * r + (named ? 4 + long : 1)
      for (let k = 0; k < 3 * rows; k++) {
        const y = t.ground - r - 5 - (k % rows) * row - (k >= rows ? row * 0.4 : 0)
        for (let x = left - long * 0.6; x < right + t.width * 0.2; x += 4) {
          const box = {
            x,
            y: y - Math.max(r, named ? size / 2 : 0),
            width,
            height: Math.max(2 * r, named ? size : 0),
          }
          if (taken.some((b) => overlap(b, box, 3))) continue
          const back = named && x + width < t.x && next() < 0.5
          const at = back ? x + width - r : x + r
          const stem = { x: at - 1, y, width: 2, height: t.ground - y }
          if (taken.some((b) => overlap(b, stem, 1))) continue
          const cost = (k % rows) * 7 + next() * 26 + Math.abs(x + width / 2 - t.x) * 0.24
          if (cost >= least) continue
          least = cost
          const label = { x: back ? x : x + 2 * r + 4, y: y - size / 2, width: long, height: size }
          best = { node, x: at, y, r, label: named ? { box: label, lines: [node.short], size } : undefined }
        }
      }
      if (best) break
    }
    // Without room, a small flower stands where it covers the least.
    const spots = range(30).map(
      (): Flower => ({ node, x: left + next() * (right - left), y: t.ground - r - 2, r }),
    )
    const hits = (f: Flower) =>
      sum(
        taken
          .filter((b) => overlap(b, { x: f.x - r, y: f.y - r, width: 2 * r, height: 2 * r }))
          .map((b) => (b.name ? 9 : 1)),
      )
    const done = best ?? spots.reduce((a, b) => (hits(b) < hits(a) ? b : a))
    taken.push({ x: done.x - r, y: done.y - r, width: 2 * r, height: t.ground - done.y + r })
    if (done.label) taken.push({ ...done.label.box, name: true })
    return done
  })
}

/** A name on one line, or on two or three. */
function shapes(text: TextTools, name: string, size: number, weight: number, most: number) {
  const all = text.width(name, size, weight)
  return [all + 1, all * 0.66, all * 0.45]
    .map((w) => text.wrap(name, size, w, weight))
    .filter((l, i, a) => l.length <= 3 && (!i || l.length > a[i - 1].length))
    .filter((l) => l.every((x) => text.width(x, size, weight) <= most))
}

const dot = ([x, y]: Point, r: number) =>
  'M' +
  n(x - r) +
  ' ' +
  n(y) +
  'a' +
  n(r) +
  ' ' +
  n(r) +
  ' 0 1 1 ' +
  n(2 * r) +
  ' 0a' +
  n(r) +
  ' ' +
  n(r) +
  ' 0 1 1 ' +
  n(-2 * r) +
  ' 0Z'

/** The size of a round tuft of leaves. */
const tuft = (t: Tree) => clamp(t.width * 0.085, 4, t.fruits.length < 7 ? 19 : 15)

/** How far the leaves grow from a fruit or a name. */
const reachOf = (t: Tree) => clamp(t.width * 0.24, 10, t.fruits.length < 7 ? 60 : 42)

/** The boxes that the leaves of a tree cover, for the things that stand near it. */
export function shadow(t: Tree): Box[] {
  const pad = reachOf(t) * 0.45 + tuft(t) * 1.1
  return t.fruits
    .flatMap((f) => [
      { x: f.x - f.r, y: f.y - f.r, width: 2 * f.r, height: 2 * f.r },
      ...(f.label ? [f.label.box] : []),
    ])
    .map((b) => ({
      x: b.x - pad,
      y: b.y - pad,
      width: b.width + 2 * pad,
      height: b.height + 2 * pad,
    }))
}

/**
 * The leaves of a tree in three tones: dark, middle and light. They grow round the fruit and the names, so the
 * tree gets its shape from its capabilities, and the sky is between the branches where nothing hangs. Each
 * fruit and each name is strong in a field, and the leaves are where the field is strong.
 */
export function leaves(t: Tree) {
  const next = random(t.seed + 'leaves')
  const r = tuft(t)
  const far = reachOf(t)
  const boxes: [Box, number][] = t.fruits.flatMap((f): [Box, number][] => [
    [{ x: f.x - f.r, y: f.y - f.r - 3, width: 2 * f.r, height: 2 * f.r + 3 }, 1],
    ...(f.label ? [[f.label.box, 1] as [Box, number]] : []),
  ])
  // A tree without fruit still has a small crown.
  if (!boxes.length)
    boxes.push([
      { x: t.x - t.width * 0.2, y: t.base - t.width * 0.3, width: t.width * 0.4, height: t.width * 0.24 },
      1,
    ])
  const high = Math.min(...boxes.map(([b]) => b.y)),
    low = Math.max(...boxes.map(([b]) => b.y + b.height))
  // Some leaves are near the trunk. In a tree with much fruit they only join its parts. In a tree with little
  // fruit they cover the end of the trunk too.
  for (const f of t.fruits.length < 7 ? t.fruits : [])
    boxes.push([
      {
        x: Math.min(f.x, stemAt(t, f.y)),
        y: f.y - f.r,
        width: Math.abs(f.x - stemAt(t, f.y)),
        height: 2 * f.r,
      },
      1,
    ])
  boxes.push([{ x: t.x - 1, y: high, width: 2, height: low - high }, 0.24])
  const step = clamp(r / 3, 2, 5)
  const pad = far + r
  const x0 = t.x - t.width / 2 - pad,
    y0 = high - pad
  const nx = Math.ceil((t.width + 2 * pad) / step) + 1,
    ny = Math.ceil((low - high + 2 * pad) / step) + 1
  const field = new Float32Array(nx * ny)
  for (const [b, weight] of boxes) {
    const [i0, i1] = [(b.x - far - x0) / step, (b.x + b.width + far - x0) / step]
    const [j0, j1] = [(b.y - far - y0) / step, (b.y + b.height + far - y0) / step]
    for (let j = Math.max(0, Math.ceil(j0)); j <= Math.min(ny - 1, j1); j++)
      for (let i = Math.max(0, Math.ceil(i0)); i <= Math.min(nx - 1, i1); i++) {
        const x = x0 + i * step,
          y = y0 + j * step
        const d = Math.hypot(
          Math.max(b.x - x, 0, x - b.x - b.width),
          Math.max(b.y - y, 0, y - b.y - b.height),
        )
        if (d < far) field[j * nx + i] += weight * (1 - d / far) ** 2
      }
  }
  const value = (x: number, y: number) => {
    const i = Math.round((x - x0) / step),
      j = Math.round((y - y0) / step)
    return i < 0 || j < 0 || i >= nx || j >= ny ? 0 : field[j * nx + i]
  }
  const rings = (level: number) =>
    outlines(field, nx, ny, level)
      .filter((p) => p.length > 8)
      .map((p) => p.map(([i, j]): Point => [x0 + i * step, y0 + j * step]))
  /** A shape with round tufts along its edge. */
  const crown = (level: number, size: number, dx: number, dy: number) =>
    rings(level)
      .map((p) => {
        const at = p.map(([x, y]): Point => [x + dx, y + dy])
        let out = draw(at.filter((_, i) => i % 2 === 0))
        let gone = Infinity
        at.forEach((q, i) => {
          if (i) gone += Math.hypot(q[0] - at[i - 1][0], q[1] - at[i - 1][1])
          if (gone < size * 0.95) return
          gone = 0
          out += dot(q, size * (0.72 + next() * 0.5))
        })
        return out
      })
      .join('')
  // The sun stands low at the left, so the light is on the upper left side of each part.
  const light: string[] = []
  const cell = r * 0.95
  for (let y = y0; y < y0 + ny * step; y += cell)
    for (let x = x0; x < x0 + nx * step; x += cell) {
      const [px, py] = [x + (next() - 0.5) * cell * 0.7, y + (next() - 0.5) * cell * 0.7]
      const shade = 0.26 + next() * 0.2
      if (value(px, py) > 0.62 && value(px - r * 1.9, py - r * 2) < shade)
        light.push(dot([px, py], r * (0.7 + next() * 0.4)))
    }
  const outer = rings(0.3)
  const edge = outer.flat()
  return {
    layers: [crown(0.3, r, 0, 0), crown(0.48, r * 0.86, -r * 0.12, -r * 0.22), light.join('')],
    edge,
    leafy: (x: number, y: number) => value(x, y) > 0.36,
  }
}

/** Small single leaves along the edge of the crown. */
export function twigs(t: Tree, edge: readonly Point[]): string {
  if (!edge.length) return ''
  const next = random(t.seed + 'twigs')
  const r = tuft(t)
  return range(clamp(Math.round(edge.length / 14), 6, 46))
    .map(() => {
      const [x, y] = edge[Math.floor(next() * edge.length)]
      const turn = Math.atan2(y - (t.top + t.base) / 2, x - t.x) + (next() - 0.5) * 1.6
      return leaf([x + Math.cos(turn) * r * 0.7, y + Math.sin(turn) * r * 0.7], clamp(r * 0.8, 4, 10), turn)
    })
    .join('')
}

/** A leaf with a point at both ends. */
export function leaf([x, y]: Point, long: number, angle: number) {
  const [ex, ey] = polar(x, y, long, angle)
  const [ax, ay] = polar(x, y, long * 0.55, angle - 0.55),
    [bx, by] = polar(x, y, long * 0.55, angle + 0.55)
  return (
    'M' +
    n(x) +
    ' ' +
    n(y) +
    'Q' +
    n(ax) +
    ' ' +
    n(ay) +
    ' ' +
    n(ex) +
    ' ' +
    n(ey) +
    'Q' +
    n(bx) +
    ' ' +
    n(by) +
    ' ' +
    n(x) +
    ' ' +
    n(y) +
    'Z'
  )
}

/** A point on a piece of wood, and half of its width there. */
type Wood = [x: number, y: number, half: number]

/** The trunk: wide on the ground, thin in the crown. It ends at the highest fruit. */
export function trunk(t: Tree): Wood[] {
  const foot = t.ground + 3
  const top = Math.min(t.base, ...t.fruits.map((f) => f.y - f.r * 0.4))
  const w = clamp(Math.max(t.width * 0.05, (foot - top) * 0.017), 3, 11)
  return range(41).map((i) => {
    const y = foot + ((top - foot) * i) / 40
    return [stemAt(t, y), y, w * (1 - i / 47) + w * 0.9 * Math.max(0, 1 - i / 3.4) ** 2]
  })
}

/** A branch from the trunk to a fruit. It is thick at the trunk and thin at its end. */
export function branch(t: Tree, f: Fruit): Wood[] {
  const end: Point = [f.x, f.y - f.r - 2]
  const dx = f.x - t.x
  const from = Math.min(t.ground - 24, f.y + Math.abs(dx) * 0.7 + 12)
  const start: Point = [stemAt(t, from), from]
  const bend: Point = [f.x - dx * 0.3, end[1] - 8]
  const thick = clamp(t.width * 0.02, 1, 3.6)
  return range(13).map((i) => {
    const u = i / 12
    const at = (k: 0 | 1) => (1 - u) ** 2 * start[k] + 2 * u * (1 - u) * bend[k] + u ** 2 * end[k]
    return [at(0), at(1), thick * (1 - 0.72 * u)]
  })
}

/** The shape of a piece of wood. `from` is its left side, from -1 to 1, so 0 gives the half in the shade. */
export function shape(wood: readonly Wood[], from = -1) {
  const side = (s: number) =>
    wood.map(([x, y, half], i): Point => {
      const [a, b] = [wood[Math.max(0, i - 1)], wood[Math.min(wood.length - 1, i + 1)]]
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      return [x - ((b[1] - a[1]) / l) * half * s, y + ((b[0] - a[0]) / l) * half * s]
    })
  return draw([...side(from), ...side(1).reverse()])
}

/** The parts of a piece of wood that are between the leaves. Each part has a point at both ends. */
export function covered(wood: readonly Wood[], leafy: (x: number, y: number) => boolean): Wood[][] {
  const runs: Wood[][] = [[]]
  for (const w of wood)
    if (leafy(w[0], w[1])) runs[runs.length - 1].push(w)
    else if (runs[runs.length - 1].length) runs.push([])
  const end = ([x, y, half]: Wood, [bx, by]: Wood): Wood[] => {
    const l = Math.hypot(x - bx, y - by) || 1
    return [0.9, 1.7, 2.4, 3].map((k, i) => [
      x + ((x - bx) / l) * half * k,
      y + ((y - by) / l) * half * k,
      half * [0.82, 0.55, 0.28, 0][i],
    ])
  }
  return runs
    .filter((r) => r.length > 1)
    .map((r) => [...end(r[0], r[1]).reverse(), ...r, ...end(r[r.length - 1], r[r.length - 2])])
}
