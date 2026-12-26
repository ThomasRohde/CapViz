import { eachOf, groupCount, groupShare, groupWords, levelEnd } from '../model/count.js'
import { circle, line, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { mean } from '../scene/geometry.js'
import type { Node } from '../model/types.js'
import { insideOf } from './inside.js'
import { shareLacking } from './unknown.js'
import { known, lower, ticks } from './parts.js'
import { decimal, defineView, list } from './view.js'
import type { Bound, Context } from './view.js'

export const spread = defineView({
  id: 'spread',
  title: 'Behind the mean',
  question: 'What does the heat map hide?',
  family: 'quality',
  least: 480,
  guide:
    'Each dot is a capability, and the short vertical line is the mean of its group. A bold name shows a group where the mean hides a wide spread. In a large model, a dot is a mean too, and a pale band goes from the lowest to the highest value inside.',
  limit: 600,
  channels: [
    {
      key: 'value',
      label: 'Value',
      kind: 'measure',
      roles: ['maturity', 'risk', 'importance', 'advantage'],
      types: ['number', 'date'],
      any: true,
      hint: 'Add a number to the capabilities.',
    },
  ],
  draw(c) {
    const m = c.measure('value')
    const { groups, domains } = c.atlas
    const gapRow = 9
    const head = 26
    const lanes = Math.max(1, Math.min(3, Math.ceil((groups.length * 15) / (c.height - head))))
    const per = Math.ceil(groups.length / lanes)
    const laneW = (c.width - 40 * (lanes - 1)) / lanes
    const breaks = lanes === 1 ? domains.length - 1 : 0
    const pitch = Math.min(76, (c.height - head - breaks * gapRow) / per)
    const size = Math.min(18, Math.max(9, pitch * 0.56, Math.min(c.smallest, pitch * 0.95)))
    const nameW = Math.min(
      laneW * 0.24,
      30 + Math.max(...groups.map((q) => c.text.width(q.short, size, 700))),
    )
    const chip = size * 3.6
    const r = Math.min(11, pitch * 0.27)
    const wide: { group: Node; range: number }[] = []
    const deep = deepRange(c)
    const span = (m.high - m.low) * 0.36
    for (let lane = 0; lane < lanes; lane++) {
      const x = lane * (laneW + 40)
      const x0 = x + nameW + chip + 46,
        x1 = x + laneW - 40
      const at = (v: number) => x0 + ((v - m.low) / (m.high - m.low || 1)) * (x1 - x0)
      const rows = groups.slice(lane * per, (lane + 1) * per)
      for (const v of ticks(m.low, m.high))
        c.add(
          line(at(v), head - 6, at(v), c.height, { stroke: c.theme.line }),
          c.label(at(v), 13, decimal(v), 14, { 'text-anchor': 'middle', 'font-weight': 600 }),
        )
      // The bands stand on the axis, so that the reader sees how far each dot is from a limit.
      for (const b of m.bands ?? []) {
        const from = at(Math.max(m.low, Math.min(m.high, b.from ?? m.low)))
        const to = at(Math.max(m.low, Math.min(m.high, b.below ?? m.high)))
        const { below } = b
        c.add(
          to - from > 1 &&
            rect(from, head - 8, to - from, 5, { fill: c.level(m, b.from ?? b.below! - 1e-9) }),
          below !== undefined &&
            below < m.high &&
            line(to, head - 8, to, c.height, { stroke: c.quiet, 'stroke-dasharray': '2 4' }),
        )
      }
      c.add(
        c.label(x + nameW + chip / 2 + 14, 13, 'Mean', 14, { 'text-anchor': 'middle', 'font-weight': 600 }),
      )
      let y = head
      let last: Node | undefined
      for (const group of rows) {
        if (last && last !== group.domain && lanes === 1) y += gapRow
        const first = last !== group.domain
        last = group.domain
        const hue = c.color(group)
        const cy = y + pitch / 2
        const values = known(group.leaves, m)
        // An amount such as cost has a sum for its group. This view always shows the mean.
        const sums = m.measure.aggregate === 'sum'
        const avg = (sums ? undefined : m.of(group)) ?? mean(values.map((v) => v.value))
        const lo = Math.min(...values.map((v) => v.value)),
          hi = Math.max(...values.map((v) => v.value))
        // The dots can be means too. The values at the lowest level decide, so the answer is the same at each level.
        const all = deep?.of(group)
        const far = all ? all.high - all.low >= span : values.length > 1 && hi - lo >= span
        if (far && !deep) wide.push({ group, range: hi - lo })
        if (first) {
          const same = rows.filter((q) => q.domain === group.domain).length
          c.add(rect(x, y + 2, 6, same * pitch - 4, { rx: 2, fill: hue, stroke: c.rim(hue) }))
        }
        const part = !values.length
          ? undefined
          : sums
            ? Math.max(0, Math.min(1, (avg - m.low) / (m.high - m.low || 1)))
            : m.part(group)
        const fill = c.level(m, values.length ? avg : undefined, part)
        const marks: Mark[] = [
          c.label(
            x + 18,
            cy + size * 0.35,
            c.text.cut(group.short, size, nameW - 14, far ? 700 : 500),
            size,
            {
              'font-weight': far ? 700 : 500,
            },
          ),
          rect(x + nameW + 14, cy - pitch * 0.4, chip, pitch * 0.8, { rx: 3, fill }),
          c.label(
            x + nameW + 14 + chip / 2,
            cy + size * 0.33,
            values.length ? m.short(avg) : '–',
            size * 0.94,
            {
              'text-anchor': 'middle',
              'font-weight': 600,
              fill: c.on(fill),
            },
          ),
        ]
        if (all)
          marks.push(
            rect(at(all.low), cy - pitch * 0.14, at(all.high) - at(all.low), pitch * 0.28, {
              rx: pitch * 0.14,
              fill: c.tint(hue, 0.72),
            }),
          )
        if (values.length) {
          marks.push(
            line(at(lo), cy, at(hi), cy, {
              stroke: far ? c.ink : c.tint(c.quiet, 0.5),
              'stroke-width': far ? 2.4 : 1.6,
            }),
          )
          const by = new Map<number, Node[]>()
          for (const v of values) by.set(v.value, [...(by.get(v.value) ?? []), v.node])
          for (const [v, nodes] of by) {
            // Equal values stand above each other, so that each dot is at its true value.
            const many = nodes.length
            const dot = Math.max(2, Math.min(r, (pitch * 0.94) / (2 * many)))
            const step = many > 1 ? Math.min(dot * 2, (pitch * 0.94 - 2 * dot) / (many - 1)) : 0
            nodes.forEach((l, i) => {
              const cx = at(v)
              const dy = cy + (i - (many - 1) / 2) * step
              marks.push(
                c.cap(
                  l,
                  { x: cx - dot, y: dy - dot, width: 2 * dot, height: 2 * dot },
                  {},
                  circle(cx, dy, dot, {
                    fill: hue,
                    stroke: c.rim(hue) ?? c.ground,
                    'stroke-width': many > 1 || c.rim(hue) ? 1 : 2,
                  }),
                ),
              )
            })
            if (far && (v === lo || v === hi) && size >= 10) {
              const off = r + 6
              const room = v === lo ? at(v) - off - (x + nameW + chip + 20) : x + laneW - at(v) - off
              const left = v === lo && room > 60
              const text = nodes.map((l) => l.short).join(', ')
              const s = Math.max(9.6, size * 0.9)
              if (v === lo ? left : room > 60)
                marks.push(
                  c.label(
                    v === lo ? at(v) - off : at(v) + off,
                    cy + s * 0.35,
                    c.text.cut(text, s, room),
                    s,
                    {
                      'text-anchor': v === lo ? 'end' : 'start',
                    },
                  ),
                )
            }
          }
          marks.push(
            line(at(avg), cy - pitch * 0.36, at(avg), cy + pitch * 0.36, {
              stroke: c.ink,
              'stroke-width': 2,
            }),
          )
        }
        c.add(c.cap(group, { x, y, width: laneW, height: pitch }, { 'data-group': 1 }, ...marks))
        y += pitch
      }
    }
    c.scaleLegend(m)
    c.legends.push({
      type: 'items',
      items: [
        {
          label: (deep ? 'The mean of one capability' : 'One capability') + levelEnd(c.atlas),
          color: c.quiet,
          shape: 'dot',
        },
        ...(deep
          ? [{ label: 'All values ' + deep.level, color: c.tint(c.quiet, 0.6), shape: 'line' as const }]
          : []),
      ],
    })
    const none = (deep?.leaves ?? c.atlas.leaves).filter((l) => (deep?.value ?? m).of(l) === undefined)
    if (deep) deep.tell(span, none.length > 0)
    else if (wide.length) {
      wide.sort((a, b) => b.range - a.range)
      const widest = wide.filter((w) => w.range === wide[0].range)
      c.find(
        'The mean hides a wide spread in ' +
          groupShare(c.atlas, wide.length) +
          (widest.length > 1 ? '. The widest are ' : '. The widest is ') +
          list(widest.map((w) => w.group.short)) +
          ', with ' +
          m.text(wide[0].range) +
          ' between the lowest and the highest.',
        wide.map((w) => w.group),
      )
    } else safe(c, m, none.length > 0)
    if (none.length)
      c.find(
        shareLacking(deep?.atlas ?? c.atlas, none.length, lower(m.label), ', so the means are not certain'),
        deep ? [] : none,
      )
    c.description =
      'A dot plot of ' +
      lower(m.label) +
      '. One row for ' +
      eachOf(groupCount(c.atlas)) +
      ', and one dot for each capability' +
      levelEnd(c.atlas) +
      '.'
  },
})

/** A missing value can be a very low or a very high one, so then nobody knows that the means are safe. */
const safe = (c: Context, m: Bound, open: boolean) =>
  c.find(
    open
      ? `No ${groupWords(c.atlas)[0]} is known to hide a wide spread.`
      : 'No ' +
          groupWords(c.atlas)[0] +
          ' hides a wide spread. The means of ' +
          lower(m.label) +
          ' are safe to use.',
  )

/** A dot can be a mean too. This gives the lowest and the highest value of all that a group has inside. */
function deepRange(c: Context) {
  const inside = insideOf(c, 'value')
  if (!inside) return undefined
  const m = inside.data.measure('value')
  if (m.measure.aggregate === 'sum') return undefined
  const ranges = new Map<string, { group: Node; low: number; high: number; first: Node; last: Node }>()
  for (const { node, value } of known(inside.leaves, m)) {
    const { group } = inside.holder(node)
    const r = ranges.get(group.id)
    if (!r) ranges.set(group.id, { group, low: value, high: value, first: node, last: node })
    else if (value < r.low) Object.assign(r, { low: value, first: node })
    else if (value > r.high) Object.assign(r, { high: value, last: node })
  }
  const text = (v: number, node: Node) => `${m.text(v)} in ${node.short}`
  return {
    level: inside.level,
    atlas: inside.atlas,
    leaves: inside.leaves,
    value: m,
    of: (group: Node) => ranges.get(group.id),
    tell(span: number, open: boolean) {
      const wide = [...ranges.values()]
        .filter((r) => r.high - r.low >= span)
        .sort((a, b) => b.high - b.low - (a.high - a.low))
      if (!wide.length) return safe(c, m, open)
      const [r] = wide
      c.find(
        `The mean hides a wide spread in ${groupShare(c.atlas, wide.length)}. In ${r.group.short}, it goes from ${text(r.low, r.first)} to ${text(r.high, r.last)}.`,
        wide.map((x) => x.group),
      )
    },
  }
}
