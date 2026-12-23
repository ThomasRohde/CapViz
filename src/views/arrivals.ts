import type { Item, ItemSet, Node } from '../model/types.js'
import { g, h, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { random } from '../scene/geometry.js'
import { legible, mix } from '../scene/color.js'
import { toMonths } from '../model/atlas.js'
import { alive } from './alive.js'
import { board, flapOf, flaps, hinges, letters, shorten } from './arrivals-flaps.js'
import type { Flap } from './arrivals-flaps.js'
import { count, decimal, defineView, list } from './view.js'
import type { Context, Data } from './view.js'

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

type Status = 'on time' | 'waits' | 'late' | 'no flight' | 'landed'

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
  /** The end of the last programme. */
  time?: number
  status: Status
  /** The capability that it needs and that comes later, or never. */
  waits?: Node
}

/** The date of the model in months, when it has one. */
const today = (data: Data) => {
  const date = data.atlas.input.asOf
  return typeof date === 'string' && /^\d{4}-\d{2}/.test(date) ? Math.floor(toMonths(date)) : undefined
}

function read(data: Data) {
  const now = data.measure('value'),
    goal = data.measure('target'),
    importance = data.maybe('importance'),
    set = data.set('programmes')!
  const date = set.dated ? today(data) : undefined
  const rows = new Map<Node, Row>()
  const landed: Row[] = []
  let unknown = 0
  for (const node of data.atlas.leaves) {
    const a = now.of(node),
      b = goal.of(node)
    if (a === undefined || b === undefined) {
      unknown++
      continue
    }
    const gap = b - a
    const atTarget = gap <= 1e-9
    const flights = atTarget ? [] : set.items.filter((i) => i.nodes.includes(node))
    const last = flights.reduce<Item | undefined>(
      (x, y) => (x && (x.end ?? -Infinity) >= (y.end ?? -Infinity) ? x : y),
      undefined,
    )
    const time = last?.end
    const over = date !== undefined && time !== undefined && Math.floor(time) < date
    const row: Row = {
      node,
      now: a,
      goal: b,
      weight: Math.max(0, gap) * (importance?.of(node) ?? 1),
      flights,
      last,
      time,
      status: atTarget ? 'landed' : !last ? 'no flight' : over ? 'late' : 'on time',
    }
    if (atTarget) landed.push(row)
    else rows.set(node, row)
  }
  // A capability cannot be ready before the ones that it needs. This looks one link back only.
  if (data.has('links'))
    for (const row of rows.values()) {
      if (row.status !== 'on time') continue
      const after = data.links
        .filter((l) => l.to === row.node)
        .map((l) => rows.get(l.from))
        .filter((x): x is Row => !!x && (x.time ?? Infinity) > (row.time ?? Infinity))
        .sort((x, y) => (y.time ?? Infinity) - (x.time ?? Infinity) || y.weight - x.weight)[0]
      if (!after) continue
      row.status = 'waits'
      row.waits = after.node
    }
  return { rows: [...rows.values()], landed, unknown }
}
const readOnce = (data: Data) =>
  data.atlas.memo(
    'arrivals ' +
      ['value', 'target', 'importance', 'programmes', 'links'].map((k) => data.encoding[k]).join('|'),
    () => read(data),
  )

const byWeight = (a: Row, b: Row) => b.weight - a.weight || a.node.index - b.node.index
const byTime = (a: Row, b: Row) =>
  a.time === b.time ? byWeight(a, b) : (a.time ?? Infinity) - (b.time ?? Infinity)

const monthText = (time: number) => months[Math.floor(time) % 12] + ' ' + Math.floor(time / 12)
/** The name of a time: a month, a period of the set, or a number. */
function timeText(set: ItemSet, time: number | undefined) {
  if (time === undefined) return 'No date'
  if (set.dated) return monthText(time)
  return set.periods[Math.min(set.periods.length, Math.ceil(time)) - 1] ?? decimal(time)
}

const letterOf = (domain: Node) => {
  const i = domain.index
  return String.fromCharCode(65 + (i % 26)) + (i < 26 ? '' : Math.floor(i / 26) + 1)
}

/** A column of the board. `x` is its first flap. */
interface Field {
  key: 'time' | 'name' | 'now' | 'goal' | 'flight' | 'more' | 'gate' | 'status'
  title: string
  size: number
  x: number
  line: number
}

/** The measures of the board. */
interface Plan {
  set: ItemSet
  fields: Field[]
  flap: Flap
  /** The height of one line of flaps with the space below it. */
  tall: number
  /** A narrow board has two lines for an arrival, and one line for a capability with no flight. */
  narrow: boolean
  title: number
  alarm: string
}

export const arrivals = defineView({
  id: 'arrivals',
  title: 'Arrivals',
  question: 'When does each capability reach its target?',
  family: 'change',
  limit: 130,
  guide:
    'Each line is a capability that is not at its target. It arrives when the last programme that changes it ends. The gate is its domain. Look at the lines with no flight: no programme changes them.',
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
      optional: true,
      hint: 'Add links between capabilities, to see which arrival waits for another one.',
    },
  ],
  params: () => [
    {
      key: 'show',
      label: 'Show',
      type: 'choice',
      options: [
        { value: 'both', label: 'Next arrivals and no flight' },
        { value: 'time', label: 'Next arrivals' },
        { value: 'important', label: 'Most important' },
        { value: 'none', label: 'No flight' },
      ],
      default: 'both',
    },
  ],
  draw(c) {
    const set = c.set('programmes')!
    const { rows, landed, unknown } = readOnce(c)
    const flying = rows.filter((r) => r.last).sort(byTime)
    const grounded = rows.filter((r) => !r.last).sort(byWeight)
    // Without a gap in the model, the board shows what has landed.
    const all = rows.length ? [...rows].sort(byWeight) : landed
    const p = plan(c, set, all)
    const top = header(c, rows, landed.length, unknown, p.alarm)
    const parts = sections(c, p, flying, grounded, all, c.height - top)

    // The empty board: flaps in each line, also where there is nothing to say.
    const id = c.uid + '-flaps'
    const cells = (part: number, make: (f: Field, y: number) => Mark[]) =>
      p.fields.filter((f) => f.line === part).flatMap((f) => make(f, f.line * p.tall))
    for (const k of p.narrow ? [0, 1] : [0])
      c.defs.push(
        g(
          { id: id + k },
          cells(k, (f, y) => flaps(p.flap, f.x, y, f.size, board.upper, board.lower)),
        ),
        g(
          { id: id + k + '-hinge' },
          cells(k, (f, y) => hinges(p.flap, f.x, y, f.size)),
        ),
      )
    const under: Mark[] = [],
      over: Mark[] = [],
      words: Mark[] = []
    const used: { row?: Row; y: number }[] = []
    let y = top
    for (const part of parts) {
      y += part.space
      words.push(...heading(c, p, part, part === parts[0], y))
      for (let i = 0; i < part.lines; i++, y += part.pitch) {
        for (const k of part.double ? [0, 1] : [0]) {
          under.push(h('use', { href: '#' + id + k, y }))
          over.push(h('use', { href: '#' + id + k + '-hinge', y, 'pointer-events': 'none' }))
        }
        const row = part.rows[i]
        used.push({ row, y })
        if (row) words.push(entry(c, p, row, y, part.double))
      }
    }
    c.add(under, words, flutter(p, used), over)
    c.legends.push({
      type: 'items',
      label: 'Gates',
      items: c.atlas.domains.map((d) => ({ label: letterOf(d) + ' ' + d.short, color: c.color(d) })),
    })
    tell(c, set, flying, grounded, landed.length)
  },
})

/** The columns and the size of a flap. */
function plan(c: Context, set: ItemSet, rows: readonly Row[]): Plan {
  const long = (least: number, most: number, names: readonly string[]) =>
    Math.min(most, Math.max(least, ...names.map((s) => [...s].length)))
  const size = {
    time: long(
      4,
      9,
      rows.map((r) => (r.last ? timeText(set, r.time) : '')),
    ),
    name: long(
      10,
      24,
      rows.map((r) => r.node.short),
    ),
    value: long(
      2,
      5,
      rows.flatMap((r) => [decimal(r.now), decimal(r.goal)]),
    ),
    flight: long(
      8,
      24,
      rows.map((r) => r.last?.name ?? ''),
    ),
    more: rows.some((r) => r.flights.length > 1) ? 2 : 0,
    gate: c.atlas.domains.length > 26 ? 2 : 1,
    status: long(
      9,
      25,
      rows.map((r) => (r.waits ? 'Waits for ' + r.waits.short : '')),
    ),
  }
  type Column = Omit<Field, 'x'>
  const make = (narrow: boolean): Column[] => {
    const time = { key: 'time', title: 'Time', size: size.time } as const,
      flight = { key: 'flight', title: 'Flight', size: size.flight } as const,
      more = { key: 'more', title: 'More', size: size.more } as const,
      gate = { key: 'gate', title: 'Gate', size: size.gate, line: 0 } as const
    const name: Column[] = [
      { key: 'name', title: 'Capability', size: size.name, line: 0 },
      { key: 'now', title: 'From', size: size.value, line: 0 },
      { key: 'goal', title: 'To', size: size.value, line: 0 },
    ]
    const all: Column[] = narrow
      ? [
          gate,
          ...name,
          { key: 'status', title: 'Status', size: 9, line: 0 },
          ...[time, flight, more].map((f) => ({ ...f, title: '', line: 1 })),
        ]
      : [
          { ...time, line: 0 },
          ...name,
          { ...flight, line: 0 },
          { ...more, line: 0 },
          gate,
          { key: 'status', title: 'Status', size: size.status, line: 0 },
        ]
    return all.filter((f) => f.size)
  }
  const cells = (all: Column[]) => {
    const first = all.filter((f) => f.line === 0)
    return first.reduce((a, f) => a + Math.max(f.size, 1.8), 0) + (first.length - 1) * 0.6
  }
  const narrow = c.width / cells(make(false)) < 9
  const own = make(narrow)
  // A wide and low board gets more space between the columns, and not fewer lines.
  const step = Math.min(c.width / cells(own), narrow ? 17 : 27, Math.max(10, c.height / 42))
  const flap = flapOf(step, (s) => c.text.width('W', s, 600))
  const tall = flap.height + Math.max(3, Math.round(step * (narrow ? 0.16 : 0.3)))
  const title = Math.max(11, Math.min(15, tall * 0.48))
  const fields: Field[] = []
  for (const line of [0, 1]) {
    const here = own.filter((f) => f.line === line)
    // A title can be wider than its flaps.
    const wide = (f: Column) => Math.max(f.size * step, c.text.width(f.title, title) + 3)
    const used = here.reduce((a, f) => a + wide(f), 0)
    const gap = line ? step * 0.8 : (c.width - used) / Math.max(1, here.length - 1)
    let x = line ? fields[1].x : 0
    for (const f of here) {
      // The number of other programmes stands near the name of the last one.
      if (f.key === 'more') x -= gap * 0.5
      fields.push({ ...f, x })
      x += wide(f) + gap
    }
  }
  const alarm = legible(mix(c.theme.alert, '#FF7A2F', 0.65), board.ground, '#FFFFFF', 5.5)
  return { set, fields, flap, tall, narrow, title, alarm }
}

/** A part of the board with its own heading. */
interface Part {
  title: string
  rows: Row[]
  /** All rows of this part, also those without space. */
  total: number
  lines: number
  /** True when each row has a second line, for the time and the flight. */
  double: boolean
  pitch: number
  /** The space above the first line, with the heading in it. */
  space: number
}

/** Divide the board between the arrivals and the capabilities with no flight. */
function sections(c: Context, p: Plan, flying: Row[], grounded: Row[], all: Row[], height: number): Part[] {
  const show = String(c.param('show'))
  const long = p.narrow ? 2 * p.tall + Math.round(p.flap.step * 0.55) : p.tall
  const short = p.narrow ? p.tall + Math.round(p.flap.step * 0.3) : p.tall
  const space = Math.round(p.title * 2.1)
  const part = (title: string, rows: Row[], lines: number, double: boolean): Part => ({
    title,
    rows: rows.slice(0, lines),
    total: rows.length,
    lines,
    double: double && p.narrow,
    pitch: double ? long : short,
    space,
  })
  const none =
    'No flight: no programme changes these. The ' +
    (c.has('importance') ? 'most important' : 'largest gap') +
    ' first.'
  const one = (title: string, rows: Row[], double: boolean) => [
    part(title, rows, Math.max(1, Math.floor((height - space) / (double ? long : short))), double),
  ]
  if (show === 'important' || !(flying.length + grounded.length))
    return one('The most important first', all, true)
  if (show === 'time' || (show === 'both' && !grounded.length)) return one('Next arrivals', flying, true)
  if (show === 'none' || (show === 'both' && !flying.length)) return one(none, grounded, false)

  const free = height - 2 * space - p.title
  // The lines that stay empty are for both parts.
  const spare = Math.max(0, free - flying.length * long - grounded.length * short) / 2
  const need = Math.max(free * 0.4, free - flying.length * long)
  const low = Math.max(1, Math.min(grounded.length, Math.round(need / short)) + Math.floor(spare / short))
  const up = Math.max(1, Math.floor((free - low * short) / long))
  const parts = [part('Next arrivals', flying, up, true), part(none, grounded, low, false)]
  // What is left goes between the two parts.
  parts[1].space += Math.max(0, Math.min(p.title * 2, free + p.title - up * long - low * short))
  return parts
}

/** The line above a part: the names of the columns, or what the part is. `y` is the first line of flaps. */
function heading(c: Context, p: Plan, part: Part, first: boolean, y: number): Mark[] {
  const size = p.title
  const base = y - size * 0.62
  const right = c.label(c.width, base, part.rows.length + ' of ' + part.total, size, {
    'text-anchor': 'end',
    'font-weight': 700,
  })
  if (!first)
    return [c.label(0, base, part.title, size * 1.12, { fill: p.alarm, 'font-weight': 700 }), right]
  const last = p.fields.find((f) => f.key === 'status')!
  const room = c.width - last.x - c.text.width(last.title, size) - c.text.width('88 of 888', size, 700)
  return [
    ...p.fields.filter((f) => f.title).map((f) => c.label(f.x, base, f.title, size, { fill: board.quiet })),
    ...(room > 12 ? [right] : []),
  ]
}

/** One line of the board. */
function entry(c: Context, p: Plan, row: Row, y: number, double: boolean): Mark {
  const { flap, set } = p
  const { node } = row
  const text: Record<Field['key'], string> = {
    time: row.last ? timeText(set, row.time) : '',
    name: node.short,
    now: decimal(row.now),
    goal: decimal(row.goal),
    flight: row.last?.name ?? '',
    more: row.flights.length > 1 ? '+' + (row.flights.length - 1) : '',
    gate: letterOf(node.domain),
    status:
      { 'on time': 'On time', waits: 'Waits', late: 'Late', 'no flight': 'No flight', landed: 'Landed' }[
        row.status
      ] + (row.waits && !p.narrow ? ' for ' + row.waits.short : ''),
  }
  const hue = c.color(node)
  const ink = {
    'on time': board.letter,
    waits: board.wait,
    late: p.alarm,
    'no flight': '#16110D',
    landed: board.quiet,
  }[row.status]
  const height = (double ? 2 : 1) * p.tall
  const marks = p.fields.flatMap((f): Mark[] => {
    const at = y + f.line * p.tall
    const word = shorten(text[f.key], f.size)
    const long = [...word].length
    if (!word || (f.line && !double)) return []
    if (f.key === 'gate')
      return [
        rect(f.x, at, (f.size - 1) * flap.step + flap.width, flap.height, {
          rx: 2,
          fill: hue,
          'data-mark': 1,
        }),
        letters(flap, f.x, at, word, c.on(hue)),
      ]
    if (f.key === 'status')
      return [
        ...(row.status === 'no flight'
          ? flaps(flap, f.x, at, long, p.alarm, mix(p.alarm, board.ground, 0.16))
          : []),
        letters(flap, f.x, at, word, ink),
      ]
    // Numbers stand at the right of their field.
    const right = f.key === 'now' || f.key === 'goal' ? f.size - long : 0
    return [letters(flap, f.x + right * flap.step, at, word, f.line ? board.quiet : board.letter)]
  })
  return c.cap(
    node,
    { x: 0, y, width: c.width, height: height - (p.tall - flap.height) },
    {},
    rect(0, y - 1, c.width, height, { fill: board.ground, 'fill-opacity': 0 }),
    marks,
  )
}

/**
 * Some empty flaps turn now and then, as they do on a real board. They have no letters, so the board
 * says the same without them.
 */
function flutter(p: Plan, lines: readonly { row?: Row; y: number }[]) {
  const next = random('flutter' + lines.length)
  const { flap } = p
  const name = p.fields.find((f) => f.key === 'name')!
  return lines.flatMap(({ row, y }, i): Mark[] => {
    const from = row ? [...row.node.short].length + 1 : 0
    if (from >= name.size || next() > 0.4) return []
    const x = name.x + (from + Math.floor(next() * (name.size - from))) * flap.step
    return [
      rect(x, y, flap.width, flap.height, { fill: board.ground }),
      g(
        alive('blink', { time: 7 + (i % 5) * 1.7, delay: next() * 12 }),
        flaps(flap, x, y, 1, board.upper, board.lower),
      ),
    ]
  })
}

/** The date of the model and the number of capabilities with each status, in large flaps. */
function header(c: Context, rows: readonly Row[], landed: number, unknown: number, alarm: string) {
  const number = (s: Status) => rows.filter((r) => r.status === s).length
  const { letter, quiet, wait } = board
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
            about: 'It needs one that comes later or never',
            fill: wait,
          },
        ]
      : []),
    ...(number('late')
      ? [{ value: number('late'), label: 'Late', about: 'Its last programme has ended', fill: alarm }]
      : []),
    { value: number('no flight'), label: 'No flight', about: 'No programme changes it', fill: alarm },
    { value: landed, label: 'Landed', about: 'At its target today', fill: quiet },
    ...(unknown
      ? [{ value: unknown, label: 'No data', about: 'No maturity or no target', fill: quiet }]
      : []),
  ]
  const date = today(c)
  // A tall and narrow board has two lines here, and three places in each line.
  const two = c.width < 760 && c.height > 700
  const size = Math.max(14, Math.min(34, (c.width * (two ? 2 : 1)) / 56))
  const big = flapOf(size, (s) => c.text.width('W', s, 600))
  const digits = Math.max(2, ...blocks.map((b) => String(b.value).length))
  const word = Math.max(12.5, size * 0.72),
    small = Math.max(12.5, Math.min(14, size * 0.46))
  const shift = date === undefined ? 0 : size * 9.6
  const start = date === undefined ? 0 : 1
  const each = two ? c.width / 3 : (c.width - shift) / blocks.length
  const texts = blocks.map((b) => c.text.wrap(b.about, small, each - digits * size - 16))
  const explain = texts.every((t) => t.length <= 2)
  const deep = explain ? Math.max(...texts.map((t) => t.length)) : 0
  const pitch = Math.max(big.height + 10, word * 0.86 + small * (0.4 + 1.1 * deep) + 10)
  if (date !== undefined)
    c.add(
      flaps(big, 0, 0, 8, board.upper, board.lower),
      letters(big, 0, 0, monthText(date), letter),
      hinges(big, 0, 0, 8),
    )
  blocks.forEach((b, i) => {
    const place = i + start
    const x = two ? (place % 3) * each : shift + i * each,
      y = two ? Math.floor(place / 3) * pitch : 0
    const value = String(b.value)
    const left = x + digits * size + 8
    const base = y + (explain ? word * 0.86 : big.height / 2 + word * 0.35)
    c.add(
      flaps(big, x, y, digits, board.upper, board.lower),
      letters(big, x + (digits - value.length) * size, y, value, b.fill),
      hinges(big, x, y, digits),
      c.label(left, base, b.label, word, { 'font-weight': 700, fill: b.fill }),
      explain && c.lines(left, base + small * 1.2, texts[i], small, small * 1.08, { fill: quiet }),
    )
  })
  return pitch * (two ? Math.ceil((blocks.length + start) / 3) : 1)
}

function tell(c: Context, set: ItemSet, flying: readonly Row[], grounded: readonly Row[], landed: number) {
  const names = (rows: readonly Row[]) => list(rows.map((r) => r.node.short))
  const nodes = (rows: readonly Row[]) => rows.map((r) => r.node)
  if (grounded.length) {
    const first = grounded[0]
    const one = grounded.length === 1
    c.find(
      count(grounded.length, 'capability') +
        (one ? ' has' : ' have') +
        ' a gap and no programme. ' +
        (one ? 'It is ' : c.has('importance') ? 'The most important one is ' : 'The largest gap is ') +
        first.node.short +
        ': from ' +
        decimal(first.now) +
        ' to ' +
        c.measure('target').text(first.goal) +
        '.',
      nodes(grounded),
    )
  }
  const slots = new Map<string, Row[]>()
  for (const r of flying) {
    const key = timeText(set, r.time)
    slots.set(key, [...(slots.get(key) ?? []), r])
  }
  const [when, most] = [...slots].sort((a, b) => b[1].length - a[1].length)[0] ?? []
  if (when && most && most.length > 2)
    c.find(
      most.length + ' of ' + count(flying.length, 'arrival') + ' come at the same time: ' + when + '.',
      nodes(most),
    )
  const late = flying.filter((r) => r.status === 'late')
  const next = flying.filter((r) => r.status !== 'late' && r.time !== undefined)
  if (late.length)
    c.find(
      count(late.length, 'capability') +
        (late.length === 1 ? ' is' : ' are') +
        ' late. The last programme has ended, and the gap is still there: ' +
        names(late) +
        '.',
      nodes(late),
    )
  else if (next.length) {
    const first = next.filter((r) => r.time === next[0].time)
    c.find(
      (first.length === 1 ? 'The next arrival is in ' : 'The next arrivals are in ') +
        timeText(set, next[0].time) +
        ': ' +
        names(first) +
        '.',
      nodes(first),
    )
  }
  const waits = flying.filter((r) => r.waits)
  if (waits.length)
    c.find(
      count(waits.length, 'arrival') +
        (waits.length === 1 ? ' waits' : ' wait') +
        ' for a capability that comes later or never: ' +
        names(waits) +
        '.',
      nodes(waits),
    )
  const open = flying.length + grounded.length
  if (!open) c.find('Each capability with data is at its target.')
  c.description =
    'A board of arrivals. ' +
    count(open, 'capability') +
    (open === 1 ? ' has' : ' have') +
    ' a gap to the target, and ' +
    landed +
    (landed === 1 ? ' does' : ' do') +
    ' not.'
}
