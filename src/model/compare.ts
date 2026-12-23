import type { Atlas } from './atlas.js'
import type { CapabilityInput, Node } from './types.js'

export type Change = 'added' | 'removed' | 'renamed' | 'moved'
export interface Difference {
  kind: Change
  id: string
  name: string
  /** The name before the change. */
  before?: string
  /** The parent before the change. */
  from?: string
  to?: string
}

const parentOf = (n: Node) => (n.parent ? n.parent.id : '')

/** All differences in the tree between an earlier model and this one. An id gives the identity. */
export function compare(before: Atlas, after: Atlas): Difference[] {
  const old = new Map(before.nodes.map((n) => [n.id, n]))
  const out: Difference[] = []
  for (const n of after.nodes) {
    const o = old.get(n.id)
    if (!o) {
      out.push({ kind: 'added', id: n.id, name: n.name })
      continue
    }
    if (o.name !== n.name) out.push({ kind: 'renamed', id: n.id, name: n.name, before: o.name })
    if (parentOf(o) !== parentOf(n))
      out.push({ kind: 'moved', id: n.id, name: n.name, from: o.parent?.name, to: n.parent?.name })
  }
  const now = new Set(after.nodes.map((n) => n.id))
  for (const o of before.nodes)
    if (!now.has(o.id)) out.push({ kind: 'removed', id: o.id, name: o.name, from: o.parent?.name })
  return out
}

/** How many changes there are below each visible capability, at levels that are not visible. */
export function changesBelow(before: Atlas, after: Atlas): Map<string, number> {
  const out = new Map<string, number>()
  if (!after.leaves.some((l) => after.below(l))) return out
  const seen = new Set([...after.nodes, ...before.nodes].map((n) => n.id))
  const all = after.full.memo('changes', () => compare(before.full, after.full))
  for (const id of new Set(all.map((c) => c.id))) {
    if (seen.has(id)) continue
    // A capability that is gone has its place in the earlier version only.
    let node = after.visible(id)
    for (let o = before.full.find(id); o && !node; o = o.parent ?? undefined) node = after.visible(o.id)
    if (node && !node.children.length) out.set(node.id, (out.get(node.id) ?? 0) + 1)
  }
  return out
}

/** The id of the empty place that a capability leaves when it moves. */
export const ghost = (id: string) => id + '~before'

/** One tree with both versions: removed and moved capabilities stay at their old place. */
export function union(before: Atlas, after: Atlas): CapabilityInput[] {
  const now = new Map(after.nodes.map((n) => [n.id, n]))
  const copy = (n: Node): CapabilityInput => ({ id: n.id, name: n.name, short: n.short })
  const lost = (o: Node): CapabilityInput | undefined => {
    const n = now.get(o.id)
    if (n && parentOf(n) === parentOf(o)) return undefined
    // A group that moved keeps its place without its children. Those that are gone stay in the group.
    const children = n
      ? []
      : o.children.map((c) => (now.has(c.id) ? undefined : lost(c))).filter((c) => c !== undefined)
    return { ...copy(o), id: n ? ghost(o.id) : o.id, ...(children.length ? { children } : {}) }
  }
  const old = new Map(before.nodes.map((n) => [n.id, n]))
  const build = (n: Node): CapabilityInput => {
    const children: CapabilityInput[] = n.children.map(build)
    const o = old.get(n.id)
    o?.children.forEach((c, i) => {
      const gone = lost(c)
      if (gone) children.splice(Math.min(children.length, i), 0, gone)
    })
    return { ...copy(n), ...(children.length ? { children } : {}) }
  }
  const roots = after.domains.map(build)
  before.domains.forEach((d, i) => {
    if (!now.has(d.id)) {
      const gone = lost(d)
      if (gone) roots.splice(Math.min(roots.length, i), 0, gone)
    }
  })
  return roots
}
