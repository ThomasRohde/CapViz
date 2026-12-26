import type { Atlas } from '../model/atlas.js'
import { shareOf, shownCount } from '../model/count.js'
import { decimal } from './view.js'

/**
 * The words for a model in which some values are missing. A capability without a value is not a "no", so a count has
 * only those with a value: "2 of the 3 capabilities with a value". With all values, it is "2 of 10 capabilities".
 */
export function shareKnown(atlas: Atlas, value: number, known: number): string {
  if (known === atlas.leaves.length) return shareOf(atlas, value)
  return `${decimal(value)} of the ${shownCount(atlas, known)} with a value`
}

/** "7 have no value.", or nothing when all have one. */
export const lacking = (value: number, what = 'value'): string =>
  value ? `${decimal(value)} ${value === 1 ? 'has' : 'have'} no ${what}.` : ''

/**
 * The first ones of a sorted list, without a cut between two of the same rank. The list is empty when more than `max`
 * share the first rank, because then there is no winner to name.
 */
export function leaders<T>(sorted: readonly T[], rank: (item: T) => unknown, max: number): T[] {
  let end = Math.min(max, sorted.length)
  while (end && end < sorted.length && rank(sorted[end - 1]) === rank(sorted[end])) end--
  return sorted.slice(0, end)
}
