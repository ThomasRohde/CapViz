import type { Child } from '../scene/node.js'
import { clamp } from '../scene/geometry.js'
import { mix } from '../scene/color.js'
import { alive } from './alive.js'
import { halo } from './parts.js'
import { buoy, course, drift, flag, ghost, gull, moved, wake, yacht } from './regatta-art.js'
import { covered, never, placeAt, windAt, write } from './regatta-course.js'
import { together } from './regatta-plan.js'
import type { Stage } from './regatta-plan.js'
import { count } from './view.js'

/** One large boat for all capabilities: the mean now, the mean after each project, and the target. */
export function drawLead({ c, season, plan, sea, step, time }: Stage): Child[] {
  const { fleet, moments, digits } = season
  const { alert } = c.theme
  const { now, goal, before } = fleet
  const big = clamp(plan.lead * 0.155, 12, 22),
    small = clamp(plan.lead * 0.112, 10, 15)
  const y = plan.lead - small * 1.35 - 3
  const hull = Math.min((y - 3) / 1.13, c.width * 0.14)
  const date = (moments[step]?.label ?? '').replace(/^(Today|Start), /, '')
  const words = [date, 'Mean ' + c.measure('maturity').label.toLowerCase()].filter(Boolean)
  const title = 'All capabilities'
  const left = Math.max(c.text.width(title, big, 700), ...words.map((w) => c.text.width(w, small))) + 5
  const text = [
    c.label(5, y - words.length * small * 1.3 - small * 0.1, title, big, { 'font-weight': 700 }),
    words.map((w, i) => c.label(5, y - (words.length - 1 - i) * small * 1.3, w, small)),
  ]
  if (now === undefined || goal === undefined) return text

  const target = 'Target ' + write(goal, digits)
  const right = c.width - c.text.width(target, small, 700) - hull * 0.34 - 12
  const low = Math.min(now, goal, before ?? now),
    high = Math.max(now, goal, before ?? now)
  const start = left + hull + 16
  const at = (v: number) =>
    high - low > 1e-9 ? start + ((v - low) / (high - low)) * (right - start) : right
  const bow = (t: number) => at(placeAt(fleet, t)!)
  const place = placeAt(fleet, time)!
  const x = at(place),
    end = at(goal),
    done = Math.max(x, bow(never))
  const { state, wind } = windAt(season, fleet, time)
  const from = Math.min(at(before ?? now), at(now))
  const value = (v: number, px: number) =>
    c.label(px, y + small * 1.2, write(v, digits), small, { 'text-anchor': 'middle', 'font-weight': 700 })

  // The words of the buoys, from the last one back. A buoy without room has no words.
  let edge = end - 6
  const ends = season.items
    .map((item) => ({ item, time: item.end ?? never }))
    .sort((a, b) => a.time - b.time)
  const buoys = together(ends, (e) => bow(e.time), 12)
    .reverse()
    .map((m): Child[] => {
      const last = m.all[m.all.length - 1].time
      if (last <= time) return []
      const name = m.all.length > 1 ? count(m.all.length, 'project') : m.all[0].item.name
      const date = season.name(last)
      const lines = [name, season.name(m.all[0].time) === date ? date : 'by ' + date]
      const half = (l: readonly string[]) =>
        Math.max(...l.map((s, i) => c.text.width(s, small, i ? 500 : 600))) / 2
      const shown = [lines, lines.slice(1)].find((l) => m.x + half(l) < edge - 8 && m.x - half(l) > x + 5)
      if (shown) edge = m.x - half(shown)
      return [
        buoy(m.x, y, clamp(hull * 0.055, 2.6, 6), sea, c.ink),
        shown && [
          c.lines(m.x, y - small * (0.4 + shown.length), shown, small, small * 1.1, {
            'text-anchor': 'middle',
          }),
          value(placeAt(fleet, last)!, m.x),
        ],
      ]
    })
  const share = Math.round((1 - covered(fleet)) * 100)
  const missing = season.planned ? share + '% of the gap has no project' : 'No project is known'
  const wide = c.text.width(missing, small, 700)
  // The last buoy can have words above the course.
  const free = done > x ? done + c.text.width('Mmm 2028', small, 600) : x + 12
  const middle = (free + end) / 2
  return [
    text,
    plan.lead > 84 && [
      gull(c.width * 0.44, plan.lead * 0.2, 9, sea, alive('drift', { time: 17, by: 26 })),
      gull(c.width * 0.468, plan.lead * 0.34, 6, sea, alive('drift', { time: 21, by: 20, delay: 5 })),
    ],
    wake(from, x, y, hull, sea),
    from < x - hull && ghost(from, y, 3.4, c.quiet, sea.water),
    course(x, done, y, [], { stroke: c.ink, 'stroke-width': 2 }),
    end > done + 4 &&
      course(done + 6, end, y, [], {
        stroke: season.planned ? alert : c.quiet,
        'stroke-width': 2,
        'stroke-dasharray': '2 6',
        'stroke-linecap': 'round',
      }),
    before !== undefined && at(before) > x + 2 && drift(at(before), x, y, hull * 0.6, alert),
    share > 0 &&
      wide < end - free - 16 &&
      c.label(middle, y - small * 0.7, missing, small, {
        'text-anchor': 'middle',
        'font-weight': 700,
        fill: season.planned ? c.tone(alert, sea.water) : c.ink,
        ...halo(sea.water, 3),
      }),
    flag(end, y, hull * 0.8, sea, c.ink),
    c.label(end + hull * 0.3 + 8, y, target, small, { 'font-weight': 700 }),
    buoys,
    moved(
      x,
      y,
      ...yacht(hull, state, wind, {
        sea,
        hue: c.theme.dark ? mix(c.ink, sea.water, 0.35) : c.ink,
        alert,
        ink: c.ink,
      }),
    ),
    value(place, x - hull * 0.5),
  ]
}
