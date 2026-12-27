import { isDate, isMonth } from './atlas.js'
import type { Atlas } from './atlas.js'

/**
 * The day that an atlas without a date of its own counts from: the day of the sender, or the latest date in the columns.
 * An age counts from it, and a programme has ended or not.
 */
export function dayOf(atlas: Atlas): string | undefined {
  if (isDate(atlas.options.now)) return atlas.options.now
  const day = atlas.latest()
  // In the data, a month without a day is its first day. As the day of a model, it is the last one.
  return day && isMonth(day) ? day + '-01' : day
}
