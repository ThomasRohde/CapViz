import { g } from '../scene/node.js'
import type { Child } from '../scene/node.js'
import { clamp } from '../scene/geometry.js'
import { mix } from '../scene/color.js'
import { alive } from './alive.js'
import { halo } from './parts.js'
import { buoy, course, drift, flag, ghost, gull, moved, wake, yacht } from './regatta-art.js'
import { endOf, never, openPart, placeAt, windAt, write } from './regatta-course.js'
import { together } from './regatta-plan.js'
import type { Stage } from './regatta-plan.js'
import { count } from './view.js'

/** One large boat for all capabilities: the mean now, the mean after each project, and the target. */
export function drawLead({ c, season, plan, sea, step, time, chosen }: Stage): Child[] {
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
    high = Math.max(now, goal, before ?? now, placeAt(fleet, never)!)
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

  // The words of the buoys: first the chosen project, then the last one, and then the largest steps. A buoy
  // without room has no words.
  const taken: [number, number][] = [[end, end + hull * 0.27]]
  const limit = done > end + 1 ? c.width : end - 6
  const ends = season.items.filter((i) => endOf(i) > time)
  const groups = together(ends, (i) => bow(endOf(i)), 12)
  const rank = new Map(
    groups.map((m, i) => {
      const step = m.x - (groups[i - 1]?.x ?? x)
      return [m, m.all.includes(chosen!) ? Infinity : i === groups.length - 1 ? 1e9 : step]
    }),
  )
  const order = [...groups].sort((a, b) => rank.get(b)! - rank.get(a)!)
  const isOwn = (m: (typeof groups)[number]) => !!chosen && m.all.includes(chosen)
  const linesOf = (m: (typeof groups)[number]) => {
    const last = isOwn(m) ? chosen! : m.all[m.all.length - 1]
    const date = season.name(endOf(last))
    return isOwn(m) || m.all.length === 1
      ? [last.name, date]
      : [count(m.all.length, 'project'), (season.name(endOf(m.all[0])) === date ? '' : 'by ') + date]
  }
  // The names first. Then the dates take the room that is left.
  const signs = new Map<(typeof groups)[number], string[]>()
  for (const from of [0, 1])
    for (const m of order) {
      if (signs.has(m)) continue
      const lines = linesOf(m).slice(from)
      const half = Math.max(...lines.map((l) => c.text.width(l, small, isOwn(m) ? 700 : 500))) / 2
      const [a, b] = [m.x - half, m.x + half]
      if (a < x + 5 || b > limit || taken.some((t) => a < t[1] + 8 && b > t[0] - 8)) continue
      taken.push([a, b])
      signs.set(m, lines)
    }
  const buoys = order.map((m): Child => {
    const own = isOwn(m)
    const last = own ? chosen! : m.all[m.all.length - 1]
    const lines = signs.get(m)
    const r = clamp(hull * 0.055, 2.6, 6)
    return g(
      last === m.all[0] || own ? { 'data-set': 'project=' + (own ? '' : last.id) } : {},
      buoy(m.x, y, own ? r * 1.5 : r, sea, c.ink),
      lines && [
        c.lines(m.x, y - small * (0.4 + lines.length), lines, small, small * 1.1, {
          'text-anchor': 'middle',
          'font-weight': own ? 700 : 500,
        }),
        value(placeAt(fleet, endOf(last))!, m.x),
      ],
    )
  })
  const share = openPart(fleet.parts)
  const missing = season.planned ? share + '% of the gap has no project' : 'No project is known'
  const wide = c.text.width(missing, small, 700)
  // The last buoy can have words above the course.
  const free = Math.max(x, done, ...taken.slice(1).map((t) => t[1])) + 12
  const middle = (free + end) / 2
  return [
    text,
    plan.lead > 84 && [
      gull(c.width * 0.44, plan.lead * 0.2, 9, sea, alive('drift', { time: 17, by: 26 })),
      gull(c.width * 0.468, plan.lead * 0.34, 6, sea, alive('drift', { time: 21, by: 20, delay: 5 })),
    ],
    wake(from, x, y, hull, sea),
    from < x - hull && ghost(from, y, 3.4, c.quiet, sea.water),
    // The course has a hole for the word at the flag, when it goes past it.
    course(x, done, y, [{ x: end + hull * 0.3 + 8, width: c.text.width(target, small, 700) }], {
      stroke: c.ink,
      'stroke-width': 2,
    }),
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
