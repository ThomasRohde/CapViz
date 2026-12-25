import { clamp, range } from '../scene/geometry.js'
import type { Point } from '../scene/geometry.js'
import { circle, h, line, n, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { mix } from '../scene/color.js'
import { alive } from './alive.js'
import type { Context } from './view.js'

/** The colours of the stage. The domains have the strong ones, so all of these are quiet. */
export interface Tones {
  ground: string
  /** Every second band of the tent behind the stage. */
  tent: string
  floor: string
  /** Text on the floor. */
  ink: string
  quiet: string
  body: string
  shirt: string
  beam: string
  /** The light on the floor. */
  pool: string
  wire: string
  lamp: string
}

export function tonesOf(c: Context): Tones {
  const { theme, ground } = c
  if (theme.dark) {
    const floor = mix(ground, '#000000', 0.42)
    return {
      ground,
      tent: mix(ground, '#FFFFFF', 0.026),
      floor,
      ink: '#F1F0FA',
      quiet: '#B9B6D4',
      body: '#D8D6EA',
      shirt: '#9995C4',
      beam: mix(ground, '#FFEDB8', 0.14),
      pool: mix(floor, '#FFEDB8', 0.24),
      wire: '#B9B6D4',
      lamp: mix(ground, '#FFFFFF', 0.26),
    }
  }
  const print = theme.name === 'print'
  const floor = print ? '#262626' : '#2C2745'
  return {
    ground,
    tent: mix(ground, floor, print ? 0.022 : 0.032),
    floor,
    ink: '#FFFFFF',
    quiet: print ? '#D6D6D6' : '#CFCBE5',
    body: floor,
    shirt: print ? '#6E6E6E' : '#6A6298',
    beam: print ? '#F6F1DA' : '#FFF7DC',
    pool: mix(floor, '#FFF0C0', 0.3),
    wire: print ? '#6E6E6E' : '#6A6298',
    lamp: floor,
  }
}

/** The roof of a tent: wide bands from one point above the stage, in two tones that are almost equal. */
export function tent(c: Context, floor: number, t: Tones): Mark {
  const x = c.width / 2,
    y = -c.height * 0.22
  const bands = 9
  const wide = c.width * 1.5
  const at = (i: number) => n(x + (i / bands - 0.5) * wide) + ' ' + n(floor)
  return path(
    range(5)
      .map((i) => 'M' + n(x) + ' ' + n(y) + 'L' + at(2 * i) + 'L' + at(2 * i + 1) + 'Z')
      .join(''),
    { fill: t.tent },
  )
}

/** An arm or a leg: a soft line through some points, with its own width at each point. */
function limb(points: readonly Point[], widths: readonly number[]): string {
  const at = (i: number) => points[clamp(i, 0, points.length - 1)]
  const left: Point[] = [],
    right: Point[] = []
  const steps = 7
  for (let i = 0; i < points.length - 1; i++)
    for (let k = i ? 1 : 0; k <= steps; k++) {
      const t = k / steps
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
      const value = (q: 0 | 1) =>
        0.5 *
        (2 * b[q] +
          (c[q] - a[q]) * t +
          (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t +
          (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3)
      const slope = (q: 0 | 1) =>
        0.5 *
        (c[q] -
          a[q] +
          2 * (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t +
          3 * (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t)
      const [dx, dy] = [slope(0), slope(1)]
      const long = Math.hypot(dx, dy) || 1
      const w = widths[i] + (widths[i + 1] - widths[i]) * t
      const x = value(0),
        y = value(1)
      left.push([x - (dy / long) * w, y + (dx / long) * w])
      right.push([x + (dy / long) * w, y - (dx / long) * w])
    }
  const last = points[points.length - 1]
  const all = [...left, [last[0], last[1]] as Point, ...right.reverse()]
  return 'M' + all.map((p) => n(p[0]) + ' ' + n(p[1])).join('L') + 'Z'
}

/**
 * A juggler from behind, with raised arms and open hands. The feet are at `x`, `y`, and the hands are `reach`
 * from the middle. All jugglers are equal, because only the load is different.
 */
export function juggler(x: number, y: number, high: number, reach: number, t: Tones, pale = 0): Mark[] {
  const u = high / 100
  const p = (a: number, b: number): Point => [x + a * u, y - b * u]
  const w = (...v: number[]) => v.map((k) => k * u)
  /** A path from numbers: `M`, `L`, `C` and `Z` with places on the body. */
  const shape = (parts: readonly (string | Point)[], at: (q: Point) => Point = (q) => p(q[0], q[1])) =>
    parts.map((q) => (typeof q === 'string' ? q : at(q).map(n).join(' '))).join(' ')
  const hx = reach / u
  const fill = mix(t.body, t.ground, pale),
    cloth = mix(t.shirt, t.ground, pale)
  const arms = [-1, 1].map((k) => {
    const line = [
      p(k * 7.4, 68.2),
      p(k * hx * 0.36, 69.4),
      p(k * hx * 0.66, 73.4),
      p(k * hx * 0.84, 82.5),
      p(k * hx * 0.93, 91),
    ]
    return limb(line, w(3.1, 2.9, 2.15, 2.25, 1.2))
  })
  const sleeves = [-1, 1].map((k) =>
    limb([p(k * 5.4, 67.4), p(k * 9, 68.1), p(k * hx * 0.4, 69.7)], w(3.9, 3.75, 3.55)),
  )
  const hands = [-1, 1].map((k) => {
    // The hand goes on in the direction of the lower arm, and the thumb is at the inner side.
    const [ox, oy] = [hx * 0.93, 90.4]
    const long = Math.hypot(hx * 0.07, 9)
    const [vx, vy] = [(hx * 0.07) / long, 9 / long]
    const at = ([a, b]: Point): Point => p(k * (ox + b * vx - a * vy), oy + b * vy + a * vx)
    return shape(
      [
        'M',
        [-1.2, 0],
        'C',
        [-2.3, 2.6],
        [-2.4, 5.6],
        [-1.9, 8.8],
        'C',
        [-1.5, 10.2],
        [-0.2, 10.2],
        [0.3, 9],
        'C',
        [0.9, 7],
        [1.2, 5.6],
        [1.3, 4.6],
        'C',
        [2, 5.4],
        [2.8, 6.4],
        [3.4, 6.9],
        'C',
        [4.4, 6.9],
        [4.4, 6],
        [3.9, 5],
        'C',
        [3.1, 3.2],
        [2, 1.6],
        [1.2, 0],
        'Z',
      ],
      at,
    )
  })
  const legs = [
    limb([p(-3.3, 41), p(-4.3, 23), p(-4.6, 3)], w(4, 2.7, 1.45)),
    limb([p(3.1, 41), p(7.6, 25), p(7.4, 11), p(8.8, 3.4)], w(4, 2.85, 2, 1.3)),
    shape(['M', [-6, 4], 'C', [-6.6, 2.4], [-9.4, 1.6], [-10.4, 0], 'L', [-3.4, 0], 'L', [-3.2, 4], 'Z']),
    shape([
      'M',
      [7.5, 4],
      'C',
      [7.6, 2],
      [8.4, 0.8],
      [9.6, 0],
      'L',
      [12.8, 0],
      'C',
      [11.8, 2],
      [10.8, 3],
      [10.1, 4],
      'Z',
    ]),
  ]
  const shirt = shape([
    'M',
    [-2.7, 73.6],
    'C',
    [-4, 71.8],
    [-6.4, 71.9],
    [-8.6, 71.2],
    'L',
    [-8.8, 63.6],
    'C',
    [-8, 58.5],
    [-6.5, 55],
    [-6.6, 50.5],
    'C',
    [-6.7, 46],
    [-7.8, 43],
    [-7.9, 39.4],
    'C',
    [-3.6, 38.2],
    [3.6, 38.2],
    [7.9, 39.4],
    'C',
    [7.8, 43],
    [6.7, 46],
    [6.6, 50.5],
    'C',
    [6.5, 55],
    [8, 58.5],
    [8.8, 63.6],
    'L',
    [8.6, 71.2],
    'C',
    [6.4, 71.9],
    [4, 71.8],
    [2.7, 73.6],
    'C',
    [1.4, 72.4],
    [-1.4, 72.4],
    [-2.7, 73.6],
    'Z',
  ])
  const neck = shape([
    'M',
    [-2.1, 72.6],
    'L',
    [-1.9, 79],
    'L',
    [1.9, 79],
    'L',
    [2.1, 72.6],
    'C',
    [1, 71.9],
    [-1, 71.9],
    [-2.1, 72.6],
    'Z',
  ])
  return [
    // Separate paths, because two shapes with opposite directions in one path make a hole.
    path([...legs, ...arms].join(''), { fill }),
    path(hands.join(''), { fill }),
    path([...sleeves, shirt].join(''), { fill: cloth }),
    path(neck, { fill }),
    h('ellipse', { cx: x, cy: y - 82.6 * u, rx: 4.5 * u, ry: 5.7 * u, fill }),
  ]
}

/** A bar with one lamp for each place. Only the lamp of the empty place is on. */
export function lamps(places: readonly number[], width: number, lit: number | undefined, t: Tones): Mark[] {
  const one = (x: number, on: boolean) =>
    path('M' + n(x - 5) + ' 3h10l3.5 11h-17Z', { fill: on ? mix(t.lamp, '#FFE08A', 0.75) : t.lamp })
  return [
    rect(0, 0, width, 3, { fill: t.lamp }),
    ...places.map((x) => one(x, false)),
    ...(lit === undefined ? [] : [one(lit, true)]),
  ]
}

/** The light on the place without a juggler, and the lighter part of the floor. It moves a little. */
export function light(
  x: number,
  half: number,
  from: number,
  floor: number,
  t: Tones,
): { beam: Mark; pool: Mark } {
  const time = 11
  const by = 0.35
  const foot = n(half) + ' ' + n(Math.min(12, half * 0.11))
  return {
    beam: path(
      'M' + n(x - 8) + ' ' + n(from) + 'h16L' + n(x + half) + ' ' + n(floor + 2) + 'H' + n(x - half) + 'Z',
      { fill: t.beam, ...alive('sway', { time, by, origin: '50% 0%' }) },
    ),
    pool: path(
      'M' + n(x - half) + ' ' + n(floor) + 'A' + foot + ' 0 0 0 ' + n(x + half) + ' ' + n(floor) + 'Z',
      {
        fill: t.pool,
        ...alive('drift', {
          time,
          by: -Math.round((floor - from) * Math.sin((by * Math.PI) / 180) * 10) / 10,
        }),
      },
    ),
  }
}

/** A thin wire across the stage. */
export function wire(from: number, to: number, y: number, t: Tones): Mark[] {
  return [
    line(from, y, to, y, { stroke: t.wire, 'stroke-width': 1.5 }),
    ...[from, to].map((x) => circle(x, y, 3, { fill: t.wire })),
  ]
}
