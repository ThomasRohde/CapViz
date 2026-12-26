import { isDate, isMonth, toMonths } from './atlas.js'
import type { Atlas } from './atlas.js'

/**
 * The day that an atlas without a date of its own counts from: the day of the sender, or the latest date in the columns.
 * An age counts from it, and a programme has ended or not.
 */
export function dayOf({ full, options }: Atlas): string | undefined {
  const now = isDate(options.now) ? options.now : undefined
  if (now && !isMonth(now)) return now
  const all = [...full.measures.values()]
    .filter((m) => m.type === 'date')
    .flatMap((m) => full.nodes.map((n) => n.data[m.id]))
    .filter((v): v is string => isDate(v) && v.startsWith(now ?? ''))
  return all.length ? all.reduce((a, b) => (toMonths(b) > toMonths(a) ? b : a)) : now
}
