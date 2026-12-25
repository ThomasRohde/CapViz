import type { Atlas } from './atlas.js'
import { severity } from './roles.js'
import type { Item, ItemSet } from './types.js'

/**
 * How good the support of a system is: 0 is supported, 1 is ageing or ends soon, 2 has ended, and 3 is no support
 * at all. It comes from the word in `state` and from the date in `end`. It is `undefined` when the model does not
 * say it, or says it in a word that CapViz does not know. That is not the same as supported.
 */
export function supportOf(atlas: Atlas, set: ItemSet, item: Item): number | undefined {
  const own = severity(item.state)
  if (!set.dated || item.end === undefined) return own
  const today = atlas.today()
  if (!today) return own
  return item.end <= today ? Math.max(2, own ?? 0) : (own ?? 0)
}
