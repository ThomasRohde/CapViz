import { atLevel, levelEnd, shareOf } from '../model/count.js'
import type { ItemSet, Measure, Node } from '../model/types.js'
import { clamp } from '../scene/geometry.js'
import { g, path, rect } from '../scene/node.js'
import { count, decimal, defineView, list, lower } from './view.js'
import type { Bound, Context, Data, Param } from './view.js'
import { gapText, roundGap } from './parts.js'
import type { Paint } from './wall.js'
import { floorPlan, nameSize, titleIn, titleSize } from './plan.js'
import type { Place } from './plan.js'
import { drawWall, isWall, wallFact } from './wall.js'
import { Marks, markParam } from './marks.js'

export const map = defineView({
  id: 'map',
  title: 'Capability map',
  question: 'Where does each capability live?',
  family: 'overview',
  guide:
    'Each box is a capability. Boxes sit in a group, and groups sit in a domain. The reading order is the order of the model. Colour can show any measure. Signs show the pain points, risks and projects of a capability.',
  // Each box with a title takes the room of one more.
  limit: 200,
  paper: 385,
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
  params: (data) => [...gapParam(data), ...markParam(data)],
  draw(c) {
    const marks = new Marks(c)
    const value = c.maybe('color')
    const gap = c.param('shows') === 'gap' ? gapOf(c, value!) : undefined
    const m = gap ?? value
    const category = m?.measure.type === 'category' ? m.measure.categories : undefined
    const colors = category && c.colorsOf(category)
    /** The colour of a box, and its value as a short text. */
    const paint = (node: Node) => {
      if (!m) return { fill: c.theme.surface }
      const value = category ? c.atlas.value(m.measure, node) : m.of(node)
      if (!category)
        return {
          fill: gap ? c.heat(gap.part(node)) : c.paint(m, node),
          value: value === undefined ? undefined : m.short(value as number),
        }
      const at = category.findIndex((k) => k.value === String(value))
      return {
        fill: at < 0 ? c.empty : colors![at],
      }
    }
    const wall = isWall(c)
    const second = wall ? undefined : drawBoxes(c, paint, m, !!category, marks)
    const size = wall ? drawWall(c, paint, marks).size : undefined

    if (m && category)
      c.legends.push({
        type: 'items',
        label: m.label,
        items: [
          ...category.map((k, i) => ({ label: k.label, color: colors![i] })),
          ...c.noValue((l) => c.atlas.value(m.measure, l)),
        ],
      })
    else if (gap) gapLegend(c, gap, value!)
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
    marks.explain()
    const { domains, leaves, nodes, total, levels } = c.atlas
    c.description =
      'Nested boxes. ' + count(domains.length, c.top) + ' and ' + count(leaves.length, 'capability') + '.'
    const hidden = nodes.length < total
    // A model with many levels has names for them, such as L4. A smaller one has domains, groups and capabilities.
    const deep = hidden || levels.length > 3
    const inside = (d: Node) => (deep ? c.atlas.size(d) : d.leaves.length)
    const most = Math.max(...domains.map(inside))
    const large = domains.filter((d) => inside(d) === most)
    c.find(
      (c.atlas.options.focus ? c.atlas.name : 'The model') +
        ' has ' +
        (deep
          ? count(total, 'capability') +
            ' on ' +
            count(levels.length, 'level') +
            '. This picture shows ' +
            (hidden
              ? count(leaves.length, 'capability') +
                ' at level ' +
                (c.atlas.trail.length + (c.atlas.options.level ?? levels.length)) +
                '.'
              : 'all of them, with ' + decimal(leaves.length) + ' at the lowest level.')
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
    marks.tell()
    const fact = (wall || leaves.length > 200) && wallFact(c, size)
    if (fact) c.find(fact)
    if (gap) findGaps(c, gap)
    else if (m && !category) {
      // With limits, the bad end of the scale is the interesting one, and that can be the high end.
      const high = m.bands?.at(-1)?.worst && m.bands.length > 1
      const known = leaves.flatMap((l) => m.of(l) ?? []).sort((a, b) => (high ? b - a : a - b))
      const [end] = known
      const there = leaves.filter((l) => m.of(l) === end)
      if (known.length > 3 && end !== known[known.length - 1])
        c.find(
          'The ' +
            (high ? 'highest ' : 'lowest ') +
            // Another one can be lower when some have no value.
            (known.length < leaves.length ? 'known ' : '') +
            m.label.toLowerCase() +
            ' is ' +
            m.text(end) +
            ': ' +
            list(there.map((l) => l.short)) +
            '.',
          there,
        )
    }
  },
})

/** The target of the measure that gives the colour, when that measure is what a capability is now. */
function targetOf(data: Data): Measure | undefined {
  const now = data.maybe('color')?.measure
  if (now?.role !== 'maturity' || now.type !== 'number') return undefined
  return [...data.atlas.measures.values()].find(
    (t) => t.role === 'target' && t.type === 'number' && t.coverage,
  )
}
/** The choice between the value of today and its distance to the target. */
function gapParam(data: Data): Param[] {
  if (!targetOf(data)) return []
  return [
    {
      key: 'shows',
      label: 'Colour shows',
      type: 'choice',
      options: [
        { value: 'value', label: data.maybe('color')!.label },
        { value: 'gap', label: 'Gap to the target' },
      ],
      default: 'value',
    },
  ]
}
/**
 * The gap of each capability, bound as if it were a measure of the model. A high gap is a problem. It is the number
 * of the box, so that a box with a 0 also counts as a capability at its target.
 */
function gapOf(c: Context, now: Bound): Bound {
  const target = targetOf(c)!
  const of = (node: Node) => {
    const gap = c.atlas.gap(now.measure, target, node)
    return gap === undefined ? undefined : roundGap(gap)
  }
  const high = Math.max(0, ...c.atlas.leaves.map((l) => of(l) ?? 0)) || 1
  return {
    ...now,
    id: 'gap',
    label: 'Gap to the target',
    unit: '',
    low: 0,
    high,
    bands: undefined,
    of,
    part: (node) => {
      const v = of(node)
      return v === undefined ? undefined : clamp(v / high, 0, 1)
    },
    text: (v) => (v === undefined ? 'no data' : gapText(v)),
    short: gapText,
  }
}
/** The legend of the gap. It tells which end is bad, and which of the two values is missing. */
function gapLegend(c: Context, gap: Bound, now: Bound) {
  const target = targetOf(c)!
  const none = c.atlas.leaves.filter((l) => gap.of(l) === undefined)
  const blind = none.filter((l) => now.of(l) === undefined).length
  const free = none.filter((l) => c.atlas.number(target, l) === undefined && now.of(l) !== undefined).length
  c.legends.push({
    type: 'ramp',
    label: `Gap: ${lower(target.label)} minus ${lower(now.label)}`,
    colors: [0, 0.25, 0.5, 0.75, 1].map((t) => c.heat(t)),
    from: '0 (at the target or above)',
    to: gap.text(gap.high) + ' (far below)',
  })
  const items = [
    { label: 'No ' + lower(target.label), count: free },
    { label: 'No ' + lower(now.label), count: blind },
    // A group can have a value in one part and a target in another one. That is not a distance.
    { label: 'No part with both values', count: none.length - blind - free },
  ].filter((i) => i.count)
  if (items.length)
    c.legends.push({
      type: 'items',
      items: items.map((i) => ({ label: `${i.label} (${decimal(i.count)})`, color: c.empty })),
    })
}
/** The largest gaps, and how many capabilities have none. */
function findGaps(c: Context, gap: Bound) {
  const known = c.atlas.leaves.filter((l) => gap.of(l) !== undefined)
  if (!known.length) return
  const sorted = [...known].sort((a, b) => gap.of(b)! - gap.of(a)!)
  const most = gap.of(sorted[0])!
  const there = sorted.filter((l) => gap.of(l) === most)
  if (most > 0)
    c.find(
      atLevel(
        c.atlas,
        `The largest gap to the target is ${gap.text(most)}: ${list(there.map((l) => l.short))}.`,
      ),
      there,
    )
  const done = known.filter((l) => gap.of(l)! <= 0)
  if (done.length || most > 0)
    c.find(
      `${done.length ? shareOf(c.atlas, done.length, known.length) : 'No capability' + levelEnd(c.atlas)} ${done.length > 1 ? 'are' : 'is'} at the target or above it.`,
      done,
    )
  for (const l of c.atlas.nodes)
    if (gap.of(l) !== undefined) c.note(l, 'Gap to the target', gap.text(gap.of(l)))
}

/** The normal map: nested boxes. It gives the list that stands below the names. */
function drawBoxes(
  c: Context,
  paint: (node: Node) => Paint,
  m: Bound | undefined,
  category: boolean,
  marks: Marks,
): ItemSet | undefined {
  const lists = c.set('list')
  const leafHeight = (c.has('color') ? 48 : 43) + (lists ? 13 : 0) + (marks.any ? 17 : 0)
  const plan = floorPlan(c, c.width, c.height, { leafHeight, grow: true, names: true })
  const s = plan.scale
  const ox = (c.width - plan.width * s) / 2,
    oy = (c.height - plan.height * s) / 2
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
    width: p.width - plan.inset[0],
    height:
      p.height -
      plan.inset[1] -
      (values ? small : 0) -
      (second ? small * 1.1 : 0) -
      (marks.any ? small * 1.4 : 0),
    // In a plan that is drawn large, a long name can be smaller than the others before it loses letters.
    min: c.text.floor ? Math.min(10, c.text.floor / s) : 10,
    scale: s,
  })
  const size = nameSize(c, plan, 12, (node) => c.names(node), room)
  const boxes = plan.places.map((p) => {
    const { node, x, y, width: w, height: h } = p
    const hue = c.color(node)
    const box = { x: ox + x * s, y: oy + y * s, width: w * s, height: h * s }
    if (p.leaf) {
      const { fill, value } = paint(node)
      const shown = values ? value : undefined
      const fit = c.name(node, { ...room(p), max: size })
      const own = second?.items.filter((i) => i.nodes.includes(node)).map((i) => i.name)
      const below = own?.length ? c.text.cut(own.join(', '), tiny, w - 8) : undefined
      const signs = marks.row(node, x + w / 2, y + h - small * 0.95, small, w - 6)
      const middle = y + (h - (signs ? small * 1.35 : 0)) / 2
      const extra = (shown ? small : 0) + (below ? small * 1.1 : 0)
      return c.cap(
        node,
        box,
        {},
        rect(x + 0.5, y + 0.5, w - 1, h - 1, { rx: 4, fill, stroke: c.tint(hue, 0.55) }),
        c.block(x + w / 2, middle - extra / 2, fit, { fill: c.on(fill) }),
        shown &&
          c.label(x + w / 2, middle + (fit.height - extra) / 2 + small * 1.05, shown, small, {
            'text-anchor': 'middle',
            'font-weight': 700,
            fill: c.on(fill),
          }),
        below &&
          c.label(x + w / 2, middle + (fit.height + extra) / 2 - small * 0.05, below, tiny, {
            'text-anchor': 'middle',
            fill: c.on(fill),
          }),
        signs,
      )
    }
    const top = p.depth === 1
    const bar = c.bar(node)
    const high = top ? titleSize(c, plan, 12, 14, 18) : titleSize(c, plan, 11, 13, 17)
    // On a slide, a title in a narrow box takes the smallest letters before it loses some.
    const title = titleIn(c, node, high, p, c.text.floor ? c.text.floor / s : high)
    return c.cap(
      node,
      box,
      { 'data-group': 1 },
      rect(x, y, w, h, {
        rx: top ? 5 : 4,
        fill: c.tint(hue, top ? 0.84 : 0.93),
        stroke: top ? c.rim(hue) : c.tint(hue, 0.6),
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
      c.label(x + title.left, y + plan.title / 2 + title.size * 0.34, title.name, title.size, {
        'font-weight': 600,
        fill: top ? c.on(bar) : c.tone(hue, c.tint(hue, 0.93)),
      }),
    )
  })
  c.add(
    g(
      { transform: 'translate(' + ox.toFixed(2) + ' ' + oy.toFixed(2) + ') scale(' + s.toFixed(4) + ')' },
      ...boxes,
    ),
  )
  return second
}
