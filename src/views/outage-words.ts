import type { Atlas } from '../model/atlas.js'
import { levelEnd } from '../model/count.js'
import { duration } from '../model/simulate.js'
import type { Ranked, Simulation } from '../model/simulate.js'
import { decimal, count, list } from './view.js'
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

/** The place of a failure among others, the worst one first. Two failures with the same loss have the same place. */
function placeIn(failures: readonly Ranked[], id: string): string | undefined {
  const own = failures.find((r) => r.id === id)
  if (!own || failures.length < 2) return undefined
  const same = (r: Ranked) => Math.abs(r.loss - own.loss) < 1e-6 && r.others === own.others
  const ties = failures.filter(same).length
  const place = failures.findIndex(same) + 1
  const of = ' of ' + decimal(failures.length)
  return place > 1
    ? `number ${decimal(place)}${of}`
    : (ties > 1 ? `one of the ${ties} worst` : 'the worst') + of
}

/**
 * How bad a failure is: "It is number 7 of 405 failures of the same length at level 3, and number 3 of 43 in
 * Technology." The ranking is the one of the full model, at the level of the picture.
 */
export function rankText(atlas: Atlas, all: readonly Ranked[], id: string): string | undefined {
  const place = placeIn(all, id)
  if (!place) return undefined
  const part = atlas.options.focus === undefined ? [] : all.filter((r) => atlas.find(r.id))
  // The worst one of all is also the worst one of its part.
  const inside = place.startsWith('the worst') ? undefined : placeIn(part, id)
  return (
    `It is ${place} failures of the same length${levelEnd(atlas)}` +
    (inside ? `, and ${inside} in ${atlas.name}.` : '.')
  )
}

/** The names of all that come first together, when only the first one of a list in order is not enough. */
const tied = (names: readonly string[]) => (names.length > 3 ? list(names, 2) : list(names, 3))

/**
 * What is down for too long. A capability without a tolerance is not in time: the model does not know it, and the
 * sentence says so.
 */
function late(s: Simulation, name: (id: string) => string): string {
  const all = s.outages.length
  const unknown = s.outages.filter((o) => o.tolerance === undefined).length
  const rest = unknown
    ? ` ${decimal(unknown)} of the ${decimal(all)} that stop ${unknown === 1 ? 'has' : 'have'} no tolerance.`
    : ''
  const ids = [...new Set(s.breaches.map((b) => b.id))]
  if (!ids.length)
    return unknown
      ? 'No capability with a tolerance is down longer than it.' + rest
      : 'No capability is down longer than its tolerance.'
  const [{ hour }] = s.breaches
  const first = [...new Set(s.breaches.filter((b) => b.hour - hour < 1e-9).map((b) => b.id))].map(name)
  const one = ids.length === 1
  return (
    count(ids.length, 'capability') +
    (one ? ' is down longer than its tolerance. ' : ' are down longer than their tolerance. ') +
    (one ? 'It is ' : first.length === 1 ? 'The first one is ' : 'The first ones are ') +
    `${tied(first)}, after ${duration(hour)}.` +
    rest
  )
}

/** The capabilities that a buffer saves, with all that had the least time left. */
function saved({ saved: calls }: Simulation, name: (id: string) => string): string {
  const [{ left }] = calls
  const closest = calls.filter((x) => x.left - left < 1e-9).map((x) => name(x.id))
  return (
    `Buffers save ${count(calls.length, 'capability')}. ` +
    (closest.length === 1 ? 'The closest call is ' : 'The closest calls are ') +
    tied(closest) +
    (left ? `, with ${duration(left)} left.` : ', with no time left.')
  )
}

/** A sentence of `simulate`, for a picture. It names a tie, and it says what the model does not know. */
export function retell(text: string, s: Simulation, full: Atlas): string {
  const name = (id: string) => full.find(id)?.short ?? id
  if (/ down longer than (its|their) tolerance\./.test(text)) return late(s, name)
  return /^Buffers save \d/.test(text) ? saved(s, name) : text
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
