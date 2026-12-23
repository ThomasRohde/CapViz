import type { Node } from '../model/types.js'
import { range } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import { circle, g, n, path, rect } from '../scene/node.js'
import type { Attrs, Mark } from '../scene/node.js'
import { mix } from '../scene/color.js'
import { alive } from './alive.js'
import { plan } from './circuit-plan.js'
import type { Area, Chip } from './circuit-plan.js'
import { border, known, lower } from './parts.js'
import { count, defineView, list } from './view.js'
import type { Bound, Context } from './view.js'

const board = '#0A3D38'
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
    'Each chip is a capability. Its bar shows the work that AI can do. Important chips with much work are near the processor. Bright chips can start now. An open switch shows that a capability is not ready.',
  aspect: 1.6,
  ground: () => board,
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
    const high = border(
      values.map((v) => v.value),
      work.low + (work.high - work.low) * 0.6,
    )
    const ready = (l: Node) => (level.of(l) ?? -Infinity) >= limit
    const much = (l: Node) => (work.of(l) ?? -Infinity) >= high
    const kind = (l: Node): Kind => (much(l) ? (ready(l) ? 'start' : 'prepare') : 'leave')
    const gain = (l: Node) => (work.part(l) ?? 0) * (0.2 + (weight?.part(l) ?? 0.8))
    const by = (a: Node, b: Node) => gain(b) - gain(a) || (work.of(b) ?? 0) - (work.of(a) ?? 0)

    const domains = c.atlas.domains
    const parts =
      domains.length > 1
        ? domains.map((d) => ({ node: d, leaves: [...d.leaves].sort(by) }))
        : [0, 1].map((k) => ({
            node: domains[0],
            leaves: [...domains[0].leaves].sort(by).filter((_, i) => i % 2 === k),
          }))
    const title = c.height > 600 ? 26 : 18
    const foot = c.height > 600 ? 20 : 12
    const least = c.width < 1000 ? 7.5 : 9.5
    const named = [...new Set(c.atlas.leaves.map((l) => l.short))].slice(0, 130)
    const p = plan(
      c.width,
      c.height,
      parts.filter((x) => x.leaves.length),
      title,
      foot,
      (w, h) => {
        const size = {
          width: w - 9,
          height: roomOn(h),
          max: least,
          min: least,
          weight: 700,
          lines: 2,
          leading: 1,
        }
        return named.filter((x) => c.text.fit(x, size)).length / named.length
      },
    )

    // All domain names have one size, in which the longest one fits when that is possible.
    const smallest = c.width < 1000 ? 8 : 10.5
    const fits = (a: Area, size: number) => c.text.width(a.node.short, size, 600) <= a.box.width - 77
    const size = Math.max(
      smallest,
      Math.min(
        title > 20 ? 14.5 : 11.5,
        ...p.areas.map((a) => (a.box.width - 77) / c.text.width(a.node.short, 1, 600)),
      ),
    )
    c.add(
      stitches(c.width, c.height - foot),
      p.areas.map((a) => areaMark(c, a, title, size, p.areas)),
      p.gaps.map(smallParts),
      fingers(c.width, c.height, foot),
    )
    const d = (q: readonly Point[]) => 'M' + q.map((v) => n(v[0]) + ' ' + n(v[1])).join('L')
    const wire = (chips: readonly Chip[], attrs: Attrs) =>
      path(chips.map((x) => d(x.trace)).join(''), {
        fill: 'none',
        'stroke-width': 1.8,
        'stroke-linejoin': 'round',
        ...attrs,
      })
    const open = p.chips
      .filter((x) => !ready(x.node))
      .map((x): Chip => {
        const [px, py] = x.trace[x.trace.length - 1]
        return { ...x, trace: [...x.trace.slice(0, -1), [px + x.side * reach, py]] }
      })
    const live = p.chips.filter((x) => ready(x.node))
    const start = live.filter((x) => kind(x.node) === 'start')
    c.add(
      wire(open, { stroke: copper }),
      wire(live, { stroke: gold }),
      // Small lights run from the processor to the chips that can start.
      [20, 44, 68].map((first, k) =>
        wire(
          start.filter((_, i) => i % 3 === k),
          {
            stroke: '#FFFFFF',
            'stroke-dasharray': '5 67',
            'stroke-dashoffset': -first,
            // One dash and one space further, so that the movement has no jump.
            ...alive('run', { time: 3.4 + k * 0.7, by: first + 72 }),
          },
        ),
      ),
      p.chips.map((chip) => chipMark(c, chip, kind(chip.node), ready(chip.node), work, least)),
    )
    const top = c.atlas.leaves.filter((l) => kind(l) === 'start').sort(by)
    const wait = c.atlas.leaves.filter((l) => kind(l) === 'prepare').sort(by)
    c.add(
      processorMark(c, p.processor, p.pins, top.length ? top : wait, top.length > 0, work),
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
        'AI can do ' + share100(work, high) + ' or more, but the switch is open.',
        orange,
        1,
      ),
    )
    if (p.areas.some((a) => !fits(a, size))) c.domainLegend()
    legend(c, level, limit)
    tell(c, work, level, high, top, wait)
    c.description =
      'A circuit board. ' +
      count(p.chips.length, 'capability is a chip', 'capabilities are chips') +
      ' round a processor. ' +
      top.length +
      ' of them can start now.'
  },
})

/** A part of the work. Many models give it from 0 to 100 without a unit. */
const share100 = (work: Bound, value: number | undefined) =>
  work.text(value) + (value !== undefined && !work.unit && work.high === 100 ? '%' : '')

/** The distance from a chip to the open end of its switch. */
const reach = 14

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
      fill: mix(c.color(a.node), '#FFFFFF', c.theme.dark ? 0.1 : 0.25),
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

/** The gold contacts at the edge of the board. */
function fingers(width: number, height: number, foot: number): Mark {
  const count = Math.floor((width - 90) / 13)
  const from = (width - count * 13) / 2
  const skip = Math.round(count * 0.31)
  return path(
    range(count)
      .filter((i) => i !== skip && i !== skip + 1)
      .map((i) => 'M' + n(from + i * 13 + 2) + ' ' + n(height - foot + 5) + 'h9v' + n(foot - 5) + 'h-9Z')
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
  const head = Math.min(20, size * 0.42, room / c.text.width(what, 1, 700)),
    small = Math.min(13.5, size * 0.3)
  const lines = small >= 9.5 ? c.text.wrap(why, small, room) : []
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

const barOn = (h: number) => Math.max(3, Math.min(7, h * 0.14))
/** The height for the name on a chip. */
const roomOn = (h: number) => h - barOn(h) - (h < 34 ? 5.5 : 10)

/** A chip with its name, its bar of ten lamps, and gold pins when it has power. */
function chipMark(c: Context, chip: Chip, kind: Kind, on: boolean, work: Bound, least: number): Mark {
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
    width: w - 9,
    height: room,
    max: Math.max(12.5, Math.min(18, h * 0.2)),
    min: least,
    weight: kind === 'leave' ? 500 : 700,
    lines: 2,
    leading: 1,
  }
  // On a chip that is too small for its name, only the chips with much work for AI keep a part of it.
  const name =
    c.text.fit(chip.node.short, size) ??
    (kind !== 'leave' && room >= least && w > 46 ? c.text.place(chip.node.short, size) : undefined)
  const part = work.part(chip.node) ?? 0
  const cell = (w - 12) / 10
  const [bx, by] = [x + 6, y + h - bar - (tight ? 3 : 5)]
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
  return c.cap(
    chip.node,
    chip.box,
    {},
    path(pins, { fill: on ? gold : '#5C7A76' }),
    rect(x, y, w, h, {
      rx: 3,
      fill: face,
      stroke: kind === 'prepare' ? orange : null,
      'stroke-width': kind === 'prepare' ? 1.6 : null,
      'data-mark': 1,
    }),
    name &&
      c.block(x + w / 2, y + (tight ? 2 : 3.5) + room / 2, name, {
        fill: ink,
        'font-weight': kind === 'leave' ? 500 : 700,
      }),
    path(dark.join(''), { fill: ink, 'fill-opacity': 0.16 }),
    on
      ? path(lit.join(''), { fill: kind === 'start' ? black : light })
      : path(lit.join(''), { fill: kind === 'prepare' ? orange : '#6F918B', 'fill-opacity': 0.9 }),
    on
      ? circle(sx + chip.side * 3, cy, 2.6, { fill: gold })
      : [
          path('M' + n(sx + chip.side * reach) + ' ' + n(cy) + 'l' + n(-chip.side * 9) + ' -8', {
            stroke: orange,
            'stroke-width': 1.8,
            'stroke-linecap': 'round',
            fill: 'none',
          }),
          circle(sx + chip.side * reach, cy, 2.4, { fill: orange }),
          circle(sx + chip.side * 2.5, cy, 2.4, { fill: orange }),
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
  const top = b.y + Math.max(12, b.height * 0.08)
  const pitch = Math.min(31, (b.y + b.height - top - big * 1.5 - 14) / 5)
  const x = b.x + (wide ? 30 : 16),
    right = b.x + b.width - (wide ? 30 : 16)
  // One size for all names, so that the longest one fits.
  const share = c.text.width('100%', 1, 700)
  const size = Math.max(
    c.width < 1000 ? 7.5 : 9.5,
    Math.min(
      16,
      b.height * 0.092,
      ...rows.map((l) => (right - x - 10) / (c.text.width(l.short, 1, 600) + share)),
    ),
  )
  const head = start ? 'Start here' : nodes.length ? 'Improve these first' : 'Nothing to start'
  const from = top + (b.height - (top - b.y) * 2 - big * 1.6 - pitch * 5) / 2
  return g(
    {},
    path(legs, { fill: gold }),
    rect(b.x, b.y, b.width, b.height, { rx: 7, fill: black }),
    rect(b.x + 8, b.y + 8, b.width - 16, b.height - 16, { rx: 4, fill: '#172227' }),
    path('M' + n(b.x + 8) + ' ' + n(b.y + 25) + 'v-13l4-4h13Z', { fill: gold }),
    c.label(x, from + big, head, big, { 'font-weight': 700, fill: silk }),
    wide &&
      rows.length > 0 &&
      c.label(right, from + big, work.label, size * 0.82, { 'text-anchor': 'end', fill: '#A9C7C0' }),
    rows.map((l, i) => {
      const y = from + big * 1.6 + i * pitch
      const value = share100(work, work.of(l))
      const w = c.text.width(value, size, 700)
      return g(
        { 'data-cap': l.id },
        rect(x, y, right - x, pitch, { fill: black, 'fill-opacity': 0 }),
        path('M' + n(x) + ' ' + n(y) + 'H' + n(right), { stroke: '#33444A', 'stroke-width': 1 }),
        c.label(x, y + pitch / 2 + size * 0.36, c.text.cut(l.short, size, right - x - w - 12, 600), size, {
          fill: silk,
          'font-weight': 600,
        }),
        c.label(right, y + pitch / 2 + size * 0.36, value, size, {
          fill: start ? light : orange,
          'text-anchor': 'end',
          'font-weight': 700,
        }),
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
        ? 'All are ready.'
        : top.length
          ? top.length + ' of them ' + (top.length === 1 ? 'is' : 'are') + ' ready.'
          : 'None of them is ready.'
  c.find(
    'AI can do ' +
      share100(work, high) +
      ' or more of the work in ' +
      count(all, 'capability') +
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
      l.short +
        ' must wait. AI can do ' +
        share100(work, work.of(l)) +
        ' of the work, but the ' +
        lower(level.label) +
        (now === undefined ? ' is not known.' : ' is only ' + level.text(now) + '.'),
      [l],
    )
  }
  // The domain where the largest part of the chips with much work has no power.
  const part = (x: { off: Node[]; on: Node[] }) => x.off.length / (x.off.length + x.on.length)
  const [most] = c.atlas.domains
    .map((d) => ({ d, off: wait.filter((l) => l.domain === d), on: top.filter((l) => l.domain === d) }))
    .filter((x) => x.off.length > 1)
    .sort((a, b) => part(b) - part(a) || b.off.length - a.off.length)
  if (most && c.atlas.domains.length > 1)
    c.find(
      most.d.short +
        ' waits the most. AI can help in ' +
        (most.off.length + most.on.length) +
        ' of its capabilities, and ' +
        (most.on.length ? most.off.length + ' of them are not ready.' : 'none of them is ready.'),
      most.off,
    )
}
