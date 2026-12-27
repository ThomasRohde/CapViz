import type { Atlas } from '../model/atlas.js'
import { levelEnd } from '../model/count.js'
import type { Ranked } from '../model/simulate.js'
import type { Node } from '../model/types.js'
import { decimal } from './view.js'
import type { Context } from './view.js'

// A failure does not stop at the edge of an opened part. So the numbers of a failure are those of the full model,
// and each sentence about an opened part also says how many of them are inside.

/** How many of some capabilities are in the opened part. Without an opened part, there is nothing to say. */
export function shareInside(atlas: Atlas, inside: number, all: number): string {
  if (atlas.options.focus === undefined || !all) return ''
  const place = ` in ${atlas.name}.`
  if (all === 1) return (inside ? ' It is' : ' It is not') + place
  if (!inside) return ' None of them is' + place
  return ` ${inside === all ? 'All' : decimal(inside)} of them ${inside === 1 ? 'is' : 'are'}` + place
}

/**
 * What stops in the picture. When the links stand at a capability above the chosen one, nobody knows what the chosen
 * part does alone. Then the one above it stops, and a sentence says so.
 */
export function startOf(atlas: Atlas, chosen: Node): { start: Node; why?: string } {
  const start = atlas.supplier(chosen)
  if (!start || start === chosen) return { start: chosen }
  return {
    start,
    why:
      `The model gives the links of ${start.short}, and not those of its part ${chosen.short}. ` +
      `So this picture shows a stop of all of ${start.short}.`,
  }
}

/** The place of a failure among others, the worst one first. Two with the same hours have the same place. */
function placeIn(failures: readonly Ranked[], id: string): string | undefined {
  const own = failures.find((r) => r.id === id)
  if (!own || failures.length < 2) return undefined
  const same = (r: Ranked) => Math.abs(r.hours - own.hours) < 1e-6 && !r.others === !own.others
  const ties = failures.filter(same).length
  const place = failures.findIndex(same) + 1
  // When no failure stops another capability, none is the worst.
  if (place === 1 && !own.others) return undefined
  const of = ' of ' + decimal(failures.length)
  return place > 1
    ? `number ${decimal(place)}${of}`
    : (ties > 1 ? `one of the ${ties} worst` : 'the worst') + of
}

/**
 * How bad a failure is: "By the hours down in all, it is number 7 of 405 failures of the same length at level 3, and
 * number 3 of 43 in Technology." The ranking is the one of the full model, at the level of the failures.
 */
export function rankText(atlas: Atlas, all: readonly Ranked[], id: string): string | undefined {
  const place = placeIn(all, id)
  if (!place) return undefined
  const part = atlas.options.focus === undefined ? [] : all.filter((r) => atlas.find(r.id))
  // The worst one of all is also the worst one of its part.
  const inside = place.startsWith('the worst') ? undefined : placeIn(part, id)
  return (
    `By the hours down in all, it is ${place} failures of the same length${levelEnd(atlas)}` +
    (inside ? `, and ${inside} in ${atlas.name}.` : '.')
  )
}

/** What the picture uses for a link without a delay. A model with all its delays has no such sentence. */
export function delayText({ full }: Atlas): string[] {
  const all = full.written.length
  const open = full.written.filter((l) => l.delay === undefined).length
  if (!open) return []
  if (open === all) return ['No link has a delay, so each one counts as 1 hour.']
  return [
    `${decimal(open)} of ${decimal(all)} links ` +
      (open === 1 ? 'has no delay, so it counts as 1 day.' : 'have no delay, so they count as 1 day.'),
  ]
}

/**
 * A failure goes through each link as the model gives it, also through one between two large groups. So these
 * pictures have all links, and only the level where they stop is news.
 */
export function followsAll(c: Context): void {
  c.findBroad = (stopped) => {
    if (stopped) c.find(stopped)
  }
}
