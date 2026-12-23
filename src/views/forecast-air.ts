import { toMonths } from '../model/atlas.js'
import type { Item, Node } from '../model/types.js'
import { range } from '../scene/geometry.js'
import type { Point } from '../scene/geometry.js'
import type { Weather } from './forecast-art.js'
import type { Data } from './view.js'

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

/** One month, quarter or other part of the forecast. */
export interface Period {
  /** The name in the strip, the name on the map, and the name in a sentence. */
  short: string
  title: string
  words: string
  /** The same with its small word: "in June", "from 09:00 to 12:00". */
  when: string
  /** The first and the last moment in a sentence. */
  begin: string
  end: string
  /** The first and the last place in the series. */
  from: number
  to: number
  /** The months in which a programme counts, or undefined when no date is known. */
  time?: Point
  /** The year, when the period is a part of one. */
  year?: number
}
export interface Calendar {
  kind: 'month' | 'quarter' | 'time'
  periods: Period[]
}

/**
 * The periods of the forecast. A series for one year starts with January, so the forecast starts with
 * the month after the date of the model. Any other series, such as the hours of a day, keeps its order.
 */
function calendarOf(data: Data, places: readonly Node[]): Calendar {
  const { measure } = data.measure('load')
  const size = Math.max(
    2,
    ...places.map((node) => {
      const v = data.atlas.value(measure, node)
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
          year = first === undefined ? undefined : Math.floor(at / total),
          y = year === undefined ? '' : ' ' + year
        return {
          ...slot(k),
          short: total === 4 ? 'Q' + (k + 1) : month.slice(0, 3),
          title: (total === 4 ? 'Quarter ' + (k + 1) : month) + y,
          words: total === 4 ? 'quarter ' + (k + 1) : month,
          when: 'in ' + (total === 4 ? 'quarter ' + (k + 1) : month),
          begin: total === 4 ? 'quarter ' + (k + 1) : month,
          end: total === 4 ? 'quarter ' + (k + 1) : month,
          time: first === undefined ? undefined : [at * long, (at + 1) * long],
          year,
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
        when: (clock ? 'from ' : 'in ') + name,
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

export interface Air {
  pressure: number
  weather: Weather
  /** The mean load, and the same as a part of the limit, in percent. */
  mean: number
  load: number
  programmes: Item[]
  /** The part that comes from a low maturity. */
  weak: number
}
export interface Station {
  /** A group, or a capability in a model without groups. */
  node: Node
  /** One value for each period. Undefined when the node has no load. */
  air?: Air[]
}
/** A station that has a load, so that it has a place on the map. */
export interface Known extends Station {
  air: Air[]
}

/** A map with more places than this has no room for all their signs. */
const mostPlaces = 140
/**
 * The places on the map are the groups. In a model without groups, the mean of a full domain hides its
 * trouble, so the capabilities are the places.
 */
function placesOf({ atlas: { groups, leaves } }: Data): readonly Node[] {
  return leaves.length <= mostPlaces && groups.every((x) => x.implicit) ? leaves : groups
}

/** The pressure at which the load is at its limit, and nothing else makes the weather worse. */
export const limitAt = 1000
export const borders = [1030, 1015, limitAt] as const
/** Far from all groups, the weather is fair. */
export const atSea = 1032
/** The change of the pressure to the next period that makes a front. */
export const fast = 14
export const perProgramme = 5
export const perMaturity = 10
const weatherAt = (p: number): Weather =>
  p >= borders[0] ? 0 : p >= borders[1] ? 1 : p >= borders[2] ? 2 : 3

/**
 * The pressure falls by 1 for each percent of the load limit, by 5 for each programme that changes the
 * place in that period, and by up to 10 for a low maturity. A pressure below 1000 is a storm.
 */
function measureAir(data: Data, { periods }: Calendar, places: readonly Node[]): Station[] {
  const { measure } = data.measure('load')
  const maturity = data.maybe('maturity')
  const items = data.set('programmes')?.items ?? []
  const series = places.map((node) => {
    const v = data.atlas.value(measure, node)
    return Array.isArray(v) && v.length > 1 ? (v as number[]) : undefined
  })
  // Without a limit, the highest load counts as the limit.
  const limit = measure.limit ?? Math.max(1e-9, ...series.flatMap((v) => v ?? []))
  return places.map((node, k) => {
    const v = series[k]
    if (!v) return { node }
    const leaves = new Set(node.leaves)
    const own = items.filter((i) => i.nodes.some((l) => leaves.has(l)))
    const weak = perMaturity * (1 - (maturity?.part(node) ?? 1))
    return {
      node,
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

export const stormsIn = (stations: readonly Station[], period: number, kind: Weather = 3) =>
  stations.filter((s) => s.air?.[period].weather === kind)

/** The period with the most storms. When two are equal, the one with the lower pressure. */
function worstOf(stations: readonly Station[], periods: number) {
  const bad = (p: number) =>
    stormsIn(stations, p).length * 1000 +
    stormsIn(stations, p, 2).length * 10 -
    Math.min(...stations.map((s) => s.air?.[p].pressure ?? 1100)) / 1000
  return range(periods).reduce((a, b) => (bad(b) > bad(a) + 1e-9 ? b : a), 0)
}

export const readForecast = (data: Data) =>
  data.atlas.memo('forecast' + JSON.stringify(data.encoding), () => {
    const places = placesOf(data)
    const calendar = calendarOf(data, places)
    const stations = measureAir(data, calendar, places)
    return { calendar, stations, worst: worstOf(stations, calendar.periods.length) }
  })
