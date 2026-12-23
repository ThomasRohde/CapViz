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

/** A box that is turned round its middle. */
interface Turned {
  x: number
  y: number
  turn: number
  width: number
  height: number
}
/** A name on a ray, with the places where it can stand. The best place is first. */
interface Name {
  l: Node
  time: number
  boxes: (Turned & { end: boolean })[]
  mark: (end: boolean) => Mark
}
/** True when two turned boxes touch. */
function crosses(a: Turned, b: Turned) {
  const far = (a.width + b.width + a.height + b.height) / 2
  if (Math.abs(a.x - b.x) > far || Math.abs(a.y - b.y) > far) return false
  for (const t of [a.turn, a.turn + Math.PI / 2, b.turn, b.turn + Math.PI / 2]) {
    const X = Math.cos(t),
      Y = Math.sin(t)
    const half = (q: Turned) =>
      (q.width * Math.abs(Math.cos(q.turn - t)) + q.height * Math.abs(Math.sin(q.turn - t))) / 2
    if (Math.abs((a.x - b.x) * X + (a.y - b.y) * Y) >= half(a) + half(b)) return false
  }
  return true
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
  least: 440,
  ground: (t) => (t.dark ? '#0A1A22' : '#0E2430'),
  follows: 'capability',
  limit: 160,
  most: 700,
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
    const hit = (l: Node) => l !== start && (time.get(l) ?? Infinity) <= end
    // Domains with many names get more of the circle.
    const share = domains.map((d) => d.leaves.length + 3 * d.leaves.filter(hit).length)
    const top = 0.2
    const unit = (2 * Math.PI - top - domains.length * gap) / share.reduce((a, b) => a + b, 0)
    let a = -Math.PI / 2 + (gap + top) / 2
    const rays: Mark[] = [],
      dots: Mark[] = []
    const crowd = leaves.filter(hit).length > 70 || R < 190
    const size = Math.max(9, Math.min(13.5, R / 28)) * (crowd ? 0.9 : 1)
    const names: Name[] = [],
      spots: Turned[] = []
    domains.forEach((d, index) => {
      const from = a,
        to = a + share[index] * unit
      const step = (to - from) / d.leaves.length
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
      const arc = (to - from + gap) * (R + 13) - 8
      const title = { width: arc, height: 18, max: 15, min: 9, weight: 700, lines: 1 }
      const name = arc > 60 ? c.text.place(d.short, title) : c.text.fit(d.short, title)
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
          name &&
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
      const struck = d.leaves.filter(hit)
      d.leaves.forEach((l, i) => {
        const k = struck.indexOf(l)
        const at = l === start ? 0 : k < 0 ? R - 13 : ringAt(time.get(l)!)
        let t = k < 0 ? from + (i + 0.5) * step : from + ((k + 0.5) * (to - from)) / struck.length
        // The names of the rings stand at the top, so no dot goes there.
        if (k >= 0 && Math.sin(t) < 0 && Math.abs(at * Math.cos(t)) < 36)
          t = -Math.PI / 2 + (index < domains.length / 2 ? 1 : -1) * Math.asin(Math.min(1, 36 / at))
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
            circle(x, y, k >= 0 ? (crowd ? 4 : 5.5) : 3, {
              fill: k >= 0 ? pale : '#5E7F8F',
              'data-mark': 1,
            }),
          ),
        )
        if (k < 0) return
        const width = c.text.width(l.short, size, 600)
        const turn = left ? t + Math.PI : t
        // The name can stand on both sides of its dot.
        const boxes = [end1, !end1]
          .filter((end) => (left === end ? at + 14 + width < R - 18 : at - 14 - width > core))
          .map((end) => {
            const middle = (end ? -1 : 1) * (10 + width / 2)
            return {
              x: x + middle * Math.cos(turn),
              y: y + middle * Math.sin(turn),
              turn,
              width: width + 6,
              height: size * 1.02,
              end,
            }
          })
        names.push({
          l,
          time: time.get(l)!,
          boxes,
          mark: (end) =>
            c.label(0, 0, l.short, size, {
              x: end ? -10 : 10,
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
              'text-anchor': end ? 'end' : 'start',
              'font-weight': 600,
            }),
        })
        spots.push({ x, y, turn, width: crowd ? 6 : 9, height: crowd ? 6 : 9 })
      })
      a = to + gap
    })
    const pills = stops.map(([t, label]) => ({
      x: cx,
      y: cy - ringAt(t) - (t === end ? 13 : 11),
      turn: 0,
      width: c.text.width(label, 12, 600) + 14,
      height: 17,
      label,
    }))
    // The first ones to feel it get their names first. A name with no room is in the tooltip only.
    const taken: Turned[] = [...pills, ...spots]
    const kept: { l: Node; box: Turned; mark: Mark }[] = []
    for (const q of names.sort((p, q) => p.time - q.time || p.l.index - q.l.index)) {
      const box = q.boxes.find((b) => !taken.some((o) => crosses(o, b)))
      if (!box) continue
      taken.push(box)
      if (q.time <= now) kept.push({ l: q.l, box, mark: q.mark(box.end) })
    }
    const name = c.text.place(start.short, {
      width: core * 1.7,
      height: core * 1.3,
      max: 17,
      min: 7.5,
      weight: 700,
    })
    c.add(
      rays,
      pills.map(({ y, width, label }) => [
        rect(cx - width / 2, y - 8.5, width, 17, { rx: 8.5, fill: '#0E2430' }),
        c.label(cx, y + 4.2, label, 12, { 'text-anchor': 'middle', 'font-weight': 600, fill: '#CFE8F1' }),
      ]),
      dots,
      // A name comes when the failure reaches its capability.
      kept.map(({ l, box, mark }) =>
        c.cap(l, { x: box.x - 6, y: box.y - 6, width: 12, height: 12 }, {}, mark),
      ),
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
