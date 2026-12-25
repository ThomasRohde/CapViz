import { flagHigh, form } from './regatta-plan.js'
import type { Buoy, Lane, Stage } from './regatta-plan.js'
import { decimal } from './view.js'

/** Some words on the course of a boat: the end of a project, or how far the boat went back. */
export interface Label {
  x: number
  width: number
  text: string
  back?: boolean
}
type Span = [number, number]

export const timeOf = (b: Buoy) => b.stops[b.stops.length - 1].time

/**
 * The dates on the courses of a lane, one list for each row. The boats of the next rows can be in front of a
 * course, so a date moves on to the next free water. It goes behind the flag when there is none before it.
 */
export function datesOf(
  { c, season, plan, time, chosen }: Stage,
  lane: Lane,
  bows: readonly (number | undefined)[],
): Label[][] {
  const { hull, small: size } = plan
  const { rows } = lane
  const edge = Math.min(c.width, lane.x + lane.width + 10)
  const line = plan.finish === undefined ? undefined : plan.at(plan.finish, lane.col)

  /** The part of a row that the sails and the flags of the next rows cover, at the height of its dates. */
  const covered = (i: number) => {
    const out: Span[] = line === undefined ? [] : [[line - 3, line + 16]]
    for (let j = i + 1; j < rows.length; j++) {
      const { y, goal, flag } = rows[j]
      const x = bows[j]
      const rise = y - rows[i].y
      if (goal !== undefined && flag && rise < flagHigh * hull + 1)
        out.push([goal - 3, goal + hull * 0.34 + 2])
      const up = (rise + size * 0.1) / (hull * form.high)
      if (up >= 1) break
      if (x !== undefined)
        out.push([
          x + hull * (form.mast - 0.58 * (1 - up)) - 2,
          x + hull * (form.mast + 0.42 * (1 - up)) + 2,
        ])
    }
    return out
  }

  return rows.map((row, i) => {
    const bow = bows[i]
    if (bow === undefined) return []
    const out: Label[] = []
    const taken = covered(i)
    const put = (from: number, text: string, to: number, back = false) => {
      const width = c.text.width(text, size, 600)
      let x = Math.max(from, bow + 4)
      for (const [a, b] of [...taken].sort((p, q) => p[0] - q[0])) if (x < b && x + width > a) x = b
      if (x + width > to) return false
      taken.push([x - 4, x + width + 4])
      out.push({ x, width, text, back })
      return true
    }
    if (row.goal === undefined) {
      put(bow + 8, 'no target', edge)
      return out
    }
    const before = row.goal - 5,
      after = row.goal + (row.flag ? hull * 0.32 : 12) + 5
    const buoys = row.buoys.filter((b) => timeOf(b) > time)
    const last = buoys[buoys.length - 1]
    const all = buoys.slice(0, -1).map((b, k) => ({ b, to: Math.min(buoys[k + 1].x - 6, before) }))
    const putDate = ({ b, to }: (typeof all)[number]) => put(b.x + 6, season.name(timeOf(b)), to)
    const own = all.filter(({ b }) => b.stops.some((s) => s.item === chosen))
    own.forEach(putDate)
    // The last date comes before the others, because it is the answer.
    if (last) {
      const text = season.name(timeOf(last))
      if (!put(last.x + 6, text, before)) put(after, text, edge)
    }
    const { before: old, now } = row.boat
    if (row.before !== undefined && row.before > bow + 2) {
      const text = 'back ' + decimal(old! - now!)
      if (!put(row.before + 4, text, before, true)) put(after, text, edge, true)
    }
    all.filter((x) => !own.includes(x)).forEach(putDate)
    return out
  })
}
