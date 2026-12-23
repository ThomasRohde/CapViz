import type { Item, Node } from '../model/types.js'

/** The part of the capabilities of two items that is in both, from 0 to 1. */
export function alike(a: ReadonlySet<Node>, b: ReadonlySet<Node>) {
  let both = 0
  for (const l of a) if (b.has(l)) both++
  const all = a.size + b.size - both
  return all ? both / all : 0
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
