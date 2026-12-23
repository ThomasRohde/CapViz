import type { Node } from '../model/types.js'
import { circle, line, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { polar } from '../scene/geometry.js'
import { wave } from '../scene/wave.js'
import { panel } from './parts.js'
import { count, defineView, list } from './view.js'
import type { Data } from './view.js'

const reachOf = (data: Data) => {
  const timed = data.links.some((l) => l.delay !== undefined)
  const best = data.atlas.memo('widest wave', () => {
    let most = -1,
      node = data.atlas.leaves[0]
    for (const l of data.atlas.leaves) {
      const near = [...wave(data.links, l, timed).time.values()].filter((t) => t <= (timed ? 4 : 2)).length
      if (near > most) {
        most = near
        node = l
      }
    }
    return node
  })
  return { timed, best }
}

const longTime = (h: number) =>
  h && h % 168 === 0 ? count(h / 168, 'week') : h && h % 24 === 0 ? count(h / 24, 'day') : count(h, 'hour')

const feel = (n: number) => (n === 1 ? 'capability feels' : 'capabilities feel')

export const shockwave = defineView({
  id: 'shockwave',
  title: 'Shock wave',
  question: 'If this capability stops, who feels it, and how soon?',
  family: 'connection',
  guide:
    'The capability that stops is at the centre. The distance from the centre is time. Each name is on the ring where it feels the failure. Select a name to make it stop.',
  aspect: 1.5,
  ground: (t) => (t.dark ? '#0A1A22' : '#0E2430'),
  follows: 'capability',
  channels: [
    {
      key: 'links',
      label: 'Links with a delay',
      kind: 'links',
      hint: 'Add links between capabilities. Give each link the hours until the other one feels a failure.',
    },
  ],
  params: (data) => {
    const { timed, best } = reachOf(data)
    return [
      { key: 'capability', label: 'Capability that stops', type: 'capability', default: best.id },
      timed
        ? {
            key: 'hours',
            label: 'Time after the failure',
            type: 'range',
            min: 0,
            max: 168,
            step: 1,
            default: 168,
            unit: 'hours',
          }
        : {
            key: 'hours',
            label: 'Steps after the failure',
            type: 'range',
            min: 0,
            max: 6,
            step: 1,
            default: 6,
            unit: 'steps',
          },
    ]
  },
  draw(c) {
    const { timed } = reachOf(c)
    const { leaves, domains } = c.atlas
    const found = c.atlas.find(String(c.param('capability')))
    const start = found?.leaves[0] ?? leaves[0]
    const now = c.range('hours')
    const end = timed ? 168 : 6
    const { time } = wave(c.links, start, timed)
    const cx = c.width / 2,
      cy = c.height / 2
    const R = Math.min(cy, cx) - 30
    const core = R * 0.155
    const r0 = R * 0.29,
      r1 = R * 0.83
    const ringAt = (t: number) =>
      timed
        ? r0 + (r1 - r0) * (Math.log(Math.max(1, t)) / Math.log(end))
        : r0 + ((r1 - r0) * (t - 1)) / (end - 1)
    const stops: [number, string][] = timed
      ? [
          [1, '1 hour'],
          [4, '4 hours'],
          [24, '1 day'],
          [168, '1 week'],
        ]
      : [
          [1, '1 step'],
          [2, '2 steps'],
          [4, '4 steps'],
          [6, '6 steps'],
        ]
    const shades = ['#33728F', '#275C75', '#1E495E', '#17384A']
    c.add(
      [...stops]
        .reverse()
        .map(([t], i) => circle(cx, cy, ringAt(t) + (t === end ? 13 : 11), { fill: shades[3 - i] })),
    )
    // The part of the wave that has passed.
    if (now < end && now > 0)
      c.add(
        circle(cx, cy, ringAt(now) + 11, {
          fill: 'none',
          stroke: '#FF8552',
          'stroke-width': 2.5,
          'stroke-dasharray': '2 6',
          'stroke-linecap': 'round',
        }),
      )
    const gap = Math.min(0.06, 0.5 / domains.length)
    const step = (2 * Math.PI - domains.length * gap) / leaves.length
    const hit = (l: Node) => l !== start && (time.get(l) ?? Infinity) <= end
    // A name has room when no name that came earlier is on its place. The first to feel the failure go first.
    const struckOf = domains.map((d) => d.leaves.filter(hit))
    const sector = domains.map((d) => d.leaves.length * step)
    const size = Math.max(9, Math.min(13.5, R / 28))
    const named = new Set<Node>()
    // The labels of the rings keep their places at the top.
    const placed: { t: number; from: number; to: number; half: number }[] = stops.map(([t, label]) => {
      const y = ringAt(t) + (t === end ? 13 : 11)
      return { t: -Math.PI / 2, from: y - 9, to: y + 9, half: c.text.width(label, 12, 600) / 2 + 7 }
    })
    let turn = -Math.PI / 2 + gap / 2
    const wish = domains.flatMap((_, di) => {
      const from = turn
      turn += sector[di] + gap
      return struckOf[di].map((l, k) => {
        const at = ringAt(time.get(l)!)
        const long = c.text.width(l.short, size, 600) + 10
        const inward = at > (r0 + r1) / 2
        return {
          l,
          half: size * 0.46,
          t: from + ((k + 0.5) * sector[di]) / struckOf[di].length,
          from: inward ? at - long : at,
          to: inward ? at : at + long,
        }
      })
    })
    for (const w of wish.sort((p, q) => time.get(p.l)! - time.get(q.l)!)) {
      if (time.get(w.l)! > now) continue
      const free = placed.every((p) => {
        const near = Math.max(w.from, p.from)
        if (near >= Math.min(w.to, p.to)) return true
        const turnBy = Math.abs(Math.atan2(Math.sin(w.t - p.t), Math.cos(w.t - p.t)))
        return Math.max(near, 1) * turnBy >= w.half + p.half
      })
      if (!free) continue
      named.add(w.l)
      placed.push(w)
    }
    let a = -Math.PI / 2 + gap / 2
    const rays: Mark[] = [],
      dots: Mark[] = []
    for (const d of domains) {
      const from = a,
        to = a + d.leaves.length * step
      const hue = c.color(d)
      const bright = c.theme.dark ? hue : c.shade(hue, 0.25)
      const pale = c.shade(hue, 0.35)
      const [sx, sy] = polar(cx, cy, R, from),
        [ex, ey] = polar(cx, cy, R, to)
      const m = (from + to) / 2
      const flip = Math.sin(m) > 0
      const big = to - from > Math.PI ? 1 : 0
      const [tx, ty] = polar(cx, cy, R + 13, m)
      const deg = (m * 180) / Math.PI + 90
      const arc = (to - from) * (R + 13)
      const name = c.text.place(d.short, {
        width: arc + 20,
        height: 18,
        max: 15,
        min: 9,
        weight: 700,
        lines: 1,
      })
      rays.push(
        c.cap(
          d,
          { x: tx - 40, y: ty - 14, width: 80, height: 28 },
          { 'data-group': 1 },
          path(
            'M' +
              sx.toFixed(1) +
              ' ' +
              sy.toFixed(1) +
              'A' +
              R.toFixed(1) +
              ' ' +
              R.toFixed(1) +
              ' 0 ' +
              big +
              ' 1 ' +
              ex.toFixed(1) +
              ' ' +
              ey.toFixed(1),
            { fill: 'none', stroke: bright, 'stroke-width': 4 },
          ),
          c.label(0, 0, name.lines[0], name.size, {
            x: null,
            y: null,
            transform:
              'translate(' +
              tx.toFixed(1) +
              ' ' +
              ty.toFixed(1) +
              ') rotate(' +
              (flip ? deg + 180 : deg).toFixed(1) +
              ')',
            dy: flip ? 10 : 0,
            'text-anchor': 'middle',
            'font-weight': 700,
          }),
        ),
      )
      // Capabilities that feel the failure share the full sector, so that their names have room.
      const struck = struckOf[domains.indexOf(d)]
      d.leaves.forEach((l, i) => {
        const k = struck.indexOf(l)
        const t = k < 0 ? from + (i + 0.5) * step : from + ((k + 0.5) * (to - from)) / struck.length
        const at = l === start ? 0 : k < 0 ? R - 13 : ringAt(time.get(l)!)
        const [x, y] = polar(cx, cy, at, t)
        const lit = k >= 0 && time.get(l)! <= now
        const left = Math.cos(t) < 0,
          inward = at > (r0 + r1) / 2
        const angle = (t * 180) / Math.PI
        const end1 = left !== inward
        if (l === start) return
        dots.push(
          c.cap(
            l,
            { x: x - 6, y: y - 6, width: 12, height: 12 },
            { opacity: k >= 0 && !lit ? 0.3 : null },
            circle(x, y, k >= 0 ? 5.5 : 3, { fill: k >= 0 ? pale : '#5E7F8F', 'data-mark': 1 }),
            named.has(l) &&
              c.label(0, 0, l.short, size, {
                x: end1 ? -10 : 10,
                y: null,
                transform:
                  'translate(' +
                  x.toFixed(1) +
                  ' ' +
                  y.toFixed(1) +
                  ') rotate(' +
                  (left ? angle + 180 : angle).toFixed(1) +
                  ')',
                dy: size * 0.33,
                'text-anchor': end1 ? 'end' : 'start',
                'font-weight': 600,
              }),
          ),
        )
      })
      a = to + gap
    }
    const name = c.text.place(start.short, {
      width: core * 1.62,
      height: core * 1.3,
      max: 17,
      min: 9,
      weight: 700,
    })
    c.add(
      rays,
      stops.map(([t, label]) => {
        const y = cy - ringAt(t) - (t === end ? 13 : 11)
        const w = c.text.width(label, 12, 600) + 14
        return [
          rect(cx - w / 2, y - 8.5, w, 17, { rx: 8.5, fill: '#0E2430' }),
          c.label(cx, y + 4.2, label, 12, { 'text-anchor': 'middle', 'font-weight': 600, fill: '#CFE8F1' }),
        ]
      }),
      dots,
      c.cap(
        start,
        { x: cx - core, y: cy - core, width: 2 * core, height: 2 * core },
        {},
        circle(cx, cy, core, { fill: '#FF8552', 'data-mark': 1 }),
        c.block(cx, cy, name, { 'font-weight': 700, fill: '#1B120D' }),
      ),
    )
    const total = (t: number) => leaves.filter((l) => hit(l) && time.get(l)! <= t).length
    const side = cx - R - 40
    if (side > 170) {
      const w = Math.min(230, side)
      const top = c.height - 212
      const big = String(total(now))
      c.add(
        c.label(0, top, big, 58, { 'font-weight': 700, 'letter-spacing': '-0.02em' }),
        c.lines(
          0,
          top + 22,
          c.text.wrap(feel(total(now)) + ' it in ' + (timed ? longTime(now) : count(now, 'step')), 15, w),
          15,
          19,
        ),
        panel(
          c,
          0,
          top + 58,
          w,
          '',
          stops.map(([t, label]) => ({ name: 'In ' + label, value: String(total(t)) })),
          28,
        ).children.slice(1),
        line(0, top + 84 + 4 * 28, w, top + 84 + 4 * 28, { stroke: c.tint(c.quiet, 0.72) }),
      )
    }
    c.find(
      'If ' +
        start.short +
        ' stops, ' +
        total(stops[0][0]) +
        ' ' +
        feel(total(stops[0][0])) +
        ' it in ' +
        stops[0][1] +
        ' and ' +
        total(stops[2][0]) +
        ' in ' +
        stops[2][1] +
        '.',
      [start],
    )
    const first = leaves.filter(hit).sort((x, y) => time.get(x)! - time.get(y)!)
    if (first.length)
      c.find(
        'The first to feel it: ' +
          list(
            first.slice(0, 4).map((l) => l.short),
            4,
          ) +
          '.',
        first.slice(0, 4),
      )
    else c.find('No other capability depends on ' + start.short + '.', [start])
    c.description =
      'Rings of time. Each capability is on the ring that shows when it feels a failure of ' +
      start.name +
      '.'
  },
})
