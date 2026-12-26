import type { Node } from '../model/types.js'
import { sum } from '../scene/geometry.js'
import type { Box } from '../scene/geometry.js'
import { pack } from './balance-crate.js'

/**
 * A neat pile of weights. Each row stands on the row below it, and the heaviest weights are at the
 * bottom. The area of a weight is exact. The sides of the pile follow the chains of the pan, so two
 * piles with the same weight have the same shape, whatever the number of their weights.
 */

export interface Weight {
  /** A capability, or a domain when the weight has parts. */
  node: Node
  value: number
  /** The small capabilities of the domain that share this weight. */
  parts?: readonly Weight[]
}
/** The width of a pile at a height above the pan is `base - slope * height`. */
export interface Outline {
  base: number
  slope: number
  /** The space between two weights in a row. */
  gap: number
}
export interface Stone extends Weight {
  /** The middle of the pan is at 0, 0, and the pile goes up. */
  box: Box
}

/** The height of a pile with this area. */
export function heightFor(area: number, o: Outline) {
  const root = o.base ** 2 - 2 * o.slope * area
  return root > 0 ? (o.base - Math.sqrt(root)) / o.slope : o.base / o.slope
}
/** The area of a pile with this height. */
export const areaFor = (height: number, o: Outline) => o.base * height - (o.slope * height ** 2) / 2

/** The cost of a weight with this shape. A good shape has room for the name. */
export type Taste = (w: Weight, width: number, height: number) => number

/** The most weights in one row. */
const most = 24

/**
 * The height of a row with this area. `full` is the height when the row fills its place in the pile.
 * Nothing stands on the highest row, so that one can be shorter than its place, and one weight alone
 * does not become a long bar. Near the point of a pile no weight becomes a stick.
 */
function rowHeight(full: number, area: number, count: number, highest: boolean) {
  const good = Math.sqrt(area / count / 1.4)
  return Math.min(highest ? Math.max(full, good) : full, good * 1.5)
}

/**
 * Divide the list into rows. The height of each border comes from the area below it, so the cost of a
 * row does not depend on the other rows, and the best division is easy to find.
 */
function rowsOf(
  list: readonly Weight[],
  scale: number,
  o: Outline,
  taste: Taste,
  /** The first weights of the rows in a pile like this one. The new rows start there too, if they can. */
  before?: ReadonlySet<Node>,
): Weight[][] {
  const below = [0]
  for (const w of list) below.push(below[below.length - 1] + w.value * scale)
  const high = below.map((a) => heightFor(a, o))
  const cost = [0],
    from = [0]
  for (let j = 1; j <= list.length; j++) {
    cost[j] = Infinity
    for (let i = Math.max(0, j - most); i < j; i++) {
      if (high[j] <= high[i]) continue
      const area = below[j] - below[i],
        count = j - i
      const free = area / (high[j] - high[i]) - (count - 1) * o.gap
      if (free < count * 4) continue
      const full = area / free
      // Stop early when the weights are already much too narrow.
      if (free / count < full * 0.35 && count > 1) continue
      const height = rowHeight(full, area, count, j === list.length)
      let v =
        cost[i] + 0.12 + Math.abs(Math.log(height / full)) + (before && !before.has(list[i].node) ? 0.8 : 0)
      for (let k = i; k < j && v < cost[j]; k++)
        v += taste(list[k], (list[k].value * scale) / height, height)
      if (v < cost[j]) {
        cost[j] = v
        from[j] = i
      }
    }
    if (cost[j] === Infinity) {
      cost[j] = cost[j - 1] + 9
      from[j] = j - 1
    }
  }
  const rows: Weight[][] = []
  for (let j = list.length; j > 0; j = from[j]) rows.unshift(list.slice(from[j], j))
  return rows
}

/** The space between a pile and the chains. It is less than zero when a corner goes through a chain. */
export const clearance = (stones: readonly Stone[], chain: (height: number) => number) =>
  Math.min(Infinity, ...stones.map(({ box: b }) => chain(-b.y) - Math.max(-b.x, b.x + b.width)))

/** The number of steps between two arrangements is larger when the number on the left is larger. */
const stride = 1.4

/**
 * The rows of both piles for each number of weights on the left. One weight goes over with each step,
 * and the others must stay where they are. So the rows do not start again for each number. They are made
 * for `level`, the best number, and for some numbers on both sides of it. The numbers between use the
 * rows of the next one, without the weights that are on the other pan.
 */
export function arrange(
  list: readonly Weight[],
  left: number,
  level: number,
  /** The number of weights that stand alone. The others are together by domain. */
  single: number,
  /** The scale and the outline of a pile when this number of weights is on the left. */
  shapeAt: (side: 0 | 1, left: number) => { o: Outline; scale: number },
  taste: Taste,
  keep: (key: string, make: () => Weight[][]) => Weight[][],
): [Weight[][], Weight[][]] {
  if (!list.length) return [[], []]
  const starts = (rows: readonly Weight[][]) => new Set(rows.map((r) => r[0].node))
  if (single < list.length) {
    // Shared weights are few, but each step changes their size. So the rows start again, near the old ones.
    const own = (side: 0 | 1, k: number): Weight[][] =>
      keep(side + ' ' + k, () => {
        const { o, scale } = shapeAt(side, k)
        const range = (at: number) => (side ? ([at, list.length] as const) : ([0, at] as const))
        const like = pack(list, single, ...range(level)).slice(side ? Math.max(0, single - level) : single)
        const before = k === level ? undefined : starts(own(side, level))
        return rowsOf(pack(list, single, ...range(k), like), scale, o, taste, before)
      })
    return [own(0, left), own(1, left)]
  }
  const up = [level],
    down = [level]
  while (up[up.length - 1] < list.length)
    up.push(Math.min(list.length, Math.ceil(up[up.length - 1] * stride)))
  while (down[down.length - 1] > 1) down.push(Math.floor(down[down.length - 1] / stride))
  const nearer = (k: number) => (k > level ? up[up.indexOf(k) - 1] : down[down.indexOf(k) - 1])
  /** The rows of one side when `k` weights are on the left. */
  const made = (side: 0 | 1, k: number): Weight[][] =>
    keep(side + ' ' + k, () => {
      const { o, scale } = shapeAt(side, k)
      const before = k === level ? undefined : starts(made(side, nearer(k)))
      return rowsOf(side ? list.slice(k) : list.slice(0, k), scale, o, taste, before)
    })
  const place = new Map(list.map((w, i) => [w, i]))
  const only = (rows: readonly Weight[][], test: (i: number) => boolean) =>
    rows.map((r) => r.filter((w) => test(place.get(w)!))).filter((r) => r.length)

  const first = only(made(0, up.find((k) => k >= left) ?? list.length), (i) => i < left)
  const from = left >= level ? [...up].reverse().find((k) => k <= left)! : down.find((k) => k <= left)!
  const all = made(1, from)
  const second = only(all, (i) => i >= left)
  // A lowest row that has lost most of its weights becomes a part of the row above it.
  const full = all.find((r) => r.includes(second[0]?.[0]))
  if (second.length > 1 && full && second[0].length < full.length * 0.55)
    second.splice(0, 2, [...second[0], ...second[1]])
  return [first, second]
}

/** Put the weights on a pan. `scale` is the area for one unit of money. */
export function pile(rows: readonly Weight[][], scale: number, o: Outline): Stone[] {
  let low = 0
  return rows.flatMap((row, i) => {
    const area = sum(row.map((w) => w.value)) * scale
    // The gaps are not a part of the weights, so a row with many gaps is a little higher.
    const free = Math.max(o.base * 0.05, o.base - o.slope * low - (row.length - 1) * o.gap)
    const root = free ** 2 - 2 * o.slope * area
    const full = root > 0 ? (free - Math.sqrt(root)) / o.slope : (2 * area) / free
    const height = rowHeight(full, area, row.length, i === rows.length - 1)
    let x = -(area / height + (row.length - 1) * o.gap) / 2
    const y = -low - height
    low += height
    return row.map((w): Stone => {
      const box = { x, y, width: (w.value * scale) / height, height }
      x += box.width + o.gap
      return { ...w, box }
    })
  })
}
