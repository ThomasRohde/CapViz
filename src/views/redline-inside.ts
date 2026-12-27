import type { Atlas } from '../model/atlas.js'
import { compare } from '../model/compare.js'
import type { Change, ValueChange } from '../model/compare.js'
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

/** The changes inside one visible capability. */
export interface Inside {
  /** The number of new, gone, renamed and moved capabilities, and how many there are of each kind. */
  count: number
  kinds: Record<Change, number>
  /** The largest first. A new part has one entry. */
  list: Inner[]
  /** The number of changed values, such as a cost or an owner, for each column. */
  values: Map<string, number>
}

export interface InnerChanges {
  /** The number of changes of each kind at the hidden levels. A new part counts with all that is in it. */
  total: Record<Change | 'value', number>
  all: number
  /** The changes by the id of the visible capability. */
  by: Map<string, Inside>
  /** The same for the full picture. */
  list: Inner[]
}

const parts = (n: Node): number => n.children.reduce((a, x) => a + 1 + parts(x), 0)

/** The changes that a picture of a higher level hides. `values` has the changed values of all levels. */
export function innerChanges(before: Atlas, after: Atlas, values: readonly ValueChange[]): InnerChanges {
  const total = { added: 0, removed: 0, renamed: 0, moved: 0, value: 0 }
  const out: InnerChanges = { total, all: 0, by: new Map(), list: [] }
  if (!after.leaves.some((l) => after.below(l))) return out
  const deep = after.with({ level: undefined }),
    old = before.with({ level: undefined })
  const seen = new Set([...after.nodes, ...before.nodes].map((n) => n.id))
  const changes = compare(old, deep).filter((q) => !seen.has(q.id))
  const kinds = new Map<string, Set<Change>>()
  for (const q of changes) kinds.set(q.id, (kinds.get(q.id) ?? new Set()).add(q.kind))
  const at = (holder: Node) => {
    const own: Inside = out.by.get(holder.id) ?? {
      count: 0,
      kinds: { added: 0, removed: 0, renamed: 0, moved: 0 },
      list: [],
      values: new Map(),
    }
    out.by.set(holder.id, own)
    out.all++
    return own
  }
  for (const v of values)
    for (const s of v.steps) {
      const holder = seen.has(s.id) ? undefined : after.visible(s.id)
      if (!holder) continue
      const own = at(holder)
      own.values.set(v.label, (own.values.get(v.label) ?? 0) + 1)
      total.value++
    }
  for (const q of changes) {
    const gone = q.kind === 'removed'
    const node = (gone ? old : deep).find(q.id)!
    // A capability that is gone has its place in the earlier version only.
    let holder: Node | undefined
    for (let o: Node | null = node; o && !holder; o = o.parent) holder = after.visible(o.id)
    if (!holder) continue
    total[q.kind]++
    const own = at(holder)
    own.count++
    own.kinds[q.kind]++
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

const sum = (values: ReadonlyMap<string, number>) => [...values.values()].reduce((a, b) => a + b, 0)
const plural = (n: number, one: string) => n.toLocaleString('en-GB') + ' ' + one + (n === 1 ? '' : 's')
/** The number of all changes inside a box. */
export const inAll = (own: Inside) => own.count + sum(own.values)

/** What is in a box, such as `2 added, 1 removed and 12 changed values: Maturity 8, Owner 4`. */
export function innerSays(own: Inside) {
  const kinds = (['added', 'removed', 'renamed', 'moved'] as const)
    .filter((k) => own.kinds[k])
    .map((k) => own.kinds[k].toLocaleString('en-GB') + ' ' + k)
  const values = sum(own.values)
  const columns = [...own.values].sort((a, b) => b[1] - a[1]).map(([label, n]) => label + ' ' + n)
  if (values) kinds.push(plural(values, 'changed value') + ' (' + columns.join(', ') + ')')
  return kinds.join(', ')
}

/** A small sign for each kind, so that the colour is not alone: plus, minus, arrow, two waves and a ring. */
export function sign(kind: Change | 'value', x: number, y: number, r: number, stroke: string): Mark {
  const d = {
    added: `M${x - r} ${y}h${2 * r}M${x} ${y - r}v${2 * r}`,
    removed: `M${x - r} ${y}h${2 * r}`,
    moved: `M${x - r} ${y}h${2 * r}M${x + r * 0.2} ${y - r * 0.8}L${x + r} ${y}L${x + r * 0.2} ${y + r * 0.8}`,
    renamed: `M${x - r} ${y - r * 0.45}h${2 * r}M${x - r} ${y + r * 0.45}h${2 * r}`,
    value: `M${x - r * 0.8} ${y - r * 0.8}h${1.6 * r}v${1.6 * r}h${-1.6 * r}Z`,
  }[kind]
  return path(d, { fill: 'none', stroke, 'stroke-width': r * 0.52, 'stroke-linejoin': 'round' })
}

export interface InnerLine {
  kind?: Change | 'value'
  first?: boolean
  text: string
}
/**
 * The lines below a name: the largest changes with their names, how many more there are, and how many values changed.
 * Each change is in one of the numbers.
 */
export function innerLines(
  c: Context,
  own: Inside,
  width: number,
  room: number,
  size: number,
): InnerLine[] {
  const all = inAll(own),
    values = sum(own.values)
  if (room < 1) return []
  const fits = (text: string) => c.text.width(text, size, 600) <= width
  const total = plural(all, 'change')
  const said = [plural(values, 'changed value'), plural(values, 'value')].find(fits)
  // The values have a line of their own, when there is one. All other names come before it.
  const last: InnerLine[] = values && said ? [{ kind: 'value', first: true, text: said }] : []
  if (values && (!said || (own.count && room < 2))) return [{ text: total }]
  const out: InnerLine[] = []
  const names = room - last.length
  let left = own.count
  for (const q of own.list) {
    const lines = c.text.wrap(q.name, size, width, 600)
    // The last line is for the number of the others.
    const need = lines.length + (left > 1 ? 1 : 0)
    if (!lines.every(fits) || out.length + need > names) break
    lines.forEach((text, i) => out.push({ kind: q.kind, first: !i, text }))
    left--
  }
  if (left && left < own.count) out.push({ text: `and ${left} more` })
  if (!left || left < own.count) return [...out, ...last]
  // No name has room. Then the numbers tell it.
  const others = plural(left, 'other change')
  if (!values) return [{ text: total }]
  return fits(others) ? [...last, { text: others }] : [{ text: total }]
}
