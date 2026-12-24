import type { Item, Node } from '../model/types.js'

/** The part of the capabilities of two items that is in both, from 0 to 1. */
export function alike(a: ReadonlySet<Node>, b: ReadonlySet<Node>) {
  let both = 0
  for (const l of a) if (b.has(l)) both++
  const all = a.size + b.size - both
  return all ? both / all : 0
}

/** What the items of a set have in common. */
export interface Kin {
  /** For each item, the largest part that it has in common with another item. */
  best: number[]
  /** For each item, the other item with that part, or -1. */
  with: number[]
  /** The number of items that have each capability. */
  uses: ReadonlyMap<Node, number>
}

/** Compare each item with the items that have one of its capabilities. This is quick for long lists too. */
export function kin(items: readonly Item[]): Kin {
  const users = new Map<Node, number[]>()
  items.forEach((item, i) => {
    for (const l of new Set(item.nodes)) {
      const have = users.get(l)
      if (have) have.push(i)
      else users.set(l, [i])
    }
  })
  const best: number[] = [],
    near: number[] = []
  items.forEach((item, i) => {
    const both = new Map<number, number>()
    for (const l of item.nodes)
      for (const j of users.get(l)!) if (j !== i) both.set(j, (both.get(j) ?? 0) + 1)
    let share = 0,
      other = -1
    for (const [j, same] of both) {
      const s = same / (item.nodes.length + items[j].nodes.length - same)
      if (s > share + 1e-9 || (s > share - 1e-9 && j < other)) {
        share = s
        other = j
      }
    }
    best.push(share)
    near.push(other)
  })
  return { best, with: near, uses: new Map([...users].map(([l, have]) => [l, have.length])) }
}

/** The items to show when there is no room for all: the ones with the most in common, and then the largest. */
export function pickItems(items: readonly Item[], { best }: Kin, room: number): Item[] {
  if (items.length <= room) return [...items]
  const rank = items.map((_, i) => i)
  const first = (i: number) => items[i].nodes[0].index
  rank.sort(
    (a, b) =>
      (Math.abs(best[b] - best[a]) > 1e-9 ? best[b] - best[a] : 0) ||
      items[b].nodes.length - items[a].nodes.length ||
      first(a) - first(b) ||
      a - b,
  )
  const keep = new Set(rank.slice(0, room))
  return items.filter((_, i) => keep.has(i))
}

/** A join of two branches. A branch without `parts` is one item. */
export interface Branch {
  items: number[]
  /** How much the two parts have in common, from 0 to 1. For one item, it is 1. */
  share: number
  parts?: readonly [Branch, Branch]
}

/**
 * Put items that are alike beside each other. Each step joins the two branches with the most in
 * common, by the mean of all their pairs. When two branches join, they turn so that the most equal
 * ends touch.
 */
export function cluster(items: readonly Item[]): { root: Branch; share: number[][] } {
  const sets = items.map((i) => new Set(i.nodes))
  const share = sets.map((a, i) => sets.map((b, j) => (i === j ? 1 : alike(a, b))))
  let open: Branch[] = items.map((_, i) => ({ items: [i], share: 1 }))
  const mean = (a: Branch, b: Branch) => {
    let all = 0
    for (const i of a.items) for (const j of b.items) all += share[i][j]
    return all / a.items.length / b.items.length
  }
  while (open.length > 1) {
    let best = -1,
      pair: [number, number] = [0, 1]
    for (let i = 0; i < open.length; i++)
      for (let j = i + 1; j < open.length; j++) {
        const s = mean(open[i], open[j])
        if (s > best + 1e-9) {
          best = s
          pair = [i, j]
        }
      }
    const [a, b] = pair.map((i) => open[i])
    const ends = [
      [a, b],
      [turn(a), b],
      [a, turn(b)],
      [turn(a), turn(b)],
    ] as const
    const touch = ([x, y]: readonly [Branch, Branch]) => share[x.items[x.items.length - 1]][y.items[0]]
    const parts = ends.reduce((x, y) => (touch(y) > touch(x) + 1e-9 ? y : x))
    open = open.filter((_, i) => i !== pair[0] && i !== pair[1])
    open.push({ items: [...parts[0].items, ...parts[1].items], share: best, parts })
  }
  return { root: open[0], share }
}

const turn = (b: Branch): Branch =>
  b.parts
    ? { items: [...b.items].reverse(), share: b.share, parts: [turn(b.parts[1]), turn(b.parts[0])] }
    : b
