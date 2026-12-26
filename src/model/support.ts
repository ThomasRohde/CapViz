import type { Atlas } from './atlas.js'
import { severity } from './roles.js'
import type { Item, ItemSet } from './types.js'

/** Words for something that is over, and not for a plan. */
const over =
  /\b(retired|ended|decommissioned|expired|unsupported|obsolete|udgået|udløbet)|out.?of|not.?supported/i

/**
 * How good the support of a system is: 0 is supported, 1 is ageing or ends soon, 2 has ended, and 3 is no support
 * at all. It comes from the word in `state` and from the date in `end`. It is `undefined` when the model does not
 * say it, or says it in a word that CapViz does not know. That is not the same as supported.
 *
 * A date or a year that is still to come is stronger than the word: "Retire 2030" is a plan, and not the end.
 */
export function supportOf(atlas: Atlas, set: ItemSet, item: Item): number | undefined {
  const own = severity(item.state)
  const today = atlas.today()
  const past = over.test(item.state ?? '')
  if (set.dated && item.end !== undefined && today) {
    if (item.end <= today) return Math.max(2, own ?? 0)
    return own === 2 && !past ? 1 : (own ?? 0)
  }
  const year = own === 2 && /(?:19|20)\d\d/.exec(item.state!)?.[0]
  if (!year) return own
  // Without a date of the model, only the word tells if the year is over.
  return (today ? Number(year) <= Math.floor(today / 12) : past) ? 2 : 1
}

/** True when a system must go: its support has ended, or its state says so for a later year. */
export const mustGo = (atlas: Atlas, set: ItemSet, item: Item) =>
  severity(item.state) === 2 || supportOf(atlas, set, item) === 2
