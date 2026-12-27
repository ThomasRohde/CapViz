import type { Node } from '../model/types.js'
import { circle, g, rect } from '../scene/node.js'
import type { Child, Mark } from '../scene/node.js'
import { clamp, range } from '../scene/geometry.js'
import type { Box } from '../scene/geometry.js'
import { shirt } from './stadium-field.js'
import type { Look } from './stadium-field.js'
import type { Queue, Seat } from './stadium-need.js'
import type { Context } from './view.js'

interface Plan {
  columns: number
  rows: number
  /** The size of a name. */
  size: number
  /** The place in the tree has its own line below the name. */
  below: boolean
  score: number
}

/** The space between two columns. The halfway line of the field goes through it. */
const gutter = 52

/** The smallest letters of the field. On a slide, the host asks for larger ones, or the names go away there. */
const leastOf = (c: Context) => Math.max(9.5, c.text.floor)

/** The number of columns that gives the largest names. */
function arrange(c: Context, seats: readonly Seat[], box: Box): Plan {
  const least = leastOf(c)
  const most = Math.max(least, clamp(Math.min(c.width, c.height) / 47, 16, 22))
  const plans = range(4).map((i): Plan => {
    const columns = i + 1,
      rows = Math.ceil(seats.length / columns)
    const high = box.height / rows,
      wide = (box.width - gutter * i) / columns
    const below = high >= 31
    const size = clamp(high * (below ? 0.32 : 0.6), least, most)
    // Rows that are too low for their names are a bad plan.
    const tight = Math.min(1, high / (size * (below ? 2.7 : 1.35)))
    const room = wide - size * 6.2
    const widths = seats.map((s) => c.text.width(s.node.name, size, 700))
    const whole = widths.filter((w) => w <= room).length / seats.length
    // When no plan has room for whole names, the one that shows the most of them is the best.
    const seen = widths.reduce((a, w) => a + clamp(room / w, 0, 1), 0) / seats.length
    return {
      columns,
      rows,
      size,
      below,
      score: size * tight ** 3 * (0.35 + 0.65 * whole) * seen * (below ? 1.15 : 1) * (1 - 0.04 * i),
    }
  })
  return plans.reduce((a, b) => (b.score > a.score ? b : a))
}

/** The largest size, not far below the best one, at which the most names are whole. */
function wholeSize(
  seats: readonly Seat[],
  size: number,
  smallest: number,
  fits: (s: Seat, size: number) => boolean,
) {
  const least = Math.max(smallest, size * 0.78)
  let best = { size, count: -1 }
  for (let v = size; v >= least; v -= 0.5) {
    const count = seats.filter((s) => fits(s, v)).length
    if (count > best.count) best = { size: v, count }
  }
  return best.size
}

/** The place in the tree: all names of the path, or its first two. They tell who must act. */
function placeOf(c: Context, node: Node, size: number, width: number) {
  const names = c.atlas
    .path(node)
    .slice(0, -1)
    .map((p) => p.short)
  if (!names.length) return ''
  const fits = [names, names.slice(0, 2)]
    .map((t) => t.join(' / '))
    .find((t) => c.text.width(t, size) <= width)
  return fits ?? c.text.cut(names[0], size, width)
}

export interface LineUp {
  marks: Child[]
  /** The borders between the stripes of the grass, from the top. Each name has a stripe of its own. */
  stripes: number[]
}

/** The names of the first ones, in order, as on the programme of a match. */
export function lineUp(c: Context, look: Look, q: Queue, first: readonly Seat[], box: Box): LineUp {
  if (!first.length)
    return { marks: nobody(c, look, q, box), stripes: stripesOf(box, box.y, box.height / 8) }
  const guess = arrange(c, first, box)
  const subOf = (size: number) => clamp(size * 0.76, leastOf(c), Math.max(15, leastOf(c)))
  const head = box.height / guess.rows >= 17 ? subOf(guess.size) * 1.6 : 0
  const inner = { ...box, y: box.y + head, height: box.height - head }
  const plan = arrange(c, first, inner)
  const { below, rows, columns } = plan
  const high = Math.min(inner.height / rows, plan.size * (below ? 4.2 : 2.6))
  const top = inner.y + (inner.height - high * rows) / 2
  // In a wide field with few names, a value must not stand far away from its name.
  const wide = Math.min((inner.width - gutter * (columns - 1)) / columns, plan.size * 31)
  const from = inner.x + (inner.width - columns * wide - gutter * (columns - 1)) / 2
  const stripes = stripesOf(box, top, high)
  const badge = Math.min(high * 0.68, plan.size * 2)
  const wideOf = (text: string, size: number) => c.text.width(text, size, 700)
  /** The room for a name between its number and its value. */
  const between = (s: Seat, size: number) => wide - badge - size * 1.5 - wideOf(q.number(s.need!), size)
  const size = wholeSize(first, plan.size, leastOf(c), (s, v) => wideOf(s.node.name, v) <= between(s, v))
  const sub = subOf(size)
  const cell = (s: Seat, i: number): Mark => {
    const x = from + Math.floor(i / rows) * (wide + gutter),
      y = top + (i % rows) * high,
      right = x + wide
    // The lines of the field stop where a text stands.
    const ground = look.grass[stripes.findIndex((t) => t > y + high / 2) % 2]
    const y1 = below ? y + high / 2 - size * 0.16 : y + high / 2 + size * 0.35,
      y2 = y1 + sub * 1.34
    const clear = (from: number, width: number) => rect(from - 5, y, width + 10, high, { fill: ground })
    const value = q.number(s.need!),
      facts = q.facts(s.node)
    const left = x + badge + size * 0.7,
      room = right - left
    const valueWide = wideOf(value, size),
      factsWide = c.text.width(facts, sub)
    const both = below && facts !== '' && factsWide < room * 0.55
    const name = c.title(s.node, size, between(s, size), 700)
    const place = below
      ? placeOf(c, s.node, sub, room - (both ? factsWide + sub * 1.4 : 0) - sub * 1.1)
      : ''
    const nameWide = Math.max(wideOf(name, size), c.text.width(place, sub) + (place ? sub * 1.1 : 0))
    const farWide = Math.max(valueWide, both ? factsWide : 0)
    return g(
      { 'data-cap': s.node.id },
      rect(x, y, wide, high, { fill: ground, 'fill-opacity': 0 }),
      // One column has text everywhere, so only small parts of the lines would stay.
      columns === 1 ? clear(x, wide) : [clear(left, nameWide), clear(right - farWide, farWide)],
      shirt(
        c,
        look,
        x + badge / 2,
        y + high / 2,
        -90,
        badge,
        badge * 0.92,
        i + 1,
        clamp(badge * 0.56, 9.5, 18),
      ),
      c.label(left, y1, name, size, { 'font-weight': 700, fill: look.ink }),
      c.label(right, y1, value, size, { 'font-weight': 700, 'text-anchor': 'end', fill: look.ink }),
      place && [
        circle(left + sub * 0.36, y2 - sub * 0.33, sub * 0.36, {
          fill: c.color(s.node),
          stroke: look.ink,
          'stroke-width': 1,
        }),
        c.label(left + sub * 1.1, y2, place, sub, { fill: look.soft }),
      ],
      both && c.label(right, y2, facts, sub, { 'text-anchor': 'end', fill: look.soft }),
    )
  }
  const title = q.noun.replace(/^./, (l) => l.toUpperCase()) + (q.unit && ', ' + q.unit)
  return {
    marks: [
      first.map(cell),
      head > 0 &&
        range(Math.ceil(first.length / rows)).map((i) =>
          c.label(from + i * (wide + gutter) + wide, top - sub * 0.45, title, sub, {
            'text-anchor': 'end',
            fill: look.soft,
          }),
        ),
    ],
    stripes,
  }
}

/** Stripes of one height over the whole field, with one of them at `top`. */
function stripesOf(box: Box, top: number, high: number) {
  const from = top - Math.ceil((top - box.y + 60) / high) * high
  return range(Math.ceil((box.y + box.height + 60 - from) / high) + 1).map((i) => from + i * high)
}

/** The field without names: a zero in the centre circle, and what it means. */
function nobody(c: Context, look: Look, q: Queue, box: Box): Child[] {
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2
  const r = Math.min(box.width, box.height) * 0.17
  const size = clamp(box.height * 0.045, 11, 22)
  const text = c.text.cut(
    q.known.length ? 'No capability needs us first' : 'The ' + q.noun + ' is not known',
    size,
    box.width,
    700,
  )
  const wide = c.text.width(text, size, 700) + 20
  return [
    circle(x, y, r * 0.96, { fill: look.grass[0] }),
    c.label(x, y + r * 0.36, q.known.length ? '0' : '?', r, {
      'text-anchor': 'middle',
      'font-weight': 700,
      fill: look.ink,
    }),
    rect(x - wide / 2, y + r * 1.35, wide, size * 1.8, { rx: size * 0.9, fill: look.grass[0] }),
    c.label(x, y + r * 1.35 + size * 1.25, text, size, {
      'text-anchor': 'middle',
      'font-weight': 700,
      fill: look.ink,
    }),
  ]
}
