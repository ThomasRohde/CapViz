import { buoyOf, flagHigh, form } from './regatta-plan.js'
import type { Buoy, Lane, Stage } from './regatta-plan.js'
import { never } from './regatta-course.js'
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

/** The part of the full width that two sails have at a height above the water, for a hull with the length 1. */
const sailAt = (h: number) => {
  const up = Math.min(1, Math.max(0, (h - 0.6) / (form.high - 0.6)))
  return Math.sqrt(1 - up * up)
}

/**
 * The dates on the courses of a lane, one list for each row. The boats of the next rows can be in front of a
 * course, so a date moves on to the next free water. If that is too far from its buoy, the date stands before
 * the buoy. The last place is behind the flag. There, the text also has the value that the boat reaches, because a
 * date alone would say that the boat comes to the flag. Without room, a date is only in the tooltip.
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
      const up = (rise - size * 0.3) / hull
      if (up >= form.high) break
      if (x !== undefined)
        out.push([
          x + hull * (form.mast - 0.6 * sailAt(up)) - 2,
          x + hull * (form.mast + 0.36 * sailAt(up)) + 2,
        ])
    }
    return out
  }

  return rows.map((row, i) => {
    const bow = bows[i]
    if (bow === undefined) return []
    const out: Label[] = []
    const taken = covered(i)
    const add = (x: number, width: number, text: string, back = false) => {
      taken.push([x - 4, x + width + 4])
      out.push({ x, width, text, back })
      return true
    }
    /** Put a text in the first free water after `from`. */
    const put = (from: number, text: string, to: number, back = false) => {
      const width = c.text.width(text, size, 600)
      let x = Math.max(from, bow + 4)
      for (const [a, b] of [...taken].sort((p, q) => p[0] - q[0])) if (x < b && x + width > a) x = b
      return x + width <= to && add(x, width, text, back)
    }
    /** Put a text just before `to`, when the water is free there. */
    const putBefore = (from: number, text: string, to: number) => {
      const width = c.text.width(text, size, 600)
      const x = to - width
      return x >= from && !taken.some(([a, b]) => x < b && to > a) && add(x, width, text)
    }
    if (row.goal === undefined) {
      put(bow + 8, 'no target', edge)
      return out
    }
    const before = row.goal - 5,
      // Behind the flag, and behind the place where the boat was, if it went back.
      after = Math.max(
        row.goal + (row.flag ? hull * 0.32 : 12) + 5,
        (row.before ?? 0) + 5,
        (row.buoys[row.buoys.length - 1]?.x ?? 0) + buoyOf(hull) + 3.5,
      )
    // A date starts a little after its buoy, which is larger on a large drawing.
    const beside = buoyOf(hull) + 3.5
    const buoys = row.buoys.filter((b) => timeOf(b) > time)
    const last = buoys[buoys.length - 1]
    const all = buoys.slice(0, -1).map((b, k) => ({ b, to: Math.min(buoys[k + 1].x - 6, before) }))
    const putDate = ({ b, to }: (typeof all)[number]) => put(b.x + beside, season.name(timeOf(b)), to)
    const own = all.filter(({ b }) => b.stops.some((s) => s.item === chosen))
    own.forEach(putDate)
    // The last date comes before the others, because it is the answer.
    if (last) {
      const text = season.name(timeOf(last))
      const width = c.text.width(text, size, 600)
      const near = Math.min(before, last.x + beside + hull * 2 + width)
      const { boat } = row
      const { place, time: end } = last.stops[last.stops.length - 1]
      const there = place >= (boat.goal ?? Infinity) - 1e-9
      const from = (buoys.length > 1 ? buoys[buoys.length - 2].x : bow) + 8
      if (put(last.x + beside, text, near) || (there && put(after, text, edge))) {
        // The date has its place.
      } else if (!putBefore(from, text, last.x - beside) && !there)
        put(after, decimal(place) + (end === never ? ', ' : ' in ') + text, edge)
    }
    const { before: old, now } = row.boat
    if (row.before !== undefined && row.before > bow + 2 && time <= season.today) {
      const text = 'back ' + decimal(old! - now!)
      if (!put(row.before + 4, text, before, true)) put(after, text, edge, true)
    }
    all.filter((x) => !own.includes(x)).forEach(putDate)
    return out
  })
}
