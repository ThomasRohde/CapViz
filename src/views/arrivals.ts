import { atLevel, levelEnd, shownCount } from '../model/count.js'
import type { Item, ItemSet, Node } from '../model/types.js'
import { g, h, line, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { clamp, random } from '../scene/geometry.js'
import { legible, mix } from '../scene/color.js'
import { alive } from './alive.js'
import { board, flapOf, flaps, letters, shorten, tall } from './arrivals-flaps.js'
import type { Flap, Slot } from './arrivals-flaps.js'
import { At, insideOf } from './inside.js'
import { lower } from './parts.js'
import { count, decimal, defineView, list } from './view.js'
import type { Context, Data } from './view.js'
import { firstOf, gapText, idleText, splitOf } from './work.js'

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

type Status = 'on time' | 'waits' | 'late' | 'no date' | 'no flight' | 'landed'

/** One line of the board. */
interface Row {
  node: Node
  now: number
  goal: number
  /** The gap, multiplied by the importance when the model has it. */
  weight: number
  /** The programmes that change it. The last one brings it to its target. */
  flights: Item[]
  last?: Item
  /** The end of the last programme. It is undefined when one of them has no end, because that one can be the last. */
  time?: number
  status: Status
  /** The capability that it needs and that comes later, never, or at a time that nobody knows. */
  waits?: Row
}

/** The capability that holds up the most arrivals, and these arrivals. */
function blocker(rows: readonly Row[]) {
  const held = new Map<Row, Row[]>()
  for (const r of rows) if (r.waits) held.set(r.waits, [...(held.get(r.waits) ?? []), r])
  const [row, all] = [...held].sort((a, b) => b[1].length - a[1].length)[0] ?? []
  // One that holds up two or three is not a cause.
  return row && all && all.length > 3 && all.length * 3 >= rows.filter((r) => r.waits).length
    ? { row, held: all }
    : undefined
}

/** The date of the model in months, when it has one. */
const today = (data: Data) => Math.floor(data.atlas.today()) || undefined
/** The time at which a capability is at its target. A late one never is, when nobody makes a new programme. */
const readyAt = (r: Row) => (r.status === 'late' ? Infinity : (r.time ?? Infinity))

function read(data: Data) {
  const now = data.measure('value'),
    goal = data.measure('target'),
    importance = data.maybe('importance'),
    set = data.set('programmes')!
  const rows = new Map<string, Row>()
  const landed: Row[] = []
  const unknown: Node[] = []
  // A capability of an opened part can wait for one outside it, so all of the model is here.
  const { atlas } = data
  const wide = atlas.wide.sets.get(set.id)!
  const all = wide.items
  const ended = new Set(splitOf(atlas.wide, wide).over.map((i) => i.index))
  for (const own of atlas.wide.leaves) {
    const node = atlas.find(own.id) ?? own
    const a = now.of(node),
      b = goal.of(node)
    if (a === undefined || b === undefined) {
      unknown.push(node)
      continue
    }
    const gap = b - a
    const atTarget = gap <= 1e-9
    const flights = atTarget ? [] : all.filter((i) => i.nodes.includes(own)).map((i) => set.items[i.index])
    const over = flights.every((i) => ended.has(i.index))
    const last = flights.reduce<Item | undefined>(
      (x, y) => (x && (x.end ?? Infinity) >= (y.end ?? Infinity) ? x : y),
      undefined,
    )
    const time = last?.end
    const row: Row = {
      node,
      now: a,
      goal: b,
      weight: Math.max(0, gap) * (importance?.of(node) ?? 1),
      flights,
      last,
      time,
      status: atTarget
        ? 'landed'
        : !last
          ? 'no flight'
          : over
            ? 'late'
            : time === undefined
              ? 'no date'
              : 'on time',
    }
    if (atTarget) landed.push(row)
    else rows.set(node.id, row)
  }
  // A capability cannot be ready before the ones that it needs. This looks one link back only.
  const holds = new Map<Row, Row[]>()
  if (data.has('links'))
    for (const l of atlas.wide.links) {
      const [first, then] = [rows.get(l.from.id), rows.get(l.to.id)]
      if (first && then?.status === 'on time' && readyAt(first) > readyAt(then))
        holds.set(first, [...(holds.get(first) ?? []), then])
    }
  // When it needs more than one, the row names the last one, and then the one that holds up the most.
  const late = [...holds].sort(
    ([x, a], [y, b]) =>
      Number(readyAt(y) > readyAt(x)) - Number(readyAt(x) > readyAt(y)) ||
      b.length - a.length ||
      y.weight - x.weight,
  )
  for (const [first, all] of late)
    for (const row of all)
      if (!row.waits) {
        row.status = 'waits'
        row.waits = first
      }
  const here = (node: Node) => !!atlas.find(node.id)
  return {
    rows: [...rows.values()].filter((r) => here(r.node)),
    landed: landed.filter((r) => here(r.node)),
    unknown: unknown.filter(here),
  }
}
const readOnce = (data: Data) =>
  data.atlas.memo(
    'arrivals ' +
      ['value', 'target', 'importance', 'programmes', 'links'].map((k) => data.encoding[k]).join('|'),
    () => read(data),
  )

const byWeight = (a: Row, b: Row) => b.weight - a.weight || a.node.index - b.node.index
/** At the same time, the arrivals with a problem come first. */
const byTime = (a: Row, b: Row) =>
  a.time === b.time
    ? Number(a.status === 'on time') - Number(b.status === 'on time') || byWeight(a, b)
    : (a.time ?? Infinity) - (b.time ?? Infinity)

const monthText = (time: number) => months[Math.floor(time) % 12] + ' ' + Math.floor(time / 12)
/** The name of a time: a month, a period of the set, or a number. */
function timeText(set: ItemSet, time: number | undefined) {
  if (time === undefined) return 'No date'
  if (set.dated) return monthText(time)
  return set.periods[Math.min(set.periods.length, Math.ceil(time)) - 1] ?? decimal(time)
}

const letterOf = (domain: Node) => {
  const i = domain.tone
  return String.fromCharCode(65 + (i % 26)) + (i < 26 ? '' : Math.floor(i / 26) + 1)
}

const statusText = (r: Row) =>
  ({
    'on time': 'On time',
    waits: 'Waits',
    late: 'Late',
    'no date': 'Not known',
    'no flight': 'No flight',
    landed: 'Landed',
  })[r.status] + (r.waits ? ' for ' + r.waits.node.short : '')

type Key = 'time' | 'name' | 'now' | 'goal' | 'flight' | 'gate' | 'status'
/** A column of the board. */
interface Field extends Slot {
  key: Key
  title: string
}
/** The columns of one part of the board, and where this part is. */
interface Panel {
  id: string
  x: number
  width: number
  fields: Field[]
}
/** The measures of the board. */
interface Plan {
  set: ItemSet
  flap: Flap
  /** The size of the words on the wide flaps. */
  word: number
  /** The height of one line of flaps with the space below it. */
  pitch: number
  title: number
  alarm: string
  left: Panel
  /** A wide board has the capabilities with no flight beside the arrivals. */
  right?: Panel
  /** Two short lists beside each other, for a long list below the arrivals. */
  pair?: readonly [Panel, Panel]
  /** True when one panel has the room for all lines of all lists. */
  all: boolean
}

/** In how many steps a reader can go down the longest list. */
const partsOf = (data: Data) => {
  const { rows } = readOnce(data)
  const longest = Math.max(rows.filter((r) => r.last).length, rows.filter((r) => !r.last).length)
  return Math.min(8, Math.ceil(longest / 12))
}

export const arrivals = defineView({
  id: 'arrivals',
  title: 'Arrivals',
  question: 'When does each capability reach its target?',
  family: 'change',
  limit: 130,
  guide:
    'Each line is a capability. It arrives at its target when the last programme that changes it ends. The gate is its domain. The orange lines have no flight, because no programme changes them.',
  aspect: 1.6,
  ground: () => board.ground,
  channels: [
    {
      key: 'value',
      label: 'From',
      kind: 'measure',
      roles: ['maturity'],
      hint: 'Add the maturity of each capability.',
    },
    { key: 'target', label: 'To', kind: 'measure', roles: ['target'], hint: 'Add the target maturity.' },
    {
      key: 'programmes',
      label: 'Flights',
      kind: 'set',
      roles: ['programmes'],
      whole: true,
      hint: 'Add a set of change programmes. Give each one an end and the capabilities that it changes.',
    },
    {
      key: 'importance',
      label: 'Importance',
      kind: 'measure',
      roles: ['importance'],
      optional: true,
      hint: 'Add the importance, so that the most important lines come first.',
    },
    {
      key: 'links',
      label: 'Links',
      kind: 'links',
      whole: true,
      optional: true,
      hint: 'Add links between capabilities, to see which arrival waits for another one.',
    },
  ],
  params: (data) => {
    const parts = partsOf(data)
    const { domains } = data.atlas
    return [
      ...(domains.length > 1
        ? [
            {
              key: 'gate',
              label: 'Gate',
              type: 'choice' as const,
              options: [
                { value: '', label: 'All gates' },
                ...domains.map((d) => ({ value: d.id, label: letterOf(d) + ' ' + d.short })),
              ],
              default: '',
            },
          ]
        : []),
      {
        key: 'order',
        label: 'Order',
        type: 'choice',
        options: [
          { value: 'time', label: 'By time' },
          {
            value: 'weight',
            label: data.has('importance') ? 'The most important gaps first' : 'The largest gaps first',
          },
        ],
        default: 'time',
      },
      ...(parts > 1
        ? [
            {
              key: 'part',
              label: 'Part of the list',
              type: 'range' as const,
              min: 1,
              max: parts,
              step: 1,
              default: 1,
              labels: Array.from({ length: parts }, (_, i) => i + 1 + ' of ' + parts),
            },
          ]
        : []),
    ]
  },
  draw(c) {
    const set = c.set('programmes')!
    const data = readOnce(c)
    const gate = c.atlas.domains.find((d) => d.id === c.param('gate'))
    const here = (r: Row) => !gate || r.node.domain === gate
    const rows = data.rows.filter(here),
      landed = data.landed.filter(here).sort((a, b) => a.node.index - b.node.index),
      unknown = data.unknown.filter((n) => !gate || n.domain === gate).length
    const flying = rows.filter((r) => r.last).sort(c.param('order') === 'weight' ? byWeight : byTime)
    const grounded = rows.filter((r) => !r.last).sort(byWeight)
    const top = header(c, rows, landed.length, unknown)
    // On a slide, a legend of many gates takes the place of the arrivals, and the question is not about gates.
    const across = c.atlas.domains.reduce((sum, d) => sum + c.text.width(d.short, 13) + 48, 60)
    const gated = !c.smallest || across < c.width
    const p = plan(c, set, [...data.rows, ...data.landed], [flying, grounded, landed], top, gated)
    const parts = sections(c, p, flying, grounded, landed, top)

    // The empty board: flaps in each line, also where there is nothing to say.
    const id = (panel: Panel) => c.uid + '-flaps-' + panel.id
    for (const panel of new Set(parts.map((part) => part.panel)))
      c.defs.push(
        g(
          { id: id(panel) },
          panel.fields.map((f) => flaps(p.flap, f, 0)),
        ),
      )
    const cause = blocker(rows)
    const under: Mark[] = [],
      words: Mark[] = []
    const used: { row?: Row; y: number; panel: Panel }[] = []
    for (const part of parts) {
      words.push(...heading(c, p, part))
      for (let i = 0; i < part.lines; i++) {
        const y = part.y + i * p.pitch
        under.push(h('use', { href: '#' + id(part.panel), y }))
        const row = part.rows[i]
        used.push({ row, y, panel: part.panel })
        if (row) words.push(entry(c, p, part, row, y, part.rows[i - 1], cause))
      }
    }
    c.add(under, flutter(p, used), words)
    for (const row of [...rows, ...landed]) {
      if (row.last) c.note(row.node, 'Arrives', timeText(set, row.time))
      if (row === cause?.row) c.note(row.node, 'Wait for it', count(cause.held.length, 'arrival'))
      c.note(row.node, 'Status', statusText(row))
    }
    if (gated)
      c.legends.push({
        type: 'items',
        label: 'Gates',
        items: c.atlas.domains.map((d) => ({ label: letterOf(d) + ' ' + d.short, color: c.color(d) })),
      })
    tell(c, set, { flying, grounded, landed: landed.length, unknown }, gate)
  },
})

const alarmOf = (c: Context) => legible(mix(c.theme.alert, '#FF7A2F', 0.65), board.ground, '#FFFFFF', 6.4)

/** The longest name in letters. Longer names stand on one wide flap, because a cut name says too little. */
const longest = 30

/** The columns and the size of a flap. Each width is a number of steps, so all grow together. */
function plan(
  c: Context,
  set: ItemSet,
  rows: readonly Row[],
  lists: readonly (readonly Row[])[],
  top: number,
  /** The rows have the letter of their gate. */
  gated: boolean,
): Plan {
  type Column = { key: Key; title: string; cells?: number; wide: number }
  const cells = (key: Key, title: string, least: number, names: readonly string[]): Column => {
    const n = Math.max(least, ...names.map((s) => [...s].length))
    return { key, title, cells: n, wide: n }
  }
  /** Words on a wide flap are a little smaller than the letters. */
  const small = 1.55
  const words = (
    key: Key,
    title: string,
    least: number,
    most: number,
    names: readonly string[],
  ): Column => ({
    key,
    title,
    wide: clamp(Math.max(0, ...names.map((s) => c.text.width(s, small, 600))), least, most) + 1.4,
  })
  const time = cells(
    'time',
    'Time',
    4,
    rows.map((r) => (r.last ? timeText(set, r.time).slice(0, 9) : '')),
  )
  const names = rows.map((r) => r.node.short)
  const name = names.some((s) => [...s].length > longest)
    ? words('name', 'Capability', 10, 36, names)
    : cells('name', 'Capability', 10, names)
  const values = rows.flatMap((r) => [decimal(r.now).slice(0, 5), decimal(r.goal).slice(0, 5)])
  const now = cells('now', 'From', 2, values)
  const goal = cells('goal', 'To', 2, values)
  const flight = words(
    'flight',
    'Flight',
    6,
    19,
    rows.map((r) => (r.last ? r.last.name + extra(r) : '')),
  )
  const gate: Column = { key: 'gate', title: 'Gate', wide: c.atlas.domains.length > 26 ? 2.6 : 2 }
  const status = (most: number) => words('status', 'Status', 6, most, rows.map(statusText))
  const brief = words('status', 'Status', 6, 8, ['No flight'])

  const between = 1.3,
    gutter = 4
  const total = (list: readonly Column[]) =>
    list.reduce((a, f) => a + f.wide, 0) + (list.length - 1) * between
  // The words on a wide flap are smaller than the letters, and a board must read them too.
  const least = c.smallest ? c.smallest / small : 9 / tall
  const highest = Math.max(c.smallest && least, Math.min(20, c.height / 46))
  // A long status gets its room when the letters stay large.
  const of = (list: readonly Column[]) => (gated ? [...list] : list.filter((f) => f !== gate))
  const complete = (most: number) => of([time, name, now, goal, flight, gate, status(most)])
  const full = [38, 30].map(complete).find((l) => c.width / total(l) >= Math.max(least, 11)) ?? complete(21)
  const side = of([gate, name, now, goal])
  const beside = Math.min(highest, c.width / (total(full) + gutter + total(side)))
  // With few lines, one panel holds everything, and its letters are as large as the board permits.
  const some = lists.filter((l) => l.length)
  const lines = some.reduce((a, l) => a + l.length, 0)
  const fill = (c.height - top) / (some.length * 3 + lines * 2.45 - 0.5)
  const alone = Math.min(34, fill, c.width / total(full))
  const all = alone >= Math.max(least, 9.6) && alone > beside * 1.2
  const both = !all && some.length > 1 && !!lists[0].length && beside >= Math.max(least, 9.6)
  // A narrow board leaves out what it can miss, because small letters help nobody.
  const left =
    all || both
      ? full
      : ([full, of([time, name, now, goal, gate, brief]), of([time, name, gate, brief])].find(
          (list) => c.width / total(list) >= Math.max(least, 7),
        ) ?? of([time, name, gate]))
  const step = all ? alone : both ? beside : Math.min(highest, c.width / total(left))
  const flap = flapOf(step, (s, size) => c.text.width(s, size, 600))

  // What is left of the width goes between the columns.
  const need = (both ? total(full) + gutter + total(side) : total(left)) * step
  const holes = left.length - 1 + (both ? side.length : 0)
  const gap = between * step + (c.width - need) / holes
  const panel = (id: string, x0: number, list: readonly Column[], gap: number): Panel => {
    let x = x0
    const fields = list.map((f): Field => {
      const width = f.wide * step - (step - flap.width)
      const field = { key: f.key, title: f.title, x, width, ...(f.cells ? { cells: f.cells } : {}) }
      x += f.wide * step + (f.key === 'now' ? Math.min(gap, step * between) : gap)
      return field
    })
    const end = fields[fields.length - 1]
    return { id, x: x0, width: end.x + end.width - x0, fields }
  }
  const first = panel('a', 0, left, gap)
  // Each of two lists beside each other has half of the width. The names get the space that is left.
  const half = (first.width - gutter * step) / 2
  const free = Math.floor(half / step - total(side))
  const short = side.map((f) =>
    f.key === 'name' ? { ...f, wide: f.wide + free, cells: f.cells && f.cells + free } : f,
  )
  const loose = between * step + (half + step - flap.width - total(short) * step) / (short.length - 1)
  return {
    set,
    flap,
    word: step * small,
    pitch: flap.height + Math.max(2.5, Math.round(step * 0.32)),
    title: clamp(step * 1.12, Math.max(11, c.smallest), all ? 20 : 17),
    alarm: alarmOf(c),
    left: first,
    right: both ? panel('b', first.width + gap + (gutter - between) * step, side, gap) : undefined,
    pair:
      !both && !all && free >= 0
        ? [panel('c', 0, short, loose), panel('d', first.width - half, short, loose)]
        : undefined,
    all,
  }
}
/** The programmes that end before the last one. */
const extra = (r: Row) => (r.flights.length > 1 ? '  +' + (r.flights.length - 1) : '')

/** A part of the board with its own heading. */
interface Part {
  kind: 'flying' | 'grounded' | 'landed'
  panel: Panel
  rows: Row[]
  /** Which part of the full list this is, for example "1 to 14 of 64". */
  count: string
  /** True when the list goes on from the part at its left. */
  next?: boolean
  /** The first line and the number of lines. */
  y: number
  lines: number
}

/** Divide the board between the arrivals, the capabilities with no flight, and the ones that landed. */
function sections(
  c: Context,
  p: Plan,
  flying: readonly Row[],
  grounded: readonly Row[],
  landed: readonly Row[],
  top: number,
): Part[] {
  const space = Math.round(p.title * 1.75)
  /** More space above the second list of a panel. */
  const air = Math.round(p.pitch * 0.4)
  const height = c.height - top
  const count = (free: number) => Math.max(1, Math.floor((free + p.pitch - p.flap.height) / p.pitch))
  /** The rows of a list for a number of lines, and which part of the list they are. */
  const cut = (list: readonly Row[], lines: number) => {
    // The parameter goes from the first line to the last one, for a board of each size.
    const step = (c.range('part') || 1) - 1
    const from = Math.round((Math.max(0, list.length - lines) * step) / Math.max(1, partsOf(c) - 1))
    const rows = list.slice(from, from + lines)
    const span = from + 1 + (rows.length > 1 ? ' to ' + (from + rows.length) : '')
    return { rows, count: rows.length < list.length ? span + ' of ' + list.length : String(list.length) }
  }
  const part = (
    kind: Part['kind'],
    panel: Panel,
    list: readonly Row[],
    y: number,
    lines: number,
  ): Part => ({
    kind,
    panel,
    ...cut(list, lines),
    y,
    lines,
  })
  const lines = count(height - space)
  /** Some lists below each other in one panel. The first one gets its lines first, and a list needs two. */
  const stack = (panel: Panel, lists: readonly (readonly [Part['kind'], readonly Row[]])[]) => {
    const out: Part[] = []
    let y = top + space
    lists.forEach(([kind, list], i) => {
      const free = count(c.height - y)
      if (i && free < 2) return
      const more = lists.slice(i + 1).some(([, l]) => l.length)
      const own = more ? Math.min(list.length, free) : free
      out.push(part(kind, panel, list, y, own))
      y += own * p.pitch + space + air
    })
    return out
  }
  const some = (lists: readonly (readonly [Part['kind'], readonly Row[]])[]) =>
    lists.filter(([, l]) => l.length)
  const rest = some([
    ['grounded', grounded],
    ['landed', landed],
  ])
  if (p.all) return stack(p.left, some([['flying', flying], ...rest]))
  if (p.right) return [part('flying', p.left, flying, top + space, lines), ...stack(p.right, rest)]
  if (!flying.length) return stack(p.left, rest)
  if (!grounded.length) return stack(p.left, some([['flying', flying], ...rest]))
  // On a narrow board, the capabilities with no flight get about two of five lines.
  const all = count(height - 2 * space - air)
  const low = Math.min(grounded.length, Math.max(Math.round(all * 0.4), all - flying.length))
  const up = Math.max(1, all - low)
  const y = top + space
  const below = { y: y + up * p.pitch + space + air, lines: Math.max(1, low) }
  const arrivals = part('flying', p.left, flying, y, up)
  if (!p.pair || grounded.length <= low)
    return [arrivals, part('grounded', p.left, grounded, below.y, below.lines)]
  // Two lists beside each other show two times as many.
  const { rows, count: shown } = cut(grounded, 2 * low)
  return [
    arrivals,
    { kind: 'grounded', panel: p.pair[0], rows: rows.slice(0, low), count: '', ...below },
    { kind: 'grounded', panel: p.pair[1], rows: rows.slice(low), count: shown, next: true, ...below },
  ]
}
/** The line above a part: the names of the columns, or what the part is. */
function heading(c: Context, p: Plan, part: Part): Mark[] {
  const size = p.title
  const { x, width, fields } = part.panel
  const base = part.y - size * 0.6
  const long = part.count
  const right = c.label(x + width, base, long, size, { 'text-anchor': 'end', 'font-weight': 700 })
  if (part.next) return [right]
  const room = width - c.text.width(long, size, 700) - 12
  if (part.kind !== 'flying') {
    const none = part.kind === 'grounded'
    const [name, about] = none
      ? ['No flight', c.has('importance') ? 'The most important gaps first' : 'The largest gaps first']
      : ['Landed', 'At the target today']
    const large = size * 1.15
    const next = x + c.text.width(name, large, 700) + size * 0.7
    return [
      c.label(x, base, name, large, { fill: none ? p.alarm : board.letter, 'font-weight': 700 }),
      ...(next + c.text.width(about, size) < x + room
        ? [c.label(next, base, about, size, { fill: board.quiet })]
        : []),
      ...(long ? [right] : []),
    ]
  }
  const last = fields[fields.length - 1]
  return [
    ...fields.map((f) => {
      const right = f.key === 'now' || f.key === 'goal'
      return c.label(right ? f.x + f.width : f.x, base, f.title, size, {
        fill: board.quiet,
        ...(right ? { 'text-anchor': 'end' } : {}),
      })
    }),
    ...(last.x + c.text.width(last.title, size) < x + room ? [right] : []),
  ]
}

/** One line of the board. */
function entry(
  c: Context,
  p: Plan,
  part: Part,
  row: Row,
  y: number,
  before?: Row,
  cause?: ReturnType<typeof blocker>,
): Mark {
  const { flap, set, word } = p
  const { node, status } = row
  const hue = c.color(node)
  const none = status === 'no flight'
  const time = row.last ? timeText(set, row.time) : ''
  // A time that is the same as in the line above is quiet, so a new time is easy to find.
  const again = before?.last !== undefined && timeText(set, before.time) === time
  const main = none ? p.alarm : status === 'landed' ? board.calm : board.letter
  const base = y + flap.height / 2 + word * 0.35
  const inside = flap.step * 0.5
  /** Words on a wide flap. Long words are a little smaller before they lose their end. */
  const words = (f: Field, text: string, fill: string, room = f.width - 2 * inside) => {
    const size = clamp(
      (word * room) / c.text.width(text, word, 600),
      Math.max(11, word * 0.74, c.smallest),
      word,
    )
    return c.label(
      f.x + inside,
      y + flap.height / 2 + size * 0.35,
      c.text.cut(text, size, room, 600),
      size,
      {
        'font-weight': 600,
        fill,
      },
    )
  }
  const draw: Record<Key, (f: Field) => Mark[]> = {
    time: (f) =>
      time ? [letters(flap, f.x, y, shorten(time, f.cells!), again ? board.again : board.letter)] : [],
    name: (f) => {
      const name = f.cells ? letters(flap, f.x, y, node.short, main) : words(f, node.short, main)
      // The one that holds up many arrivals says so on the free flaps beside its name.
      const wait = cause?.row === row ? cause.held.length + ' wait' : ''
      const free = f.cells
        ? f.cells - [...node.short].length
        : (f.width - c.text.width(node.short, word, 600)) / flap.step
      if (!wait || free < wait.length + 1.5) return [name]
      return [
        name,
        f.cells
          ? letters(flap, f.x + (f.cells - wait.length) * flap.step, y, wait, board.wait)
          : c.label(f.x + f.width - inside, base, wait, word, {
              'text-anchor': 'end',
              'font-weight': 600,
              fill: board.wait,
            }),
      ]
    },
    now: (f) => number(f, row.now),
    goal: (f) => number(f, row.goal),
    flight: (f) => {
      if (!row.last) return []
      const more = extra(row).trim()
      const room = f.width - 2 * inside - (more ? c.text.width(more, word, 600) + word * 0.4 : 0)
      return [
        words(f, row.last.name, board.calm, room),
        ...(more
          ? [
              c.label(f.x + f.width - inside, base, more, word, {
                'text-anchor': 'end',
                'font-weight': 600,
                fill: board.quiet,
              }),
            ]
          : []),
      ]
    },
    gate: (f) => [
      rect(f.x, y, f.width, flap.height, { rx: 2, fill: hue, 'data-mark': 1 }),
      line(f.x, y + flap.height / 2, f.x + f.width, y + flap.height / 2, {
        stroke: board.ground,
        'stroke-opacity': 0.4,
        'stroke-width': Math.max(0.8, flap.height * 0.034),
      }),
      c.label(
        f.x + f.width / 2,
        y + flap.height / 2 + flap.letter * 0.35,
        letterOf(node.domain),
        flap.letter,
        {
          'text-anchor': 'middle',
          'font-weight': 700,
          fill: c.on(hue),
        },
      ),
    ],
    status: (f) => {
      const ink = {
        'on time': board.calm,
        // The same reason as in the line above is quiet, as the time is.
        waits: before?.waits === row.waits ? mix(board.wait, board.lower, 0.38) : board.wait,
        late: p.alarm,
        'no date': board.quiet,
        'no flight': p.alarm,
        landed: board.quiet,
      }
      // A narrow column has no room for the reason.
      return [words(f, row.waits && f.width < 9 * flap.step ? 'Waits' : statusText(row), ink[status])]
    },
  }
  function number(f: Field, value: number) {
    const text = shorten(decimal(value), f.cells!)
    // Numbers stand at the right of their field.
    return [letters(flap, f.x + (f.cells! - [...text].length) * flap.step, y, text, main)]
  }
  const { x, width, fields } = part.panel
  return c.cap(
    node,
    { x, y, width, height: flap.height },
    {},
    rect(x, y - 1, width, p.pitch, { fill: board.ground, 'fill-opacity': 0 }),
    fields.map((f) => draw[f.key](f)),
  )
}

/**
 * Some empty flaps turn now and then, as they do on a real board. The board says the same without them.
 */
function flutter(p: Plan, lines: readonly { row?: Row; y: number; panel: Panel }[]) {
  const next = random('flutter' + lines.length)
  const { flap } = p
  return lines.flatMap(({ row, y, panel }, i): Mark[] => {
    const { cells = 0, ...name } = panel.fields.find((f) => f.key === 'name')!
    const from = row ? [...row.node.short].length + 1 : 0
    if (from >= cells || next() > 0.35) return []
    const x = name.x + (from + Math.floor(next() * (cells - from))) * flap.step
    const slot = { x, width: flap.width }
    return [
      rect(x, y, flap.width, flap.height, { fill: board.ground }),
      g(alive('blink', { time: 7 + (i % 5) * 1.7, delay: next() * 12 }), flaps(flap, slot, y)),
    ]
  })
}

/** The date of the model and the number of capabilities with each status, in large flaps. */
function header(c: Context, rows: readonly Row[], landed: number, unknown: number) {
  const alarm = alarmOf(c)
  const number = (s: Status) => rows.filter((r) => r.status === s).length
  const { letter, quiet, wait } = board
  const cause = blocker(rows)
  const blocks = [
    {
      value: number('on time'),
      label: 'On time',
      about: c.has('links') ? 'What it needs is ready by then' : 'A programme changes it',
      fill: letter,
    },
    ...(c.has('links')
      ? [
          {
            value: number('waits'),
            label: 'Waits',
            about: cause
              ? (cause.held.length < number('waits') ? cause.held.length + ' of them' : 'All of them') +
                (cause.held.length === 1 ? ' needs ' : ' need ') +
                cause.row.node.short
              : 'It needs one that comes later or never',
            fill: wait,
          },
        ]
      : []),
    ...(number('late')
      ? [{ value: number('late'), label: 'Late', about: 'Its last programme has ended', fill: alarm }]
      : []),
    ...(number('no date')
      ? [
          {
            value: number('no date'),
            label: 'No date',
            about: 'Its programme has no end date',
            fill: quiet,
          },
        ]
      : []),
    { value: number('no flight'), label: 'No flight', about: 'No programme changes it', fill: alarm },
    { value: landed, label: 'Landed', about: 'At its target today', fill: quiet },
    ...(unknown
      ? [{ value: unknown, label: 'No data', about: 'It has no value or no target', fill: quiet }]
      : []),
  ]
  const date = today(c)
  // A tall and narrow board has two lines here, and three places in each line.
  const digits = Math.max(2, ...blocks.map((b) => String(b.value).length))
  const need = (size: number) =>
    digits * size +
    17 +
    Math.max(...blocks.map((b) => c.text.width(b.label, Math.max(12.5, size * 0.84), 700)))
  const alone = Math.max(12, Math.min(34, c.width / 64))
  const tight = (c.width - (date === undefined ? 0 : alone * 10)) / blocks.length < need(alone)
  const two = c.width < 760 && (c.height > 700 || tight)
  const size = Math.max(12, Math.min(34, (c.width * (two ? 1.9 : 1)) / 64))
  const big = flapOf(size, (s, k) => c.text.width(s, k, 600))
  const word = Math.max(12.5, size * 0.84),
    small = Math.max(12, Math.min(15, size * 0.6))
  const shift = date === undefined ? 0 : size * 10
  const start = date === undefined ? 0 : 1
  const each = two ? c.width / 3 : (c.width - shift) / blocks.length
  const texts = blocks.map((b) => c.text.wrap(b.about, small, each - digits * size - 16))
  const explain = !(c.smallest && two) && texts.every((t) => t.length <= 2)
  const deep = explain ? Math.max(...texts.map((t) => t.length)) : 0
  const pitch = Math.max(big.height + 14, word * 0.86 + small * (0.4 + 1.1 * deep) + 14)
  const flapsAt = (x: number, y: number, cells: number, text: string, fill: string) => {
    const slot = { x, width: cells * size, cells }
    return [flaps(big, slot, y), letters(big, x + (cells - text.length) * size, y, text, fill)]
  }
  if (date !== undefined) c.add(flapsAt(0, 0, 8, monthText(date), letter))
  blocks.forEach((b, i) => {
    const place = i + start
    const x = two ? (place % 3) * each : shift + i * each,
      y = two ? Math.floor(place / 3) * pitch : 0
    const left = x + digits * size + 9
    const high = word * 0.86 + (explain ? small * 1.12 * texts[i].length : 0)
    // The words stand in the middle beside the flaps.
    const base = y + Math.max(0, (big.height - high) / 2) + word * 0.8
    c.add(
      flapsAt(x, y, digits, String(b.value), b.fill),
      c.label(left, base, b.label, word, { 'font-weight': 700, fill: b.fill }),
      explain && c.lines(left, base + small * 1.2, texts[i], small, small * 1.08, { fill: quiet }),
    )
  })
  return pitch * (two ? Math.ceil((blocks.length + start) / 3) : 1)
}

/** The findings. With one gate, each sentence starts with its domain. */
function tell(
  c: Context,
  set: ItemSet,
  o: { flying: readonly Row[]; grounded: readonly Row[]; landed: number; unknown: number },
  gate?: Node,
) {
  const { flying, grounded, landed } = o
  const find = (text: string, nodes: readonly Node[] = []) => {
    // The first sentence names the level of the picture.
    const said = c.findings.length || text.includes(levelEnd(c.atlas)) ? text : atLevel(c.atlas, text)
    c.find(gate ? gate.short + ': ' + lower(said) : said, nodes)
  }
  const names = (rows: readonly Row[]) => list(rows.map((r) => r.node.short))
  const nodes = (rows: readonly Row[]) => rows.map((r) => r.node)
  const late = flying.filter((r) => r.status === 'late')
  const next = flying.filter((r) => r.status !== 'late' && r.time !== undefined)
  const never = flying.filter((r) => r.status === 'no date')
  // On a large board, the reader sees the first page only. So this tells when half of the board has arrived.
  const inTime = [...next].sort((a, b) => a.time! - b.time!)
  const long = inTime.length > 24 && insideOf(c, 'value', 'target', 'programmes') !== undefined
  if (long) {
    const end = timeText(set, inTime[inTime.length - 1].time)
    const last = inTime.filter((r) => timeText(set, r.time) === end)
    find(
      shownCount(c.atlas, flying.length) +
        ' have a programme: ' +
        (late.length ? late.length + (late.length === 1 ? ' is' : ' are') + ' late, ' : '') +
        (never.length ? never.length + (never.length === 1 ? ' has' : ' have') + ' no date, ' : '') +
        'half of the others arrive by ' +
        timeText(set, inTime[Math.ceil(inTime.length / 2) - 1].time) +
        ', and the last ' +
        (last.length === 1 ? 'one, ' + last[0].node.short + ',' : last.length) +
        ' in ' +
        end +
        '.',
      nodes(flying),
    )
  }
  /** The gap without a programme that comes first. Many can have the same size, and then no single one is the first. */
  const greatest = (rows: readonly Row[]) => {
    const same = firstOf([...rows].sort(byWeight), (r) => r.weight)
    const [first] = same
    const kind = c.has('importance') ? 'most important' : 'largest'
    const way =
      first.node.short + ': from ' + decimal(first.now) + ' to ' + c.measure('target').text(first.goal)
    return rows.length === 1
      ? 'It is ' + way
      : same.length === 1
        ? `The ${kind} gap is ${way}`
        : same.length < 4
          ? `The ${kind} gaps are ${names(same)}`
          : `${decimal(same.length)} gaps are the ${kind}. One is ${way}`
  }
  // Without any programme in the picture, this is the answer.
  const idle = idleText(c.atlas, set)
  if (idle) {
    const open = [...grounded, ...flying]
    find(
      `${idle} ${gapText(c.atlas, open.length, open.length + landed, open.length + landed + o.unknown)}` +
        (open.length ? ` ${greatest(open)}.` : ''),
      nodes(open),
    )
  } else if (grounded.length) {
    const one = grounded.length === 1
    find(
      (long ? count(grounded.length, 'other', 'others') : shownCount(c.atlas, grounded.length)) +
        (one ? ' has' : ' have') +
        ' a gap and no programme. ' +
        greatest(grounded) +
        '.',
      nodes(grounded),
    )
  }
  const parts = !idle && tellInside(c, [...next, ...never], find)
  const cause = blocker(flying)
  if (cause)
    find(
      count(cause.held.length, 'arrival') +
        ' wait for one capability: ' +
        cause.row.node.short +
        (!cause.row.last
          ? '. No programme changes it.'
          : cause.row.status === 'late'
            ? '. Its programmes have ended.'
            : cause.row.time === undefined
              ? '. Its programme has no end date.'
              : '. It comes later.'),
      nodes([cause.row, ...cause.held]),
    )
  const slots = new Map<string, Row[]>()
  for (const r of next) {
    const key = timeText(set, r.time)
    slots.set(key, [...(slots.get(key) ?? []), r])
  }
  const [when, most] = [...slots].sort((a, b) => b[1].length - a[1].length)[0] ?? []
  if (!parts && when && most && most.length > 2)
    find(
      (most.length === next.length ? 'All ' : most.length + ' of ') +
        count(next.length, 'arrival') +
        (never.length ? ' with a date' : '') +
        ' come at the same time: ' +
        when +
        '.',
      nodes(most),
    )
  if (long) {
    // The first sentence has the late ones and the last one.
  } else if (late.length)
    find(
      count(late.length, 'capability') +
        (late.length === 1 ? ' is' : ' are') +
        ' late. The last programme has ended, and the gap is still there: ' +
        names(late) +
        '.',
      nodes(late),
    )
  else if (next.length && (slots.size > 1 || flying.length < 3)) {
    const first = next.filter((r) => r.time === next[0].time)
    find(
      (first.length === 1 ? 'The next arrival is in ' : 'The next arrivals are in ') +
        timeText(set, next[0].time) +
        ': ' +
        names(first) +
        '.',
      nodes(first),
    )
  }
  if (never.length && !long)
    find(
      never.length === flying.length
        ? shownCount(c.atlas, never.length) +
            (never.length === 1 ? ' has' : ' have') +
            ' a programme without an end date, so nobody knows when ' +
            (never.length === 1 ? 'it arrives.' : 'they arrive.')
        : count(never.length, 'arrival') +
            (never.length === 1 ? ' has' : ' have') +
            ' no date, because a programme has no end: ' +
            names(never) +
            '.',
      nodes(never),
    )
  const waits = flying.filter((r) => r.waits)
  if (!cause && waits.length)
    find(
      count(waits.length, 'arrival') +
        (waits.length === 1 ? ' waits' : ' wait') +
        ' for a capability that comes later' +
        (waits.some((r) => r.waits!.status === 'no date') ? ', never or without a date: ' : ' or never: ') +
        names(waits) +
        '.',
      nodes(waits),
    )
  const open = flying.length + grounded.length
  const dark = c.atlas.leaves.length - open - landed
  if (!open && !idle) find('Each capability with data is at its target.')
  c.description =
    'A board of arrivals. ' +
    shownCount(c.atlas, open) +
    (open === 1 ? ' has' : ' have') +
    ' a gap to the target, and ' +
    landed +
    (landed === 1 ? ' does' : ' do') +
    ' not.' +
    (dark ? ` For ${dark}, it is not known.` : '')
}

/** A programme often changes one part of a capability. Then the other parts do not arrive. */
function tellInside(
  c: Context,
  flying: readonly Row[],
  find: (text: string, nodes?: readonly Node[]) => void,
) {
  const inside = insideOf(c, 'value', 'target', 'programmes')
  if (!inside || !flying.length) return false
  const board = new Set(flying.map((r) => r.node))
  const rows = readOnce(inside.data).rows.filter((r) => board.has(inside.holder(r.node)))
  const left = rows.filter((r) => !r.last || r.status === 'late').sort(byWeight)
  if (!left.length) return false
  const partial = new Set(left.map((r) => inside.holder(r.node)))
  const most = [...partial]
    .map((node) => ({ node, k: left.filter((r) => inside.holder(r.node) === node).length }))
    .sort((a, b) => b.k - a.k)
  find(
    (partial.size === flying.length
      ? flying.length === 1
        ? 'The arrival is'
        : flying.length === 2
          ? 'Both arrivals are'
          : `All ${flying.length} arrivals are`
      : `${partial.size} of ${count(flying.length, 'arrival')} ${partial.size === 1 ? 'is' : 'are'}`) +
      ` for a part only. ${At(inside)}, ${decimal(left.length)} of the ${decimal(rows.length)} gaps inside ${left.length === 1 ? 'has' : 'have'} no programme${left.some((r) => r.last) ? ' that still runs' : ''}` +
      (most.length > 1 && most[0].k > most[1].k
        ? `. ${most[0].node.short} has the most: ${most[0].k}.`
        : `, such as ${inside.name(left[0].node)}.`),
    [...partial],
  )
  return true
}
