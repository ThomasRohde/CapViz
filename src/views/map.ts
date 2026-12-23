import { g, path, rect } from '../scene/node.js'
import { decimal, defineView, list } from './view.js'
import { floorPlan } from './plan.js'

export const map = defineView({
  id: 'map',
  title: 'Capability map',
  question: 'Where does each capability live?',
  family: 'overview',
  guide:
    'Each box is a capability. Boxes sit in a group, and groups sit in a domain. The reading order is the order of the model. Colour can show any measure.',
  channels: [
    {
      key: 'color',
      label: 'Colour',
      kind: 'measure',
      roles: ['maturity', 'risk', 'importance'],
      types: ['number', 'category', 'date'],
      any: true,
      optional: true,
      hint: 'Add a number or a category to the capabilities.',
    },
  ],
  draw(c) {
    const plan = floorPlan(c, c.width, c.height, { leafHeight: c.has('color') ? 48 : 43 })
    const s = plan.scale
    const ox = (c.width - plan.width * s) / 2,
      oy = (c.height - plan.height * s) / 2
    const m = c.maybe('color')
    const category = m?.measure.type === 'category' ? m.measure.categories : undefined
    const marks = plan.places.map((p) => {
      const { node, x, y, width: w, height: h } = p
      const hue = c.color(node)
      const box = { x: ox + x * s, y: oy + y * s, width: w * s, height: h * s }
      if (p.leaf) {
        const value = m && (category ? c.atlas.value(m.measure, node) : m.of(node))
        const at = category?.findIndex((k) => k.value === String(value)) ?? -1
        const fill = !m
          ? c.theme.surface
          : category
            ? at < 0
              ? c.empty
              : (category[at].color ?? c.theme.members[at % c.theme.members.length])
            : c.scale(m.part(node))
        const shown = m && !category && value !== undefined ? decimal(value as number) : undefined
        const room = { width: w - 10, height: h - (shown ? 16 : 6), max: 12, min: 10 }
        const fit = c.text.fit(node.name, room) ?? c.text.place(node.short, room)
        return c.cap(
          node,
          box,
          {},
          rect(x + 0.5, y + 0.5, w - 1, h - 1, { rx: 4, fill, stroke: c.tint(hue, 0.55) }),
          c.block(x + w / 2, y + h / 2 - (shown ? 5 : 0), fit, { fill: c.on(fill) }),
          shown &&
            c.label(x + w / 2, y + h / 2 + fit.height / 2 + 5.5, shown, 10, {
              'text-anchor': 'middle',
              'font-weight': 700,
              fill: c.on(fill),
            }),
        )
      }
      const top = p.depth === 1
      const bar = c.shade(hue, c.theme.dark ? 0 : 0.25)
      const size = top ? 14 : 13
      const name = c.text.cut(node.name, size, w - 18, 600)
      return c.cap(
        node,
        box,
        { 'data-group': 1 },
        rect(x, y, w, h, {
          rx: top ? 5 : 4,
          fill: c.tint(hue, top ? 0.84 : 0.93),
          stroke: top ? null : c.tint(hue, 0.6),
        }),
        top &&
          path(
            'M' +
              x +
              ' ' +
              (y + 5) +
              'q0-5 5-5h' +
              (w - 10) +
              'q5 0 5 5v' +
              (plan.title - 5) +
              'h' +
              -w +
              'z',
            { fill: bar },
          ),
        c.label(x + 9, y + 17.3, name, size, { 'font-weight': 600, fill: top ? c.on(bar) : c.tone(hue) }),
      )
    })
    c.add(
      g(
        { transform: 'translate(' + ox.toFixed(2) + ' ' + oy.toFixed(2) + ') scale(' + s.toFixed(4) + ')' },
        ...marks,
      ),
    )
    if (m && category)
      c.legends.push({
        type: 'items',
        label: m.label,
        items: category.map((k, i) => ({
          label: k.label,
          color: k.color ?? c.theme.members[i % c.theme.members.length],
        })),
      })
    else if (m) c.scaleLegend(m)
    const { domains, leaves } = c.atlas
    c.description = 'Nested boxes. ' + domains.length + ' domains and ' + leaves.length + ' capabilities.'
    const large = [...domains].sort((a, b) => b.leaves.length - a.leaves.length)[0]
    c.find(
      'The model has ' +
        leaves.length +
        ' capabilities in ' +
        domains.length +
        ' domains. The largest domain is ' +
        large.name +
        ', with ' +
        large.leaves.length +
        '.',
      [large],
    )
    if (m && !category) {
      const known = leaves.filter((l) => m.of(l) !== undefined).sort((a, b) => m.of(a)! - m.of(b)!)
      if (known.length > 3 && m.of(known[0]) !== m.of(known[known.length - 1]))
        c.find(
          'The lowest ' +
            m.label.toLowerCase() +
            ' is ' +
            m.text(m.of(known[0])) +
            ': ' +
            list(known.filter((l) => m.of(l) === m.of(known[0])).map((l) => l.short)) +
            '.',
          known.filter((l) => m.of(l) === m.of(known[0])),
        )
    }
  },
})
