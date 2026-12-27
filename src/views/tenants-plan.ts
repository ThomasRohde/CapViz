import type { Node } from '../model/types.js'
import { clamp, mean, range, sum } from '../scene/geometry.js'
import type { Fitted } from '../scene/text.js'
import type { Homes, House, Tenant } from './tenants-homes.js'
import type { Names } from './tenants-names.js'
import type { Context } from './view.js'

/** One house in its place. */
export interface Plot {
  house: House
  x: number
  width: number
  name: Fitted
  /** The floors with a name. The others are thin: the house stays higher than one with fewer tenants. */
  named: number
}
/** A street, or a part of a long one that goes on in the next row. */
export interface Block {
  domain?: Node
  x: number
  width: number
  plots: Plot[]
}
export interface Row {
  blocks: Block[]
  /** The height of the ground, where all houses of the row stand. */
  ground: number
  /** The room below the ground for the names of the houses. */
  names: number
  /** The free sky above the row. */
  sky: { from: number; to: number }
}
export interface Plan {
  rows: Row[]
  /** The height of a floor with a name and of a thin one, and the size of the names. */
  floor: number
  thin: number
  text: number
  /** The height of a roof and of the base of a house. */
  roof: number
  base: number
  /** The size of the names of the houses. */
  name: number
  /** The height of the street with its name, and the size of that name. */
  street: number
  sign: number
  /** The room above the first roof. */
  top: number
}

/** The smallest name in the drawing, in pixels. */
export const smallest = 9.5
/** A floor of this height shows the bars of its windows, and a long name on two lines. */
export const large = 32
/** The room between two streets, as a part of a house. */
const gap = 0.22
/** The height of the lowest floor. */
const lowest = 5
/** The width of the widest house. */
const widest = 220

interface Piece {
  street: number
  from: number
  to: number
}

/** The streets in rows of at most `most` houses. A long street can go on in the next row. */
function rowsOf(sizes: readonly number[], most: number, split: boolean): Piece[][] {
  const rows: Piece[][] = [[]]
  let used = 0
  const next = () => {
    rows.push([])
    used = 0
  }
  sizes.forEach((size, street) => {
    let from = 0
    while (from < size) {
      const row = rows[rows.length - 1]
      const room = Math.floor(most - used - (row.length ? gap : 0) + 1e-9)
      const left = size - from
      // One or two houses alone do not look like a street, so a street does not break there.
      const part = left <= room ? left : split || size > most ? Math.min(room, left - 3) : 0
      if (part < left && part < Math.min(3, most) && row.length) {
        next()
        continue
      }
      const take = Math.max(1, Math.min(left, part || Math.floor(most)))
      row.push({ street, from, to: from + take })
      used += (row.length > 1 ? gap : 0) + take
      from += take
      if (from < size) next()
    }
  })
  return rows
}

/** The part of a floor that is not wall. */
export const sideOf = (width: number) => clamp(width * 0.032, 1.6, 5)
/** The room for a name in a window. */
export const roomOf = (width: number) => width - 1 - 2 * sideOf(width) - 2
/** The names of the shared platforms are bold, so that a reader sees them in all houses. */
export const weightOf = (t: Tenant) => (t.platform ? 700 : 500)

/** What the name of a tenant on one floor needs. The widths are for letters of one pixel. */
interface Need {
  width: number
  /** The width of the shortest form that is still clear. */
  least: number
  /** The houses of the street that this floor goes through: its name has the room of all of them. */
  from: number
  to: number
}

/** The floors of each house of a street, from the ground up. */
function needsOf(c: Context, names: Names, houses: readonly House[]): Need[][] {
  // Two neighbours with the same system alone at the same height have one long floor.
  const alone = houses.map((h) =>
    h.flats.flatMap((f) =>
      f.tenants.map((t) => (f.tenants.length > 1 ? undefined : t.item.id + '|' + f.same)),
    ),
  )
  return houses.map((h, j) => {
    const tenants = h.flats.flatMap((f) => f.tenants)
    return tenants.map((t, k): Need => {
      const own = alone[j][k]
      let from = j
      let to = j
      while (own && from > 0 && alone[from - 1][k] === own) from--
      while (own && to < houses.length - 1 && alone[to + 1][k] === own) to++
      const weight = weightOf(t)
      return {
        width: c.text.width(t.name, 100, weight) / 100,
        least: names.least(t.name, weight),
        from,
        to,
      }
    })
  })
}

/** What each way to put the houses into rows has in common. */
interface Task {
  c: Context
  homes: Homes
  /** The free height, and the height of the board above it. */
  height: number
  top: number
  /** The smallest text. */
  least: number
  /** The floors of each house of each street. */
  needs: Need[][][]
  /** The name of a house in a width and with a largest size. */
  nameOf: (node: Node, width: number, size: number) => Fitted
}

function taskOf(c: Context, homes: Homes, names: Names, top: number): Task {
  const least = Math.max(smallest, c.text.floor)
  const fitted = new Map<string, Fitted>()
  return {
    c,
    homes,
    height: c.height - top,
    top,
    least,
    needs: homes.streets.map((s) => needsOf(c, names, s.houses)),
    nameOf(node, width, size) {
      const w = Math.floor(width)
      const key = [node.id, w, size].join('|')
      const room = { width: w, max: size, weight: 600 }
      // Two lines are better than three, because all houses of a row pay for the third.
      const make = () =>
        c.text.fit(c.names(node), {
          ...room,
          min: Math.max(least, size * 0.88),
          height: size * 2.2,
          lines: 2,
        }) ??
        c.text.place(c.names(node), { ...room, min: Math.min(size, least), height: size * 3.3, lines: 3 })
      if (!fitted.has(key)) fitted.set(key, make())
      return fitted.get(key)!
    },
  }
}

/** The sizes for one way to put the houses into rows, before the number of floors is known. */
interface Form {
  pieces: Piece[][]
  /** The width of a house, for each row. */
  wide: number[]
  /** The width of each row in houses. */
  units: number[]
  houses: House[][]
  fitted: Fitted[][]
  /** The largest size at which most names of the tenants fit. */
  fits: number
  name: number
  sign: number
  street: number
  roof: number
  base: number
  /** The room for the names of the houses, for each row. */
  names: number[]
  /** How bad the names are: cut, broken or smaller than the reader can use. */
  harm: number
}

function formOf(task: Task, pieces: Piece[][]): Form | undefined {
  const { c, homes, least } = task
  const units = pieces.map((r) => sum(r.map((p) => p.to - p.from)) + gap * (r.length - 1))
  const unit = Math.min(widest, c.width / Math.max(...units))
  if (unit < 26) return undefined
  // A row with fewer houses has wider ones, but not so wide that they look like another kind of house.
  const wide = units.map((u) => Math.min(widest, c.width / u, unit * 1.6))
  // Steps of a half pixel, because the names of an equal size are kept for the next form.
  const name = clamp(Math.floor(Math.min(...wide) / 2.5) / 2, least, homes.houses.length > 40 ? 12.5 : 17)
  const sign = clamp(name * 1.06, least, 17)
  const street = homes.streets.some((s) => s.domain) ? sign * 1.45 : 6
  const roof = clamp(unit * 0.3, 16, 58)
  const base = clamp(unit * 0.11, 7, 16)
  // Too many rows for this height, also with one floor and one line for each name.
  if (pieces.length * (street + roof + base + 1.6 * name + 2 * lowest) > task.height) return undefined
  const houses = pieces.map((r) => r.flatMap((p) => homes.streets[p.street].houses.slice(p.from, p.to)))
  const sizes: number[] = []
  let short = 0
  pieces.forEach((r, i) =>
    r.forEach((p) => {
      for (let j = p.from; j < p.to; j++)
        for (const need of task.needs[p.street][j]) {
          const through = Math.min(need.to, p.to - 1) - Math.max(need.from, p.from) + 1
          const room = roomOf(wide[i] * through)
          const size = room / need.width
          sizes.push(size)
          // A shorter word is a small loss. A cut name is a large one.
          if (size < least)
            short +=
              room / need.least >= least ? 0.2 + 2 * (1 - size / least) : 0.8 + 5 * (1 - size / least)
        }
    }),
  )
  sizes.sort((a, b) => a - b)
  const fitted = houses.map((hs, i) => hs.map((h) => task.nameOf(h.node, wide[i] - 4, name)))
  const bad = fitted.flat().map((f) => (f.cut ? 4 : f.lines.some((l) => l.endsWith('-')) ? 1 : 0))
  return {
    pieces,
    wide,
    units,
    houses,
    fitted,
    fits: sizes[Math.floor(sizes.length * 0.12)] ?? 17,
    name,
    sign,
    street,
    roof,
    base,
    names: fitted.map((r) => Math.max(...r.map((f) => f.height)) + name * 0.55),
    harm: mean(bad) + (sizes.length ? short / sizes.length : 0),
  }
}

/** A form with the most floors of a house that have a name. */
interface Choice {
  form: Form
  cap: number
  floor: number
  thin: number
  text: number
  /** The height that nothing needs. */
  spare: number
  /** How much larger the drawing must be for text that a reader can read. */
  lack: number
  score: number
}

/** The numbers of floors with a name to try for a form: all of them, and fewer when they do not fit. */
function choicesOf(task: Task, form: Form, tight: boolean): Choice[] {
  const { homes, height, least } = task
  const { pieces, names, wide, units } = form
  const tall = form.houses.map((hs) => Math.max(...hs.map((h) => h.floors)))
  const highest = Math.max(1, ...tall)
  const all = Math.max(1, sum(homes.houses.map((h) => h.floors)))
  const fixed = sum(names) + pieces.length * (form.street + form.roof + form.base + 5)
  const filled = mean(units.map((u, i) => (u * wide[i]) / task.c.width))
  const breaks = sum(pieces.map((r) => r.length)) - homes.streets.length
  // One or two houses on their own, without the others of their street.
  const alone = pieces.flat().filter((p) => {
    const all = homes.streets[p.street].houses.length
    return p.to - p.from < Math.min(3, all)
  }).length
  // A host that asks for large names gets fewer floors. Otherwise, the drawing gets more room.
  const fewest = Math.min(task.c.text.floor > smallest ? 2 : 3, highest)
  return range(highest - fewest + 1).flatMap((k) => {
    const cap = highest - k
    const floors = sum(tall.map((t) => Math.max(1, Math.min(cap, t))))
    const over = homes.houses.filter((h) => h.floors > cap)
    // Many thin floors above each other must not take the room of the names.
    const beyond = sum(tall.map((t) => Math.max(0, t - cap)))
    const usual = highest - cap > 14 ? 2.6 : 4
    // A low place for very high houses: the floors without a name become lines, and the others stay readable.
    const thin = tight
      ? Math.min(usual, (height - fixed - (floors * least) / 0.78) / Math.max(1, beyond))
      : usual
    if (thin < 0.6) return []
    const small = beyond * thin
    const floor = Math.min((height - fixed - small) / floors, 84, Math.min(...wide) * 0.4)
    if (floor < lowest) return []
    const high = Math.min(floor * 0.78, 17)
    const spare = Math.max(0, height - fixed - small - floors * floor)
    // On a high floor, a long name can have two lines.
    const text = Math.max(least, Math.min(high, form.fits * (floor > large ? 1.7 : 1)))
    const lack = Math.max(1, least / high)
    // A town house is narrow and high.
    const flat = mean(wide) / (form.roof + form.base + (all / homes.houses.length) * floor)
    const score =
      2 * Math.min(1, text / 12) +
      1.5 * Math.min(1, form.name / 12) -
      form.harm -
      (1.8 * sum(over.map((h) => h.floors - cap))) / all -
      // The highest houses are the answer, so their names go last.
      (over.length ? 0.1 : 0) -
      0.03 * breaks -
      0.3 * alone -
      // A row that ends early and an empty sky are holes in the picture.
      0.9 * (1 - filled) -
      (0.6 * spare) / height -
      0.35 * Math.max(0, flat - 1.1) -
      9 * (lack - 1)
    return [{ form, cap, floor, thin, text, spare, lack, score }]
  })
}

/** The place of each house. */
function placed(task: Task, { form, cap, floor, thin, text, spare }: Choice): Plan {
  const { c, homes, top } = task
  const { pieces, wide, units, names, roof, base, street } = form
  // The last street does not stand on the lower edge when there is much sky.
  const sky = spare / (pieces.length + 0.6)
  let y = top
  const rows = pieces.map((r, i): Row => {
    const w = wide[i]
    const from = y
    const tall = Math.max(1, ...form.houses[i].map((h) => h.floors))
    y += sky + 5 + roof + Math.min(tall, cap) * floor + Math.max(0, tall - cap) * thin + base
    const ground = y
    y += names[i] + street
    // What is left goes between the streets, so that each row ends at the same line.
    const rest = c.width - units[i] * w
    const space = gap * w + (r.length > 1 ? Math.min(rest / (r.length - 1), w) : 0)
    let x = (c.width - (sum(r.map((p) => p.to - p.from)) * w + space * (r.length - 1))) / 2
    let k = 0
    const blocks = r.map((p): Block => {
      const { domain, houses } = homes.streets[p.street]
      const plots = houses.slice(p.from, p.to).map((house, j) => ({
        house,
        x: x + j * w,
        width: w,
        name: form.fitted[i][k++],
        named: Math.min(cap, house.floors),
      }))
      const block = { domain, x, width: plots.length * w, plots }
      x += block.width + space
      return block
    })
    return { blocks, ground, names: names[i], sky: { from, to: from + sky } }
  })
  return { rows, floor, thin, text, roof, base, name: form.name, street, sign: form.sign, top }
}

/**
 * The best way to put the houses into the space. It tries each number of rows, with and without a break in a
 * street, and takes the one with the most readable names. `lack` tells how much larger the space must be.
 */
export function planOf(c: Context, homes: Homes, names: Names, top: number): { plan?: Plan; lack: number } {
  const task = taskOf(c, homes, names, top)
  const sizes = homes.streets.map((s) => s.houses.length)
  const total = sum(sizes)
  const longest = Math.max(...sizes)
  const ways = new Map<string, Piece[][]>()
  for (const n of range(Math.min(14, total)))
    for (const split of [false, true]) {
      const goal = (total + gap * (sizes.length - n - 1)) / (n + 1)
      const tries = [0, 0.5, 1, 1.5, 2, 3, 4, 5].map((more) => goal + more)
      for (const most of longest >= goal ? [...tries, longest] : tries) {
        const pieces = rowsOf(sizes, most, split)
        ways.set(JSON.stringify(pieces), pieces)
      }
    }
  const forms = [...ways.values()].flatMap((pieces) => formOf(task, pieces) ?? [])
  const bestOf = (tight: boolean) =>
    forms
      .flatMap((form) => choicesOf(task, form, tight))
      .reduce<Choice | undefined>((a, b) => (!a || b.score > a.score + 1e-9 ? b : a), undefined)
  const best = bestOf(false) ?? bestOf(true)
  return best ? { plan: placed(task, best), lack: best.lack } : { lack: 1.6 }
}
