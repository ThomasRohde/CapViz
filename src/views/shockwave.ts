import { allLevels, levelEnd, levelName, levelOf, lowestIn } from '../model/count.js'
import { chainOf } from '../model/chain.js'
import type { Reach } from '../model/chain.js'
import type { Node } from '../model/types.js'
import { circle, line, n, path, rect } from '../scene/node.js'
import type { Child, Mark } from '../scene/node.js'
import { clamp, polar } from '../scene/geometry.js'
import { worstFailure } from '../model/worst.js'
import { delayText, followsAll, shareInside, startOf } from './outage-words.js'
import { panel } from './parts.js'
import { decimal, count, defineView, list } from './view.js'
import type { Context, Data } from './view.js'

/** The visible capabilities that feel a failure until some time. The start is one of them, at 0. */
const felt = (data: Data, reach: Reach, until: number) =>
  data.atlas.leaves.filter((l) => (reach.at(l) ?? Infinity) <= until)

const reachOf = (data: Data) => {
  const { timed, suppliers, reach } = chainOf(data.atlas)
  const best = data.atlas.memo('widest wave', () => {
    // The worst failure is the same one as in the picture of an outage and in an answer.
    const worst = worstFailure(data.atlas)
    const known = worst && data.atlas.find(worst.id)
    if (known) return known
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

const feels = (n: number) => (n < 2 ? ' feels it in ' : ' feel it in ')
const capability = (n: number) => (n === 1 ? ' capability' : ' capabilities')

/**
 * Where the circle stands. With names beside the ring, the numbers need a column of their own at the left. A narrow
 * drawing has no place beside the ring, so `side` is zero.
 */
function sides(c: Context, R: number) {
  const edge = R + 20
  const free = c.width - 2 * edge
  const small = Math.max(c.smallest, 13)
  const least = small * 8
  const numbers = free - 2 * least >= 185
  const side = free < 2 * least ? 0 : numbers ? least : Math.min(small * 13, free / 2)
  const tight = Math.min(230, c.width / 2 - R - 40)
  const w = side ? (numbers ? Math.min(230, free - 2 * side - 10) : 0) : tight
  const cx = side && numbers ? c.width - side - edge : c.width / 2
  const cy = c.height / 2
  /** The names on straight lines at the two sides, each one as near to its part of the ring as the others permit. */
  const beside = (
    domains: readonly Node[],
    share: readonly number[],
    unit: number,
    gap: number,
    top: number,
  ) => {
    let a = -Math.PI / 2 + (gap + top) / 2
    const all = domains.map((d, i) => {
      const m = a + (share[i] * unit) / 2
      a += share[i] * unit + gap
      const text = c.text.place(d.short, {
        width: side,
        height: small * 2.5,
        max: small,
        min: Math.max(c.smallest, 10),
        weight: 700,
        lines: 2,
      })
      const high = text.lines.length * text.leading
      return { d, m, text, high, y: cy + (R + 12) * Math.sin(m) }
    })
    return [true, false].flatMap((right) => {
      const own = all.filter(({ m }) => Math.cos(m) >= 0 === right).sort((p, q) => p.y - q.y)
      let low = 0
      for (const q of own) low = (q.y = Math.max(q.y, low + q.high / 2)) + q.high / 2 + 3
      let high = c.height
      for (const q of [...own].reverse()) high = (q.y = Math.min(q.y, high - q.high / 2)) - q.high / 2 - 3
      const way = right ? 1 : -1
      return own.map(({ d, m, text, y }) => {
        const from = polar(cx, cy, R + 3, m)
        // The name stays outside the ring, also when another name moved it.
        const out = Math.sqrt(Math.max(0, (R + 12) ** 2 - (Math.abs(y - cy) - text.leading / 2) ** 2))
        const x = cx + way * (Math.max(out, Math.abs(from[0] - cx)) + 8)
        const marks: Child[] = [
          line(from[0], from[1], x - way * 4, y, { stroke: c.color(d), 'stroke-width': 1.4 }),
          c.lines(
            x,
            y - ((text.lines.length - 1) * text.leading) / 2 + text.size * 0.35,
            text.lines,
            text.size,
            text.leading,
            { 'font-weight': 700, ...(!right && { 'text-anchor': 'end' }) },
          ),
        ]
        const box = {
          x: right ? x : x - text.width,
          y: y - text.height / 2,
          width: text.width,
          height: text.height,
        }
        return c.cap(d, box, { 'data-group': 1 }, ...marks)
      })
    })
  }
  return { cx, side, beside, w }
}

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
  chained: true,
  limit: 160,
  most: 700,
  channels: [
    {
      key: 'links',
      label: 'Links with a delay',
      kind: 'links',
      whole: true,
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
    followsAll(c)
    const { timed, reach } = chainOf(c.atlas)
    const { leaves, domains } = c.atlas
    const found = c.atlas.find(String(c.param('capability')))
    // When a reader chooses a group, all of it stops, as in the picture of an outage.
    const one = found ?? leaves[0]
    const above = found && startOf(c.atlas, found)
    const { start, why } = above?.why ? above : startOf(c.atlas, one)
    // The start can stand above the opened part, so its parts come from the full model.
    const stopped = (l: Node) => isIn(c.atlas.full.find(l.id) ?? l, start)
    const own = new Set(leaves.filter(stopped))
    const now = c.range('hours')
    const end = timed ? 168 : 6
    const wave = c.atlas.memo('wave ' + start.id, () => reach(start))
    const time = new Map(
      leaves.flatMap((l) => (wave.at(l) === undefined ? [] : [[l, wave.at(l)!] as const])),
    )
    const cy = c.height / 2
    const R = Math.min(cy, c.width / 2) - 30
    const { cx, side, beside, w } = sides(c, R)
    // On a slide, the centre is as large as its name needs.
    const called = (core: number) =>
      c.text.place(start.short, {
        width: core * 1.7,
        height: core * 1.3,
        max: Math.max(17, c.smallest),
        min: Math.max(7.5, c.smallest),
        weight: 700,
      })
    const cores = [0.155, 0.175, 0.195, 0.215, 0.235].map((part) => part * R)
    const core = (c.smallest && cores.find((r) => !called(r).cut)) || cores[c.smallest ? 4 : 0]
    const name = called(core)
    const r0 = core + R * 0.135,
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
    const asked = now < end && now > 0 && !stops.some(([t]) => t === now)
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
    const size = Math.max(c.smallest, Math.max(9, Math.min(13.5, R / 28)) * (crowd ? 0.9 : 1))
    const names: Name[] = [],
      spots: Turned[] = []
    const arcOf = (i: number) => (share[i] * unit + gap) * (R + 13) - 8
    const title = (i: number) => {
      const o = {
        width: arcOf(i),
        height: 18,
        max: 15,
        min: Math.max(9, c.smallest),
        weight: 700,
        lines: 1,
      }
      return arcOf(i) > 60 ? c.text.place(domains[i].short, o) : c.text.fit(domains[i].short, o)
    }
    // Names that do not fit on their parts of the ring stand beside it, on straight lines.
    const straight = side > 0 && domains.some((_, i) => title(i)?.cut !== false)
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
      const name = straight ? undefined : title(index)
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
        if (asked && Math.sin(t) > 0 && Math.abs(at * Math.cos(t)) < 36 && Math.abs(at - ringAt(now)) < 24)
          t = Math.PI / 2 + (Math.cos(t) < 0 ? 1 : -1) * Math.asin(Math.min(1, 36 / at))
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
    // The time of the question stands on its own ring, at the bottom.
    const mine = asked && {
      x: cx,
      y: cy + ringAt(now) + 11,
      turn: 0,
      width: c.text.width(timed ? longTime(now) : count(now, 'step'), 12, 700) + 14,
      height: 17,
    }
    // The first ones to feel it get their names first. A name with no room is in the tooltip only.
    const taken: Turned[] = [...pills, ...(mine ? [mine] : []), ...spots]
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
    c.add(
      rays,
      straight && beside(domains, share, unit, gap, top),
      pills.map(({ y, width, label }) => [
        rect(cx - width / 2, y - 8.5, width, 17, { rx: 8.5, fill: '#0E2430' }),
        c.label(cx, y + 4.2, label, 12, { 'text-anchor': 'middle', 'font-weight': 600, fill: '#CFE8F1' }),
      ]),
      dots,
      mine && [
        rect(cx - mine.width / 2, mine.y - 8.5, mine.width, 17, { rx: 8.5, fill: '#FF8552' }),
        c.label(cx, mine.y + 4.2, timed ? longTime(now) : count(now, 'step'), 12, {
          'text-anchor': 'middle',
          'font-weight': 700,
          fill: '#1B120D',
        }),
      ],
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
    const reached = names.filter((q) => q.time <= now)
    const bare = reached.filter((q) => !kept.some((k) => k.name === q))
    if (c.smallest && bare.length)
      c.leftOut(
        bare.length > 12
          ? `${decimal(kept.length)} of the ${decimal(reached.length)} that feel it have their names here`
          : (kept.length ? 'Without a name above: ' : 'They feel it: ') +
              list(
                bare.map((q) => q.l.short),
                12,
              ),
      )
    // A failure does not stop at the edge of an opened part, so the words are about the full model.
    const ids = new Set(c.atlas.wide.leaves.flatMap((l) => (stopped(l) ? l.id : [])))
    const all = c.atlas.wide.leaves.filter((l) => !ids.has(l.id) && (wave.at(l) ?? Infinity) <= end)
    const shown: Shown = { start, ids, wave, stops, all, hit: leaves.filter(hit), now, timed }
    if (w > 170) numbers(c, shown, w)
    if (why) c.find(why, visibleOf(c, [found ?? one]))
    tell(c, shown)
    if (leaves.some((l) => hit(l) && partsOf(l) < lowestIn(c.atlas, l)))
      c.legends.push({
        type: 'art',
        label: 'Only this part of it feels the failure at this ring',
        width: 16,
        height: 24,
        marks: pie(8, 12, 7, 0.3, '#DCE9EE'),
      })
    c.description =
      'Rings of time. Each capability' +
      (c.atlas.options.focus === undefined ? '' : ' in ' + c.atlas.name) +
      ' is on the ring that shows when it feels a failure of ' +
      start.name +
      '.'
  },
})

/** What the picture shows, for the words beside it and below it. */
interface Shown {
  start: Node
  /** The ids of the visible capabilities that stop at the start. */
  ids: ReadonlySet<string>
  wave: Reach
  /** The capabilities of the full model, at the level of the picture, that feel it before the last ring. */
  all: readonly Node[]
  /** Those of them that are visible. In an opened part, the others are outside. */
  hit: readonly Node[]
  /** The rings: a time and its name. */
  stops: readonly (readonly [number, string])[]
  now: number
  timed: boolean
}
/** The level of the picture, also when it is the lowest one of a large model. */
const nameEnd = (c: Context) => levelName(c.atlas).replace(/^(?=.)/, ' ')
const until = (s: Shown, t: number, list = s.all) => list.filter((l) => s.wave.at(l)! <= t).length

/** The numbers at the left side. A large model has them at the lowest level too, as in the outage. */
function numbers(c: Context, s: Shown, w: number) {
  const { stops, now, timed, wave, hit } = s
  const { quiet } = c
  const level = levelOf(c.atlas)
  const opened = c.atlas.options.focus !== undefined
  const all = until(s, now)
  const text =
    capability(all).trim() + nameEnd(c) + feels(all) + (timed ? longTime(now) : count(now, 'step'))
  const inside = until(s, now, hit)
  const words = c.text.wrap(
    text + (opened ? ', ' + decimal(inside) + ' of them in ' + c.atlas.name : ''),
    15,
    w,
  )
  // The second number of each row: those in the opened part, or those at the lowest level.
  const heads = opened
    ? ['Full model', 'This part']
    : level
      ? ['Level ' + level, 'Lowest level']
      : undefined
  const top = c.height - (heads ? 240 : 212) - (opened ? Math.max(0, words.length - 2) * 19 : 0)
  const first = c.height - 128
  c.add(
    c.label(0, top, decimal(all), 58, { 'font-weight': 700, 'letter-spacing': '-0.02em' }),
    c.lines(0, top + 22, words, 15, 19),
    !!heads && [
      c.label(w - 82, first - 8, heads[0], 12.5, { 'text-anchor': 'end', fill: quiet }),
      c.label(w, first - 8, heads[1], 12.5, { 'text-anchor': 'end', fill: quiet }),
    ],
    panel(
      c,
      0,
      first - 26,
      w,
      '',
      stops.map(([t, label]) => ({
        name: 'In ' + label,
        value: decimal(opened ? until(s, t, hit) : level ? wave.total(t) : until(s, t)),
      })),
      28,
    ).children.slice(1),
    !!heads &&
      stops.map(([t], i) =>
        c.label(w - 82, first + i * 28 + 19, decimal(until(s, t)), 14, {
          'text-anchor': 'end',
          'font-weight': 700,
        }),
      ),
    line(0, first + 4 * 28, w, first + 4 * 28, { stroke: c.tint(quiet, 0.72) }),
  )
}

/** The findings. A large model also gets the numbers at its lowest level and the part where it starts. */
function tell(c: Context, s: Shown) {
  const { start, wave, stops, hit, all } = s
  const mark = visibleOf(c, [start])
  const level = levelEnd(c.atlas)
  const { name: part, options } = c.atlas
  const opened = options.focus !== undefined
  const [[soon, soonName], , [late, lateName]] = stops
  const many = until(s, soon),
    most = until(s, late)
  const few = until(s, soon, hit),
    more = until(s, late, hit)
  /** In an opened part, each number says how many are inside. */
  const here = (count: number, all: number) =>
    opened && more && more < most && all ? ` (${decimal(count)} in ${part})` : ''
  c.find(
    'If ' +
      start.short +
      ' stops, ' +
      (many ? decimal(many) + capability(many) : 'no capability') +
      nameEnd(c) +
      feels(many) +
      (most
        ? soonName +
          here(few, many) +
          (many ? ' and ' : ', and ') +
          decimal(most) +
          ' in ' +
          lateName +
          here(more, most)
        : lateName) +
      '.' +
      (opened && more && more < most ? '' : shareInside(c.atlas, more, most)),
    mark,
  )
  if (level && wave.total(late)) {
    const some = all.filter((l) => wave.at(l)! <= soon && wave.parts(l, soon) < lowestIn(c.atlas, l)).length
    const full = many - some
    const lowest = wave.total(soon)
    /** Those at the lowest level that are inside the opened part. */
    const own = allLevels(c.atlas).leaves.filter((l) => !s.ids.has(c.atlas.visible(l.id)?.id ?? ''))
    const inside = (t: number) => decimal(own.filter((l) => (wave.at(l) ?? Infinity) <= t).length)
    c.find(
      'At the lowest level, ' +
        decimal(lowest) +
        ' of ' +
        decimal(c.atlas.full.leaves.length) +
        ' capabilities' +
        feels(lowest || 2) +
        soonName +
        (opened && lowest ? ` (${inside(soon)} in ${part})` : '') +
        ' and ' +
        decimal(wave.total(late)) +
        ' in ' +
        lateName +
        (opened ? ` (${inside(late)} in ${part})` : '') +
        '.' +
        (some
          ? ' In ' +
            soonName +
            ', ' +
            (many === 1
              ? 'only a part of the one' + level + ' feels it.'
              : (full ? decimal(full) : 'none') +
                ' of the ' +
                decimal(many) +
                level +
                (full > 1 ? ' feel it in all their parts.' : ' feels it in all its parts.'))
          : ''),
      hit,
    )
    origin(c, s)
  }
  /** The name of the real capability that feels it first, when the picture shows only the one above it. */
  const name = (l: Node) => {
    const real = wave.first(l)!.node
    return isIn(l, real) ? l.short : real.short + ' in ' + l.short
  }
  const order = (list: readonly Node[]) => [...list].sort((x, y) => wave.at(x)! - wave.at(y)!)
  const first = firstOf(order(all), wave)
  if (first.length) {
    c.find('The first to feel it: ' + namesOf(first.map(name)) + '.', visibleOf(c, first))
    // When a name in this sentence is inside the opened part, the reader has the first one there.
    const own = visibleOf(c, namedOf(first)).length ? [] : firstOf(order(hit), wave)
    if (own.length) c.find('The first in ' + part + ': ' + namesOf(own.map(name)) + '.', own)
  } else if (!wave.total()) c.find('No other capability depends on ' + start.short + '.', mark)
  else {
    const [, lastName] = stops[stops.length - 1]
    const [later] = order(c.atlas.wide.leaves.filter((l) => !s.ids.has(l.id) && wave.at(l) !== undefined))
    const wait = later && (s.timed ? longTime(wave.at(later)!) : count(wave.at(later)!, 'step'))
    if (later)
      c.find(
        'No other capability feels it in ' +
          lastName +
          '. The first one is ' +
          name(later) +
          ', after ' +
          wait +
          '.',
        [...mark, ...visibleOf(c, [later])],
      )
  }
  if (s.timed) delayText(c.atlas).forEach((text) => c.find(text))
}

const visibleOf = ({ atlas }: Context, list: readonly Node[]) => list.flatMap((l) => atlas.find(l.id) ?? [])

/** True when a node is this one, or is somewhere below it. */
function isIn(node: Node, group: Node) {
  for (let n: Node | null = node; n; n = n.parent) if (n.id === group.id) return true
  return false
}

/**
 * The first ones of a list in the order of time: four at most. When more feel it at the same time as the fourth
 * one, nobody can say which of them are the first. Then it is those before them, or all that are first together.
 */
function firstOf(order: readonly Node[], wave: Reach): readonly Node[] {
  const time = (i: number) => wave.at(order[i])!
  if (order.length <= 4 || time(3) < time(4)) return order.slice(0, 4)
  const before = order.findIndex((_, i) => time(i) === time(4))
  return before ? order.slice(0, before) : order.filter((_, i) => time(i) === time(0))
}
const namesOf = (names: readonly string[]) =>
  names.length > 4 ? list(names, 3) + ', all at the same time' : list(names, 4)
/** Those that have their name in the sentence. */
const namedOf = (first: readonly Node[]) => (first.length > 4 ? first.slice(0, 3) : first)

/** The part of the start that does the most harm on its own. */
function origin(c: Context, { start, all: felt, wave, stops }: Shown) {
  const { unitsOf, reach } = chainOf(c.atlas)
  const [time, name] = stops.find(([t]) => felt.some((l) => wave.at(l)! <= t)) ?? stops[stops.length - 1]
  const all = felt.filter((l) => wave.at(l)! <= time)
  const parts = unitsOf(start).map((node) => {
    const alone = reach(node)
    return { node, many: all.filter((l) => (alone.at(l) ?? Infinity) <= time).length }
  })
  if (parts.length < 2) return
  const most = Math.max(...parts.map((p) => p.many))
  if (!most) return
  const top = parts.filter((p) => p.many === most).map((p) => p.node.short)
  const reached =
    (all.length === 1
      ? all[0].short
      : (most < all.length
          ? decimal(most) + ' of the ' + decimal(all.length)
          : most === 2
            ? 'both'
            : 'all ' + decimal(most)) +
        ' capabilities' +
        levelEnd(c.atlas)) +
    ' in ' +
    name +
    '.'
  c.find(
    top.length > 3
      ? 'Each of ' + list(top) + ' alone reaches ' + reached
      : top.length > 1
        ? list(top).replace(/ and (?=[^,]*$)/, ' or ') + ' alone reaches ' + reached
        : most === all.length
          ? 'It starts in ' +
            top[0] +
            '. The other parts of ' +
            start.short +
            ' add no capability in ' +
            name +
            '.'
          : 'The part that matters most is ' + top[0] + '. Alone, it reaches ' + reached,
    visibleOf(c, [start]),
  )
}
