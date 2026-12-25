import { groupCount, groupWords } from '../model/count.js'
import type { Item, Node } from '../model/types.js'
import { line, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { halo } from './parts.js'
import { count, defineView, list } from './view.js'
import { groundOf } from '../scene/theme.js'

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** The name of a period that starts at a month and lasts some months. */
const period = (at: number, long: number) => {
  const y = Math.floor(at / 12),
    m = at % 12
  return long === 12
    ? String(y)
    : long === 6
      ? 'H' + (m / 6 + 1) + ' ' + y
      : long === 3
        ? 'Q' + (m / 3 + 1) + ' ' + y
        : months[m] + ' ' + y
}

export const loom = defineView({
  id: 'loom',
  title: 'Loom',
  question: 'Where do our change programmes collide?',
  family: 'change',
  guide:
    'Vertical threads are capability groups. Horizontal threads are programmes. Where a programme goes over a group, it changes that group. It goes under the groups that it does not change. A red knot shows three or more programmes at the same time.',
  aspect: 1.6,
  least: 480,
  ground: (t) => groundOf(t, '#F4F7F8'),
  // The columns are domains, so the size of the model makes no difference.
  limit: Infinity,
  channels: [
    {
      key: 'programmes',
      label: 'Programmes',
      kind: 'set',
      roles: ['programmes'],
      hint: 'Add a set of change programmes with the role "programmes". Give each one a start, an end and the capabilities that it changes.',
    },
  ],
  draw(c) {
    const set = c.set('programmes')!
    const items = set.items.filter((i) => i.nodes.length)
    const known = items.filter((i) => i.start !== undefined && i.end !== undefined)
    const first = Math.min(...known.map((i) => i.start!)),
      last = Math.max(...known.map((i) => i.end!))
    let long = 1
    if (set.dated) {
      const all = last - first
      long = all > 96 ? 12 : all > 48 ? 6 : all > 8 ? 3 : 1
    }
    const from = known.length ? Math.floor(first / long) * long : 0
    const slots = known.length ? Math.floor(last / long + 1e-9) - Math.floor(first / long) + 1 : 1
    const many = c.atlas.groups.length > 44
    const cols = many ? c.atlas.domains : c.atlas.groups
    const touches = (i: Item, col: Node) => i.nodes.some((l) => (many ? l.domain : l.group) === col)
    const rows = Array.from({ length: slots }, (_, k) => {
      const a = from + k * long,
        b = a + long
      const here = items.filter(
        (i) =>
          i.start === undefined ||
          i.end === undefined ||
          (set.dated ? i.start < b && i.end >= a : i.start <= a && i.end >= a),
      )
      return { name: set.dated ? period(a, long) : (set.periods[a] ?? String(a + 1)), here, k }
    }).filter((r) => r.here.length)
    const side = Math.min(238, c.width * 0.21)
    const cw = (c.width - side) / cols.length
    const ww = cw * 0.72
    const X = (i: number) => side + i * cw + cw / 2
    const head = 66
    const threads = rows.reduce((a, r) => a + r.here.length, 0)
    const gap = Math.min(12, (c.height * 0.12) / rows.length)
    const pit = Math.min(26, (c.height - head - 8 - gap * rows.length) / Math.max(1, threads))
    // In a low drawing, the names of the threads need more height than there is.
    if (c.width < 1000 && pit < 6.8) c.enlarge = Math.min(1.6, 6.8 / Math.max(1, pit))
    const size = Math.max(8, Math.min(13.5, pit * 0.92))
    const hot = c.theme.dark ? '#FF6B42' : '#D63A12'
    const bottom = head + 14 + threads * pit + gap * rows.length
    const warp: Mark[] = [],
      weft: Mark[] = [],
      over: Mark[] = [],
      knots: Mark[] = []
    cols.forEach((col, i) => {
      const hue = c.color(col)
      const x = X(i)
      const up = i % 2 === 1
      const name = c.text.place(col.short, {
        width: cw * 1.85,
        height: 28,
        max: 13,
        min: 8,
        weight: 600,
        lines: 2,
      })
      const edge = Math.min(c.width - name.width / 2 + 4, x)
      const y = up
        ? 24 - (name.lines.length - 1) * name.leading + 0
        : 52 - (name.lines.length - 1) * name.leading
      warp.push(
        c.cap(
          col,
          { x: x - cw / 2, y: 0, width: cw, height: bottom },
          { 'data-group': 1 },
          rect(x - ww / 2, head - 4, ww, bottom - head + 2, { fill: c.tint(hue, 0.6), 'data-mark': 1 }),
          path(
            'M' +
              (x - ww / 6).toFixed(1) +
              ' ' +
              (head - 4) +
              'V' +
              (bottom - 2).toFixed(1) +
              'M' +
              (x + ww / 6).toFixed(1) +
              ' ' +
              (head - 4) +
              'V' +
              (bottom - 2).toFixed(1),
            { stroke: c.tint(hue, 0.42) },
          ),
          up && line(x, 28, x, head - 8, { stroke: c.tint(c.quiet, 0.4) }),
          c.lines(edge, y, name.lines, name.size, name.leading, {
            'text-anchor': 'middle',
            'font-weight': 600,
            ...halo(c.ground, 3),
          }),
        ),
      )
    })
    const labels: Mark[] = []
    const busy: { col: Node; row: string; n: number; items: Item[] }[] = []
    let y = head + 6
    for (const r of rows) {
      const h = r.here.length * pit
      labels.push(c.label(0, y + 11, r.name, 15, { 'font-weight': 700 }))
      const hits = cols.map((col) => r.here.filter((i) => touches(i, col)))
      r.here.forEach((item, j) => {
        const cy = y + j * pit + pit / 2
        const starts =
          item.start !== undefined &&
          (set.dated ? item.start >= from + r.k * long : item.start === from + r.k * long)
        labels.push(
          c.label(
            side - 10,
            cy + size * 0.35,
            c.text.cut(item.name, size, side - 78, starts ? 700 : 400),
            size,
            {
              'text-anchor': 'end',
              'font-weight': starts ? 700 : 400,
              fill: starts ? c.ink : c.quiet,
            },
          ),
        )
        weft.push(
          line(side - 2, cy, c.width, cy, { stroke: c.tint(c.quiet, 0.5), 'stroke-width': pit * 0.36 }),
        )
        cols.forEach((col, i) => {
          if (!touches(item, col)) return
          over.push({
            tag: 'g',
            attrs: { 'data-item': set.id + '/' + item.id },
            children: [
              rect(X(i) - ww / 2 - cw * 0.1, cy - pit * 0.33, ww + cw * 0.2, pit * 0.66, {
                rx: pit * 0.33,
                fill: hits[i].length >= 3 ? hot : c.ink,
              }),
            ],
          })
        })
      })
      hits.forEach((h1, i) => {
        if (h1.length < 3) return
        busy.push({ col: cols[i], row: r.name, n: h1.length, items: h1 })
        knots.push(
          rect(X(i) - cw / 2 + 0.5, y - 3.5, cw - 1, h + 7, {
            rx: 6,
            fill: 'none',
            stroke: hot,
            'stroke-width': 2.2,
          }),
        )
      })
      y += h + gap
    }
    // A thread goes under a warp thread, except where the programme changes that group.
    c.add(weft, warp, over, knots, labels)
    c.legends.push({
      type: 'items',
      items: [
        { label: 'The programme changes this group', color: c.ink },
        { label: 'Three programmes or more at the same time', color: hot },
      ],
    })
    busy.sort((a, b) => b.n - a.n)
    const words: [string, string] = many ? [c.top, c.top + 's'] : groupWords(c.atlas)
    if (busy.length) {
      const top = busy.filter((b) => b.n === busy[0].n)
      c.find(
        top[0].n +
          ' programmes change ' +
          top[0].col.short +
          ' at the same time, in ' +
          list([...new Set(top.filter((b) => b.col === top[0].col).map((b) => b.row))]) +
          ': ' +
          list(
            top[0].items.map((i) => i.name),
            5,
          ) +
          '.',
        [top[0].col],
      )
      const who = [...new Set(busy.map((b) => b.col))]
      c.find(
        count(who.length, ...words) +
          (who.length === 1 ? ' has' : ' have') +
          ' three programmes or more at the same time: ' +
          list(
            who.map((x) => x.short),
            5,
          ) +
          '.',
        who,
      )
    } else c.find('No ' + words[0] + ' has three programmes at the same time.')
    const calm = cols.filter((col) => !items.some((i) => touches(i, col)))
    if (calm.length) c.find('No programme changes ' + list(calm.map((x) => x.short)) + '.', calm)
    c.description =
      'A woven chart of ' +
      count(items.length, 'programme') +
      ' and ' +
      (many ? count(cols.length, ...words) : groupCount(c.atlas)) +
      ' over ' +
      count(rows.length, 'period') +
      '.'
  },
})
