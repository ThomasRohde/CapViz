import type { Atlas } from '../model/atlas.js'
import { compare } from '../model/compare.js'
import type { Change } from '../model/compare.js'
import type { Node } from '../model/types.js'
import { path } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import type { Context } from './view.js'

/** A change below the level of the picture. */
export interface Inner {
  kind: Change
  id: string
  name: string
  /** The name before the change. */
  was?: string
  /** The names of the parents, for a move. */
  from?: string
  to?: string
  /** The number of changed or moved capabilities: this one, and those inside it. */
  size: number
  /** The visible capability that has the change inside. */
  holder: Node
}

export interface InnerChanges {
  /** The number of changes of each kind at the hidden levels. A new part counts with all that is in it. */
  total: Record<Change, number>
  all: number
  /** The changes by the id of the visible capability, the largest first. A new part has one entry. */
  by: Map<string, { count: number; list: Inner[] }>
  /** The same for the full picture. */
  list: Inner[]
}

const parts = (n: Node): number => n.children.reduce((a, x) => a + 1 + parts(x), 0)

/** The changes that a picture of a higher level hides. */
export function innerChanges(before: Atlas, after: Atlas): InnerChanges {
  const total: Record<Change, number> = { added: 0, removed: 0, renamed: 0, moved: 0 }
  const out: InnerChanges = { total, all: 0, by: new Map(), list: [] }
  if (!after.leaves.some((l) => after.below(l))) return out
  const deep = after.with({ level: undefined }),
    old = before.with({ level: undefined })
  const seen = new Set([...after.nodes, ...before.nodes].map((n) => n.id))
  const changes = compare(old, deep).filter((q) => !seen.has(q.id))
  const kinds = new Map<string, Set<Change>>()
  for (const q of changes) kinds.set(q.id, (kinds.get(q.id) ?? new Set()).add(q.kind))
  for (const q of changes) {
    const gone = q.kind === 'removed'
    const node = (gone ? old : deep).find(q.id)!
    // A capability that is gone has its place in the earlier version only.
    let holder: Node | undefined
    for (let o: Node | null = node; o && !holder; o = o.parent) holder = after.visible(o.id)
    if (!holder) continue
    total[q.kind]++
    out.all++
    const own = out.by.get(holder.id) ?? { count: 0, list: [] }
    out.by.set(holder.id, own)
    own.count++
    // A part of a new part is not a second piece of news.
    if ((gone || q.kind === 'added') && node.parent && kinds.get(node.parent.id)?.has(q.kind)) continue
    own.list.push({
      kind: q.kind,
      id: q.id,
      name: node.short,
      was: q.before,
      from: q.from,
      to: q.to,
      size: 1 + parts(node),
      holder,
    })
  }
  const order: Change[] = ['added', 'removed', 'moved', 'renamed']
  const larger = (a: Inner, b: Inner) => b.size - a.size || order.indexOf(a.kind) - order.indexOf(b.kind)
  for (const own of out.by.values()) own.list.sort(larger)
  out.list = [...out.by.values()].flatMap((x) => x.list).sort(larger)
  return out
}

/** A small sign for each kind, so that the colour is not alone: plus, minus, arrow and two waves. */
export function sign(kind: Change, x: number, y: number, r: number, stroke: string): Mark {
  const d = {
    added: `M${x - r} ${y}h${2 * r}M${x} ${y - r}v${2 * r}`,
    removed: `M${x - r} ${y}h${2 * r}`,
    moved: `M${x - r} ${y}h${2 * r}M${x + r * 0.2} ${y - r * 0.8}L${x + r} ${y}L${x + r * 0.2} ${y + r * 0.8}`,
    renamed: `M${x - r} ${y - r * 0.45}h${2 * r}M${x - r} ${y + r * 0.45}h${2 * r}`,
  }[kind]
  return path(d, { fill: 'none', stroke, 'stroke-width': r * 0.52, 'stroke-linejoin': 'round' })
}

/** The lines below a name: the largest changes with their names, and how many more there are. */
export function innerLines(
  c: Context,
  own: { count: number; list: readonly Inner[] },
  width: number,
  room: number,
  size: number,
): { kind?: Change; first?: boolean; text: string }[] {
  const out: { kind?: Change; first?: boolean; text: string }[] = []
  let left = own.count
  for (const q of own.list) {
    const lines = c.text.wrap(q.name, size, width, 600)
    const whole = lines.every((t) => c.text.width(t, size, 600) <= width)
    // The last line is for the number of the others.
    const need = lines.length + (left > 1 ? 1 : 0)
    if (!whole || out.length + need > room) break
    lines.forEach((text, i) => out.push({ kind: q.kind, first: !i, text }))
    left--
  }
  if (left === own.count) return room > 0 ? [{ text: left + (left === 1 ? ' change' : ' changes') }] : []
  if (left) out.push({ text: `and ${left} more` })
  return out
}
