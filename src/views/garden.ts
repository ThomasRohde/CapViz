import { groupShare, groupWords } from '../model/count.js'
import { circle, g, n, path } from '../scene/node.js'
import { mean, random } from '../scene/geometry.js'
import { At, insideOf } from './inside.js'
import { lower, rowsOf } from './parts.js'
import { count, decimal, defineView, list } from './view.js'
import type { Context } from './view.js'

const petal = (long: number, wide: number) =>
  'M0 0C' +
  [-wide, -long * 0.35, -wide * 0.85, -long * 0.92, 0, -long].map(n).join(' ') +
  'C' +
  [wide * 0.85, -long * 0.92, wide, -long * 0.35, 0, 0].map(n).join(' ') +
  'Z'

export const garden = defineView({
  id: 'garden',
  title: 'Garden',
  question: 'What holds each group back?',
  family: 'quality',
  guide:
    'Each flower is a group. Each petal is one aspect. A long petal is strong. The white petal is the weakest aspect. A high stem shows a high mean.',
  ground: (t) => (t.dark ? '#0F211B' : '#DDEBDD'),
  limit: 48,
  counts: 'groups',
  channels: [
    {
      key: 'aspects',
      label: 'Aspects',
      kind: 'measures',
      roles: ['aspect'],
      min: 3,
      any: true,
      hint: 'Add three measures or more on the same scale, such as people, process and data. Give them the role "aspect".',
    },
  ],
  draw(c) {
    const aspects = c.measures('aspects').slice(0, 9)
    const k = aspects.length
    const { domains, groups } = c.atlas
    const of = domains.map((d) => groups.filter((q) => q.domain === d))
    const widths = of.map((q) => q.length + 0.3)
    let best = { unit: 0, rows: [] as number[][] }
    for (let r = 1; r <= domains.length; r++) {
      const rows = rowsOf(widths, r)
      const across = Math.max(...rows.map((q) => q.reduce((a, i) => a + widths[i], 0)))
      const unit = Math.min(c.width / across, (c.height / rows.length) * 0.31, 190)
      if (unit > best.unit) best = { unit, rows }
    }
    const { unit, rows } = best
    // Domains without groups have one flower each. These stand over the full width, and need one name only.
    const alone = groups.every((q) => q.implicit)
    const step = alone
      ? Math.min(1.8 * unit, c.width / Math.max(...rows.map((q) => q.reduce((a, i) => a + widths[i], 0))))
      : unit
    const high = c.height / rows.length
    const s = unit / 104
    const angle = 360 / k
    const wide = Math.min(18, 88 / k) * s
    const night = c.theme.dark
    const hills = night ? ['#17332A', '#1D3F33', '#234A3C'] : ['#CADFCB', '#B9D3BB', '#A9C8AD']
    const stem = night ? '#5E9A72' : '#3C6B4A',
      leaf = night ? '#4A8160' : '#5B8E62'
    const pad = 80
    const weakest = new Map<string, number>()
    const scores: { group: (typeof groups)[number]; mean: number }[] = []
    rows.forEach((row, ri) => {
      const base = (ri + 1) * high - 44 * s
      const x1 = c.width + pad
      const w = x1 + pad
      const bottom = ri === rows.length - 1 ? c.height + 200 : (ri + 1) * high + 12
      c.add(
        path(
          'M' +
            -pad +
            ' ' +
            n(base) +
            'C' +
            [w * 0.17, base - 9 * s, w * 0.3, base + 7 * s, w * 0.5 - pad, base - 2].map(n).join(' ') +
            'S' +
            [w * 0.8, base + 8 * s, x1, base - 4 * s].map(n).join(' ') +
            'V' +
            n(bottom) +
            'H' +
            -pad +
            'Z',
          { fill: hills[ri % hills.length] },
        ),
      )
      const used = row.reduce((a, i) => a + widths[i], 0) * step
      let x = Math.max(0, (c.width - used) / 2)
      for (const di of row) {
        const d = domains[di],
          hue = c.color(d)
        const top = base - high + 44 * s + (ri ? 30 : 16) * s
        const sizeD = Math.max(12, Math.min(18, 17 * s))
        const flowers = of[di].map((group, j) => {
          const values = aspects.map((a) => a.part(group))
          const have = values.filter((v): v is number => v !== undefined)
          const m = have.length ? mean(have) : 0
          const lo = have.length ? Math.min(...have) : -1
          if (have.length === k) {
            scores.push({ group, mean: m })
            values.forEach(
              (v, i) => v === lo && weakest.set(aspects[i].label, (weakest.get(aspects[i].label) ?? 0) + 1),
            )
          }
          const next = random(group.id)
          const cx0 = x + (j + 0.5 + (alone ? 0.15 : 0.08)) * step
          const sway = (next() - 0.5) * 22 * s
          const head = 70 * s
          const reach = base - top - sizeD - head * 2
          const y =
            base - head * 0.72 - 18 * s - Math.max(0, Math.min(1, (m - 0.12) / 0.7)) * Math.max(0, reach)
          const cx = cx0 + sway * 0.4
          const name = c.text.place(alone ? c.names(group.domain) : group.short, {
            width: step * (alone ? 1.24 : 1) - 8,
            height: 32 * s + 6,
            max: (alone ? 17 : 14.5) * Math.min(1.15, s),
            min: 9,
            weight: alone ? 700 : 600,
            lines: alone ? 1 : 2,
          })
          const low = aspects.filter((_, i) => values[i] === lo)
          const ly = base - 24 * s
          return c.cap(
            alone ? group.domain : group,
            { x: cx0 - step / 2, y: y - head, width: step, height: base - y + head + 34 * s },
            { 'data-group': 1 },
            path(
              'M' +
                n(cx0) +
                ' ' +
                n(base + 4 * s) +
                'Q' +
                n(cx0 + sway) +
                ' ' +
                n((base + y) / 2) +
                ' ' +
                n(cx) +
                ' ' +
                n(y),
              {
                fill: 'none',
                stroke: stem,
                'stroke-width': 3.4 * s,
                'stroke-linecap': 'round',
              },
            ),
            path(
              'M' +
                n(cx0 + 1) +
                ' ' +
                n(ly + 14 * s) +
                'q' +
                [26 * s, -4 * s, 32 * s, -26 * s].map(n).join(' ') +
                'q' +
                [-28 * s, 2 * s, -32 * s, 26 * s].map(n).join(' ') +
                'z',
              { fill: leaf },
            ),
            m > 0.48 &&
              path(
                'M' +
                  n(cx0) +
                  ' ' +
                  n(ly - 10 * s) +
                  'q' +
                  [-24 * s, -4 * s, -29 * s, -24 * s].map(n).join(' ') +
                  'q' +
                  [26 * s, 2 * s, 29 * s, 24 * s].map(n).join(' ') +
                  'z',
                { fill: leaf },
              ),
            g(
              { transform: 'translate(' + n(cx) + ' ' + n(y) + ')' },
              values.map((v, i) =>
                path(petal((23 + (v ?? 0) * 49) * s, wide), {
                  transform: 'rotate(' + n(i * angle) + ')',
                  fill: v === undefined ? 'none' : v === lo ? '#FFFFFF' : hue,
                  stroke: v === lo || v === undefined ? (night ? '#0F211B' : c.ink) : c.ground,
                  'stroke-width': (v === lo ? 1.8 : 1.2) * Math.min(1.2, s),
                  'stroke-dasharray': v === undefined ? '3 3' : null,
                }),
              ),
              circle(0, 0, 8.5 * s, { 'data-mark': 1, fill: night ? '#0F211B' : c.ink }),
            ),
            c.lines(cx0, base + (alone ? 5 : 10) * s + name.size, name.lines, name.size, name.leading, {
              'text-anchor': 'middle',
              'font-weight': alone ? 700 : 600,
              fill: c.on(hills[ri % hills.length]),
            }),
            // With room for it, the weakest aspect has its name too.
            alone &&
              low.length > 0 &&
              c.label(
                cx0,
                base + 5 * s + name.size * 2.3,
                c.text.cut(
                  list(low.map((a) => a.label)) + ' ' + decimal(low[0].of(group)!),
                  name.size * 0.86,
                  step * 1.24 - 8,
                ),
                name.size * 0.86,
                { 'text-anchor': 'middle', fill: c.on(hills[ri % hills.length]) },
              ),
          )
        })
        if (alone) c.add(...flowers)
        else
          c.add(
            c.cap(
              d,
              { x, y: top - sizeD, width: widths[di] * unit, height: high - 10 },
              { 'data-group': 1 },
              c.label(x + 0.1 * unit, top, c.text.cut(d.name, sizeD, widths[di] * unit - 8, 700), sizeD, {
                'font-weight': 700,
                fill: c.tone(hue),
              }),
            ),
            ...flowers,
          )
        x += widths[di] * step
      }
    })
    c.legends.push({
      type: 'art',
      label: aspects.map((a, i) => i + 1 + ' ' + a.label).join('   '),
      width: 46,
      height: 42,
      marks: [
        g(
          { transform: 'translate(23 22)' },
          aspects.map((_, i) =>
            path(petal(21, 46 / k), {
              transform: 'rotate(' + n(i * angle) + ')',
              fill: c.quiet,
              stroke: c.ground,
            }),
          ),
          aspects.map((_, i) => {
            const a = (i * angle * Math.PI) / 180
            return c.label(Math.sin(a) * 13.5, 3.2 - Math.cos(a) * 13.5, String(i + 1), 9, {
              'text-anchor': 'middle',
              'font-weight': 700,
              fill: c.ground,
            })
          }),
        ),
      ],
    })
    c.legends.push({ type: 'items', items: [{ label: 'Weakest aspect', color: '#FFFFFF' }] })
    const order = [...weakest].sort((a, b) => b[1] - a[1])
    if (order.length)
      c.find(order[0][0] + ' is the weakest aspect in ' + groupShare(c.atlas, order[0][1]) + '.')
    scores.sort((a, b) => a.mean - b.mean)
    if (scores.length > 2)
      c.find(
        'The smallest flowers are ' +
          list(scores.slice(0, 3).map((q) => q.group.short)) +
          '. The best is ' +
          scores[scores.length - 1].group.short +
          '.',
        scores.slice(0, 3).map((q) => (q.group.implicit ? q.group.domain : q.group)),
      )
    tellInside(c)
    c.description =
      count(groups.length, 'flower') +
      '. Each flower shows a ' +
      groupWords(c.atlas)[0] +
      ' in ' +
      k +
      ' aspects: ' +
      aspects.map((a) => lower(a.label)).join(', ') +
      '. The scale is from ' +
      decimal(aspects[0].low) +
      ' to ' +
      aspects[0].text(aspects[0].high) +
      '.'
  },
})

/** A petal is a mean. This names the shortest one of a single capability, and counts the weakest aspects. */
function tellInside(c: Context) {
  const inside = insideOf(c, 'aspects')
  if (!inside) return
  const aspects = inside.data.measures('aspects').slice(0, 9)
  const all = inside.leaves.flatMap((node) => {
    const values = aspects.map((a) => a.part(node))
    if (values.some((v) => v === undefined)) return []
    const low = Math.min(...(values as number[]))
    return [{ node, low, weak: aspects.filter((_, i) => values[i] === low) }]
  })
  if (!all.length) return
  const times = aspects
    .map((a) => ({ a, n: all.filter((q) => q.weak.includes(a)).length }))
    .sort((p, q) => q.n - p.n)
  const [first] = [...all].sort((p, q) => p.low - q.low)
  c.find(
    `${At(inside)}, ${times[0].a.label} is the weakest in ${times[0].n} of ${count(all.length, 'capability')}. ` +
      `One of the shortest petals is ${first.weak[0].label} in ${inside.name(first.node)}: ${first.weak[0].text(first.weak[0].of(first.node))}.`,
    [inside.holder(first.node)],
  )
}
