import { shareOf, shownCount } from '../model/count.js'
import type { Node } from '../model/types.js'
import { clamp, range } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import { circle, g, n, path, rect } from '../scene/node.js'
import type { Attrs, Mark } from '../scene/node.js'
import { mix } from '../scene/color.js'
import { groundOf } from '../scene/theme.js'
import { alive } from './alive.js'
import { plan } from './circuit-plan.js'
import type { Area, Chip, Part, Rest } from './circuit-plan.js'
import { insideOf } from './inside.js'
import { border, known, lower } from './parts.js'
import { count, defineView, list } from './view.js'
import type { Bound, Context } from './view.js'

const board = '#0A3D38'
/** The table under the board in the dark. */
const table = '#052321'
/** The field of a domain. */
const field = '#0E4842'
const copper = '#237566'
const gold = '#EDBD4B'
const black = '#0D1417'
const light = '#B9F56A'
const silk = '#E9F3EE'
/** The colour of a problem in a dark world. It stands on an open switch. */
const orange = '#F2935A'
/** A chip with little work for AI. */
const dim = '#0C2B2A'

type Kind = 'start' | 'prepare' | 'leave'

export const circuit = defineView({
  id: 'circuit',
  title: 'Circuit board',
  question: 'Where can AI help, and are we ready for it?',
  family: 'quality',
  limit: 130,
  guide:
    'Each chip is a capability, and its bar shows the work that AI can do. Bright chips can start now. The green lines go to the best places to start. An open switch shows that a capability is not ready.',
  aspect: 1.6,
  // The board is a thing on a table, so the ground of the page stays round it.
  ground: (t) => groundOf(t, t.ground, table),
  channels: [
    {
      key: 'automation',
      label: 'Work that AI can do',
      kind: 'measure',
      roles: ['automation'],
      hint: 'Add the part of the work that AI can do, from 0 to 100, for each capability.',
    },
    {
      key: 'ready',
      label: 'Readiness',
      kind: 'measure',
      roles: ['maturity', 'aspect'],
      hint: 'Add the maturity of each capability, or the quality of its data.',
    },
    {
      key: 'weight',
      label: 'Importance',
      kind: 'measure',
      roles: ['importance'],
      optional: true,
      hint: 'Add the importance. It helps to choose where to start.',
    },
  ],
  params: (data) => {
    const m = data.measure('ready')
    const span = m.high - m.low
    const step = span <= 10 ? 0.5 : span / 20
    return [
      {
        key: 'border',
        label: 'Ready from',
        type: 'range',
        min: m.low,
        max: m.high,
        step,
        default: m.low + Math.round(span / 2 / step) * step,
        unit: m.unit,
      },
    ]
  },
  draw(c) {
    const work = c.measure('automation')
    const level = c.measure('ready')
    const weight = c.maybe('weight')
    const limit = c.range('border')
    const values = known(c.atlas.leaves, work)
    const wish = border(
      values.map((v) => v.value),
      work.low + (work.high - work.low) * 0.6,
    )
    const high = work.high - work.low >= 50 ? Math.floor(wish) : wish
    const ready = (l: Node) => (level.of(l) ?? -Infinity) >= limit
    const much = (l: Node) => (work.of(l) ?? -Infinity) >= high
    const kind = (l: Node): Kind => (much(l) ? (ready(l) ? 'start' : 'prepare') : 'leave')
    const gain = (l: Node) => (work.part(l) ?? 0) * (0.2 + (weight?.part(l) ?? 0.8))
    const by = (a: Node, b: Node) => gain(b) - gain(a) || (work.of(b) ?? 0) - (work.of(a) ?? 0)

    const domains = c.atlas.domains
    /** The smallest size for the name of a domain. */
    const smallest = c.width < 1000 ? 8 : 10.5
    const partOf = (node: Node, leaves: Node[]): Part => ({
      node,
      leaves,
      much: leaves.filter(much).length,
      title: c.text.width(node.short, smallest, 600) + 77,
    })
    const parts =
      domains.length > 1
        ? domains.map((d) => partOf(d, [...d.leaves].sort(by)))
        : [0, 1].map((k) =>
            partOf(
              domains[0],
              [...domains[0].leaves].sort(by).filter((_, i) => i % 2 === k),
            ),
          )
    const title = c.height > 600 ? 26 : 18
    const foot = c.height > 600 ? 20 : 12
    const least = c.width < 1000 ? 7.5 : 9.5
    const fits = roomFor(c, least)
    const p = c.keep(['plan', work.id, level.id, weight?.id, limit].join(' '), () =>
      plan(
        c.width,
        c.height,
        parts.filter((x) => x.leaves.length),
        title,
        foot,
        (nodes, w, h) => {
          const some =
            nodes.length > 160 ? nodes.filter((_, i) => i % Math.ceil(nodes.length / 160) === 0) : nodes
          return some.filter((x) => fits(x, w, h)).length / Math.max(1, some.length)
        },
      ),
    )

    // All domain names have one size, in which the longest one fits when that is possible.
    const whole = (a: Area, size: number) => c.text.width(a.node.short, size, 600) <= a.box.width - 77
    const size = Math.max(
      smallest,
      Math.min(
        title > 20 ? 14.5 : 11.5,
        ...p.areas.map((a) => (a.box.width - 77) / c.text.width(a.node.short, 1, 600)),
      ),
    )
    c.add(
      boardMark(c.width, c.height, foot),
      stitches(c.width, c.height - foot),
      p.areas.map((a) => areaMark(c, a, title, size, p.areas)),
      p.gaps.map(smallParts),
      fingers(c.width, c.height, foot),
    )
    // Traces that stand close together are thinner, so that each one stays a line of its own.
    const thin = p.pitch < 2.8 ? 1.4 : 1.8
    const d = (q: readonly Point[]) => 'M' + q.map((v) => n(v[0]) + ' ' + n(v[1])).join('L')
    const wire = (chips: readonly Chip[], attrs: Attrs) =>
      path(chips.map((x) => d(x.trace)).join(''), {
        fill: 'none',
        'stroke-width': thin,
        'stroke-linejoin': 'round',
        ...attrs,
      })
    const open = p.chips
      .filter((x) => !ready(x.node))
      .map((x): Chip => {
        const [px, py] = x.trace[x.trace.length - 1]
        return { ...x, trace: [...x.trace.slice(0, -1), [px + x.side * p.reach, py]] }
      })
    const live = p.chips.filter((x) => ready(x.node))
    const top = c.atlas.leaves.filter((l) => kind(l) === 'start').sort(by)
    const wait = c.atlas.leaves.filter((l) => kind(l) === 'prepare').sort(by)
    // The list on the processor has these, so the board shows the way to them.
    const first = top.slice(0, 5)
    const lit = p.chips.filter((x) => first.includes(x.node))
    c.add(
      wire(open, { stroke: copper }),
      wire(live, { stroke: gold }),
      wire(lit, { stroke: board, 'stroke-width': 6.5 }),
      wire(lit, { stroke: light, 'stroke-width': 3 }),
      // Small lights run from the processor to these chips.
      wire(lit, {
        stroke: '#FFFFFF',
        'stroke-width': 3,
        'stroke-dasharray': '7 113',
        'stroke-dashoffset': -40,
        // One dash and one space further, so that the movement has no jump.
        ...alive('run', { time: 5, by: 160 }),
      }),
      p.chips.map((chip) =>
        chipMark(
          c,
          chip,
          kind(chip.node),
          ready(chip.node),
          work,
          least,
          p.reach,
          first.includes(chip.node),
        ),
      ),
      p.rest.map((r) => restMark(c, r, kind, ready, p.rest)),
    )
    const order = [...top, ...wait]
    for (const l of c.atlas.leaves) {
      const now = kind(l)
      c.note(
        l,
        'AI',
        now === 'start' ? 'Can start now' : now === 'prepare' ? 'Must improve first' : 'Less work for AI',
      )
      if (now === 'start') c.note(l, 'Place in the list', order.indexOf(l) + 1 + ' of ' + top.length)
    }
    const unknown = wait.some((l) => level.of(l) === undefined)
    c.add(
      processorMark(c, p.processor, p.pins, top.length ? top : wait, top.length > 0, work, weight),
      sign(
        c,
        p.left,
        top.length,
        'can start now',
        'AI can do ' +
          share100(work, high) +
          ' or more, and ' +
          (top.length === 1 ? 'it is' : 'they are') +
          ' ready.',
        light,
        -1,
      ),
      sign(
        c,
        p.right,
        wait.length,
        'must improve first',
        'AI can do ' +
          share100(work, high) +
          ' or more, but ' +
          (wait.length === 1 ? 'it is' : 'they are') +
          ' not ready' +
          (unknown ? ', or not known.' : '.'),
        orange,
        1,
      ),
    )
    if (p.areas.some((a) => !whole(a, size))) c.domainLegend()
    legend(c, level, limit)
    tell(c, work, level, high, top, wait)
    c.description =
      'A circuit board. ' +
      shownCount(c.atlas, p.chips.length) +
      (p.chips.length === 1 ? ' is a chip' : ' are chips') +
      ' round a processor. ' +
      top.length +
      ' of them can start now.'
  },
})

/** A part of the work. Many models give it from 0 to 100 without a unit. */
const share100 = (work: Bound, value: number | undefined) =>
  work.text(value) + (value !== undefined && !work.unit && work.high === 100 ? '%' : '')
/** The same for one capability. A combined value has many digits, and whole ones are easier to compare. */
const about = (work: Bound, node: Node) => {
  const v = work.of(node)
  return share100(work, v !== undefined && work.high - work.low >= 50 ? Math.round(v) : v)
}

/** The place of a domain: a lighter field with a white line round it, open to the processor. */
function areaMark(c: Context, a: Area, title: number, size: number, all: readonly Area[]): Mark {
  const { x, y, width, height } = a.box
  const [x0, x1] = [x + 5, x + width - 5]
  const out = a.above ? y + title * 0.45 : y + height - title * 0.45
  const near = a.above ? y + height + 4 : y - 4
  const s = a.above ? 1 : -1
  // A corner of the board keeps its room for a screw.
  const row = all.filter((b) => b.above === a.above)
  const cut0 = row.some((b) => b.box.x < x - 1) ? 7 : 24,
    cut1 = row.some((b) => b.box.x > x + 1) ? 7 : 24
  const room = c.text.cut(a.node.short, size, width - 46 - cut0 - cut1, 600)
  // A part of a name says less than the colour, which is in the legend then.
  const name = room === a.node.short ? room : ''
  const long = c.text.width(name, size, 600)
  const hue = c.color(a.node)
  const from = x0 + cut0 + 10,
    to = from + 16 + long + 7
  const go = (...q: Point[]) => q.map((v) => n(v[0]) + ' ' + n(v[1])).join('L')
  const first: Point[] = [
      [x0, near],
      [x0, out + s * cut0],
      [x0 + cut0, out],
    ],
    last: Point[] = [
      [x1 - cut1, out],
      [x1, out + s * cut1],
      [x1, near],
    ]
  return c.cap(
    a.node,
    { x: x0, y: Math.min(out, near), width: x1 - x0, height: Math.abs(near - out) },
    { 'data-group': 1 },
    path('M' + go(...first, ...last) + 'Z', { fill: field, 'data-mark': 1 }),
    path('M' + go(...first, [from - 7, out]) + 'M' + go([Math.min(to, x1 - cut1), out], ...last), {
      fill: 'none',
      stroke: silk,
      'stroke-opacity': 0.6,
      'stroke-width': 1.3,
    }),
    rect(from, out - 5, 10, 10, {
      rx: 2,
      fill: c.given(hue) ? hue : mix(hue, '#FFFFFF', c.theme.dark ? 0.1 : 0.25),
      stroke: c.rim(hue, field),
    }),
    c.label(from + 16, out + size * 0.35, name, size, { 'font-weight': 600, fill: silk }),
  )
}

/** Holes for the screws, and the small holes that join the two sides of the board. */
function stitches(width: number, height: number): Mark[] {
  const dots: string[] = []
  const dot = (x: number, y: number) =>
    dots.push('M' + n(x - 1.3) + ' ' + n(y) + 'a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0 -2.6 0')
  const count = Math.floor((height - 80) / 22)
  for (let i = 0; i <= count; i++) for (const x of [-4, width + 4]) dot(x, 40 + (i * (height - 80)) / count)
  return [
    path(dots.join(''), { fill: gold, 'fill-opacity': 0.5 }),
    ...[
      [8, 10],
      [width - 8, 10],
      [8, height - 10],
      [width - 8, height - 10],
    ].map(([x, y]) => circle(x, y, 7, { fill: '#04201D', stroke: gold, 'stroke-width': 4 })),
  ]
}

/** The contacts at the lower edge of the board: where each one is, with a free place for the key. */
function contacts(width: number) {
  const all = Math.floor((width - 90) / 13)
  const from = (width - all * 13) / 2
  const skip = Math.round(all * 0.31)
  return { from, all, skip }
}

/** The board with its lower edge, which goes into a slot. */
function boardMark(width: number, height: number, foot: number): Mark {
  const [x0, x1, y0, y1] = [-9, width + 9, -8, height - foot + 3]
  const { from, all, skip } = contacts(width)
  const low = height + 3
  const r = 12
  /** One part of the lower edge, from right to left. */
  const tab = (right: number, left: number) => [
    [right, y1],
    [right, low - 4],
    [right - 4, low],
    [left + 4, low],
    [left, low - 4],
    [left, y1],
  ]
  const key = from + skip * 13
  const edge = [...tab(from + all * 13 + 5, key + 21), ...tab(key + 5, from - 5)]
  const p = (x: number, y: number) => n(x) + ' ' + n(y)
  return path(
    [
      'M' + p(x0 + r, y0),
      'L' + p(x1 - r, y0),
      'Q' + p(x1, y0) + ' ' + p(x1, y0 + r),
      'L' + p(x1, y1 - r),
      'Q' + p(x1, y1) + ' ' + p(x1 - r, y1),
      ...edge.map(([x, y]) => 'L' + p(x, y)),
      'L' + p(x0 + r, y1),
      'Q' + p(x0, y1) + ' ' + p(x0, y1 - r),
      'L' + p(x0, y0 + r),
      'Q' + p(x0, y0) + ' ' + p(x0 + r, y0) + 'Z',
    ].join(''),
    { fill: board, stroke: '#1C6A5F', 'stroke-width': 1.6 },
  )
}

/** The gold contacts at the edge of the board. */
function fingers(width: number, height: number, foot: number): Mark {
  const { from, all, skip } = contacts(width)
  return path(
    range(all)
      .filter((i) => i !== skip && i !== skip + 1)
      .map((i) => 'M' + n(from + i * 13 + 2) + ' ' + n(height - foot + 5) + 'h9v' + n(foot - 4) + 'h-9Z')
      .join(''),
    { fill: gold },
  )
}

/** Small parts where a column has no chip. They are only for the picture. */
function smallParts(b: Box): Mark {
  const count = Math.min(5, Math.floor(b.width / 14))
  const [w, h] = [6, Math.min(15, b.height * 0.42)]
  const y = b.y + (b.height - h) / 2
  const x = (i: number) => b.x + b.width / 2 + (i - (count - 1) / 2) * 12 - w / 2
  const all = (top: number, tall: number) =>
    range(count)
      .map((i) => 'M' + n(x(i)) + ' ' + n(top) + 'h' + w + 'v' + n(tall) + 'h-' + w + 'Z')
      .join('')
  return g({}, path(all(y, h), { fill: '#7F9C95' }), path(all(y + h * 0.25, h * 0.5), { fill: '#0A2624' }))
}

/** A number with its meaning, printed on the board. */
function sign(
  c: Context,
  b: Box,
  value: number,
  what: string,
  why: string,
  color: string,
  way: -1 | 1,
): Mark | undefined {
  const size = Math.min(62, b.height * 0.86)
  if (size < 16) return undefined
  const big = String(value)
  const w = c.text.width(big, size, 700)
  const room = b.width - w - 40
  // Beside a narrow processor, the words stand below the number.
  if (room < 74) {
    const wide = Math.max(30, b.width - 16)
    const words = c.text.place(what, {
      width: wide,
      height: b.height * 0.56,
      max: Math.min(13, b.height * 0.17),
      min: 8,
      weight: 700,
      lines: 3,
    })
    const tall = Math.min(size, (wide / w) * size, (b.height - words.height - 6) / 0.8)
    const x = b.x + b.width / 2 - way * 3
    const y = b.y + (b.height - tall * 0.8 - words.height - 6) / 2
    const middle = { 'text-anchor': 'middle', 'font-weight': 700 }
    return g(
      {},
      c.label(x, y + tall * 0.74, big, tall, { ...middle, fill: color }),
      c.block(x, y + tall * 0.8 + 6 + words.height / 2, words, { ...middle, fill: silk }),
    )
  }
  const head = Math.min(20, size * 0.42, room / c.text.width(what, 1, 700))
  // One line is better than two, also when it is a little smaller.
  const most = Math.min(13.5, size * 0.3)
  const one = room / c.text.width(why, 1)
  const small = one >= 10 ? Math.min(most, one) : most
  const all = small >= 9.5 ? c.text.wrap(why, small, room + 0.1) : []
  // The sentence is also in the findings, so it can go when it is higher than the free space.
  const lines = head + all.length * small * 1.22 <= b.height - 6 ? all : []
  const wide = Math.max(c.text.width(what, head, 700), ...lines.map((l) => c.text.width(l, small)))
  const x = way < 0 ? b.x + 30 : b.x + Math.max(10, b.width - 30 - w - 12 - wide)
  const y = b.y + b.height / 2
  const leading = small * 1.22
  const block = head + lines.length * leading
  const first = y - block / 2 + head * 0.82
  return g(
    {},
    c.label(x, y + size * 0.355, big, size, {
      'font-weight': 700,
      fill: color,
      'letter-spacing': '-0.02em',
    }),
    c.label(x + w + 12, first, what, head, { 'font-weight': 700, fill: silk }),
    lines.length > 0 &&
      c.lines(x + w + 12, first + leading * 1.1, lines, small, leading, { fill: '#BFD8D0' }),
  )
}

/** Does the name fit on a chip of this size? The narrowest space for each number of lines is known. */
function roomFor(c: Context, size: number) {
  const known = new Map<string, number[]>()
  const needs = (name: string) => {
    const words = name.split(/\s+/)
    const widths = words
      .flatMap((_, i) => words.slice(i).map((_, k) => words.slice(i, i + k + 1).join(' ')))
      .map((t) => c.text.width(t, size, 700) + 0.01)
      .sort((a, b) => a - b)
    const own = [1, 2, 3].map(
      (lines) =>
        widths.find((w) => {
          const all = c.text.wrap(name, size, w, 700)
          return all.length <= lines && all.every((l) => c.text.width(l, size, 700) <= w)
        }) ?? Infinity,
    )
    known.set(name, own)
    return own
  }
  return (node: Node, width: number, height: number) => {
    const lines = Math.min(3, Math.floor(roomOn(height) / size + 1e-6))
    const own = known.get(node.short) ?? needs(node.short)
    return lines > 0 && own[lines - 1] <= width - sideOn(height)
  }
}

/** The chips without a name: one small chip for each capability, the ones that can start now first. */
function restMark(
  c: Context,
  r: Rest,
  kind: (l: Node) => Kind,
  ready: (l: Node) => boolean,
  all: readonly Rest[],
): Mark {
  const size = clamp(r.box.height * 0.42, 7.5, 12)
  const narrow = all.some((x) => x.box.width < 100)
  const words = (x: Rest) => (narrow ? ['+' + x.nodes.length] : ['and', x.nodes.length + ' more'])
  const word = Math.max(...all.map((x) => c.text.width(words(x).at(-1)!, size, 600))) + (narrow ? 6 : 12)
  // One size for all domains: the largest one at which each domain has room.
  const across = (x: Rest, h: number) => Math.max(1, Math.floor((x.box.width - word) / (h * 1.42)))
  let pitch = Math.min(16, r.box.height)
  while (
    pitch > 1.5 &&
    all.some((x) => Math.floor(x.box.height / pitch) * across(x, pitch) < x.nodes.length)
  )
    pitch -= 0.25
  const columns = across(r, pitch)
  const [w, h] = [pitch * 1.42 * 0.72, pitch * 0.62]
  const order: Kind[] = ['start', 'prepare', 'leave']
  const nodes = order.flatMap((k) => r.nodes.filter((l) => kind(l) === k))
  const lines = Math.ceil(nodes.length / columns)
  const top = r.box.y + (r.box.height - lines * pitch) / 2 + (pitch - h) / 2
  const mid = r.box.y + r.box.height / 2
  return g(
    {},
    c.lines(r.box.x, mid + size * (narrow ? 0.35 : -0.2), words(r), size, size * 1.12, {
      fill: silk,
      'font-weight': 600,
    }),
    nodes.map((l, i) => {
      const x = r.box.x + word + (i % columns) * pitch * 1.42,
        y = top + Math.floor(i / columns) * pitch
      const k = kind(l)
      const pin = Math.max(0.8, h * 0.17)
      const legs = range(3)
        .map(
          (j) =>
            'M' +
            n(x + w * (0.12 + j * 0.3)) +
            ' ' +
            n(y - pin) +
            'h' +
            n(w * 0.16) +
            'v' +
            n(h + 2 * pin) +
            'h' +
            n(-w * 0.16) +
            'Z',
        )
        .join('')
      return c.cap(
        l,
        { x, y, width: w, height: h },
        {},
        pitch > 5 && path(legs, { fill: ready(l) ? gold : '#5C7A76' }),
        rect(x, y, w, h, {
          rx: Math.min(1.5, h * 0.2),
          fill: k === 'start' ? light : k === 'prepare' ? (pitch > 7 ? black : orange) : dim,
          stroke: k === 'prepare' && pitch > 7 ? orange : null,
          'stroke-width': k === 'prepare' && pitch > 7 ? 1.2 : null,
          'data-mark': 1,
        }),
      )
    }),
  )
}

const barOn = (h: number) => Math.max(3, Math.min(7, h * 0.14))
/** The height for the name on a chip. */
const roomOn = (h: number) => h - barOn(h) - (h < 34 ? 3 : h < 50 ? 8.5 : 10)
/** The space at the left and the right of the name together. */
const sideOn = (h: number) => (h < 34 ? 6 : 9)

/** A chip with its name, its bar of ten lamps, and gold pins when it has power. */
function chipMark(
  c: Context,
  chip: Chip,
  kind: Kind,
  on: boolean,
  work: Bound,
  least: number,
  reach: number,
  first: boolean,
): Mark {
  const { x, y, width: w, height: h } = chip.box
  const face = kind === 'start' ? light : kind === 'prepare' ? black : dim
  const ink = kind === 'start' ? black : kind === 'prepare' ? '#FFFFFF' : '#A9C7C0'
  const legs = Math.max(3, Math.round(w / 15))
  const pins = range(legs)
    .map((i) => {
      const px = x + ((i + 0.5) * w) / legs - 2.2
      return 'M' + n(px) + ' ' + n(y - 3) + 'h4.4v' + n(h + 6) + 'h-4.4Z'
    })
    .join('')
  const bar = barOn(h),
    room = roomOn(h)
  const tight = h < 34
  const size = {
    width: w - sideOn(h),
    height: room,
    // Narrow chips have names of almost one size.
    max: tight || w < 78 ? least + 1.5 : Math.max(12.5, Math.min(26, h * 0.2)),
    min: least,
    weight: kind === 'leave' ? 500 : 700,
    lines: 3,
    leading: 1,
  }
  const name =
    c.text.fit(chip.node.short, size) ??
    (room >= least && w > 46 ? c.text.place(chip.node.short, size) : undefined)
  const part = work.part(chip.node) ?? 0
  const cell = (w - 12) / 10
  const [bx, by] = [x + 6, y + h - bar - (tight ? 2 : 5)]
  const lit: string[] = [],
    dark: string[] = []
  range(10).forEach((i) => {
    const k = Math.max(0, Math.min(1, part * 10 - i))
    const px = bx + i * cell
    if (k > 0.01)
      lit.push(
        'M' +
          n(px) +
          ' ' +
          n(by) +
          'h' +
          n((cell - 1.6) * k) +
          'v' +
          n(bar) +
          'h' +
          n(-(cell - 1.6) * k) +
          'Z',
      )
    if (k < 0.99)
      dark.push(
        'M' + n(px) + ' ' + n(by) + 'h' + n(cell - 1.6) + 'v' + n(bar) + 'h' + n(-(cell - 1.6)) + 'Z',
      )
  })
  const sx = chip.side < 0 ? x : x + w
  const cy = y + h / 2
  const dot = reach > 10 ? 2.4 : 1.8
  return c.cap(
    chip.node,
    chip.box,
    {},
    path(pins, { fill: on ? gold : '#5C7A76' }),
    rect(x, y, w, h, {
      rx: 3,
      fill: face,
      stroke: kind === 'prepare' ? orange : first ? '#FFFFFF' : null,
      'stroke-width': kind === 'prepare' ? 1.6 : first ? 2.6 : null,
      'data-mark': 1,
    }),
    name &&
      c.block(x + w / 2, y + (tight ? 1 : 3.5) + room / 2, name, {
        fill: ink,
        'font-weight': kind === 'leave' ? 500 : 700,
      }),
    path(dark.join(''), { fill: ink, 'fill-opacity': 0.16 }),
    on
      ? path(lit.join(''), { fill: kind === 'start' ? black : light })
      : path(lit.join(''), { fill: kind === 'prepare' ? orange : '#6F918B', 'fill-opacity': 0.9 }),
    on
      ? circle(sx + chip.side * 3, cy, first ? 3.4 : 2.6, { fill: first ? light : gold })
      : [
          path(
            'M' +
              n(sx + chip.side * reach) +
              ' ' +
              n(cy) +
              'l' +
              n(-chip.side * reach * 0.64) +
              ' ' +
              n(-reach * 0.57),
            {
              stroke: orange,
              'stroke-width': 1.8,
              'stroke-linecap': 'round',
              fill: 'none',
            },
          ),
          circle(sx + chip.side * reach, cy, dot, { fill: orange }),
          circle(sx + chip.side * dot, cy, dot, { fill: orange }),
        ],
  )
}

function processorMark(
  c: Context,
  b: Box,
  pins: readonly { at: Point; way: Point }[],
  nodes: readonly Node[],
  start: boolean,
  work: Bound,
  weight?: Bound,
): Mark {
  const legs = pins
    .map(({ at, way }) =>
      way[0]
        ? 'M' + n(at[0]) + ' ' + n(at[1] - 1.2) + 'h' + n(way[0] * 9) + 'v2.4h' + n(-way[0] * 9) + 'Z'
        : 'M' + n(at[0] - 1.2) + ' ' + n(at[1]) + 'v' + n(way[1] * 9) + 'h2.4v' + n(-way[1] * 9) + 'Z',
    )
    .join('')
  const rows = nodes.slice(0, 5)
  const wide = b.width > 300
  const big = Math.min(19, b.height * 0.115)
  // A small processor has a thin edge, so that the list keeps its size.
  const edge = b.height < 120 ? 5 : 8
  const pitch = Math.min(31, (b.height - edge * 2 - Math.max(6, b.height * 0.12) - big * 1.5) / 5)
  const x = b.x + (wide ? 30 : 16),
    right = b.x + b.width - (wide ? 30 : 16)
  const value = start ? light : orange
  // The same words as in the legend. "Start here" would be a second start in a deck about something else.
  const head = start ? 'Can start now' : nodes.length ? 'Must improve first' : 'Nothing to start'

  // The order of the list comes from two values, so a wide list shows both.
  const small = Math.min(13, b.height * 0.075)
  const last = Math.max(3.4 * small, c.text.width(work.label, small))
  const second = right - last - 26
  const room = second - x - c.text.width(head, big, 700) - 20
  const title = [weight?.label, 'Importance'].find((t) => t && c.text.width(t, small) <= room)
  const both = wide && !!weight && !!title
  const share = c.text.width('100%', 1, 700)
  const fold = b.height < 120 ? 10 : 17
  // One size for all names, so that the longest one fits.
  const size = Math.max(
    c.width < 1000 ? 7.5 : 9.5,
    Math.min(
      16,
      b.height * 0.092,
      ...rows.map((l) =>
        both
          ? (second - x - 24) / (c.text.width(l.short, 1, 600) + 0.6)
          : (right - x - 10) / (c.text.width(l.short, 1, 600) + share),
      ),
    ),
  )
  // Combined values have a decimal. Then all numbers of the column have one, so that they line up.
  const whole = rows.every((l) => Math.abs((weight?.of(l) ?? 0) % 1) < 0.05)
  const number = (l: Node) => {
    const v = weight?.of(l)
    return v === undefined || whole ? (weight?.text(v) ?? '') : v.toFixed(1)
  }
  const from = b.y + (b.height - big * 1.6 - pitch * Math.max(1, rows.length)) / 2
  const quiet = { 'text-anchor': 'end', fill: '#A9C7C0' }
  return g(
    {},
    path(legs, { fill: gold }),
    rect(b.x, b.y, b.width, b.height, { rx: 7, fill: black }),
    rect(b.x + edge, b.y + edge, b.width - edge * 2, b.height - edge * 2, { rx: 4, fill: '#172227' }),
    path(
      'M' + n(b.x + edge) + ' ' + n(b.y + edge + fold) + 'v' + n(4 - fold) + 'l4-4h' + n(fold - 4) + 'Z',
      { fill: gold },
    ),
    c.label(x, from + big, head, big, { 'font-weight': 700, fill: nodes.length ? value : silk }),
    wide && rows.length > 0 && c.label(right, from + big, work.label, small, quiet),
    both && rows.length > 0 && c.label(second, from + big, title, small, quiet),
    rows.map((l, i) => {
      const y = from + big * 1.6 + i * pitch
      const line = y + pitch / 2 + size * 0.36
      const text = about(work, l)
      const free = both ? second - x - 24 : right - x - c.text.width(text, size, 700) - 12
      return g(
        { 'data-cap': l.id },
        rect(x, y, right - x, pitch, { fill: black, 'fill-opacity': 0 }),
        path('M' + n(x) + ' ' + n(y) + 'H' + n(right), { stroke: '#33444A', 'stroke-width': 1 }),
        c.label(x, line, c.text.cut(l.short, size, free, 600), size, { fill: silk, 'font-weight': 600 }),
        both &&
          c.label(second, line, number(l), size, {
            fill: silk,
            'text-anchor': 'end',
            'font-weight': 600,
          }),
        c.label(right, line, text, size, { fill: value, 'text-anchor': 'end', 'font-weight': 700 }),
      )
    }),
  )
}

/** Small drawings that explain the three kinds of chip and the switch. */
function legend(c: Context, level: Bound, limit: number) {
  const chip = (fill: string, stroke: string | null, pins: string) => [
    path(
      range(3)
        .map((i) => 'M' + (6 + i * 9) + ' 4h4v16h-4Z')
        .join(''),
      { fill: pins },
    ),
    rect(2, 6.5, 32, 11, { rx: 2, fill, stroke, 'stroke-width': 1.5 }),
  ]
  const art = (label: string, marks: Mark[]) =>
    c.legends.push({ type: 'art', label, width: 36, height: 24, marks })
  art('Can start now', chip(light, null, gold))
  art('Must improve first', chip(black, orange, '#5C7A76'))
  art('Less work for AI', chip(dim, null, '#5C7A76'))
  const line = { fill: 'none', 'stroke-width': 1.8, 'stroke-linecap': 'round' } as const
  art('Ready: ' + lower(level.label) + ' ' + level.text(limit) + ' or more', [
    path('M2 12H32', { ...line, stroke: gold }),
    circle(32, 12, 2.6, { fill: gold }),
  ])
  const missing = c.atlas.leaves.some((l) => level.of(l) === undefined)
  art(missing ? 'Not ready, or not known' : 'Not ready', [
    path('M2 12H19', { ...line, stroke: copper }),
    path('M19 12L28 4', { ...line, stroke: orange }),
    circle(19, 12, 2.4, { fill: orange }),
    circle(31, 12, 2.4, { fill: orange }),
  ])
}

function tell(
  c: Context,
  work: Bound,
  level: Bound,
  high: number,
  top: readonly Node[],
  wait: readonly Node[],
) {
  const all = top.length + wait.length
  const known = c.atlas.leaves.filter((l) => work.of(l) !== undefined).length
  if (!all) {
    c.find('No capability has a value for the work that AI can do.')
    return
  }
  const state =
    all === 1
      ? top.length
        ? 'It is ready.'
        : 'It is not ready.'
      : top.length === all
        ? (all === 2 ? 'Both' : 'All') + ' are ready.'
        : top.length
          ? top.length + ' of them ' + (top.length === 1 ? 'is' : 'are') + ' ready.'
          : (all === 2 ? 'Neither' : 'None') + ' of them is ready.'
  c.find(
    'AI can do ' +
      share100(work, high) +
      ' or more of the work in ' +
      shareOf(c.atlas, all, known) +
      '. ' +
      state,
    [...top, ...wait],
  )
  if (top.length) {
    // The same name can come from two parts of a large organisation.
    const names = [...new Set(top.map((l) => l.short))].slice(0, 3)
    c.find(
      'Start with ' + list(names) + '.',
      names.map((x) => top.find((l) => l.short === x)!),
    )
  }
  if (wait.length) {
    const [l] = wait
    const now = level.of(l)
    c.find(
      (top.length ? 'Not yet: ' : 'Improve ') +
        l.short +
        (top.length ? '' : ' first') +
        '. AI can do ' +
        about(work, l) +
        ' of the work, but the ' +
        lower(level.label) +
        (now === undefined ? ' is not known.' : ' is ' + level.text(now) + '.'),
      [l],
    )
  }
  tellInside(c, high, wait)
  // The domain where the largest part of the chips with much work has no power.
  const part = (x: { off: Node[]; on: Node[] }) => x.off.length / (x.off.length + x.on.length)
  const [most] = c.atlas.domains
    .map((d) => ({ d, off: wait.filter((l) => l.domain === d), on: top.filter((l) => l.domain === d) }))
    .filter((x) => x.off.length > 1)
    .sort((a, b) => part(b) - part(a) || b.off.length - a.off.length)
  if (most && c.atlas.domains.length > 1 && c.findings.length < 4)
    c.find(
      most.on.length
        ? most.d.short +
            ' has the largest part that is not ready: ' +
            most.off.length +
            ' of the ' +
            (most.off.length + most.on.length) +
            ' capabilities where AI can do much.'
        : most.d.short +
            ' cannot start now: none of its ' +
            most.off.length +
            ' capabilities where AI can do much is ' +
            (most.off.some((l) => level.of(l) === undefined) ? 'known to be ready.' : 'ready.'),
      most.off,
    )
}

/** A chip that must improve first can have parts that are ready now. */
function tellInside(c: Context, high: number, wait: readonly Node[]) {
  const inside = insideOf(c, 'automation', 'ready')
  if (!inside || !wait.length) return
  const work = inside.data.measure('automation'),
    level = inside.data.measure('ready'),
    weight = inside.data.maybe('weight')
  const held = new Set(wait)
  const gain = (l: Node) => (work.part(l) ?? 0) * (0.2 + (weight?.part(l) ?? 0.8))
  const start = inside.leaves
    .filter((l) => held.has(inside.holder(l)))
    .filter((l) => (work.of(l) ?? -Infinity) >= high && (level.of(l) ?? -Infinity) >= c.range('border'))
    .sort((a, b) => gain(b) - gain(a))
  if (!start.length) return
  const holders = new Set(start.map(inside.holder))
  c.find(
    (wait.length === 1
      ? 'In the capability that must improve first, a part is ready now: '
      : `In ${holders.size === wait.length ? 'all ' : holders.size + ' of the '}${wait.length} capabilities that must improve first, a part is ready now, such as `) +
      inside.name(start[0]) +
      '.',
    [...holders],
  )
}
