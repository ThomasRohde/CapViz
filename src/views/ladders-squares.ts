import { nice } from '../model/atlas.js'
import { bandOf } from '../model/bands.js'
import type { Node } from '../model/types.js'
import { range } from '../scene/geometry.js'
import type { Bound } from './view.js'

/** What stands in one square, from the weakest to the strongest. */
export interface Place {
  value: number
  node?: Node
  /** In a large model, the other capabilities of a level share a square. */
  others?: Node[]
}
export interface Zone {
  value: number
  from: number
  to: number
}

/**
 * The same measure as the reader sees it. A combined value has many digits. Two capabilities that both
 * have 3.4 on the board are equal, so they can change places.
 */
export function tidy(m: Bound): Bound & { round: (v: number) => number } {
  const known = new Map<Node, number | undefined>()
  const digits = m.high - m.low > 20 ? 1 : 10
  const near = (v: number, by: number) => Math.round(v * by) / by
  // A value of 1.96 is below a limit of 2, so it does not become 2.
  const same = (v: number, w: number) => !m.bands || bandOf(m.bands, v) === bandOf(m.bands, w)
  const round = (v: number) =>
    [digits, digits * 10, digits * 100].map((by) => near(v, by)).find((w) => same(v, w)) ?? v
  const of = (node: Node) => {
    if (known.has(node)) return known.get(node)
    const v = m.of(node)
    const short = v === undefined ? undefined : round(v)
    known.set(node, short)
    return short
  }
  return { ...m, of, round }
}

/** Squares of one level stand together. With many different values, a level is a round part of the scale. */
export function zonesOf(values: readonly number[], level: Bound) {
  const some = new Set(values).size
  const step = nice((level.high - level.low) / 10)
  const zone = (v: number) =>
    some <= 10 ? v : level.low + Math.floor((v - level.low) / step + 1e-9) * step
  const zones: Zone[] = []
  values.forEach((v, i) => {
    const last = zones[zones.length - 1]
    if (last && last.value === zone(v)) last.to = i + 1
    else zones.push({ value: zone(v), from: i, to: i + 1 })
  })
  return { zone, zones }
}

/** The most capabilities that share one square. Each one is a dot there. */
const crowd = 110

/**
 * A board with 400 squares has no room for a name. So the capabilities with a snake or a ladder and the
 * most important ones have a square, and the others of the same level share one at its end.
 */
export function fold(
  all: readonly Place[],
  zone: (v: number) => number,
  /** The capabilities that must have a square of their own. */
  keep: ReadonlySet<Node>,
  weight: (node: Node) => number,
  squares: number,
): Place[] {
  const levels = new Map<number, Place[]>()
  for (const p of all) levels.set(zone(p.value), [...(levels.get(zone(p.value)) ?? []), p])
  const parts = [...levels.values()].map((list) => {
    const must = list.filter((p) => keep.has(p.node!)).length
    const shared = Math.min(3, Math.ceil(list.length / crowd))
    return { list, own: Math.min(list.length, Math.max(must, 2)), shared }
  })
  // The next square goes to the level that has the most capabilities for each square.
  const used = () => parts.reduce((sum, p) => sum + p.own + p.shared, 0)
  for (let left = squares - used(); left > 0; left--) {
    const next = parts
      .filter((p) => p.own < p.list.length)
      .sort((a, b) => b.list.length / b.own - a.list.length / a.own)[0]
    if (!next) break
    next.own++
  }
  return parts.flatMap(({ list, own, shared }) => {
    const order = [...list].sort(
      (a, b) =>
        Number(keep.has(b.node!)) - Number(keep.has(a.node!)) ||
        weight(b.node!) - weight(a.node!) ||
        a.node!.index - b.node!.index,
    )
    const first = new Set(order.slice(0, list.length - own < 2 ? list.length : own))
    const rest = list.filter((p) => !first.has(p)).map((p) => p.node!)
    rest.sort((a, b) => a.domain.tone - b.domain.tone || a.index - b.index)
    const value = list[list.length - 1].value
    const size = Math.ceil(rest.length / shared)
    return [
      ...list.filter((p) => first.has(p)),
      ...range(Math.ceil(rest.length / Math.max(1, size))).map((i) => ({
        value,
        others: rest.slice(i * size, (i + 1) * size),
      })),
    ]
  })
}

/** The squares after the strongest capability. They stand for the levels that nobody has today. */
export function above(
  level: Bound,
  /** The targets that are higher than each value of today. */
  targets: readonly number[],
  zone: (v: number) => number,
  top: number,
  from: number,
  to: number,
): Zone[] {
  const room = to - from
  if (room < 1) return []
  const wishes = new Map<number, number>()
  const add = (v: number, k: number) => {
    const z = zone(v) > zone(top) ? zone(v) : level.high
    wishes.set(z, (wishes.get(z) ?? 0) + k)
  }
  if (top < level.high) add(level.high, 0)
  for (const t of targets) add(t, 1)
  const levels = [...wishes].sort((a, b) => a[0] - b[0]).slice(-room)
  if (!levels.length) return [{ value: level.high, from, to }]
  const total = levels.reduce((a, x) => a + x[1], 0) || 1
  const spare = room - levels.length
  let at = from
  let used = 0
  return levels.map(([value, k], i) => {
    used += k
    const end = i === levels.length - 1 ? to : from + i + 1 + Math.round((spare * used) / total)
    const z = { value, from: at, to: end }
    at = end
    return z
  })
}
