import { levelEnd, levelOfAll } from '../model/count.js'
import { chainOf } from '../model/chain.js'
import type { Item, Link, Node } from '../model/types.js'
import type { Data } from './view.js'

/**
 * The capabilities at the level where the links are written, for a view that goes from one capability to the next
 * one. A project changes one part of a group, and another part of the group supplies others: then those others do
 * not feel the change. So such a view draws or counts these parts, also when the reader sees a higher level.
 *
 * When the picture shows the level of the links, the parts are its own capabilities.
 */
export interface Real {
  /** In the order of the model. Together they are all that the picture shows. */
  parts: readonly Node[]
  /** The place of a part in that order. */
  order: ReadonlyMap<Node, number>
  /** True when the parts are below the level that the reader sees. */
  hidden: boolean
  /** The visible capability for a part: the part itself, or the one above it. */
  home(part: Node): Node
  /** The visible capabilities for some parts, each one once. */
  seen(parts: Iterable<Node>): Node[]
  /** The name of a part, with the visible capability in which it is. */
  nameOf(part: Node): string
  /** The words after a count of parts, such as ` at level 3`. */
  level: string
  /** The links between the parts. */
  links: readonly Link[]
  /** The parts that an item of a set names. */
  named(item: Item): readonly Node[]
}

export const realOf = (data: Data): Real =>
  data.atlas.memo('real parts', () => {
    const { atlas } = data
    const chain = chainOf(atlas)
    const parts = atlas.leaves.flatMap(chain.piecesOf)
    const order = new Map(parts.map((x, i) => [x, i]))
    const hidden = parts.some((x) => !atlas.find(x.id))
    const home = (x: Node) => (hidden ? (chain.home(x) ?? x) : x)
    let links: readonly Link[] | undefined
    return {
      parts,
      order,
      hidden,
      home,
      seen: (list) => [...new Set([...list].map(home))],
      nameOf: (x) => x.short + (home(x) === x ? '' : ' in ' + home(x).short),
      level: hidden ? levelOfAll(atlas, parts) : levelEnd(atlas),
      get links() {
        return (links ??= hidden ? linksOf(data, order) : atlas.links)
      },
      named(item) {
        if (!hidden) return item.nodes
        const own = item.steps.flatMap((s) => {
          const node = atlas.full.find(String(s.data.capability))
          return node ? chain.unitsOf(node) : []
        })
        return [...new Set(own)].filter((x) => order.has(x)).sort((a, b) => order.get(a)! - order.get(b)!)
      },
    }
  })

/** The links of the model between the parts. A link of a group is a link of each part of it. */
function linksOf(data: Data, inside: ReadonlyMap<Node, number>): Link[] {
  const { needs, unitsOf } = chainOf(data.atlas)
  const found = new Map<Node, Map<Node, Link>>()
  for (const { from: supplier, to, delay, weight, kind, part } of needs) {
    if (part || !inside.has(to)) continue
    for (const from of unitsOf(supplier)) {
      if (!inside.has(from) || from === to) continue
      const own = found.get(from) ?? new Map<Node, Link>()
      found.set(from, own)
      const old = own.get(to)
      if (!old) own.set(to, { from, to, delay, weight, kind })
      else {
        old.weight += weight
        if (delay !== undefined) old.delay = Math.min(old.delay ?? Infinity, delay)
      }
    }
  }
  return [...found.values()].flatMap((own) => [...own.values()])
}
