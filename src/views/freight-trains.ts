import type { Node } from '../model/types.js'
import type { Data } from './view.js'

export type Direction = 'needs' | 'needed'

/** A capability of the full model that is not in the opened part. */
interface Outside {
  id: string
  short: string
  outside: true
}
/** One dependency. `from` supplies `to`. */
interface Tie {
  from: Node | Outside
  to: Node | Outside
  /** The two capabilities need each other. */
  both: boolean
}
/** All dependencies of the visible capabilities, each one once. */
export interface Ties {
  list: Tie[]
  /** The links of the model in these dependencies, and the links that stay inside one capability. */
  between: number
  inside: number
  /** The number of links of the model to and from each visible capability. */
  links: ReadonlyMap<Node, number>
}

/** One dependency as a wagon: it has the name of the other capability. */
export interface Wagon {
  id: string
  name: string
  /** The other capability. It is absent when it is outside the opened part of the model. */
  node?: Node
  both: boolean
}
/** One capability and all its dependencies in one direction. */
export interface Train {
  node: Node
  wagons: Wagon[]
}

export const isOut = (x: Node | Outside): x is Outside => 'outside' in x
const keyOf = (a: { id: string }, b: { id: string }) => a.id + '\n' + b.id

/**
 * The library combines the links of the visible capabilities. When only a part of the model is open, the
 * links to the other parts come from the full model.
 */
export const tiesOf = (data: Data): Ties =>
  data.atlas.memo('freight ties', () => {
    const { atlas } = data
    const { full } = atlas
    const list = new Map<string, Tie>()
    const add = (from: Tie['from'], to: Tie['to']) => list.set(keyOf(from, to), { from, to, both: false })
    for (const l of data.links) add(l.from, l.to)
    const open = atlas.options.focus !== undefined
    const above = new Set(atlas.trail.map((t) => t.id))
    // A partner outside has the level of the visible capabilities, or that of its link when that is higher.
    const level = open ? Math.max(...atlas.leaves.map((l) => full.find(l.id)?.depth ?? 1)) : 0
    const outer = (id: string): Outside | undefined => {
      let node = full.find(id)
      while (node && node.depth > level && node.parent) node = node.parent
      return node && !above.has(node.id) ? { id: node.id, short: node.short, outside: true } : undefined
    }
    let between = 0,
      inside = 0
    const links = new Map<Node, number>()
    const mark = (node: Node) => links.set(node, (links.get(node) ?? 0) + 1)
    for (const l of Array.isArray(atlas.input.links) ? atlas.input.links : []) {
      const a = atlas.visible(l?.from),
        b = atlas.visible(l?.to)
      if (a && b) {
        if (a === b && !a.children.length) inside++
        else {
          between++
          a.leaves.forEach(mark)
          b.leaves.forEach(mark)
        }
      } else if (open && (a || b)) {
        const other = outer(a ? l.to : l.from)
        if (!other) continue
        between++
        // A link of a group is a link of each capability in it, as in the rest of the library.
        for (const own of (a ?? b)!.leaves) {
          add(a ? own : other, a ? other : own)
          mark(own)
        }
      }
    }
    for (const t of list.values()) t.both = list.has(keyOf(t.to, t.from))
    return { list: [...list.values()], between, inside, links }
  })

/** How many others each visible capability needs, and how many need it. */
export function degrees(list: readonly Tie[]) {
  const needs = new Map<Node, number>(),
    needed = new Map<Node, number>()
  for (const { from, to } of list) {
    if (!isOut(to)) needs.set(to, (needs.get(to) ?? 0) + 1)
    if (!isOut(from)) needed.set(from, (needed.get(from) ?? 0) + 1)
  }
  return {
    needs: (node: Node) => needs.get(node) ?? 0,
    needed: (node: Node) => needed.get(node) ?? 0,
  }
}

/**
 * Make a train for each visible capability, in the order of the model. For what each one needs, the supplier
 * of the most capabilities stands first. So the same names stand below each other, and the special ones come
 * last. For who needs each one, the wagons keep the order of the model, so that each domain is one block.
 */
export function trainsOf(data: Data, ties: Ties, direction: Direction): Train[] {
  const trains = new Map<Node, Train>(data.atlas.leaves.map((node) => [node, { node, wagons: [] }]))
  const often = new Map<string, number>()
  for (const { from, to, both } of ties.list) {
    const [own, other] = direction === 'needs' ? [to, from] : [from, to]
    if (isOut(own)) continue
    often.set(other.id, (often.get(other.id) ?? 0) + 1)
    const node = isOut(other) ? undefined : other
    trains.get(own)?.wagons.push({ id: other.id, name: other.short, node, both })
  }
  // The partners outside come last, by name.
  const place = (w: Wagon) => w.node?.index ?? data.atlas.leaves.length
  const order = (a: Wagon, b: Wagon) => place(a) - place(b) || (a.name < b.name ? -1 : 1)
  for (const t of trains.values())
    t.wagons.sort((a, b) =>
      direction === 'needs' ? often.get(b.id)! - often.get(a.id)! || order(a, b) : order(a, b),
    )
  return [...trains.values()]
}
