import { shareOf, shownCount } from '../model/count.js'
import { g, h, path } from '../scene/node.js'
import { clamp, draw } from '../scene/geometry.js'
import { mix } from '../scene/color.js'
import { hexagon, hexMap } from '../scene/hex.js'
import { count, decimal, defineView, list } from './view.js'
import type { Context } from './view.js'
import { At, insideOf } from './inside.js'
import { lower, month } from './parts.js'

export const fog = defineView({
  id: 'fog',
  title: 'Fog',
  question: 'How much of this map can we trust?',
  family: 'quality',
  guide:
    'A heat map hides old data. The number is the value at the last assessment. Fog covers a capability that nobody assessed for a long time. Move the time to see the map without new assessments.',
  ground: (t) => (t.dark ? '#1B2A32' : '#C3CFD4'),
  limit: 130,
  channels: [
    {
      key: 'value',
      label: 'Value',
      kind: 'measure',
      roles: ['maturity', 'risk', 'importance'],
      any: true,
      hint: 'Add a measure that people assess, such as maturity.',
    },
    {
      key: 'assessed',
      label: 'Last assessment',
      kind: 'measure',
      roles: ['assessed'],
      types: ['date', 'number'],
      hint: 'Add the date of the last assessment, or its age in months.',
    },
  ],
  params: () => [
    {
      key: 'months',
      label: 'Months without new assessments',
      type: 'range',
      min: 0,
      max: 24,
      step: 1,
      default: 0,
      unit: 'months',
    },
    {
      key: 'good',
      label: 'A value stays good for',
      type: 'range',
      min: 3,
      max: 36,
      step: 1,
      default: 12,
      unit: 'months',
    },
  ],
  draw(c) {
    const m = c.measure('value'),
      age = c.measure('assessed')
    const { leaves, groups, domains } = c.atlas
    const plus = c.range('months'),
      good = c.range('good')
    const map = c.keep('hex', () =>
      hexMap(
        leaves.map((l) => l.group.index),
        leaves.map((l) => l.tone),
        c.width,
        c.height,
      ),
    )
    const r = map.radius
    // Warm, so that nobody takes old data for a low value.
    const veil = c.theme.dark ? '#5B6D76' : '#E8E1D6'
    const old = leaves.map((l) => {
      const a = age.of(l)
      return a === undefined ? 1 : clamp(((a + plus) / good - 0.357) / 1.071, 0, 1)
    })
    const clear = leaves.filter((l, i) => old[i] < 0.6 && m.of(l) !== undefined)
    const id = c.uid + '-fog'
    c.defs.push(
      h(
        'filter',
        { id, x: '-10%', y: '-10%', width: '120%', height: '120%' },
        h('feGaussianBlur', { stdDeviation: (r * 0.15).toFixed(1) }),
      ),
    )
    // Move a colour a little when it is too near the tone of the text after the fog covers a part of it.
    const thick = old.map((v) => v * 0.97)
    const fills = leaves.map((l, i) => c.plate(mix(c.scale(m.part(l)), veil, thick[i])))
    const under = leaves.map((l, i) => {
      const plain = c.scale(m.part(l))
      return thick[i] < 0.6 && fills[i] !== mix(plain, veil, thick[i])
        ? mix(veil, fills[i], 1 / (1 - thick[i]))
        : plain
    })
    const side = (at: readonly number[], a: number, b: number) => at[a] === at[b]
    const domainOf = leaves.map((l) => l.tone)
    const edges = domains.map(() => '')
    let border = ''
    leaves.forEach((l, i) => {
      const [x, y] = map.centers[i]
      const outer = hexagon(x, y, r),
        inside = hexagon(x, y, r - r * 0.055)
      map.near[i].forEach((o, k) => {
        if (o >= 0 && side(domainOf, i, o)) return
        border += draw([outer[k], outer[(k + 1) % 6]], false)
        edges[l.tone] += draw([inside[k], inside[(k + 1) % 6]], false)
      })
    })
    c.add(
      leaves.map((l, i) => path(draw(hexagon(...map.centers[i], r - 1)), { fill: under[i] })),
      edges.map((d, i) =>
        path(d, {
          fill: 'none',
          stroke: c.color(domains[i]),
          'stroke-width': Math.max(2.5, r * 0.087),
          'stroke-linecap': 'round',
        }),
      ),
      g(
        { filter: 'url(#' + id + ')' },
        leaves.map(
          (_, i) =>
            old[i] > 0 &&
            path(draw(hexagon(...map.centers[i], r * 1.15)), {
              fill: veil,
              opacity: (old[i] * 0.97).toFixed(2),
            }),
        ),
      ),
      path(border, {
        fill: 'none',
        stroke: c.ink,
        'stroke-width': Math.max(1.2, r * 0.035),
        'stroke-linecap': 'round',
      }),
      leaves.map((l, i) => {
        const [x, y] = map.centers[i]
        // The fog lies on the colour, so the text must be readable on both together.
        const ink = c.on(fills[i])
        const fit = c.text.place(l.short, {
          width: r * 1.46,
          height: r * 0.9,
          max: Math.min(16, r * 0.27),
          min: 7,
          weight: 600,
          lines: 3,
        })
        const value = m.of(l)
        const num = fit.size * 1.02
        const total = fit.height + num * 1.15
        return c.cap(
          l,
          { x: x - r * 0.866, y: y - r, width: r * 1.732, height: r * 2 },
          {},
          path(draw(hexagon(x, y, r)), { fill: '#000000', 'fill-opacity': 0 }),
          c.lines(x, y - total / 2 + fit.size * 0.85, fit.lines, fit.size, fit.leading, {
            'text-anchor': 'middle',
            'font-weight': 600,
            fill: ink,
          }),
          c.label(
            x,
            y - total / 2 + fit.height + num * 0.95,
            old[i] < 0.6 && value !== undefined ? decimal(value) : '?',
            num,
            { 'text-anchor': 'middle', fill: ink },
          ),
        )
      }),
    )
    for (const n of [...groups, ...domains])
      if (!n.implicit && n.children.length && !c.places.has(n.id)) {
        const at = n.leaves.map((l) => map.centers[l.index])
        const x = Math.min(...at.map((p) => p[0])) - r,
          y = Math.min(...at.map((p) => p[1])) - r
        c.places.set(n.id, {
          x,
          y,
          width: Math.max(...at.map((p) => p[0])) + r - x,
          height: Math.max(...at.map((p) => p[1])) + r - y,
        })
      }
    c.legends.push({
      type: 'items',
      items: domains.map((d) => ({ label: d.short, color: c.color(d), shape: 'line' })),
    })
    c.scaleLegend(m)
    c.legends.push({ type: 'items', items: [{ label: 'Old data (?)', color: veil }] })
    c.find(
      // The date of the model is not always the day on which a person reads it.
      (plus
        ? 'After ' + count(plus, 'month') + ' with no new assessments, '
        : 'In ' + month(c.atlas.today()) + ', ') +
        (clear.length === 1 ? 'the value of ' : 'the values of ') +
        shareOf(c.atlas, clear.length) +
        (clear.length === 1 ? ' is still good.' : ' are still good.'),
      clear,
    )
    const lost = leaves
      .filter((l) => !clear.includes(l))
      .sort((a, b) => (age.of(b) ?? 1e9) - (age.of(a) ?? 1e9))
    if (lost.length)
      c.find('Assess these first: ' + list(lost.slice(0, 5).map((l) => l.short)) + '.', lost.slice(0, 5))
    tellInside(c, plus, good)
    const byDomain = domains
      .map((d) => ({ d, part: d.leaves.filter((l) => clear.includes(l)).length / d.leaves.length }))
      .sort((a, b) => a.part - b.part)
    if (byDomain.length > 1 && byDomain[0].part < 0.6)
      c.find('The ' + lower(m.label) + ' is least certain in ' + byDomain[0].d.name + '.', [byDomain[0].d])
    c.description =
      'A hexagon map of ' +
      shownCount(c.atlas) +
      '. Colour shows ' +
      lower(m.label) +
      '. Fog shows old assessments.'
  },
})

/** The age of a capability is a mean. Inside it, new and very old values stand side by side. */
function tellInside(c: Context, plus: number, good: number) {
  const inside = insideOf(c, 'assessed', 'value')
  if (!inside) return
  const age = inside.data.measure('assessed'),
    m = inside.data.measure('value')
  const dated = inside.leaves.filter((l) => age.of(l) !== undefined && m.of(l) !== undefined)
  const still = dated.filter((l) => age.of(l)! + plus <= good)
  const [oldest] = [...dated].sort((a, b) => age.of(b)! - age.of(a)!)
  if (!oldest) return
  c.find(
    `${At(inside)}, ${decimal(still.length)} of ${count(inside.leaves.length, 'value')} ${still.length === 1 ? 'is' : 'are'} still good. ` +
      `The oldest is ${inside.name(oldest)}: ${count(Math.round(age.of(oldest)! + plus), 'month')}.`,
    [inside.holder(oldest)],
  )
}
