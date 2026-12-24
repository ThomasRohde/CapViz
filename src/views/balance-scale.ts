import { mix } from '../scene/color.js'
import { circle, g, line, n, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { draw, range } from '../scene/geometry.js'
import type { Point } from '../scene/geometry.js'
import type { Context } from './view.js'

/** The scale itself: the table, the pillar, the beam with its needle, the chains and the pans. */

export function tones(c: Context) {
  const dark = c.theme.dark
  const plain = c.theme.name === 'print'
  return {
    table: dark ? mix(c.ground, '#7FA0AC', 0.13) : mix(c.ground, '#6F8A90', plain ? 0.08 : 0.2),
    shade: dark ? mix(c.ground, '#000000', 0.4) : mix(c.ground, '#3E5A62', plain ? 0.2 : 0.34),
    light: '#EBCF8B',
    brass: '#CBA14A',
    deep: '#96702A',
    steel: '#93A4AC',
    dim: '#6B7E87',
    bright: '#D3DCE0',
    iron: dark ? '#3A4B54' : '#33454E',
    needle: dark ? '#8296A0' : '#33454E',
    iron2: dark ? '#4C5F69' : '#475B65',
    enamel: '#FBF6E8',
    enamelInk: '#22292B',
  }
}
export type Tones = ReturnType<typeof tones>

export interface Rig {
  /** The size of one unit of the drawing. */
  u: number
  width: number
  height: number
  /** The fixed point of the beam. */
  x: number
  y: number
  /** From the fixed point to one hook. */
  arm: number
  /** Half of the width of a pan. */
  pan: number
  /** From the hook to the pan. */
  drop: number
  /** The short chain between the hook and the ring where the other chains start. */
  neck: number
  /** The upper side of the plinth and the far edge of the table. */
  plinth: number
  horizon: number
  /** The largest angle of the beam. */
  most: number
  /** From the fixed point to the dial. */
  dial: number
}

/** Where a hook is when the beam turns. A positive angle lowers the left side. */
export const hookOf = (r: Rig, side: -1 | 1, angle: number): Point => [
  r.x + side * r.arm * Math.cos(angle),
  r.y - side * r.arm * Math.sin(angle),
]

/** The angle for a difference between the pans, as in a real scale: it turns less and less. */
export const turnOf = (r: Rig, part: number) => (r.most * Math.atan(3 * part)) / Math.atan(3)

/** A chain with links that you see from the front and from the side. */
function chain(from: Point, to: Point, u: number, t: Tones, far = false): Mark[] {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1])
  const pitch = 8.4 * u
  const count = Math.max(1, Math.round(long / pitch))
  const dx = (to[0] - from[0]) / count,
    dy = (to[1] - from[1]) / count
  const turn = n((Math.atan2(dy, dx) * 180) / Math.PI)
  const at = (i: number) => n(from[0] + dx * i) + ' ' + n(from[1] + dy * i)
  const size = n(pitch * 0.68) + ' ' + n(2.5 * u) + ' ' + turn
  const color = far ? mix(t.deep, t.table, 0.35) : t.deep
  return [
    path(
      range(Math.ceil(count / 2))
        .map((i) => 'M' + at(i * 2 + 0.82) + 'L' + at(Math.min(count, i * 2 + 2.18)))
        .join(''),
      { stroke: color, 'stroke-width': 1.9 * u, 'stroke-linecap': 'round', fill: 'none' },
    ),
    path(
      range(Math.floor(count / 2) + 1)
        .map((i) => {
          const [a, b] = [at(i * 2 - 0.18), at(i * 2 + 1.18)]
          return i * 2 + 1 > count ? '' : 'M' + a + 'A' + size + ' 1 1 ' + b + 'A' + size + ' 1 1 ' + a
        })
        .join(''),
      { stroke: far ? color : t.brass, 'stroke-width': 1.5 * u, fill: 'none' },
    ),
  ]
}

/** Three chains from the hook to a pan. The third one goes down behind the pile, which has this height. */
export function hanger(r: Rig, t: Tones, side: -1 | 1, angle: number, pile: number): Mark[] {
  const { u, pan } = r
  const [x, y] = hookOf(r, side, angle)
  const rim = y + r.drop
  const knot: Point = [x, y + r.neck]
  const end = pan - 7 * u
  const dish =
    'M' +
    [x - pan + 10 * u, rim + 4 * u].map(n).join(' ') +
    'C' +
    [x - pan * 0.82, rim + 25 * u, x - pan * 0.5, rim + 31 * u, x, rim + 31 * u].map(n).join(' ') +
    'S' +
    [x + pan * 0.82, rim + 25 * u, x + pan - 10 * u, rim + 4 * u].map(n).join(' ') +
    'Z'
  const low =
    'M' +
    [x - pan * 0.8, rim + 17.5 * u].map(n).join(' ') +
    'C' +
    [x - pan * 0.6, rim + 27 * u, x - pan * 0.4, rim + 31 * u, x, rim + 31 * u].map(n).join(' ') +
    'S' +
    [x + pan * 0.6, rim + 27 * u, x + pan * 0.8, rim + 17.5 * u].map(n).join(' ') +
    'C' +
    [x + pan * 0.5, rim + 24 * u, x + pan * 0.3, rim + 25 * u, x, rim + 25 * u].map(n).join(' ') +
    'S' +
    [x - pan * 0.5, rim + 24 * u, x - pan * 0.8, rim + 17.5 * u].map(n).join(' ') +
    'Z'
  return [
    ...chain(knot, [x, rim - pile], u, t, true),
    ...chain(knot, [x - end, rim - 5 * u], u, t),
    ...chain(knot, [x + end, rim - 5 * u], u, t),
    // The hook and the ring.
    path(
      'M' +
        [x, y].map(n).join(' ') +
        'V' +
        n(y + r.neck * 0.45) +
        'M' +
        [x + 5 * u, y + r.neck * 0.62].map(n).join(' ') +
        'A' +
        [5 * u, 5 * u, 0, 1, 1, x, y + r.neck * 0.45].map(n).join(' '),
      { fill: 'none', stroke: t.steel, 'stroke-width': 3 * u, 'stroke-linecap': 'round' },
    ),
    circle(knot[0], knot[1], 6 * u, { fill: 'none', stroke: t.brass, 'stroke-width': 3 * u }),
    path(dish, { fill: t.steel }),
    path(low, { fill: t.dim }),
    [-1, 1].map((s) =>
      circle(x + s * end, rim - 4 * u, 4 * u, { fill: 'none', stroke: t.deep, 'stroke-width': 2 * u }),
    ),
    rect(x - pan, rim, 2 * pan, 7 * u, { rx: 3.5 * u, fill: t.steel }),
    rect(x - pan + 3 * u, rim + 1 * u, 2 * pan - 6 * u, 2.4 * u, { rx: 1.2 * u, fill: t.bright }),
  ] as Mark[]
}

/** The beam: a long lens of brass, open between its struts so that it is light and stiff. */
export function beam(r: Rig, t: Tones, angle: number): Mark[] {
  const { u, x, y, arm } = r
  const over = (v: number) => -u * (6.5 + 27 * Math.cos((v * Math.PI) / 2) ** 1.15)
  const under = (v: number) => u * (6.5 + 13 * Math.cos((v * Math.PI) / 2) ** 1.15)
  const at = (v: number, h: number): Point => [x + v * arm, y + h]
  const steps = range(49).map((i) => -1 + i / 24)
  const top = steps.map((v) => at(v, over(v))),
    low = steps.map((v) => at(v, under(v)))
  const band = 6 * u
  // Triangles between the struts, and the point of each one is on the other side.
  const holes = [-1, 1].flatMap((side) => {
    const from = 26 * u,
      to = arm * 0.86
    const cells = 7
    const wide = (to - from) / (cells / 2 + 0.5)
    return range(cells).map((i) => {
      const a = (from + (i * wide) / 2) / arm,
        b = a + wide / arm,
        m = (a + b) / 2
      const strut = (4.2 * u) / arm
      const up = i % 2 === 0
      const [p, q] = up ? [over, under] : [under, over]
      const way = up ? 1 : -1
      const base = (v: number) => at(side * v, p(v) + way * band)
      const tip = at(side * m, q(m) - way * band)
      const tall = Math.abs(q(m) - p(m)) - 2 * band
      if (tall < 5 * u) return ''
      return draw([base(a + strut), base(m), base(b - strut), tip])
    })
  })
  const turn = { transform: 'rotate(' + n((-angle * 180) / Math.PI) + ' ' + n(x) + ' ' + n(y) + ')' }
  return [
    g(
      turn,
      path(draw([...top, ...low.reverse()]) + holes.join(''), { fill: t.brass, 'fill-rule': 'evenodd' }),
      path(
        draw(
          top.map(([a, b]): Point => [a, b + 1.6 * u]),
          false,
        ),
        {
          fill: 'none',
          stroke: t.light,
          'stroke-width': 3.2 * u,
        },
      ),
      path(
        draw(
          low.map(([a, b]): Point => [a, b - 1.2 * u]),
          false,
        ),
        {
          fill: 'none',
          stroke: t.deep,
          'stroke-width': 2.4 * u,
        },
      ),
      [-1, 1].map((s) => [
        circle(x + s * arm, y, 11 * u, { fill: t.deep }),
        circle(x + s * arm, y, 8.6 * u, { fill: t.brass }),
        circle(x + s * arm, y, 3.6 * u, { fill: t.bright }),
      ]),
      // The needle turns with the beam, so it shows the same angle on the dial.
      path(
        draw([
          [x - 4 * u, y],
          [x + 4 * u, y],
          [x + 0.8 * u, y + r.dial + 7 * u],
          [x - 0.8 * u, y + r.dial + 7 * u],
        ]),
        { fill: t.needle },
      ),
    ),
    circle(x, y, 19 * u, { fill: t.deep }),
    circle(x, y, 15.5 * u, { fill: t.light }),
    circle(x, y, 11 * u, { fill: t.brass }),
    circle(x, y, 5 * u, { fill: t.bright }),
    circle(x, y, 2 * u, { fill: t.iron }),
  ]
}

/** The table, the pillar and the dial. They do not move. */
export function stand(r: Rig, t: Tones): Mark[] {
  const { u, x, y, plinth: p } = r
  const pad = 90
  /** A round part of the pillar: light at the left side and dark at the right side. */
  const turned = (top: number, bottom: number, a: number, b = a): Mark[] => [
    path(
      draw([
        [x - a, top],
        [x + a, top],
        [x + b, bottom],
        [x - b, bottom],
      ]),
      { fill: t.brass },
    ),
    path(
      draw([
        [x - a * 0.72, top],
        [x - a * 0.3, top],
        [x - b * 0.3, bottom],
        [x - b * 0.72, bottom],
      ]),
      { fill: t.light },
    ),
    path(
      draw([
        [x + a * 0.42, top],
        [x + a, top],
        [x + b, bottom],
        [x + b * 0.42, bottom],
      ]),
      { fill: t.deep },
    ),
  ]
  const foot = p - 9 * u
  const bell = (s: number, k: number) =>
    [
      [x + s * 13 * u * k, foot - 52 * u],
      [x + s * 15 * u * k, foot - 20 * u, x + s * 26 * u * k, foot - 7 * u, x + s * 52 * u * k, foot],
    ].map((q) => q.map(n).join(' '))
  const flare = (k0: number, k1: number) => {
    const [a, b] = [bell(Math.sign(k0) || 1, Math.abs(k0)), bell(Math.sign(k1) || 1, Math.abs(k1))]
    const back = b[1].split(' ')
    return (
      'M' +
      a[0] +
      'C' +
      a[1] +
      'L' +
      back.slice(4).join(' ') +
      'C' +
      [back[2], back[3], back[0], back[1], b[0]].join(' ') +
      'Z'
    )
  }
  const ring = (at: number, half: number, tall: number) => [
    rect(x - half, at, 2 * half, tall, { rx: tall / 2, fill: t.brass }),
    rect(x - half * 0.75, at, half * 0.5, tall, { fill: t.light }),
    rect(x + half * 0.4, at, half * 0.4, tall, { fill: t.deep }),
  ]
  return [
    // The top of the table and its front edge. The legend stands below it, on the ground of the view.
    rect(-pad, r.horizon, r.width + 2 * pad, r.height - r.horizon, { fill: t.table }),
    rect(-pad, r.height - 5 * u, r.width + 2 * pad, 7 * u, { fill: t.shade }),
    [-1, 1].map((s) =>
      path(ellipse(x + s * r.arm, p + 21 * u, r.pan * 0.86, 7.5 * u), {
        fill: t.shade,
        'fill-opacity': 0.5,
      }),
    ),
    path(ellipse(x, p + 28 * u, 196 * u, 7 * u), { fill: t.shade }),
    // The plinth.
    rect(x - 172 * u, p + 11 * u, 344 * u, 16 * u, { rx: 3 * u, fill: t.iron }),
    rect(x - 172 * u, p + 11 * u, 344 * u, 3 * u, { rx: 1.5 * u, fill: t.iron2 }),
    rect(x - 136 * u, p, 272 * u, 11.5 * u, { rx: 2.5 * u, fill: t.iron2 }),
    rect(x - 60 * u, foot, 120 * u, 9 * u, { rx: 3 * u, fill: t.deep }),
    rect(x - 60 * u, foot, 120 * u, 4 * u, { rx: 2 * u, fill: t.light }),
    path(flare(-1, 1), { fill: t.brass }),
    path(flare(-0.72, -0.3), { fill: t.light }),
    path(flare(0.42, 1), { fill: t.deep }),
    ...turned(y, foot - 50 * u, 8.5 * u, 12.5 * u),
    ring(foot - 62 * u, 17 * u, 8 * u),
    ring(y + r.dial + 84 * u, 14.5 * u, 7 * u),
    // The knob on top, behind the beam.
    turned(y - 46 * u, y, 5 * u, 9 * u),
    ring(y - 45 * u, 11 * u, 5 * u),
    circle(x, y - 54 * u, 9.5 * u, { fill: t.brass }),
    circle(x - 2.6 * u, y - 56.6 * u, 4.2 * u, { fill: t.light }),
    dial(r, t),
  ].flat(3) as Mark[]
}
const ellipse = (x: number, y: number, a: number, b: number) =>
  'M' +
  [x - a, y].map(n).join(' ') +
  'A' +
  [a, b, 0, 1, 1, x + a, y].map(n).join(' ') +
  'A' +
  [a, b, 0, 1, 1, x - a, y].map(n).join(' ') +
  'Z'

/** An arc of enamel. The marks show a difference of 10, 20, 30, 50 and 100 percent of the money. */
function dial(r: Rig, t: Tones): Mark[] {
  const { u, x, y } = r
  const at = (a: number, d: number): Point => [x + d * Math.sin(a), y + d * Math.cos(a)]
  const end = r.most + (9 * u) / r.dial
  const plate = (d0: number, d1: number, more: number) => {
    const list = range(21).map((i) => -end - more + ((end + more) * i) / 10)
    return draw([...list.map((a) => at(a, d0)), ...[...list].reverse().map((a) => at(a, d1))])
  }
  return [
    path(plate(r.dial - 9 * u, r.dial + 21 * u, (3 * u) / r.dial), { fill: t.deep }),
    path(plate(r.dial - 6 * u, r.dial + 18 * u, 0), { fill: t.enamel }),
    ...[0, 0.1, 0.2, 0.3, 0.5, 1, -0.1, -0.2, -0.3, -0.5, -1].map((part) => {
      const a = turnOf(r, part)
      const long = part ? (Math.abs(part) === 1 ? 10 : 7) : 15
      const [p, q] = [at(a, r.dial + 16 * u), at(a, r.dial + (16 - long) * u)]
      return line(p[0], p[1], q[0], q[1], {
        stroke: t.enamelInk,
        'stroke-width': (part ? 1.1 : 2) * u,
      })
    }),
  ]
}
