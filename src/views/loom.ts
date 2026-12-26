import { groupCount, groupWords, levelName } from '../model/count.js'
import type { Item, Node } from '../model/types.js'
import { line, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { standsFor } from './inside.js'
import { halo } from './parts.js'
import { count, defineView, list } from './view.js'
import { idleText, runAtOnce, splitOf } from './work.js'
import type { Context } from './view.js'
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
    'Vertical threads are capability groups. Horizontal threads are programmes. Where a programme goes over a group, it changes that group. It goes under the groups that it does not change. A red knot shows a collision: many programmes at the same time.',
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
    const unit = !set.dated ? 'period' : ({ 12: 'year', 6: 'half year', 3: 'quarter' }[long] ?? 'month')
    const slots = known.length ? Math.floor(last / long + 1e-9) - Math.floor(first / long) + 1 : 1
    const many = c.atlas.groups.length > 44
    const cols = many ? c.atlas.domains : c.atlas.groups
    const touches = (i: Item, col: Node) => i.nodes.some((l) => (many ? l.domain : l.group) === col)
    const rows = Array.from({ length: slots }, (_, k) => {
      const a = from + k * long,
        b = a + long
      const here = known.filter((i) =>
        set.dated ? i.start! < b && i.end! >= a : i.start! <= a && i.end! >= a,
      )
      return { name: set.dated ? period(a, long) : (set.periods[a] ?? String(a + 1)), here, k }
    }).filter((r) => r.here.length)
    // Nobody knows when these programmes come, so they have a row of their own, and no row says "at the same time".
    const undated = items.filter((i) => !known.includes(i))
    if (undated.length) rows.push({ name: 'No date', here: undated, k: Infinity })
    const side = Math.min(238, c.width * 0.21)
    const cw = (c.width - side) / cols.length
    const ww = cw * 0.72
    const X = (i: number) => side + i * cw + cw / 2
    const head = 66
    const threads = rows.reduce((a, r) => a + r.here.length, 0)
    // A slide needs a line of text in each period, so there the gaps become smaller first.
    const slot = (c.height - head - 8) / rows.length
    const gap = Math.min(12, (c.height * 0.12) / rows.length, Math.max(0, slot - c.smallest * 1.2))
    const pit = Math.min(26, ((slot - gap) * rows.length) / Math.max(1, threads))
    // In a low drawing, the names of the threads need more height than there is.
    if (!c.smallest && c.width < 1000 && pit < 6.8 && pit * 1.6 >= 6.8) c.enlarge = 6.8 / pit
    const size = Math.max(8, Math.min(13.5, pit * 0.92))
    // With many programmes, a thread is too thin for a name. Then a number stands on each knot, and a programme
    // has its name once, in the period of its start.
    const dense = pit < Math.max(6.8, c.smallest / 0.92) && c.enlarge === 1
    // On a slide, each period then has the height of one line of text, and the busy ones have more.
    const line1 = dense ? Math.min(c.smallest * 1.2, slot) : 0
    const spare = pit * threads - line1 * rows.length
    const highOf = (r: (typeof rows)[number]) =>
      line1 && spare > -0.01 ? line1 + (spare * r.here.length) / threads : r.here.length * pit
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
          standsFor(col),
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
    // With many programmes, three at the same time are nothing special. Then a knot marks the highest numbers.
    const crowds = rows.flatMap((r) =>
      r.k === Infinity ? [] : cols.map((col) => r.here.filter((i) => touches(i, col)).length),
    )
    let knot = 3
    while (dense && crowds.filter((v) => v >= knot).length > crowds.length * 0.15) knot++
    const least = knot === 3 ? 'three' : String(knot)
    const labels: Mark[] = [],
      numbers: Mark[] = []
    const startsIn = (item: Item, k: number) =>
      item.start !== undefined &&
      (set.dated ? item.start >= from + k * long : item.start === from + k * long)
    /** The programmes that start in a period, as far as there is room beside it. */
    const starting = (r: (typeof rows)[number], y: number, h: number): Mark[] => {
      const fresh = r.here.filter((i) => startsIn(i, r.k) || r === rows[0] || r.k === Infinity)
      const s = Math.max(9.6, c.text.floor),
        lead = s * 1.16
      const x = c.text.width('Q4 0000', 15, 700) + 10
      const room = Math.max(1, Math.floor((h + gap * 0.5) / lead))
      const shown = fresh.length > room ? room - 1 : fresh.length
      const lines = fresh.slice(0, shown).map((i) => c.text.cut(i.name, s, side - x - 8, 500))
      if (shown < fresh.length)
        lines.push(shown ? `and ${fresh.length - shown} more` : count(fresh.length, 'start'))
      return lines.map((t, i) =>
        c.label(x, y + s * 0.95 + i * lead, t, s, { fill: t.startsWith('and ') ? c.quiet : c.ink }),
      )
    }
    const busy: { col: Node; row: string; n: number; items: Item[] }[] = []
    let y = head + 6
    let lastLabel = -Infinity
    for (const r of rows) {
      const h = highOf(r),
        pit = h / r.here.length
      // In a low drawing, short periods share one label.
      const base = y + (dense ? 13 : 11)
      if (base - lastLabel >= 13) {
        labels.push(c.label(0, base, r.name, 15, { 'font-weight': 700 }))
        lastLabel = base
      }
      if (dense) labels.push(...starting(r, y, h))
      const hits = cols.map((col) => r.here.filter((i) => touches(i, col)))
      r.here.forEach((item, j) => {
        const cy = y + j * pit + pit / 2
        const starts = startsIn(item, r.k) || r.k === Infinity
        if (!dense)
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
                fill: hits[i].length >= knot && r.k !== Infinity ? hot : c.ink,
              }),
            ],
          })
        })
      })
      hits.forEach((h1, i) => {
        if (dense && h1.length > 1) {
          const many = h1.length >= knot && r.k !== Infinity
          const s = Math.min(15, Math.max(10, c.smallest, h * 0.5))
          numbers.push(
            c.label(X(i), y + h / 2 + s * 0.35, String(h1.length), s, {
              'text-anchor': 'middle',
              'font-weight': 700,
              fill: many ? c.tone(hot) : c.ink,
              ...halo(c.ground, 5),
            }),
          )
        }
        if (h1.length < knot || r.k === Infinity) return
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
    c.add(weft, warp, over, knots, numbers, labels)
    c.legends.push({
      type: 'items',
      items: [
        { label: 'The programme changes this group', color: c.ink },
        ...(known.length
          ? [
              {
                label: (knot === 3 ? 'Three' : least) + ` programmes or more in the same ${unit}`,
                color: hot,
              },
            ]
          : []),
        ...(dense ? [{ label: 'Number: the programmes in this period', color: c.ground }] : []),
      ],
    })
    busy.sort((a, b) => b.n - a.n)
    const words: [string, string] = many ? [c.top, c.top + 's'] : groupWords(c.atlas)
    if (busy.length) {
      const top = busy.filter((b) => b.n === busy[0].n)
      // The names are true for all periods in the sentence.
      const sameItems = (b: (typeof busy)[number]) => b.items.every((i) => top[0].items.includes(i))
      c.find(
        top[0].n +
          ' programmes change ' +
          top[0].col.short +
          (runAtOnce(top[0].items) ? ' at the same time, in ' : ` in the same ${unit}: `) +
          list([...new Set(top.filter((b) => b.col === top[0].col && sameItems(b)).map((b) => b.row))]) +
          (runAtOnce(top[0].items) ? ': ' : '. They are ') +
          list(
            top[0].items.map((i) => i.name),
            5,
          ) +
          '.',
        [standsFor(top[0].col)],
      )
      const who = [...new Set(busy.map((b) => b.col))]
      c.find(
        count(who.length, ...words) +
          (who.length === 1 ? ' has' : ' have') +
          ` ${least} programmes or more in the same ${unit}: ` +
          list(
            who.map((x) => x.short),
            5,
          ) +
          '.',
        who.map(standsFor),
      )
    } else if (known.length) c.find('No ' + words[0] + ` has three programmes in the same ${unit}.`)
    const { over: past, live } = splitOf(c.atlas, set)
    if (past.length)
      c.find(
        live.length
          ? `${past.length} of ${count(items.length, 'programme')} ${past.length === 1 ? 'has' : 'have'} ended: ${list(past.map((i) => i.name))}.`
          : idleText(c.atlas, set),
      )
    if (undated.length)
      c.find(
        known.length
          ? `${count(undated.length, 'programme')} of ${items.length} ${undated.length === 1 ? 'has' : 'have'} no start or no end, so nobody knows what comes at the same time: ${list(undated.map((i) => i.name))}.`
          : 'No programme has a start and an end in the model, so nobody knows which ones come at the same time.',
      )
    if (many && known.length) tellSingle(c, known, rows, unit)
    const calm = cols.filter((col) => !items.some((i) => touches(i, col)))
    if (calm.length)
      c.find('No programme changes ' + list(calm.map((x) => x.short)) + '.', calm.map(standsFor))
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

/** A column is a full domain. This finds the single capability that the most programmes change in one period. */
function tellSingle(
  c: Context,
  items: readonly Item[],
  rows: readonly { name: string; here: Item[] }[],
  unit: string,
) {
  const used = c.atlas.leaves.filter((l) => items.some((i) => i.nodes.includes(l)))
  const most = used
    .flatMap((node) =>
      rows.map((r) => ({ node, row: r.name, own: r.here.filter((i) => i.nodes.includes(node)) })),
    )
    .sort((a, b) => b.own.length - a.own.length)[0]
  if (!most) return
  const { node, own, row } = most
  c.find(
    own.length < 2
      ? `No single capability ${levelName(c.atlas)} has two programmes in the same ${unit}.`
      : `The single capability with the most is ${node.short} (${node.domain.short}): ` +
          `${own.length} programmes in ${row}, ${list(
            own.map((i) => i.name),
            5,
          )}.`,
    own.length < 2 ? [] : [node],
  )
}
