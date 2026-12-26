import type { Need } from '../model/chain.js'
import type { Node } from '../model/types.js'

/** A graph with numbers in place of nodes, because a large loop needs thousands of searches. */
export interface Graph {
  nodes: readonly Node[]
  /** The links that come in and go out of each node. */
  ins: { x: number; link: Need }[][]
  outs: { x: number; link: Need }[][]
}
export function graphOf(nodes: readonly Node[], links: readonly Need[]): Graph {
  const place = new Map(nodes.map((x, i) => [x, i]))
  const ins: Graph['ins'] = nodes.map(() => []),
    outs: Graph['outs'] = nodes.map(() => [])
  for (const link of links) {
    const from = place.get(link.from),
      to = place.get(link.to)
    if (from === undefined || to === undefined || from === to) continue
    ins[to].push({ x: from, link })
    outs[from].push({ x: to, link })
  }
  return { nodes, ins, outs }
}

/**
 * Put the capabilities in an order in which as few links as possible go back. First the method of
 * Eades, Lin and Smyth, and then each one moves to its best place in the order, some times.
 */
function orderOf({ ins, outs }: Graph, part: readonly number[]): number[] {
  const left = new Set(part)
  const open = new Map(
    part.map((x) => [
      x,
      { in: ins[x].filter((l) => left.has(l.x)).length, out: outs[x].filter((l) => left.has(l.x)).length },
    ]),
  )
  const start: number[] = [],
    end: number[] = []
  while (left.size) {
    let next = -1,
      value = -Infinity
    for (const x of left) {
      const o = open.get(x)!
      const v = o.out ? o.out - o.in : Infinity
      if (v > value) [next, value] = [x, v]
      if (!o.out) break
    }
    ;(open.get(next)!.out ? start : end).push(next)
    left.delete(next)
    for (const l of outs[next]) if (left.has(l.x)) open.get(l.x)!.in--
    for (const l of ins[next]) if (left.has(l.x)) open.get(l.x)!.out--
  }
  const list = [...start, ...end.reverse()]
  const at = new Map(list.map((x, i) => [x, i]))
  for (let round = 0; round < 6; round++) {
    let moved = false
    for (const x of part) {
      const own = at.get(x)!
      // Each supplier behind this place and each customer in front of it is a link back.
      const near = [
        ...ins[x].flatMap((l) => (at.has(l.x) ? [{ p: at.get(l.x)!, w: -l.link.weight }] : [])),
        ...outs[x].flatMap((l) => (at.has(l.x) ? [{ p: at.get(l.x)!, w: l.link.weight }] : [])),
      ].sort((a, b) => a.p - b.p)
      let cost = 0,
        now = 0
      for (const l of near) if (l.w < 0) cost -= l.w
      let best = cost,
        to = 0
      for (const l of near) {
        if (l.w < 0 ? l.p > own : l.p < own) now += Math.abs(l.w)
        cost += l.w
        if (cost < best) [best, to] = [cost, l.p + 1]
      }
      if (best >= now) continue
      if (to > own) to--
      list.splice(own, 1)
      list.splice(to, 0, x)
      for (let i = Math.min(own, to); i <= Math.max(own, to); i++) at.set(list[i], i)
      moved = true
    }
    if (!moved) break
  }
  return list
}

/**
 * The loops that are left, the ones that others wait for first. Without recursion, for any size. `cut` has the
 * numbers of the links that are gone.
 */
export function loopsIn(
  { ins }: Graph,
  gone: readonly boolean[],
  cut: ReadonlySet<number> = new Set(),
): number[][] {
  const seen = new Int32Array(ins.length).fill(-1),
    low = new Int32Array(ins.length)
  const open: number[] = [],
    inside = new Uint8Array(ins.length)
  const parts: number[][] = []
  let clock = 0
  for (let first = 0; first < ins.length; first++) {
    if (gone[first] || seen[first] >= 0) continue
    const way = [{ x: first, next: 0 }]
    while (way.length) {
      const step = way[way.length - 1]
      const { x } = step
      if (!step.next) {
        seen[x] = low[x] = clock++
        open.push(x)
        inside[x] = 1
      }
      if (step.next < ins[x].length) {
        const { x: y, link } = ins[x][step.next++]
        if (gone[y] || cut.has(link.written)) continue
        if (seen[y] < 0) way.push({ x: y, next: 0 })
        else if (inside[y]) low[x] = Math.min(low[x], seen[y])
        continue
      }
      // A node without suppliers comes here at once, and must not start again.
      step.next++
      way.pop()
      if (way.length) low[way[way.length - 1].x] = Math.min(low[way[way.length - 1].x], low[x])
      if (low[x] !== seen[x]) continue
      const part: number[] = []
      for (let y = -1; y !== x; ) {
        y = open.pop()!
        inside[y] = 0
        part.push(y)
      }
      if (part.length > 1) parts.push(part.sort((a, b) => a - b))
    }
  }
  return parts
}

/** Links that go together, because a capability can only start when all of them are gone. */
export interface Release {
  cuts: Need[]
  /** How many capabilities still wait after these cuts. */
  left: number
}

/**
 * The links to cut in a model with a large loop, in the order that helps most. First come the cuts that
 * let at least as many capabilities start as there are links to cut. The rest of the loop is then so
 * dense that only a good order of all its capabilities gives a short list.
 */
export function releases(
  leaves: readonly Node[],
  links: readonly Need[],
  /** Groups wait for their parts only, and nobody can cut that. They do not count as capabilities. */
  groups: ReadonlySet<Node>,
): Release[] {
  const graph = graphOf(leaves, links)
  const { ins, outs } = graph
  const open = ins.map((v) => v.length)
  const started = ins.map(() => false)
  const group = leaves.map((l) => groups.has(l))
  let left = leaves.length - groups.size
  /** The numbers of the links that are cut. One link to a group is a link to each part of it. */
  const gone = new Set<number>()
  const waits = (x: number) => ins[x].filter((l) => !started[l.x] && !gone.has(l.link.written))
  const start = (first: readonly number[]) => {
    const list = [...first]
    for (const x of list) {
      started[x] = true
      if (!group[x]) left--
      for (const l of outs[x])
        if (!gone.has(l.link.written) && --open[l.x] === 0 && !started[l.x]) list.push(l.x)
    }
  }
  start(ins.flatMap((v, x) => (v.length ? [] : [x])))
  const same = new Map<number, number[]>()
  graph.nodes.forEach((_, x) => ins[x].forEach(({ link }) => push(same, link.written, x)))

  const out: Release[] = []
  const cut = (x: number) => {
    const cuts = waits(x).map((l) => l.link)
    // Other parts of the same group lose this supplier too.
    const free: number[] = []
    for (const { written } of cuts) {
      gone.add(written)
      for (const y of same.get(written)!) if (--open[y] === 0 && !started[y]) free.push(y)
    }
    start(free)
    out.push({ cuts, left })
  }
  /** How many can start when this one starts. */
  const less = new Int32Array(leaves.length)
  const gain = (x: number) => {
    const list = [x],
      touched: number[] = []
    for (const y of list)
      for (const l of outs[y]) {
        if (started[l.x] || l.x === x || gone.has(l.link.written)) continue
        less[l.x]++
        touched.push(l.x)
        if (less[l.x] === open[l.x]) list.push(l.x)
      }
    for (const y of touched) less[y] = 0
    return list.length
  }
  for (let round = 0; round < 60 && left; round++) {
    const part = new Int32Array(leaves.length).fill(-1)
    loopsIn(graph, started, gone).forEach((list, i) => list.forEach((x) => (part[x] = i)))
    let best = -1,
      value = 1
    for (let x = 0; x < part.length; x++) {
      if (part[x] < 0 || group[x]) continue
      const wait = waits(x)
      // Another loop that is in front of this one must open first.
      if (wait.some((l) => part[l.x] !== part[x])) continue
      const v = gain(x) / wait.reduce((a, l) => a + l.link.weight, 0)
      if (v > value || (v === value && best < 0)) [best, value] = [x, v]
    }
    if (best < 0) break
    cut(best)
  }
  while (left) {
    const [part] = loopsIn(graph, started, gone)
    for (const x of orderOf(graph, part)) if (!started[x] && !group[x]) cut(x)
  }
  return out
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const list = map.get(key)
  if (list) list.push(value)
  else map.set(key, [value])
}

/**
 * Short loops inside a large one, which have no capability in common. The first ones go through links
 * that the reader can cut, and the next ones through the capabilities with the most links.
 */
export function ringsOf(
  nodes: readonly Node[],
  links: readonly Need[],
  through: readonly Need[],
  most: number,
  /** The capabilities that the rings must have, apart from the first ones. */
  mine: (x: Node) => boolean,
): Node[][] {
  const { outs, ins } = graphOf(nodes, links)
  const place = new Map(nodes.map((x, i) => [x, i]))
  const size = nodes.map((_, i) => ins[i].length + outs[i].length)
  const used = nodes.map(() => false)
  const rings: Node[][] = []
  let count = 0
  /** The shortest way from a to b. Of all the shortest ones, the one with the most links on it. */
  const way = (a: number, b: number, least: number): number[] | undefined => {
    let layer = new Map([[a, { sum: 0, path: [a] }]])
    for (let long = 1; long < 9 && layer.size; long++) {
      const end = long >= least ? layer.get(b) : undefined
      if (end) return end.path
      const next: typeof layer = new Map()
      for (const { sum, path } of layer.values())
        for (const { x, link } of outs[path[path.length - 1]]) {
          if (used[x] || path.includes(x) || (x === b && long + 1 < least)) continue
          // One very large gear must not decide alone.
          const v = sum + Math.min(size[x], 30) + 4 * Math.min(link.weight, 6)
          if (v > (next.get(x)?.sum ?? -1)) next.set(x, { sum: v, path: [...path, x] })
        }
      layer = next
    }
    return undefined
  }
  const keep = (ring: number[] | undefined) => {
    if (!ring) return false
    for (const x of ring) used[x] = true
    rings.push(ring.map((x) => nodes[x]))
    count += ring.length
    return true
  }
  for (const link of through) {
    const from = place.get(link.from),
      to = place.get(link.to)
    if (from !== undefined && to !== undefined && !used[from] && !used[to]) keep(way(to, from, 2))
  }
  const hubs = [...size.keys()]
    .filter((x) => mine(nodes[x]))
    .sort((a, b) => size[b] - size[a] || a - b)
    .slice(0, 80)
  // A ring of three or more is easier to see as a loop than a pair, so pairs come last.
  for (const least of [3, 2])
    for (const hub of hubs) {
      if (count >= most) return rings
      if (used[hub]) continue
      const back = ins[hub].filter((l) => !used[l.x]).sort((a, b) => size[b.x] - size[a.x])
      let best: number[] | undefined
      for (const { x } of back.slice(0, 12)) {
        const ring = way(hub, x, least)
        if (ring && (!best || ring.length < best.length)) best = ring
        if (best?.length === least) break
      }
      keep(best)
    }
  return rings
}
