import type { Atlas } from './atlas.js'
import type { CapabilityInput, ItemSet, Measure, Node } from './types.js'
import { plain } from './words.js'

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

/** One capability with another value than before. */
export interface ValueStep {
  id: string
  /** The short name. */
  name: string
  /** The value in the earlier version, or the names in a list such as the owners. */
  from?: unknown
  to?: unknown
}
/** An attribute or a list, such as the cost or the owners, that is not the same in two versions. */
export interface ValueChange {
  column: string
  label: string
  /** `new` and `gone`: only one of the versions has it. */
  status: 'new' | 'gone' | 'changed'
  /** What `before` and `after` are. Only a number has them. */
  how?: 'sum' | 'mean'
  before?: number
  after?: number
  /** Each capability that both versions have, the largest change first. */
  steps: ValueStep[]
}

const empty = (v: unknown) =>
  v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length) ? undefined : v
const same = (a: unknown, b: unknown) =>
  typeof a === 'number' && typeof b === 'number'
    ? Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b))
    : JSON.stringify(empty(a) ?? null) === JSON.stringify(empty(b) ?? null)

/**
 * The cost, the maturity, the owners and all other values that are not the same in two versions. Each capability has
 * only its own values here, so a value of a level that is not visible is not in the list. Use `atlas.full` for all.
 */
export function compareValues(before: Atlas, after: Atlas): ValueChange[] {
  const pairs = after.nodes.flatMap((n): [Node, Node][] => {
    const o = before.find(n.id)
    return o && !n.implicit ? [[o, n]] : []
  })
  const steps = (read: (o: Node, n: Node) => [unknown, unknown]): ValueStep[] =>
    pairs
      .map(([o, n]) => {
        const [from, to] = read(o, n)
        return { id: n.id, name: n.short, from: empty(from), to: empty(to) }
      })
      .filter((s) => !same(s.from, s.to))
  const value = (m: Measure, n: Node) => (Object.hasOwn(n.data, m.id) ? n.data[m.id] : undefined)
  const total = (atlas: Atlas, m: Measure) => {
    const v = atlas.leaves.map((l) => atlas.number(m, l)).filter((x) => x !== undefined)
    const sum = v.reduce((a, b) => a + b, 0)
    return v.length ? Math.round((m.aggregate === 'sum' ? sum : sum / v.length) * 100) / 100 : undefined
  }
  // A sheet has the label of a column where JSON has its key.
  const partner = <T extends { id: string; label: string }>(all: ReadonlyMap<string, T>, x: T) =>
    all.get(x.id) ?? [...all.values()].find((o) => plain(o.label) === plain(x.label))
  const out: ValueChange[] = []
  const kept = new Set<string>()
  for (const m of after.measures.values()) {
    const was = partner(before.measures, m)
    const name = { column: m.id, label: m.label }
    if (!was) {
      out.push({ ...name, status: 'new', steps: [] })
      continue
    }
    kept.add(was.id)
    const list = steps((o, n) => [value(was, o), value(m, n)])
    if (!list.length) continue
    const size = (s: ValueStep) => Math.abs(Number(s.to ?? 0) - Number(s.from ?? 0)) || 0
    const number = m.type === 'number' && was.type === 'number'
    out.push({
      ...name,
      status: 'changed',
      ...(number && {
        how: m.aggregate === 'sum' ? 'sum' : 'mean',
        before: total(before, was),
        after: total(after, m),
      }),
      steps: number ? list.sort((a, b) => size(b) - size(a)) : list,
    })
  }
  // An atlas gives the owner of a group to its parts. Here, only the capability that has the name counts.
  const members = ({ input }: Atlas, set: ItemSet) => {
    const out = new Map<string, Set<string>>()
    for (const i of input.sets?.[set.id]?.items ?? [])
      for (const c of i.capabilities ?? []) {
        const id = typeof c === 'string' ? c : c.capability
        out.set(id, (out.get(id) ?? new Set<string>()).add(i.name ?? String(i.id)))
      }
    return (n: Node) => [...(out.get(n.id) ?? [])].sort()
  }
  for (const s of after.sets.values()) {
    const was = partner(before.sets, s)
    const name = { column: s.id, label: s.label }
    if (!was) {
      out.push({ ...name, status: 'new', steps: [] })
      continue
    }
    kept.add(was.id)
    const [old, now] = [members(before, was), members(after, s)]
    const list = steps((o, n) => [old(o), now(n)])
    if (list.length) out.push({ ...name, status: 'changed', steps: list })
  }
  for (const x of [...before.measures.values(), ...before.sets.values()])
    if (!kept.has(x.id)) out.push({ column: x.id, label: x.label, status: 'gone', steps: [] })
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
