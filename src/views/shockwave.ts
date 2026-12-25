import { chainOf } from '../model/chain.js'
import type { Reach } from '../model/chain.js'
import type { Node } from '../model/types.js'
import { circle, line, n, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { clamp, polar, sum } from '../scene/geometry.js'
import { atLevel, levelOf, lowestIn, thousands } from './level.js'
import { panel } from './parts.js'
import { count, defineView, list } from './view.js'
import type { Context, Data } from './view.js'

/** The visible capabilities that feel a failure until some time. The start is one of them, at 0. */
const felt = (data: Data, reach: Reach, until: number) =>
  data.atlas.leaves.filter((l) => (reach.at(l) ?? Infinity) <= until)

const reachOf = (data: Data) => {
  const { timed, suppliers, reach } = chainOf(data.atlas)
  const best = data.atlas.memo('widest wave', () => {
    let most = -1,
      node = data.atlas.leaves[0]
    // A link can stand at a group. Then only the full group stops the customers, and not one of its parts.
    const groups = data.atlas.nodes.filter((n) => n.children.length && suppliers.has(n))
    const starts = [...data.atlas.leaves, ...groups]
    for (const l of starts) {
      const near = felt(data, reach(l), timed ? 4 : 2).length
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
  /** The place of the name with the number of its parts that feel the failure, when only some do. */
  wide: (end: boolean) => Turned | undefined
  mark: (end: boolean, all: boolean) => Mark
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

/** A dot of which only a part is full, from the top and to the right, as on a clock. */
function pie(x: number, y: number, r: number, part: number, hue: string): Mark[] {
  const [ex, ey] = polar(x, y, r - 1, part * 2 * Math.PI - Math.PI / 2)
  const wedge =
    'M' +
    [x, y].map(n).join(' ') +
    'V' +
    n(y - r + 1) +
    'A' +
    [r - 1, r - 1, 0, part > 0.5 ? 1 : 0, 1, ex, ey].map(n).join(' ') +
    'Z'
  return [
    circle(x, y, r, { fill: hue, 'data-mark': 1 }),
    circle(x, y, r - 1, { fill: hollow }),
    path(wedge, { fill: hue }),
  ]
}
const hollow = '#12303E'
const hint = '#A9CBD8'

const longTime = (h: number) =>
  h && h % 168 === 0 ? count(h / 168, 'week') : h && h % 24 === 0 ? count(h / 24, 'day') : count(h, 'hour')

const feel = (n: number) => (n === 1 ? 'capability feels' : 'capabilities feel')

export const shockwave = defineView({
  id: 'shockwave',
  title: 'Shock wave',
  question: 'If this capability stops, who feels it, and how soon?',
  family: 'connection',
  guide:
    'The capability in the centre stops. The distance from it is time. Each name is on the ring where it first feels the failure. The full part of its dot feels it there. Select a name to make it stop.',
  aspect: 1.5,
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
    const { timed, suppliers, reach } = chainOf(c.atlas)
    const { leaves, domains } = c.atlas
    const found = c.atlas.find(String(c.param('capability')))
    const start = found && suppliers.has(found) ? found : (found?.leaves[0] ?? leaves[0])
    const own = new Set(start.leaves)
    const now = c.range('hours')
    const end = timed ? 168 : 6
    const wave = c.atlas.memo('wave ' + start.id, () => reach(start))
    const time = new Map(
      leaves.flatMap((l) => (wave.at(l) === undefined ? [] : [[l, wave.at(l)!] as const])),
    )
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
    /** How many parts of a capability feel it when the wave is at the end of its ring. */
    const partsOf = (l: Node, now = end) =>
      wave.parts(l, Math.min(now, stops.find(([t]) => t >= time.get(l)!)?.[0] ?? end))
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
    const hit = (l: Node) => !own.has(l) && (time.get(l) ?? Infinity) <= end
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
        const at = own.has(l) ? 0 : k < 0 ? R - 13 : ringAt(time.get(l)!)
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
        if (own.has(l)) return
        const radius = k >= 0 ? (crowd ? 4 : 5.5) : 3
        const all = lowestIn(c.atlas, l)
        const some = lit ? partsOf(l, now) : all
        dots.push(
          c.cap(
            l,
            { x: x - 6, y: y - 6, width: 12, height: 12 },
            { opacity: k >= 0 && !lit ? 0.3 : null },
            some < all
              ? pie(
                  x,
                  y,
                  clamp((at * (to - from)) / struck.length / 2, 3.6, radius + 1.5),
                  some / all,
                  pale,
                )
              : circle(x, y, radius, { fill: k >= 0 ? pale : '#5E7F8F', 'data-mark': 1 }),
          ),
        )
        if (k < 0) return
        const turn = left ? t + Math.PI : t
        const more = some < all ? '  ' + some + ' of ' + all : ''
        /** The place of the name on one side of its dot, when it does not leave its ring. */
        const boxAt = (end: boolean, more: string) => {
          const width = c.text.width(l.short, size, 600) + (more ? c.text.width(more, size, 500) : 0)
          if (left === end ? at + 14 + width >= R - 18 : at - 14 - width <= core) return []
          const middle = (end ? -1 : 1) * (10 + width / 2)
          return [
            {
              x: x + middle * Math.cos(turn),
              y: y + middle * Math.sin(turn),
              turn,
              width: width + 6,
              height: size * 1.02,
              end,
            },
          ]
        }
        names.push({
          l,
          time: time.get(l)!,
          // The name can stand on both sides of its dot.
          boxes: [end1, !end1].flatMap((end) => boxAt(end, '')),
          wide: (end) => (more ? boxAt(end, more)[0] : undefined),
          mark: (end, all) => ({
            ...c.label(0, 0, l.short, size, {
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
            children: all
              ? [
                  l.short,
                  {
                    tag: 'tspan',
                    attrs: { dx: 6, 'font-weight': 500, fill: hint },
                    children: [more.trim()],
                  },
                ]
              : [l.short],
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
    const kept: { name: Name; box: Turned & { end: boolean }; all?: boolean }[] = []
    for (const name of names.sort((p, q) => p.time - q.time || p.l.index - q.l.index)) {
      const box = name.boxes.find((b) => !taken.some((o) => crosses(o, b)))
      if (!box) continue
      taken.push(box)
      if (name.time <= now) kept.push({ name, box })
    }
    // When all names have their place, a name that still has room tells how much of it feels the failure.
    for (const q of kept) {
      const wide = q.name.wide(q.box.end)
      if (!wide || taken.some((o) => o !== q.box && crosses(o, wide))) continue
      taken.push(wide)
      q.all = true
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
      kept.map(({ name: { l, mark }, box, all }) =>
        c.cap(l, { x: box.x - 6, y: box.y - 6, width: 12, height: 12 }, {}, mark(box.end, !!all)),
      ),
      c.cap(
        start,
        { x: cx - core, y: cy - core, width: 2 * core, height: 2 * core },
        {},
        circle(cx, cy, core, { fill: '#FF8552', 'data-mark': 1 }),
        c.block(cx, cy, name, { 'font-weight': 700, fill: '#1B120D' }),
      ),
    )
    const w = Math.min(230, cx - R - 40)
    if (w > 170) numbers(c, { start, wave, stops, hit: leaves.filter(hit), now, timed }, w)
    tell(c, { start, wave, stops, hit: leaves.filter(hit), now, timed })
    if (leaves.some((l) => hit(l) && partsOf(l) < lowestIn(c.atlas, l)))
      c.legends.push({
        type: 'art',
        label: 'Only this part of it feels the failure at this ring',
        width: 16,
        height: 24,
        marks: pie(8, 12, 7, 0.3, '#DCE9EE'),
      })
    c.description =
      'Rings of time. Each capability is on the ring that shows when it feels a failure of ' +
      start.name +
      '.'
  },
})

/** What the picture shows, for the words beside it and below it. */
interface Shown {
  start: Node
  wave: Reach
  /** The visible capabilities that feel it before the last ring. */
  hit: readonly Node[]
  /** The rings: a time and its name. */
  stops: readonly (readonly [number, string])[]
  now: number
  timed: boolean
}
const until = (s: Shown, t: number) => s.hit.filter((l) => s.wave.at(l)! <= t).length
/** The same at the lowest level. */
const lowestUntil = (s: Shown, t: number) => sum(s.hit.map((l) => s.wave.parts(l, t)))

/** The numbers at the left side. A large model has them at the lowest level too, as in the outage. */
function numbers(c: Context, s: Shown, w: number) {
  const { stops, now, timed } = s
  const { quiet } = c
  const level = levelOf(c.atlas)
  const all = until(s, now)
  const top = c.height - (level ? 240 : 212)
  const first = top + 84 + (level ? 28 : 0)
  const words = feel(all).replace(' ', atLevel(c.atlas) + ' ')
  c.add(
    c.label(0, top, String(all), 58, { 'font-weight': 700, 'letter-spacing': '-0.02em' }),
    c.lines(
      0,
      top + 22,
      c.text.wrap(words + ' it in ' + (timed ? longTime(now) : count(now, 'step')), 15, w),
      15,
      19,
    ),
    !!level && [
      c.label(w - 82, first - 8, 'Level ' + level, 12.5, { 'text-anchor': 'end', fill: quiet }),
      c.label(w, first - 8, 'Lowest level', 12.5, { 'text-anchor': 'end', fill: quiet }),
    ],
    panel(
      c,
      0,
      first - 26,
      w,
      '',
      stops.map(([t, label]) => ({
        name: 'In ' + label,
        value: level ? thousands(lowestUntil(s, t)) : String(until(s, t)),
      })),
      28,
    ).children.slice(1),
    !!level &&
      stops.map(([t], i) =>
        c.label(w - 82, first + i * 28 + 19, String(until(s, t)), 14, {
          'text-anchor': 'end',
          'font-weight': 700,
        }),
      ),
    line(0, first + 4 * 28, w, first + 4 * 28, { stroke: c.tint(quiet, 0.72) }),
  )
}

/** The findings. A large model also gets the numbers at its lowest level and the part where it starts. */
function tell(c: Context, s: Shown) {
  const { start, wave, stops, hit } = s
  const level = atLevel(c.atlas)
  const [[soon, soonName], , [late, lateName]] = stops
  const many = until(s, soon)
  c.find(
    'If ' +
      start.short +
      ' stops, ' +
      many +
      ' ' +
      feel(many).replace(' ', level + ' ') +
      ' it in ' +
      soonName +
      ' and ' +
      until(s, late) +
      ' in ' +
      lateName +
      '.',
    [start],
  )
  if (level && hit.length) {
    const lowest = sum(c.atlas.leaves.map((l) => lowestIn(c.atlas, l)))
    const some = hit.filter((l) => wave.at(l)! <= soon && wave.parts(l, soon) < lowestIn(c.atlas, l)).length
    c.find(
      'At the lowest level, ' +
        thousands(lowestUntil(s, soon)) +
        ' of ' +
        thousands(lowest) +
        ' capabilities feel it in ' +
        soonName +
        ' and ' +
        thousands(lowestUntil(s, late)) +
        ' in ' +
        lateName +
        '.' +
        (some
          ? ' In ' +
            soonName +
            ', ' +
            (some === many ? 'none' : many - some) +
            ' of the ' +
            many +
            level +
            ' feels it in all its parts.'
          : ''),
      hit,
    )
    origin(c, s)
  }
  const first = [...hit].sort((x, y) => wave.at(x)! - wave.at(y)!).slice(0, 4)
  /** The name of the real capability that feels it first, when the picture shows only the one above it. */
  const name = (l: Node) => {
    const real = wave.first(l)!.node
    return real.short + (real.id === l.id ? '' : ' in ' + l.short)
  }
  if (first.length) c.find('The first to feel it: ' + list(first.map(name), 4) + '.', first)
  else if (!wave.total()) c.find('No other capability depends on ' + start.short + '.', [start])
  const [last, lastName] = stops[stops.length - 1]
  if (!first.length && wave.total()) {
    const own = new Set(start.leaves)
    const [later] = c.atlas.leaves
      .filter((l) => !own.has(l) && wave.at(l) !== undefined)
      .sort((x, y) => wave.at(x)! - wave.at(y)!)
    const wait = later && (s.timed ? longTime(wave.at(later)!) : count(wave.at(later)!, 'step'))
    c.find(
      later
        ? 'No other capability feels it in ' +
            lastName +
            '. The first one is ' +
            name(later) +
            ', after ' +
            wait +
            '.'
        : 'No capability in ' + c.atlas.name + ' feels it.',
      later ? [start, later] : [start],
    )
  }
  // A failure does not stop at the edge of the part that is open.
  const outside = c.atlas.options.focus ? wave.total(last) - lowestUntil(s, last) : 0
  if (outside)
    c.find(
      'Outside ' +
        c.atlas.name +
        ', ' +
        thousands(outside) +
        ' ' +
        feel(outside).replace(' ', ' at the lowest level ') +
        ' it in ' +
        lastName +
        '.',
      [start],
    )
}

/** The part of the start that does the most harm on its own. */
function origin(c: Context, { start, hit, wave, stops }: Shown) {
  const { unitsOf, reach } = chainOf(c.atlas)
  const [time, name] = stops.find(([t]) => hit.some((l) => wave.at(l)! <= t)) ?? stops[stops.length - 1]
  const all = hit.filter((l) => wave.at(l)! <= time)
  const parts = unitsOf(start).map((node) => {
    const alone = reach(node)
    return { node, many: all.filter((l) => (alone.at(l) ?? Infinity) <= time).length }
  })
  if (parts.length < 2) return
  const top = parts.reduce((a, b) => (b.many > a.many ? b : a))
  if (!top.many) return
  c.find(
    top.many === all.length
      ? 'It starts in ' +
          top.node.short +
          '. The other parts of ' +
          start.short +
          ' add no capability in ' +
          name +
          '.'
      : 'The part that matters most is ' +
          top.node.short +
          '. Alone, it reaches ' +
          top.many +
          ' of the ' +
          all.length +
          atLevel(c.atlas) +
          ' in ' +
          name +
          '.',
    [start],
  )
}
