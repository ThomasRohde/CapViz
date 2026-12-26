import { dayNumber, isMonth } from './atlas.js'
import type { Atlas } from './atlas.js'
import { severity } from './roles.js'
import type { Item, ItemSet } from './types.js'

/** Words for something that is over, and not for a plan. */
const over =
  /\b(retired|ended|decommissioned|expired|unsupported|obsolete|udgået|udløbet)|out.?of|not.?supported/i

/** Support that ends within this number of months ends soon. */
export const soonMonths = 12

/** The last day of a system or a programme with an end. A month without a day lasts to its end. */
export const lastDay = (item: Item) =>
  isMonth(item.data.end) ? dayNumber(String(item.data.end)) : item.end!

/** True when the date in `end` is still to come, and not more than a year away. */
export function endsSoon(atlas: Atlas, set: ItemSet, item: Item): boolean {
  const today = set.dated ? atlas.today() : 0
  if (!today || item.end === undefined) return false
  const last = lastDay(item)
  return last > today && last <= today + soonMonths
}

/** The words for 1 in a legend. They give the limit when the model has dates. */
export const ageingText = (atlas: Atlas, set: ItemSet) =>
  'Ageing, or support ends ' + (set.dated && atlas.today() ? `within ${soonMonths} months` : 'soon')

/**
 * How good the support of a system is: 0 is supported, 1 is ageing or ends soon, 2 has ended, and 3 is no support
 * at all. It comes from the word in `state` and from the date in `end`. It is `undefined` when the model does not
 * say it, or says it in a word that CapViz does not know. That is not the same as supported.
 *
 * A date or a year that is still to come is stronger than the word: "Retire 2030" is a plan, and not the end. A
 * system with a good word whose support ends within `soonMonths` is 1, and not 0.
 */
export function supportOf(atlas: Atlas, set: ItemSet, item: Item): number | undefined {
  const own = severity(item.state)
  const today = atlas.today()
  const past = over.test(item.state ?? '')
  if (set.dated && item.end !== undefined && today) {
    if (lastDay(item) <= today) return Math.max(2, own ?? 0)
    const word = own === 2 && !past ? 1 : (own ?? 0)
    return endsSoon(atlas, set, item) ? Math.max(1, word) : word
  }
  const year = own === 2 && /(?:19|20)\d\d/.exec(item.state!)?.[0]
  if (!year) return own
  // Without a date of the model, only the word tells if the year is over.
  return (today ? Number(year) <= Math.floor(today / 12) : past) ? 2 : 1
}

/**
 * True when 2 comes only from a decision, such as "Eliminate" or "Retire": the system must go, and nobody says that its
 * support has ended.
 */
export const isDecided = (atlas: Atlas, set: ItemSet, item: Item) =>
  /^\s*(eliminate|retire|sunset|decommission)\s*$/i.test(item.state ?? '') &&
  !(set.dated && item.end !== undefined && atlas.today()) &&
  supportOf(atlas, set, item) === 2

/** The words for 2, for the systems that have it: "at the end of support" when no decision is among them. */
export function endText(
  atlas: Atlas,
  set: ItemSet,
  items: readonly Item[],
): { label: string; words: string } {
  const decided = items.filter((i) => isDecided(atlas, set, i)).length
  if (!decided) return { label: 'End of support', words: 'at the end of support' }
  return decided === items.length
    ? { label: 'Must go', words: 'that must go' }
    : { label: 'End of support, or must go', words: 'at the end of support or that must go' }
}

/** True when a system must go: its support has ended, or its state says so for a later year. */
export const mustGo = (atlas: Atlas, set: ItemSet, item: Item) =>
  severity(item.state) === 2 || supportOf(atlas, set, item) === 2
