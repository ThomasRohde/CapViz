import type { Item, Node } from '../model/types.js'
import { sum } from '../scene/geometry.js'
import type { Bound, Context } from './view.js'

/** One line of a receipt. */
export interface Line {
  node?: Node
  name: string
  /** What stands before the money: "1/2" for two equal parts, or a part in percent. */
  piece: string
  /** The money on this line. It is not there when the model has no cost for the capability. */
  amount?: number
}
export interface Slip {
  title: string
  lines: Line[]
  total: number
}
export interface Slips {
  slips: Slip[]
  /** The money that no product uses. */
  loose: Slip
  /** The products that use each capability, or a part of it. */
  users: Map<Node, Item[]>
  /** Some lines have only a part of a capability, because a product uses less than all of it. */
  parts: boolean
}
export const paid = (l: Line) => l.amount ?? 0

/**
 * The money of each capability for each product, and without one.
 *
 * The picture can show a higher level than the one that a product names. Then the product pays only for
 * the capabilities below that it uses, and not for all of them. So the totals are the same at each level.
 */
export function slipsOf(c: Context, cost: Bound, setId: string, items: readonly Item[]): Slips {
  const { atlas } = c
  const users = new Map<Node, Item[]>()
  for (const it of items) for (const l of it.nodes) users.set(l, [...(users.get(l) ?? []), it])
  // The money of each capability, by product. The key '' has the money without a product.
  const money = new Map<Node, Map<string, number>>()
  const add = (node: Node, key: string, value: number) => {
    const own = money.get(node) ?? new Map<string, number>()
    money.set(node, own.set(key, (own.get(key) ?? 0) + value))
  }
  const deep = atlas.options.level === undefined ? atlas : atlas.with({ level: undefined })
  const measure = deep.measures.get(cost.id)!
  const by = new Map<Node, string[]>()
  const shown = new Set(items.map((i) => i.id))
  for (const it of deep.sets.get(setId)?.items ?? [])
    if (shown.has(it.id)) for (const l of it.nodes) by.set(l, [...(by.get(l) ?? []), it.id])
  const visible = new Map(atlas.leaves.map((l) => [l.id, l]))
  for (const leaf of deep.leaves) {
    let up: Node | null = leaf
    while (up && !visible.has(up.id)) up = up.parent
    const node = up && visible.get(up.id)
    const value = deep.number(measure, leaf)
    if (!node || value === undefined) continue
    const own = by.get(leaf) ?? ['']
    for (const id of own) add(node, id, Math.max(0, value) / own.length)
  }

  let parts = false
  const lineOf = (node: Node, key: string): Line => {
    const own = money.get(node)
    const all = own ? sum([...own.values()]) : 0
    const number = key ? users.get(node)!.length : 1
    const part = all ? (own!.get(key) ?? 0) / all : 1 / number
    const equal = Math.abs(part - 1 / number) < 1e-6
    if (!equal) parts = true
    const percent = Math.round(100 * part)
    const whole = cost.of(node)
    return {
      node,
      name: node.short,
      amount: whole === undefined ? undefined : Math.max(0, whole) * part,
      piece: equal ? (number > 1 ? '1/' + number : '') : percent ? percent + '%' : '<1%',
    }
  }
  const make = (title: string, key: string, nodes: readonly Node[]): Slip => {
    const lines = nodes
      .map((node) => lineOf(node, key))
      .sort((a, b) => (b.amount ?? -1) - (a.amount ?? -1) || a.node!.index - b.node!.index)
    return { title, lines, total: sum(lines.map(paid)) }
  }
  const slips = items.map((it) => make(it.name, it.id, it.nodes)).sort((a, b) => b.total - a.total)
  const loose = atlas.leaves.filter((l) => !users.has(l) || (money.get(l)?.get('') ?? 0) > 1e-9)
  return { slips, loose: make('Not on any receipt', '', loose), users, parts }
}
