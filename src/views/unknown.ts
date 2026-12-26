import type { Atlas } from '../model/atlas.js'
import { shareOf } from '../model/count.js'
import { At, insideOf } from './inside.js'
import { decimal, lower } from './view.js'
import type { Context } from './view.js'

/**
 * The words for a model in which some values are missing. A capability without a value is not a "no", so a count has
 * only those with a value: "2 of the 3 capabilities with a value". With all values, it is "2 of 10 capabilities".
 */
export const shareKnown = shareOf

/** "7 have no value.", or nothing when all have one. */
export const lacking = (value: number, what = 'value'): string =>
  value ? `${decimal(value)} ${value === 1 ? 'has' : 'have'} no ${what}.` : ''

/** "7 of 10 capabilities have no load" with the end of the sentence, for its start. */
export function shareLacking(atlas: Atlas, value: number, what: string, end = ''): string {
  const who = shareOf(atlas, value)
  return `${who[0].toUpperCase()}${who.slice(1)} ${value === 1 ? 'has' : 'have'} no ${what}${end}.`
}

/**
 * The first ones of a sorted list, without a cut between two of the same rank. The list is empty when more than `max`
 * share the first rank, because then there is no winner to name.
 */
export function leaders<T>(sorted: readonly T[], rank: (item: T) => unknown, max: number): T[] {
  let end = Math.min(max, sorted.length)
  while (end && end < sorted.length && rank(sorted[end - 1]) === rank(sorted[end])) end--
  return sorted.slice(0, end)
}

/**
 * "At level 3, 61 of 87 capabilities have no maturity." A mean at a higher level hides the capabilities that have no
 * value, so each picture of a higher level tells how many there are.
 */
export function insideLacking(c: Context, channel: string): string | undefined {
  const inside = insideOf(c, channel)
  if (!inside) return undefined
  const m = inside.data.measure(channel)
  const none = inside.leaves.filter((l) => m.of(l) === undefined).length
  if (!none) return undefined
  const all = inside.leaves.length
  return `${At(inside)}, ${decimal(none)} of ${decimal(all)} capabilities have no ${lower(m.label)}.`.replace(
    /, (1 of [\d,]+ capabilities) have/,
    ', $1 has',
  )
}
