import { mix } from '../scene/color.js'
import { g, n, path, rect } from '../scene/node.js'
import { halo, lower } from './parts.js'
import { floorPlan, nameSize, titleSize } from './plan.js'
import type { Place } from './plan.js'
import { defineView, list } from './view.js'
import { groundOf } from '../scene/theme.js'

export const relief = defineView({
  id: 'relief',
  title: 'Relief',
  question: 'Where is a lot of money on weak ground?',
  family: 'strategy',
  guide:
    'This is the capability map with a second measure. The height of a block shows one measure and the colour of its roof shows the other. Look for high blocks with a roof at the low end of the scale. In each group, high blocks are at the back.',
  ground: (t) => groundOf(t, '#D9E3E7'),
  channels: [
    {
      key: 'height',
      label: 'Height',
      kind: 'measure',
      roles: ['cost', 'people', 'importance'],
      any: true,
      hint: 'Add an amount, such as cost.',
    },
    {
      key: 'color',
      label: 'Roof colour',
      kind: 'measure',
      roles: ['maturity', 'risk', 'importance'],
      any: true,
      hint: 'Add a second measure, such as maturity.',
    },
  ],
  draw(c) {
    const m = c.measure('height'),
      tone = c.measure('color')
    const { leaves } = c.atlas
    const most = Math.max(1e-9, ...leaves.map((l) => m.of(l) ?? 0))
    const title = 24
    const lift = 47
    const up = (v: number) => 4 + (v / most) * lift
    const plan = floorPlan(c, c.width, c.height - 20, {
      widths: [88],
      shapes: [
        [1, 1],
        [1, 0.8],
        [1.2, 1],
        [0.85, 1.1],
      ],
      leafHeight: 30,
      gap: 22,
      padding: 9,
      titleHeight: title,
      fontSize: 11,
      key: 'relief' + m.id,
      order: (a, b) => (a.children.length || b.children.length ? 0 : (m.of(b) ?? 0) - (m.of(a) ?? 0)),
    })
    const lean = 0.3
    const dark = c.theme.dark ? '#050E13' : '#0A2029'
    const floors = [],
      names = []
    // Titles are at the front edge of a floor, because blocks stand on the back.
    const shift = (depth: number) => (depth - 1) * title
    const blocks = plan.places
      .filter((p) => p.leaf)
      .map((p) => ({ ...p, y: p.y - shift(p.depth) }))
      .sort((a, b) => a.y - b.y || b.x - a.x)
    // The highest block in the first row must stay below the top edge.
    const peak = Math.max(0, ...blocks.map((b) => up(m.of(b.node) ?? 0) - b.y))
    const s = Math.min(plan.scale, (c.height - 2) / (plan.height + peak))
    const ox = (c.width - plan.width * s) / 2,
      oy = Math.max(peak * s + 1, (c.height - plan.height * s) / 2)
    for (const p of plan.places) {
      if (p.leaf) continue
      const hue = c.color(p.node)
      const top = p.depth === 1
      const y = p.y - shift(p.depth)
      const fill = c.tint(hue, top ? 0.72 : 0.9)
      floors.push(
        c.cap(
          p.node,
          { x: ox + p.x * s, y: oy + y * s, width: p.width * s, height: p.height * s },
          { 'data-group': 1 },
          rect(p.x, y, p.width, p.height, { rx: top ? 4 : 3, fill }),
        ),
      )
      const size = top ? titleSize(c, plan, 12, 16.5, 19) : titleSize(c, plan, 11, 13, 17)
      const name = c.title(p.node, size, p.width - 18, top ? 700 : 600)
      const long = c.text.width(name, size, top ? 700 : 600)
      // A high block of the next row can stand in front of a name. Then the name goes to the right.
      const free = (x: number) =>
        !blocks.some((b) => {
          const h = up(m.of(b.node) ?? 0)
          const base = b.y + b.height
          return (
            b.y > y + p.height - 8 &&
            base - h - b.height < y + p.height - 6 &&
            b.x - h * lean < x + long &&
            b.x + b.width > x
          )
        })
      const left = p.x + 10,
        right = p.x + p.width - 10 - long
      names.push(
        c.label(!free(left) && free(right) ? right : left, y + p.height - 8, name, size, {
          'font-weight': top ? 700 : 600,
          fill: c.shade(hue, 0.6),
          'pointer-events': 'none',
          ...halo(fill, 4),
        }),
      )
    }
    const room = (p: Place) => ({
      width: p.width - 6,
      height: p.height - 3,
      min: 8,
      lines: 2,
      leading: 1.02,
      scale: s,
    })
    const normal = nameSize(c, plan, 12, (node) => node.short, room)
    const shadows = [],
      solids = []
    for (const p of blocks) {
      const v = m.of(p.node)
      const h = up(v ?? 0),
        dx = h * lean
      const roof = c.scale(tone.part(p.node))
      const { x, y, width: w, height: q } = p
      const shade = (t: number) => mix(roof, dark, t)
      shadows.push(
        path(
          'M' +
            n(x) +
            ' ' +
            n(y + q) +
            'h' +
            n(w) +
            'l' +
            n(h * 0.75) +
            ' ' +
            n(-h * 0.16) +
            'v' +
            n(-q) +
            'h' +
            n(-w) +
            'z',
          {
            fill: dark,
            'fill-opacity': c.theme.dark ? 0.4 : 0.15,
          },
        ),
      )
      const fit = c.text.place(p.node.short, { ...room(p), max: normal })
      solids.push(
        c.cap(
          p.node,
          { x: ox + (x - dx) * s, y: oy + (y - h) * s, width: (w + dx) * s, height: (q + h) * s },
          {},
          path('M' + n(x) + ' ' + n(y + q) + 'h' + n(w) + 'l' + n(-dx) + ' ' + n(-h) + 'h' + n(-w) + 'z', {
            fill: shade(0.36),
          }),
          path(
            'M' + n(x + w) + ' ' + n(y + q) + 'v' + n(-q) + 'l' + n(-dx) + ' ' + n(-h) + 'v' + n(q) + 'z',
            { fill: shade(0.58) },
          ),
          rect(x - dx, y - h, w, q, {
            'data-mark': 1,
            fill: roof,
            stroke: c.theme.dark ? '#0C1C24' : '#FFFFFF',
          }),
          c.block(x - dx + w / 2, y - h + q / 2, fit, { fill: c.on(roof) }),
        ),
      )
    }
    c.add(
      g(
        { transform: 'translate(' + n(ox) + ' ' + n(oy) + ') scale(' + s.toFixed(4) + ')' },
        floors,
        shadows,
        solids,
        names,
      ),
    )
    c.scaleLegend(tone)
    c.legends.push({
      type: 'art',
      label: 'Height shows ' + lower(m.label) + ', to ' + m.text(most),
      width: 26,
      height: 24,
      marks: [
        path('M6 22h14l-4-14h-14z', { fill: c.tint(c.quiet, 0.1) }),
        path('M20 22v-6l-4-14v6z', { fill: c.ink }),
        rect(2, 2, 14, 6, { fill: c.tint(c.quiet, 0.55) }),
      ],
    })
    const have = leaves.filter((l) => m.of(l) !== undefined && tone.of(l) !== undefined)
    const middle = [...have].sort((a, b) => tone.of(a)! - tone.of(b)!)[Math.floor(have.length / 2)]
    const weak = have
      .filter((l) => tone.of(l)! < (middle ? tone.of(middle)! : 0))
      .sort((a, b) => m.of(b)! - m.of(a)!)
    const total = have.reduce((a, l) => a + m.of(l)!, 0)
    if (weak.length) {
      const part = Math.round((weak.reduce((a, l) => a + m.of(l)!, 0) / total) * 100)
      c.find(
        part +
          '% of ' +
          lower(m.label) +
          ' is where ' +
          lower(tone.label) +
          ' is below ' +
          tone.text(tone.of(middle)) +
          '.',
        weak,
      )
      c.find(
        (weak.length > 1 ? 'The highest blocks' : 'The highest block') +
          ' with low ' +
          lower(tone.label) +
          ': ' +
          list(weak.slice(0, 3).map((l) => l.short + ' (' + m.text(m.of(l)) + ')')) +
          '.',
        weak.slice(0, 3),
      )
    }
    c.description =
      'The capability map with blocks. Height shows ' +
      lower(m.label) +
      ' and colour shows ' +
      lower(tone.label) +
      '.'
  },
})
