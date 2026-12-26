import type { Item, Node } from '../model/types.js'
import { clamp, range } from '../scene/geometry.js'
import type { Fitted } from '../scene/text.js'
import type { Who } from './eyes-forest.js'
import type { Context } from './view.js'

/** One owl with its place. */
export interface Seat {
  who: Who
  x: number
  y: number
  name?: Fitted
}
/** The name of a group below its owls, when there are too many owls for a name each. */
export interface Sign {
  node: Node
  x: number
  y: number
  name: Fitted
}
export interface Fire {
  item: Item
  x: number
  y: number
  /** The pool of light. Its area shows the number of capabilities that the programme changes. */
  rx: number
  ry: number
  flame: number
  owl: number
  title: Fitted
  time: string
  top: number
  seats: Seat[]
  signs: Sign[]
}
/** The fires with a place in the clearing, and those without one. */
export interface Clearing {
  high: number
  fires: Fire[]
  others: Item[]
}

/** The most owls of one group that a fire shows. */
const mostOwls = 12

/** What stands together at a fire: one owl, or the owls of one group. */
interface Party {
  node: Node
  name: string
  who: Who[]
}
type Homes = Map<Item, Party[]>

/**
 * Give each capability one fire. The fires get the capabilities in proportion to their number, so
 * that a fire with many capabilities also has many owls round it.
 */
function homesOf(items: readonly Item[], who: readonly Who[]) {
  const homes = new Map<Item, Who[]>(items.map((i) => [i, []]))
  const at = (w: Who) => w.fires.filter((i) => homes.has(i))
  const order = who.filter((w) => at(w).length).sort((a, b) => a.fires.length - b.fires.length)
  for (const w of order) {
    const part = (i: Item) => homes.get(i)!.length / i.nodes.length
    const best = at(w).reduce((a, b) => (part(b) < part(a) - 1e-9 ? b : a))
    homes.get(best)!.push(w)
  }
  for (const own of homes.values()) own.sort((a, b) => a.node.index - b.node.index)
  return homes
}
const placeOf = (group: Node) => (group.implicit ? group.domain : group)
const single = (homes: Map<Item, Who[]>): Homes =>
  new Map(
    [...homes].map(([i, own]) => [i, own.map((w) => ({ node: w.node, name: w.node.short, who: [w] }))]),
  )
const grouped = (homes: Map<Item, Who[]>): Homes =>
  new Map(
    [...homes].map(([i, own]) => {
      const groups = [...new Set(own.map((w) => placeOf(w.node.group)))]
      const parties = groups.map((node) => {
        const mine = own.filter((w) => placeOf(w.node.group) === node)
        // The reader cannot count the owls when some have no room.
        return { node, name: node.short + (mine.length > mostOwls ? ', ' + mine.length : ''), who: mine }
      })
      return [i, parties]
    }),
  )

/** The sizes of the place for one fire. All fires have equal places. */
interface Plan {
  cols: number
  w: number
  h: number
  shift: number
  /** The most places in one row. */
  per: number
  /** The first row stands at the two sides of the fire. */
  beside: boolean
  /** The owls of one group stand in so many rows. */
  deep: number
  /** The size of the names. It is 0 when the names have no room, and then the tooltip gives them. */
  size: number
  lines: number
  /** The size of the name of the programme, and the height of its two lines. */
  title: number
  head: number
  flame: number
  pitch: number
  owl: number
  /** The height of a name and the space round it. */
  under: number
}

/** The number of places in each row round the fire. */
function rowsRound(count: number, per: number, beside: boolean) {
  const rows: number[] = beside ? [Math.min(count, 2)] : []
  let left = count - (rows[0] ?? 0)
  const more = Math.ceil(left / per)
  for (let i = 0; i < more; i++) {
    const k = Math.ceil(left / (more - i))
    rows.push(k)
    left -= k
  }
  return rows
}

const seatText = (width: number, size: number, lines: number) => ({
  width: width - 5,
  height: size * 1.1 * lines,
  max: size,
  min: size,
  weight: 600,
  lines,
})

/** Tell which part of the names is too long for a seat. The width of a text is in proportion to its size. */
function measureNames(c: Context, homes: Homes) {
  const wide = (t: string) => c.text.width(t, 100, 600) / 100
  const names = new Set([...homes.values()].flatMap((own) => own.map((p) => p.name)))
  const words = [...names].map((t) => t.split(/\s+/).map(wide))
  const space = wide('a a') - 2 * wide('a')
  return (width: number, size: number, lines: number) => {
    const most = width / size
    const long = words.filter((list) => {
      let row = 0,
        used = -space
      for (const w of list) {
        if (w > most) return true
        if (used + space + w > most) {
          row++
          used = -space
        }
        used += space + w
      }
      return row >= lines
    })
    return long.length / Math.max(1, names.size)
  }
}
type Cut = ReturnType<typeof measureNames>

const acrossOf = (own: number, deep: number) => Math.ceil(Math.min(own, mostOwls) / deep)

/** Try some numbers of columns and rows, and take the plan with large owls and complete names. */
function planFires(c: Context, homes: Homes, high: number, cut: Cut): Plan {
  const least = Math.max(9.5, c.text.floor)
  const cells = range(homes.size)
    .map((i) => {
      const cols = i + 1,
        rows = Math.ceil(homes.size / cols)
      const shift = rows > 1 ? 0.22 : 0
      return { cols, shift, w: c.width / (cols + shift), h: high / rows }
    })
    .sort((a, b) => Math.min(b.w / 1.18, b.h) - Math.min(a.w / 1.18, a.h))
    .slice(0, 3)
  const parties = [...homes.values()]
  const group = Math.max(1, ...parties.flatMap((own) => own.map((p) => p.who.length)))
  let best: Plan | undefined,
    score = -Infinity
  for (const cell of cells) {
    const title = clamp(cell.w / 17, 9.5, 17),
      head = title * 2.1 + 7
    const flame = clamp(cell.h * 0.2, 18, 96)
    for (const beside of [true, false])
      for (const per of [2, 3, 4, 5])
        for (const deep of group > 1 ? [1, 2] : [1]) {
          // The first row has the fire in its middle, so its two seats can be narrower than the others.
          const seat = Math.min(cell.w / per, beside ? (cell.w - flame * 0.85) / 2 : Infinity, 120)
          const rows = Math.max(...parties.map((own) => rowsRound(own.length, per, beside).length))
          // A group keeps some distance from the next one.
          const across = group > 1 ? (acrossOf(group, deep) * 1.08) / (1 - 15 / seat) : 1 / 0.42
          for (const lines of [0, 1, 2])
            for (const size of lines ? [15, 13.5, 12.5, 11.5, 11, 10.5, 10, 9.5, least] : [0]) {
              if (size && (size > cell.w / 17 || size < least)) continue
              const under = size ? size * 1.08 * lines + 6.5 : 9
              const room = beside
                ? (cell.h - head - flame - under - 6) / Math.max(1, rows - 1)
                : (cell.h - head - flame - 10) / rows
              const pitch = Math.min(under + (beside ? 46 : 32) * 1.24, room)
              const owl = Math.min(
                (pitch - under) / (1.24 * deep),
                seat / across,
                size ? (beside ? 46 : 28) : 22,
              )
              if (owl < (group > 1 ? 8 : 9)) continue
              const long = size ? cut(seat - 5, size, lines) : 0
              // A cut name is worse than no name.
              if (long > 0.03) continue
              const s =
                Math.min(owl, 24) / 24 +
                (size ? 1 + (Math.min(size, 12.5) / 12.5) * 2.6 : 0) -
                long * 4 -
                // Owls at the two sides of the fire look best.
                (beside ? 0 : 0.3)
              if (s > score) {
                score = s
                best = { ...cell, per, beside, deep, size, lines, title, head, flame, pitch, owl, under }
              }
            }
        }
  }
  const [cell] = cells
  // Without space, the owls stand close together.
  return (
    best ?? {
      ...cell,
      per: 5,
      beside: true,
      deep: 1,
      size: 0,
      lines: 0,
      title: 8,
      head: 20,
      flame: 16,
      pitch: Math.max(11, cell.h / 5),
      owl: 8,
      under: 6,
    }
  )
}

/** The part of the height that the forest may take at least and at most. */
function sharesOf(c: Context, dark: number) {
  const tall = c.width < c.height * 0.9
  const most = clamp(0.4 + 0.042 * Math.sqrt(dark), 0.44, tall ? 0.5 : 0.66)
  // In a low space, the eyes still need some room.
  return { most, least: Math.min(most, tall ? 0.3 : clamp(200 / c.height, 0.34, 0.5)) }
}

/** The line below the fires, when some programmes have no fire. */
export const footer = 22
/** So many programmes always get a fire. With more, only those that have room for names get one. */
const always = 12

/**
 * Choose what stands at the fires. Each owl has its name, if there is room. If not, the owls of one group
 * stand together and share the name of the group. With very many programmes, only those that change the
 * most capabilities get a fire.
 */
function choose(c: Context, items: readonly Item[], who: readonly Who[], dark: number) {
  const { most, least } = sharesOf(c, dark)
  const order = [...items].sort((a, b) => b.nodes.length - a.nodes.length || a.index - b.index)
  const tries = [items.length, 24, 18, 14, always].filter((n, i) => !i || n < items.length)
  for (const number of tries) {
    const some = new Set(order.slice(0, number))
    const own = homesOf(
      items.filter((i) => some.has(i)),
      who,
    )
    const below = number < items.length ? footer : 0
    for (const [homes, small] of [
      [single(own), 22],
      [grouped(own), 14],
    ] as const) {
      const cut = measureNames(c, homes)
      const at = (part: number) => planFires(c, homes, c.height * (1 - part) - below, cut)
      const full = at(least)
      if (!full.size) continue
      // The eyes are the answer, so the forest gets all the space that the fires do not need for their names.
      for (let part = most; part > least; part -= 0.02) {
        const p = at(part)
        if (p.size >= Math.min(11.5, full.size) && p.owl >= Math.min(small, full.owl) * 0.72)
          return { homes, part, cut }
      }
      return { homes, part: least, cut }
    }
  }
  const homes = single(homesOf(order.slice(0, Math.max(always, 16)), who))
  return { homes, part: most, cut: measureNames(c, homes) }
}

export function makeClearing(
  c: Context,
  items: readonly Item[],
  who: readonly Who[],
  dark: number,
  timeText: (i: Item) => string,
): Clearing {
  // Without a fire, the forest has all of the space.
  if (!items.length) return { high: Math.round(c.height * 0.94), fires: [], others: [] }
  const { homes, part, cut } = choose(c, items, who, dark)
  const high = Math.round(c.height * part)
  const others = items.filter((i) => !homes.has(i))
  const top = high + 4
  const plan = planFires(c, homes, c.height - top - (others.length ? footer : 0), cut)
  const { cols, per, beside, pitch, flame, size, title } = plan
  const shown = [...homes.keys()].sort(
    (a, b) => (a.start ?? 0) - (b.start ?? 0) || (a.end ?? 0) - (b.end ?? 0) || a.index - b.index,
  )
  const most = Math.max(...shown.map((i) => i.nodes.length))
  const fires = shown.map((item, i): Fire => {
    const row = Math.floor(i / cols)
    const inRow = Math.min(cols, shown.length - row * cols)
    const side = (c.width - (inRow + plan.shift) * plan.w) / 2
    const x = side + (i - row * cols + 0.5 + (row % 2 ? plan.shift : 0)) * plan.w
    const own = homes.get(item)!
    const rows = rowsRound(own.length, per, beside)
    const used = plan.head + flame + (beside ? (rows.length - 1) * pitch + plan.under : rows.length * pitch)
    const y0 = top + row * plan.h + Math.max(0, plan.h - used) * 0.36
    const y = y0 + plan.head + flame
    const seats: Seat[] = [],
      signs: Sign[] = []
    let next = 0
    rows.forEach((m, k) => {
      const r = beside ? k : k + 1
      const gap = r ? 0 : flame * 0.85
      const wide = plan.w / per
      const step = Math.min(m < per ? wide * 1.22 : wide, (plan.w - gap) / m, 150)
      for (let j = 0; j < m; j++) {
        const u = j - (m - 1) / 2
        const party = own[next++]
        const px = x + u * step + Math.sign(u) * (gap / 2),
          // The rows bend round the fire.
          py = y + r * pitch - (beside ? 0 : plan.under) - (r ? Math.abs(u) ** 1.6 * pitch * 0.04 : 0)
        const name = size ? c.text.place(party.name, seatText(step, size, plan.lines)) : undefined
        if (party.who.length === 1 && party.who[0].node === party.node)
          seats.push({ who: party.who[0], x: px, y: py, name })
        else {
          const all = party.who.slice(0, mostOwls)
          const across = acrossOf(all.length, Math.min(plan.deep, all.length > 4 ? 2 : 1))
          // The upper row can be shorter.
          const empty = Math.ceil(all.length / across) * across - all.length
          all.forEach((who, k) => {
            const q = k + (k < across - empty ? 0 : empty)
            const line = Math.floor(q / across)
            const inLine = line ? across : across - empty
            seats.push({
              who,
              x: px + ((q % across) - (inLine - 1) / 2) * plan.owl * 1.08,
              y: py - (Math.ceil(all.length / across) - 1 - line) * plan.owl * 1.2,
            })
          })
          if (name) signs.push({ node: party.node, x: px, y: py, name })
        }
      }
    })
    const part = Math.sqrt(item.nodes.length / most)
    return {
      item,
      x,
      y,
      rx: Math.min(plan.w * 0.6, 360) * part,
      ry: Math.min(plan.h * 0.5, 230) * part,
      flame: flame * (0.55 + 0.45 * part),
      owl: plan.owl,
      title: c.text.place(item.name, {
        width: plan.w * 0.94,
        height: title * 1.2,
        max: title,
        min: 8.5,
        weight: 700,
        lines: 1,
      }),
      time: timeText(item),
      top: y0,
      seats,
      signs,
    }
  })
  return { high, fires, others }
}
