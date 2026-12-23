import { path, rect } from '../scene/node.js'
import { draw } from '../scene/geometry.js'
import type { Point } from '../scene/geometry.js'
import { decimal, defineView, list } from './view.js'
import { groundOf } from '../scene/theme.js'

export const patchwork = defineView({
  id: 'patchwork',
  title: 'Patchwork',
  question: 'Who does this work, and how many times?',
  family: 'overview',
  guide:
    'Each patch is a capability. Each colour is a unit that does the work. A plain patch has one owner. A patch with many triangles shows the same work in many units.',
  channels: [
    {
      key: 'units',
      label: 'Units',
      kind: 'set',
      roles: ['units', 'systems', 'products'],
      any: true,
      hint: 'Add a set of organisation units, each with the capabilities that it does.',
    },
  ],
  ground: (t) => groundOf(t, '#E4EAEC'),
  draw(c) {
    const set = c.set('units')!
    const { domains, leaves } = c.atlas
    const owners = new Map(leaves.map((l) => [l.id, set.items.filter((i) => i.nodes.includes(l))]))
    const label = Math.min(180, c.width * 0.16)
    const gap = 7
    // Long domains continue on a second line.
    const area = c.width - label
    let size = 0,
      per = 1
    for (let n = 1; n <= Math.max(...domains.map((d) => d.leaves.length)); n++) {
      const lines = domains.reduce((a, d) => a + Math.ceil(d.leaves.length / n), 0)
      const s = Math.min(area / n - gap, (c.height - (domains.length - 1) * 6) / lines - gap, 118)
      if (s > size) {
        size = s
        per = n
      }
    }
    const lines = domains.reduce((a, d) => a + Math.ceil(d.leaves.length / per), 0)
    const extra = Math.max(
      0,
      Math.min(18, (c.height - lines * (size + gap)) / Math.max(1, domains.length - 1)),
    )
    const wide = Math.min(size * 1.5, area / per - gap)
    let y = 0
    for (const d of domains) {
      const rows = Math.ceil(d.leaves.length / per)
      const each = d.leaves.reduce((a, l) => a + owners.get(l.id)!.length, 0) / d.leaves.length
      const name = c.text.place(d.short, {
        width: label - 16,
        height: size - 18,
        max: 17,
        min: 11,
        weight: 700,
      })
      const mid = y + (rows * (size + gap) - gap) / 2
      c.add(
        c.cap(
          d,
          { x: 0, y, width: c.width, height: rows * (size + gap) },
          { 'data-group': 1 },
          c.block(0, mid - 9, name, { 'text-anchor': 'start', 'font-weight': 700 }),
          c.label(
            0,
            mid + name.height / 2 + 9,
            decimal(each) + (each === 1 ? ' unit each' : ' units each'),
            13,
            { fill: c.quiet },
          ),
        ),
      )
      d.leaves.forEach((l, i) => {
        const x = label + (i % per) * (wide + gap),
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
        if (n === 2) marks.push(path(draw([corner[1], corner[2], corner[3]]), { fill: c.member(list[1]) }))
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
          width: wide - 16,
          height: size - 16,
          max: 13,
          min: 8.5,
          weight: 600,
        })
        const w = fit.width + 10,
          h = fit.height + 5
        marks.push(
          rect(x + 3, yy + 3, wide - 6, size - 6, {
            fill: 'none',
            stroke: '#FFFFFF',
            'stroke-opacity': 0.85,
            'stroke-width': 1.3,
            'stroke-dasharray': '4 3.4',
          }),
          rect(C[0] - w / 2, C[1] - h / 2, w, h, { rx: 2, fill: c.theme.surface }),
          c.block(C[0], C[1], fit, { 'font-weight': 600, fill: c.on(c.theme.surface) }),
        )
        c.add(c.cap(l, { x, y: yy, width: wide, height: size }, {}, ...marks))
      })
      y += rows * (size + gap) + extra
    }
    c.legends.push({ type: 'items', items: set.items.map((i) => ({ label: i.name, color: c.member(i) })) })
    const many = leaves.map((l) => ({ l, n: owners.get(l.id)!.length })).sort((a, b) => b.n - a.n)
    const top = many.filter((m) => m.n === many[0].n && m.n > 1)
    if (top.length)
      c.find(
        many[0].n + ' units do the same work here: ' + list(top.map((m) => m.l.short)) + '.',
        top.map((m) => m.l),
      )
    const one = many.filter((m) => m.n === 1)
    c.find(
      one.length + ' of ' + leaves.length + ' capabilities have one owner.',
      one.map((m) => m.l),
    )
    const none = many.filter((m) => !m.n)
    if (none.length)
      c.find(
        none.length + ' capabilities have no owner.',
        none.map((m) => m.l),
      )
    c.description =
      'A quilt of ' + leaves.length + ' patches. Colours show the units that do each capability.'
  },
})
