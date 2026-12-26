import type { Node } from '../model/types.js'
import { g, path } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { clamp, draw } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import { glow } from './spectrum-light.js'
import type { Context } from './view.js'

/** The parts of the layout that the names need. `u` goes along the capabilities, `v` away from the lamp. */
export interface Along {
  tall: boolean
  u0: number
  u1: number
  pitch: number
  at: (l: Node) => number
}

/** One name: the middle of its lines, and the place where the text stands. */
export interface Label {
  node: Node
  from: number
  to: number
}

/** What the reference strip tells: the names of the capabilities, or the names of their groups. */
export interface Names {
  size: number
  list: readonly Label[]
  /** True when the names stand beside their lines, with a thin line to show which ones they belong to. */
  moved: boolean
  /** The room for the thin lines. */
  lead: number
  /** The longest name. */
  long: number
}

const largest = 13.5
/** The room that a line of text needs, as a part of its size. */
const line = 0.97

/**
 * Select the names that a reader can read. A name stands at its own line when there is room. If not,
 * only the capabilities in a strip get a name, and the names move apart. In a very large model, the
 * names of the groups replace the names of the capabilities.
 */
export function naming(
  c: Context,
  p: Along,
  uses: ReadonlyMap<Node, number>,
  both: ReadonlySet<Node>,
  most: number,
): Names {
  const { leaves, groups } = c.atlas
  const least = Math.max(c.text.floor, 9.5)
  const good = Math.max(least, 10.5)
  const long = (nodes: readonly Node[], size: number) =>
    Math.max(0, ...nodes.map((l) => c.text.width(l.short, size, 700)))
  const middle = (l: Node) => p.at(l) + p.pitch / 2
  const own = Math.max(least, Math.min(largest, p.pitch / line))
  const fits = own * line <= p.pitch + 0.01
  const stay = (): Names => ({
    size: own,
    list: leaves.map((l) => ({ node: l, from: middle(l), to: middle(l) })),
    moved: false,
    lead: 6,
    long: long(leaves, own),
  })
  if (fits && own >= 11.5) return stay()

  const span = p.u1 - p.u0
  /** The largest size at which these names have room along the strip and away from it. */
  const sizeOf = (nodes: readonly Node[]) =>
    Math.min(
      largest,
      span / nodes.length / line,
      Math.max(good, (most * 10) / Math.max(1, long(nodes, 10))),
    )
  const spread = (nodes: readonly Node[], size: number): Names => {
    const need = size * line
    const wish = nodes.map((x) => (middle(x.leaves[0]) + middle(x.leaves[x.leaves.length - 1])) / 2)
    const to = apart(wish, need, p.u0 + need / 2, p.u1 - need / 2)
    const far = Math.max(0, ...to.map((u, i) => Math.abs(u - wish[i])))
    return {
      size,
      list: nodes.map((node, i) => ({ node, from: wish[i], to: to[i] })),
      moved: true,
      lead: 14 + Math.min(12, far * 0.12),
      long: long(nodes, size),
    }
  }

  const used = leaves.filter((l) => uses.get(l))
  const size = used.length ? sizeOf(used) : 0
  if (size >= good && (!fits || size > own * 1.1)) return spread(used, size)
  if (fits) return stay()

  // A group that stands for its whole domain has no name of its own.
  const sets = groups.filter((x) => !x.implicit && x.leaves.some((l) => uses.get(l)))
  const byGroup = sets.length > 1 && sets.length < used.length * 0.6
  const all = byGroup ? sets : used
  if (byGroup && sizeOf(sets) >= good) return spread(sets, sizeOf(sets))
  // There are too many names. The ones with something in common come first, and then the ones in the most strips.
  const shared = new Map(all.map((x) => [x, x.leaves.filter((l) => both.has(l)).length]))
  const weight = new Map(all.map((x) => [x, x.leaves.reduce((sum, l) => sum + (uses.get(l) ?? 0), 0)]))
  const first = [...all]
    .sort(
      (a, b) =>
        Number(!!shared.get(b)) - Number(!!shared.get(a)) ||
        weight.get(b)! - weight.get(a)! ||
        a.index - b.index,
    )
    .slice(0, Math.max(1, Math.floor(span / (good * line))))
  return spread(
    first.sort((a, b) => a.index - b.index),
    good,
  )
}

/** Move places apart until there is `need` between them, with the smallest moves. */
function apart(wish: readonly number[], need: number, low: number, high: number): number[] {
  // Without the room for each name, the order is the only rule. Then places that go back share their mean.
  const runs: { sum: number; n: number }[] = []
  wish.forEach((u, i) => {
    let run = { sum: u - i * need, n: 1 }
    for (let last = runs.at(-1); last && last.sum / last.n > run.sum / run.n; last = runs.at(-1)) {
      run = { sum: run.sum + last.sum, n: run.n + last.n }
      runs.pop()
    }
    runs.push(run)
  })
  const top = high - (wish.length - 1) * need
  return runs
    .flatMap(({ sum, n }) => Array<number>(n).fill(clamp(sum / n, low, Math.max(low, top))))
    .map((u, i) => u + i * need)
}

/** The marks of one name: the text, and the thin line from its capabilities. */
export function nameMarks(
  c: Context,
  p: Along & {
    level: boolean
    ref: readonly [number, number]
    body: number
    point: (u: number, v: number) => Point
  },
  names: Names,
  { node, from, to }: Label,
  look: { strong: boolean; used: boolean },
): Mark {
  const { size } = names
  const v = p.ref[1] + names.lead
  const room = p.level ? p.pitch - 6 : p.body - v - 6
  const weight = look.strong ? 700 : 500
  const text = c.text.cut(node.short, size, room, weight)
  const attrs = {
    'font-weight': weight,
    fill: look.strong ? '#FFFFFF' : look.used ? c.quiet : '#8193A1',
  }
  const label = p.tall
    ? c.label(v, to + size * 0.35, text, size, attrs)
    : p.level
      ? c.label(to, v + size, text, size, { ...attrs, 'text-anchor': 'middle' })
      : c.label(0, 0, text, size, {
          ...attrs,
          x: null,
          y: null,
          'text-anchor': 'end',
          transform: 'translate(' + (to + size * 0.35).toFixed(2) + ' ' + v.toFixed(2) + ') rotate(-90)',
        })
  if (!names.moved) return label
  const stroke = look.strong ? '#FFFFFF' : c.thin(glow(c, node))
  const group = node.children.length > 0
  const start = p.ref[1] + (group ? 4 : 1)
  const thin = { fill: 'none', stroke, 'stroke-width': look.strong ? 1.3 : 0.9, 'pointer-events': 'none' }
  const ends = group
    ? [p.at(node.leaves[0]) + 0.6, p.at(node.leaves[node.leaves.length - 1]) + p.pitch - 0.6]
    : []
  return g(
    {},
    group &&
      path(
        draw(
          ends.map((u) => p.point(u, start)),
          false,
        ),
        { ...thin, 'stroke-width': 1.8 },
      ),
    path(
      draw([p.point(from, start), p.point(from, start + 2), p.point(to, v - 5), p.point(to, v - 2)], false),
      {
        ...thin,
        'stroke-linejoin': 'round',
      },
    ),
    label,
  )
}

/** The box of a name that stands for a group. */
export const areaOf = (
  p: Along & { box: (u: number, v: number, du: number, dv: number) => Box; ref: readonly [number, number] },
  node: Node,
): Box => {
  const from = p.at(node.leaves[0])
  return p.box(
    from,
    p.ref[0],
    p.at(node.leaves[node.leaves.length - 1]) + p.pitch - from,
    p.ref[1] - p.ref[0],
  )
}
