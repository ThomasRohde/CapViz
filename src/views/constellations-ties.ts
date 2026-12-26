import type { Item, Node } from '../model/types.js'
import { random, range, sum } from '../scene/geometry.js'
import type { Data } from './view.js'

/** Two capabilities that work together, and what they share. */
export interface Tie {
  a: Node
  b: Node
  weight: number
  /** True when one needs the other. */
  linked: boolean
  /** The journeys, products, programmes and systems that use both. */
  items: Item[]
}

export const tieSets = ['journeys', 'products', 'programmes', 'systems'] as const

/**
 * The capabilities that an item names one by one. An item can also name a full group. That says
 * nothing about the parts of the group: it only repeats the organisation chart.
 */
export const named = (item: Item): Node[] => {
  const uses = new Map<unknown, number>()
  for (const s of item.steps) uses.set(s.data, (uses.get(s.data) ?? 0) + 1)
  return [...new Set(item.steps.filter((s) => uses.get(s.data) === 1).map((s) => s.node))]
}

/**
 * All ties. An item with few capabilities says more than one that everybody uses, so each capability
 * shares a weight of one between all the others in the item. A link is an item for two.
 */
export function tiesOf(data: Data): Tie[] {
  const found = new Map<string, Tie>()
  const tie = (p: Node, q: Node) => {
    const [a, b] = p.index < q.index ? [p, q] : [q, p]
    const key = a.index + ' ' + b.index
    if (!found.has(key)) found.set(key, { a, b, weight: 0, linked: false, items: [] })
    return found.get(key)!
  }
  const usual = sum(data.links.map((l) => l.weight)) / Math.max(1, data.links.length) || 1
  for (const l of data.links) {
    const t = tie(l.from, l.to)
    t.weight += l.weight / usual
    t.linked = true
  }
  for (const key of tieSets)
    for (const item of data.set(key)?.items ?? []) {
      const nodes = named(item)
      nodes.forEach((a, i) =>
        nodes.slice(i + 1).forEach((b) => {
          const t = tie(a, b)
          t.weight += 1 / (nodes.length - 1)
          t.items.push(item)
        }),
      )
    }
  return [...found.values()].filter((t) => t.weight > 0)
}

type Graph = Map<number, number>[]

/**
 * One run of the Louvain method. Each node goes to the neighbour group where it has more ties than
 * chance gives, then the groups become nodes, until nothing moves.
 */
function louvain(start: Graph, resolution: number, next: () => number, rounds: number) {
  let graph = start
  let own = graph.map(() => 0)
  let member = graph.map((_, i) => i)
  for (;;) {
    const degree = graph.map((m, i) => sum([...m.values()]) + own[i])
    const all = sum(degree) || 1
    const group = graph.map((_, i) => i)
    const total = [...degree]
    const order = range(graph.length)
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1))
      ;[order[i], order[j]] = [order[j], order[i]]
    }
    let changed = false
    for (let round = 0, moved = true; moved && round < rounds; round++) {
      moved = false
      for (const i of order) {
        const old = group[i]
        total[old] -= degree[i]
        const ties = new Map([[old, 0]])
        for (const [j, w] of graph[i]) ties.set(group[j], (ties.get(group[j]) ?? 0) + w)
        const gain = (g: number) => ties.get(g)! - (resolution * total[g] * degree[i]) / all
        let best = old
        for (const g of ties.keys()) if (gain(g) > gain(best) + 1e-9) best = g
        total[best] += degree[i]
        group[i] = best
        if (best !== old) moved = changed = true
      }
    }
    if (!changed) break
    const ids = [...new Set(group)]
    const at = new Map(ids.map((g, i) => [g, i]))
    const merged: Graph = ids.map(() => new Map())
    const inner = ids.map(() => 0)
    graph.forEach((m, i) => {
      const a = at.get(group[i])!
      inner[a] += own[i]
      for (const [j, w] of m) {
        const b = at.get(group[j])!
        if (a === b) inner[a] += w
        else merged[a].set(b, (merged[a].get(b) ?? 0) + w)
      }
    })
    member = member.map((g) => at.get(group[g])!)
    graph = merged
    own = inner
  }
  return member
}

/** How much stronger the ties inside the groups are than chance gives. */
function quality(graph: Graph, member: readonly number[], resolution: number) {
  const total = new Map<number, number>()
  let inside = 0,
    all = 0
  graph.forEach((m, i) => {
    for (const [j, w] of m) {
      all += w
      if (member[i] === member[j]) inside += w
      total.set(member[i], (total.get(member[i]) ?? 0) + w)
    }
  })
  if (!all) return 0
  return inside / all - resolution * sum([...total.values()].map((t) => (t / all) ** 2))
}

/** The connected parts of a group, so that lines can join all its stars. */
function parts(graph: Graph, nodes: readonly number[]) {
  const left = new Set(nodes)
  const out: number[][] = []
  for (const s of nodes) {
    if (!left.delete(s)) continue
    const part = [s]
    for (const i of part) for (const j of graph[i].keys()) if (left.delete(j)) part.push(j)
    out.push(part.sort((a, b) => a - b))
  }
  return out
}

/**
 * Groups of capabilities with more ties inside than outside. A higher resolution gives smaller groups.
 * It goes up from `first` until no group has more than `most` capabilities.
 */
export function groupsOf(size: number, ties: readonly Tie[], most: number, first: number): number[][] {
  const graph: Graph = range(size).map(() => new Map())
  for (const t of ties) {
    graph[t.a.index].set(t.b.index, t.weight)
    graph[t.b.index].set(t.a.index, t.weight)
  }
  // A very large model gets few runs and large steps, so that the work has a limit.
  const huge = size > 1000
  const runs = huge ? 1 : size > 200 ? 2 : 10
  const dense = ties.length > 100_000
  const rounds = dense ? 4 : 40
  let result: number[][] = []
  for (
    let resolution = first;
    resolution < (huge ? 40 : 3.6);
    resolution = huge ? resolution * (dense ? 3.6 : 1.9) : resolution + (size > 200 ? 0.8 : 0.15)
  ) {
    let best = -Infinity
    for (let run = 0; run < runs; run++) {
      const member = louvain(graph, resolution, random('sky' + run), rounds)
      const q = quality(graph, member, resolution)
      if (q <= best + 1e-9) continue
      best = q
      const groups = new Map<number, number[]>()
      member.forEach((g, i) => groups.set(g, [...(groups.get(g) ?? []), i]))
      result = [...groups.values()].flatMap((g) => parts(graph, g))
    }
    if (result.every((g) => g.length <= most)) break
  }
  return result.sort((a, b) => b.length - a.length || a[0] - b[0])
}
