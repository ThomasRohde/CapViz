import type { Link, Node } from '../model/types.js'
import { area, centroid, clamp, clipHalf, flow, random, range, spanAt, sum } from '../scene/geometry.js'
import type { Point, Polygon } from '../scene/geometry.js'
import { split } from './iceberg-cells.js'

/** For each capability, the ones that supply it. */
export type Suppliers = ReadonlyMap<Node, readonly Node[]>
export function suppliersOf(links: readonly Link[]): Suppliers {
  const out = new Map<Node, Node[]>()
  for (const l of links) {
    const old = out.get(l.to)
    if (old) old.push(l.from)
    else out.set(l.to, [l.from])
  }
  return out
}

/** The number of links from each capability to the nearest one that the customer sees. */
export function stepsBelow(suppliers: Suppliers, seen: readonly Node[]) {
  const steps = new Map<Node, number>(seen.map((l) => [l, 0]))
  let front: Node[] = [...seen]
  for (let depth = 1; front.length; depth++) {
    const next: Node[] = []
    for (const at of front)
      for (const from of suppliers.get(at) ?? [])
        if (!steps.has(from)) {
          steps.set(from, depth)
          next.push(from)
        }
    front = next
  }
  return steps
}

/** Who carries whom, over any number of links. */
export interface Support {
  /** For each capability below the water, the number of capabilities above the water that need it. */
  above: ReadonlyMap<Node, number>
  /** For each capability above the water, the number of capabilities below the water that it needs. */
  below: ReadonlyMap<Node, number>
}
export function supportOf(suppliers: Suppliers, seen: readonly Node[]): Support {
  const above = new Map<Node, number>(),
    below = new Map<Node, number>()
  const top = new Set(seen)
  for (const l of seen) {
    let many = 0
    for (const node of stepsBelow(suppliers, [l]).keys())
      if (!top.has(node)) {
        above.set(node, (above.get(node) ?? 0) + 1)
        many++
      }
    below.set(l, many)
  }
  return { above, below }
}

/** Something with an area in the ice: a capability, or a domain or a group with its capabilities. */
export interface Piece {
  node: Node
  value: number
  leaves: readonly Node[]
  /** The smaller pieces of a large one. */
  parts?: Piece[]
}
export interface Layer {
  nodes: Node[]
  pieces: Piece[]
  value: number
}
export interface Facet extends Piece {
  shape: Polygon
  /** How much light it gets, from 0 to 1. */
  light: number
  facets?: Facet[]
  /** True when a part of the shape is in the air between two peaks. That part is no ice. */
  open?: boolean
}
export interface Cut {
  top: number
  bottom: number
  facets: Facet[]
}
export interface Ice {
  /** The line of the water. */
  water: number
  tip: Cut
  /** The layers of the body, from the water down. */
  body: Cut[]
  /** The block that broke off. */
  loose?: Cut
  outlines: Polygon[]
}

type Outline = readonly (readonly [number, number])[]
// The outlines are parts of the width and the height. The left side comes first, from the top down.
const tipLeft: Outline = [
  [0.44, 0],
  [0.418, 0.13],
  [0.384, 0.225],
  [0.372, 0.33],
  [0.318, 0.4],
  [0.3, 0.52],
  [0.222, 0.565],
  [0.206, 0.69],
  [0.118, 0.735],
  [0.096, 0.86],
  [0.03, 0.905],
  [0, 1],
]
const tipRight: Outline = [
  [0.466, 0.085],
  [0.486, 0.22],
  [0.53, 0.29],
  [0.552, 0.42],
  [0.612, 0.47],
  [0.668, 0.255],
  [0.692, 0.3],
  [0.724, 0.43],
  [0.782, 0.505],
  [0.804, 0.64],
  [0.874, 0.69],
  [0.904, 0.82],
  [0.97, 0.89],
  [1, 1],
]
const bodyLeft: Outline = [
  [0.028, 0.075],
  [0, 0.215],
  [0.034, 0.32],
  [0.046, 0.47],
  [0.112, 0.565],
  [0.138, 0.72],
  [0.232, 0.8],
  [0.272, 0.925],
  [0.36, 1],
]
const bodyRight: Outline = [
  [0.966, 0.055],
  [1, 0.17],
  [0.972, 0.33],
  [0.956, 0.45],
  [0.892, 0.53],
  [0.872, 0.665],
  [0.79, 0.745],
  [0.752, 0.9],
  [0.655, 1],
]
const block: Outline = [
  [0.075, 0.13],
  [0.2, 0.05],
  [0.335, 0.085],
  [0.47, 0],
  [0.6, 0.075],
  [0.78, 0.02],
  [0.93, 0.15],
  [1, 0.4],
  [0.955, 0.66],
  [0.84, 0.77],
  [0.78, 0.94],
  [0.6, 1],
  [0.46, 0.93],
  [0.28, 0.98],
  [0.19, 0.8],
  [0.06, 0.7],
  [0, 0.42],
]

const place = (o: Outline, x: number, y: number, w: number, h: number): Polygon =>
  o.map(([a, b]): Point => [x + a * w, y + b * h])

const turned = (p: Polygon): Polygon => p.map(([x, y]): Point => [y, x])

/** The first places of the facets: columns from left to right, in the order of the list. */
function columnsIn(shape: Polygon, values: readonly number[], attempt = 0): Point[] {
  const all = sum(values)
  const size = area(shape)
  // Each attempt has columns of another width, so it gives another division.
  const cell = Math.sqrt(size / values.length) * [1, 0.86, 1.18, 0.74, 1.36][attempt]
  const side = turned(shape)
  const xs = shape.map((p) => p[0])
  const x1 = Math.max(...xs)
  let x = Math.min(...xs)
  const out: Point[] = []
  let i = 0
  while (i < values.length) {
    const [hi, lo] = spanAt(side, Math.min(x + cell * 0.5, x1 - 0.5))
    const tall = Math.max(1, lo - hi)
    const rows = clamp(Math.round(tall / cell), 1, values.length - i)
    const wide = ((sum(values.slice(i, i + rows)) / all) * size) / tall
    const at = Math.min(x + wide / 2, x1 - 1)
    const [a, b] = spanAt(side, at)
    for (let k = 0; k < rows; k++)
      out.push([at + ((k % 2) - 0.5) * cell * 0.16, a + ((b - a) * (k + 0.5)) / rows])
    i += rows
    x += wide
  }
  return out
}

/** Divide one part of the ice between its pieces. A long list gets a first division, for speed. */
function facetsOf(shape: Polygon, list: readonly Piece[], attempt = 0): Polygon[] {
  if (!list.length) return []
  const values = list.map((q) => q.value)
  const most = 34
  if (list.length <= most) return split(shape, values, columnsIn(shape, values, attempt))
  const parts = Math.ceil(list.length / 26)
  const lists = range(parts).map((k) =>
    list.slice(Math.round((k * list.length) / parts), Math.round(((k + 1) * list.length) / parts)),
  )
  const sizes = lists.map((l) => sum(l.map((q) => q.value)))
  return split(shape, sizes, columnsIn(shape, sizes)).flatMap((p, k) => facetsOf(p, lists[k]))
}

/** Ice breaks into slanted pieces. The division happens in a slanted space, which keeps the areas. */
const flat = 0.92
const slanted = (p: Polygon, slant: number) => p.map(([x, y]): Point => [x * flat + slant * y, y / flat])
const upright = (p: Polygon, slant: number) =>
  p.map(([x, y]): Point => [(x - slant * flat * y) / flat, y * flat])

/** Try a small number of divisions, and keep the one that shows the most names. */
function best(
  shape: Polygon,
  list: readonly Piece[],
  named: (node: Node, shape: Polygon) => number,
  lean: number,
  key?: Node,
) {
  let most = -Infinity,
    found: Polygon[] = []
  const unit = area(shape) / sum(list.map((q) => q.value))
  // More attempts take more time. They follow only when a piece is broken, or when the name that is
  // worth the most has no room. Then its piece goes to the edge, where a name can stand in the water.
  const tries = list.length > 40 ? 1 : 3
  const inside = key && list.find((q) => q.node === key)
  const others = list.filter((q) => q !== inside)
  let done = !inside || list.length > 40
  for (const k of range(5)) {
    if (k >= tries && most > -500 && done) break
    const order = !inside || k < 3 ? list : k === 3 ? [...others, inside] : [inside, ...others]
    const slant = lean * [1, 1, 1, -1, 0.2][k]
    const pieces = facetsOf(slanted(shape, slant), order, k)
    const place = new Map(order.map((q, i) => [q, upright(pieces[i], slant)]))
    const cells = list.map((q) => place.get(q)!)
    const worth = list.map((q, i) => named(q.node, cells[i]) || (q === inside && k > 2 ? 20 : 0))
    if (inside && worth[list.indexOf(inside)]) done = true
    // The names count, but a piece with a wrong area costs more than a name.
    const score =
      sum(worth) -
      2 * list.filter((q, i) => Math.abs(area(cells[i]) / (q.value * unit) - 1) > 0.12).length -
      1000 * cells.filter((p) => leaves(p, shape)).length
    if (score > most) {
      most = score
      found = cells
    }
  }
  return found
}

/** True when a side of the piece goes through the air, from one part of the outline to another. */
const leaves = (p: Polygon, shape: Polygon) =>
  p.some((a, i) => {
    const b = p[(i + 1) % p.length]
    const mid: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    return !holds(shape, mid) && away(shape, mid) > 1
  })

/** The distance from a point to the outline. */
const away = (p: Polygon, [x, y]: Point) =>
  Math.min(
    ...p.map((a, i) => {
      const b = p[(i + 1) % p.length]
      const dx = b[0] - a[0],
        dy = b[1] - a[1]
      const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1)
      return Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y)
    }),
  )

/** True when the point is inside the polygon. */
export const holds = (p: Polygon, [x, y]: Point) =>
  p.reduce((odd, a, i) => {
    const b = p[(i + 1) % p.length]
    return a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0] ? !odd : odd
  }, false)

export interface Space {
  left: number
  right: number
  top: number
  bottom: number
}

/** The height that the words need above the water and below it, also when there is little ice. */
export interface Room {
  above: number
  below: number
}

/** The outline of each part of the ice, at the largest scale that fits in the space. */
export interface Mould {
  /** The pixels for one unit of the measure. */
  scale: number
  water: number
  tip: Polygon
  body?: Polygon
  loose?: Polygon
  /** The heights at which one layer ends and the next one starts. */
  cuts: number[]
}

/**
 * Give the ice its form. All parts have the same scale: one unit of the measure has the same area in
 * the tip, in the body and in the loose block.
 */
export function mould(
  space: Space,
  tip: number,
  body: readonly number[],
  loose: number,
  gap: number,
  room: Room,
): Mould {
  const wide = space.right - space.left
  const tall = space.bottom - space.top
  const under = sum(body)
  const shape = clamp(wide / tall, 0.45, 2.4)
  // Ice with almost everything above the water is a wide mountain, and not a thin needle.
  const heavy = under ? clamp((0.36 - under / (tip + under)) / 0.26, 0, 1) : 0
  const make = (scale: number) => {
    const size = (v: number, aspect: number, full: number, most: number) =>
      Math.min(most, Math.sqrt((v * scale * aspect) / full))
    const own = under ? size(under, 2.5 * shape, 0.78, wide) : 0
    const usual = under ? Math.max(own * 0.84, wide * 0.3) : wide * 0.8
    const wt = size(tip, 2.15 * shape ** 0.7, 0.5, usual + Math.max(0, wide * 0.66 - usual) * heavy)
    const wb = Math.max(own, wt * 0.62 * heavy)
    const wl = loose ? size(loose, 4 * shape ** 0.8, 0.79, wide * 0.72) : 0
    const middle = (space.left + space.right) / 2
    const xb = middle - wb / 2
    const xt = middle - wt * 0.5 - wb * 0.012
    const xl = middle - wl / 2 - wide * 0.02
    // Each outline has a height of one pixel first. Its area is in proportion to the height.
    const tipAt = (h: number, y: number): Polygon => [
      ...place(tipLeft, xt, y, wt, h).reverse(),
      ...place(tipRight, xt, y, wt, h),
    ]
    const bodyAt = (h: number, y: number): Polygon => [
      ...place(bodyLeft, xb, y, wb, h).reverse(),
      [xt - wt * 0.012, y],
      [xt + wt * 1.012, y],
      ...place(bodyRight, xb, y, wb, h),
    ]
    const looseAt = (h: number, y: number) => place(block, xl, y, wl, h)
    const ht = (tip * scale) / area(tipAt(1, 0))
    const hb = under ? (under * scale) / area(bodyAt(1, 0)) : 0
    const hl = loose ? (loose * scale) / area(looseAt(1, 0)) : 0
    const deep = hb + (hl ? gap + hl : 0)
    return {
      tipAt,
      bodyAt,
      looseAt,
      ht,
      hb,
      hl,
      height: Math.max(ht, room.above) + Math.max(deep, room.below),
    }
  }
  let lo = 0,
    hi = (wide * tall * 2) / (tip + under + loose)
  for (let i = 0; i < 50; i++) {
    const m = (lo + hi) / 2
    if (make(m).height <= tall) lo = m
    else hi = m
  }
  const ice = make(lo)
  const water = space.top + Math.max(ice.ht, room.above)
  const depth = water + ice.hb
  const whole = under ? ice.bodyAt(ice.hb, water) : undefined
  // Cut the body where the area above the cut is the sum of the layers above it.
  const cuts = [water]
  let above = 0
  body.forEach((v, i) => {
    above += v
    if (i === body.length - 1) return cuts.push(depth)
    let a = water,
      z = depth
    for (let k = 0; k < 40; k++) {
      const m = (a + z) / 2
      if (area(clipHalf(whole!, 0, 1, m)) < above * lo) a = m
      else z = m
    }
    return cuts.push((a + z) / 2)
  })
  return {
    scale: lo,
    water,
    tip: ice.tipAt(ice.ht, water - ice.ht),
    body: whole,
    loose: loose ? ice.looseAt(ice.hl, depth + (under ? gap : gap * 1.4)) : undefined,
    cuts,
  }
}

/** Divide the ice between its pieces. */
export function freeze(
  form: Mould,
  tip: Layer,
  body: readonly Layer[],
  loose: Layer,
  /** What a name in this facet is worth, or 0 when it does not fit. The division with the most wins. */
  named: (node: Node, shape: Polygon) => number,
  /** The capability that must have a name when it is possible. */
  key?: Node,
): Ice {
  const { water, cuts, scale, body: whole, loose: lone } = form
  const depth = cuts[cuts.length - 1]
  const layers = body.map((_, i) => clipHalf(clipHalf(whole!, 0, 1, cuts[i + 1]), 0, -1, -cuts[i]))
  const parts = [
    { shape: form.tip, pieces: tip.pieces, lean: 0.42 },
    ...layers.map((shape, i) => ({
      shape,
      pieces: body[i].pieces,
      lean: i % 2 ? -0.4 : 0.36,
    })),
    ...(lone ? [{ shape: lone, pieces: loose.pieces, lean: -0.42 }] : []),
  ].map((p) => {
    const cells = best(p.shape, p.pieces, named, p.lean, key)
    // The small pieces of a large one.
    const inner = p.pieces.map((q, i) =>
      (q.parts ? facetsOf(slanted(cells[i], p.lean), q.parts) : []).map((v) => upright(v, p.lean)),
    )
    return { ...p, cells, inner }
  })
  // The body has straight cuts between its layers. A soft flow turns them into broken ones, and it
  // keeps the areas. Small pieces get a small flow.
  const held = tip.value + sum(body.map((b) => b.value))
  const k = clamp(Math.sqrt(scale * held) / 600, 0.3, 1.2)
  const size = (l: Layer) => sum(l.pieces.map((q) => q.parts?.length ?? 1))
  const count = size(tip) + sum(body.map(size))
  const piece = Math.sqrt((scale * held) / count)
  const warp = flow('ice', Math.min(5 * k, piece * 0.075), 0.8 * k)
  // The line of the water stays straight, and no ice of the body comes above it.
  const move = (p: Point): Point => {
    if (p[1] < water + 0.01 || p[1] > depth + 0.01) return p
    const [x, y] = warp(p)
    return [x, Math.max(water, y)]
  }
  const join = joiner(parts.flatMap((p) => [...p.cells.flat(), ...p.inner.flat(2), ...p.shape]))
  const bend = (p: Polygon) => join(p).map(move)
  const cut = (i: number, top: number, bottom: number): Cut => {
    const { shape, pieces, cells, inner } = parts[i]
    const xs = shape.map((p) => p[0])
    const x0 = Math.min(...xs),
      x1 = Math.max(...xs)
    const lit = (node: Node, cell: Polygon) => {
      const [x, y] = centroid(cell)
      return lightOn(node, (x - x0) / (x1 - x0), (y - top) / (bottom - top), i ? bodyRidges : tipRidges)
    }
    return {
      top,
      bottom,
      facets: pieces.map((q, n) => {
        const light = lit(q.node, cells[n])
        return {
          ...q,
          shape: bend(cells[n]),
          light,
          open: !i && leaves(cells[n], shape),
          // A part without a value has no shape of its own.
          facets: q.parts?.flatMap((v, k) => {
            const own = inner[n][k]
            if (!own) return []
            const change = (random('plane' + v.node.id)() - 0.5) * 0.3
            return [
              {
                ...v,
                shape: bend(own),
                open: !i && leaves(own, shape),
                light: clamp(light + change, 0, 1),
              },
            ]
          }),
        }
      }),
    }
  }
  const span = (p: Polygon) => p.map((q) => q[1])
  return {
    water,
    tip: cut(0, Math.min(...span(form.tip)), water),
    body: body.map((_, i) => cut(i + 1, cuts[i], cuts[i + 1])),
    loose: lone && cut(parts.length - 1, Math.min(...span(lone)), Math.max(...span(lone))),
    outlines: [parts[0].shape, ...(whole ? [whole] : []), ...(lone ? [lone] : [])].map(bend),
  }
}

/** Add the corners of other shapes that are on a side of this one, so that no gap opens between them. */
function joiner(all: readonly Point[]) {
  const corners = [...all].sort((a, b) => a[0] - b[0])
  /** The place of the first corner that is not left of `x`. */
  const from = (x: number) => {
    let lo = 0,
      hi = corners.length
    while (lo < hi) {
      const m = (lo + hi) >> 1
      if (corners[m][0] < x) lo = m + 1
      else hi = m
    }
    return lo
  }
  return (p: Polygon): Polygon =>
    p.flatMap((a, i) => {
      const b = p[(i + 1) % p.length]
      const dx = b[0] - a[0],
        dy = b[1] - a[1]
      const long = Math.hypot(dx, dy)
      if (long < 0.5) return [a]
      const on: { t: number; q: Point }[] = []
      const end = Math.max(a[0], b[0]) + 0.05
      const [low, high] = [Math.min(a[1], b[1]) - 0.05, Math.max(a[1], b[1]) + 0.05]
      for (let k = from(Math.min(a[0], b[0]) - 0.05); k < corners.length && corners[k][0] <= end; k++) {
        const q = corners[k]
        if (q[1] < low || q[1] > high) continue
        const t = ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / long / long
        if (t < 0.5 / long || t > 1 - 0.5 / long) continue
        if (Math.abs((q[0] - a[0]) * dy - (q[1] - a[1]) * dx) / long < 0.05) on.push({ t, q })
      }
      on.sort((x, y) => x.t - y.t)
      return [a, ...on.filter((o, k) => !k || (o.t - on[k - 1].t) * long > 0.5).map((o) => o.q)]
    })
}

/**
 * How much light a facet gets. The light comes from the left, so the ice is bright up to a ridge and
 * dark behind it. The tip has a second peak with its own ridge.
 */
function lightOn(node: Node, x: number, y: number, ridges: readonly (readonly [number, number])[]) {
  const next = random('light' + node.id)
  const lit = ridges.some(([from, to]) => x > from && x < to + 0.05 * y)
  const deep = ridges.some(([, to]) => x > to && x < to + 0.12)
  return clamp((lit ? 0.8 : deep ? 0.16 : 0.34) + (next() - 0.5) * 0.36, 0, 1)
}
const tipRidges = [
  [0, 0.44],
  [0.6, 0.67],
] as const
const bodyRidges = [
  [0, 0.4],
  [0.68, 0.8],
] as const
