import { levelEnd, shareOf, allLevels } from '../model/count.js'
import { circle, line, path } from '../scene/node.js'
import { polar, ring } from '../scene/geometry.js'
import { At, insideOf, namesOf } from './inside.js'
import { halo, known, lower, panel, roundGap, ticks } from './parts.js'
import { decimal, defineView, list } from './view.js'
import type { Node } from '../model/types.js'
import type { Context } from './view.js'

export const iris = defineView({
  id: 'iris',
  title: 'Iris',
  question: 'How far is each capability from its target?',
  family: 'quality',
  guide:
    'The full model in one circle. Each spoke is one capability. Solid colour shows the value now. Pale colour shows the gap. The line at the end is the target.',
  aspect: 1.5,
  limit: 130,
  channels: [
    {
      key: 'now',
      label: 'Now',
      kind: 'measure',
      roles: ['maturity', 'risk'],
      any: 'unknown',
      hint: 'Add a measure of the present state, such as maturity.',
    },
    {
      key: 'target',
      label: 'Target',
      kind: 'measure',
      roles: ['target'],
      hint: 'Add the target for each capability, on the same scale.',
    },
    {
      key: 'weight',
      label: 'Importance',
      kind: 'measure',
      roles: ['importance'],
      optional: true,
      hint: 'Add the importance.',
    },
  ],
  draw(c) {
    const now = c.measure('now'),
      target = c.measure('target'),
      weight = c.maybe('weight')
    const { domains, leaves } = c.atlas
    const n = leaves.length
    const cy = c.height / 2
    const gapAngle = Math.min(0.05, 0.4 / domains.length)
    const step = (2 * Math.PI - domains.length * gapAngle) / n
    const long = Math.max(...leaves.map((l) => c.text.width(l.short, 1)))
    // Find the largest circle that leaves room for the names.
    let size = 13.5
    let R = 0
    const least = Math.max(8, c.text.floor)
    const half = Math.min(cy, c.width / 2)
    for (; size >= least; size -= 0.5) {
      R = half - Math.min(long, 13) * size - 16
      if (R * step >= size * 0.98 && R > half * 0.45) break
    }
    const named = size >= least
    const longest = Math.max(...domains.map((d) => c.text.width(d.short, 14, 700)))
    // In a narrow view, only the legend has the names of the domains.
    const tight = !named && c.width / 2 - longest - 22 < half * 0.6
    if (!named) R = tight ? half - 14 : Math.min(cy - 40, c.width / 2 - longest - 22)
    // The list of gaps stands at the right. The circle moves to the left when the names need the room.
    const reach = R + 20 + (named ? Math.min(long, 13) * size : longest)
    const listW = 225
    const side = c.width >= 2 * reach + listW + 16
    const cx = side ? Math.min(c.width / 2, c.width - listW - 16 - reach) : c.width / 2
    const inner = R * 0.32
    const low = Math.min(now.low, target.low),
      high = Math.max(now.high, target.high)
    const at = (v: number) => inner + ((v - low) / (high - low || 1)) * (R - inner)
    const marks = ticks(low, high).map((v) => circle(cx, cy, at(v), { fill: 'none', stroke: c.theme.line }))
    c.add(marks)
    const gaps = leaves
      .flatMap((l) => {
        const a = now.of(l),
          b = target.of(l)
        return a === undefined || b === undefined
          ? []
          : [{ l, a, b, gap: b - a, rank: (b - a) * (0.2 + (weight?.part(l) ?? 0.8)) }]
      })
      .sort((x, y) => y.rank - x.rank)
    const hot = new Set(
      gaps
        .filter((q) => q.gap > 0)
        .slice(0, 6)
        .map((q) => q.l),
    )
    let a = -Math.PI / 2 + gapAngle / 2
    const names = []
    const spots: { left: number; width: number; y: number }[] = []
    for (const d of domains) {
      const hue = c.color(d)
      const start = a
      for (const l of d.leaves) {
        const v = now.of(l),
          t = target.of(l)
        const m = a + step / 2,
          a0 = a + step * 0.1,
          a1 = a + step * 0.9
        const [bx, by] = polar(cx, cy, (inner + R) / 2, m)
        const parts = []
        if (v !== undefined)
          parts.push(
            path(ring(cx, cy, inner, Math.max(inner + 1, at(v)), a0, a1), {
              fill: hue,
              stroke: c.rim(hue),
            }),
          )
        else parts.push(path(ring(cx, cy, inner, R, a0, a1), { fill: c.empty }))
        if (v !== undefined && t !== undefined && t > v)
          parts.push(path(ring(cx, cy, at(v) + 1.5, at(t), a0, a1), { fill: c.tint(hue, 0.68) }))
        if (t !== undefined) {
          const p = polar(cx, cy, at(t), a + step * 0.06),
            q = polar(cx, cy, at(t), a + step * 0.94)
          parts.push(line(p[0], p[1], q[0], q[1], { stroke: c.ink, 'stroke-width': 2.4 }))
        }
        if (named) {
          const [x, y] = polar(cx, cy, R + 13, m)
          const deg = (m * 180) / Math.PI
          const left = Math.cos(m) < -1e-4
          parts.push(
            c.label(0, 0, c.text.cut(l.short, size, 13 * size, hot.has(l) ? 700 : 500), size, {
              x: null,
              y: null,
              transform:
                'translate(' +
                x.toFixed(1) +
                ' ' +
                y.toFixed(1) +
                ') rotate(' +
                (left ? deg + 180 : deg).toFixed(1) +
                ')',
              dy: size * 0.34,
              'text-anchor': left ? 'end' : 'start',
              'font-weight': hot.has(l) ? 700 : 500,
            }),
          )
        }
        c.add(c.cap(l, { x: bx - 12, y: by - 12, width: 24, height: 24 }, {}, ...parts))
        a += step
      }
      const mid = (start + a) / 2
      const [mx, my] = polar(cx, cy, R + 6, mid)
      c.add(
        c.cap(
          d,
          { x: mx - 20, y: my - 20, width: 40, height: 40 },
          { 'data-group': 1 },
          path(ring(cx, cy, R + 3, R + 8, start, a), { fill: hue, stroke: c.rim(hue) }),
        ),
      )
      if (!named && !tight) {
        const [x, above] = polar(cx, cy, R + 18, mid)
        const side = Math.cos(mid) < -0.2 ? -1 : Math.cos(mid) > 0.2 ? 1 : 0
        const width = c.text.width(d.short, 14, 700)
        const left = x + ((side - 1) / 2) * width
        // At the top and at the bottom, two long names can meet. Then the second one goes away from the circle.
        const out = above < cy ? -1 : 1
        let y = above
        for (const s of spots)
          if (left < s.left + s.width + 10 && s.left < left + width + 10 && Math.abs(y - s.y) < 16)
            y = s.y + out * 17
        spots.push({ left, width, y })
        names.push(
          c.label(x, y + 4, d.short, 14, {
            'text-anchor': side < 0 ? 'end' : side ? 'start' : 'middle',
            'font-weight': 700,
            fill: c.tone(hue),
          }),
        )
      }
      a += gapAngle
    }
    c.add(names)
    // The mean of all capabilities at the lowest level, so it is the same at each level of the picture.
    const meanNow = c.atlas.overall(now.measure) ?? NaN,
      meanGoal = c.atlas.overall(target.measure) ?? NaN
    const core = inner - 9
    const ink = c.theme.dark ? c.theme.surface : c.ink
    c.add(
      circle(cx, cy, core, { fill: ink }),
      c.label(cx, cy + core * 0.09, decimal(meanNow), core * 0.62, {
        'text-anchor': 'middle',
        'font-weight': 600,
        fill: '#FFFFFF',
      }),
      c.label(cx, cy + core * 0.42, 'target ' + decimal(meanGoal), Math.max(10, c.smallest, core * 0.19), {
        'text-anchor': 'middle',
        fill: '#C9DAE0',
      }),
      ticks(low, high)
        .filter((v) => v > low)
        .map((v) =>
          c.label(cx, cy - at(v) + 4.5, decimal(v), 12, {
            'text-anchor': 'middle',
            'font-weight': 700,
            ...halo(c.ground),
          }),
        ),
    )
    if (side && gaps.length) {
      const shown = gaps.filter((q) => q.gap > 0).slice(0, 6)
      if (shown.length)
        c.add(
          panel(
            c,
            c.width - listW,
            c.height - 40 - shown.length * 29,
            listW,
            weight ? 'Largest gaps by importance' : 'Largest gaps',
            shown.map((q) => ({
              name: q.l.short,
              value: decimal(q.a) + ' to ' + decimal(q.b),
              node: q.l,
            })),
          ),
        )
    }
    c.domainLegend()
    const wide = gaps.filter((q) => q.gap > 0)
    const largest = Math.max(0, ...wide.map((q) => q.gap))
    // Two decimals on a short scale. The difference is rounded at its end, so it can differ from that of the two numbers.
    const text = (v: number) => v.toFixed(high - low <= 10 ? 2 : 0)
    // Two means of different capabilities have no difference that says something.
    const all = allLevels(c.atlas)
    const same = all.leaves.every(
      (l) => (all.number(now.id, l) === undefined) === (all.number(target.id, l) === undefined),
    )
    if (wide.length)
      c.find(
        `The mean ${lower(now.label)} is ${text(meanNow)}, and the mean target is ${text(meanGoal)}.` +
          (same
            ? ` The difference is ${text(Math.abs(meanGoal - meanNow))}.`
            : ' Some capabilities have only one of the two values, so these means are not of the same ones.'),
      )
    if (hot.size)
      c.find(
        `Close ${hot.size === 1 ? 'this gap' : 'these gaps'} first: ${list([...hot].map((l) => l.short))}.`,
        [...hot],
      )
    const single = largestInside(c)
    if (single) c.find(single.text, single.nodes)
    const done = gaps.filter((q) => roundGap(q.gap) <= 0)
    if (done.length)
      c.find(
        shareOf(c.atlas, done.length, gaps.length) +
          (done.length === 1 ? ' is' : ' are') +
          ' at the target now.' +
          (single ? ' ' + single.done : ''),
        done.map((q) => q.l),
      )
    if (largest && !single)
      c.find(
        'The largest gap is ' +
          now.text(largest) +
          ', in ' +
          list(wide.filter((q) => q.gap === largest).map((q) => q.l.short)) +
          '.',
        wide.filter((q) => q.gap === largest).map((q) => q.l),
      )
    c.description =
      'A radial chart. Each spoke is a capability' +
      levelEnd(c.atlas) +
      '. The solid part is the value now, and the pale part is the gap to the target.'
  },
})

/** A spoke is a mean. This names the largest gap that the means hide. */
function largestInside(c: Context) {
  const inside = insideOf(c, 'now', 'target')
  if (!inside) return undefined
  const now = inside.data.measure('now'),
    target = inside.data.measure('target')
  const weight = inside.data.maybe('weight')
  const gaps = inside.leaves.flatMap((node) => {
    const a = now.of(node),
      b = target.of(node)
    return a === undefined || b === undefined ? [] : [{ node, gap: b - a }]
  })
  const largest = Math.max(0, ...gaps.map((q) => q.gap))
  if (!largest) return undefined
  const heavy = (l: Node) => weight?.of(l) ?? 0
  const most = gaps
    .filter((q) => q.gap > largest - 1e-9)
    .map((q) => q.node)
    .sort((a, b) => heavy(b) - heavy(a))
  return {
    text:
      'The largest gap ' +
      inside.level +
      ' is ' +
      now.text(largest) +
      ', in ' +
      namesOf(inside, most) +
      '.',
    nodes: most.map(inside.holder),
    done: `${At(inside)}, it is ${decimal(gaps.filter((q) => q.gap <= 0).length)} of ${decimal(gaps.length)}.`,
  }
}
