import type { Item, ItemSet, Node } from '../model/types.js'
import { mix } from '../scene/color.js'
import { circle, g, h, n, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { clamp, overlap, random, range, sum } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import type { Fitted } from '../scene/text.js'
import { alive } from './alive.js'
import { breast, campfire, eyes as look, night, owl, spark, spruce, wings } from './eyes-art.js'
import type { FireState } from './eyes-art.js'
import { halo } from './parts.js'
import { count, decimal, defineView, list } from './view.js'
import type { Context, Data } from './view.js'

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const long = [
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
const monthAt = (t: number, names = months) => names[((t % 12) + 12) % 12] + ' ' + Math.floor(t / 12)

const firesOf = (set: ItemSet) => set.items.filter((i) => i.nodes.length)

/** The first and the last month of the programmes, or undefined when they have no time. */
function timeOf(set: ItemSet): Point | undefined {
  const timed = firesOf(set).filter((i) => i.start !== undefined && i.end !== undefined)
  if (!timed.length) return undefined
  return [
    Math.floor(Math.min(...timed.map((i) => i.start!))),
    Math.floor(Math.max(...timed.map((i) => i.end!))),
  ]
}

const stateOf = (item: Item, at: number | undefined): FireState =>
  at === undefined || item.start === undefined || item.end === undefined
    ? 'burns'
    : item.start >= at + 1
      ? 'cold'
      : item.end < at
        ? 'out'
        : 'burns'

/** A capability, its programmes, and what it needs: the gap, multiplied by the importance. */
interface Who {
  node: Node
  fires: Item[]
  gap: number | undefined
  need: number
}

function readWho(c: Data): Who[] {
  const maturity = c.measure('maturity'),
    target = c.measure('target'),
    importance = c.maybe('importance')
  const items = firesOf(c.set('programmes')!)
  return c.atlas.leaves.map((node) => {
    const a = maturity.of(node),
      b = target.of(node)
    const gap = a === undefined || b === undefined ? undefined : Math.max(0, b - a)
    return {
      node,
      fires: items.filter((i) => i.nodes.includes(node)),
      gap,
      need: (gap ?? 0) * (importance ? (importance.of(node) ?? 0) : 1),
    }
  })
}

/**
 * Give each capability one fire. The fires get the capabilities in proportion to their number, so
 * that a fire with many capabilities also has many owls round it.
 */
function homesOf(items: readonly Item[], who: readonly Who[]) {
  const homes = new Map<Item, Who[]>(items.map((i) => [i, []]))
  const order = who.filter((w) => w.fires.length).sort((a, b) => a.fires.length - b.fires.length)
  for (const w of order) {
    const part = (i: Item) => homes.get(i)!.length / i.nodes.length
    const best = w.fires.reduce((a, b) => (part(b) < part(a) - 1e-9 ? b : a))
    homes.get(best)!.push(w)
  }
  for (const own of homes.values()) own.sort((a, b) => a.node.index - b.node.index)
  return homes
}

// The clearing ----------------------------------------------------------------------------------

interface Seat {
  who: Who
  x: number
  y: number
  name?: Fitted
}
interface Fire {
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
}

/** Put the owls in rows round the fire. The first row has the fire in its middle. */
function rowsRound(count: number, most: number) {
  const rows: number[] = [Math.min(count, 2)]
  let left = count - rows[0]
  const more = Math.ceil(left / most)
  for (let i = 0; i < more; i++) {
    const k = Math.ceil(left / (more - i))
    rows.push(k)
    left -= k
  }
  return rows
}

/** The sizes of the place for one fire. All fires have equal places. */
interface Plan {
  cols: number
  w: number
  h: number
  shift: number
  /** The most owls in one row. */
  per: number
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

const seatText = (width: number, size: number, lines: number) => ({
  width: width - 5,
  height: size * 1.1 * lines,
  max: size,
  min: size,
  weight: 600,
  lines,
})

/** Tell which part of the names is too long for a seat. The width of a text is in proportion to its size. */
function measureNames(c: Context, names: readonly string[]) {
  const wide = (t: string) => c.text.width(t, 100, 600) / 100
  const words = names.map((t) => t.split(/\s+/).map(wide))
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
    return long.length / Math.max(1, names.length)
  }
}

type Cut = ReturnType<typeof measureNames>

/** Try some numbers of columns and rows, and take the plan with large owls and complete names. */
function planFires(c: Context, homes: Map<Item, Who[]>, high: number, cut: Cut): Plan {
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
  let best: Plan | undefined,
    score = -Infinity
  for (const cell of cells) {
    const title = clamp(cell.w / 17, 9.5, 17),
      head = title * 2.1 + 7
    const flame = clamp(cell.h * 0.2, 18, 96)
    for (const per of [2, 3, 4, 5]) {
      // The first row has the fire in its middle, so its two seats can be narrower than the others.
      const seat = Math.min(cell.w / per, (cell.w - flame * 0.85) / 2, 120)
      const deep = Math.max(...[...homes.values()].map((own) => rowsRound(own.length, per).length))
      for (const lines of [0, 1, 2])
        for (const size of lines ? [15, 13.5, 12.5, 11.5, 11, 10.5, 10, 9.5, least] : [0]) {
          if (size && (size > cell.w / 17 || size < least)) continue
          const under = size ? size * 1.08 * lines + 6.5 : 9
          const room = (cell.h - head - flame - under - 6) / Math.max(1, deep - 1)
          const pitch = Math.min(under + 46 * 1.24, room)
          const owl = Math.min((pitch - under) / 1.24, seat * 0.42, size ? 46 : 22)
          if (owl < 9) continue
          const long = size ? cut(seat - 5, size, lines) : 0
          // A cut name is worse than no name.
          if (long > 0.03) continue
          const s = Math.min(owl, 24) / 24 + (size ? 1 + (Math.min(size, 12.5) / 12.5) * 2.6 : 0) - long * 4
          if (s > score) {
            score = s
            best = { ...cell, per, size, lines, title, head, flame, pitch, owl, under }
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

/**
 * The height of the forest. The eyes are the answer, so the forest gets all the space that the fires do
 * not need for their names.
 */
function shareOf(c: Context, homes: Map<Item, Who[]>, dark: number, cut: Cut) {
  const tall = c.width < c.height * 0.9
  const most = clamp(0.4 + 0.042 * Math.sqrt(dark), 0.44, tall ? 0.5 : 0.58),
    least = Math.min(most, tall ? 0.3 : 0.34)
  const at = (part: number) => planFires(c, homes, c.height * (1 - part), cut)
  const full = at(least)
  if (!homes.size || !full.size) return most
  for (let part = most; part > least; part -= 0.02) {
    const p = at(part)
    if (p.size >= Math.min(11.5, full.size) && p.owl >= Math.min(22, full.owl) * 0.72) return part
  }
  return least
}

function clearing(c: Context, homes: Map<Item, Who[]>, top: number, dated: boolean, cut: Cut): Fire[] {
  const items = [...homes.keys()].sort(
    (a, b) => (a.start ?? 0) - (b.start ?? 0) || (a.end ?? 0) - (b.end ?? 0) || a.index - b.index,
  )
  if (!items.length) return []
  const plan = planFires(c, homes, c.height - top, cut)
  const { cols, per, pitch, flame, size, title } = plan
  const most = Math.max(...items.map((i) => i.nodes.length))
  return items.map((item, i) => {
    const row = Math.floor(i / cols)
    const inRow = Math.min(cols, items.length - row * cols)
    const side = (c.width - (inRow + plan.shift) * plan.w) / 2
    const x = side + (i - row * cols + 0.5 + (row % 2 ? plan.shift : 0)) * plan.w
    const own = homes.get(item)!
    const rows = rowsRound(own.length, per)
    const used = plan.head + flame + (rows.length - 1) * pitch + plan.under
    const y0 = top + row * plan.h + Math.max(0, plan.h - used) * 0.36
    const y = y0 + plan.head + flame
    const seats: Seat[] = []
    rows.forEach((m, r) => {
      const gap = r ? 0 : flame * 0.85
      const wide = plan.w / per
      const step = Math.min(m < per ? wide * 1.22 : wide, (plan.w - gap) / m, 150)
      for (let j = 0; j < m; j++) {
        const u = j - (m - 1) / 2
        const who = own[seats.length]
        seats.push({
          who,
          x: x + u * step + Math.sign(u) * (gap / 2),
          // The rows bend round the fire.
          y: y + r * pitch - (r ? Math.abs(u) ** 1.6 * pitch * 0.04 : 0),
          name: size ? c.text.place(who.node.short, seatText(step, size, plan.lines)) : undefined,
        })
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
      time:
        dated && item.start !== undefined && item.end !== undefined
          ? monthAt(Math.floor(item.start)) + ' to ' + monthAt(Math.floor(item.end))
          : '',
      top: y0,
      seats,
    }
  })
}

/** Quiet spruces where no fire gives light, so that the forest goes on round the fires. */
function thicket(c: Context, fires: readonly Fire[], top: number) {
  const next = random('thicket')
  const out: { x: number; y: number; w: number }[] = []
  for (let t = 0; t < 420 && out.length < 60; t++) {
    const x = -40 + next() * (c.width + 80),
      w = 26 + next() * 34,
      y = top + 60 + next() * (c.height - top - 40)
    const high = w * 1.7
    const free = fires.every((f) => {
      const light = [0, 0.5, 1].some(
        (q) =>
          ((x - f.x) / (f.rx + w * 0.6)) ** 2 + ((y - q * high - f.y - f.ry * 0.4) / (f.ry + 8)) ** 2 < 1,
      )
      const label = Math.abs(x - f.x) < f.title.width / 2 + w && y > f.top - 4 && y - high < f.y
      const seat = f.seats.some(
        (s) => Math.abs(s.x - x) < w * 0.6 + 34 && y > s.y - 40 && y - high < s.y + 34,
      )
      return !light && !label && !seat
    })
    const far = out.every((o) => Math.hypot(o.x - x, (o.y - y) * 1.6) > (o.w + w) * 0.62)
    if (free && far && y - high > top) out.push({ x, y, w })
  }
  return out
    .sort((a, b) => a.y - b.y)
    .map((o, i) => path(spruce(o.x, o.y, o.w, o.w * 1.7, 5, next), { fill: i % 3 ? '#0D2630' : '#0B202A' }))
}

// The forest ------------------------------------------------------------------------------------

interface Trunk {
  x: number
  w: number
}
interface Perch {
  who: Who
  x: number
  y: number
  w: number
  box: Box
  name?: Fitted
  note?: string
  /** The tree that holds the branch. Without it, the owl sits on the ground or far away. */
  trunk?: Trunk
}
interface Forest {
  ground: number
  moon: { x: number; y: number; r: number }
  trunks: Trunk[]
  perches: Perch[]
  trees: Perch[]
}

function plantForest(c: Context, dark: readonly Who[], calm: readonly Who[], high: number): Forest {
  const W = c.width
  const next = random('forest')
  const moonR = clamp(Math.min(high * 0.2, W * 0.07), 34, 78)
  const moon = { x: W * 0.86, y: moonR + high * 0.05, r: moonR }
  const sky: Box = { x: moon.x - moonR - 10, y: 0, width: 2 * moonR + 20, height: moon.y + moonR + 8 }
  const ground = high - 44
  const number = Math.max(4, Math.round(W / 128))
  const trunks = range(number)
    .map((i) => ({
      x: ((i + 0.5 + (next() - 0.5) * 0.62) / number) * W,
      w: clamp(W / 52, 12, 30) * (0.72 + next() * 0.6),
    }))
    .filter((t) => Math.abs(t.x - moon.x) > moonR + t.w + 6)
  const most = Math.max(...dark.map((w) => w.need), 1e-9)
  const order = [...dark].sort((a, b) => b.need - a.need || a.node.index - b.node.index)
  const named = Math.max(6, Math.floor((W * high) / 19500))

  const attempt = (scale: number, shown: number): Perch[] | undefined => {
    const r = random('perch' + order.length)
    const done: Perch[] = []
    const busy: Box[] = [sky]
    for (const [rank, who] of order.entries()) {
      const w = Math.max(7, scale * Math.sqrt(who.need / most))
      const tall = w * 1.24
      const size = clamp(9.5 + w / 13, 11, 18)
      const name =
        rank < shown
          ? c.text.place(who.node.short, {
              width: Math.max(w * 1.15, 96),
              height: size * 2.3,
              max: size,
              min: 10,
              weight: 700,
              lines: 2,
            })
          : undefined
      const note = name && w > 44 ? noteOf(c, who) : undefined
      const wide = Math.max(w, name?.width ?? 0, note ? c.text.width(note, 11.5, 500) : 0) + 8
      const below = name ? name.height + (note ? 14 : 0) + 9 : 2
      let best: Perch | undefined,
        score = -Infinity
      for (let t = 0; t < (name ? 240 : 60); t++) {
        const x = wide / 2 + r() * (W - wide)
        const low = name ? t % 4 === 0 : false
        const y = low ? ground + r() * 5 : tall + 8 + r() * Math.max(1, ground - tall - below - 14)
        const box = { x: x - wide / 2, y: y - tall - 3, width: wide, height: tall + below + 3 }
        if (box.y + box.height > high + 2) continue
        const trunk =
          name && !low
            ? trunks.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a), trunks[0])
            : undefined
        if (trunk && Math.abs(trunk.x - x) > w * 0.5 + 95) continue
        const arm = trunk && branchBox(trunk, x, y, w)
        if (busy.some((b) => overlap(box, b, 5) || (arm && overlap(arm, b, 1)))) continue
        // Far from all others is good. The large owls also want the middle.
        const free = Math.min(130, ...done.map((d) => apart(box, d.box)))
        const middle = Math.abs(x - W * 0.45) / W
        const s = free - middle * 150 * (w / scale) ** 3 - (low ? 6 : 0)
        if (s > score) {
          score = s
          best = { who, x, y, w, box, name, note, trunk }
        }
      }
      if (!best) return undefined
      done.push(best)
      busy.push(best.box)
      if (best.trunk) busy.push(branchBox(best.trunk, best.x, best.y, w))
    }
    return done
  }

  let perches: Perch[] = []
  const crowd = Math.sqrt(sum(dark.map((w) => w.need / most)) || 1)
  let scale = Math.min(high * 0.4, W * 0.15, (0.7 * Math.sqrt(W * high)) / crowd)
  for (let t = 0; t < 24; t++, scale *= 0.93) {
    const found = attempt(scale, Math.round(named * 0.985 ** t))
    if (found) {
      perches = found
      break
    }
  }
  const busy = [...perches.map((p) => p.box)]
  const trees: Perch[] = []
  /** Find a free place on the ground for a tree. */
  const plant = (who: Who, w: number, name?: Fitted) => {
    const wide = Math.max(w, name?.width ?? 0) + 6
    for (let t = 0; t < 160; t++) {
      const x = wide / 2 + next() * (W - wide),
        y = ground + 2 + next() * (name ? 6 : 34)
      const box = {
        x: x - wide / 2,
        y: y - w * 1.5,
        width: wide,
        height: w * 1.5 + (name ? name.height + 6 : 2),
      }
      if (busy.some((b) => overlap(box, b, name ? 4 : 1))) continue
      busy.push(box)
      trees.push({ who, x, y, w, box, name })
      return true
    }
    return false
  }
  const w = clamp(high * 0.085, 14, 30)
  for (const who of calm) {
    const name =
      calm.length <= 14
        ? c.text.place(who.node.short, { width: 92, height: 26, max: 11.5, min: 10, weight: 500, lines: 2 })
        : undefined
    // Without room, the tree loses its name, and then it becomes smaller.
    if (!(name && plant(who, w, name)) && !plant(who, w)) plant(who, w * 0.6)
  }
  return { ground, moon, trunks, perches, trees }
}

const apart = (a: Box, b: Box) =>
  Math.hypot(
    Math.max(0, a.x - b.x - b.width, b.x - a.x - a.width),
    Math.max(0, a.y - b.y - b.height, b.y - a.y - a.height),
  )

/** The branch goes from its tree to a point behind the owl. */
const branchEnd = (t: Trunk, x: number, w: number) => x + (x < t.x ? -1 : 1) * w * 0.62
const branchBox = (t: Trunk, x: number, y: number, w: number): Box => {
  const end = branchEnd(t, x, w)
  return { x: Math.min(t.x, end), y: y - 3, width: Math.abs(end - t.x), height: 9 }
}

/** The size of a gap. The difference between two values in per cent is a number of points. */
function sizeText(c: Context, gap: number) {
  const { unit } = c.measure('target')
  return unit === '%' ? count(gap, 'point') : decimal(gap) + (unit && ' ' + unit)
}

function noteOf(c: Context, { node, gap }: Who) {
  const importance = c.maybe('importance')
  const parts = ['Gap ' + sizeText(c, gap!)]
  if (importance) parts.push('importance ' + importance.text(importance.of(node)))
  return parts.join(', ')
}

/** A row of trees in one flat tone. The trees are lower in front of the moon. */
function treeLine(
  c: Context,
  f: Forest,
  seed: string,
  o: { high: number; step: number; wide: number; tiers: number; fill: string },
) {
  const next = random(seed)
  let d = ''
  for (let x = -90; x < c.width + 90; x += o.step * (0.6 + next() * 0.8)) {
    const near = clamp(1 - Math.abs(x - f.moon.x) / (f.moon.r * 2.4), 0, 1)
    const roof = f.ground - f.moon.y - f.moon.r - 6
    const tall = o.high * (0.62 + next() * 0.5)
    const high = near > 0 ? Math.min(tall, roof + (1 - near) * f.moon.r * 2) : tall
    d += spruce(
      x,
      f.ground + 14,
      o.wide * (0.75 + next() * 0.5) * (0.6 + 0.4 * (high / tall)),
      high,
      o.tiers,
      next,
    )
  }
  return path(d, { fill: o.fill })
}

/** The ground of the forest, with grass. */
function meadow(c: Context, f: Forest) {
  const next = random('grass')
  let d = 'M-90 ' + n(c.height + 90) + 'L-90 ' + n(f.ground + 4)
  for (let x = -90; x < c.width + 90; x += 5 + next() * 9) {
    const y = f.ground + 3 + 4 * Math.sin(x / 130) + 2 * Math.sin(x / 47)
    d +=
      next() < 0.6
        ? 'L' + n(x) + ' ' + n(y)
        : 'L' +
          n(x) +
          ' ' +
          n(y) +
          'L' +
          n(x + 3) +
          ' ' +
          n(y - 5 - next() * 7) +
          'L' +
          n(x + 5) +
          ' ' +
          n(y)
  }
  return path(d + 'L' + n(c.width + 90) + ' ' + n(c.height + 90) + 'Z', { fill: c.ground })
}

export const eyes = defineView({
  id: 'eyes',
  title: 'Eyes in the dark',
  question: 'Which gaps does nobody work on?',
  family: 'change',
  limit: 130,
  guide:
    'Each fire is a programme. The owls round it are the capabilities that it changes. The eyes in the dark are gaps without a programme. Large eyes show a large gap in an important capability.',
  aspect: 1.6,
  ground: () => night.ground,
  channels: [
    {
      key: 'programmes',
      label: 'Fires',
      kind: 'set',
      roles: ['programmes'],
      hint: 'Add a set of change programmes with the role "programmes". Give each one a start, an end and the capabilities that it changes.',
    },
    {
      key: 'maturity',
      label: 'Maturity',
      kind: 'measure',
      roles: ['maturity'],
      hint: 'Add a maturity for each capability.',
    },
    {
      key: 'target',
      label: 'Target',
      kind: 'measure',
      roles: ['target'],
      hint: 'Add a target for each capability, on the same scale as the maturity.',
    },
    {
      key: 'importance',
      label: 'Importance',
      kind: 'measure',
      roles: ['importance'],
      optional: true,
      hint: 'Add an importance, so that the eyes of an important capability are larger.',
    },
  ],
  params: (data) => {
    const set = data.set('programmes')
    const time = set && set.dated && timeOf(set)
    return time
      ? [
          {
            key: 'month',
            label: 'Time of the plan',
            type: 'range',
            min: 0,
            max: time[1] - time[0] + 1,
            step: 1,
            default: 0,
            // The first position shows all programmes together. Then one month comes after the other.
            labels: ['All months', ...range(time[1] - time[0] + 1).map((i) => monthAt(time[0] + i, long))],
          },
        ]
      : []
  },
  draw(c) {
    const set = c.set('programmes')!
    const items = firesOf(set)
    const time = set.dated ? timeOf(set) : undefined
    const step = c.range('month')
    const now = time && step > 0 ? time[0] + step - 1 : undefined
    const who = readWho(c)
    const dark = who.filter((w) => !w.fires.length && w.gap)
    const calm = who.filter((w) => !w.fires.length && !w.gap)
    const lit = who.filter((w) => w.fires.length)
    const homes = homesOf(items, who)
    const { high, forest, fires } = c.keep('forest', () => {
      const cut = measureNames(
        c,
        lit.map((w) => w.node.short),
      )
      const high = Math.round(c.height * shareOf(c, homes, dark.length, cut))
      return {
        high,
        forest: plantForest(c, dark, calm, high),
        fires: clearing(c, homes, high + 4, set.dated, cut),
      }
    })
    const waits = lit.filter(
      (w) =>
        w.gap &&
        now !== undefined &&
        w.fires.every((i) => stateOf(i, now) !== 'burns') &&
        w.fires.some((i) => stateOf(i, now) === 'cold'),
    )

    drawForest(c, forest)
    drawMoon(c, forest, dark.length, waits.length, now)
    drawPerches(c, forest)
    c.add(c.keep('thicket' + high, () => thicket(c, fires, high)))
    drawFires(c, fires, now)

    for (const w of who) notes(c, w, now)
    c.legends.push(...legend(c, calm))
    if (c.atlas.domains.length <= 12) c.domainLegend()
    tell(c, { items, dark, calm, lit, waits, now })
    c.description =
      'A forest at night with ' +
      count(items.length, 'camp fire') +
      '. ' +
      count(dark.length, 'pair') +
      ' of eyes in the dark ' +
      (dark.length === 1 ? 'shows a gap' : 'show gaps') +
      ' without a programme.'
  },
})

function drawForest(c: Context, f: Forest) {
  const id = c.uid + '-mist'
  c.defs.push(
    h(
      'linearGradient',
      { id, x1: 0, y1: 0, x2: 0, y2: 1 },
      night.mist.map((color, i) => h('stop', { offset: [0, 0.3, 0.72, 1][i], 'stop-color': color })),
    ),
  )
  // The trunks go up into the dark. The top has the colour of the ground, so that no edge shows.
  const bark = c.uid + '-bark'
  c.defs.push(
    h(
      'linearGradient',
      { id: bark, x1: 0, y1: 0, x2: 0, y2: n(f.ground * 0.4), gradientUnits: 'userSpaceOnUse' },
      h('stop', { offset: 0, 'stop-color': night.ground }),
      h('stop', { offset: 1, 'stop-color': night.trunk }),
    ),
  )
  const { x, y, r } = f.moon
  const next = random('twigs')
  c.add(
    rect(-90, 0, c.width + 180, f.ground + 16, { fill: 'url(#' + id + ')' }),
    circle(x, y, r * 1.55, { fill: night.moon, 'fill-opacity': 0.05 }),
    circle(x, y, r * 1.26, { fill: night.moon, 'fill-opacity': 0.07 }),
    treeLine(c, f, 'far', { high: f.ground * 0.66, step: 26, wide: 52, tiers: 7, fill: night.far }),
    treeLine(c, f, 'mid', { high: f.ground * 0.5, step: 47, wide: 74, tiers: 7, fill: night.mid }),
    // Tall trunks that go up into the dark.
    f.trunks.map((t) => {
      const lean = (next() - 0.5) * 14
      const twigs = [0.22, 0.5, 0.78].map((q) => {
        const yy = f.ground * (q + next() * 0.1)
        const s = next() < 0.5 ? -1 : 1
        const w = t.w * 0.5
        return (
          'M' +
          n(t.x + s * w * 0.6) +
          ' ' +
          n(yy) +
          'L' +
          n(t.x + s * (w + 13 + next() * 14)) +
          ' ' +
          n(yy - 9 - next() * 6) +
          'L' +
          n(t.x + s * w * 0.6) +
          ' ' +
          n(yy + 5) +
          'Z'
        )
      })
      return path(
        'M' +
          n(t.x - t.w * 0.72) +
          ' ' +
          n(f.ground + 16) +
          'Q' +
          n(t.x - t.w * 0.46) +
          ' ' +
          n(f.ground - 20) +
          ' ' +
          n(t.x - t.w * 0.44 + lean * 0.3) +
          ' ' +
          n(f.ground * 0.6) +
          'L' +
          n(t.x - t.w * 0.34 + lean) +
          ' 0L' +
          n(t.x + t.w * 0.34 + lean) +
          ' 0' +
          'L' +
          n(t.x + t.w * 0.44 + lean * 0.3) +
          ' ' +
          n(f.ground * 0.6) +
          'Q' +
          n(t.x + t.w * 0.46) +
          ' ' +
          n(f.ground - 20) +
          ' ' +
          n(t.x + t.w * 0.72) +
          ' ' +
          n(f.ground + 16) +
          'Z' +
          twigs.join(''),
        { fill: 'url(#' + bark + ')' },
      )
    }),
    treeLine(c, f, 'near', { high: f.ground * 0.2, step: 74, wide: 58, tiers: 5, fill: night.near }),
    meadow(c, f),
  )
}

/** The moon carries the answer: the number of gaps that nobody works on. */
function drawMoon(c: Context, f: Forest, dark: number, waits: number, now: number | undefined) {
  const { x, y, r } = f.moon
  const ink = '#1B2A30'
  const small = clamp(r * 0.19, 8.5, 14)
  const rows = c.text.wrap(dark === 1 ? 'gap in the dark' : 'gaps in the dark', small, r * 1.5, 600)
  c.add(
    circle(x, y, r, { fill: night.moon }),
    circle(x - r * 0.74, y - r * 0.22, r * 0.1, { fill: night.spot }),
    circle(x + r * 0.66, y - r * 0.42, r * 0.13, { fill: night.spot }),
    circle(x + r * 0.62, y + r * 0.6, r * 0.09, { fill: night.spot }),
    now !== undefined &&
      c.label(x, y - r * 0.52, monthAt(now), small, {
        'text-anchor': 'middle',
        'font-weight': 700,
        fill: ink,
      }),
    c.label(x, y + r * 0.17, String(dark), r * 0.78, {
      'text-anchor': 'middle',
      'font-weight': 700,
      'letter-spacing': '-0.02em',
      fill: ink,
    }),
    c.lines(x, y + r * 0.42, rows, small, small * 1.1, {
      'text-anchor': 'middle',
      'font-weight': 600,
      fill: ink,
    }),
    waits > 0 &&
      c.label(x, y + r * 0.76, 'and ' + waits + (waits === 1 ? ' waits' : ' wait'), small, {
        'text-anchor': 'middle',
        'font-weight': 600,
        fill: '#5A5338',
      }),
  )
}

const dim = (c: Context, node: Node, amount: number) => mix(bright(c, node), '#0B212B', amount)
/** The light theme has strong colours for a white ground. They need more light at night. */
const bright = (c: Context, node: Node) => (c.theme.dark ? c.color(node) : c.shade(c.color(node), 0.2))

function drawPerches(c: Context, f: Forest) {
  const next = random('blink')
  const arms = f.perches.flatMap((p) => {
    if (!p.trunk) return []
    const end = branchEnd(p.trunk, p.x, p.w)
    const s = Math.sign(end - p.trunk.x)
    const thick = clamp(p.w * 0.09, 4, 9)
    const y = p.y
    return path(
      'M' +
        n(p.trunk.x) +
        ' ' +
        n(y + thick * 1.5) +
        'Q' +
        n((p.trunk.x + end) / 2) +
        ' ' +
        n(y - thick * 0.2) +
        ' ' +
        n(end) +
        ' ' +
        n(y - 1) +
        'L' +
        n(end + s * 9) +
        ' ' +
        n(y - 7) +
        'L' +
        n(end + s * 2) +
        ' ' +
        n(y + 2) +
        'Q' +
        n((p.trunk.x + end) / 2) +
        ' ' +
        n(y + thick) +
        ' ' +
        n(p.trunk.x) +
        ' ' +
        n(y + thick * 3.2) +
        'Z',
      { fill: night.trunk },
    )
  })
  c.add(
    arms,
    f.trees.map(({ who, x, y, w, box, name }) =>
      c.cap(
        who.node,
        box,
        {},
        path(spruce(x, y, w, w * 1.5, 4, random(who.node.id)), {
          fill: who.gap === undefined ? night.ground : mix(bright(c, who.node), '#143540', 0.72),
          stroke: who.gap === undefined ? night.quiet : null,
          'stroke-dasharray': who.gap === undefined ? '3 2.5' : null,
        }),
        name && nameBelow(c, x, y, name, { fill: night.quiet, 'font-weight': 500 }),
      ),
    ),
    f.perches.map(({ who, x, y, w, box, name, note }) =>
      c.cap(
        who.node,
        box,
        {},
        path(owl(x, y, w), { fill: dim(c, who.node, 0.74), 'data-mark': 1 }),
        w > 34 &&
          path(breast(x, y, w), {
            fill: 'none',
            stroke: dim(c, who.node, 0.58),
            'stroke-width': n(w * 0.02),
            'stroke-linecap': 'round',
          }),
        look(x, y, w, { time: 4.5 + next() * 6, delay: next() * 9 }),
        name &&
          nameBelow(c, x, y + 2, name, { fill: '#F2EAD3', 'font-weight': 700, ...halo('#0A1E27', 3.4) }),
        name &&
          note &&
          c.label(x, y + 6 + name.height + 11, note, 11.5, {
            'text-anchor': 'middle',
            fill: '#BCD0D6',
            ...halo('#0A1E27', 3.4),
          }),
      ),
    ),
  )
}

const nameBelow = (c: Context, x: number, y: number, name: Fitted, attrs: Mark['attrs']) =>
  c.lines(x, y + 4 + name.size, name.lines, name.size, name.leading, { 'text-anchor': 'middle', ...attrs })

function drawFires(c: Context, fires: readonly Fire[], now: number | undefined) {
  const state = new Map(fires.map((f) => [f.item, stateOf(f.item, now)]))
  const burning = fires.filter((f) => state.get(f.item) === 'burns')
  // All pools of one tone together, so that the light of two fires becomes one.
  for (const [size, tone] of [
    [1, night.light[0]],
    [0.8, night.light[1]],
    [0.56, night.light[2]],
    [0.3, night.light[3]],
  ] as const)
    c.add(
      burning.map((f) =>
        h('ellipse', {
          cx: f.x,
          cy: f.y + f.ry * 0.4 * size,
          rx: f.rx * size,
          ry: f.ry * size,
          fill: tone,
        }),
      ),
    )
  c.add(
    fires.map((f, i) => {
      const s = state.get(f.item)!
      const fill = s === 'burns' ? night.cream : night.quiet
      const word =
        s === 'cold' ? 'Starts ' + monthAt(Math.floor(f.item.start!)) : s === 'out' ? 'Finished' : f.time
      return g(
        { 'data-item': c.set('programmes')!.id + '/' + f.item.id },
        campfire(f.x, f.y - 2, f.flame, s, i),
        c.label(f.x, f.top + f.title.size * 0.95, f.title.lines[0], f.title.size, {
          'text-anchor': 'middle',
          'font-weight': 700,
          fill,
          ...halo(c.ground, 3),
        }),
        word &&
          c.label(
            f.x,
            f.top + f.title.size * 0.95 + f.title.size * 1.02,
            word,
            Math.max(7.4, f.title.size * 0.8),
            {
              'text-anchor': 'middle',
              fill: night.quiet,
              ...halo(c.ground, 3),
            },
          ),
      )
    }),
    fires.flatMap((f) => f.seats.map((seat) => drawSeat(c, f, seat, now))),
  )
}

/** An owl at its fire. In the light it looks at the fire. In the dark it waits, with small eyes. */
function drawSeat(c: Context, f: Fire, { who, x, y, name }: Seat, now: number | undefined) {
  const w = f.owl
  const states = who.fires.map((i) => stateOf(i, now))
  const light = states.filter((s) => s === 'burns').length
  const waits = !light && states.includes('cold')
  const home = stateOf(f.item, now) === 'burns'
  const more = Math.min(4, home ? light - 1 : light)
  const hue = bright(c, who.node)
  const tall = w * 1.24
  const tiny = clamp(w * 0.3, 4, 10)
  return c.cap(
    who.node,
    { x: x - w / 2, y: y - tall, width: w, height: tall + (name ? name.height + 4 : 0) },
    {},
    path(owl(x, y, w), {
      fill: light ? hue : dim(c, who.node, 0.62),
      stroke: light ? '#2A1A0C' : null,
      'stroke-width': 0.8,
      'data-mark': 1,
    }),
    light > 0
      ? path(wings(x, y, w), { fill: mix(hue, '#1A1008', 0.32) })
      : waits &&
          !!who.gap &&
          look(x, y, w * 0.8, { time: 6 + (who.node.index % 7) * 0.6, delay: who.node.index * 0.7 }),
    range(more).map((k) =>
      path(spark(x + w / 2 + tiny * 0.55, y - 1 - k * tiny * 1.12, tiny), { fill: '#FFC04D' }),
    ),
    name &&
      nameBelow(c, x, y - 1, name, {
        fill: light ? night.cream : night.quiet,
        'font-weight': 600,
        ...halo(light ? '#1C1711' : c.ground, 2.6),
      }),
  )
}

/** Tell the tooltip what the picture shows: the size of the gap, and who works on it. */
function notes(c: Context, { node, gap, fires }: Who, now: number | undefined) {
  if (gap !== undefined) c.note(node, 'Gap', sizeText(c, gap))
  const at = (state: FireState) => fires.filter((i) => stateOf(i, now) === state)
  const next = Math.min(...at('cold').map((i) => Math.floor(i.start!)))
  c.note(
    node,
    'Work',
    !fires.length
      ? 'No programme'
      : at('burns').length
        ? count(at('burns').length, 'programme')
        : next < Infinity
          ? 'Starts in ' + monthAt(next, long)
          : 'Finished',
  )
}

function legend(c: Context, calm: readonly Who[]) {
  const art = (label: string, width: number, ...marks: Mark[]) => ({
    type: 'art' as const,
    label,
    width,
    height: 24,
    marks,
  })
  const one = c.atlas.leaves[0]
  const hue = '#B9A58A'
  const tree = spruce(9, 21, 15, 20, 4, random('l'))
  return [
    art(
      'No programme',
      22,
      path(owl(10, 22, 17), { fill: dim(c, one, 0.8) }),
      ...look(10, 22, 17, { time: 6, delay: 0 }),
    ),
    art(
      'One programme',
      22,
      path(owl(10, 22, 17), { fill: hue }),
      path(wings(10, 22, 17), { fill: mix(hue, '#1A1008', 0.32) }),
    ),
    art('One more', 12, path(spark(5, 19, 12), { fill: '#FFC04D' })),
    ...(calm.some((w) => w.gap !== undefined) ? [art('No gap', 20, path(tree, { fill: '#3E626D' }))] : []),
    ...(calm.some((w) => w.gap === undefined)
      ? [
          art(
            'No value',
            20,
            path(tree, { fill: night.ground, stroke: night.quiet, 'stroke-dasharray': '3 2.5' }),
          ),
        ]
      : []),
  ]
}

interface Story {
  items: Item[]
  dark: Who[]
  /** The capabilities without a programme that have no gap, or no value for it. */
  calm: Who[]
  lit: Who[]
  waits: Who[]
  now: number | undefined
}
function tell(c: Context, { items, dark, calm, lit, waits, now }: Story) {
  const names = (w: readonly Who[], max = 3) =>
    list(
      w.map((x) => x.node.short),
      max,
    )
  const order = [...dark].sort((a, b) => b.need - a.need || a.node.index - b.node.index)
  if (now !== undefined) {
    const burning = items.filter((i) => stateOf(i, now) === 'burns')
    const closed = lit.filter((w) => w.gap && w.fires.every((i) => stateOf(i, now) === 'out'))
    c.find(
      'In ' +
        monthAt(now, long) +
        ', ' +
        count(burning.length, 'programme works', 'programmes work') +
        '. ' +
        (waits.length
          ? count(waits.length, 'gap waits', 'gaps wait') + ' for a later programme.'
          : 'No gap waits for a later programme.') +
        (closed.length
          ? ' ' +
            count(closed.length, 'gap counts', 'gaps count') +
            ' as closed, because no programme for ' +
            (closed.length === 1 ? 'it' : 'them') +
            ' is left.'
          : ''),
      [...waits, ...closed].map((w) => w.node),
    )
  }
  if (order.length === 1)
    c.find('No programme works on ' + order[0].node.short + ', which has a gap.', [order[0].node])
  else if (order.length)
    c.find(
      'No programme works on ' +
        order.length +
        ' capabilities with a gap. The largest eyes: ' +
        names(order.slice(0, 2)) +
        '.',
      order.map((w) => w.node),
    )
  else c.find('A programme works on each capability with a gap.')
  const done = lit.filter((w) => w.gap === 0)
  if (done.length && order.length)
    c.find(
      count(done.length, 'capability is', 'capabilities are') +
        ' already at the target, but a programme changes ' +
        (done.length === 1 ? 'it' : 'them') +
        ': ' +
        names(done) +
        '.',
      done.map((w) => w.node),
    )
  // The domain with the most eyes, if it stands out.
  const byDomain = c.atlas.domains
    .map((d) => ({ d, own: order.filter((w) => w.node.domain === d) }))
    .sort((a, b) => b.own.length - a.own.length)
  if (order.length > 3 && byDomain[0].own.length > (byDomain[1]?.own.length ?? 0))
    c.find(
      byDomain[0].own.length +
        ' of the ' +
        order.length +
        ' gaps without a programme are in ' +
        byDomain[0].d.short +
        '.',
      byDomain[0].own.map((w) => w.node),
    )
  const unknown = calm.filter((w) => w.gap === undefined)
  if (unknown.length && c.findings.length < 4)
    c.find(
      (unknown.length === 1
        ? unknown[0].node.short + ' has no programme, and its gap is'
        : unknown.length + ' capabilities have no programme, and their gaps are') +
        ' not known, because a value is missing.',
      unknown.map((w) => w.node),
    )
}
