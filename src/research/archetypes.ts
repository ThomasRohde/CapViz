import { hierarchy, settings, type Branch } from '../core/model.js'
import type { Input, Options } from '../core/types.js'

export const archetypes = {
  flat: 'Flat list',
  poster: 'Large poster',
  mixed: 'Mixed peers',
  grid: 'Shallow grid',
  uneven: 'Uneven domains',
  nested: 'Nested domains',
} as const

/** Visible structure only. A single enclosing group is presentation context.
 * Never use fixture names, capability labels or review results as features. */
export function profile(input: Input, options: Options = {}) {
  const { root, branches } = hierarchy(input, settings(options))
  const wrapper = root.children.length === 1 && root.children[0].children.length > 0
  const domains = wrapper ? root.children[0].children : root.children
  const counts = new Map<Branch, number>()
  let depth = 0,
    mixedLevels = 0
  for (let i = branches.length - 1; i >= 0; i--) {
    const n = branches[i]
    depth = Math.max(depth, n.depth)
    let leaves = 0,
      direct = 0
    for (const child of n.children) {
      leaves += counts.get(child)!
      if (!child.children.length) direct++
    }
    if (direct > 0 && direct < n.children.length) mixedLevels++
    counts.set(n, leaves || 1)
  }
  let lightest = Infinity,
    heaviest = 0,
    directLeaves = 0
  for (const d of domains) {
    lightest = Math.min(lightest, counts.get(d)!)
    heaviest = Math.max(heaviest, counts.get(d)!)
    if (!d.children.length) directLeaves++
  }
  const leaves = counts.get(root)!,
    levels = depth - Number(wrapper),
    spread = heaviest / lightest
  const archetype: keyof typeof archetypes =
    directLeaves === domains.length
      ? 'flat'
      : leaves >= 250
        ? 'poster'
        : directLeaves
          ? 'mixed'
          : levels <= 2
            ? 'grid'
            : spread >= 3
              ? 'uneven'
              : 'nested'
  return { archetype, leaves, levels, domains: domains.length, directLeaves, mixedLevels, spread }
}

export type Candidate = 'stable' | 'flush' | 'adaptive'
type Metrics = { maxAreaRatio: number; maxAddedHeight: number; displayType: number; empty: number }
type Observation = { svg: string } & Metrics
export interface Trial {
  rowChanges: number
  stable: Observation
  flush: Observation
  adaptive: Observation
}
const readingBand = (type: number) => (type < 10 ? 0 : type < 13 ? 1 : 2)

/** Offline hypothesis only. Expects three validated, non-fallback fresh
 * results from the SAME model, frame and constraints. No production dispatch. */
export function stretchOnly(
  stats: ReturnType<typeof profile>,
  trial: Trial,
  pitch: number,
): { revision: Candidate; reason: string } {
  if (!Number.isFinite(pitch) || pitch <= 0) throw Error('A positive leaf pitch is required')
  const { stable, flush, adaptive } = trial
  if (stats.archetype === 'flat' || (stable.svg === flush.svg && flush.svg === adaptive.svg))
    return { revision: 'stable', reason: 'No alignment decision' }
  if (readingBand(adaptive.displayType) < readingBand(stable.displayType))
    return { revision: 'flush', reason: 'Preserve the fitted type band' }
  if (flush.maxAreaRatio >= 2 || flush.maxAddedHeight > 2 * pitch)
    return { revision: 'adaptive', reason: 'Avoid doubled area or more than two added rows' }
  return { revision: 'flush', reason: 'Alignment within the trial limits' }
}

/** Second hypothesis, fixed before generating the new-model panel. A benefit
 * from recomposition has to outweigh the loss of aligned group edges. */
export function previewChoice(
  stats: ReturnType<typeof profile>,
  trial: Trial,
  pitch: number,
): { revision: Candidate; reason: string } {
  const first = stretchOnly(stats, trial, pitch)
  if (first.revision === 'stable') return first
  if (!trial.rowChanges) return { revision: 'flush', reason: 'Same row assignments' }
  if (readingBand(trial.adaptive.displayType) < readingBand(trial.stable.displayType)) return first
  if (first.revision === 'adaptive') return first
  if (stats.archetype === 'uneven' && trial.adaptive.empty < trial.flush.empty)
    return { revision: 'adaptive', reason: 'Repacked unequal domains with less free space' }
  return { revision: 'flush', reason: 'Keep aligned groups' }
}
