import type { Node } from '../model/types.js'
import { n } from '../scene/node.js'
import { clamp, overlap, polar, random, range, sum } from '../scene/geometry.js'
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
  name?: { box: Box; lines: string[]; size: number }
}

/** A capability that is at its target. */
export interface Blossom {
  node: Node
  x: number
  y: number
  r: number
  name?: Fruit['name']
}

export interface Tree {
  domain: Node
  fruits: Fruit[]
  blossoms: Blossom[]
  /** The middle of the trunk on the ground. */
  x: number
  ground: number
  /** The space for the tree and its names, and the width of the leaves. */
  width: number
  crown: number
  /** The top and the lower edge of the leaves. */
  top: number
  base: number
  seed: string
}

/** Half of the width of the crown at a height. Round at the top, narrow at the lower edge, with some bulges. */
export function spread(t: Tree, y: number) {
  const tall = Math.max(1, t.base - t.top)
  const u = clamp((y - t.top) / tall, 0, 1)
  const wide = t.crown * 0.5
  // A tall crown gets its full width early, so that it does not look like a cone. A short one is round.
  const round = clamp((0.72 * wide) / tall, 0.26, 0.55)
  const line =
    u < round
      ? Math.sqrt(1 - (1 - u / round) ** 2 * 0.94)
      : 1 - (0.1 + round * 0.72) * ((u - round) / (1 - round)) ** 2.1
  const bulge = Math.cos((u * tall * 5.2) / wide + random(t.seed)() * 6) * 0.055
  return wide * (line * 0.945 + bulge)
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
  /** The branch above a fruit that hangs below the leaves. */
  stem?: Box
  name?: { box: Box; lines: string[]; size: number }
  /** How far this way is from a good one, without the other fruit. */
  cost: number
}

/**
 * Find a place for each fruit and its name. Each fruit takes the best way for the places of the others, some
 * times after each other, and the best of some starts stays.
 */
export function hang(t: Tree, text: TextTools, size: number, naming: boolean): Box[] {
  const all = t.fruits.map((f) => ways(t, f, text, size, naming))
  const near = t.fruits.map((f, i) =>
    range(t.fruits.length).filter((j) => {
      const o = t.fruits[j]
      // A branch goes from the leaves to its fruit, so it can cross everything above that fruit.
      return j !== i && (Math.abs(o.y - f.y) < 2.4 * size + 2 * (o.r + f.r) || Math.max(o.y, f.y) > t.base)
    }),
  )
  const next = random(t.seed + 'hang')
  let best: { cost: number; at: number[]; hits: boolean } | undefined
  const starts = naming ? 5 : 2
  // A narrow tree gets more starts, until no fruit covers another one.
  for (let start = 0; start < starts || (start < 60 && best!.hits); start++) {
    const at = all.map((w) => (start ? Math.floor(next() * w.length) : 0))
    for (let sweep = 0; sweep < 7; sweep++) {
      let moved = false
      for (const i of range(all.length)) {
        const others = near[i].map((j) => all[j][at[j]])
        let pick = at[i],
          least = Infinity
        all[i].forEach((w, k) => {
          let cost = w.cost
          for (const o of others) {
            if (cost >= least) return
            cost += clash(w, o)
          }
          if (cost < least) {
            least = cost
            pick = k
          }
        })
        if (pick !== at[i]) moved = true
        at[i] = pick
      }
      if (!moved) break
    }
    const cost = sum(
      at.map((k, i) => all[i][k].cost + sum(near[i].map((j) => clash(all[i][k], all[j][at[j]]))) / 2),
    )
    if (best && cost >= best.cost) continue
    const hits = at.some((k, i) => near[i].some((j) => hit(all[i][k].fruit, all[j][at[j]].fruit)))
    best = { cost, at, hits }
  }
  const used: Box[] = []
  t.fruits.forEach((f, i) => {
    const w = all[i][best!.at[i]]
    f.x = w.x
    f.name = w.name
    used.push(w.fruit)
    if (w.name) used.push(w.name.box)
  })
  return used
}

/** Two fruit cover each other. They are round, so their corners do not count. */
const hit = (a: Box, b: Box) =>
  Math.hypot(a.x + a.width / 2 - b.x - b.width / 2, a.y - b.y + (a.height - b.height) / 2) <
  (a.width + b.width) / 2 + 1

const clash = (a: Way, b: Way) =>
  (hit(a.fruit, b.fruit) ? 900 : 0) +
  (a.name && overlap(a.name.box, b.fruit, 1) ? 500 : 0) +
  (b.name && overlap(b.name.box, a.fruit, 1) ? 500 : 0) +
  (a.name && b.name && overlap(a.name.box, b.name.box, 2) ? 500 : 0) +
  (a.stem && ((b.name && overlap(a.stem, b.name.box)) || overlap(a.stem, b.fruit)) ? 16 : 0) +
  (b.stem && ((a.name && overlap(b.stem, a.name.box)) || overlap(b.stem, a.fruit)) ? 16 : 0)

function ways(t: Tree, f: Fruit, text: TextTools, size: number, naming: boolean): Way[] {
  const s = f.main ? size + 1.5 : size
  const weight = f.main ? 700 : 500
  const leafy = f.y < t.base - 4
  const half = Math.max(8, (leafy ? spread(t, f.y) : t.width * 0.48) - f.r - 3)
  // A fruit below the leaves hangs from them. It goes farther out only when there is no other room.
  const under = leafy ? half : t.crown * 0.62 - f.r - 3
  // A name in the leaves stays in the leaves, because it is white.
  const edge = leafy ? Math.min(t.width / 2 - 1, spread(t, f.y + 12) + 5) : t.width / 2 - 1
  const left = t.x - edge,
    right = t.x + edge
  const names = naming ? shapes(text, f.node.short, s, weight, 2 * edge) : []
  const without = f.main ? 380 : 40 + f.r * 5
  const out: Way[] = []
  for (let k = -9; k <= 9; k++) {
    const x = t.x + (k / 9) * half
    const fruit = { x: x - f.r - 1, y: f.y - f.r - 3, width: 2 * f.r + 2, height: 2 * f.r + 4 }
    const stem = leafy
      ? undefined
      : { x: x - 2, y: t.base, width: 4, height: Math.max(0, f.y - f.r - t.base) }
    const base =
      Math.abs(Math.abs(k / 9) - 0.55) * 9 +
      (Math.abs(x - stemAt(t, f.y)) < f.r + 9 ? 26 : 0) +
      Math.max(0, Math.abs(x - t.x) - under) * 6 +
      (k > 0 ? 0.5 : 0)
    out.push({ x, fruit, stem, cost: base + (naming ? without : 0) })
    names.forEach((lines, i) => {
      const width = Math.max(...lines.map((l) => text.width(l, s, weight))),
        height = lines.length * s * 1.02
      const spots: [number, number, number][] = [
        [clamp(x - width / 2, left, Math.max(left, right - width)), f.y + f.r + 1, 0],
        [x + f.r + 4, f.y - height / 2, 7],
        [x - f.r - 4 - width, f.y - height / 2, 7],
      ]
      for (const [bx, by, extra] of spots) {
        if (bx < left - 0.5 || bx + width > right + 0.5 || by + height > t.ground - 2) continue
        const off = Math.abs(bx + width / 2 - x)
        if (off > width / 2 + f.r + 5) continue
        const post = !leafy && Math.abs(bx + width / 2 - t.x) < width / 2 + 7
        const box = { x: bx, y: by, width, height }
        const cost = base + i * 4 + extra + (extra ? 0 : off * 0.25) + (post ? (f.main ? 40 : 22) : 0)
        out.push({ x, fruit, stem, name: { box, lines, size: s }, cost })
      }
    })
  }
  return out.sort((a, b) => a.cost - b.cost)
}

/** The lower edge of the leaves near a wish, where it does not go through a fruit or its name. */
export function edgeOf(fruits: readonly Fruit[], wish: number, slack: number, size: number) {
  let best = { y: wish, cost: Infinity }
  for (let k = -14; k <= 14; k++) {
    const y = wish + (k / 14) * slack
    const cut = fruits.filter((f) => y > f.y - f.r - 12 && y < f.y + f.r + size * 1.6)
    const cost = sum(cut.map((f) => (f.main ? 4 : 1))) + Math.abs(k) * 0.07
    if (cost < best.cost) best = { y, cost }
  }
  return best.y
}

/** Put the capabilities without a gap between the leaves, where there is room. Their height says nothing. */
export function bloom(
  t: Tree,
  nodes: readonly Node[],
  taken: Box[],
  text: TextTools,
  size: number,
  r: number,
  naming: boolean,
) {
  const next = random(t.seed + 'bloom')
  return nodes.map((node): Blossom => {
    let best: Blossom | undefined
    for (let k = 0; k < 240 && !(naming ? best?.name : best); k++) {
      const y = t.top + r * 2 + next() * Math.max(1, t.base - t.top - r * 3 - size)
      const half = spread(t, y) - r * 1.6
      const x = t.x + (next() * 2 - 1) * Math.max(0, half)
      const box = { x: x - r - 1, y: y - r - 1, width: 2 * r + 2, height: 2 * r + 2 }
      if (taken.some((b) => overlap(b, box, 1))) continue
      best ??= { node, x, y, r }
      const width = text.width(node.short, size, 500)
      const label = { x: x - width / 2, y: y + r + 1, width, height: size }
      const edge = Math.min(t.width / 2, spread(t, y + 10) + 4)
      if (
        !naming ||
        k > 200 ||
        label.x < t.x - edge ||
        label.x + width > t.x + edge ||
        label.y + size > t.base
      )
        continue
      if (taken.some((b) => overlap(b, label, 2))) continue
      best = { node, x, y, r, name: { box: label, lines: [node.short], size } }
    }
    const done = best ?? { node, x: t.x, y: t.top + r, r }
    taken.push({ x: done.x - r, y: done.y - r, width: 2 * r, height: 2 * r })
    if (done.name) taken.push(done.name.box)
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

/** The leaves of a tree as three layers of round shapes: dark, middle and light. */
export function leaves(t: Tree): string[] {
  const next = random(t.seed + 'leaves')
  const tall = t.base - t.top
  const unit = clamp(Math.min(t.crown * 0.15, tall * 0.2), Math.min(6, tall * 0.3), 28)
  const rows = Math.max(2, Math.round(tall / (unit * 0.95)))
  const layers: [number, number, number][] = [
    // Size, distance from the edge, move to the light.
    [1.12, 0.86, 0],
    [0.95, 1.35, 0.3],
    [0.8, 1.75, 0.62],
  ]
  return layers.map(([big, inset, light], k) => {
    const out: string[] = []
    for (let i = 0; i <= rows; i++) {
      const y = t.top + unit * inset + ((tall - unit * inset * 1.7) * i) / rows
      const half = Math.max(0, spread(t, y) - unit * inset)
      const across = Math.max(1, Math.round((2 * half) / (unit * 1.05)))
      for (let j = 0; j <= across; j++) {
        const x = stemAt(t, y) - half + (2 * half * j) / across
        const r = unit * big * (0.84 + next() * 0.4)
        const [dx, dy] = [next() - 0.5, next() - 0.5]
        // The light comes from the left. The lightest leaves are at the top left.
        if (k === 2 && j / across + (i / rows) * 0.85 > 0.72 + dx * 0.2) continue
        if (k === 1 && j / across + (i / rows) * 0.6 > 1.28 + dx * 0.2) continue
        out.push(dot([x - unit * light + dx * 5, y - unit * light * 0.8 + dy * unit * 0.5], r))
      }
    }
    return out.join('')
  })
}

/** Small single leaves over the crown and along its edge. */
export function twigs(t: Tree): string {
  const next = random(t.seed + 'twigs')
  const count = clamp(Math.round((t.crown * (t.base - t.top)) / 900), 6, 90)
  return range(count)
    .map(() => {
      const y = t.top + 8 + next() * (t.base - t.top - 14)
      const x = t.x + (next() * 2 - 1) * (spread(t, y) + 2)
      return leaf([x, y], clamp(t.width * 0.05, 4, 8), next() * Math.PI * 2)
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

/** The trunk: wide on the ground, thin in the crown. */
export function trunk(t: Tree) {
  const w = clamp(t.width * 0.05, 3, 11)
  const top = t.top + (t.base - t.top) * 0.18
  const steps = 14
  const ys = range(steps + 1).map((i) => t.ground + 3 + ((top - t.ground - 3) * i) / steps)
  const half = (i: number) => w * (1 - (i / steps) * 0.82) + (i === 0 ? w * 0.9 : i === 1 ? w * 0.16 : 0)
  const side = (s: number) => ys.map((y, i): Point => [stemAt(t, y) + s * half(i), y])
  const l = side(-1),
    r = side(1).reverse()
  const curve = (p: Point[]) =>
    p
      .slice(1)
      .map((q, i) => {
        const a = p[i]
        return 'Q' + n(a[0]) + ' ' + n(a[1]) + ' ' + n((a[0] + q[0]) / 2) + ' ' + n((a[1] + q[1]) / 2)
      })
      .join('') +
    'L' +
    n(p[p.length - 1][0]) +
    ' ' +
    n(p[p.length - 1][1])
  return (
    'M' + n(l[0][0]) + ' ' + n(l[0][1]) + curve(l) + 'L' + n(r[0][0]) + ' ' + n(r[0][1]) + curve(r) + 'Z'
  )
}

/** A branch from the trunk to a fruit. High ones go up, low ones hang down with leaves. */
export function branch(t: Tree, f: Fruit): { line: string; width: number; leaves: string } {
  const end: Point = [f.x, f.y - f.r - 3]
  const low = f.y > t.base - 14
  const dx = f.x - t.x
  const from = low ? Math.min(t.base - 6, f.y - 26) : Math.min(t.base - 4, f.y + Math.abs(dx) * 0.55 + 10)
  const start: Point = [stemAt(t, from), from]
  const bend: Point = low
    ? [f.x + dx * 0.12, start[1] - Math.abs(dx) * 0.12]
    : [f.x - dx * 0.25, end[1] - 10]
  const line = 'M' + start.map(n).join(' ') + 'Q' + bend.map(n).join(' ') + ' ' + end.map(n).join(' ')
  let leaves = ''
  if (low) {
    const next = random(f.node.id + 'twig')
    for (const u of [0.35, 0.5, 0.64, 0.78, 0.9]) {
      const p: Point = [0, 1].map(
        (k) => (1 - u) ** 2 * start[k] + 2 * u * (1 - u) * bend[k] + u ** 2 * end[k],
      ) as Point
      const down = Math.PI / 2 + (next() - 0.5) * 1.2
      leaves += leaf(
        p,
        clamp(t.width * 0.085, 5, 13),
        (u * 10) % 2 < 1 ? down : down - Math.sign(dx || 1) * 1.7,
      )
    }
  }
  return { line, width: clamp(t.width * 0.016, 1, 2.6), leaves }
}
