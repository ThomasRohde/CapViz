import type { Need } from '../model/chain.js'
import type { Node } from '../model/types.js'
import { graphOf, loopsIn, releases, ringsOf } from './clockwork-large.js'

/** All that waits, and for whom. */
export interface Net {
  /** The capabilities, and then the groups that supply others as one. */
  nodes: readonly Node[]
  /** A group waits for its parts. It is not one more capability, so it does not count. */
  groups: ReadonlySet<Node>
  links: readonly Need[]
}
/** The number of capabilities in a list. */
export const sizeOf = ({ groups }: Net, nodes: Iterable<Node>) => {
  let size = 0
  for (const x of nodes) if (!groups.has(x)) size++
  return size
}
/** The net after some cuts. A link that stands at a group goes for all its parts. */
export function without(net: Net, cuts: Iterable<Need>): Net {
  const gone = new Set([...cuts].map((l) => l.written))
  return gone.size ? { ...net, links: net.links.filter((l) => !gone.has(l.written)) } : net
}

/** A group of capabilities where each one needs all the others, directly or through others. */
export interface Loop {
  nodes: Node[]
  /** The links between these capabilities. */
  links: Need[]
  /**
   * Closed ways in which each one supplies the next one. A loop has one, the longest one that goes
   * through its first cut. Nobody can read a very large loop, so it has some short ones.
   */
  rings: Node[][]
  /** The links to cut, the best one first. Without them, no loop is left in this group. */
  cuts: Need[]
}

/** The largest loop that the picture shows with all its capabilities. */
const MOST = 16
export const isLarge = (loop: Loop) => loop.nodes.length > MOST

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
  cuts: Cuts
}

const group = (nodes: Iterable<Node>, links: readonly Need[]) => {
  const map = new Map<Node, Node[]>([...nodes].map((x) => [x, []]))
  for (const l of links) map.get(l.from)?.push(l.to)
  return map
}

/** The parts of a graph where each node reaches all the others. Only parts with two or more. */
const strong = (nodes: readonly Node[], links: readonly Need[]): Node[][] =>
  loopsIn(graphOf(nodes, links), []).map((part) => part.map((x) => nodes[x]))

export const loopCount = ({ nodes, links }: Net) => strong(nodes, links).length

/** How many nodes are still in a loop. */
const stuck = (nodes: readonly Node[], links: readonly Need[]) =>
  strong(nodes, links).reduce((a, p) => a + p.length, 0)

/** The links that open the loops most when only one of them goes. A weak link is easier to cut. */
function best(nodes: readonly Node[], links: readonly Need[]) {
  const seen = new Set<number>()
  // Nobody can cut a part from its group, and one link to all parts of a group is one cut.
  const some = links.filter((l) => !l.part && !seen.has(l.written) && seen.add(l.written))
  const tries = some.map((link) => ({
    link,
    left: stuck(
      nodes,
      links.filter((l) => l.written !== link.written),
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

function open(nodes: Node[], all: readonly Need[]): Loop {
  const inside = new Set(nodes)
  const links = all.filter((l) => inside.has(l.from) && inside.has(l.to))
  // Another way finds the cuts and the rings of a loop with many links, because this one is slow.
  if (links.length > MANY) return { nodes, links, rings: [], cuts: [] }
  const out = group(nodes, links)
  const first = best(nodes, links)
  const ways = first
    .map((link) => ({ link, ring: way(out, link.to, link.from, MOST) }))
    .sort((a, b) => b.ring.length - a.ring.length)
  const { link, ring } = ways[0]
  const cuts = [link]
  let rest = links.filter((l) => l.written !== link.written)
  while (stuck(nodes, rest)) {
    const next = best(nodes, rest)
    // A cut that the picture can show comes first.
    const near = next.find((l) => {
      const i = ring.indexOf(l.from)
      return i >= 0 && ring[(i + 1) % ring.length] === l.to
    })
    const cut = near ?? next[0]
    cuts.push(cut)
    rest = rest.filter((l) => l.written !== cut.written)
  }
  return { nodes, links, rings: [ring], cuts }
}
/** The number of links in a loop for which it is still quick to try each cut. */
const MANY = 40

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
function chain(nodes: readonly Node[], links: readonly Need[]): Node[] {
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
export function waiting({ nodes, links }: Net): Waiting {
  const inside = new Set(strong(nodes, links).flat())
  const after = reach(group(nodes, links), inside)
  return { inside, behind: new Set(nodes.filter((l) => !inside.has(l) && after.has(l))) }
}
const waitIn = (net: Net) => {
  const { inside, behind } = waiting(net)
  return sizeOf(net, inside) + sizeOf(net, behind)
}

/** The links to cut, one after the other. */
export interface Cuts {
  list: Need[]
  /** How many capabilities wait after 0, 1, 2 cuts and so on. */
  left: number[]
  /**
   * For each cut, the number of cuts that go together with it. In a large loop, a capability can often
   * start only when two or three links are gone.
   */
  until: number[]
}

/** Each step takes the cut that lets the most capabilities start, because the largest loop is often behind another one. */
function inSteps(net: Net, loops: readonly Loop[]): Cuts {
  const rest = loops.flatMap((l) => l.cuts)
  const cuts: Cuts = { list: [], left: [waitIn(net)], until: [] }
  while (rest.length) {
    let found: Need | undefined,
      least = Infinity
    for (const cut of rest) {
      const left = waitIn(without(net, [...cuts.list, cut]))
      if (left < least) [found, least] = [cut, left]
    }
    rest.splice(rest.indexOf(found!), 1)
    cuts.list.push(found!)
    cuts.left.push(least)
    cuts.until.push(cuts.list.length)
  }
  return cuts
}

/** The same for a model with a large loop, in which some cuts go together. */
function inGroups(net: Net): Cuts {
  const cuts: Cuts = { list: [], left: [waitIn(net)], until: [] }
  for (const { cuts: more, left } of releases(net.nodes, net.links, net.groups)) {
    const until = cuts.list.length + more.length
    more.forEach((link, i) => {
      cuts.list.push(link)
      cuts.left.push(i < more.length - 1 ? cuts.left[cuts.left.length - 1] : left)
      cuts.until.push(until)
    })
  }
  return cuts
}

/**
 * Where the capabilities wait for each other, who waits behind them, and what runs without a loop. The rings
 * and the trains go through the capabilities that the reader sees, and those are `mine`.
 */
export function waits(net: Net, mine: (x: Node) => boolean): Waits {
  const { nodes: leaves, links } = net
  const loops = strong(leaves, links)
    .sort((a, b) => b.length - a.length)
    .map((p) => open(p, links))
  const many = loops.some((l) => !l.cuts.length)
  const cuts = many ? inGroups(net) : inSteps(net, loops)
  for (const loop of loops) {
    if (many) {
      const inside = new Map(loop.links.map((l) => [l.written, l]))
      loop.cuts = cuts.list.flatMap((l) => (loop.links.includes(l) ? l : (inside.get(l.written) ?? [])))
    }
    const [cut] = loop.cuts
    // The first cuts must be in the picture.
    if (isLarge(loop)) loop.rings = ringsOf(loop.nodes, loop.links, loop.cuts.slice(0, 3), 60, mine)
    else if (many) loop.rings = [way(group(loop.nodes, loop.links), cut.to, cut.from, MOST)]
  }
  const inside = new Set(loops.flatMap((l) => l.nodes))
  const after = reach(group(leaves, links), inside)
  const behind = leaves.filter((l) => !inside.has(l) && after.has(l))
  let free = leaves.filter((l) => !inside.has(l) && !after.has(l) && mine(l))
  const trains: Node[][] = []
  while (trains.length < 12) {
    const next = chain(free, links)
    if (next.length < 2) break
    trains.push(next)
    free = free.filter((l) => !next.includes(l))
  }
  return { loops, inside, behind, trains, cuts }
}
