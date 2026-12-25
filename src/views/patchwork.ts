import { shareOf, shownCount } from '../model/count.js'
import { path, rect } from '../scene/node.js'
import { clamp, draw } from '../scene/geometry.js'
import type { Point } from '../scene/geometry.js'
import { count, decimal, defineView, list } from './view.js'
import { groundOf } from '../scene/theme.js'
import type { Node } from '../model/types.js'
import { rowsOf } from './parts.js'

export const patchwork = defineView({
  id: 'patchwork',
  title: 'Patchwork',
  question: 'Who does this work, and how many times?',
  family: 'overview',
  guide:
    'Each patch is a capability. Each colour is a unit that does the work. A plain patch has one owner. A patch with many triangles shows the same work in many units.',
  limit: 200,
  channels: [
    {
      key: 'units',
      label: 'Units',
      kind: 'set',
      roles: ['units', 'systems', 'products'],
      any: 'unknown',
      hint: 'Add a set of organisation units, each with the capabilities that it does.',
    },
  ],
  ground: (t) => groundOf(t, '#E4EAEC'),
  draw(c) {
    const set = c.set('units')!
    const { domains, leaves } = c.atlas
    const owners = new Map(leaves.map((l) => [l.id, set.items.filter((i) => i.nodes.includes(l))]))
    // Many domains stand in two columns or more. Take the grid with the largest patches.
    const gapOf = (s: number) => clamp(s * 0.16, 2.5, 7)
    const between = 26
    const grid = { area: 0, size: 0, wide: 0, per: 1, columns: [domains], label: 0, column: c.width }
    for (let k = 1; k <= Math.min(4, domains.length); k++) {
      const column = (c.width - (k - 1) * between) / k
      const label = Math.min(180, column * (k > 1 ? 0.24 : 0.16))
      for (let per = 1; per <= Math.max(...domains.map((d) => d.leaves.length)); per++) {
        const lines = (list: readonly Node[]) =>
          list.reduce((a, d) => a + Math.ceil(d.leaves.length / per), 0)
        const columns = rowsOf(
          domains.map((d) => Math.ceil(d.leaves.length / per)),
          k,
        ).map((row) => row.map((i) => domains[i]))
        const room = (column - label) / per
        let size = Infinity
        for (const list of columns) {
          const each = (c.height - (list.length - 1) * 6) / lines(list)
          size = Math.min(size, each - gapOf(each), 118)
        }
        size = Math.min(size, room - gapOf(room))
        const wide = Math.min(size * 1.5, room - gapOf(size))
        // A patch above this size gives no more, so fewer columns win.
        const area = Math.min(size, 60) * Math.min(wide, 84) * (1 - k * 0.04)
        if (area > grid.area + 0.5) Object.assign(grid, { area, size, wide, per, columns, label, column })
      }
    }
    const { size, wide, per, label } = grid
    const gap = gapOf(size)
    const small = wide < 58
    grid.columns.forEach((list, index) => {
      const left = index * (grid.column + between)
      const lines = list.reduce((a, d) => a + Math.ceil(d.leaves.length / per), 0)
      const extra = Math.max(
        0,
        Math.min(18, (c.height - lines * (size + gap)) / Math.max(1, list.length - 1)),
      )
      let y = 0
      for (const d of list) {
        const rows = Math.ceil(d.leaves.length / per)
        const high = rows * (size + gap) - gap
        const each = d.leaves.reduce((a, l) => a + owners.get(l.id)!.length, 0) / d.leaves.length
        // When no patch has two units, the mean says less than the number of patches without one.
        const none = d.leaves.filter((l) => !owners.get(l.id)!.length).length
        const note =
          none && d.leaves.every((l) => owners.get(l.id)!.length < 2)
            ? none + (none === 1 ? ' has' : ' have') + ' no owner'
            : decimal(each) + (each === 1 ? ' unit each' : ' units each')
        const noted = high > 34 && c.text.width(note, 13) < label
        const name = c.text.place(d.short, {
          width: label - 12,
          height: Math.max(12, high - (noted ? 18 : 0) + extra / 2),
          max: 17,
          min: high < 24 ? 9 : 11,
          weight: 700,
        })
        const mid = y + high / 2
        c.add(
          c.cap(
            d,
            { x: left, y, width: grid.column, height: high + gap },
            { 'data-group': 1 },
            c.block(left, mid - (noted ? 9 : 0), name, { 'text-anchor': 'start', 'font-weight': 700 }),
            noted && c.label(left, mid + name.height / 2 + 9, note, 13, { fill: c.quiet }),
          ),
        )
        d.leaves.forEach((l, i) => {
          const x = left + label + (i % per) * (wide + gap),
            yy = y + Math.floor(i / per) * (size + gap)
          const list = owners.get(l.id)!
          const C: Point = [x + wide / 2, yy + size / 2]
          const corner: Point[] = [
            [x, yy],
            [x + wide, yy],
            [x + wide, yy + size],
            [x, yy + size],
          ]
          const n = list.length
          const marks = [rect(x, yy, wide, size, { fill: n ? c.member(list[0]) : c.empty })]
          if (n === 2)
            marks.push(path(draw([corner[1], corner[2], corner[3]]), { fill: c.member(list[1]) }))
          else if (n > 2) {
            // Triangles around the centre: three units share four sides, more units share more sides.
            const sides = n === 3 ? [0, 1, 2, 0] : Array.from({ length: Math.max(4, n) }, (_, k) => k)
            const round: Point[] = sides.map((_, k) => {
              const t = (k / sides.length) * 4,
                s = Math.floor(t),
                f = t - s
              const a = corner[s],
                b = corner[(s + 1) % 4]
              return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
            })
            sides.forEach((o, k) => {
              const from = round[k],
                to = round[(k + 1) % sides.length]
              const t0 = Math.floor((k / sides.length) * 4),
                t1 = Math.floor(((k + 1) / sides.length) * 4 - 1e-9)
              const between = t1 > t0 ? [corner[t1]] : []
              marks.push(path(draw([from, ...between, to, C]), { fill: c.member(list[o]) }))
            })
          }
          const fit = c.text.place(l.short, {
            width: wide - (small ? 7 : 16),
            height: size - (small ? 5 : 16),
            max: 13,
            min: small ? 7.5 : 8.5,
            weight: 600,
          })
          const w = Math.min(wide - 2, fit.width + (small ? 4 : 10)),
            h = Math.min(size - 2, fit.height + (small ? 2 : 5))
          // A stub of a name tells nothing, so a very small patch has its colours only.
          const said = !fit.cut || fit.lines.join('').length > 5
          marks.push(
            rect(x + 3, yy + 3, wide - 6, size - 6, {
              fill: 'none',
              stroke: '#FFFFFF',
              'stroke-opacity': 0.85,
              'stroke-width': small ? 0.9 : 1.3,
              'stroke-dasharray': '4 3.4',
            }),
          )
          if (said)
            marks.push(
              rect(C[0] - w / 2, C[1] - h / 2, w, h, { rx: 2, fill: c.theme.surface }),
              c.block(C[0], C[1], fit, { 'font-weight': 600, fill: c.on(c.theme.surface) }),
            )
          c.add(c.cap(l, { x, y: yy, width: wide, height: size }, {}, ...marks))
        })
        y += rows * (size + gap) + extra
      }
    })
    c.legends.push({ type: 'items', items: set.items.map((i) => ({ label: i.name, color: c.member(i) })) })
    const many = leaves.map((l) => ({ l, n: owners.get(l.id)!.length })).sort((a, b) => b.n - a.n)
    const top = many.filter((m) => m.n === many[0].n && m.n > 1)
    if (top.length)
      c.find(
        many[0].n +
          ' units do the same work in ' +
          shownCount(c.atlas, top.length) +
          ': ' +
          list(top.map((m) => m.l.short)) +
          '.',
        top.map((m) => m.l),
      )
    const one = many.filter((m) => m.n === 1)
    c.find(
      (top.length ? one.length + ' of ' + leaves.length + ' capabilities' : shareOf(c.atlas, one.length)) +
        (one.length === 1 ? ' has' : ' have') +
        ' one owner.',
      one.map((m) => m.l),
    )
    const none = many.filter((m) => !m.n)
    if (none.length)
      c.find(
        count(none.length, 'capability') + (none.length === 1 ? ' has' : ' have') + ' no owner.',
        none.map((m) => m.l),
      )
    c.description =
      'A quilt with a patch for each of ' + shownCount(c.atlas) + '. Colours show the units that do it.'
  },
})
