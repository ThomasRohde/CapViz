import type { Link, Node } from '../model/types.js'

/** A group of capabilities where each one needs all the others, directly or through others. */
export interface Loop {
  nodes: Node[]
  /** The links between these capabilities. */
  links: Link[]
  /** The longest closed way that goes through the first cut. Each one supplies the next one. */
  ring: Node[]
  /** The links to cut, the best one first. Without them, no loop is left in this group. */
  cuts: Link[]
}

export interface Waits {
  loops: Loop[]
  inside: ReadonlySet<Node>
  /** Capabilities that are not in a loop, but need one that is. */
  behind: Node[]
  /**
   * Chains of capabilities that do not wait for a loop, from the first supplier. The first one is the
   * longest, and each capability is in one chain.
   */
  trains: Node[][]
}

const group = (nodes: Iterable<Node>, links: readonly Link[]) => {
  const map = new Map<Node, Node[]>([...nodes].map((x) => [x, []]))
  for (const l of links) map.get(l.from)?.push(l.to)
  return map
}

/** The parts of a graph where each node reaches all the others (Tarjan). Only parts with two or more. */
function strong(nodes: Iterable<Node>, links: readonly Link[]): Node[][] {
  const out = group(nodes, links)
  const order = new Map<Node, number>(),
    low = new Map<Node, number>()
  const stack: Node[] = [],
    open = new Set<Node>()
  const parts: Node[][] = []
  const visit = (x: Node) => {
    order.set(x, order.size)
    low.set(x, order.get(x)!)
    stack.push(x)
    open.add(x)
    for (const y of out.get(x)!) {
      if (!out.has(y)) continue
      if (!order.has(y)) visit(y)
      if (open.has(y)) low.set(x, Math.min(low.get(x)!, low.get(y)!))
    }
    if (low.get(x) !== order.get(x)) return
    const part: Node[] = []
    for (;;) {
      const y = stack.pop()!
      open.delete(y)
      part.push(y)
      if (y === x) break
    }
    if (part.length > 1) parts.push(part.sort((a, b) => a.index - b.index))
  }
  for (const x of out.keys()) if (!order.has(x)) visit(x)
  return parts
}

/** How many nodes are still in a loop. */
const stuck = (nodes: readonly Node[], links: readonly Link[]) =>
  strong(nodes, links).reduce((a, p) => a + p.length, 0)

/** The links that open the loops most when only one of them goes. A weak link is easier to cut. */
function best(nodes: readonly Node[], links: readonly Link[]) {
  const tries = links.map((link) => ({
    link,
    left: stuck(
      nodes,
      links.filter((l) => l !== link),
    ),
  }))
  const left = Math.min(...tries.map((t) => t.left))
  const good = tries.filter((t) => t.left === left)
  const weight = Math.min(...good.map((t) => t.link.weight))
  return good.filter((t) => t.link.weight === weight).map((t) => t.link)
}

/** The longest way from `a` to `b` without a repeat. The search stops after a number of steps. */
function way(out: ReadonlyMap<Node, Node[]>, a: Node, b: Node, most: number): Node[] {
  let found: Node[] = [],
    steps = 4000
  const path = [a],
    used = new Set(path)
  const goal = Math.min(most, out.size)
  const visit = (x: Node) => {
    if (steps-- < 0 || found.length >= goal) return
    if (x === b) {
      if (path.length > found.length) found = [...path]
      return
    }
    if (path.length >= goal) return
    for (const y of out.get(x)!) {
      if (used.has(y)) continue
      used.add(y)
      path.push(y)
      visit(y)
      path.pop()
      used.delete(y)
    }
  }
  visit(a)
  if (found.length) return found
  // All ways are longer than the limit, so take the shortest one.
  const before = new Map<Node, Node>([[a, a]])
  for (const x of before.keys()) for (const y of out.get(x)!) if (!before.has(y)) before.set(y, x)
  found = [b]
  while (found[0] !== a) found.unshift(before.get(found[0])!)
  return found
}

/**
 * A small list of links that opens all loops of a large group. It puts the capabilities in an order in
 * which most links go forward, and then keeps only the links back that are necessary.
 */
function enough(nodes: readonly Node[], links: readonly Link[]): Link[] {
  const left = new Set(nodes)
  const start: Node[] = [],
    end: Node[] = []
  while (left.size) {
    const inside = links.filter((l) => left.has(l.from) && left.has(l.to))
    const balance = new Map([...left].map((x) => [x, { out: 0, in: 0 }]))
    for (const l of inside) {
      balance.get(l.from)!.out++
      balance.get(l.to)!.in++
    }
    const all = [...balance]
    const next =
      all.find(([, b]) => !b.out) ?? all.reduce((a, b) => (b[1].out - b[1].in > a[1].out - a[1].in ? b : a))
    if (next[1].out) start.push(next[0])
    else end.unshift(next[0])
    left.delete(next[0])
  }
  const order = new Map([...start, ...end].map((x, i) => [x, i]))
  const kept = links.filter((l) => order.get(l.from)! < order.get(l.to)!)
  return links.filter((l) => {
    if (kept.includes(l)) return false
    if (reach(group(nodes, kept), [l.to]).has(l.from)) return true
    kept.push(l)
    return false
  })
}

function open(nodes: Node[], all: readonly Link[], most: number): Loop {
  const inside = new Set(nodes)
  const links = all.filter((l) => inside.has(l.from) && inside.has(l.to))
  const out = group(nodes, links)
  const first = best(nodes, links)
  const rings = first
    .map((link) => ({ link, ring: way(out, link.to, link.from, most) }))
    .sort((a, b) => b.ring.length - a.ring.length)
  const { link, ring } = rings[0]
  const cuts = [link]
  let rest = links.filter((l) => l !== link)
  // One link after the other is best for a small group. For a large one, that is slow and not better.
  if (links.length > 40) {
    cuts.push(...enough(nodes, rest))
    rest = []
  }
  while (stuck(nodes, rest)) {
    const next = best(nodes, rest)
    // A cut that the picture can show comes first.
    const near = next.find((l) => {
      const i = ring.indexOf(l.from)
      return i >= 0 && ring[(i + 1) % ring.length] === l.to
    })
    const cut = near ?? next[0]
    cuts.push(cut)
    rest = rest.filter((l) => l !== cut)
  }
  return { nodes, links, ring, cuts }
}

/** All nodes that a start reaches. */
function reach(out: ReadonlyMap<Node, Node[]>, start: Iterable<Node>) {
  const seen = new Set<Node>()
  const queue = [...start]
  while (queue.length)
    for (const y of out.get(queue.pop()!) ?? [])
      if (!seen.has(y)) {
        seen.add(y)
        queue.push(y)
      }
  return seen
}

/** The longest chain in a graph without loops. */
function chain(nodes: readonly Node[], links: readonly Link[]): Node[] {
  const out = group(nodes, links)
  const done = new Map<Node, Node[]>()
  const visit = (x: Node): Node[] => {
    const old = done.get(x)
    if (old) return old
    let rest: Node[] = []
    for (const y of out.get(x)!) if (out.has(y) && visit(y).length > rest.length) rest = visit(y)
    const mine = [x, ...rest]
    done.set(x, mine)
    return mine
  }
  return nodes.reduce<Node[]>((a, x) => (visit(x).length > a.length ? visit(x) : a), [])
}

/** The capabilities that wait when only these links are left. */
export interface Waiting {
  /** In a loop. */
  inside: ReadonlySet<Node>
  /** Not in a loop, but behind one. */
  behind: ReadonlySet<Node>
}
export function waiting(leaves: readonly Node[], links: readonly Link[]): Waiting {
  const inside = new Set(strong(leaves, links).flat())
  const after = reach(group(leaves, links), inside)
  return { inside, behind: new Set(leaves.filter((l) => !inside.has(l) && after.has(l))) }
}
export const sizeOf = (w: Waiting) => w.inside.size + w.behind.size

export interface Step extends Waiting {
  /** The link that goes in this step. The first step has none. */
  cut?: Link
}
/**
 * The cuts one after the other. Each step takes the cut that lets the most capabilities start, because
 * the largest loop is often behind another one. A long list keeps its order, or this is too slow.
 */
export function stepsOf(leaves: readonly Node[], links: readonly Link[], loops: readonly Loop[]): Step[] {
  const rest = loops.flatMap((l) => l.cuts)
  const quick = rest.length > 24
  const steps: Step[] = [waiting(leaves, links)]
  let left = links
  while (rest.length) {
    let found: Step | undefined
    for (const cut of quick ? rest.slice(0, 1) : rest) {
      const next = waiting(
        leaves,
        left.filter((l) => l !== cut),
      )
      if (!found || sizeOf(next) < sizeOf(found)) found = { ...next, cut }
    }
    const { cut } = found!
    left = left.filter((l) => l !== cut)
    rest.splice(rest.indexOf(cut!), 1)
    steps.push(found!)
  }
  return steps
}

/** Where the capabilities wait for each other, who waits behind them, and what runs without a loop. */
export function waits(leaves: readonly Node[], links: readonly Link[], most = 16): Waits {
  const loops = strong(leaves, links)
    .sort((a, b) => b.length - a.length)
    .map((p) => open(p, links, most))
  const inside = new Set(loops.flatMap((l) => l.nodes))
  const after = reach(group(leaves, links), inside)
  const behind = leaves.filter((l) => !inside.has(l) && after.has(l))
  let free = leaves.filter((l) => !inside.has(l) && !after.has(l))
  const trains: Node[][] = []
  while (trains.length < 12) {
    const next = chain(free, links)
    if (next.length < 2) break
    trains.push(next)
    free = free.filter((l) => !next.includes(l))
  }
  return { loops, inside, behind, trains }
}
