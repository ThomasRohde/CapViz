import type { Atlas } from '../model/atlas.js'
import type { Scene } from '../scene/frame.js'
import type { Mark } from '../scene/node.js'
import type { Filter, Found } from './types.js'

/** Read a filter such as `maturity<3 and importance>=4 and owners=Anna Berg`. It throws a `ModelError` with help. */
export function filterOf(text: string, _atlas: Atlas): Filter {
  return { text, says: text, conditions: [] }
}

/** The filter in the words of a person, such as `the weak and important ones of Anna`. */
export function wordsToFilter(_words: string, _atlas: Atlas): Filter | undefined {
  return undefined
}

/** The capabilities that a filter finds, at the last level. */
export function find(filter: Filter, _atlas: Atlas): Found {
  return { filter, proof: { how: '', columns: [], rows: [] }, ids: [], of: 0, unknown: 0 }
}

/**
 * Marks on top of a picture for these capabilities, for the option `over` of `draw`. In a picture of a higher level,
 * a mark tells how many of them are inside.
 */
export function marksOf(_ids: readonly string[], _atlas: Atlas): (scene: Scene) => Mark[] {
  return () => []
}
