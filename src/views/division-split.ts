import type { Node } from '../model/types.js'
import { realOf } from './real.js'
import type { Data } from './view.js'

/** A capability that both sides need after the division. */
export interface Copy {
  node: Node
  /** True when the original goes with the part. Then the rest needs the copy. */
  leaves: boolean
  /** The capabilities on the other side that need it. Each one is a link to cut. */
  ends: Node[]
}

/** What happens to the model when one part leaves. */
export interface Split {
  value: string
  name: string
  kind: 'domain' | 'part' | 'product' | 'unit'
  /** All capabilities that the part works with. */
  part: Node[]
  /** The capabilities that leave: nothing else of the same kind uses them. */
  own: Node[]
  /** The capabilities that the part uses together with others. The original stays, the part gets a copy. */
  common: Node[]
  copies: Copy[]
  /** The number of links that go from one side to the other. */
  cuts: number
  /** The capabilities that stay, but supply only capabilities that leave. */
  loose: Node[]
}

function split(
  data: Data,
  value: string,
  name: string,
  kind: Split['kind'],
  part: Node[],
  others: ReadonlySet<Node>,
): Split {
  const { links } = realOf(data)
  const inside = new Set(part)
  const own = part.filter((l) => !others.has(l))
  const common = part.filter((l) => others.has(l))
  const gone = new Set(own)
  const copies = new Map<Node, Copy>(common.map((node) => [node, { node, leaves: false, ends: [] }]))
  let cuts = 0
  for (const { from, to } of links) {
    // The part needs a supplier that it does not have, or the rest needs one that leaves.
    const need = (!inside.has(from) && inside.has(to)) || (gone.has(from) && !gone.has(to))
    if (!need) continue
    cuts++
    const copy = copies.get(from) ?? { node: from, leaves: gone.has(from), ends: [] }
    copy.ends.push(to)
    copies.set(from, copy)
  }
  const loose = [...copies.values()]
    .filter((x) => !x.leaves && !others.has(x.node))
    .filter((x) => links.every((l) => l.from !== x.node || gone.has(l.to)))
    .map((x) => x.node)
  return { value, name, kind, part, own, common, copies: [...copies.values()], cuts, loose }
}

/**
 * All parts that can leave: each domain, each product and each unit. A product uses some parts of a group, and
 * the other parts of the group stay. So the division is at the level where the links are written.
 */
export function splitsOf(data: Data): Split[] {
  const { parts, home, named } = realOf(data)
  const key = ['splits', data.encoding.products, data.encoding.units].join('|')
  return data.atlas.memo(key, () => [
    ...data.atlas.domains.map((d) =>
      split(
        data,
        d.id,
        d.short,
        data.atlas.topLevel,
        parts.filter((x) => home(x).domain === d),
        new Set(),
      ),
    ),
    ...(['products', 'units'] as const).flatMap((channel) => {
      const items = (data.set(channel)?.items ?? []).filter((i) => i.nodes.length)
      return items.map((it) =>
        split(
          data,
          channel + ':' + it.id,
          it.name,
          channel === 'products' ? 'product' : 'unit',
          [...named(it)],
          new Set(items.filter((x) => x !== it).flatMap(named)),
        ),
      )
    }),
  ])
}

/**
 * The part to show first: a small part with many ties. A large part has many ties because it is large,
 * and that is no surprise. The same is true for a part that most of the others need, such as technology.
 */
export function firstSplit(splits: readonly Split[], all: number): Split {
  const needed = (s: Split) => new Set(s.copies.filter((x) => x.leaves).flatMap((x) => x.ends)).size
  const some = splits.filter((s) => needed(s) < all / 2)
  const score = (s: Split) => s.cuts / Math.max(4, s.part.length)
  return (some.length ? some : splits).reduce((a, b) => (score(b) > score(a) ? b : a))
}
