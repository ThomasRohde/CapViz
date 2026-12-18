import type { Branch } from './model.js'
import type { Frame, Settings, SearchStats } from './types.js'
export interface Plan extends Frame {
  node: Branch
  rows: Plan[][]
  offsets?: number[]
  /** Hugging size of a box that `justify` stretched. */
  fit?: Frame
}
/** Revisions that include the cycle 4 update repairs. */
export const repairing = (o: Settings) =>
  o.revision === 'stable' || o.revision === 'flush' || o.revision === 'adaptive'
/** The flush revision stretches containers after the search. Leaves never change. */
export const flush = (o: Settings) => o.revision === 'flush' && o.algorithm === 'capviz'
export const adaptive = (o: Settings) => o.revision === 'adaptive' && o.algorithm === 'capviz'
export function shape(node: Branch, rows: Plan[][], o: Settings): Plan {
  if (!rows.length) return { node, rows, width: o.leafWidth, height: o.leafHeight }
  const pad = node.depth ? o.padding : 0
  let width = 0,
    height = (node.depth ? o.titleHeight : 0) + pad * 2 - o.gap
  for (const row of rows) {
    let w = -o.gap,
      h = 0
    for (const p of row) {
      w += p.width + o.gap
      h = Math.max(h, p.height)
    }
    width = Math.max(width, w)
    height += h + o.gap
  }
  return { node, rows, width: width + pad * 2, height }
}
export const limit = (node: Branch, o: Settings) =>
  (o.maxWidth ?? Infinity) - Math.max(0, node.depth - 1) * 2 * o.padding
export const frameArea = (p: Frame, o: Settings) =>
  Math.max(
    (p.width ** 2 * o.frame.height) / o.frame.width,
    (p.height ** 2 * o.frame.width) / o.frame.height,
  )
export const stats = (): SearchStats => ({
  attempts: 0,
  candidates: 0,
  maxFrontier: 0,
  pruned: 0,
  exhausted: false,
  fallback: false,
  finalists: 0,
  reasons: [],
  searchLimit: 0,
  intervals: 0,
  heightMatches: 0,
  maxBeam: 0,
  truncatedGroups: 0,
  priorCandidates: 0,
  retainedSizes: 0,
  decisions: [],
})
export const compareKeys = (a: readonly number[], b: readonly number[]) => {
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i]
    if (d) return d
  }
  return 0
}
export class BudgetExceeded extends Error {
  constructor(message = 'Search operation budget reached') {
    super(message)
  }
}
export function attempt(stats: SearchStats, units = 1) {
  if (stats.attempts + units > stats.searchLimit) {
    stats.exhausted = true
    throw new BudgetExceeded()
  }
  stats.attempts += units
}
export function chunk<T>(items: T[], n: number) {
  const result: T[][] = []
  for (let i = 0; i < items.length; i += n) result.push(items.slice(i, i + n))
  return result
}
