import type { Atlas } from './atlas.js'
import { knots } from './outage.js'
import type { Link, Node } from './types.js'

// Chains of links. A link says something about two capabilities only. More than one link in a row is a
// chain, and a chain is easy to get wrong when the picture shows groups: A supplies a part of B, another
// part of B supplies C, and then it looks as if A reaches C. It does not.
//
// So this is the rule, for all views:
//
// - A chain goes through the capabilities at the level where the links are written, in the full model. The
//   level that a reader sees has no influence on it.
// - When a capability stops, all that is in it stops. A supplier of a group supplies each part of it.
// - An effect on one part is not an effect on the other parts. It goes on only through the part that has it.
// - A visible capability feels a failure when its first part feels it. The view knows how many parts that is.
//
// A link can also stand at a group. The model then says that the parts supply the customer together, and
// it does not say which part does it. This is the reading, and it is the one of `simulate`:
//
// - The group stops its customers when all its parts are down. With less, nobody can know, so a view does
//   not say it. This is the way of a failure: see `reach`.
// - The group works only when all its parts work. So a customer waits for each part. This is the way of a
//   start, of an improvement and of a need: see `needs`.

/** One link between two capabilities of a chain. */
export interface Need extends Link {
  /** The number of the link in the model. All needs that come from one link have the same number. */
  written: number
  /**
   * True when `from` is a part of the group `to`, and `to` supplies others as one. It is not a link, but the
   * group waits for its parts. Nobody can cut it.
   */
  part?: boolean
}

/** What a failure does. All times are hours, or steps when the caller asks for steps. */
export interface Reach {
  /** When the first part of a capability feels it. The start itself has 0. Nothing when no part feels it. */
  at(node: Node): number | undefined
  /** How many capabilities of the lowest level in this one feel it, until a time. */
  parts(node: Node, until?: number): number
  /**
   * The first part that feels it, at the level where the links are written, or the capability itself when
   * all of it feels it at one time. `from` is the supplier that brings it.
   */
  first(node: Node): { node: Node; from?: Node; at: number } | undefined
  /** The way from the start to the first part of a capability, at the level of the links. */
  path(node: Node): Node[]
  /** The capabilities of the lowest level that feel it in the full model, without the start. */
  total(until?: number): number
}

export interface Chain {
  /** True when a link has a delay. A link without one then counts as one day, and as one step if not. */
  timed: boolean
  /** The time of a link without a delay. */
  spare: number
  /**
   * All capabilities at the level where the links are written, in the order of the model. Together they are
   * the full model. Where no link is, it is the visible capability. When the model shows its lowest level
   * and all links stand there, these are the leaves of the atlas.
   */
  units: readonly Node[]
  /** The groups that supply others as one, with a link of their own. */
  groups: ReadonlySet<Node>
  /** The units and groups that supply others with a link of their own. */
  suppliers: ReadonlySet<Node>
  /** Who waits for whom, between units and groups. */
  needs: readonly Need[]
  /** The loops: units and groups that all wait for each other. The largest one is first. */
  loops: readonly (readonly Node[])[]
  /** The visible capability in which a unit is. It has none when it is outside the open part. */
  home(unit: Node): Node | undefined
  /** The units in a visible capability, or the unit that holds it. */
  unitsOf(node: Node): readonly Node[]
  /** The units in a visible capability, or the capability itself when a link stands at it or above it. */
  piecesOf(node: Node): readonly Node[]
  /**
   * The number of links from each unit and group to the nearest one of `seen`, along the way of the needs.
   * Those in `seen` have 0, and one without a way to them is not in the result.
   */
  steps(seen: Iterable<Node>): Map<Node, number>
  /**
   * The same for each capability, also for one that is only a part of a unit. When one part of a unit is in
   * `seen`, the other parts are not: their way goes through the customers of the unit.
   */
  stepsTo(seen: Iterable<Node>): (node: Node) => number | undefined
  /** Let a capability stop with all that is in it, and follow the failure. It never ends. */
  reach(start: Node | readonly Node[], by?: 'time' | 'steps'): Reach
}

/** The chains of a model, for the capabilities that this atlas shows. */
export const chainOf = (atlas: Atlas): Chain => atlas.memo('chain', () => make(atlas))

/** A link of the model, between two nodes of the full atlas. */
interface Written {
  from: Node
  to: Node
  delay?: number
  weight: number
  kind?: string
}

/** The links as the model has them. Two links between the same capabilities are one, with the first effect. */
function readLinks(full: Atlas): Written[] {
  const found = new Map<string, Written>()
  const list = full.input.links
  for (const l of Array.isArray(list) ? list : []) {
    const from = full.find(l?.from),
      to = full.find(l?.to)
    // A capability does not wait for itself, also not when it is in the group that supplies it.
    if (!from || !to || from.implicit || to.implicit || within(to, from)) continue
    const delay = typeof l.delay === 'number' ? Math.max(0, l.delay) : undefined
    const key = from.id + '\n' + to.id
    const old = found.get(key)
    if (!old) found.set(key, { from, to, delay, weight: l.weight ?? 1, kind: l.kind })
    else {
      old.weight += l.weight ?? 1
      if (delay !== undefined) old.delay = Math.min(old.delay ?? Infinity, delay)
    }
  }
  return [...found.values()]
}

/** True when a node is this group, or is somewhere below it. */
function within(node: Node, group: Node) {
  for (let n: Node | null = node; n && n.depth >= group.depth; n = n.parent) if (n === group) return true
  return false
}

/**
 * The tree of the model, cut where nothing below makes a difference. The places at the ends are the atoms.
 * All in an atom has the same suppliers and customers, so an atom always acts as one. The atoms together
 * are the full model.
 */
interface Tree {
  /** Each place comes before those that are in it. */
  nodes: Node[]
  /** The places in a place are those from its own number to this one. */
  end: Int32Array
  up: Int32Array
  /** The number of places directly below. An atom has none. */
  parts: Int32Array
  at: Map<string, number>
}
function cut(full: Atlas, opens: (node: Node) => boolean): Tree {
  const nodes: Node[] = [],
    up: number[] = [],
    parts: number[] = [],
    end: number[] = []
  const at = new Map<string, number>()
  const visit = (node: Node, above: number) => {
    const i = nodes.push(node) - 1
    at.set(node.id, i)
    up.push(above)
    parts.push(0)
    end.push(0)
    if (above >= 0) parts[above]++
    if (node.children.length && opens(node)) for (const c of node.children) visit(c, i)
    end[i] = nodes.length
  }
  for (const d of full.domains) visit(d, -1)
  return { nodes, at, up: Int32Array.from(up), parts: Int32Array.from(parts), end: Int32Array.from(end) }
}

/** All nodes above some others. */
function above(nodes: Iterable<Node>): Set<Node> {
  const out = new Set<Node>()
  for (const x of nodes) for (let n = x.parent; n && !out.has(n); n = n.parent) out.add(n)
  return out
}

function make(atlas: Atlas): Chain {
  const { full } = atlas
  const written = full.memo('written links', () => readLinks(full))
  const ends = new Set(written.flatMap((l) => [l.from, l.to]))
  const higher = above(ends)
  const seen = atlas.nodes.flatMap((n) => full.find(n.id) ?? [])
  const shown = above(seen)
  const timed = written.some((l) => l.delay !== undefined)
  const spare = timed ? 24 : 1

  // For the needs, the tree goes down to the links. Where no link is, it goes to what the reader sees.
  const focus = new Set<string>()
  for (let n = full.find(atlas.options.focus); n; n = n.parent ?? undefined) focus.add(n.id)
  const held = new Set<Node>()
  for (const n of full.nodes) if (ends.has(n) || (n.parent && held.has(n.parent))) held.add(n)
  const tree = cut(full, (n) => higher.has(n) || focus.has(n.id) || (!held.has(n) && shown.has(n)))

  /** The places as the nodes of this atlas, so that a view can draw them. */
  const homes = new Map<Node, Node | undefined>()
  const places = tree.nodes.map((n): Node => {
    const own = atlas.find(n.id)
    const home = own ?? atlas.visible(n.id)
    // A hidden capability gets the colour of the visible one, and its values are those of a leaf.
    const place: Node = own ?? { ...n, children: [], leaves: [], ...colours(home ?? n) }
    if (!own) place.leaves.push(place)
    homes.set(place, home)
    return place
  })
  const { end, up, parts } = tree
  const isAtom = (i: number) => !parts[i]
  const placeOf = (n: Node) => tree.at.get(n.id)!
  const supplies = new Set(written.map((l) => placeOf(l.from)))
  const units = places.filter((_, i) => isAtom(i))
  const hubs = places.map((_, i) => !isAtom(i) && supplies.has(i))

  const needs: Need[] = []
  written.forEach((l, k) => {
    const from = placeOf(l.from),
      to = placeOf(l.to)
    const { delay, weight, kind } = l
    for (let i = to; i < end[to]; i++)
      if (isAtom(i) && !(i >= from && i < end[from]))
        needs.push({ from: places[from], to: places[i], delay, weight, kind, written: k })
  })
  places.forEach((from, i) => {
    if (!isAtom(i) && !hubs[i]) return
    let g = up[i]
    while (g >= 0 && !hubs[g]) g = up[g]
    if (g >= 0) needs.push({ from, to: places[g], weight: 0, written: -1, part: true })
  })

  const number = new Map(places.map((n, i) => [n, i]))
  const into: Need[][] = places.map(() => [])
  for (const l of needs) into[number.get(l.to)!].push(l)

  const steps = (from: Iterable<Node>) => {
    const far = new Int32Array(places.length).fill(-1)
    let front: number[] = []
    for (const n of from) {
      const i = number.get(n)
      if (i === undefined || far[i] >= 0) continue
      far[i] = 0
      front.push(i)
    }
    for (let depth = 0; front.length; depth++) {
      const next: number[] = []
      // A group and its parts are at the same distance, so the list grows while the loop goes through it.
      for (const i of front) {
        if (far[i] < depth) continue
        for (const l of into[i]) {
          const j = number.get(l.from)!
          if (l.part) {
            if (far[j] >= 0 && far[j] <= depth) continue
            far[j] = depth
            front.push(j)
          } else if (far[j] < 0) {
            far[j] = depth + 1
            next.push(j)
          }
        }
      }
      front = next
    }
    const out = new Map<Node, number>()
    places.forEach((n, i) => {
      if ((isAtom(i) || hubs[i]) && far[i] >= 0) out.set(n, far[i])
    })
    return out
  }

  const unitsOf = (node: Node): readonly Node[] => {
    const i = tree.at.get(node.id)
    if (i !== undefined) return places.slice(i, end[i]).filter((_, k) => isAtom(i + k))
    for (let n = full.find(node.id)?.parent; n; n = n.parent) {
      const j = tree.at.get(n.id)
      if (j !== undefined) return [places[j]]
    }
    return []
  }
  const outOf = once(() => {
    const out: Need[][] = places.map(() => [])
    for (const l of needs) out[number.get(l.from)!].push(l)
    return out
  })
  const stepsTo = (seen: Iterable<Node>) => {
    const own = new Set(seen)
    const near = steps([...own].flatMap(unitsOf))
    /** The way of a unit or a group through its customers. */
    const beyond = (x: Node): number => {
      let least = Infinity
      for (const l of outOf()[number.get(x)!])
        least = Math.min(least, l.part ? beyond(l.to) : (near.get(l.to) ?? Infinity) + 1)
      return least
    }
    return (node: Node) => {
      if (own.has(node)) return 0
      const units = unitsOf(node)
      const inside = tree.at.has(node.id)
      const least = inside
        ? Math.min(...units.map((x) => near.get(x) ?? Infinity))
        : Math.min(...units.map(beyond))
      return least === Infinity ? undefined : least
    }
  }

  const failures = once(() =>
    failure(
      // For a failure, each visible capability must be able to stop on its own.
      cut(full, (n) => higher.has(n) || shown.has(n)),
      written,
      spare,
      (n) => places[tree.at.get(n.id) ?? -1] ?? atlas.find(n.id) ?? n,
    ),
  )
  return {
    timed,
    spare,
    units,
    groups: new Set(places.filter((_, i) => hubs[i])),
    suppliers: new Set([...supplies].map((i) => places[i])),
    needs,
    get loops() {
      return atlas.memo('chain loops', () => {
        const next = places.map((): number[] => [])
        for (const l of needs) next[number.get(l.from)!].push(number.get(l.to)!)
        return knots(next)
          .map((p) => p.sort((a, b) => a - b).map((i) => places[i]))
          .sort((a, b) => b.length - a.length)
      })
    },
    home: (unit) => homes.get(unit),
    unitsOf,
    piecesOf(node) {
      const units = unitsOf(node)
      return units.length && units.every((x) => homes.get(x) === node) ? units : [node]
    },
    steps,
    stepsTo,
    reach: (start, by = 'time') =>
      failures()(Array.isArray(start) ? (start as Node[]) : [start as Node], by === 'time'),
  }
}

const colours = ({ domain, group, tone }: Node) => ({ domain, group, tone })

function once<T>(make: () => T): () => T {
  let made: { value: T } | undefined
  return () => (made ??= { value: make() }).value
}

/** Times in order, with a number for each one. */
class Queue {
  private readonly times: number[] = []
  private readonly items: number[] = []
  get size() {
    return this.times.length
  }
  /** The first time, without taking it. */
  get time() {
    return this.times[0]
  }
  add(time: number, item: number) {
    const { times, items } = this
    let i = times.push(time) - 1
    items.push(item)
    while (i > 0) {
      const up = (i - 1) >> 1
      if (times[up] <= time) break
      times[i] = times[up]
      items[i] = items[up]
      i = up
    }
    times[i] = time
    items[i] = item
  }
  take(): number {
    const { times, items } = this
    const first = items[0]
    const time = times.pop()!,
      item = items.pop()!
    const size = times.length
    if (!size) return first
    let i = 0
    for (;;) {
      let down = 2 * i + 1
      if (down >= size) break
      if (down + 1 < size && times[down + 1] < times[down]) down++
      if (times[down] >= time) break
      times[i] = times[down]
      items[i] = items[down]
      i = down
    }
    times[i] = time
    items[i] = item
    return first
  }
}

/** Follow a failure through the links. One tree and one list of links serve all starts. */
function failure(tree: Tree, links: readonly Written[], spare: number, show: (n: Node) => Node) {
  const { nodes, end, up, parts, at } = tree
  const size = nodes.length
  const from = links.map((l) => at.get(l.from.id)!),
    to = links.map((l) => at.get(l.to.id)!)
  const wait = links.map((l) => l.delay ?? spare)
  const out: number[][] = nodes.map(() => [])
  from.forEach((x, k) => out[x].push(k))
  const lowest = nodes.map((n, i) => (parts[i] ? 0 : n.leaves.length))

  return (start: readonly Node[], timed: boolean): Reach => {
    /** When all of a place is down, and the link that did it. */
    const down = new Float64Array(size).fill(Infinity)
    const by = new Int32Array(size).fill(-1)
    /** The number of parts of a group that still work. */
    const open = parts.slice()
    const queue = new Queue()
    const stop = (x: number, time: number, link: number) => {
      down[x] = time
      by[x] = link
      for (const k of out[x]) if (down[to[k]] === Infinity) queue.add(time + (timed ? wait[k] : 1), k)
    }
    /** A place stops with all in it. Then the groups above it can be completely down. */
    const fall = (x: number, time: number, link: number) => {
      if (down[x] < Infinity) return
      for (let i = x; i < end[x]; i++) if (down[i] === Infinity) stop(i, time, link)
      for (let g = up[x]; g >= 0 && down[g] === Infinity; g = up[g]) {
        if (--open[g]) break
        stop(g, time, link)
      }
    }
    const own = new Set<number>()
    for (const n of start) {
      const i = at.get(n.id)
      if (i === undefined) continue
      for (let k = i; k < end[i]; k++) own.add(k)
      fall(i, 0, -1)
    }
    while (queue.size) {
      const { time } = queue
      const k = queue.take()
      fall(to[k], time, k)
    }

    /** The place of a node, or the one that holds it. */
    const place = (node: Node): number => {
      for (let n: Node | null = node; n; n = n.parent) {
        const i = at.get(n.id)
        if (i !== undefined) return i
      }
      return -1
    }
    const first = (node: Node) => {
      const x = place(node)
      if (x < 0) return -1
      let best = -1
      for (let i = x; i < end[x]; i++)
        if (!parts[i] && down[i] < (best < 0 ? Infinity : down[best])) best = i
      return best
    }
    /** The place at which the link stands, when it is in the capability. */
    const struck = (x: number, i: number) => {
      const t = by[i] < 0 ? i : to[by[i]]
      return t >= x && t < end[x] && down[t] <= down[i] ? t : i
    }
    const sum = (a: number, b: number, until: number) => {
      let n = 0
      for (let i = a; i < b; i++) if (down[i] <= until) n += lowest[i]
      return n
    }
    return {
      at(node) {
        const i = first(node)
        return i < 0 ? undefined : down[i]
      },
      parts(node, until = Number.MAX_VALUE) {
        const x = place(node)
        return x < 0 ? 0 : sum(x, end[x], until)
      },
      first(node) {
        const x = place(node),
          i = first(node)
        if (i < 0) return undefined
        // When all of it feels it at once, its own name says more than the name of one part.
        const hit = down[x] === down[i] ? x : struck(x, i)
        return {
          node: show(nodes[hit]),
          ...(by[i] < 0 ? {} : { from: show(nodes[from[by[i]]]) }),
          at: down[i],
        }
      },
      path(node) {
        const x = place(node)
        let i = first(node)
        if (i < 0) return []
        const way = [down[x] === down[i] ? x : struck(x, i)]
        while (by[i] >= 0) {
          i = from[by[i]]
          way.unshift(i)
        }
        return way.map((i) => show(nodes[i]))
      },
      total(until = Number.MAX_VALUE) {
        let n = 0
        for (let i = 0; i < size; i++) if (down[i] <= until && !own.has(i)) n += lowest[i]
        return n
      },
    }
  }
}
