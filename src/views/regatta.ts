import { mix } from '../scene/color.js'
import { g, line, rect } from '../scene/node.js'
import type { Child, Mark } from '../scene/node.js'
import { clamp, random, range } from '../scene/geometry.js'
import { alive } from './alive.js'
import { halo } from './parts.js'
import {
  buoy,
  course,
  drift,
  finishLine,
  flag,
  ghost,
  moved,
  outline,
  ripples,
  seaOf,
  wake,
  yacht,
} from './regatta-art.js'
import { datesOf, timeOf } from './regatta-dates.js'
import type { Label } from './regatta-dates.js'
import { placeAt, readSeason, windAt } from './regatta-course.js'
import type { State } from './regatta-course.js'
import { drawLead } from './regatta-lead.js'
import { buoyOf, makePlan } from './regatta-plan.js'
import type { Lane, Row, Stage } from './regatta-plan.js'
import { notes, tell } from './regatta-tell.js'
import { count, decimal, defineView } from './view.js'
import type { Param } from './view.js'

export const regatta = defineView({
  id: 'regatta',
  title: 'Regatta',
  question: 'How do we get from today to the target, step by step?',
  family: 'change',
  limit: 110,
  guide:
    'Each boat is a capability. Its bow is at the maturity now, and its flag is the target. A buoy is the end of a project. We assume that the projects share a gap equally and close it day by day. Limp sails and dashed lines have no project.',
  aspect: 1.6,
  ground: (t) => seaOf(t).water,
  channels: [
    {
      key: 'maturity',
      label: 'Maturity',
      kind: 'measure',
      roles: ['maturity'],
      hint: 'Add the maturity of each capability.',
    },
    {
      key: 'target',
      label: 'Target',
      kind: 'measure',
      roles: ['target'],
      hint: 'Add a target for each capability, on the same scale as the maturity.',
    },
    {
      key: 'programmes',
      label: 'Projects',
      kind: 'set',
      roles: ['programmes'],
      optional: true,
      whole: true,
      hint: 'Add a set of projects with the role "programmes". Give each one an end and the capabilities that it changes.',
    },
    {
      key: 'baseline',
      label: 'Earlier version',
      kind: 'baseline',
      optional: true,
      hint: 'Add an earlier version of the model with its own maturity, to see how far each boat came.',
    },
    {
      key: 'importance',
      label: 'Importance',
      kind: 'measure',
      roles: ['importance'],
      optional: true,
      hint: 'Add the importance, so that the names of the most important capabilities are bold.',
    },
  ],
  params: (data) => {
    if (!data.has('maturity') || !data.has('target')) return []
    const { moments, items } = readSeason(data)
    const time: Param = {
      key: 'month',
      label: 'Time',
      type: 'range',
      min: 0,
      max: moments.length - 1,
      step: 1,
      default: 0,
      labels: moments.map((m) => m.label),
    }
    const project: Param = {
      key: 'project',
      label: 'Project',
      type: 'choice',
      options: [
        { value: '', label: 'All projects' },
        ...items.map((i) => ({ value: i.id, label: i.name })),
      ],
      default: '',
    }
    return [...(moments.length > 1 ? [time] : []), ...(items.length > 1 ? [project] : [])]
  },
  draw(c) {
    const season = readSeason(c)
    const step = Math.round(c.range('month')) || 0
    const plan = c.keep('plan', () => makePlan(c, season))
    c.enlarge = plan.miss
    const stage: Stage = {
      c,
      season,
      plan,
      sea: seaOf(c.theme),
      step,
      time: season.moments[step]?.time ?? -Infinity,
      chosen: season.items.find((i) => i.id === c.param('project')),
    }
    c.add(water(stage), scale(stage), drawLead(stage))
    if (plan.finish !== undefined)
      for (const k of plan.cols.keys())
        c.add(finishLine(plan.at(plan.finish, k), plan.top, plan.bottom, plan.hull, stage.sea))
    plan.lanes.forEach((lane, i) => c.add(drawLane(stage, lane, i)))
    legend(stage)
    notes(stage)
    tell(stage)
    c.description =
      'A regatta from above. ' +
      count(season.boats.length, 'boat') +
      ' in ' +
      count(plan.lanes.length, 'lane') +
      '. Each boat sails to the right, to the flag at its target.'
  },
})

/** The lanes in two tones, with short waves that move slowly. */
function water({ c, plan, sea }: Stage): Child[] {
  const out = Math.max(80, c.width * 0.06)
  const next = random('waves')
  // No wave goes through the numbers of the scale or through the words beside the large boat.
  const waves = range(Math.round((c.width * c.height) / 9500))
    .map(() => [next() * c.width - 20, next() * c.height, 14 + next() * 26] as const)
    .filter(([x, y]) => (y < plan.lead - 4 && x > 170) || (y > plan.top + 6 && y < plan.bottom - 4))
  const { cols } = plan
  return [
    plan.lanes.map((lane, i) => {
      const first = lane.x === cols[0].x,
        last = lane.x === cols[cols.length - 1].x
      const x0 = first ? -out : lane.x,
        x1 = last ? c.width + out : lane.x + lane.width
      return i % 2 === 0 && rect(x0, lane.y, x1 - x0, lane.height, { fill: sea.lane })
    }),
    range(4).map((k) =>
      ripples(
        waves.filter((_, i) => i % 4 === k),
        {
          stroke: sea.wave,
          'stroke-width': 1,
          ...alive('drift', { time: 9 + k * 2, delay: k * 3, by: 5 }),
        },
      ),
    ),
  ]
}

/** The numbers of the scale above and below the lanes, with a fine line for each. */
function scale({ c, plan, sea }: Stage): Child[] {
  const m = c.measure('maturity')
  const size = clamp(plan.small + 1, 10, 13)
  return plan.cols.map((col, k) => {
    const words = c.text.cut(m.label, size, col.width * 0.6, 700)
    const busy = col.x + 5 + c.text.width(words, size, 700) + 8
    return [
      plan.marks.map((v) => {
        const x = plan.at(v, k)
        const text = v.toLocaleString('en-GB', { maximumFractionDigits: 2 })
        const half = c.text.width(text, size, 600) / 2
        const at = { 'text-anchor': 'middle', 'font-weight': 600, fill: c.quiet }
        return [
          line(x, plan.top, x, plan.bottom, { stroke: sea.mark, 'stroke-width': 1 }),
          x - half > busy && c.label(x, plan.top - size * 0.55, text, size, at),
          c.height - plan.bottom > 12 &&
            x - half > busy &&
            c.label(x, plan.bottom + size * 1.05, text, size, at),
        ]
      }),
      c.label(col.x + 5, plan.top - size * 0.55, words, size, { 'font-weight': 700 }),
    ]
  })
}

function drawLane(stage: Stage, lane: Lane, index: number): Child[] {
  const { c, sea } = stage
  const { domain, title } = lane
  const ground = index % 2 === 0 ? sea.lane : sea.water
  const bows = lane.rows.map(({ boat }) => {
    const place = placeAt(boat, stage.time)
    return place === undefined ? undefined : stage.plan.at(place, lane.col)
  })
  const dates = datesOf(stage, lane, bows)
  return [
    title &&
      c.cap(
        domain,
        { x: lane.x, y: lane.y, width: lane.width, height: lane.height },
        { 'data-group': 1 },
        rect(title.x, title.y + (title.lines.length - 1) * title.leading + 4, title.width, 2, {
          fill: c.color(domain),
        }),
        c.lines(title.x, title.y, title.lines, title.size, title.leading, {
          'font-weight': 700,
          fill: c.tone(c.color(domain), ground),
        }),
      ),
    lane.rows.map((row, i) => drawRow(stage, lane, row, ground, dates[i])),
  ]
}

/** One boat with its name, its wake, its buoys and its flag. */
function drawRow(
  { c, season, plan, sea, time, chosen }: Stage,
  lane: Lane,
  row: Row,
  ground: string,
  dates: readonly Label[],
): Mark {
  const { boat, y } = row
  const { hull, size, small } = plan
  const { alert } = c.theme
  const name = c.label(row.end, y, row.name, size, {
    'text-anchor': 'end',
    'font-weight': row.weight,
    fill: c.ink,
    ...halo(ground, 3),
  })
  // The chosen project does not move this boat.
  const other = chosen && !boat.stops.some((s) => s.item === chosen)
  const pale = { opacity: other ? 0.3 : null }
  const place = placeAt(boat, time)
  if (place === undefined || row.x === undefined) {
    const x = row.end + 6
    return c.cap(
      boat.node,
      { x, y: y - hull * 0.3, width: hull, height: hull * 0.35 },
      pale,
      moved(x + hull, y, ...outline(hull, c.quiet, ground)),
      name,
      c.label(x + hull + 6, y, 'no value', small, { fill: c.quiet }),
    )
  }
  const x = plan.at(place, lane.col)
  const { state, wind } = windAt(season, boat, time)
  const { before } = row
  const from = Math.min(before ?? row.x, row.x)
  const r = buoyOf(hull)
  const mid = y - hull * 0.03
  const ahead = row.buoys.filter((b) => timeOf(b) > time)
  const end = ahead[ahead.length - 1]?.x ?? x
  const goal = row.goal ?? x
  const back = before !== undefined && before > x + 2
  // The line stops for the dates and for the way back.
  const words = [...dates, ...(back ? [{ x: x - 3, width: before - x + 3 }] : [])]
  return c.cap(
    boat.node,
    { x: x - hull, y: y - hull * 0.3, width: hull, height: hull * 0.35 },
    pale,
    wake(from, x, y, hull, sea),
    from < x - hull * 0.9 && ghost(from, y, r * 0.62, c.quiet, ground),
    course(x + 1, end, mid, words, { stroke: c.ink, 'stroke-width': 1.4 }),
    course(end + 2, goal, mid, words, {
      stroke: season.planned ? alert : c.quiet,
      'stroke-width': 1.3,
      'stroke-dasharray': '1.5 4',
      'stroke-linecap': 'round',
    }),
    back && drift(before, x, mid, hull, alert),
    row.goal !== undefined && row.flag && flag(row.goal, y, hull, sea, c.ink),
    ahead.map((b) => buoy(b.x, mid, b.stops.some((s) => s.item === chosen) ? r * 1.7 : r, sea, c.ink)),
    dates.map((l) =>
      c.label(l.x, y + small * 0.28, l.text, small, {
        'font-weight': 600,
        fill: l.back ? c.tone(alert, ground) : c.ink,
        ...halo(ground, 3),
      }),
    ),
    moved(
      x,
      y,
      ...yacht(hull, state, wind, { sea, hue: c.color(boat.node), alert, ink: c.ink, edge: ground }),
    ),
    name,
  )
}

function legend({ c, season, sea }: Stage) {
  const look = { sea, hue: mix(c.quiet, sea.water, 0.2), alert: c.theme.alert, ink: c.ink }
  const art = (label: string, width: number, ...marks: Child[]) =>
    c.legends.push({ type: 'art', label, width, height: 24, marks: g({}, ...marks).children as Mark[] })
  const boat = (label: string, state: State, wind = 0) =>
    art(label, 24, moved(22, 21, ...yacht(17, state, wind, look)))
  const states = new Set(season.boats.map((b) => windAt(season, b, season.today).state))
  if (states.has('wind')) boat('With a project', 'wind', 1)
  // Limp sails and a dashed line say the same, so they are one sign.
  const calm = states.has('calm')
  if (calm || (season.planned && season.parts.some((p) => p.gap > 0 && !p.legs.length)))
    art(
      'No project',
      calm ? 42 : 24,
      calm && moved(20, 21, ...yacht(17, 'calm', 0, look)),
      course(calm ? 23 : 1, calm ? 42 : 24, calm ? 20.5 : 13, [], {
        stroke: c.theme.alert,
        'stroke-width': 1.8,
        'stroke-dasharray': '1.5 4',
        'stroke-linecap': 'round',
      }),
    )
  if (states.has('idle')) boat('No project is known', 'idle')
  const past = season.boats.some((b) => (b.now ?? -Infinity) > (b.goal ?? Infinity))
  if (states.has('arrived')) boat(past ? 'At the target or past it' : 'At the target', 'arrived')
  if (season.items.length) art('End of a project', 12, buoy(6, 13, 3.6, sea, c.ink))
  art('Target', 14, flag(3, 20, 20, sea, c.ink))
  // The signs stay the same when the time goes on, so that the water does not move.
  if (season.history || season.moments.length > 1)
    art(season.history ? 'Way since the earlier version' : 'Way since today', 34, wake(1, 34, 14, 17, sea))
  if (season.history) {
    const back = season.boats.some((b) => (b.before ?? -Infinity) > (b.now ?? Infinity))
    if (back) art('Went back', 26, drift(24, 1, 14, 22, c.theme.alert))
  }
}
