import type { Node } from '../model/types.js'
import { g, path, rect } from '../scene/node.js'
import { count, decimal, defineView, list } from './view.js'
import { floorPlan, nameSize, titleSize } from './plan.js'
import type { Place } from './plan.js'

export const map = defineView({
  id: 'map',
  title: 'Capability map',
  question: 'Where does each capability live?',
  family: 'overview',
  guide:
    'Each box is a capability. Boxes sit in a group, and groups sit in a domain. The reading order is the order of the model. Colour can show any measure.',
  // Each box with a title takes the room of one more.
  limit: 200,
  counts: (data) => data.atlas.nodes.length,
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
    {
      // Only on request, because a second line in each box makes the names smaller.
      key: 'list',
      label: 'Second line',
      kind: 'set',
      optional: true,
      hint: 'Add a list, such as the owners of the capabilities.',
    },
  ],
  draw(c) {
    const lists = c.set('list')
    const leafHeight = (c.has('color') ? 48 : 43) + (lists ? 13 : 0)
    const plan = floorPlan(c, c.width, c.height, { leafHeight, grow: true })
    const s = plan.scale
    const ox = (c.width - plan.width * s) / 2,
      oy = (c.height - plan.height * s) / 2
    const m = c.maybe('color')
    const category = m?.measure.type === 'category' ? m.measure.categories : undefined
    const small = Math.min(13, Math.max(10, 8.5 / s))
    // When the host asks for larger text, the names take the room of the values.
    const readable = small * s >= c.text.floor
    const values = !!m && !category && readable
    const second = readable ? lists : undefined
    // Long names of owners get smaller letters, but all of them the same.
    const wide = Math.max(1, ...(second?.items ?? []).map((i) => c.text.width(i.name, small)))
    const narrow = Math.min(...plan.places.filter((p) => p.leaf).map((p) => p.width)) - 8
    const tiny = Math.max(small * 0.76, c.text.floor / s, Math.min(small * 0.92, (small * narrow) / wide))
    const room = (p: Place) => ({
      width: p.width - 10,
      height: p.height - 6 - (values ? small : 0) - (second ? small * 1.1 : 0),
      min: 10,
      scale: s,
    })
    const size = nameSize(c, plan, 12, (node) => c.names(node), room)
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
        const shown = values && value !== undefined ? decimal(value as number) : undefined
        const fit = c.name(node, { ...room(p), max: size })
        const own = second?.items.filter((i) => i.nodes.includes(node)).map((i) => i.name)
        const below = own?.length ? c.text.cut(own.join(', '), tiny, w - 8) : undefined
        const extra = (shown ? small : 0) + (below ? small * 1.1 : 0)
        return c.cap(
          node,
          box,
          {},
          rect(x + 0.5, y + 0.5, w - 1, h - 1, { rx: 4, fill, stroke: c.tint(hue, 0.55) }),
          c.block(x + w / 2, y + h / 2 - extra / 2, fit, { fill: c.on(fill) }),
          shown &&
            c.label(x + w / 2, y + h / 2 + (fit.height - extra) / 2 + small * 1.05, shown, small, {
              'text-anchor': 'middle',
              'font-weight': 700,
              fill: c.on(fill),
            }),
          below &&
            c.label(x + w / 2, y + (h + fit.height + extra) / 2 - small * 0.05, below, tiny, {
              'text-anchor': 'middle',
              fill: c.on(fill),
            }),
        )
      }
      const top = p.depth === 1
      const bar = c.plate(c.shade(hue, c.theme.dark ? 0 : 0.25))
      const high = top ? titleSize(c, plan, 12, 14, 18) : titleSize(c, plan, 11, 13, 17)
      const name = c.title(node, high, w - 18, 600)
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
        c.label(x + 9, y + plan.title / 2 + high * 0.34, name, high, {
          'font-weight': 600,
          fill: top ? c.on(bar) : c.tone(hue, c.tint(hue, 0.93)),
        }),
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
    if (second)
      c.legends.push({
        type: 'art',
        label: 'Below each name: ' + second.label.toLowerCase(),
        width: 26,
        height: 24,
        marks: [
          rect(1, 3, 24, 18, { rx: 3, fill: c.theme.surface, stroke: c.quiet }),
          rect(5, 7, 16, 3, { fill: c.tint(c.quiet, 0.5) }),
          rect(7, 14, 12, 2.4, { fill: c.ink }),
        ],
      })
    const { domains, leaves, nodes, total } = c.atlas
    c.description =
      'Nested boxes. ' + count(domains.length, c.top) + ' and ' + count(leaves.length, 'capability') + '.'
    const hidden = nodes.length < total
    const inside = (d: Node) => (hidden ? c.atlas.size(d) : d.leaves.length)
    const most = Math.max(...domains.map(inside))
    const large = domains.filter((d) => inside(d) === most)
    c.find(
      (c.atlas.options.focus ? c.atlas.name : 'The model') +
        ' has ' +
        (hidden
          ? count(total, 'capability') + ' at all levels. You see ' + decimal(nodes.length) + ' of them.'
          : count(leaves.length, 'capability') +
            (domains.length === leaves.length ? '' : ' in ' + count(domains.length, c.top)) +
            '.') +
        (large.length === domains.length
          ? ''
          : large.length === 1
            ? ' The largest ' + c.top + ' is ' + large[0].name + ', with ' + decimal(most) + '.'
            : ' The largest are ' + list(large.map((d) => d.name)) + ', with ' + decimal(most) + ' each.'),
      large.length === domains.length ? [] : large,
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
