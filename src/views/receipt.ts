import { allOf, levelEnd, shownCount } from '../model/count.js'
import type { Node } from '../model/types.js'
import { mix } from '../scene/color.js'
import { circle, g, line, n, path, rect } from '../scene/node.js'
import { clamp, draw, range, sum } from '../scene/geometry.js'
import { groundOf } from '../scene/theme.js'
import type { Theme } from '../scene/theme.js'
import { alive } from './alive.js'
import { lower } from './parts.js'
import { display, paper, parts, planOf, tall, tinyPlan } from './receipt-plan.js'
import { paid, slipsOf } from './receipt-slips.js'
import type { Line, Slip, Slips } from './receipt-slips.js'
import { count, decimal, defineView, list } from './view.js'
import type { Bound, Context } from './view.js'

/** The counter, and the paper with its own ink. Paper is light in each theme. */
const papers = {
  light: { paper: '#FFFFFF', back: '#C9C0AE', curl: '#E9E4D8' },
  dark: { paper: '#F3EEE2', back: '#A39C8C', curl: '#D9D2C2' },
  print: { paper: '#FFFFFF', back: '#CFCFCF', curl: '#EFEFEF' },
}
const counterOf = (t: Theme) => groundOf(t, t.name === 'print' ? '#FFFFFF' : '#E3CFAE', '#2C221C')
const woodOf = (t: Theme) => ({
  ...(t.dark ? papers.dark : t.name === 'print' ? papers.print : papers.light),
  shadow: mix(counterOf(t), '#000000', t.dark ? 0.42 : 0.1),
})
/** The printer and the display of the till. */
const till = {
  body: '#27343A',
  edge: '#3C4D55',
  screen: '#0F1A1C',
  light: '#A6F0CC',
  text: '#E6F1EC',
  quiet: '#9DB3AB',
}
const ink = '#15252C',
  quiet = '#56666D',
  rule = '#A9B2B4'

/** Break a text into lines that are about equally long. */
function even(c: Context, text: string, size: number, max: number, weight = 500) {
  const lines = c.text.wrap(text, size, max, weight)
  for (let w = max * 0.95; w > max * 0.4; w *= 0.95) {
    const next = c.text.wrap(text, size, w, weight)
    if (next.length > lines.length) break
    lines.splice(0, lines.length, ...next)
  }
  return lines
}

/** The bars of the long strip, domain by domain. Very many bars are too thin, so then a domain is one bar. */
const byDomain = (c: Context, lines: readonly Line[]): Line[] => {
  const own = c.atlas.domains.map((d) => lines.filter((l) => l.node!.domain === d))
  if (lines.length <= 100) return own.flat()
  return c.atlas.domains.flatMap((node, i) =>
    own[i].length ? { node, name: node.short, piece: '', amount: sum(own[i].map(paid)) } : [],
  )
}

/** The first lines, and one line for the money of all the others. */
const shorten = (lines: readonly Line[], room: number): Line[] => {
  if (lines.length <= room) return [...lines]
  const rest = lines.slice(room - 1)
  return [
    ...lines.slice(0, room - 1),
    { name: 'and ' + decimal(rest.length) + ' more', piece: '', amount: sum(rest.map(paid)) },
  ]
}

/**
 * The least width of a paper at a scale of 1, so that most of its names fit in letters that are only a
 * little smaller. `extra` is the room for the money and the other parts of a line.
 */
function widthFor(
  c: Context,
  lines: readonly Line[],
  extra: number,
  low: number,
  high: number,
  /** The part of the names that must fit. */
  part = 0.85,
) {
  const wide = lines
    .map((l) => c.text.width(l.name, 11.5) + (l.piece.endsWith('%') ? 22 : 0))
    .sort((a, b) => a - b)
  return clamp((wide[Math.floor((wide.length - 1) * part)] ?? 0) + extra, low, high)
}

/** The size of the small texts at a scale of 1. */
const small = 11.5

export const receipt = defineView({
  id: 'receipt',
  title: 'Receipt',
  question: 'What does each product cost, line by line?',
  family: 'strategy',
  limit: 130,
  guide:
    'Each receipt is a product, and each line is a capability with its cost. When more than one product uses a capability, each one pays an equal part. The long strip has the capabilities that no product uses.',
  aspect: 1.6,
  least: 480,
  ground: counterOf,
  channels: [
    {
      key: 'cost',
      label: 'Cost',
      kind: 'measure',
      roles: ['cost', 'people'],
      hint: 'Add the yearly cost of each capability.',
    },
    {
      key: 'products',
      label: 'Products',
      kind: 'set',
      roles: ['products', 'journeys'],
      any: 'unknown',
      hint: 'Add a set of products with the capabilities that each one uses.',
    },
  ],
  draw(c) {
    const wood = woodOf(c.theme)
    const cost = c.measure('cost')
    const set = c.set('products')!
    const items = set.items.filter((i) => i.nodes.length)
    const {
      slips: all,
      loose,
      users,
      parts: some,
    } = c.atlas.memo(['receipt', cost.id, set.id].join('|'), () => slipsOf(c, cost, set.id, items))
    const full = sum(all.map((s) => s.total)) + loose.total
    const share = (v: number) => Math.round((100 * v) / Math.max(full, 1e-9)) + '%'
    // More than eight papers are too small to read, so show the seven that cost the most.
    let slips = all.length > 8 ? all.slice(0, 7) : all
    // The largest total has at most five digits. More are not true for money that is combined.
    const top = Math.max(loose.total, ...slips.map((s) => s.total))
    const digits = top < 1000 ? 2 : top < 10000 ? 1 : 0
    const format = new Intl.NumberFormat('en-GB', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })
    const money = (v: number) => format.format(v)

    // The small texts have 11.5 pixels at a scale of 1.
    const floor = c.smallest ? c.smallest / small : undefined
    const planned = (list: readonly Slip[]) =>
      planOf(
        c.width,
        c.height,
        list.map((s) => s.lines.length),
        loose.lines.length,
        loose.lines.length > 0 || list.length < all.length,
        {
          receipt: widthFor(
            c,
            list.flatMap((s) => s.lines),
            90,
            paper.narrow,
            paper.wide,
          ),
          strip: widthFor(c, loose.lines, 74, paper.strip, paper.wide, 0.99),
        },
        floor,
      )
    let found = planned(slips)
    // On a slide, fewer receipts with larger letters.
    while (!found && floor && slips.length > 1) found = planned((slips = slips.slice(0, -1)))
    const plan = found ?? tinyPlan(c.width, c.height, slips.length)
    const hidden = all.slice(slips.length)
    const more = share(sum(hidden.map((s) => s.total))) + ' of the ' + lower(cost.label)
    const k = plan.scale
    const p = paper.line * k

    /** A number as a till prints it: each digit has the same room, so the points stand in one column. */
    const figure = (right: number, y: number, text: string, size: number, weight: number, fill = ink) => {
      const wide = Math.max(...range(10).map((d) => c.text.width(String(d), size, weight)))
      let x = right
      const at = [...text].reverse().map((ch) => {
        const own = c.text.width(ch, size, weight)
        const cell = /\d/.test(ch) ? wide : own
        x -= cell
        return n(x + (cell - own) / 2)
      })
      return {
        mark: c.label(0, y, text, size, { x: at.reverse().join(' '), 'font-weight': weight, fill }),
        width: right - x,
      }
    }
    /** The room for a name, and the size at which the name fits. */
    const roomOf = (l: Line, width: number) => {
      const text = l.amount === undefined ? '–' : money(l.amount)
      const piece = l.piece ? c.text.width(l.piece, 11.5 * k) + 10 * k : 5 * k
      return width - 13 * k - Math.max(c.text.width(text, 14 * k, 500) + 1, 34 * k) - piece
    }
    const fitOf = (l: Line, width: number) => (13.3 * k * roomOf(l, width)) / c.text.width(l.name, 13.4 * k)
    /**
     * The size of the names on one paper. A long name gets a little smaller before it gets shorter. When
     * many names are long, all of them get smaller, so that the paper stays calm.
     */
    const sizeOf = (lines: readonly Line[], width: number) => {
      const sizes = lines.map((l) => fitOf(l, width)).sort((a, b) => a - b)
      return clamp(sizes[Math.floor(sizes.length * 0.25)] ?? Infinity, 11 * k, 13.4 * k)
    }
    const seen = new Set<Node>()
    /** The marks of one line. The first line of a capability holds its mark. */
    const entry = (l: Line, x: number, y: number, width: number, large: number) => {
      const size = 14 * k
      const base = y + p / 2 + size * 0.35
      const value = figure(x + width, base, l.amount === undefined ? '–' : money(l.amount), size, 500)
      const amounts = Math.max(value.width, 34 * k)
      const room = roomOf(l, width)
      const letters = Math.max(
        Math.min(9.5, 13.4 * k),
        9.6 * k,
        c.smallest,
        Math.min(large, fitOf(l, width)),
      )
      const marks = [
        l.node &&
          rect(x, y + p / 2 - 4 * k, 8 * k, 8 * k, {
            rx: 1.6 * k,
            fill: c.color(l.node),
            stroke: c.rim(c.color(l.node), '#FFFFFF'),
            'data-mark': 1,
          }),
        c.label(x + 13 * k, base, c.text.cut(l.name, letters, room), letters, {
          fill: l.node ? ink : quiet,
        }),
        l.piece &&
          c.label(x + width - amounts - 5 * k, base, l.piece, 11.5 * k, {
            'text-anchor': 'end',
            fill: quiet,
          }),
        value.mark,
      ]
      if (!l.node) return g({}, marks)
      if (seen.has(l.node)) return g({ 'data-cap': l.node.id }, marks)
      seen.add(l.node)
      return c.cap(l.node, { x, y, width, height: p }, {}, marks)
    }
    const dashes = (x: number, y: number, width: number) =>
      line(x, y, x + width, y, { stroke: rule, 'stroke-width': 1.2, 'stroke-dasharray': '4 3' })
    /** The name of the shop, the name of the product and the heads of the columns. */
    const head = (s: Slip, x: number, y: number, width: number) => {
      const name = c.text.place(s.title, {
        width,
        height: 30 * k,
        max: 21 * k,
        min: Math.max(10, c.smallest),
        weight: 700,
        lines: 1,
      })
      return [
        c.label(x + width / 2, y + 22 * k, c.text.cut(c.atlas.name, 11.5 * k, width), 11.5 * k, {
          'text-anchor': 'middle',
          fill: quiet,
        }),
        c.label(x + width / 2, y + 46 * k, name.lines[0], name.size, {
          'text-anchor': 'middle',
          'font-weight': 700,
          fill: ink,
        }),
        c.label(x, y + 70 * k, count(s.lines.length, 'capability'), 11.5 * k, { fill: quiet }),
        c.label(x + width, y + 70 * k, cost.unit || lower(cost.label), 11.5 * k, {
          'text-anchor': 'end',
          fill: quiet,
        }),
        dashes(x, y + 78 * k, width),
      ]
    }
    /** The total, and a bar code: one bar for each line, with the width of its money. */
    const foot = (s: Slip, x: number, y: number, width: number, sorted: readonly Line[] = s.lines) => {
      const base = y + 27 * k
      const gap = Math.min(2 * k, (width * 0.3) / Math.max(1, sorted.length))
      const unit = (width - gap * (sorted.length - 1)) / Math.max(1e-9, s.total)
      let at = x
      return [
        dashes(x, y + 7 * k, width),
        c.label(x, base, 'Total', 17 * k, { 'font-weight': 700, fill: ink }),
        figure(x + width, base, money(s.total), 17 * k, 700).mark,
        c.label(x + width, base + 15 * k, share(s.total) + ' of the ' + lower(cost.label), 11.5 * k, {
          'text-anchor': 'end',
          fill: quiet,
        }),
        sorted.map((l) => {
          const w = paid(l) * unit
          const hue = l.node ? c.color(l.node) : quiet
          const bar = rect(at, y + 54 * k, w, 40 * k, { fill: hue, stroke: c.rim(hue, '#FFFFFF') })
          at += w + gap
          return bar
        }),
      ]
    }
    const zigzag = (x: number, y: number, width: number) => {
      const teeth = Math.max(4, Math.round(width / (9 * k)))
      const w = width / teeth
      return range(teeth)
        .map(
          (i) =>
            'L' +
            n(x + width - (i + 0.5) * w) +
            ' ' +
            n(y) +
            'L' +
            n(x + width - (i + 1) * w) +
            ' ' +
            n(y - 5 * k),
        )
        .join('')
    }
    /** White paper on a white page needs a line round it. */
    const edge = (fill: string) =>
      c.theme.name === 'print' && fill === wood.paper ? { stroke: '#8A8A8A' } : {}
    const sheet = (x: number, y: number, width: number, height: number, fill: string) =>
      path(
        'M' +
          n(x) +
          ' ' +
          n(y) +
          'H' +
          n(x + width) +
          'V' +
          n(y + height - 5 * k) +
          zigzag(x, y + height, width) +
          'Z',
        { fill, ...edge(fill) },
      )
    const pad = 11 * k

    // The receipts, the most expensive first.
    const rowTall = range(plan.rows).map((r) => {
      const row = slips.slice(r * plan.columns, (r + 1) * plan.columns)
      return row.length
        ? Math.max(...row.map((s) => tall(Math.min(s.lines.length, plan.most)))) * k
        : display * k
    })
    const space = plan.below ? c.height - plan.box.height : c.height
    const slack = Math.max(0, space - sum(rowTall)) / (plan.rows + 1)
    const yOf = (r: number) => sum(rowTall.slice(0, r)) + slack * (r + 1)
    slips.forEach((s, i) => {
      const lines = shorten(s.lines, plan.most)
      const large = sizeOf(lines, plan.width - 2 * pad)
      const row = Math.floor(i / plan.columns)
      const x = plan.left + (i % plan.columns) * plan.place + (plan.place - plan.width) / 2,
        y = yOf(row)
      const w = plan.width,
        h = tall(lines.length) * k
      const turn = [-0.45, 0.35, -0.25, 0.45, -0.35, 0.3, -0.45, 0.4][i % 8]
      // Only the paper turns. The text stays straight, because it is then sharp on each screen.
      const spin = { transform: 'rotate(' + turn + ' ' + n(x + w / 2) + ' ' + n(y + h / 2) + ')' }
      c.add(
        g(spin, sheet(x + 5 * k, y + 6 * k, w, h, wood.shadow), sheet(x, y, w, h, wood.paper)),
        head(s, x + pad, y, w - 2 * pad),
        lines.map((l, q) => entry(l, x + pad, y + (paper.head + q * paper.line) * k, w - 2 * pad, large)),
        foot(s, x + pad, y + (paper.head + lines.length * paper.line) * k, w - 2 * pad),
      )
    })

    if (loose.lines.length && plan.folds) {
      const { box, folds, strip: w } = plan
      // The strip is as wide as the receipts above it, but its parts stay near each other.
      const grid = plan.below ? plan.columns * plan.place - 22 * k : box.width
      const space = Math.min(
        (Math.max(grid, box.width * 0.6) - folds * w) / Math.max(1, folds - 1),
        125 * k,
      )
      const X = (i: number) => box.x + (box.width - folds * w - (folds - 1) * space) / 2 + i * (w + space)
      const lines = shorten(loose.lines, plan.room)
      const large = sizeOf(lines, w - 1.6 * pad)
      const rooms = parts(box.height, folds, k)
      const y0 = box.y + 8 * k,
        y1 = box.y + box.height - 8 * k
      const from = rooms.map((_, i) => sum(rooms.slice(0, i)))
      const tops = range(folds).map((i) => (i ? y0 + 9 * k : box.y + (paper.slot + paper.head) * k))
      const rows = range(folds).map((i) => lines.slice(from[i], i === folds - 1 ? undefined : from[i + 1]))
      const last = folds - 1
      const end = tops[last] + (rows[last].length * paper.line + paper.total + paper.code + paper.end) * k
      // The paper goes round the counter: down on the top side, and back up below it.
      const back = (i: number, dx: number, dy: number) =>
        draw([
          [X(i) + dx, y1 + dy],
          [X(i) + w + dx, y1 + dy],
          [X(i + 1) + w + dx, y0 + dy],
          [X(i + 1) + dx, y0 + dy],
        ])
      const front = (i: number, dx: number, dy: number, fill: string) =>
        i === last
          ? sheet(X(i) + dx, y0 + dy, w, end - y0, fill)
          : rect(X(i) + dx, y0 + dy, w, y1 - y0, { fill, ...edge(fill) })
      c.add(
        range(last).map((i) => path(back(i, 5 * k, 6 * k), { fill: wood.shadow })),
        range(folds).map((i) => front(i, 5 * k, 6 * k, wood.shadow)),
        range(last).map((i) => path(back(i, 0, 0), { fill: wood.back })),
        range(folds).map((i) => [
          front(i, 0, 0, wood.paper),
          i < last && rect(X(i), y1 - 7 * k, w, 7 * k, { fill: wood.curl }),
          i > 0 && rect(X(i), y0, w, 7 * k, { fill: wood.curl }),
          rows[i].map((l, q) => entry(l, X(i) + pad * 0.8, tops[i] + q * p, w - 1.6 * pad, large)),
        ]),
        head(loose, X(0) + pad * 0.8, box.y + paper.slot * k, w - 1.6 * pad),
        foot(
          loose,
          X(last) + pad * 0.8,
          tops[last] + rows[last].length * p,
          w - 1.6 * pad,
          byDomain(c, loose.lines),
        ),
        // The printer.
        rect(X(0) - 9 * k, box.y, w + 18 * k, 26 * k, { rx: 5 * k, fill: till.body }),
        rect(X(0) - 3 * k, box.y + 17 * k, w + 6 * k, 5 * k, { rx: 2.5 * k, fill: till.screen }),
        circle(X(0) + w - 2 * k, box.y + 8.5 * k, 2.8 * k, {
          fill: '#5BD69A',
          ...alive('twinkle', { time: 2 }),
        }),
      )
    }

    // One example of a shared line is enough, and two receipts are the easiest one.
    const pieces = new Set(slips.flatMap((x) => x.lines.map((l) => l.piece)))
    const half = [...pieces].filter((x) => x.startsWith('1/')).sort((a, b) => +a.slice(2) - +b.slice(2))[0]
    const shared = some
      ? 'A line with % has only this part of the capability'
      : half
        ? half + ' on a line: ' + half.slice(2) + ' receipts share the cost'
        : ''
    const others = count(hidden.length, 'more receipt') + (hidden.length === 1 ? ' has ' : ' have ') + more
    if (loose.lines.length)
      answer(
        share(loose.total),
        'of the ' + lower(cost.label) + ' is not on any receipt',
        [shared, hidden.length ? others : ''],
        all.map((s) => s.total),
      )
    else if (hidden.length) answer(String(hidden.length), others.replace(/^[^ ]+ /, ''), [shared], [])
    /** The display of the till has the answer. It stands in the free place of the grid, or below the short receipts. */
    function answer(big: string, text: string, notes: string[], pieces: readonly number[]) {
      const row = plan.rows - 1
      const heights = range(plan.columns).map((q) => {
        const s = slips[row * plan.columns + q]
        return s ? tall(Math.min(s.lines.length, plan.most)) * k : 0
      })
      const free = heights.filter((h) => !h).length
      const need = 225 * k
      const bottom = (plan.below ? c.height - plan.box.height : c.height) - 6 * k
      let from = plan.columns
      const top = (q: number) => (heights[q] ? yOf(row) + heights[q] + 16 * k : yOf(row))
      // Take the free places. Without one, take the places that have room below their receipt.
      while (from > 0 && bottom - top(from - 1) >= need && !(free && heights[from - 1])) from--
      if (from === plan.columns) return
      const y0 = Math.max(...range(plan.columns - from).map((q) => top(from + q)))
      const width = (plan.columns - from) * plan.place
      const x = plan.left + from * plan.place + width / 2
      const wide = Math.min(width * 0.92, 300 * k)
      const inner = wide - 44 * k
      const size = Math.min(100 * k, (inner / c.text.width(big, 100, 700)) * 100)
      const words = even(c, text, 18.5 * k, inner, 600)
      const help = notes.filter(Boolean).flatMap((t) => even(c, t, 13 * k, wide))
      const bar = pieces.length ? 58 * k : 0
      const box = size * 0.74 + (words.length * 23 + 40) * k + bar
      const h = box + (help.length ? 12 + help.length * 16.5 : 0) * k
      const top0 = y0 + Math.max(0, bottom - y0 - h) * (free ? 0.42 : 0.5)
      const left = x - wide / 2 + 22 * k
      const y = top0 + 24 * k + size * 0.74
      const at = y + (words.length * 23 + 14) * k
      // One bar for all the money: a block for each receipt, and the part without a receipt.
      const sums = [...pieces, loose.total]
      const gap = 2 * k
      const unit = (inner - gap * (sums.length - 1)) / Math.max(1e-9, sum(sums))
      let from0 = left
      const blocks = sums.map((v, i) => {
        const block = rect(from0, at + 6 * k, v * unit, 13 * k, {
          rx: 1.5 * k,
          fill: i === sums.length - 1 ? till.light : till.text,
        })
        from0 += v * unit + gap
        return block
      })
      c.add(
        rect(x - wide / 2 + 5 * k, top0 + 6 * k, wide, box, { rx: 12 * k, fill: wood.shadow }),
        rect(x - wide / 2, top0, wide, box, { rx: 12 * k, fill: till.body }),
        rect(x - wide / 2 + 9 * k, top0 + 9 * k, wide - 18 * k, box - 18 * k, {
          rx: 6 * k,
          fill: till.screen,
        }),
        c.label(x, y, big, size, { 'text-anchor': 'middle', 'font-weight': 700, fill: till.light }),
        c.lines(x, y + 27 * k, words, 18.5 * k, 23 * k, {
          'text-anchor': 'middle',
          'font-weight': 600,
          fill: till.text,
        }),
        pieces.length > 0 && [
          blocks,
          c.label(left, at + 34 * k, count(pieces.length, 'receipt'), 12 * k, { fill: till.quiet }),
          c.label(left + inner, at + 34 * k, 'on no receipt', 12 * k, {
            'text-anchor': 'end',
            fill: till.light,
          }),
        ],
        help.length > 0 &&
          c.lines(x, top0 + box + 24 * k, help, 13 * k, 16.5 * k, {
            'text-anchor': 'middle',
            fill: c.quiet,
          }),
      )
    }

    notes(c, cost, users, all, loose)
    c.domainLegend()
    if (floor && hidden.length)
      c.leftOut(`The ${slips.length} largest of ${all.length} receipts. ${others}`)
    findings(c, cost, { slips: all, loose, users, parts: some }, share)
    c.description =
      'Till receipts for the ' +
      lower(set.label) +
      '. Each line is a capability' +
      levelEnd(c.atlas) +
      ' and its cost.' +
      (loose.lines.length ? ' A long strip lists the capabilities that are not on any receipt.' : '')
  },
})

/** Tell the tooltip who pays for a capability, and how much. */
function notes(c: Context, cost: Bound, users: Slips['users'], slips: readonly Slip[], loose: Slip) {
  const pays = new Map<Node, number[]>()
  for (const s of slips)
    for (const l of s.lines)
      if (l.node && l.amount !== undefined) pays.set(l.node, [...(pays.get(l.node) ?? []), l.amount])
  const left = new Map(loose.lines.map((l) => [l.node!, l]))
  for (const node of c.atlas.leaves) {
    const on = users.get(node) ?? []
    c.note(
      node,
      'On the receipts of',
      on.length
        ? list(
            on.map((i) => i.name),
            2,
          )
        : 'none',
    )
    const parts = pays.get(node) ?? []
    const rest = left.get(node)
    if (on.length && rest) c.note(node, 'On no receipt', cost.text(rest.amount))
    if (parts.length > 1 && Math.max(...parts) - Math.min(...parts) < 1e-6)
      c.note(node, 'Each receipt pays', cost.text(parts[0]))
    else if (parts.length && rest)
      c.note(node, parts.length > 1 ? 'Receipts pay' : 'Receipt pays', cost.text(sum(parts)))
  }
}

function findings(
  c: Context,
  cost: Bound,
  { slips, loose, users, parts: some }: Slips,
  share: (v: number) => string,
) {
  const nodes = (s: Slip) => s.lines.flatMap((l) => l.node ?? [])
  const many = loose.lines.length
  const what = lower(cost.label)
  if (many)
    c.find(
      share(loose.total) +
        ' of the ' +
        what +
        ' is not on any receipt: ' +
        shownCount(c.atlas, many) +
        (loose.lines.some((l) => l.piece) ? ', or a part of ' + (many === 1 ? 'it' : 'them') + ',' : '') +
        ' with ' +
        cost.text(loose.total) +
        '.',
      nodes(loose),
    )
  else c.find('Each capability' + levelEnd(c.atlas) + ' is on a receipt.', c.atlas.leaves)
  const [first] = slips
  c.find(
    (slips.length > 1 ? 'The largest receipt is ' : 'The only receipt is ') +
      first.title +
      ': ' +
      cost.text(first.total) +
      ', ' +
      (slips.length === 1 && !loose.lines.length ? 'all' : share(first.total)) +
      ' of the ' +
      what +
      '.',
    nodes(first),
  )
  // The part of the strip that is the easiest to talk about: the domain with the most money.
  const domains = c.atlas.domains
    .map((d) => ({ d, lines: loose.lines.filter((l) => l.node!.domain === d) }))
    .map((x) => ({ ...x, total: sum(x.lines.map(paid)) }))
    .sort((a, b) => b.total - a.total)
  if (domains[1]?.total > 0)
    c.find(
      domains[0].d.short +
        ' is the largest part of the long strip: ' +
        cost.text(domains[0].total) +
        ' in ' +
        count(domains[0].lines.length, 'capability') +
        '.',
      domains[0].lines.map((l) => l.node!),
    )
  const often = Math.max(0, ...[...users.values()].map((x) => x.length))
  if (often > 1) {
    const top = [...users].filter(([, on]) => on.length === often).map(([node]) => node)
    c.find(
      list(top.map((l) => l.short)) +
        (top.length === 1 ? ' is' : ' are') +
        ' on ' +
        (often === slips.length ? allOf(often, 'receipt', 'receipts') : often + ' receipts') +
        '. ' +
        (some
          ? 'Each receipt pays for the part that it uses.'
          : 'Each receipt pays 1/' + often + ' of the cost.'),
      top,
    )
  }
}
