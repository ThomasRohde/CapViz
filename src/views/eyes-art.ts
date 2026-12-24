import { circle, g, n, path } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { range } from '../scene/geometry.js'
import type { Point } from '../scene/geometry.js'
import { alive } from './alive.js'

/** The colours of the night. They are the same in all themes. */
export const night = {
  ground: '#08171E',
  /** The mist between the trees, from the top to the ground. */
  mist: ['#08171E', '#0D2A35', '#1A4552', '#2B6069'],
  /** The trees, from far to near. */
  far: '#205059',
  mid: '#163E49',
  near: '#0E2C37',
  trunk: '#0A1F28',
  grass: '#12303A',
  moon: '#EFE7CB',
  spot: '#DDD2B0',
  eye: '#FFD95A',
  pupil: '#0A1418',
  cream: '#FFF3DC',
  quiet: '#A9BFC7',
  /** The light of a fire on the ground, from the edge to the middle. */
  light: ['#1E1C1B', '#38261A', '#5A381B', '#86501C'],
  wood: '#6B4630',
} as const

/** The commands and the numbers of each path. A forest draws the same few shapes many times. */
const known = new Map<string, (string | number)[]>()
const partsOf = (d: string) => {
  const parts = d.split(/(-?\d*\.?\d+)/).map((v, i) => (i % 2 ? Number(v) : v))
  known.set(d, parts)
  return parts
}

/** A path with a scale and a place. */
function shape(x: number, y: number, k: number, d: string) {
  let odd = false,
    out = ''
  for (const v of known.get(d) ?? partsOf(d)) {
    if (typeof v === 'string') out += v.trim()
    else {
      odd = !odd
      out += n(v * k + (odd ? x : y)) + ' '
    }
  }
  return out
}

/** An owl that sits on the point `x`, `y`. It is `w` wide and 1.24 times as high. */
export const owl = (x: number, y: number, w: number) =>
  shape(
    x,
    y,
    w,
    'M-.3 0C-.47 -.14 -.53 -.42 -.5 -.7C-.5 -.86 -.5 -1.02 -.45 -1.24C-.33 -1.13 -.18 -1.08 0 -1.08' +
      'C.18 -1.08 .33 -1.13 .45 -1.24C.5 -1.02 .5 -.86 .5 -.7C.53 -.42 .47 -.14 .3 0Z',
  )
/** The closed wings of an owl that turns its back to us, because it looks at the fire. */
export const wings = (x: number, y: number, w: number) =>
  shape(
    x,
    y,
    w,
    'M-.5 -.68C-.36 -.7 -.1 -.5 -.05 -.06L-.3 0C-.47 -.14 -.53 -.42 -.5 -.68Z' +
      'M.5 -.68C.36 -.7 .1 -.5 .05 -.06L.3 0C.47 -.14 .53 -.42 .5 -.68Z',
  )
/** The feathers on the breast. */
export const breast = (x: number, y: number, w: number) =>
  [
    [-0.12, -0.36],
    [0.12, -0.36],
    [0, -0.24],
    [-0.2, -0.22],
    [0.2, -0.22],
    [-0.1, -0.1],
    [0.1, -0.1],
  ]
    .map(([u, v]) => shape(x + u * w, y + v * w, w, 'M-.055 -.03C-.035 .02 .035 .02 .055 -.03'))
    .join('')

/** Two eyes that look at the reader. The width of the owl gives their size. */
export function eyes(x: number, y: number, w: number, blink?: { time: number; delay: number }): Mark[] {
  const r = w * 0.185
  const at = [x - w * 0.225, x + w * 0.225]
  const cy = y - w * 0.76
  return [
    g(
      blink ? alive('blink', blink) : {},
      at.map((cx) => circle(cx, cy, r, { fill: night.eye })),
      at.map((cx) => circle(cx, cy, r * 0.5, { fill: night.pupil })),
      w > 26 && at.map((cx) => circle(cx + r * 0.2, cy - r * 0.22, r * 0.14, { fill: '#FFFFFF' })),
    ),
    path(shape(x, y, w, 'M-.05 -.66L.05 -.66L0 -.53Z'), { fill: night.eye, 'fill-opacity': 0.8 }),
  ]
}

/** One spruce. The branches go down and out, as in a paper cut. */
export function spruce(x: number, y: number, w: number, h: number, tiers: number, next: () => number) {
  const side = (s: 1 | -1) =>
    range(tiers).flatMap((i): Point[] => {
      const t = (i + 1) / tiers
      const out = (w / 2) * t ** 0.85 * (0.86 + next() * 0.28)
      const top = y - h + h * 0.93 * t
      return [
        [x + s * out, top + h * 0.025 * next()],
        [x + s * out * 0.42, top - (h / tiers) * 0.2],
      ]
    })
  const left = side(-1),
    right = side(1).reverse()
  const foot: Point[] = [
    [x - w * 0.045, y - h * 0.1],
    [x - w * 0.045, y],
    [x + w * 0.045, y],
    [x + w * 0.045, y - h * 0.1],
  ]
  return (
    'M' +
    n(x) +
    ' ' +
    n(y - h) +
    [...left, ...foot, ...right].map((p) => 'L' + n(p[0]) + ' ' + n(p[1])).join('') +
    'Z'
  )
}

const tongue = (x: number, y: number, h: number) =>
  shape(
    x,
    y,
    h,
    'M-.3 -.02C-.44 -.24 -.36 -.42 -.24 -.56C-.22 -.46 -.18 -.42 -.13 -.4C-.16 -.66 -.04 -.84 .08 -1' +
      'C.08 -.8 .2 -.7 .26 -.54C.29 -.58 .31 -.62 .31 -.68C.42 -.46 .42 -.2 .3 -.02C.16 .06 -.16 .06 -.3 -.02Z',
  )
/** A small flame. It stands for one more programme. */
export const spark = (x: number, y: number, h: number) =>
  shape(
    x,
    y,
    h,
    'M0 0C-.34 0 -.42 -.3 -.26 -.5C-.12 -.66 0 -.8 .02 -1C.22 -.82 .4 -.56 .36 -.3C.33 -.1 .2 0 0 0Z',
  )

const logs = (x: number, y: number, w: number, fill: string, end: string) => [
  path(shape(x, y, w, 'M-.52 -.02L.42 -.24L.46 -.1L-.48 .12Z'), { fill }),
  path(shape(x, y, w, 'M.52 -.02L-.42 -.24L-.46 -.1L.48 .12Z'), { fill }),
  path(shape(x, y, w, 'M-.52 -.02L-.44 -.04L-.4 .1L-.48 .12Z' + 'M.52 -.02L.44 -.04L.4 .1L.48 .12Z'), {
    fill: end,
  }),
]

export type FireState = 'burns' | 'cold' | 'out'

/** A camp fire on the point `x`, `y`: it burns, it waits, or only the ash is there. */
export function campfire(x: number, y: number, h: number, state: FireState, seed: number): Mark[] {
  if (state === 'cold') return logs(x, y, h * 0.86, '#3A302B', '#57493F')
  if (state === 'out')
    return [
      path(shape(x, y, h, 'M-.42 .04C-.3 -.12 .3 -.12 .42 .04C.2 .12 -.2 .12 -.42 .04Z'), {
        fill: '#3B3A3A',
      }),
      ...[-0.16, 0.02, 0.18].map((u, i) =>
        circle(x + u * h, y + (i % 2 ? -0.02 : 0.02) * h, 1.7, { fill: '#C9562B' }),
      ),
      path(shape(x, y, h, 'M0 -.16C-.16 -.36 .14 -.44 0 -.66C-.1 -.84 .1 -.9 .04 -1.02'), {
        fill: 'none',
        stroke: '#5C6E75',
        'stroke-width': 2,
        'stroke-linecap': 'round',
        ...alive('drift', { time: 6, by: 3, delay: seed }),
      }),
    ]
  const time = 1.5 + (seed % 5) * 0.17
  return [
    g(alive('sway', { time, by: 2.5, delay: seed }), path(tongue(x, y, h), { fill: '#E2502A' })),
    g(
      alive('sway', { time: time * 0.8, by: 4, delay: seed + 0.5 }),
      path(tongue(x + h * 0.01, y, h * 0.7), { fill: '#F99B28' }),
    ),
    g(
      alive('sway', { time: time * 0.7, by: 5, delay: seed + 0.9 }),
      path(tongue(x - h * 0.01, y, h * 0.4), { fill: '#FFE59A' }),
    ),
    ...logs(x, y + h * 0.04, h * 0.86, night.wood, '#C99A6B'),
    ...[-0.22, 0.14, 0.3].map((u, i) =>
      circle(x + u * h, y - h * (0.7 + i * 0.09), 1.3, {
        fill: '#FFC465',
        ...alive('fall', { time: 2.6 + i * 0.7, by: -h * 0.3, delay: seed + i * 1.3 }),
      }),
    ),
  ]
}
