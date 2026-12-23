import type { Node } from '../model/types.js'
import { clamp, sum } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import { circle, g, n, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import type { Fitted } from '../scene/text.js'
import { halo, known, lower } from './parts.js'
import { count, decimal, defineView } from './view.js'
import type { Bound, Context } from './view.js'

interface Entry {
  node: Node
  value: number
}
interface Sheet {
  items: Entry[]
  total: number
}

const totalOf = (items: readonly Entry[]) => sum(items.map((x) => x.value))

/**
 * Each sheet takes the largest capabilities that are left, until they have the wished part of the money
 * that is left. The last sheet takes all the others.
 */
function sheetsOf(items: readonly Entry[], part: number, most: number): Sheet[] {
  const out: Sheet[] = []
  const all = totalOf(items)
  let rest = [...items]
  while (rest.length) {
    const left = totalOf(rest)
    let k = 0
    for (let s = 0; k < rest.length && s < left * part * (1 - 1e-9); k++) s += rest[k].value
    if (out.length && (out.length === most - 1 || rest.length <= 9 || left < all * 0.035)) k = rest.length
    const mine = rest.slice(0, k)
    out.push({ items: mine, total: totalOf(mine) })
    rest = rest.slice(k)
  }
  return out
}

/** The sheets turn to the middle: each one takes the next side of the space that is left. */
const sides = ['left', 'top', 'right', 'bottom'] as const

interface Style {
  /** The number of the first side in `sides`. */
  first: number
  gap: number
  /** The margin inside the first sheet, and the height of its title. */
  pad: number
  head: number
  /** Each sheet has the same design as the one before, but smaller by this part, as paper sizes have. */
  shrink: number
}
interface Tile {
  side: (typeof sides)[number]
  sheet: Box
  /** The place for the capabilities. Its area is exact. */
  field: Box
  pad: number
  head: number
}

/** Cut the space into sheets. `scale` is the area for one unit of money. */
function spiral(sheets: readonly Sheet[], space: Box, scale: number, style: Style): Tile[] {
  let { x, y, width, height } = space
  return sheets.map((s, i) => {
    const small = style.shrink ** i
    const pad = Math.max(5, style.pad * small),
      head = Math.max(29, style.head * small)
    const side = sides[(style.first + i) % 4]
    const flat = side === 'left' || side === 'right'
    const area = s.total * scale
    const sheet = { x, y, width, height }
    if (i < sheets.length - 1) {
      if (flat) sheet.width = area / Math.max(1, height - head - 2 * pad) + 2 * pad
      else sheet.height = area / Math.max(1, width - 2 * pad) + head + 2 * pad
      if (side === 'right') sheet.x += width - sheet.width
      if (side === 'bottom') sheet.y += height - sheet.height
      if (side === 'left') x += sheet.width + style.gap
      if (side === 'top') y += sheet.height + style.gap
      if (flat) width -= sheet.width + style.gap
      else height -= sheet.height + style.gap
    }
    const field = {
      x: sheet.x + pad,
      y: sheet.y + pad + head,
      width: sheet.width - 2 * pad,
      height: sheet.height - 2 * pad - head,
    }
    return { side, sheet, field, pad, head }
  })
}

/**
 * All fields have the same scale, also the last one, which gets the space that is left. The titles and
 * the margins need space too, so the scale comes from a search.
 */
function layout(sheets: readonly Sheet[], space: Box, style: Style): Tile[] {
  const last = sheets.length - 1
  let lo = 0,
    hi = (space.width * space.height) / sum(sheets.map((s) => s.total))
  for (let i = 0; i < 50; i++) {
    const scale = (lo + hi) / 2
    const { width, height } = spiral(sheets, space, scale, style)[last].field
    if (width > 0 && height > 0 && width * height > sheets[last].total * scale) lo = scale
    else hi = scale
  }
  return spiral(sheets, space, lo, style)
}

/** Rows of cells with an exact area. The cells are a little wider than high, because names are wide. */
function cells(values: readonly number[], box: Box, wide = 1.35): Box[] {
  const k = (box.width * box.height) / sum(values)
  const out: Box[] = []
  let { x, y, width, height } = box
  for (let i = 0; i < values.length; ) {
    const across = width >= height * wide
    const side = across ? height : width
    /** The worst shape in a row, where 1 is the best. */
    const worst = (row: readonly number[]) => {
      const deep = (sum(row) * k) / side
      return Math.max(
        ...row.map((v) => {
          const long = (v * k) / deep
          const shape = (across ? deep / long : long / deep) / wide
          return Math.max(shape, 1 / shape)
        }),
      )
    }
    let j = i + 1
    while (j < values.length && worst(values.slice(i, j + 1)) <= worst(values.slice(i, j))) j++
    const row = values.slice(i, j)
    const deep = (sum(row) * k) / side
    let at = 0
    for (const v of row) {
      const long = (v * k) / deep
      out.push(
        across ? { x, y: y + at, width: deep, height: long } : { x: x + at, y, width: long, height: deep },
      )
      at += long
    }
    if (across) {
      x += deep
      width -= deep
    } else {
      y += deep
      height -= deep
    }
    i = j
  }
  return out
}

/** A line with one quarter of a turn in each sheet, from corner to corner, and a point at its end. */
function turns(tiles: readonly Tile[], gap: number, color: string): Mark[] {
  const g = gap / 2
  let end: Point = [0, 0]
  const d = tiles
    .map(({ side, sheet: s }, i) => {
      const x0 = s.x - g,
        x1 = s.x + s.width + g,
        y0 = s.y - g,
        y1 = s.y + s.height + g
      const [from, to] = {
        left: [
          [x0, y1],
          [x1, y0],
        ],
        top: [
          [x0, y0],
          [x1, y1],
        ],
        right: [
          [x1, y0],
          [x0, y1],
        ],
        bottom: [
          [x1, y1],
          [x0, y0],
        ],
      }[side]
      end = to as Point
      const arc = 'A' + n(x1 - x0) + ' ' + n(y1 - y0) + ' 0 0 1 ' + to.map(n).join(' ')
      return (i ? '' : 'M' + from.map(n).join(' ')) + arc
    })
    .join('')
  return [
    path(d, { fill: 'none', stroke: color, 'stroke-width': 1.4 }),
    circle(end[0], end[1], 3.6, { fill: color }),
  ]
}

const paper = (c: Context) =>
  c.theme.dark ? c.theme.surface : c.theme.name === 'print' ? '#F0F0F0' : '#FFFFFF'

/** What the measure is, in one common word. */
const wordOf = (m: Bound) =>
  m.measure.role === 'cost' ? 'money' : m.measure.role === 'people' ? 'people' : lower(m.label)

export const halves = defineView({
  id: 'halves',
  title: 'Halves',
  question: 'How few capabilities take half of the money?',
  family: 'strategy',
  guide:
    'The largest sheet has the few capabilities that take half of the money. Each next sheet takes half of the rest, as paper sizes do. The area of a capability is its money. The large number counts them.',
  ground: (t) => (t.dark ? t.ground : t.name === 'print' ? '#FFFFFF' : '#D8DFE1'),
  aspect: 1.6,
  channels: [
    {
      key: 'size',
      label: 'Area',
      kind: 'measure',
      roles: ['cost', 'people'],
      hint: 'Add a cost or a number of people for each capability.',
    },
  ],
  params: () => [
    {
      key: 'part',
      label: 'Each sheet takes',
      type: 'choice',
      options: [
        { value: 'half', label: 'Half of the rest' },
        { value: 'third', label: 'A third of the rest' },
      ],
      default: 'half',
    },
  ],
  draw(c) {
    const m = c.measure('size')
    const items = known(c.atlas.leaves, m)
      .filter((x) => x.value > 0)
      .sort((a, b) => b.value - a.value)
    if (!items.length) {
      c.find('No capability has a value for ' + lower(m.label) + '.')
      c.description = 'An empty sheet, because no capability has a value.'
      return
    }
    const third = c.param('part') === 'third'
    const part = third ? 1 / 3 : 1 / 2
    const all = totalOf(items)
    const word = wordOf(m)
    const sheets = sheetsOf(items, part, third ? 9 : 7)
    const least = Math.min(c.width, c.height)
    const style: Style = {
      first: c.width >= c.height * 0.9 ? 0 : 1,
      gap: clamp(least * 0.014, 6, 14),
      pad: clamp(least * 0.022, 8, 24),
      head: clamp(least * 0.185, 60, 200),
      shrink: Math.sqrt(1 - part),
    }
    const tiles = layout(sheets, { x: 0, y: 0, width: c.width, height: c.height }, style)
    const page = paper(c)
    c.add(tiles.map((t) => rect(t.sheet.x, t.sheet.y, t.sheet.width, t.sheet.height, { fill: page })))
    const fields = sheets.flatMap((s, i) => shapes(c, s, tiles[i].field))
    c.add(
      fields.map(({ node, box }) =>
        c.cap(
          node,
          box,
          {},
          rect(box.x, box.y, box.width, box.height, {
            fill: c.color(node),
            stroke: page,
            'stroke-width': 1.5,
            'data-mark': 1,
          }),
        ),
      ),
      turns(tiles, style.gap, c.ink),
      // The names stand on the line, so they are a second layer of the same capabilities.
      fields.map((f, i) => g({ 'data-cap': f.node.id }, words(c, m, f, !i))),
      sheets.map((s, i) => title(c, s, tiles[i], s.total / all, part, i, sheets.length, word, page)),
    )
    c.domainLegend()
    report(c, m, items, sheets[0], part, word)
    c.description =
      count(sheets.length, 'sheet') +
      ' in a spiral. The first one has the ' +
      count(sheets[0].items.length, 'capability') +
      ' with the most ' +
      word +
      '. Each area shows the ' +
      lower(m.label) +
      '.'
  },
})

interface Field extends Entry {
  box: Box
  name?: Fitted
}

/** The cells of a sheet, with the shape that has room for the most names. */
function shapes(c: Context, sheet: Sheet, field: Box): Field[] {
  const min = c.width < 1000 ? 7.5 : 9.5
  const values = sheet.items.map((x) => x.value)
  const tries = [1.4, 1.1, 1.7, 2, 2.4].map((wide) => {
    const boxes = cells(values, field, wide)
    return sheet.items.map((x, i): Field => {
      const box = boxes[i]
      const pad = padOf(box)
      const max = clamp(Math.sqrt(box.width * box.height) * 0.13, min, 28)
      const room = { width: box.width - 1.6 * pad, height: box.height - 1.4 * pad, max, min, weight: 700 }
      return { ...x, box, name: c.text.fit(x.node.short, room) }
    })
  })
  const named = (f: readonly Field[]) => f.filter((x) => x.name).length
  return tries.reduce((a, b) => (named(b) > named(a) ? b : a))
}
const padOf = (b: Box) => clamp(Math.sqrt(b.width * b.height) * 0.06, 4, 12)

/** The name and the number of a capability, on the left side of its cell. */
function words(c: Context, m: Bound, { node, value, box: b, name }: Field, first: boolean): Mark[] {
  if (!name) return []
  const pad = padOf(b)
  const small = Math.max(c.width < 1000 ? 7.5 : 9.5, name.size * 0.72)
  const fill = c.color(node)
  const face = { fill: c.on(fill), ...halo(fill, 3) }
  const marks = [
    c.lines(b.x + pad, b.y + pad + name.size * 0.78, name.lines, name.size, name.leading, {
      ...face,
      'font-weight': 700,
    }),
  ]
  // The first number has its unit, and the others are shorter.
  const full = m.text(value)
  const number = first && c.text.width(full, small) < b.width - 2 * pad ? full : decimal(value)
  if (b.height - name.height - 2 * pad > small * 1.3)
    marks.push(c.label(b.x + pad, b.y + b.height - pad, number, small, face))
  return marks
}

/** The title of a sheet: how many capabilities, and how much they take. */
function title(
  c: Context,
  s: Sheet,
  t: Tile,
  share: number,
  part: number,
  i: number,
  all: number,
  word: string,
  page: string,
): Mark[] {
  const size = t.head * 0.92
  const face = { 'font-family': c.theme.fonts.body.family, fill: c.ink }
  const x = t.field.x
  const base = t.field.y - t.head * 0.2
  const number = String(s.items.length)
  const tight = size > 40 ? 0.04 : 0.02
  const wide = c.body.width(number, size, 700) - tight * size * number.length + Math.max(5, size * 0.12)
  const one = s.items.length === 1
  const exact = !i && share >= part && share < part + 0.05
  const long = [
    (!i ? '' : i === all - 1 ? 'other ' : 'more ') + (one ? 'capability' : 'capabilities'),
    exact
      ? (one ? 'takes ' : 'take ') + (part === 0.5 ? 'half' : 'a third') + ' of the ' + word
      : percent(share) + ' of the ' + word,
  ]
  const room = t.sheet.width - 2 * t.pad - wide
  const sizeOf = (l: readonly string[]) =>
    Math.min(
      24,
      Math.max(10.5, size * 0.17),
      room / Math.max(...l.map((v) => c.body.width(v, 1, 500) * 1.04)),
    )
  // A small sheet has only room for short words.
  const lines = sizeOf(long) < 9.5 ? [i === all - 1 ? 'other' : 'more', percent(share)] : long
  const small = Math.max(7, sizeOf(lines))
  return [
    c.label(x - size * 0.045, base, number, size, {
      ...face,
      ...halo(page, 5),
      'font-weight': 700,
      'letter-spacing': -tight + 'em',
    }),
    c.lines(x + wide, base - small * 1.2, lines, small, small * 1.2, {
      ...face,
      ...halo(page, 4),
      'font-weight': 500,
    }),
  ]
}

/** What the picture says in words. */
function report(c: Context, m: Bound, items: readonly Entry[], first: Sheet, part: number, word: string) {
  const all = totalOf(items)
  const names = (x: readonly Entry[]) => x.map((e) => e.node)
  const k = first.items.length
  const share = first.total / all
  const goal = part === 0.5 ? 'half' : 'a third'
  c.find(
    k +
      ' of ' +
      count(items.length, 'capability') +
      (k === 1 ? ' takes ' : ' take ') +
      (share < part + 0.05 ? '' : 'more than ') +
      goal +
      ' of the ' +
      word +
      '.',
    names(first.items),
  )
  const low = items.slice(Math.ceil(items.length / 2))
  if (low.length > 1)
    c.find(
      'The smaller half of the list, ' +
        count(low.length, 'capability') +
        ', takes ' +
        percent(totalOf(low) / all) +
        ' of the ' +
        word +
        '.',
      names(low),
    )
  // How many of the smallest ones the largest one can pay for.
  const back = [...items].reverse()
  let n = 0
  for (let s = 0; n < back.length - 1 && s + back[n].value <= items[0].value; n++) s += back[n].value
  if (n > 2)
    c.find(
      items[0].node.short + ' alone takes as much as the ' + n + ' smallest capabilities together.',
      names([items[0], ...back.slice(0, n)]),
    )
  const domains = c.atlas.domains
    .map((d) => ({ d, mine: first.items.filter((x) => x.node.domain === d) }))
    .sort((a, b) => b.mine.length - a.mine.length)
  if (k > 3 && domains[0].mine.length > 2 && c.atlas.domains.length > 2)
    c.find(
      domains[0].d.short + ' has ' + domains[0].mine.length + ' of the ' + k + ' largest capabilities.',
      names(domains[0].mine),
    )
  const lost = c.atlas.leaves.length - items.length
  if (lost)
    c.find(
      count(lost, 'capability') +
        (lost === 1 ? ' has' : ' have') +
        ' no ' +
        lower(m.label) +
        ', so the picture does not show ' +
        (lost === 1 ? 'it.' : 'them.'),
      c.atlas.leaves.filter((l) => !items.some((x) => x.node === l)),
    )
}
const percent = (v: number) => Math.max(1, Math.round(v * 100)) + '%'
