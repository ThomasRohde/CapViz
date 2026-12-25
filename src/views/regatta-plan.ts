import type { Item, Node } from '../model/types.js'
import { clamp, columns, overlap, range, sum } from '../scene/geometry.js'
import type { Fitted } from '../scene/text.js'
import { border, ticks } from './parts.js'
import type { Boat, Season, Stop } from './regatta-course.js'
import type { Sea } from './regatta-art.js'
import type { Context } from './view.js'

/*
 * Where everything is on the water. Each boat has a row of its own, so that no course goes through a name.
 * In a lane, the boat that is the least far comes first. A sail goes up into the rows above it, where the
 * boats are not so far. So a sail can never cover the name of another boat.
 */

/** The height of a flag, for a hull with the length 1. */
export const flagHigh = 0.72
/** The mast of a boat, for a hull with the length 1. The bow is at 0, and the stern is at -1. */
export const form = { mast: -0.42, high: 1.13 }

/** The radius of a buoy for the length of a hull. */
export const buoyOf = (hull: number) => clamp(hull * 0.09, 2.2, 6)

export interface Row {
  boat: Boat
  /** The line of the water. */
  y: number
  name: string
  weight: number
  /** The right end of the name. A name without a place on the course starts at the left. */
  end: number
  /** The place of the bow today, and of the target. */
  x?: number
  goal?: number
  /** The place in the earlier version. */
  before?: number
  /** A boat that sails to the common finish has no flag of its own. */
  flag: boolean
  /** The buoys, from the first project to the last one. Some projects bring a boat to almost the same place. */
  buoys: Buoy[]
}
export interface Buoy {
  x: number
  stops: Stop[]
}
export interface Lane {
  domain: Node
  /** The number of its column. */
  col: number
  x: number
  y: number
  width: number
  height: number
  /** A lane that is only one capability has no title. */
  title?: Fitted & { x: number; y: number }
  rows: Row[]
}
export interface Plan {
  /** The height of the band for all boats together. */
  lead: number
  lanes: Lane[]
  cols: { x: number; width: number }[]
  /** The height of one row. */
  pitch: number
  /** The length of a hull. */
  hull: number
  /** The size of the names, of the dates and of the numbers on the scale. */
  size: number
  small: number
  /** The top and the bottom of the lanes. */
  top: number
  bottom: number
  marks: number[]
  /** The place of a value in a column. */
  at: (value: number, col: number) => number
  /** The space that the drawing misses, as in `c.enlarge`. */
  miss: number
  /** The target of most boats, when most of them have the same one. */
  finish?: number
}

/** What each part of the drawing needs. */
export interface Stage {
  c: Context
  season: Season
  plan: Plan
  sea: Sea
  /** The position of the parameter, and its time in months. */
  step: number
  time: number
  /** The project that the reader chose. The boats that it does not move become pale. */
  chosen?: Item
}

/** The space above the first boat of a lane, in rows. Its sail must not go up to a name in the lane above. */
const air = 0.72

/** The domains side by side in as many columns as give the boats and the names the most room. */
function share(c: Context, rows: readonly number[], height: number) {
  let best = { score: 0, pitch: 1, cols: [range(rows.length)] }
  for (let n = 1; n <= Math.min(5, rows.length); n++) {
    const cols = columns(rows, n)
    if (cols.length < n) continue
    const most = Math.max(...cols.map((col) => sum(col.map((i) => rows[i]))))
    const pitch = height / most
    const score = Math.min(pitch / 23, c.width / n / 850)
    if (score > best.score) best = { score, pitch, cols }
  }
  return best
}

/** True for a domain that is itself a capability of the picture. */
const flat = (domain: Node) => domain.leaves.length === 1 && domain.leaves[0] === domain
const last = Infinity
const byPlace = (a: Boat, b: Boat) =>
  (a.now ?? last) - (b.now ?? last) || (a.goal ?? last) - (b.goal ?? last) || a.node.index - b.node.index

export function makePlan(c: Context, season: Season): Plan {
  const { domains } = c.atlas
  const groups = new Map<Node, Boat[]>(domains.map((d) => [d, []]))
  for (const b of season.boats) groups.get(b.node.domain)!.push(b)
  groups.forEach((g) => g.sort(byPlace))
  // The first band is for all boats together. Then comes the strip for the numbers of the scale.
  const lead = clamp(c.height * 0.125, 58, 170)
  const strip = clamp(c.height * 0.032, 19, 30)
  const top = lead + strip,
    bottom = c.height - (c.height > 520 ? strip * 0.8 : 4)
  const rows = domains.map((d) => groups.get(d)!.length + air)
  const { pitch, cols } = share(c, rows, bottom - top)
  const size = clamp(pitch * 0.84, 9.5, 17)
  const small = clamp(size - 1, 9.5, 13)
  const gutter = cols.length > 1 ? clamp(c.width * 0.02, 14, 34) : 0
  const width = (c.width - gutter * (cols.length - 1)) / cols.length
  const hull = Math.min(pitch * 1.5, pitch * 1.2 + 9, width * 0.12, 124)
  const place = cols.map((_, i) => ({ x: i * (width + gutter), width }))
  const strong = border(
    season.boats.map((b) => b.importance ?? 0),
    0.8,
    0.16,
  )
  const weightOf = (b: Boat) => (b.importance !== undefined && b.importance >= strong ? 700 : 500)

  const lanes: Lane[] = []
  const slots: Slot[] = []
  cols.forEach((col, k) => {
    const spare = (bottom - top - pitch * sum(col.map((i) => rows[i]))) / col.length
    let y = top
    for (const i of col) {
      const domain = domains[i]
      const height = rows[i] * pitch + spare
      const lane: Lane = { domain, col: k, x: place[k].x, y, width, height, rows: [] }
      groups
        .get(domain)!
        .forEach((boat, j) =>
          slots.push({ lane, boat, y: y + spare / 2 + (air + j + 0.72) * pitch, weight: weightOf(boat) }),
        )
      lanes.push(lane)
      y += height
    }
  })
  // The date on the last flag needs some room at the right.
  const right = c.text.width('Mmm 2028', small, 600) + hull * 0.3 + 8
  const scale = scaleOf(c, slots, { width, hull, size, right })
  let { unit } = scale
  const at = (v: number, col: number) => place[col].x + width - right - (scale.high - v) * unit
  // The name of a domain stands in the free water at the left. When a lane has none, the courses become
  // shorter. Then the names of the domains become smaller, and at last the names of the boats are cut.
  for (const big of [1.5, 1.5, 1.5, 1.5, 1.5, 1.35, 1.2, 1.05]) {
    if (lanes[0].rows.length) unit *= 0.95
    for (const lane of lanes) lane.rows = []
    for (const slot of slots) slot.lane.rows.push(rowOf(c, slot, (v) => at(v, slot.lane.col), hull, size))
    let all = true
    for (const lane of lanes) {
      if (flat(lane.domain)) continue
      const { title, free } = titleOf(c, lane, size, big)
      lane.title = title
      all &&= free
    }
    if (all) break
  }
  const finish = commonGoal(season.boats)
  for (const lane of lanes) {
    for (const row of lane.rows) row.flag = row.boat.goal !== finish
    cutNames(c, lane, size)
  }
  return {
    lead,
    lanes,
    cols: place,
    pitch,
    hull,
    size,
    small,
    top,
    bottom,
    marks: ticks(
      Math.max(scale.floor, scale.high - (width - right) / unit),
      scale.high,
      clamp(Math.round(width / 110), 4, 9),
    ),
    at,
    miss: Math.max(1, 12.4 / pitch),
    finish,
  }
}

/** A row before the scale is known. */
interface Slot {
  lane: Lane
  boat: Boat
  y: number
  weight: number
}

function rowOf(
  c: Context,
  { lane, boat, y, weight }: Slot,
  at: (v: number) => number,
  hull: number,
  size: number,
): Row {
  const x = boat.now === undefined ? undefined : at(boat.now)
  const from =
    x === undefined ? undefined : Math.min(x - hull, boat.before === undefined ? x : at(boat.before) - 3)
  const end = from === undefined ? undefined : from - 5
  // A boat without a value has no place on the course. It waits beside the name of its domain.
  const left = lane.x + 5 + (end === undefined && !flat(lane.domain) ? titleRoom(lane) + 9 : 0)
  const name = c.title(boat.node, size, (end ?? lane.x + lane.width * 0.75) - left, weight)
  return {
    boat,
    y,
    name,
    weight,
    end: end ?? left + c.text.width(name, size, weight),
    x,
    goal: boat.goal === undefined ? undefined : at(boat.goal),
    before: boat.before === undefined ? undefined : at(boat.before),
    flag: true,
    buoys:
      x === undefined
        ? []
        : together(boat.stops, (s) => at(s.place), 6).map((b) => ({ x: b.x, stops: b.all })),
  }
}

/** A target that most boats have. Then all of them sail to one line. */
function commonGoal(boats: readonly Boat[]) {
  const count = new Map<number, number>()
  for (const { goal } of boats) if (goal !== undefined) count.set(goal, (count.get(goal) ?? 0) + 1)
  const [goal, most] = [...count].sort((a, b) => b[1] - a[1])[0] ?? [0, 0]
  return most > boats.length * 0.6 && most > 1 ? goal : undefined
}

/**
 * The part of the scale that the water shows. It is as short as the names permit, because a short scale makes
 * a long course. Each name stands behind its boat, so the boat that is the least far needs the most room.
 */
function scaleOf(
  c: Context,
  slots: readonly Slot[],
  o: { width: number; hull: number; size: number; right: number },
) {
  const m = c.measure('maturity'),
    t = c.measure('target')
  const floor = Math.min(m.low, t.low),
    span = Math.max(m.high, t.high) - floor || 1
  const values = slots.flatMap(({ boat: b }) =>
    [b.now, b.goal, b.before, b.stops[b.stops.length - 1]?.place].filter((v) => v !== undefined),
  )
  const high = values.length ? Math.max(...values) : floor + span
  const room = o.width - o.right
  let unit = room / (span * 0.35)
  for (const { boat, weight } of slots) {
    if (boat.now === undefined) continue
    const from = Math.min(boat.now, boat.before ?? boat.now)
    const name = Math.min(c.text.width(boat.node.short, o.size, weight), o.width * 0.32)
    if (high > from) unit = Math.min(unit, (room - o.hull - 12 - name) / (high - from))
  }
  return { high, unit, floor }
}

/**
 * Things on one line that would cover each other become one, at the place of the last one of them. This
 * starts with the last thing, because the end of the course is the answer.
 */
export function together<T>(
  list: readonly T[],
  x: (t: T) => number,
  gap: number,
): { x: number; all: T[] }[] {
  const out: { x: number; all: T[] }[] = []
  for (const t of [...list].reverse()) {
    const next = out[out.length - 1]
    if (next && next.x - x(t) < gap) next.all.unshift(t)
    else out.push({ x: x(t), all: [t] })
  }
  return out.reverse()
}

/** The most width for the name of a domain. */
const titleRoom = (lane: Lane) => clamp(lane.width * 0.21, 92, 260)

/**
 * The name of a domain at the left of its lane, near the middle. The boats that are the least far are at the
 * top, so the free water is at the bottom.
 */
function titleOf(c: Context, lane: Lane, size: number, big: number) {
  const max = clamp(size * big, 10.5, 26)
  const fit = c.text.place(c.names(lane.domain), {
    width: titleRoom(lane),
    height: lane.height - 8,
    max,
    min: Math.max(10.5, max * 0.85),
    weight: 700,
    lines: 3,
  })
  const box = { x: lane.x, y: 0, width: fit.width + 14, height: fit.height + 6 }
  const names = lane.rows.map((r) => {
    const width = c.text.width(r.name, size, r.weight)
    return { x: r.end - width, y: r.y - size * 0.8, width, height: size }
  })
  const top = lane.y + 2,
    low = lane.y + lane.height - box.height - 4,
    middle = (top + low) / 2
  const spots = [low, top].flatMap((end) => range(9).map((i) => middle + ((end - middle) * i) / 8))
  const found = spots.find((y) => !names.some((b) => overlap({ ...box, y }, b, size * 0.3)))
  const y = found ?? low
  return { title: { ...fit, x: lane.x + 5, y: y + 2 + fit.size * 0.8 }, free: found !== undefined }
}

/** The names that would still go through the name of their domain become shorter. */
function cutNames(c: Context, { title, rows }: Lane, size: number) {
  if (!title) return
  const top = title.y - title.size * 0.8 - 3,
    bottom = top + title.height + 6,
    right = title.x + title.width + 9
  for (const row of rows) {
    if (row.y < top || row.y - size * 0.8 > bottom) continue
    const room = row.end - right
    if (c.text.width(row.name, size, row.weight) > room)
      row.name = c.title(row.boat.node, size, room, row.weight)
  }
}
