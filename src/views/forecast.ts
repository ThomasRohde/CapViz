import { allLevels, groupCount, groupWords, shownCount } from '../model/count.js'
import type { Node } from '../model/types.js'
import { mix } from '../scene/color.js'
import { circle, g, h, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { clamp, overlap, range } from '../scene/geometry.js'
import type { Box, Point, Polygon } from '../scene/geometry.js'
import {
  atSea,
  borders,
  limitAt,
  perMaturity,
  perProgramme,
  readForecast,
  stormsIn,
} from './forecast-air.js'
import type { Calendar, Known, Period, Station } from './forecast-air.js'
import { day, evening, front, sign, sunny, words } from './forecast-art.js'
import type { Sky } from './forecast-art.js'
import { isobars } from './forecast-field.js'
import { drawTitles, makeLand, manySpotsOf, settle, signBoxes, spotsOf, titlesOf } from './forecast-map.js'
import type { Land, Spot, Title } from './forecast-map.js'
import { halo, lower } from './parts.js'
import { shareLacking } from './unknown.js'
import { count, defineView, list } from './view.js'
import type { Context } from './view.js'

const isGroup = (node: Node) => node.implicit || node.children.length > 0
/** What the places on the map are: groups or capabilities. */
const nounOf = (c: Context, stations: readonly Station[]) =>
  stations.some((s) => isGroup(s.node)) ? groupWords(c.atlas)[0] : 'capability'
/** How many of the places, with their level when it matters: "3 capabilities at level 2". */
const placeCount = (c: Context, stations: readonly Station[], value = stations.length) =>
  stations.some((s) => isGroup(s.node)) ? groupCount(c.atlas, value) : shownCount(c.atlas, value)
/** A group that CapViz adds to a domain stands for that domain. */
const placeOf = (node: Node) => (node.implicit ? node.domain : node)

export const forecast = defineView({
  id: 'forecast',
  title: 'Forecast',
  question: 'Where does trouble come in the next months?',
  family: 'change',
  limit: 450,
  guide:
    'Each place is a group or a capability. Its pressure falls with a high load, with many programmes, and with a low maturity. A thick line goes round each storm. Blue triangles point at a place that gets much worse next.',
  aspect: 1.55,
  ground: (t) => (t.dark ? evening : day).sea,
  channels: [
    {
      key: 'load',
      label: 'Load',
      kind: 'measure',
      roles: ['load'],
      types: ['series'],
      any: 'unknown',
      hint: 'Add a list of numbers to each group or capability, such as the load for each week. Give the measure a limit.',
    },
    {
      key: 'programmes',
      label: 'Programmes',
      kind: 'set',
      roles: ['programmes'],
      optional: true,
      hint: 'Add a set of change programmes with a start and an end, so that the pressure falls where they work.',
    },
    {
      key: 'maturity',
      label: 'Maturity',
      kind: 'measure',
      roles: ['maturity'],
      optional: true,
      hint: 'Add a maturity, so that a weak group gets bad weather earlier.',
    },
  ],
  params: (data) => {
    if (!data.has('load')) return []
    const { calendar, worst } = readForecast(data)
    const label = {
      month: 'Month of the forecast',
      quarter: 'Quarter of the forecast',
      time: 'Time of the forecast',
    }
    return [
      {
        key: 'month',
        label: label[calendar.kind],
        type: 'range',
        min: 1,
        max: calendar.periods.length,
        step: 1,
        default: worst + 1,
        labels: calendar.periods.map((p) => p.title),
      },
    ]
  },
  draw(c) {
    const { calendar, stations, worst } = readForecast(c)
    const { periods } = calendar
    const sky = c.theme.dark ? evening : day
    const now = clamp(Math.round(c.range('month')), 1, periods.length) - 1
    const foot = clamp(c.height * 0.115, 52, 100)
    const high = Math.round(c.height - foot - 14)
    const known = stations.filter((s): s is Known => !!s.air)
    const land = c.keep('land' + high, () => {
      const nodes = known.map((s) => s.node)
      const plain = makeLand(c, nodes, high)
      const boxes = plain.full ? [] : spotsOf(c, plain, known, worst).map((s) => s.box)
      return plain.full ? plain : settle(plain, known, boxes, c.width)
    })

    drawLand(c, sky, land)
    let title = drawTitle(c, sky, stations, periods[now], now)
    const busy: Box[] = [title.box]
    /** The names of the domains keep their place when the month changes. */
    const titles = (boxes: readonly Box[]) =>
      c.keep('titles' + high, () => titlesOf(c, land, known, [title.box, ...boxes]))
    let spots: Spot[], countries: Title[]
    if (land.full) {
      countries = titles(signBoxes(land, known))
      spots = manySpotsOf(c, land, known, now, [title.box, ...countries.map((t) => t.box)], high)
    } else {
      spots = spotsOf(c, land, known, now)
      // In a small drawing, the weather is more important than the note below the title.
      if (spots.some((s) => overlap(s.box, title.box)))
        title = drawTitle(c, sky, stations, periods[now], now, false)
      countries = titles(spots.map((s) => s.box))
    }
    busy.push(...spots.map((s) => s.box), ...countries.map((t) => t.box))
    const fronts = drawFronts(c, sky, land, spots, high, busy)
    const { air, numbers } = drawAir(c, sky, land, spots, now, high, busy)
    const signs = spots.map((s, i) => drawSpot(c, sky, s, i))
    c.add(air, fronts, numbers, drawTitles(c, sky, countries), signs, title.marks)
    notes(c, spots, calendar)
    drawStrip(c, sky, known, calendar, now, foot)
    legend(c, sky, calendar, land.full)
    tell(
      c,
      known,
      calendar,
      worst,
      now,
      stations.filter((s) => !s.air),
    )
    c.description =
      'A weather map of ' +
      placeCount(c, known) +
      ' for ' +
      periods[now].title +
      '. Low pressure shows a high load, many programmes and a low maturity.'
  },
})

function drawLand(c: Context, sky: Sky, land: Land) {
  c.add(
    path(land.coast, {
      fill: 'none',
      stroke: sky.coast,
      'stroke-opacity': 0.28,
      'stroke-width': 15,
      'stroke-linejoin': 'round',
    }),
    path(land.coast, { fill: sky.land, stroke: sky.coast, 'stroke-width': 4, 'stroke-linejoin': 'round' }),
    land.countries.map(({ domain, d }) =>
      path(d, {
        fill: mix(sky.land, c.color(domain), 0.16),
        stroke: sky.border,
        'stroke-width': 1.6,
        'stroke-linejoin': 'round',
      }),
    ),
  )
}

/** The same as `blob`, with short numbers, because a map has many long lines. */
const curve = (p: Polygon) => {
  const at = (x: number, y: number) => x.toFixed(1) + ' ' + y.toFixed(1)
  const mid = (i: number) => {
    const a = p[i],
      b = p[(i + 1) % p.length]
    return ((a[0] + b[0]) / 2).toFixed(1) + ' ' + ((a[1] + b[1]) / 2).toFixed(1)
  }
  return 'M' + mid(p.length - 1) + p.map((q, i) => 'Q' + at(q[0], q[1]) + ' ' + mid(i)).join('') + 'Z'
}
/** The dark tone, the lines of equal pressure, and the fronts. */
function drawAir(
  c: Context,
  sky: Sky,
  land: Land,
  spots: readonly Spot[],
  now: number,
  high: number,
  busy: Box[],
) {
  const { space, full } = land
  // From high to low, so that each darker tone lies inside the line before it.
  const lows = isobars(
    spots.map((s) => ({ ...s.box, value: s.air.pressure })),
    atSea,
    { x: -96, y: -40, width: c.width + 192, height: high + 90 },
    space,
    // Many places make many lines. Then there is one line for each 10, and not for each 5.
    full ? range(13).map((i) => 1070 - i * 10) : range(26).map((i) => 1070 - i * 5),
  )
  const gloom = full ? 1.7 : 1
  // The air fades at the upper and the lower edge, so that the sea has no border.
  const fade = c.uid + '-fade'
  c.defs.push(
    h(
      'linearGradient',
      { id: fade, x1: 0, y1: 0, x2: 0, y2: 1 },
      [0, 0.05, 0.965, 1].map((offset, i) =>
        h('stop', { offset, 'stop-color': i % 3 ? '#FFFFFF' : '#000000' }),
      ),
    ),
    h(
      'mask',
      { id: fade + 'd', maskUnits: 'userSpaceOnUse', x: -90, y: 0, width: c.width + 180, height: high },
      rect(-90, 0, c.width + 180, high, { fill: 'url(#' + fade + ')' }),
    ),
  )
  const lines: Mark[] = [],
    numbers: Mark[] = []
  for (const { level, rings: all } of lows) {
    const rings = all.filter((r) => r.length > 6)
    if (!rings.length) continue
    const strong = level === limitAt
    lines.push(
      path(rings.map(curve).join(''), {
        fill: level <= 1025 ? sky.gloom : 'none',
        'fill-opacity': level <= 1025 ? (level <= limitAt ? 0.1 : 0.07) * gloom : null,
        stroke: sky.line,
        'stroke-width': strong ? 2.6 : 1,
        'stroke-opacity': strong ? 0.9 : 0.42,
      }),
    )
    if (level % (full ? 20 : 10) === 0)
      for (const ring of rings) {
        const text = String(level)
        const size = strong ? 12 : 10.5
        const w = c.text.width(text, size, 700) + 4
        const spot = ring.find(([x, y], i) => {
          const b = { x: x - w / 2, y: y - 7, width: w, height: 14 }
          return (
            i % 3 === 0 &&
            x > 10 &&
            x < c.width - 24 &&
            y > 14 &&
            y < high - 12 &&
            !busy.some((o) => overlap(b, o, 5))
          )
        })
        if (!spot || ring.length < 16) continue
        busy.push({ x: spot[0] - w / 2, y: spot[1] - 7, width: w, height: 14 })
        numbers.push(
          c.label(spot[0], spot[1] + size * 0.35, text, size, {
            'text-anchor': 'middle',
            'font-weight': strong ? 700 : 600,
            fill: sky.ink,
            ...halo(sky.halo, 4),
          }),
        )
      }
  }
  return { air: g({ mask: 'url(#' + fade + 'd)' }, lines), numbers }
}

/** A front stands before each group whose pressure falls fast. Its triangles point at the group. */
function drawFronts(c: Context, sky: Sky, land: Land, spots: readonly Spot[], high: number, busy: Box[]) {
  const size = clamp(land.space * 0.055, 5, 10)
  const boxes = [...busy]
  return spots
    .filter((s) => s.fall)
    .sort((a, b) => b.fall! - a.fall!)
    .map((spot) => {
      const { box } = spot
      const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2]
      const [a, b] = [box.width / 2 + size * 2.4, box.height / 2 + size * 2.4]
      const arc = (middle: number) =>
        range(25).map((i): Point => {
          const t = i / 12 - 1
          const angle = middle + t * 1.4
          // The ends go away from the group, as those of a real front do.
          const out = 1 + 0.16 * t ** 4
          return [cx + a * out * Math.cos(angle), cy + b * out * Math.sin(angle)]
        })
      const cost = (points: readonly Point[]) =>
        points.reduce(
          (sum, [x, y]) =>
            sum +
            (x < 8 || x > c.width - 8 || y < 8 || y > high - 8 ? 3 : 0) +
            (boxes.some((o) => overlap({ x, y, width: 0, height: 0 }, o, size)) ? 2 : 0),
          0,
        )
      const best = range(12)
        .map((i) => arc(Math.PI + ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI) / 6))
        .map((points) => ({ points, cost: cost(points) }))
        .reduce((p, q) => (q.cost < p.cost - 0.5 ? q : p)).points
      for (const [x, y] of best) boxes.push({ x: x - size, y: y - size, width: 2 * size, height: 2 * size })
      return front(best, sky.worse, size)
    })
}

function drawSpot(c: Context, sky: Sky, s: Spot, i: number): Mark {
  const { node } = s.station
  const { x, name, nx, ny } = s
  const text = { 'text-anchor': 'middle', fill: sky.ink, ...halo(sky.halo, 3.4) }
  const small = !name && s.w < 24
  return c.cap(
    placeOf(node),
    s.box,
    isGroup(node) ? { 'data-group': 1 } : {},
    sign(sky, s.air.weather, x, s.y, s.w, i % 7, small),
    s.letter &&
      c.label(s.lx, s.ly, s.letter, s.big, {
        'text-anchor': 'middle',
        'font-weight': 700,
        fill: s.letter === 'L' ? sky.low : sky.high,
        ...halo(sky.halo, 5),
      }),
    circle(
      name ? nx - name.width / 2 - 8 : x,
      name ? ny - name.size * 0.34 : s.y + s.w * 0.55,
      small ? 2.6 : 4,
      { fill: c.color(node), stroke: sky.halo, 'stroke-width': small ? 0.8 : 1.4, 'data-mark': 1 },
    ),
    name && c.lines(nx, ny, name.lines, name.size, name.leading, { ...text, 'font-weight': 700 }),
    name &&
      s.cause &&
      c.label(nx, ny + (name.lines.length - 1) * name.leading + 13, s.cause, 11, {
        ...text,
        'font-weight': 500,
      }),
  )
}

/** The facts of each place in this period, for the tooltip. */
function notes(c: Context, spots: readonly Spot[], { kind }: Calendar) {
  const load = c.measure('load')
  const texts = new Map<number, string>()
  const now = kind === 'time' ? ' now' : ' this ' + kind
  for (const { station, air } of spots) {
    const node = placeOf(station.node)
    const mean = Math.round(air.mean)
    const text = texts.get(mean) ?? load.text(mean)
    texts.set(mean, text)
    c.note(node, 'Weather', words[air.weather])
    c.note(node, 'Pressure', String(Math.floor(air.pressure)))
    c.note(node, 'Load' + now, text)
    if (station.air?.some((a) => a.programmes.length))
      c.note(node, 'Programmes' + now, String(air.programmes.length))
  }
}

/** The period, the number of storms, and the groups that have no place on the map. */
function drawTitle(
  c: Context,
  sky: Sky,
  stations: readonly Station[],
  period: Period,
  now: number,
  note = true,
) {
  const size = clamp(c.width * 0.021, 17, 32)
  const storms = stormsIn(stations, now).length
  const absent = note ? stations.filter((s) => !s.air).length : 0
  const rows = absent
    ? c.text.wrap(
        placeCount(c, stations, absent) +
          (absent === 1 ? ' has' : ' have') +
          ' no load, so ' +
          (absent === 1 ? 'it is' : 'they are') +
          ' not on the map',
        12,
        Math.max(150, c.width * 0.13),
        500,
      )
    : []
  const width = Math.max(
    c.text.width(period.title, size, 700),
    ...rows.map((r) => c.text.width(r, 12, 500)),
  )
  return {
    box: { x: 0, y: 0, width, height: size + 22 + rows.length * 15 },
    marks: [
      c.label(0, size * 0.9, period.title, size, {
        'font-weight': 700,
        'letter-spacing': '-0.01em',
        fill: sky.ink,
        ...halo(sky.sea, 6),
      }),
      c.label(0, size * 0.9 + 19, storms ? count(storms, 'storm') : 'No storm', 14.5, {
        'font-weight': 600,
        fill: storms ? sky.low : sky.quiet,
        ...halo(sky.sea, 5),
      }),
      rows.length > 0 &&
        c.lines(0, size * 0.9 + 36, rows, 12, 15, { fill: sky.quiet, ...halo(sky.sea, 5) }),
    ],
  }
}

/** The strip with all periods. Each dot is one group, and a click shows that period on the map. */
function drawStrip(
  c: Context,
  sky: Sky,
  known: readonly Station[],
  { periods }: Calendar,
  now: number,
  foot: number,
) {
  const top = c.height - foot
  const w = c.width / periods.length
  const tone = [sunny, sky.dot, '#2F86D1', sky.low]
  const small = clamp(w * 0.13, 10, 14.5)
  // When the periods are in two years, the year stands above its first month.
  const years = new Set(periods.map((p) => p.year))
  c.add(
    years.size > 1 &&
      periods.map(
        (p, i) =>
          p.year !== periods[i - 1]?.year &&
          c.label(i * w + 2 + Math.min(9, w * 0.09), top - 4, String(p.year), 11.5, {
            'font-weight': 700,
            fill: sky.quiet,
            ...halo(sky.sea, 4),
          }),
      ),
    periods.map((p, i) => {
      const x = i * w + 2,
        wide = w - 4
      const on = i === now
      const kinds = ([3, 2, 1, 0] as const).flatMap((k) => stormsIn(known, i, k).map(() => k))
      const storms = stormsIn(known, i).length
      const pad = Math.min(9, wide * 0.09)
      const inside = wide - 2 * pad
      // In a narrow strip, the number stands without its small sign. In a very narrow one, only the dots tell it.
      const words = c.text.width(p.short + String(storms), small, 700)
      const cloud = words + small * 1.55 + 5 < inside ? small * 1.55 : 0
      const room = foot - small * 2 - 14
      // The largest dot at which all groups fit.
      let dot = 20
      while (dot > 2.5 && Math.ceil(kinds.length / Math.floor(inside / dot)) * dot > room) dot -= 0.25
      const most = Math.max(1, Math.floor(inside / dot))
      const cols = Math.ceil(kinds.length / Math.max(1, Math.ceil(kinds.length / most)))
      return g(
        { 'data-set': 'month=' + (i + 1) },
        rect(x, top, wide, foot, { rx: 6, fill: on ? sky.card : sky.strip }),
        c.label(x + pad, top + small * 1.35, p.short, small, {
          'font-weight': 700,
          fill: on ? c.ink : sky.ink,
        }),
        storms > 0 &&
          words + 3 < inside && [
            cloud > 0 &&
              sign(sky, 3, x + wide - pad - small * 0.62, top + small * 0.95, small * 1.5, 0, true),
            c.label(x + wide - pad - cloud, top + small * 1.35, String(storms), small, {
              'text-anchor': 'end',
              'font-weight': 700,
              fill: sky.low,
            }),
          ],
        kinds.map((k, q) =>
          circle(
            x + pad + ((q % cols) + 0.5) * Math.min(inside / cols, dot * 1.3),
            top + small * 2 + 6 + (Math.floor(q / cols) + 0.5) * dot,
            dot * 0.4,
            { fill: tone[k] },
          ),
        ),
      )
    }),
  )
}

function legend(c: Context, sky: Sky, calendar: Calendar, full: boolean) {
  const text = ['1030 or more', '1015 or more', '1000 or more', 'below 1000']
  for (const k of [0, 1, 2, 3] as const)
    c.legends.push({
      type: 'art',
      label: words[k] + ': ' + text[k],
      width: 30,
      height: 24,
      marks: [sign(sky, k, 13, 12.5, 24, 0, true)],
    })
  c.legends.push({
    type: 'art',
    label:
      (full ? 'Pressure falls most next' : 'Gets much worse next') +
      (calendar.kind === 'time' ? '' : ' ' + calendar.kind),
    width: 44,
    height: 24,
    marks: [
      front(
        [
          [40, 17],
          [0, 17],
        ],
        sky.worse,
        6,
      ),
    ],
  })
  c.legends.push({ type: 'items', label: rule(c), items: [] })
}

/** The rule for the pressure, in the words of the data that the model has. */
function rule(c: Context) {
  const { limit, unit } = c.measure('load').measure
  const part =
    limit === undefined ? ' of the highest' : limit === 100 && unit === '%' ? '' : ' of the limit'
  return (
    'Pressure = ' +
    (limitAt + 100) +
    ' − load in %' +
    part +
    (c.has('programmes') ? ' − ' + perProgramme + ' × programmes' : '') +
    (c.has('maturity') ? ' − 0 to ' + perMaturity + ' for low maturity' : '')
  )
}

function tell(
  c: Context,
  known: readonly Station[],
  { kind, periods }: Calendar,
  worst: number,
  now: number,
  /** The places without a load. Nobody knows their weather. */
  absent: readonly Station[],
) {
  const names = (s: readonly Station[], max = 3) =>
    list(
      s.map((x) => x.node.short),
      max,
    )
  const noun = nounOf(c, known)
  const nodes = (s: readonly Station[]) => s.map((x) => placeOf(x.node))
  const storms = stormsIn(known, worst)
  if (storms.length) {
    const same = range(periods.length).filter((p) => stormsIn(known, p).length === storms.length)
    const some = placeCount(c, known, storms.length) + (storms.length === 1 ? ' has' : ' have') + ' a storm'
    c.find(
      same.length > 3
        ? same.length === periods.length
          ? `In each ${kind}, ${some}.`
          : `In ${same.length} of ${count(periods.length, kind)}, ${some}. No ${kind} has more storms.`
        : same.length > 1
          ? `The worst ${kind}s are ${list(same.map((p) => periods[p].words))}: ${some} in each.`
          : `The worst ${kind} is ${periods[worst].words}: ${some}.`,
      nodes(storms),
    )
  } else {
    const least = (p: number) => Math.min(...known.map((s) => s.air![p].pressure))
    const low = range(periods.length).filter((p) => least(p) - least(worst) < 1e-9)
    c.find(
      `No ${noun}${absent.length ? ' with a load' : ''} has a storm.` +
        (low.length < periods.length
          ? ` The lowest pressure comes ${list(low.map((p) => periods[p].when))}.`
          : ''),
    )
  }
  const here = stormsIn(known, now)
  const all = known.flatMap((s) =>
    s.air!.flatMap((air, period) => (air.weather === 3 ? [{ s, air, period }] : [])),
  )
  if (now !== worst)
    c.find(
      here.length
        ? periods[now].title + ': there is a storm in ' + names(here, 4) + '.'
        : periods[now].title + ' has no storm.',
      nodes(here),
    )
  else if (all.length > 1) {
    const { s, air, period } = all.reduce((a, b) => (b.air.pressure < a.air.pressure ? b : a))
    const equal = all.filter((x) => x.air.pressure - air.pressure < 1e-9).length > 1
    c.find(
      (equal ? 'One of the strongest storms comes ' : 'The strongest storm comes ') +
        periods[period].when +
        ', in ' +
        s.node.short +
        ': the load is ' +
        Math.round(air.load) +
        '% of the ' +
        (c.measure('load').measure.limit === undefined ? 'highest load' : 'limit') +
        (air.programmes.length
          ? ', and ' +
            count(air.programmes.length, 'programme changes', 'programmes change') +
            ' this ' +
            noun +
            '.'
          : '.'),
      nodes([s]),
    )
  }
  const spells = known
    .map((s) => ({ s, ...longest(s.air!.map((a) => a.weather > 1)) }))
    .sort((a, b) => b.size - a.size)
  const [spell] = spells
  const unit = kind === 'time' ? 'period' : kind
  if (spell?.size === periods.length) {
    const all = spells.filter((x) => x.size === spell.size).map((x) => x.s)
    c.find(
      names(all) +
        (all.length === 1 ? ' has' : ' have') +
        ' rain or a storm in all ' +
        count(spell.size, unit) +
        '.',
      nodes(all),
    )
  } else if (spell?.size > 1 && spells[1]?.size === spell.size) {
    const long = spells.filter((x) => x.size === spell.size).map((x) => x.s)
    c.find(
      `${names(long)} have the longest bad weather: ${count(spell.size, unit)} with rain or a storm.`,
      nodes(long),
    )
  } else if (spell?.size > 1)
    c.find(
      spell.s.node.short +
        ' has the longest bad weather: ' +
        count(spell.size, unit) +
        ' with rain or a storm, from ' +
        periods[spell.from].begin +
        ' to ' +
        periods[spell.from + spell.size - 1].end +
        '.',
      nodes([spell.s]),
    )
  // A storm that the load alone does not make is a storm that we make ourselves.
  const own = all.filter(({ air }) => air.load < 100)
  if (own.length && c.measure('load').measure.limit !== undefined)
    c.find(
      (all.length === 1
        ? 'In the only storm'
        : own.length === all.length
          ? 'In all ' + all.length + ' storms'
          : 'In ' + own.length + ' of the ' + all.length + ' storms') +
        ', the load is below the limit. ' +
        (own.some((x) => x.air.programmes.length) ? 'Programmes and a low maturity' : 'A low maturity') +
        (own.some((x) => x.air.programmes.length) ? ' make' : ' makes') +
        ' the difference.',
      nodes([...new Set(own.map((x) => x.s))]),
    )
  // Without a maturity, the pressure is as high as with the best one. A group has the mean of those with a value.
  const maturity = c.maybe('maturity')
  const full = allLevels(c.atlas)
  const open = maturity ? full.leaves.filter((l) => full.number(maturity.id, l) === undefined) : []
  if (open.length)
    c.find(shareLacking(full, open.length, lower(maturity!.label), ', so the weather can be worse'))
  const { measure } = c.measure('load')
  const free = full.leaves.filter((l) => !Array.isArray(full.value(measure, l)))
  if (free.length && (noun !== 'capability' || full !== c.atlas || !absent.length))
    c.find(shareLacking(full, free.length, lower(measure.label)))
  if (absent.length)
    c.find(
      `${placeCount(c, known, absent.length)} ${absent.length === 1 ? 'has no load, so it is' : 'have no load, so they are'} not on the map.`,
      nodes(absent),
    )
}

/** The longest run of true values. */
function longest(v: readonly boolean[]) {
  let best = { from: 0, size: 0 },
    from = 0
  v.forEach((x, i) => {
    if (!x) from = i + 1
    else if (i + 1 - from > best.size) best = { from, size: i + 1 - from }
  })
  return best
}
