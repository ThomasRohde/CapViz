import { toMonths } from '../model/atlas.js'
import type { Item, Node } from '../model/types.js'
import { mix } from '../scene/color.js'
import { outlines } from '../scene/contour.js'
import { circle, g, h, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { centroid, clamp, dense, draw, flow, overlap, range, superellipse } from '../scene/geometry.js'
import type { Box, Point, Polygon } from '../scene/geometry.js'
import { divide } from '../scene/voronoi.js'
import { day, evening, front, sign, sunny, words } from './forecast-art.js'
import type { Sky, Weather } from './forecast-art.js'
import { halo } from './parts.js'
import { count, defineView, list } from './view.js'
import type { Context, Data } from './view.js'

const months = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

// Time --------------------------------------------------------------------------------------------

interface Period {
  /** The name in the strip, the name on the map, and the name in a sentence. */
  short: string
  title: string
  words: string
  /** The first and the last moment in a sentence. */
  begin: string
  end: string
  /** The first and the last place in the series. */
  from: number
  to: number
  /** The months in which a programme counts, or undefined when no date is known. */
  time?: Point
}
interface Calendar {
  kind: 'month' | 'quarter' | 'time'
  periods: Period[]
}

/**
 * The periods of the forecast. A series for one year starts with January, so the forecast starts with
 * the month after the date of the model. Any other series, such as the hours of a day, keeps its order.
 */
function calendarOf(data: Data): Calendar {
  const { measure } = data.measure('load')
  const size = Math.max(
    2,
    ...data.atlas.groups.map((group) => {
      const v = data.atlas.value(measure, group)
      return Array.isArray(v) ? v.length : 0
    }),
  )
  const labels = measure.labels ?? []
  const year = labels.length === 12 || (!labels.length && [4, 12, 52, 53].includes(size))
  const total = labels.length || (size >= 52 ? 12 : Math.min(size, 24))
  const slot = (k: number) => ({
    from: Math.ceil((k / total) * size - 1e-9),
    to: Math.max(Math.ceil(((k + 1) / total) * size - 1e-9) - 1, Math.ceil((k / total) * size - 1e-9)),
  })
  const first = firstMonth(data)
  if (year) {
    const long = 12 / total
    const start = first === undefined ? 0 : Math.floor(first / long)
    const kind = total === 4 ? 'quarter' : 'month'
    return {
      kind,
      periods: range(total).map((i) => {
        const at = start + i,
          k = at % total
        const month = months[k],
          y = first === undefined ? '' : ' ' + Math.floor(at / total)
        return {
          ...slot(k),
          short: total === 4 ? 'Q' + (k + 1) : month.slice(0, 3),
          title: (total === 4 ? 'Quarter ' + (k + 1) : month) + y,
          words: total === 4 ? 'quarter ' + (k + 1) : month,
          begin: total === 4 ? 'quarter ' + (k + 1) : month,
          end: total === 4 ? 'quarter ' + (k + 1) : month,
          time: first === undefined ? undefined : [at * long, (at + 1) * long],
        }
      }),
    }
  }
  const clock = labels.length > 1 && labels.every((l) => /^\d\d$/.test(l))
  return {
    kind: 'time',
    periods: range(total).map((i) => {
      const label = labels[i] ?? 'Step ' + (i + 1)
      const name = clock ? label + ':00 to ' + (labels[i + 1] ?? '24') + ':00' : label
      return {
        ...slot(i),
        short: clock ? label + ':00' : label,
        title: name,
        words: name,
        begin: clock ? label + ':00' : name,
        end: clock ? (labels[i + 1] ?? '24') + ':00' : name,
        time: first === undefined ? undefined : [first, first + 1],
      }
    }),
  }
}

/** The month after the date of the model. Without a date, it is the first month of the programmes. */
function firstMonth(data: Data): number | undefined {
  const { asOf } = data.atlas.input
  if (typeof asOf === 'string' && /^\d{4}-\d{2}/.test(asOf)) return Math.floor(toMonths(asOf)) + 1
  const set = data.set('programmes')
  const starts = set?.dated ? set.items.flatMap((i) => (i.start === undefined ? [] : [i.start])) : []
  return starts.length ? Math.floor(Math.min(...starts)) : undefined
}

// Weather -----------------------------------------------------------------------------------------

interface Air {
  pressure: number
  weather: Weather
  /** The mean load, and the same as a part of the limit, in percent. */
  mean: number
  load: number
  programmes: Item[]
  /** The part that comes from a low maturity. */
  weak: number
}
interface Station {
  group: Node
  /** One value for each period. Undefined when the group has no load. */
  air?: Air[]
}

/** The pressure at which the load is at its limit, and nothing else makes the weather worse. */
const limitAt = 1000
const borders = [1030, 1015, limitAt] as const
/** Far from all groups, the weather is fair. */
const atSea = 1032
/** The change of the pressure to the next period that makes a front. */
const fast = 14
const perProgramme = 5
const perMaturity = 10
const weatherAt = (p: number): Weather =>
  p >= borders[0] ? 0 : p >= borders[1] ? 1 : p >= borders[2] ? 2 : 3

/**
 * The pressure falls by 1 for each percent of the load limit, by 5 for each programme that changes the
 * group in that period, and by up to 10 for a low maturity. A pressure below 1000 is a storm.
 */
function measureAir(data: Data, { periods }: Calendar): Station[] {
  const { measure } = data.measure('load')
  const maturity = data.maybe('maturity')
  const items = data.set('programmes')?.items ?? []
  const series = data.atlas.groups.map((group) => {
    const v = data.atlas.value(measure, group)
    return Array.isArray(v) && v.length > 1 ? (v as number[]) : undefined
  })
  // Without a limit, the highest load counts as the limit.
  const limit = measure.limit ?? Math.max(1e-9, ...series.flatMap((v) => v ?? []))
  return data.atlas.groups.map((group, k) => {
    const v = series[k]
    if (!v) return { group }
    const own = items.filter((i) => i.nodes.some((l) => l.group === group))
    const weak = perMaturity * (1 - (maturity?.part(group) ?? 1))
    return {
      group,
      air: periods.map((p) => {
        const part = v.slice(p.from, p.to + 1).filter(Number.isFinite)
        const mean = part.length ? part.reduce((a, b) => a + b, 0) / part.length : 0
        const load = (mean / limit) * 100
        const programmes = own.filter(
          (i) =>
            i.start === undefined ||
            i.end === undefined ||
            !p.time ||
            (i.start < p.time[1] && i.end >= p.time[0]),
        )
        const pressure = limitAt + 100 - load - perProgramme * programmes.length - weak
        return { pressure, weather: weatherAt(pressure), mean, load, programmes, weak }
      }),
    }
  })
}

const stormsIn = (stations: readonly Station[], period: number, kind: Weather = 3) =>
  stations.filter((s) => s.air?.[period].weather === kind)

/** The period with the most storms. When two are equal, the one with the lower pressure. */
function worstOf(stations: readonly Station[], periods: number) {
  const bad = (p: number) =>
    stormsIn(stations, p).length * 1000 +
    stormsIn(stations, p, 2).length * 10 -
    Math.min(...stations.map((s) => s.air?.[p].pressure ?? 1100)) / 1000
  return range(periods).reduce((a, b) => (bad(b) > bad(a) + 1e-9 ? b : a), 0)
}

const readForecast = (data: Data) =>
  data.atlas.memo('forecast' + JSON.stringify(data.encoding), () => {
    const calendar = calendarOf(data)
    const stations = measureAir(data, calendar)
    return { calendar, stations, worst: worstOf(stations, calendar.periods.length) }
  })

// Map ---------------------------------------------------------------------------------------------

interface Land {
  coast: string
  countries: { domain: Node; area: Polygon; d: string }[]
  at: Map<Node, Point>
  /** The typical distance between two groups. */
  space: number
}

/** A country for each domain, and a place in it for each group. A flow makes the coast natural. */
function makeLand(c: Context, high: number): Land {
  const { domains, groups } = c.atlas
  const cx = c.width / 2,
    cy = high / 2 + 6
  const rx = c.width / 2 - Math.min(46, c.width * 0.045),
    ry = high / 2 - 30
  const clip = superellipse(cx, cy, rx, ry, 3.1, 80)
  const move = flow(
    'forecast coast',
    30 * Math.min(1, high / 700),
    clamp(Math.min(c.width, high * 1.6) / 1300, 0.4, 1.3),
  )
  const bend = (p: Polygon) => dense(p, 6).map(move)
  const own = domains.map((d) => groups.filter((x) => x.domain === d))
  let turn = -Math.PI * 0.86
  const start = own.map((list): Point => {
    const step = (list.length / groups.length) * 2 * Math.PI
    const a = turn + step / 2
    turn += step
    return [cx + Math.cos(a) * rx * 0.62, cy + Math.sin(a) * ry * 0.6]
  })
  const lands = divide(
    clip,
    own.map((l) => l.length),
    'forecast',
    start,
  )
  const at = new Map<Node, Point>()
  own.forEach((list, i) => {
    const cells = divide(
      lands[i],
      list.map(() => 1),
      'forecast' + domains[i].id,
    )
    list.forEach((group, k) => at.set(group, centroid(bend(cells[k]))))
  })
  return {
    coast: draw(bend(clip)),
    countries: domains.map((domain, i) => {
      const area = bend(lands[i])
      return { domain, area, d: draw(area) }
    }),
    at,
    space: Math.sqrt((c.width * high * 0.86) / groups.length),
  }
}

/** Values at the stations become a smooth field that has the exact value at each station. */
function makeField(places: readonly Point[], space: number, box: Box, grid: number) {
  const size = 2 * (space * 0.66) ** 2
  const near = (a: Point, b: Point) => Math.exp(-((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2) / size)
  const nx = Math.ceil(box.width / grid) + 1,
    ny = Math.ceil(box.height / grid) + 1
  return (values: readonly number[], base: number) => {
    const w = solve(
      places.map((a, i) => places.map((b, j) => near(a, b) + (i === j ? 1e-3 : 0))),
      values.map((v) => v - base),
    )
    const at = (x: number, y: number) => places.reduce((a, p, i) => a + w[i] * near(p, [x, y]), base)
    const field = new Float64Array(nx * ny)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) field[j * nx + i] = at(box.x + i * grid, box.y + j * grid)
    const back = (p: Point): Point => [box.x + p[0] * grid, box.y + p[1] * grid]
    return {
      at,
      /** The outlines of the area below a level. */
      below: (level: number): Polygon[] =>
        outlines(
          field.map((v) => -v),
          nx,
          ny,
          -level,
        ).map((r) => r.map(back)),
    }
  }
}
type Field = ReturnType<ReturnType<typeof makeField>>

/** Gauss elimination for a small set of equations. */
function solve(m: number[][], v: number[]): number[] {
  const a = m.map((row, i) => [...row, v[i]])
  const size = v.length
  for (let i = 0; i < size; i++) {
    let top = i
    for (let r = i + 1; r < size; r++) if (Math.abs(a[r][i]) > Math.abs(a[top][i])) top = r
    ;[a[i], a[top]] = [a[top], a[i]]
    for (let r = i + 1; r < size; r++) {
      const k = a[r][i] / (a[i][i] || 1e-12)
      if (k) for (let q = i; q <= size; q++) a[r][q] -= k * a[i][q]
    }
  }
  const x = v.map(() => 0)
  for (let i = size - 1; i >= 0; i--) {
    let s = a[i][size]
    for (let q = i + 1; q < size; q++) s -= a[i][q] * x[q]
    x[i] = s / (a[i][i] || 1e-12)
  }
  return x
}

/**
 * Parts of a border where the pressure changes fast. The part is on the side of the bad weather for a
 * front that comes, and on the side of the good weather for a front that goes.
 */
function frontLines(
  rings: readonly Polygon[],
  now: Field,
  sideOfLow: boolean,
  { long, most, map, names }: { long: number; most: number; map: Box; names: readonly Box[] },
) {
  const inside = ([x, y]: Point) =>
    x > map.x && x < map.x + map.width && y > map.y && y < map.y + map.height
  const onName = ([x, y]: Point) => names.some((b) => overlap({ x, y, width: 0, height: 0 }, b, 4))
  const length = (line: readonly Point[]) =>
    line.reduce((a, p, i) => (i ? a + Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) : 0), 0)
  return rings
    .map((ring) => ({ ring, size: length(ring) }))
    .filter((r) => r.size > long * 0.9)
    .sort((a, b) => b.size - a.size)
    .slice(0, most)
    .map(({ ring, size }) => {
      const count = ring.length
      const part = Math.max(4, Math.round((count * Math.min(size * 0.52, long * 1.7)) / size))
      // A point outside the map is bad for a front, and a point on a name is not good.
      const cost = ring.map((p) =>
        inside(p) ? now.at(p[0], p[1]) * (sideOfLow ? 1 : -1) + (onName(p) ? 60 : 0) : 5000,
      )
      const total = (i: number) => range(part).reduce((a, k) => a + cost[(i + k) % count], 0)
      const best = range(count).reduce((a, i) => (total(i) < total(a) ? i : a), 0)
      return smooth(range(part).map((k) => ring[(best + k) % count])).filter(inside)
    })
    .filter((l) => length(l) > long * 0.7)
}
const smooth = (p: Point[]) => {
  let q = p
  for (let t = 0; t < 3; t++)
    q = q.map(
      (a, i): Point =>
        i === 0 || i === q.length - 1
          ? a
          : [(q[i - 1][0] + a[0] * 2 + q[i + 1][0]) / 4, (q[i - 1][1] + a[1] * 2 + q[i + 1][1]) / 4],
    )
  return q
}

export const forecast = defineView({
  id: 'forecast',
  title: 'Forecast',
  question: 'Where does trouble come in the next months?',
  family: 'change',
  guide:
    'Each place on the map is a group. Its pressure falls with a high load, with each programme that changes it, and with a low maturity. Inside the thick line there is a storm. Blue triangles show where it gets worse next.',
  aspect: 1.55,
  ground: (t) => (t.dark ? evening : day).sea,
  channels: [
    {
      key: 'load',
      label: 'Load',
      kind: 'measure',
      roles: ['load'],
      types: ['series'],
      any: true,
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
      time: 'Part of the time',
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
    const land = c.keep('land' + high, () => makeLand(c, high))
    const known = stations.filter((s) => s.air)

    drawLand(c, sky, land)
    const busy: Box[] = [titleBox(c, periods[now])]
    const signs = drawStations(c, sky, land, stations, now, busy)
    const countries = drawCountries(c, sky, land, busy)
    const air = drawAir(c, sky, land, known, now, high, busy)
    c.add(air, countries, signs, drawTitle(c, sky, stations, periods[now], now))
    drawStrip(c, sky, known, calendar, now, foot)
    legend(c, sky, calendar)
    tell(c, known, calendar, worst, now)
    c.description =
      'A weather map of ' +
      count(known.length, 'group') +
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

/** The name of each domain, in a free part of its country. */
function drawCountries(c: Context, sky: Sky, land: Land, busy: Box[]): Mark[] {
  return land.countries.flatMap(({ domain, area }) => {
    // A group with the name of its domain already gives that name.
    if (c.atlas.groups.some((x) => x.domain === domain && x.short === domain.short)) return []
    for (let size = clamp(land.space * 0.088, 11, 19); size >= 10.5; size -= 1.5)
      for (const lines of [
        c.text.wrap(domain.short, size, 1e4, 600),
        c.text.wrap(domain.short, size, size * 6, 600),
      ]) {
        const w = Math.max(...lines.map((l) => c.text.width(l, size, 600))),
          tall = lines.length * size * 1.05
        const xs = area.map((p) => p[0]),
          ys = area.map((p) => p[1])
        const [mx, my] = centroid(area)
        let best: Point | undefined,
          far = Infinity
        for (let y = Math.min(...ys) + tall; y < Math.max(...ys) - 6; y += 9)
          for (let x = Math.min(...xs) + w / 2; x < Math.max(...xs) - w / 2; x += 12) {
            const box = { x: x - w / 2, y: y - tall / 2, width: w, height: tall }
            const d = Math.hypot(x - mx, y - my)
            if (d >= far || busy.some((b) => overlap(box, b, 7))) continue
            const corners = [-0.5, 0, 0.5].flatMap((u) =>
              [-0.7, 0.7].map((v): Point => [x + u * (w + 10), y + v * tall]),
            )
            if (!corners.every((p) => holds(area, p))) continue
            far = d
            best = [x, y]
          }
        if (!best) continue
        const [x, y] = best
        busy.push({ x: x - w / 2, y: y - tall / 2, width: w, height: tall })
        return [
          c.cap(
            domain,
            { x: x - w / 2, y: y - tall / 2, width: w, height: tall },
            { 'data-group': 1 },
            c.block(
              x,
              y,
              { lines, size, leading: size * 1.05 },
              {
                'font-weight': 600,
                fill: mix(c.color(domain), sky.ink, 0.45),
                ...halo(mix(sky.land, c.color(domain), 0.16), 4),
              },
            ),
          ),
        ]
      }
    return []
  })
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
const holds = (p: Polygon, [x, y]: Point) => {
  let odd = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++)
    if (
      p[i][1] > y !== p[j][1] > y &&
      x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]
    )
      odd = !odd
  return odd
}

/** The dark tone, the lines of equal pressure, the letters and the fronts. */
function drawAir(
  c: Context,
  sky: Sky,
  land: Land,
  known: readonly Station[],
  now: number,
  high: number,
  busy: Box[],
): Mark[] {
  if (!known.length) return []
  const grid = clamp(land.space / 15, 6, 14)
  const box = { x: -96, y: -40, width: c.width + 192, height: high + 90 }
  const make = makeField(
    known.map((s) => land.at.get(s.group)!),
    land.space,
    box,
    grid,
  )
  const pressure = make(
    known.map((s) => s.air![now].pressure),
    atSea,
  )
  // The air fades at the upper and the lower edge, so that the sea has no border.
  const fade = c.uid + '-fade'
  c.defs.push(
    h(
      'linearGradient',
      { id: fade, x1: 0, y1: 0, x2: 0, y2: 1 },
      [0, 0.07, 0.94, 1].map((offset, i) =>
        h('stop', { offset, 'stop-color': i % 3 ? '#FFFFFF' : '#000000' }),
      ),
    ),
    h(
      'mask',
      { id: fade + 'd', maskUnits: 'userSpaceOnUse', x: -90, y: 0, width: c.width + 180, height: high },
      rect(-90, 0, c.width + 180, high, { fill: 'url(#' + fade + ')' }),
    ),
  )
  const names = [...busy]
  // From high to low, so that each darker tone lies inside the line before it.
  const levels = range(26).map((i) => 1070 - i * 5)
  const lines: Mark[] = [],
    numbers: Mark[] = []
  for (const level of levels) {
    const rings = pressure.below(level).filter((r) => r.length > 6)
    if (!rings.length) continue
    const strong = level === limitAt
    lines.push(
      path(rings.map(curve).join(''), {
        fill: level <= 1025 ? sky.gloom : 'none',
        'fill-opacity': level <= 1025 ? (level <= limitAt ? 0.1 : 0.07) : null,
        stroke: sky.line,
        'stroke-width': strong ? 2.6 : 1,
        'stroke-opacity': strong ? 0.9 : 0.42,
      }),
    )
    if (level % 10 === 0)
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
  // Fronts: where the pressure changes fast towards the next period.
  const fronts: Mark[] = []
  if (known[0].air![now + 1]) {
    const change = known.map((s) => s.air![now + 1].pressure - s.air![now].pressure)
    const how = {
      long: land.space * 0.95,
      most: 3,
      map: { x: 14, y: 18, width: c.width - 28, height: high - 34 },
      names,
    }
    const size = clamp(land.space * 0.055, 5, 10)
    // A front stands round a group that changes fast, at a distance from its name.
    const round = (values: readonly number[]) =>
      make(values, 0)
        .below(-7)
        .filter((ring) => known.some((x, i) => values[i] <= -fast && holds(ring, land.at.get(x.group)!)))
    const worse = round(change),
      better = round(change.map((v) => -v))
    for (const l of frontLines(worse, pressure, true, how)) fronts.push(front(l, 'worse', sky.worse, size))
    for (const l of frontLines(better, pressure, false, how))
      fronts.push(front(l, 'better', sky.better, size))
  }
  return [g({ mask: 'url(#' + fade + 'd)' }, lines), g({}, fronts), ...numbers]
}

/** A group that CapViz adds to a domain stands for that domain. */
const placeOf = (group: Node) => (group.implicit ? group.domain : group)

function drawStations(
  c: Context,
  sky: Sky,
  land: Land,
  stations: readonly Station[],
  now: number,
  busy: Box[],
): Mark[] {
  const { space } = land
  const w = clamp(space * 0.34, 20, 84)
  const size = clamp(space * 0.074, 9.5, 16)
  const every = space > 92
  const known = stations.filter((s) => s.air)
  const near = (s: Station) =>
    known.filter((o) => {
      const a = land.at.get(s.group)!,
        b = land.at.get(o.group)!
      return o !== s && Math.hypot(a[0] - b[0], a[1] - b[1]) < space * 1.55
    })
  const value = (s: Station) => s.air![now].pressure
  return stations.map((s, i) => {
    const [x, y0] = land.at.get(s.group)!
    const { group, air } = s
    const y = y0 - size * 0.9 - (air ? 0 : w * 0.5)
    const today = air?.[now]
    const lowest = !!today && today.pressure < borders[1] && near(s).every((o) => value(o) >= value(s))
    const highest = !!today && today.pressure >= borders[0] && near(s).every((o) => value(o) <= value(s))
    const named = every || lowest || today?.weather === 3
    const name = c.text.place(group.short, {
      width: Math.max(space * 0.78, 58),
      height: size * 2.3,
      max: size,
      min: 9,
      weight: 700,
      lines: 2,
    })
    const cause = today && today.weather > 1 && space > 128 ? causeOf(c, today) : undefined
    const under = y + w * 0.5 + name.size * 0.9
    const wide = Math.max(w, named ? name.width : 0, cause ? c.text.width(cause, 11, 500) : 0)
    const tall = w * 1.02 + (named ? name.height + 4 : 0) + (cause ? 14 : 0)
    const box = { x: x - wide / 2, y: y - w * 0.52, width: wide, height: tall }
    const letter = lowest ? 'L' : highest ? 'H' : ''
    const big = clamp(space * 0.24, 20, 50)
    const lx = x - w * 0.62 - big * 0.36,
      ly = y + big * 0.3
    // Keep room for a letter and a cause in all periods, so that the other names do not jump.
    busy.push(
      {
        x: Math.min(box.x, x - space * 0.4),
        y: box.y,
        width: Math.max(wide, space * 0.8),
        height: tall + (space > 128 && !cause ? 14 : 0),
      },
      { x: lx - big * 0.36, y: ly - big * 0.75, width: big * 0.72, height: big * 1.1 },
    )
    const text = { 'text-anchor': 'middle', fill: sky.ink, ...halo(sky.halo, 3.4) }
    return c.cap(
      placeOf(group),
      box,
      { 'data-group': 1 },
      today && sign(sky, today.weather, x, y, w, i % 7),
      letter &&
        c.label(lx, ly, letter, big, {
          'text-anchor': 'middle',
          'font-weight': 700,
          fill: lowest ? sky.low : sky.high,
          ...halo(sky.halo, 5),
        }),
      circle(x - (named ? name.width / 2 + 8 : 0), named ? under - name.size * 0.34 : y + w * 0.55, 4, {
        fill: c.color(group),
        stroke: sky.halo,
        'stroke-width': 1.4,
        'data-mark': 1,
      }),
      named && c.lines(x, under, name.lines, name.size, name.leading, { ...text, 'font-weight': 700 }),
      !today &&
        c.label(x, under + (name.lines.length - 1) * name.leading + 13, 'No load', Math.min(11, size), {
          ...text,
          fill: sky.quiet,
          'font-weight': 500,
        }),
      cause &&
        c.label(x, under + (name.lines.length - 1) * name.leading + 13, cause, 11, {
          ...text,
          'font-weight': 500,
        }),
    )
  })
}

/** Why the weather is bad, in a few words. */
function causeOf(c: Context, { mean, load, programmes, weak }: Air) {
  const parts = ['Load ' + c.measure('load').text(Math.round(mean))]
  if (programmes.length) parts.push(count(programmes.length, 'programme'))
  else if (load < 100 && weak >= perMaturity / 2) parts.push('low maturity')
  return parts.join(', ')
}

const titleSize = (c: Context) => clamp(c.width * 0.021, 17, 32)
const titleBox = (c: Context, period: Period): Box => ({
  x: 0,
  y: 0,
  width: c.text.width(period.title, titleSize(c), 700),
  height: titleSize(c) + 22,
})
function drawTitle(
  c: Context,
  sky: Sky,
  stations: readonly Station[],
  period: Period,
  now: number,
): Mark[] {
  const size = titleSize(c)
  const storms = stormsIn(stations, now).length
  return [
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
  ]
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
  c.add(
    periods.map((p, i) => {
      const x = i * w + 2,
        wide = w - 4
      const on = i === now
      const kinds = ([3, 2, 1, 0] as const).flatMap((k) => stormsIn(known, i, k).map(() => k))
      const storms = stormsIn(known, i).length
      const pad = Math.min(9, wide * 0.09)
      const inside = wide - 2 * pad
      const room = foot - small * 2 - 14
      // The largest dot at which all groups fit.
      let dot = 15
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
        storms > 0 && [
          sign(sky, 3, x + wide - pad - small * 0.62, top + small * 0.95, small * 1.5, 0, true),
          c.label(x + wide - pad - small * 1.55, top + small * 1.35, String(storms), small, {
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

function legend(c: Context, sky: Sky, calendar: Calendar) {
  const text = ['1030 or more', '1015 or more', '1000 or more', 'below 1000']
  for (const k of [0, 1, 2, 3] as const)
    c.legends.push({
      type: 'art',
      label: words[k] + ': ' + text[k],
      width: 30,
      height: 24,
      marks: [sign(sky, k, 13, 12.5, 24, 0, true)],
    })
  const next = calendar.kind === 'time' ? 'next' : 'next ' + calendar.kind
  for (const [kind, label] of [
    ['worse', 'Worse '],
    ['better', 'Better '],
  ] as const)
    c.legends.push({
      type: 'art',
      label: label + next,
      width: 44,
      height: 24,
      marks: [
        front(
          [
            [40, 17],
            [0, 17],
          ],
          kind,
          sky[kind],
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
) {
  const names = (s: readonly Station[], max = 3) =>
    list(
      s.map((x) => x.group.short),
      max,
    )
  const groups = (s: readonly Station[]) => s.map((x) => placeOf(x.group))
  const storms = stormsIn(known, worst)
  if (storms.length) {
    const same = range(periods.length).filter((p) => stormsIn(known, p).length === storms.length)
    c.find(
      'The worst ' +
        kind +
        (same.length > 1 && same.length < 4 ? 's are ' : ' is ') +
        (same.length > 1 && same.length < 4
          ? list(same.map((p) => periods[p].words))
          : periods[worst].words) +
        ': ' +
        count(storms.length, 'group has', 'groups have') +
        ' a storm' +
        (same.length > 1 && same.length < 4 ? ' in each.' : '.'),
      groups(storms),
    )
  } else c.find('No group has a storm. The lowest pressure comes in ' + periods[worst].words + '.')
  const here = stormsIn(known, now)
  if (now !== worst)
    c.find(
      here.length
        ? periods[now].title + ': there is a storm in ' + names(here, 4) + '.'
        : periods[now].title + ' has no storm.',
      groups(here),
    )
  else if (here.length > 1) {
    const deep = here.reduce((a, b) => (b.air![now].pressure < a.air![now].pressure ? b : a))
    const { load, programmes } = deep.air![now]
    c.find(
      periods[now].title +
        ': the lowest pressure is in ' +
        deep.group.short +
        ', with a load of ' +
        Math.round(load) +
        '% of the limit' +
        (programmes.length ? ' and ' + count(programmes.length, 'programme') : '') +
        '.',
      [placeOf(deep.group)],
    )
  }
  const spell = known
    .map((s) => ({ s, ...longest(s.air!.map((a) => a.weather > 1)) }))
    .sort((a, b) => b.size - a.size)[0]
  const unit = kind === 'time' ? 'period' : kind
  if (spell?.size === periods.length)
    c.find(spell.s.group.short + ' has bad weather in all ' + count(spell.size, unit) + '.', [
      spell.s.group,
    ])
  else if (spell?.size > 1)
    c.find(
      spell.s.group.short +
        ' has the longest bad weather: ' +
        count(spell.size, unit) +
        ', from ' +
        periods[spell.from].begin +
        ' to ' +
        periods[spell.from + spell.size - 1].end +
        '.',
      [placeOf(spell.s.group)],
    )
  // A storm that the load alone does not make is a storm that we make ourselves.
  const all = known.flatMap((s) => s.air!.filter((a) => a.weather === 3).map((a) => ({ s, a })))
  const own = all.filter(({ a }) => a.load < 100 && a.programmes.length)
  if (own.length)
    c.find(
      own.length +
        ' of ' +
        count(all.length, 'storm') +
        (own.length === 1 ? ' comes' : ' come') +
        ' with a load below the limit. The programmes and the maturity make the difference.',
      groups([...new Set(own.map((x) => x.s))]),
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
