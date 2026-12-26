import type { Atlas } from '../model/atlas.js'
import { allLevels, levelEnd, levelName, shareOf } from '../model/count.js'
import { lastDay } from '../model/support.js'
import type { Item, ItemSet, Measure, Node } from '../model/types.js'
import { sum } from '../scene/geometry.js'
import { decimal } from './view.js'

/*
 * What the programmes change, for each view that asks. A programme that has ended changes nothing now. All values
 * come from the lowest level of the full model, because a programme that changes 68 of the 170 parts of a
 * capability closes only the gap of these 68.
 */

const eps = 1e-9

/** The target of a measure, when that measure is what a capability is now. */
export function targetFor(atlas: Atlas, now: Measure | undefined): Measure | undefined {
  if (now?.role !== 'maturity' || now.type !== 'number') return undefined
  return [...atlas.measures.values()].find((t) => t.role === 'target' && t.type === 'number' && t.coverage)
}

/**
 * True when a programme has ended on the date of the model. One that ends on this day has ended, as the support of a
 * system has. Without an end or without that date, nobody knows, so it still counts. A month without a day lasts to
 * its end.
 */
export function isOver(atlas: Atlas, set: ItemSet, item: Item): boolean {
  const today = set.dated ? atlas.today() : 0
  if (!today || item.end === undefined) return false
  return lastDay(item) <= today + eps
}

/**
 * True when there is a day on which all of them run. Programmes in one quarter are often not at the same time: one can
 * end before another one starts.
 */
export function runAtOnce(items: readonly Item[]): boolean {
  const last = (i: Item) => i.end! + (/^\d{4}-\d{2}$/.test(String(i.data.end)) ? 1 - eps : 0)
  return Math.max(...items.map((i) => i.start!)) <= Math.min(...items.map(last))
}

/** The programmes that change something in the picture: those that still work or start later, and those that ended. */
export function splitOf(atlas: Atlas, set: ItemSet | undefined): { live: Item[]; over: Item[] } {
  const live: Item[] = [],
    over: Item[] = []
  for (const i of set?.items ?? []) if (i.nodes.length) (isOver(atlas, set!, i) ? over : live).push(i)
  return { live, over }
}

/** A capability at the lowest level of the full model. */
export interface Piece {
  node: Node
  now?: number
  goal?: number
  /** What is missing to the target. It is 0 at the target, above it, and when a value is missing. */
  gap: number
  /** The programmes that change it: those that have not ended, and those that have. */
  live: Item[]
  over: Item[]
}

/** The pieces in a visible capability. All views that say what a programme reaches use them. */
export function piecesOf(
  atlas: Atlas,
  now: Measure,
  goal: Measure,
  set: ItemSet | undefined,
): (node: Node) => Piece[] {
  const { full } = atlas
  const work = new Map<Node, Item[]>()
  const whole = set && full.sets.get(set.id)
  for (const item of whole?.items ?? [])
    for (const node of item.nodes) {
      const own = work.get(node)
      if (own) own.push(item)
      else work.set(node, [item])
    }
  const ended = new Set(splitOf(full, whole).over)
  return (node) =>
    (full.find(node.id) ?? node).leaves.map((leaf) => {
      const [a, b] = [full.number(now, leaf), full.number(goal, leaf)]
      const all = work.get(leaf) ?? []
      return {
        node: leaf,
        now: a,
        goal: b,
        gap: a === undefined || b === undefined ? 0 : Math.max(0, b - a),
        live: all.filter((i) => !ended.has(i)),
        over: all.filter((i) => ended.has(i)),
      }
    })
}

/** How far some gains bring the mean of a capability, when so many of its pieces have a value. */
export const lift = (gains: readonly number[], known: number) => sum(gains) / Math.max(1, known)

/** Where all programmes that have not ended bring the mean of a capability. */
export function reachOf(now: number, pieces: readonly Piece[]): number {
  const known = pieces.filter((p) => p.now !== undefined).length
  return (
    now +
    lift(
      pieces.map((p) => (p.live.length ? p.gap : 0)),
      known,
    )
  )
}

/**
 * Why no programme works in the picture: "No programme works in Payments." or "All 6 programmes have ended." It is
 * empty when one still works, and when the model has none.
 */
export function idleText(atlas: Atlas, set: ItemSet | undefined, word = 'programme'): string {
  if (!set) return ''
  const { live, over } = splitOf(atlas, set)
  if (live.length) return ''
  const here = atlas.options.focus === undefined ? '' : ` in ${atlas.name}`
  if (!over.length) return here && `No ${word} works${here}.`
  const all =
    over.length === 1
      ? `The only ${word}`
      : over.length === 2
        ? `Both ${word}s`
        : `All ${decimal(over.length)} ${word}s`
  return `${all}${here} ${over.length === 1 ? 'has' : 'have'} ended.`
}

/** " at the lowest level", for a count of its capabilities. In a small model, only those are capabilities. */
export function lowest(atlas: Atlas): string {
  const name = levelName(allLevels(atlas))
  return name && ' ' + name
}

/** The first ones of a sorted list, when they are equal. A sentence about the largest one must name them all. */
export const firstOf = <T>(sorted: readonly T[], value: (t: T) => number): T[] =>
  sorted.filter((t) => Math.abs(value(t) - value(sorted[0])) < 1e-6)

/**
 * How many of the visible capabilities have a gap: "21 of the 31 capabilities at level 3 have a gap." `all` is their
 * number, and `known` is the number of those with a value and a target.
 */
export function gapText(atlas: Atlas, open: number, known: number, all = atlas.leaves.length): string {
  const part = known < all ? ' with a value' : ''
  if (!known) return 'No gap is known.'
  if (!open) return `No capability${levelEnd(atlas)}${part} has a gap.`
  if (known === 1) return `The only capability${levelEnd(atlas)}${part} has a gap.`
  if (open < known) return `${shareOf(atlas, open, known)}${part} ${open === 1 ? 'has' : 'have'} a gap.`
  return `${known === 2 ? 'Both' : `All ${decimal(known)}`} capabilities${levelEnd(atlas)}${part} have a gap.`
}
