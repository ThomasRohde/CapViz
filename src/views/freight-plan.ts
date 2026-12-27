import type { Node } from '../model/types.js'
import { clamp, columns, range, sum } from '../scene/geometry.js'
import type { Train } from './freight-trains.js'
import type { Context } from './view.js'

/** A part of a train that stands on one track. A long train has more than one part. */
export interface Part {
  train: Train
  /** The first wagon and the one after the last. */
  from: number
  to: number
  x: number
  y: number
  /** The end of the track. It has a buffer stop when a second train stands behind it. */
  end: number
  stop: boolean
  /** For a part without a locomotive: the top of the track with the locomotive. */
  head?: number
}
/** The tracks of one domain. */
export interface Band {
  /** It is absent for capabilities without a domain above them. */
  domain?: Node
  x: number
  y: number
  height: number
  rows: number
  parts: Part[]
}

/** The sizes that decide how many trains fit. */
interface Sizes {
  /** The size of all names. */
  size: number
  /** The width of one half of a wide yard, of the sign of a domain, and of the switches beside it. */
  width: number
  sign: number
  fan: number
  /** The width of a locomotive, of a wagon, and of the coupling between two of them. */
  engine: number
  wagon: number
  gap: number
  /** The first wagon of a second track stands this far from its beginning. */
  indent: number
}
/** All sizes and places of the yard. */
export interface Plan extends Sizes {
  /** The distance between two tracks, and the height of a wagon. */
  pitch: number
  body: number
  bands: Band[]
  /** How many times larger the space must be. */
  enlarge: number
}

interface Group {
  domain?: Node
  trains: Train[]
}
/** The trains of each domain. Domains that have nothing below them share one group without a name. */
function groupsOf(trains: readonly Train[]): Group[] {
  const out: Group[] = []
  for (const t of trains) {
    const domain = t.node === t.node.domain ? undefined : t.node.domain
    const last = out[out.length - 1]
    if (last && last.domain === domain) last.trains.push(t)
    else out.push({ domain, trains: [t] })
  }
  return out
}

/** A part of the train with the number `i` in its group. */
interface Slot {
  i: number
  from: number
  to: number
}
const lengthOf = (s: Sizes, q: Slot) => (q.from ? s.indent : s.engine) + (q.to - q.from) * (s.wagon + s.gap)

/** No order of the trains needs fewer tracks than this. */
const fewest = (lengths: readonly number[], s: Sizes) =>
  Math.max(
    Math.ceil(lengths.length / 2),
    Math.ceil(
      (lengths.length * s.engine + sum(lengths) * (s.wagon + s.gap)) / (s.width - s.sign - s.fan) - 1e-6,
    ),
  )

/**
 * Put the trains on tracks. A track holds two trains at most, with a buffer stop between them. With `longest`,
 * the longest train that is left shares its track with the shortest one. No other choice of pairs needs fewer
 * tracks.
 */
function park(lengths: readonly number[], s: Sizes, longest: boolean): Slot[][] {
  const rows: Slot[][] = []
  const track = s.width - s.sign - s.fan
  const room = (head: number) => Math.max(1, Math.floor((track - head) / (s.wagon + s.gap) + 1e-6))
  const first = room(s.engine),
    next = room(s.indent)
  let last = lengths.length - 1
  for (let i = 0; i <= last; i++) {
    let row: Slot[] = []
    for (let from = 0, to = 0; to < lengths[i] || !row.length; from = to) {
      to = Math.min(lengths[i], from + (from ? next : first))
      row = [{ i, from, to }]
      rows.push(row)
    }
    const j = longest ? last : i + 1
    if (j <= i || j > last) continue
    const other: Slot = { i: j, from: 0, to: lengths[j] }
    if (lengthOf(s, row[0]) + s.size * air + lengthOf(s, other) > track + 1e-6) continue
    row.push(other)
    if (longest) last--
    else i++
  }
  return rows
}

/**
 * The place where the second trains begin. The locomotives stand below each other where the trains permit it.
 * So this place is free on the most tracks, and it is as near to the middle as it can be. On the other tracks,
 * the train stands as near to this place as it can.
 */
function secondOf(rows: readonly Slot[][], s: Sizes): (row: Slot[]) => number {
  const track = s.width - s.sign - s.fan
  const span = (row: Slot[]) => [lengthOf(s, row[0]) + s.size * air, track - lengthOf(s, row[1])] as const
  const all = rows.filter((row) => row.length > 1).map(span)
  let best = track / 2,
    most = 0
  for (const [, x] of all) {
    const free = all.filter(([a, b]) => a <= x + 0.1 && x <= b + 0.1)
    if (free.length <= most) continue
    most = free.length
    best = clamp(track / 2, Math.min(x, Math.max(...free.map(([a]) => a))), x)
  }
  return (row) => {
    const [a, b] = span(row)
    return clamp(best, Math.min(a, b), b)
  }
}

/** The width of a name of size 1. */
const widthOf = (c: Context, name: string, weight: number) => c.text.width(name, 20, weight) / 20
/** The width of the widest name, and how much of all names is lost when each one has the same room. */
interface Names {
  most: number
  lost: (room: number) => number
}
/** Many rooms are tried, so a sum for each number of names that are cut saves time. */
function namesOf(widths: readonly number[], least: number): Names {
  const sorted = [...widths].sort((a, b) => b - a)
  const parts = [0]
  for (const w of sorted) parts.push(parts[parts.length - 1] + 1 / w)
  const lost = (room: number) => {
    let cut = 0,
      end = sorted.length
    while (cut < end) {
      const m = (cut + end) >> 1
      if (sorted[m] > room + 1e-6) cut = m + 1
      else end = m
    }
    // A name that is cut is worse than its lost end.
    return cut ? (1.5 * cut - room * parts[cut]) / sorted.length : 0
  }
  return { most: Math.max(least, sorted[0] ?? 0), lost }
}

/** The largest and the least size of a name in a full drawing. */
const largest = 26,
  least = 9.5
/** The name of a locomotive is this much larger. */
export const bold = 0.5
/** The least height of a wagon, for names of size 1. */
const low = 1.12
/** The least distance of two tracks. Large names get more air, because then there is room. */
const pitchOf = (s: Sizes) => s.size * (1.35 + 0.55 * clamp((s.size - 12) / 12, 0, 1))
/** The least free part of a track between two trains, and the empty ends of a wagon, for names of size 1. */
const air = 1.3
export const pad = 0.3
/** The room for the arrows of a pair, for names of size 1. */
export const arrows = 0.95

/** The length of the front of a locomotive, for a height of 1. */
export const front = 0.9

const spaceOf = (s: Sizes) => s.size * 0.22

/** Sizes to try, and how good they are: the size of the names, less what is lost of them. */
interface Try {
  s: Sizes
  score: number
}
/** Some widths of a locomotive and of a wagon for one size of the names and one number of columns. */
function tries(c: Context, size: number, count: number, word: number, heads: Names, loads: Names): Try[] {
  const width = (c.width - (count - 1) * size * 2.2) / count
  const sign = word ? clamp(word * (size + 1) + size, size * 5, size * 11) : 0
  const fan = size * (word ? 1.9 : 0.4)
  const gap = Math.max(2.4, size * 0.26)
  const track = width - sign - fan
  const full = (loads.most + 2 * pad) * size
  return range(7).flatMap((k) => {
    const room = heads.most * (1 - k * 0.05)
    const engine = room * (size + bold) + size * 2.95
    // The name of a locomotive is there only once, so its loss is worse.
    const base = 1 - 1.4 * heads.lost(room)
    // The best wagons fill a track, with two trains on it or with one.
    const good = [track - size * air - 2 * engine, track - engine].flatMap((free) =>
      range(40).map((i) => free / (i + 1) - gap),
    )
    return [full, ...good.filter((w) => w < full && w > full * 0.6)]
      .filter((wagon) => engine + gap + wagon <= track)
      .map((wagon) => ({
        s: { size, width, sign, fan, engine, wagon, gap, indent: size * 2.6 },
        score: size * (base - loads.lost(wagon / size - 2 * pad)),
      }))
  })
}

/**
 * Find the yard with the largest names, for one column or more. A name that is cut makes a yard worse.
 * `main` is the name that is in strong letters.
 */
function yardOf(c: Context, trains: readonly Train[], longest: boolean, main: Node): Plan {
  const groups = groupsOf(trains)
  if (longest) for (const g of groups) g.trains.sort((a, b) => b.wagons.length - a.wagons.length)
  const signs = groups.flatMap((g) => g.domain?.short.split(/\s+/) ?? [])
  const word = Math.max(0, ...signs.map((w) => widthOf(c, w, 700)))
  /** Without domains, the trains stand in columns with the same number of trains. */
  const split = (count: number): Group[] => {
    if (word || count === 1) return groups
    const all = groups.flatMap((g) => g.trains)
    const each = Math.ceil(all.length / count)
    return range(Math.ceil(all.length / each)).map((i) => ({ trains: all.slice(i * each, (i + 1) * each) }))
  }
  const smallest = Math.max(least, c.smallest)
  const heads = namesOf(
    trains.map((t) => widthOf(c, t.node.short, 700)),
    3,
  )
  const loads = namesOf(
    trains.flatMap((t) =>
      t.wagons.map((w) => widthOf(c, w.name, w.node === main ? 600 : 500) + (w.both ? arrows : 0)),
    ),
    4,
  )

  let best: (Try & { count: number; need: number }) | undefined
  /** Try all yards. Without `fits`, a yard can be too high. Then it becomes smaller, and so do its names. */
  const search = (fits: boolean) => {
    for (let count = 1; count <= 4; count++) {
      const lengths = split(count).map((g) => g.trains.map((t) => t.wagons.length))
      if (lengths.length < count) break
      for (let size = largest; size >= smallest; size -= size > 18 ? 1 : 0.5)
        for (const { s, score } of tries(c, size, count, word, heads, loads)) {
          if (best && score <= best.score) continue
          const pitch = pitchOf(s)
          // The least number of tracks is quick to count, and it excludes most yards.
          if (fits && sum(lengths.map((z) => fewest(z, s))) * pitch > count * c.height) continue
          const tall = lengths.map((z) => park(z, s, longest).length * pitch)
          const need = heightOf(s, tall, count).high / c.height
          if (fits && need > 1) continue
          const real = score / Math.sqrt(Math.max(1, need))
          if (!best || real > best.score) best = { s, score: real, count, need }
        }
    }
  }
  search(true)
  if (!best) search(false)
  if (best) return settle(c, best.s, best.count, split(best.count), longest, best.need)
  // The names are longer than the drawing is wide.
  const s: Sizes = {
    size: smallest,
    width: c.width,
    sign: 0,
    fan: 0,
    engine: 0,
    wagon: 0,
    gap: 3,
    indent: 25,
  }
  s.sign = Math.min(c.width * 0.2, word * smallest * 1.2)
  s.fan = c.width * 0.03
  s.engine = c.width * 0.4
  s.wagon = c.width * 0.3
  const rows = groups.map(
    (g) =>
      park(
        g.trains.map((t) => t.wagons.length),
        s,
        longest,
      ).length * pitchOf(s),
  )
  return settle(c, s, 1, groups, longest, heightOf(s, rows, 1).high / c.height)
}

/**
 * The yard for this reader. A slide has no room for each train of a large model with names that a board can read. So
 * the trains with the fewest wagons stay away, and `left` has them.
 */
export function planOf(
  c: Context,
  trains: readonly Train[],
  longest: boolean,
  main: Node,
  /** The train of the one that a person chose never stays away. */
  asked?: Node,
): Plan & { left: readonly Train[] } {
  const all = yardOf(c, trains, longest, main)
  if (!c.smallest || all.enlarge === 1) return { ...all, left: [] }
  const rank = [...trains].sort(
    (a, b) => Number(b.node === asked) - Number(a.node === asked) || b.wagons.length - a.wagons.length,
  )
  let best = { ...all, left: [] as readonly Train[] }
  for (let few = 1, many = rank.length - 1; few <= many; ) {
    const n = (few + many) >> 1
    const left = new Set(rank.slice(n))
    const yard = yardOf(
      c,
      trains.filter((t) => !left.has(t)),
      longest,
      main,
    )
    if (yard.enlarge > 1) many = n - 1
    else {
      best = { ...yard, left: [...left] }
      few = n + 1
    }
  }
  return best
}

/** Divide the domains into columns, and tell the height of the highest one. */
function heightOf(s: Sizes, tall: readonly number[], count: number) {
  const cols = columns(tall, count, spaceOf(s))
  return {
    cols,
    high: Math.max(...cols.map((l) => sum(l.map((i) => tall[i])) + (l.length - 1) * spaceOf(s))),
  }
}

/** Give each part of a train its place, and share the height that is left. */
function settle(
  c: Context,
  s: Sizes,
  count: number,
  groups: Group[],
  longest: boolean,
  need: number,
): Plan {
  const { size } = s
  const tracks = groups.map((g) =>
    park(
      g.trains.map((t) => t.wagons.length),
      s,
      longest,
    ),
  )
  const { cols } = heightOf(
    s,
    tracks.map((r) => r.length * pitchOf(s)),
    count,
  )
  const high = c.height * Math.max(1, need)
  const rowsOf = (list: readonly number[]) => sum(list.map((i) => tracks[i].length))
  const pitch = Math.min(size * 3, ...cols.map((l) => (high - (l.length - 1) * spaceOf(s)) / rowsOf(l)))
  // Higher wagons need longer locomotives, because the front of a locomotive keeps its form.
  const wish = clamp((pitch / size - 1.5) * 0.55, 0, 0.8) * size
  const rest = tracks.flat().map((row) => {
    const free =
      s.width - s.sign - s.fan - sum(row.map((q) => lengthOf(s, q))) - (row.length - 1) * size * air
    return free / Math.max(1, row.filter((q) => !q.from).length)
  })
  const more = clamp(Math.min(...rest), 0, wish * front)
  const body = size * low + more / front
  s = { ...s, engine: s.engine + more }
  const second = secondOf(tracks.flat(), s)
  const bands: Band[] = []
  cols.forEach((list, col) => {
    const left = high - rowsOf(list) * pitch
    const between = list.length > 1 ? Math.min(size * 2.4, left / (list.length - 1)) : 0
    const x = col * (s.width + size * 2.2)
    let y = Math.max(0, (left - between * (list.length - 1)) / 2)
    for (const i of list) {
      const { domain, trains } = groups[i]
      const heads = new Map<number, number>()
      const parts = tracks[i].flatMap((row, r) =>
        row.map((q, k): Part => {
          const top = y + r * pitch
          const start = x + s.sign + s.fan
          if (!q.from) heads.set(q.i, top)
          return {
            train: trains[q.i],
            from: q.from,
            to: q.to,
            x: k ? start + second(row) : start,
            y: top,
            end: k || row.length < 2 ? x + s.width : start + second(row) - size * 0.3,
            stop: !k && row.length > 1,
            head: q.from ? heads.get(q.i) : undefined,
          }
        }),
      )
      const rows = tracks[i].length
      bands.push({ domain, x, y, height: rows * pitch, rows, parts })
      y += rows * pitch + between
    }
  })
  return { ...s, pitch, body, bands, enlarge: need > 1 ? Math.max(1.02, Math.sqrt(need)) : 1 }
}
