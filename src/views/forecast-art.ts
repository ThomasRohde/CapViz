import { circle, g, n, path } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { polar, range } from '../scene/geometry.js'
import type { Point } from '../scene/geometry.js'
import { alive } from './alive.js'

/** The four kinds of weather, from good to bad. */
export type Weather = 0 | 1 | 2 | 3
export const words = ['Sun', 'Cloud', 'Rain', 'Storm'] as const

/** The colours of the weather map. The light one is the day, the dark one is the night. */
export interface Sky {
  sea: string
  land: string
  coast: string
  border: string
  ink: string
  quiet: string
  line: string
  /** The tone over a place with low pressure. */
  gloom: string
  halo: string
  low: string
  high: string
  worse: string
  better: string
  strip: string
  /** A group with clouds, in the strip. */
  dot: string
  card: string
  cloud: readonly [string, string]
  rain: readonly [string, string]
  storm: readonly [string, string]
}
export const day: Sky = {
  sea: '#B9D6E2',
  land: '#F1F1E2',
  coast: '#FFFFFF',
  border: '#FFFFFF',
  ink: '#102B35',
  quiet: '#3B5560',
  line: '#24485A',
  gloom: '#38566B',
  halo: '#F4F6EE',
  low: '#B4320B',
  high: '#1C5E9E',
  worse: '#1C5E9E',
  better: '#C4320E',
  strip: '#D2E5ED',
  dot: '#A3B7C1',
  card: '#FFFFFF',
  cloud: ['#FFFFFF', '#C3D2D9'],
  rain: ['#90A8B5', '#6D8896'],
  storm: ['#4A5D6D', '#2F3F4E'],
}
export const evening: Sky = {
  sea: '#0D2A39',
  land: '#2A5560',
  coast: '#6FA0AC',
  border: '#0D2A39',
  ink: '#F0F6F7',
  quiet: '#B4C9D0',
  line: '#D3E6EB',
  gloom: '#06121A',
  halo: '#12303D',
  low: '#FF9A62',
  high: '#8CC4F5',
  worse: '#6FB2F0',
  better: '#FF7A55',
  strip: '#14323F',
  dot: '#7C97A3',
  card: '#1E4552',
  cloud: ['#EDF3F4', '#A9BFC8'],
  rain: ['#A3B8C2', '#7A939F'],
  storm: ['#73879A', '#4E6275'],
}
export const sunny = '#F7B52C'
const drop = '#2F86D1'

/** Circles on a flat base make one cloud. It is `w` wide and has its middle at `x`, `y`. */
const cloudPath = (x: number, y: number, w: number) => {
  const puff = ([u, v, r]: readonly number[]) => {
    const cx = x + u * w,
      cy = y + v * w,
      R = r * w
    return (
      'M' +
      n(cx - R) +
      ' ' +
      n(cy) +
      ('a' + n(R) + ' ' + n(R) + ' 0 1 1 ' + n(2 * R) + ' 0') +
      ('a' + n(R) + ' ' + n(R) + ' 0 1 1 ' + n(-2 * R) + ' 0Z')
    )
  }
  return (
    [
      [-0.31, 0.06, 0.17],
      [-0.09, -0.08, 0.235],
      [0.17, -0.01, 0.19],
      [0.345, 0.085, 0.145],
    ]
      .map(puff)
      .join('') +
    'M' +
    n(x - 0.31 * w) +
    ' ' +
    n(y) +
    'H' +
    n(x + 0.345 * w) +
    'V' +
    n(y + 0.23 * w) +
    'H' +
    n(x - 0.31 * w) +
    'Z'
  )
}

const boltPath = (x: number, y: number, h: number) =>
  'M' +
  [
    [0.1, 0],
    [-0.24, 0.52],
    [-0.02, 0.52],
    [-0.14, 1],
    [0.28, 0.38],
    [0.05, 0.38],
    [0.24, 0],
  ]
    .map(([u, v]) => n(x + u * h) + ' ' + n(y + v * h))
    .join('L') +
  'Z'

const rays = (x: number, y: number, r: number) =>
  range(8)
    .map((i) => {
      const a = (i * Math.PI) / 4
      return (
        'M' +
        polar(x, y, r * 1.32, a)
          .map(n)
          .join(' ') +
        'L' +
        polar(x, y, r * 1.72, a)
          .map(n)
          .join(' ')
      )
    })
    .join('')

/**
 * The sign for one kind of weather, `w` wide. The parts move a little, except in a small sign.
 * The words and the pressure carry the same fact, so the sign is never alone.
 */
export function sign(
  sky: Sky,
  kind: Weather,
  x: number,
  y: number,
  w: number,
  seed = 0,
  still = false,
): Mark {
  const live = (...a: Parameters<typeof alive>) => (still ? {} : alive(...a))
  const edge = (d: string) =>
    path(d, { fill: sky.halo, stroke: sky.halo, 'stroke-width': n(w * 0.09), 'stroke-linejoin': 'round' })
  if (kind === 0) {
    const r = w * 0.25
    return g(
      {},
      g(
        live('spin', { time: 70 }),
        circle(x, y, r * 1.72, { fill: 'none' }),
        path(rays(x, y, r), {
          fill: 'none',
          stroke: sky.halo,
          'stroke-width': n(r * 0.52),
          'stroke-linecap': 'round',
        }),
        path(rays(x, y, r), {
          fill: 'none',
          stroke: sunny,
          'stroke-width': n(r * 0.27),
          'stroke-linecap': 'round',
        }),
      ),
      circle(x, y, r * 1.1, { fill: sky.halo }),
      circle(x, y, r, { fill: sunny }),
    )
  }
  const [front, back] = kind === 1 ? sky.cloud : kind === 2 ? sky.rain : sky.storm
  const top = y - (kind === 1 ? 0 : w * 0.12)
  const behind = cloudPath(x + w * 0.13, top - w * 0.1, w * 0.74),
    before = cloudPath(x - w * 0.05, top + w * 0.03, w * 0.86)
  const rain = [-0.27, -0.06, 0.15, 0.36]
    .filter((_, i) => kind === 2 || i !== 2)
    .map((u, i) => {
      const px = x + (u - 0.05) * w,
        py = top + w * (0.33 + (i % 2) * 0.05)
      return path('M' + n(px) + ' ' + n(py) + 'l' + n(-w * 0.055) + ' ' + n(w * 0.15), {
        stroke: drop,
        'stroke-width': n(Math.max(1.6, w * 0.055)),
        'stroke-linecap': 'round',
        ...live('fall', { time: 1.5, by: w * 0.12, delay: seed * 0.4 + i * 0.37 }),
      })
    })
  return g(
    {},
    edge(behind),
    edge(before),
    kind > 1 && rain,
    path(behind, { fill: back }),
    path(before, { fill: front }),
    kind === 3 &&
      path(boltPath(x + w * 0.03, top + w * 0.1, w * 0.56), {
        fill: '#FFCB3D',
        stroke: sky.halo,
        'stroke-width': n(w * 0.035),
        'stroke-linejoin': 'round',
        ...live('twinkle', { time: 1.7, delay: seed * 0.6 }),
      }),
  )
}

/** The line of a weather front, with triangles or half circles on its right side. */
export function front(line: readonly Point[], kind: 'worse' | 'better', color: string, size: number): Mark {
  let at = 0
  const marks: string[] = []
  const step = size * 3.1
  let next = step * 0.7
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1],
      [bx, by] = line[i]
    const long = Math.hypot(bx - ax, by - ay)
    while (at + long >= next && long > 0) {
      const t = (next - at) / long
      const x = ax + (bx - ax) * t,
        y = ay + (by - ay) * t
      const ux = (bx - ax) / long,
        uy = (by - ay) / long
      const p = (along: number, out: number) =>
        n(x + ux * along - uy * out) + ' ' + n(y + uy * along + ux * out)
      marks.push(
        kind === 'worse'
          ? 'M' + p(-size * 0.8, 0) + 'L' + p(0, size * 1.25) + 'L' + p(size * 0.8, 0) + 'Z'
          : 'M' +
              p(-size * 0.8, 0) +
              'A' +
              n(size * 0.8) +
              ' ' +
              n(size * 0.8) +
              ' 0 0 0 ' +
              p(size * 0.8, 0) +
              'Z',
      )
      next += step
    }
    at += long
  }
  const d = 'M' + line.map((p) => n(p[0]) + ' ' + n(p[1])).join('L')
  return g(
    { 'pointer-events': 'none' },
    path(d, {
      fill: 'none',
      stroke: color,
      'stroke-width': n(size * 0.3),
      'stroke-linejoin': 'round',
      'stroke-linecap': 'round',
    }),
    path(marks.join(''), { fill: color }),
  )
}
